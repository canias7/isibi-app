/**
 * SECRETS IN A COMMIT OR A PUSH (owner-approved 2026-12-19; Claude Code's security-guidance plugin, whose third layer runs "on
 * each commit or push Claude makes" through its Bash tool). Before Coder's own `git commit` or `git push` runs, and before its
 * push_branch / pull_request push, the lines it would add are scanned for secrets with the free local rules of
 * coder-secretscan.mjs (Claude Code's high-confidence secret rules and its private-key check). No model call.
 *
 * A difference from Claude Code, by the owner's word: Claude Code's commit review is a model review that never blocks; Coder's
 * is a free pattern scan that holds the command and asks the person ("Remove it" or "It's fine, continue"), in every mode.
 *
 * What is scanned (added lines only):
 *   git commit         the staged diff (git diff --cached); with -a / --all, or a `git add` in the same command, the
 *                      tracked changes too (git diff HEAD), and with a `git add` the untracked files as well;
 *   git push           the commits being pushed, each one (git log -p <upstream>..<ref>, or <ref> --not --remotes when
 *                      the branch has no upstream);
 *   push_branch / PR   what the machine will commit (git diff HEAD and the untracked files) and the unpushed commits.
 * False alarms left out: values that are plainly made up (EXAMPLE, xxxx, a run of one character, 12345678 / abcdefgh, very
 * few different characters) and, in example, sample, template, test and fixture files, a line that says it is fake.
 */
import { isBranch } from "./coder-branch.mjs";
import { GIT_NAME_SRC, GIT_OPTS_SRC, gitForms, gitSettingsIn } from "./coder-gitforms.mjs";
import { readCommand, commandReadOnly } from "./coder-perms.mjs";
import { unwrapped, basename } from "./coder-shell.mjs";
import { SECRET_RULES, secretLabel, privateKeyIn, hiddenChar } from "./coder-secretscan.mjs";

/** The most hits shown on a card (the rest are counted). */
export const SHOW_MAX = 8;
/** What is read of a diff at most (bytes, through `head -c`). What is past any of these limits is never passed over in silence: `left`. */
export const DIFF_MAX = 8_000_000;
/** The most commits a push's scan reads, and the most untracked files a commit's. */
export const COMMITS_MAX = 500;
export const UNTRACKED_MAX = 500;

const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
/** A git subcommand's position in a command's part: `git [-C dir] [-c k=v] [--opt] <sub>`. */
// (However git is named and whatever its own options: coder-gitforms.mjs, 2026-12-22.)
const GIT_SUB = new RegExp(GIT_NAME_SRC + "(" + GIT_OPTS_SRC + ")\\s+(commit|push|add)\\b([^;&|\\n]*)", "g");

/**
 * Which git action a command makes: null, or { commit, push, all, adds, dir, ref, remote, del }. `dir` is a `git -C` folder or a
 * leading `cd <dir> &&`; `ref` the branch a push names (else HEAD).
 */
export function gitActionOf(command) {
  const s = String(command || "");
  let commit = false, push = false, all = false, adds = false, dir = "", ref = "", remote = "", del = false;
  const lead = /^\s*cd\s+('[^']*'|"[^"]*"|[^\s;&|]+)\s*&&/.exec(s);
  if (lead) dir = lead[1].replace(/^['"]|['"]$/g, "");
  for (const m of s.matchAll(GIT_SUB)) {
    const opts = m[2] || "", sub = m[3], rest = m[4] || "";
    const c = /-C\s+('[^']*'|"[^"]*"|\S+)/.exec(opts);
    if (c) dir = c[1].replace(/^['"]|['"]$/g, "");
    if (sub === "add") { adds = true; continue; }
    if (sub === "commit") {
      commit = true;
      if (/(^|\s)(--all|-[a-zA-Z]*a[a-zA-Z]*)(\s|=|$)/.test(rest.replace(/-m\s+("[^"]*"|'[^']*'|\S+)/g, ""))) all = true;
      continue;
    }
    push = true;
    if (/(^|\s)(--delete|-d)(\s|$)/.test(rest)) del = true;
    const words = rest.replace(/("[^"]*"|'[^']*')/g, (w) => w.slice(1, -1)).trim().split(/\s+/).filter((w) => w && !w.startsWith("-"));
    if (words[0]) remote = words[0];
    if (words[1]) { const src = words[1].replace(/^\+/, "").split(":")[0]; if (isBranch(src) && !/[$`"'(){}<>!]/.test(src)) ref = src; } // (what the shell would fill in is not a name)
  }
  if (!commit && !push) return null;
  return { commit, push, all, adds, dir, ref: ref || "HEAD", remote, del };
}

// ── EVERY COMMIT AND PUSH OF A COMMAND (2026-12-31) ─────────────────────────────────────────────────────────────────
// gitActionOf above reads the plain ways. A commit that names its files (`git commit -m x a.js`), one in another repository after a cd or
// with --git-dir, two in one command, a push of several branches, of all of them or of the tags, a branch switched to or merged just before,
// and an alias were looked at in the wrong place or not at all; so was a file the same command writes before it commits it.
const HOME = "/.home", START = "/.c/.c/.c/.c/.c/.c/.c/.c/.c/.c/.c/.c";
/** A folder read from START, as written from the folder the command starts in ("" for that one). */
const fromStart = (p) => {
  if (p === HOME || String(p).startsWith(HOME + "/")) return "~" + String(p).slice(HOME.length);
  const a = START.split("/").slice(1), b = String(p).split("/").slice(1); let k = 0; while (k < a.length && a[k] === b[k]) k++;
  return k ? [...a.slice(k).map(() => ".."), ...b.slice(k)].join("/") : String(p);
};
const COMMIT_VALUED = /^(?:-[a-zA-Z]*[mFCct]|--(?:message|file|reuse-message|reedit-message|fixup|squash|author|date|template|cleanup|trailer))$/;
const PUSH_VALUED = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);
const refOk = (x) => typeof x === "string" && /^[^\s~^:?*[\\$`"'(){}<>!;&|-][^\s~^:?*[\\$`"'(){}<>!;&|]*$/.test(x);
/**
 * The commits and pushes of a command, one for each folder: `{ commit, push, all, adds, paths, dir, opts, refs, every, came, del }`, and `wrote`, the lines
 * the command itself puts into files, `[{ file, line, text }]`. `alias(name, at, dir)`: an alias in git's own settings (gitAliasAt), asked in `dir`.
 */
export function gitActionsOf(command, { alias = null } = {}) {
  const read = readCommand(command, { cwd: START, home: HOME, vars: true }), by = new Map(), wrote = [];
  if (!read.ok) return { acts: [], wrote };
  const lists = read.cmds.map((c) => c.words.map((x) => String(x.text ?? ""))), settings = gitSettingsIn(lists), split = (t) => t.trim().split(/\s+/).map((x) => ({ text: x.replace(/^['"]|['"]$/g, ""), raw: x }));
  const act = (dir, opts = []) => { const k = dir + "\n" + opts.join("\n"); if (!by.has(k)) by.set(k, { commit: false, push: false, all: false, adds: false, paths: [], dir, opts, refs: [], every: [], came: [], del: false, ref: "HEAD", remote: "", head: "HEAD" }); return by.get(k); };
  const join = (d, v) => { const p = String(v).startsWith("/") ? String(v) : /^~(\/|$)/.test(v) ? HOME + String(v).slice(1) : d + "/" + v, out = []; for (const x of p.split("/")) { if (!x || x === ".") continue; if (x === "..") out.pop(); else out.push(x); } return "/" + out.join("/"); };
  let said = [], pushed = "";
  for (const c of read.cmds) {
    const words = unwrapped(c.words), name = basename((words[0] || {}).text || ""), t = words.map((x) => String(x.text ?? "")), dir = typeof c.dir === "string" ? c.dir : pushed || START;
    if (name === "pushd" && t[1] && !/^[-+]/.test(t[1]) && !words[1].expand && !words[1].subst) pushed = join(dir, t[1]); else if (name === "popd") pushed = "";
    // (What it writes: a here-document's lines, and echo's and printf's words, into a file or through tee.)
    const bodies = (c.redirects || []).filter((x) => typeof x.body === "string").map((x) => x.body), own = /^(echo|printf|print)$/.test(name) ? [t.slice(1).join(" ")] : [];
    const files = [...(c.redirects || []).filter((x) => x.target && !x.heredoc && /^(>|&>)/.test(x.op) && !/^(\d+|-)$|^\/dev\//.test(x.target.text)).map((x) => x.target.text), ...(name === "tee" ? t.slice(1).filter((x) => !x.startsWith("-")) : [])];
    if (files.length) { const from = [...bodies, ...own]; for (const text of from.length ? from : said) text.split("\n").forEach((x, i) => wrote.push({ file: fromStart(join(dir, files[0])), line: i + 1, text: x, commit: "" })); }
    said = [...bodies, ...own];
    if (name === "gh" && t[1] === "repo" && t[2] === "create" && t.includes("--push")) { const k = t.findIndex((x) => /^(--source|-s)(=|$)/.test(x)), v = k < 0 ? "" : t[k].includes("=") ? t[k].replace(/^[^=]*=/, "") : t[k + 1] || ""; const a = act(join(dir, v || ".")); a.push = true; a.refs.push(a.head); continue; }
    if (!/^git(-|\.exe$|$)/i.test(name)) continue;
    let at = dir; const opts = [];
    for (let k = 1; k < t.length && t[k].startsWith("-"); k++) {
      const v = /^(-[cC]|--(git-dir|work-tree|namespace|config-env))$/.test(t[k]) ? t[++k] : null, m = /^(--git-dir|--work-tree)=([\s\S]*)$/.exec(t[k]);
      if (v !== null && t[k - 1] === "-C") at = join(at, v); else if (m) opts.push(m[1] + "=" + m[2]); else if (v !== null && /^--(git-dir|work-tree)$/.test(t[k - 1])) opts.push(t[k - 1] + "=" + v);
    }
    for (const f of gitForms(words, { settings, split, lookup: alias ? (n, w) => alias(n, w, fromStart(at)) : null })) {
      const sub = f[1].text, args = f.slice(2).map((x) => String(x.text ?? "")), a = act(at, opts), plain = args.filter((x) => !x.startsWith("-"));
      if (["add", "stage", "update-index"].includes(sub)) a.adds = true;
      else if ((sub === "checkout" || sub === "switch") && plain.length === 1 && !args.includes("--") && !args.some((x) => /^-[bBcC]$|^--(create|orphan|force-create)$/.test(x)) && refOk(plain[0])) a.head = plain[0];
      else if (["merge", "rebase", "cherry-pick", "am"].includes(sub)) a.came.push(...plain.filter(refOk));
      else if (sub === "commit") {
        a.commit = true;
        for (let k = 0, dd = false; k < args.length; k++) {
          const x = args[k];
          if (dd || !x.startsWith("-")) { a.paths.push(x); continue; }
          if (x === "--") { dd = true; continue; }
          if (x === "--all" || (/^-[a-zA-Z]+$/.test(x) && x.replace(/[mFCct].*$/, "").includes("a")) || /^--pathspec-from-file/.test(x)) a.all = true;
          if (x === "--include" || (/^-[a-zA-Z]+$/.test(x) && x.replace(/[mFCct].*$/, "").includes("i"))) a.include = true;
          if (COMMIT_VALUED.test(x)) k++;
        }
      } else if (sub === "push") {
        a.push = true; const w = []; let del = false;
        for (let k = 0; k < args.length; k++) { const x = args[k]; if (PUSH_VALUED.has(x)) { k++; continue; } if (x === "--delete" || x === "-d") del = true; else if (x === "--all" || x === "--branches") a.every.push("--branches"); else if (x === "--mirror") a.every.push("--all"); else if (x === "--tags") a.every.push("--tags"); else if (!x.startsWith("-")) w.push(x); }
        if (w[0]) a.remote = w[0];
        if (del) { a.del = true; continue; }
        const named = w.slice(1).filter((x) => x !== "tag").map((x) => x.replace(/^\+/, "").split(":")[0]).filter(Boolean);
        for (const x of named) if (x.includes("*")) a.every.push("--all"); else a.refs.push(x === "HEAD" || !refOk(x) ? a.head : x);
        if (!named.length && !w.slice(1).length && !a.every.length) a.refs.push(a.head);
        a.refs.push(...a.came);
      }
    }
  }
  const acts = [...by.values()].filter((a) => a.commit || a.push).map((a) => ({ ...a, dir: fromStart(a.dir), refs: [...new Set(a.refs)], every: [...new Set(a.every)], del: a.del && !a.refs.length && !a.every.length }));
  return { acts, wrote: acts.some((a) => a.commit) ? wrote : [] };
}
/** Of what was found in files the command writes itself, what its commit would take: a file git ignores, or keeps no track of and isn't given, stays out. */
async function takenIn(hits, acts, run) {
  const files = [...new Set(hits.map((h) => h.file))].slice(0, 50), ask = [];
  for (const a of acts.filter((x) => x.commit && (x.adds || x.all || (x.paths || []).length))) {
    const g = G + (a.dir ? " -C " + dirWord(a.dir) : "") + (a.opts || []).map((o) => " " + q(o)).join("");
    files.forEach((f, i) => { const p = /^[/~]/.test(f) ? dirWord(f) : '"$PWD"/' + q(f); ask.push(a.adds ? g + " check-ignore -q -- " + p + "; [ $? -eq 1 ] && echo in:" + i : g + " ls-files --error-unmatch -- " + p + " >/dev/null && echo in:" + i); });
  }
  if (!ask.length) return [];
  let out = ""; try { out = String((await run("{ " + ask.join("; ") + "; } 2>/dev/null")) || ""); } catch { out = ""; }
  return hits.filter((h) => new RegExp("^in:" + files.indexOf(h.file) + "$", "m").test(out));
}
/** Whether a command does nothing but stage, commit and push (and look): what "It's fine, continue" on the secret card is a yes to. */
export function onlyCommits(command) {
  const read = readCommand(command, { vars: true });
  // (A setting, a variable in front or an address that can name a program of its own is more than a commit.)
  const plain = (c) => {
    const t = c.words.map((x) => String(x.text ?? "")); if (t[0] !== "git") return false;
    let k = 1; while (t[k] === "-C") k += 2;
    return /^(add|stage|commit|push)$/.test(t[k] || "") && !t.slice(k).some((x) => /::|^--(receive-pack|exec)\b/.test(x));
  };
  return read.ok && !read.background && !read.writes.length && read.cmds.length > 0 && read.cmds.every((c) => plain(c) || commandReadOnly(c));
}

/** The diff flags every scan uses: no colour, no outside diff program, no context lines, plain paths. */
const DF = "--no-color --no-ext-diff -U0";
const G = "git -c core.quotepath=off";
/** A folder or file as one word for the shell, `~/app` in the person's home. */
const dirWord = (d) => (/^~(?=\/|$)/.test(d) ? "\"$HOME\"" + q(d.slice(1)) : q(d));
// THE SCAN'S OWN LINES (2026-12-26): one before it starts, one once everything was printed, and how many files or commits were past
// the most. No file can hold one of them: every line of a diff's content starts with +, - or a space.
const MARK = { start: "coder-scan-start", files: "coder-scan-files", commits: "coder-scan-commits", end: "coder-scan-end" };
const untrackedCmd = () => G + " ls-files --others --exclude-standard -- :/ | { n=0; while IFS= read -r f; do n=$((n+1)); [ $n -gt " + UNTRACKED_MAX + " ] || " + G + " diff " + DF + " --no-index -- /dev/null \"$f\"; done; [ $n -le " + UNTRACKED_MAX + " ] || echo " + MARK.files + " $((n-" + UNTRACKED_MAX + ")); }";
/** Shell text that prints the diff a commit (and/or push) would send: the parts above, each cut at DIFF_MAX. */
export function scanShell(a, { builtIn = false } = {}) {
  if (!a) return "";
  const parts = [];
  if (a.commit || builtIn) {
    const named = !a.all && !a.adds && a.paths && a.paths.length ? a.paths.map(q).join(" ") : "";
    if (named) parts.push(G + " diff " + DF + " HEAD -- " + named + (a.include ? "; " + G + " diff " + DF + " --cached" : ""));
    else if (a.all || a.adds || builtIn) parts.push("{ " + G + " diff " + DF + " HEAD 2>/dev/null || " + G + " diff " + DF + " --cached; }");
    else parts.push(G + " diff " + DF + " --cached");
    if (a.adds || builtIn) parts.push(untrackedCmd());
  }
  if ((a.push && !a.del) || builtIn) {
    const log = (range) => G + " log -p " + DF + " --format='commit %H' --max-count=" + COMMITS_MAX + " " + range + "; __n=$(" + G + " rev-list --count " + range + "); [ \"${__n:-0}\" -le " + COMMITS_MAX + " ] || echo " + MARK.commits + " $((__n-" + COMMITS_MAX + "))";
    for (const ref of a.refs && (a.refs.length || a.every.length) ? a.refs : [a.ref && a.ref !== "HEAD" ? a.ref : "HEAD"]) {
      const up = ref === "HEAD" ? "@{u}" : ref + "@{u}";
      parts.push("if __u=$(" + G + " rev-parse --abbrev-ref --symbolic-full-name " + q(up) + " 2>/dev/null); then " + log("\"$__u\".." + q(ref)) + "; else " + log(q(ref) + " --not --remotes") + "; fi");
    }
    for (const every of a.every || []) parts.push(log(every + " --not --remotes"));
  }
  if (!parts.length) return "";
  const said = a.opts && a.opts.length ? parts.map((x) => x.split(G + " ").join(G + " " + a.opts.map(q).join(" ") + " ")) : parts;
  const body = "{ echo " + MARK.start + "; " + said.join("; ") + "; echo " + MARK.end + "; } 2>/dev/null | head -c " + DIFF_MAX;
  // (A folder in the person's home, `cd ~/app`: inside quotes the ~ stayed a letter, and nothing was looked at.)
  return a.dir ? "cd " + dirWord(a.dir) + " 2>/dev/null && " + body : body;
}

/** The added lines of a unified diff (git diff, git log -p): [{ file, line, text, commit }]. */
export function addedLines(diff) {
  const out = [];
  let file = "", line = 0, left = 0, commit = "";
  for (const raw of String(diff || "").split("\n")) {
    if (left > 0) {
      if (raw.startsWith("+")) { out.push({ file, line, text: raw.slice(1), commit }); line++; left--; continue; }
      if (raw.startsWith("-") || raw.startsWith("\\")) continue;
      if (raw.startsWith(" ")) { line++; left--; continue; }
      left = 0;
    }
    let m;
    if ((m = /^commit ([0-9a-f]{7,64})$/.exec(raw))) { commit = m[1]; continue; }
    if (raw.startsWith("+++ ")) { const p = raw.slice(4).replace(/\t.*$/, ""); file = p === "/dev/null" ? "" : p.replace(/^"?b\//, "").replace(/"$/, ""); continue; }
    if ((m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(raw))) { line = Number(m[1]); left = m[2] === undefined ? 1 : Number(m[2]); continue; }
  }
  return out;
}

/** The value shown on the card: its first 4 characters, then ••••. Never more. */
export const maskSecret = (v) => String(v || "").slice(0, 4) + "\u2022\u2022\u2022\u2022";

/** An example, sample, template, test or fixture file (where made-up keys are expected). */
export const exampleFile = (p) => /(^|[\/.])(example|examples|sample|samples|template|templates|dist)([\/.]|$)/i.test(String(p)) || /(^|\/)\.env\.(example|sample|template|dist|defaults?)$/i.test(String(p));
export const testFile = (p) => /(^|\/)(test|tests|__tests__|spec|specs|fixtures?|testdata|__fixtures__|__mocks__|mocks?)(\/)/i.test(String(p)) || /[._-](test|spec)\.[a-z0-9]+$/i.test(String(p));
// A PLACEHOLDER WORD COUNTS ONLY WHERE IT IS ONE (2026-12-22: about one real-looking key in forty was missed in test and
// .env.example files, for random letters that had the shape of words, "Xab" "Ycd" "Zef"; and every Supabase secret key was, for
// the "secret" of its own prefix). The key's fixed start is left out of it. A word of six letters or more counts anywhere (random text
// does not spell one: under one key in ten million); a shorter one ("fake", "token") only as a part of its own: between other
// characters than letters, or where the capitals change (sk_live_FAKEkey, myFakeToken).
const FAKE_LONG = /example|sample|placeholder|redacted|changeme|change_me|not[-_]?real|x{6}|your[-_]?(api[-_]?)?(key|token|secret)/i;
const FAKE_SHORT = new Set(["fake", "dummy", "xxxx", "xxxxx"]);
const KEY_START = /^(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA|SK(?=[0-9a-f])|AIza|GOCSPX-|dapi|[A-Za-z]{2,10}[_-](?:(?:secret|pat|ant|proj|svcacct|test|live|prod|v1)[_-])*(?:(?:api|admin|oat|ort)\d\d-)?)/;
/** Everyday words a made-up value is spelled with, in test and example files. */
const COMMON = new Set(("fake dummy xxxx xxxxx test tests mock stub demo sample example key keys token value secret shared pass word password api app user name data code text line file page site shop store host "
  + "the and for not but you your our his her this that these those with from into over under about after before when then than here there where only just real never none more less some any all one two three four five six seven "
  + "old new big small long short good bad first last next same other new red blue green black white leak leaked leaks shown show hidden hide print printed keep kept says said stay stays "
  + "weather cart pay payments client server private public local remote access admin owner person made make must should would will can does did has have was were are is it in on of to my no so be by an at or up out off").split(" "));
/** The words a stretch of letters is made of ("SECRETVALUE" → secret, value), or null when it is not wholly words. */
function wordsOf(piece) {
  const p = piece.toLowerCase(), at = [[]];
  for (let k = 0; k < p.length; k++) if (at[k]) for (let n = 1; n <= 8 && k + n <= p.length; n++) if (!at[k + n] && COMMON.has(p.slice(k, k + n))) at[k + n] = [...at[k], p.slice(k, k + n)];
  return at[p.length] || null;
}
/** The parts of a value: its stretches of letters, cut where the capitals change, with where each is and its words. */
const partsOf = (body) => [...body.matchAll(/[A-Z]?[a-z]+|[A-Z]+/g)].map((m) => ({ text: m[0], from: m.index, to: m.index + m[0].length, words: m[0].length > 2 ? wordsOf(m[0]) : null }));
const LINE_FAKE = /\b(fake|dummy|example|sample|placeholder|mock(ed)?|made[- ]up|not[-_ ]?(a[-_ ])?real|test[-_ ]?(key|token|secret|value))\b/i;
/** In a test or example file, a value spelled in words ("sk_live_51HmY0aKeyForTheWeather") is a made-up one. */
// (Words that say so; two everyday words side by side; or nearly all of it words by their look, each with a vowel, which a random
// key of a real one's length does not do. Never just three stretches of letters somewhere in it.)
const WORDY_LONG = /secret|shared|passwo|passwd|apikey/i;
const LOOKS_LIKE_WORDS = /(?:[A-Z][a-z]{2,}){3,}|(?<![A-Za-z0-9])(?:[a-z]{3,}[_-]){2,}[a-z]{3,}(?![A-Za-z0-9])/g;
export function wordy(value) {
  const body = String(value || "").replace(KEY_START, "");
  if (WORDY_LONG.test(body)) return true;
  const parts = partsOf(body);
  for (let k = 0; k < parts.length; k++) {
    const w = parts[k].words, next = parts[k + 1];
    if (!w) continue;
    if (w.some((x) => x === "token" || x === "value") || (w.length > 1 && w.some((x) => x.length > 2) && parts[k].text.length > 5)) return true;
    if (next && next.words && /^[_-]?$/.test(body.slice(parts[k].to, next.from))) return true;
  }
  let words = 0;
  for (const m of body.matchAll(LOOKS_LIKE_WORDS)) if ((m[0].match(/[A-Z]?[a-z]+/g) || []).every((x) => /[aeiouy]/.test(x))) words += m[0].length;
  return words > 0 && words >= body.length * (body.length < 16 ? 0.6 : 0.9);
}
/** Whether a value is plainly made up: a word that says so, a run of one character, a counting run, very few different characters. */
export function looksFake(value) {
  const v = String(value || "");
  const own = v.replace(KEY_START, "");
  if (FAKE_LONG.test(own) || partsOf(own).some((p) => p.words && p.words.some((w) => FAKE_SHORT.has(w)))) return true;
  if (/(.)\1{7,}/.test(v)) return true;
  if (/0123456|1234567|2345678|abcdefg|ABCDEFG|bcdefgh/.test(v)) return true;
  const body = v.replace(/^[A-Za-z]{2,8}[_-]/, "");
  return body.length >= 16 && new Set(body).size < 8;
}

/** Each rule as a global search (its quick test kept), made once. */
const GLOBAL_RULES = SECRET_RULES.map((r) => ({ id: r.id, re: new RegExp(r.re.source, r.re.flags.includes("g") ? r.re.flags : r.re.flags + "g"), pre: r.pre || null }));
const KEY_LINE = /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----/;
/** A real private key's body is long (a short one, "MIIEvQIBADANBg", is a test's): at least this many base64 characters. */
export const KEY_BODY_MIN = 120;
const keyBodySize = (s) => { const m = /PRIVATE KEY(?: BLOCK)?-----([\s\S]*?)-----END/.exec(s); return m ? m[1].replace(/\\n/g, "").replace(/[^A-Za-z0-9+\/=]/g, "").length : 0; };
const plainOf = (s) => { let o = ""; for (const ch of String(s)) if (!hiddenChar(ch)) o += ch; return o; };

/** The secrets in added lines: [{ file, line, kind, masked, commit }], each place once, false alarms left out. */
export function scanAdded(lines) {
  const hits = [], seen = new Set();
  const add = (l, kind, value) => {
    const key = l.file + ":" + l.line + ":" + kind + ":" + value;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push({ file: l.file || "(unnamed)", line: l.line, kind, masked: maskSecret(value), ...(l.commit ? { commit: l.commit.slice(0, 12) } : {}) });
  };
  const byFile = new Map();
  for (const l of lines) { if (!byFile.has(l.file)) byFile.set(l.file, []); byFile.get(l.file).push(l); }
  for (const [file, list] of byFile) {
    const soft = exampleFile(file) || testFile(file);
    for (let k = 0; k < list.length; k++) {
      const l = list[k], text = plainOf(l.text);
      if (soft && LINE_FAKE.test(text)) continue;
      for (const r of GLOBAL_RULES) {
        if (r.pre && !r.pre.test(text)) continue;
        r.re.lastIndex = 0;
        for (const m of text.matchAll(r.re)) {
          const value = m[1] !== undefined ? m[1] : m[0];
          if (looksFake(value) || (soft && wordy(value))) continue;
          add(l, secretLabel(r.id), value);
        }
      }
      if (KEY_LINE.test(text)) {
        const rest = list.slice(k).map((x) => x.text).join("\n");
        const body = (list[k + 1] && list[k + 1].text.trim()) || "";
        if (privateKeyIn(rest) && keyBodySize(rest) >= KEY_BODY_MIN && !looksFake(body) && !(soft && LINE_FAKE.test(rest.slice(0, 400)))) add(l, "Private Key", body || "----");
      }
    }
  }
  return hits;
}

/** What a scan's output says it did not read, in plain words; [] when it read everything. */
export function leftUnread(out) {
  const s = String(out || ""), left = [];
  if (!new RegExp("^" + MARK.start + "$", "m").test(s)) return left; // (it never ran: no repository there)
  const n = (k) => Number((new RegExp("^" + k + " (\\d+)$", "m").exec(s) || [])[1]) || 0, files = n(MARK.files), commits = n(MARK.commits);
  if (files) left.push(files + " more new file" + (files === 1 ? "" : "s"));
  if (commits) left.push(commits + " older commit" + (commits === 1 ? "" : "s"));
  if (!new RegExp("^" + MARK.end + "$", "m").test(s)) left.push(new TextEncoder().encode(s).length >= DIFF_MAX * 0.99 ? "everything past the first " + DIFF_MAX / 1_000_000 + " MB" : "what was left when the check was cut off");
  return left;
}
/** "This change is too large to check fully for keys. Not checked: 3 more new files.", or "". */
export const unreadWords = (left) => (Array.isArray(left) && left.length ? "This change is too large to check fully for keys. Not checked: " + left.join("; ") + "." : "");
/** A cloud save's files too large to be read for keys (server.mjs stagedSecrets), named; "" for none. */
export function unreadNote(list) {
  const l = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.path === "string" && x.path);
  return l.length ? "Not checked for keys (over 2 MB): " + l.slice(0, 8).map((x) => x.path.replace(/[\u0000-\u001f`]/g, "").slice(0, 120) + (x.repo ? " (" + x.repo + ")" : "")).join(", ") + (l.length > 8 ? " and " + (l.length - 8) + " more" : "") + "." : "";
}
/** Those files in every repository of a save's answer. */
export const unreadIn = (p) => [...((p && Array.isArray(p.unread) && p.unread) || []), ...(p && Array.isArray(p.extra) ? p.extra : []).flatMap((x) => (x && Array.isArray(x.unread) ? x.unread.map((f) => ({ ...f, repo: x.repo })) : []))];

/** Scan what a command would commit or push. `run(shell)` returns its output. → { action, hits, left } or null when no git action. */
export async function scanCommand(command, run, { builtIn = false, alias = null, ps = false } = {}) {
  if (!builtIn) {
    // (PowerShell: a backslash is a folder's, never an escape; and its plain reading is kept beside this one.)
    const { acts, wrote } = gitActionsOf(ps ? String(command ?? "").replace(/\\/g, "/") : command, { alias }), was = gitActionOf(command);
    if (acts.length) {
      const list = was && (ps || (was.commit && !acts.some((x) => x.commit)) || (was.push && !acts.some((x) => x.push))) ? [...acts, was] : acts, hits = [], left = [], seen = new Set();
      const add = (more) => { for (const h of more) { const k = h.file + "\n" + h.kind + "\n" + h.masked; if (!seen.has(k)) { seen.add(k); hits.push(h); } } };
      for (const x of list) { const shell = scanShell(x); if (!shell) continue; let out = ""; try { out = String((await run(shell)) || ""); } catch { out = ""; } add(scanAdded(addedLines(out))); for (const l of leftUnread(out)) if (!left.includes(l)) left.push(l); }
      add(await takenIn(scanAdded(wrote), list, run));
      return { action: { ...list[0], commit: list.some((x) => x.commit), push: list.some((x) => x.push && !x.del), del: list.every((x) => x.del) }, hits, left };
    }
  }
  const a = builtIn ? { commit: true, push: true, all: true, adds: true, dir: "", ref: "HEAD", remote: "", del: false } : gitActionOf(command);
  if (!a) return null;
  const shell = scanShell(a, { builtIn });
  if (!shell) return { action: a, hits: [], left: [] };
  let out = "";
  try { out = String((await run(shell)) || ""); } catch { out = ""; }
  return { action: a, hits: scanAdded(addedLines(out)), left: leftUnread(out) };
}

/** The action's word: "commit", "push" or "commit and push". */
export const actionWord = (a) => (a && a.commit && a.push && !a.del ? "commit and push" : a && a.push && !a.del ? "push" : "commit");
const where = (h) => h.file + " line " + h.line + (h.commit ? " (commit " + h.commit.slice(0, 7) + ")" : "");
/** One plain line per hit, masked: "src/app.js line 12: GitHub PAT, ghp_••••". */
export const hitLines = (hits) => hits.map((h) => where(h) + ": " + h.kind + ", " + h.masked);

/** The card: tool secret_scan, its hits (masked), what would run. Always asks: no rule, mode or hook answers it. */
export function secretCard(id, hits, action, what, left = []) {
  const word = typeof action === "string" ? action : actionWord(action);
  return {
    tool: "secret_scan", id, action: word, what: String(what || "").slice(0, 300),
    hits: hits.slice(0, SHOW_MAX).map((h) => ({ file: String(h.file).slice(0, 300), line: h.line, kind: h.kind, masked: h.masked, ...(h.commit ? { commit: h.commit } : {}) })),
    ...(hits.length > SHOW_MAX ? { more: hits.length - SHOW_MAX } : {}),
    // (Nothing found, but not everything was read: asked too, with what was not read.)
    ...(left.length ? { left } : {}),
    why: !hits.length ? unreadWords(left) : "This " + word + " adds what looks like " + (hits.length === 1 ? "a secret" : hits.length + " secrets") + ". Secrets that leave this computer always ask first." + (left.length ? " " + unreadWords(left) : ""),
    strict: true, hooksMayAllow: false,
  };
}

/** What Coder is told when the person says no to a change too large to check. */
export const tooLargeTold = (left, word) => "Not run: " + unreadWords(left) + " The owner was asked and said not to " + word + " it. " + (/push/.test(word) ? "Push fewer commits at a time" : "Commit it in smaller parts") + ", or leave out what does not belong in the repository (build output, installed packages, data files) with .gitignore.";
/** What Coder is told when the person picks "Remove it". */
export function removeTold(hits, action) {
  const word = typeof action === "string" ? action : actionWord(action);
  const pushed = /push/.test(word);
  return "Not run: this " + word + " adds what looks like a secret, and the owner chose \"Remove it\":\n" + hitLines(hits).map((x) => "- " + x).join("\n") +
    "\nRemove each secret from the file (read it from an environment variable or a file git ignores instead), " +
    (pushed ? "take it out of the commits being pushed too (amend the commit, or rewrite the unpushed commits that hold it), " : "stage the change, ") +
    "then run the " + word + " again. Do not print the secret's value.";
}
/** What Coder is told where no one can answer (a scheduled run, a job from GitHub, a machine that cannot wait). */
export function noOneTold(hits, action) {
  const word = typeof action === "string" ? action : actionWord(action);
  return "Not run: this " + word + " adds what looks like a secret, and no one is here to say it is fine:\n" + hitLines(hits).map((x) => "- " + x).join("\n") +
    "\nSecrets that leave this computer always need a person's answer. Remove the secret (read it from an environment variable or a file git ignores) and try again, or leave it for the owner and say so in your answer.";
}
/** The chat's line under the step when it is held. */
export const heldShown = (hits, action) => "Not run · possible secret in this " + (typeof action === "string" ? action : actionWord(action)) + ": " + hitLines(hits.slice(0, 3)).join("; ") + (hits.length > 3 ? "; and " + (hits.length - 3) + " more" : "");
