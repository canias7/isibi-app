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
import { SECRET_RULES, secretLabel, privateKeyIn, hiddenChar } from "./coder-secretscan.mjs";

/** The most hits shown on a card (the rest are counted). */
export const SHOW_MAX = 8;
/** What is read of a diff at most (bytes, through `head -c`): a very large diff is scanned only this far. */
export const DIFF_MAX = 8_000_000;
/** The most commits a push's scan reads, and the most untracked files a commit's. */
export const COMMITS_MAX = 500;
export const UNTRACKED_MAX = 500;

const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
/** A git subcommand's position in a command's part: `git [-C dir] [-c k=v] [--opt] <sub>`. */
const GIT_SUB = /(^|[^\w.\/-])git((?:\s+(?:-C\s+(?:'[^']*'|"[^"]*"|\S+)|-c\s+\S+|--?[\w-]+(?:=\S+)?))*)\s+(commit|push|add)\b([^;&|\n]*)/g;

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
    if (words[1]) { const src = words[1].replace(/^\+/, "").split(":")[0]; if (/^[A-Za-z0-9._\/-]{1,200}$/.test(src) && !/\.\./.test(src)) ref = src; }
  }
  if (!commit && !push) return null;
  return { commit, push, all, adds, dir, ref: ref || "HEAD", remote, del };
}

/** The diff flags every scan uses: no colour, no outside diff program, no context lines, plain paths. */
const DF = "--no-color --no-ext-diff -U0";
const G = "git -c core.quotepath=off";
const untrackedCmd = () => G + " ls-files --others --exclude-standard | head -n " + UNTRACKED_MAX + " | while IFS= read -r f; do " + G + " diff " + DF + " --no-index -- /dev/null \"$f\"; done";
/** Shell text that prints the diff a commit (and/or push) would send: the parts above, each cut at DIFF_MAX. */
export function scanShell(a, { builtIn = false } = {}) {
  if (!a) return "";
  const parts = [];
  if (a.commit || builtIn) {
    if (a.all || a.adds || builtIn) parts.push("{ " + G + " diff " + DF + " HEAD 2>/dev/null || " + G + " diff " + DF + " --cached; }");
    else parts.push(G + " diff " + DF + " --cached");
    if (a.adds || builtIn) parts.push(untrackedCmd());
  }
  if ((a.push && !a.del) || builtIn) {
    const ref = a.ref && a.ref !== "HEAD" ? a.ref : "HEAD";
    const up = ref === "HEAD" ? "@{u}" : ref + "@{u}";
    const log = (range) => G + " log -p " + DF + " --format='commit %H' --max-count=" + COMMITS_MAX + " " + range;
    parts.push("if __u=$(" + G + " rev-parse --abbrev-ref --symbolic-full-name " + q(up) + " 2>/dev/null); then " + log("\"$__u\".." + q(ref)) + "; else " + log(q(ref) + " --not --remotes") + "; fi");
  }
  if (!parts.length) return "";
  const body = "{ " + parts.join("; ") + "; } 2>/dev/null | head -c " + DIFF_MAX;
  return a.dir ? "cd " + q(a.dir) + " 2>/dev/null && " + body : body;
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
const FAKE_WORDS = /example|sample|dummy|fake|placeholder|redacted|changeme|change_me|not[-_]?real|xxxx|your[-_]?(api[-_]?)?(key|token|secret)/i;
const LINE_FAKE = /\b(fake|dummy|example|sample|placeholder|mock(ed)?|made[- ]up|not[-_ ]?(a[-_ ])?real|test[-_ ]?(key|token|secret|value))\b/i;
/** In a test or example file, a value spelled in words ("sk_live_51HmY0aKeyForTheWeather") is a made-up one. */
const WORDY_CASED = /(?:[A-Z][a-z]{2,}){3,}|(?:[a-z]{3,}[_-]){2,}[a-z]{3,}/;
const WORDY_WORDS = /secret|token|value|shared|passw|apikey/i;
const wordy = (v) => WORDY_CASED.test(v) || WORDY_WORDS.test(v);
/** Whether a value is plainly made up: a word that says so, a run of one character, a counting run, very few different characters. */
export function looksFake(value) {
  const v = String(value || "");
  if (FAKE_WORDS.test(v)) return true;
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

/** Scan what a command would commit or push. `run(shell)` returns its output. → { action, hits } or null when no git action. */
export async function scanCommand(command, run, { builtIn = false } = {}) {
  const a = builtIn ? { commit: true, push: true, all: true, adds: true, dir: "", ref: "HEAD", remote: "", del: false } : gitActionOf(command);
  if (!a) return null;
  const shell = scanShell(a, { builtIn });
  if (!shell) return { action: a, hits: [] };
  let out = "";
  try { out = String((await run(shell)) || ""); } catch { out = ""; }
  return { action: a, hits: scanAdded(addedLines(out)) };
}

/** The action's word: "commit", "push" or "commit and push". */
export const actionWord = (a) => (a && a.commit && a.push && !a.del ? "commit and push" : a && a.push && !a.del ? "push" : "commit");
const where = (h) => h.file + " line " + h.line + (h.commit ? " (commit " + h.commit.slice(0, 7) + ")" : "");
/** One plain line per hit, masked: "src/app.js line 12: GitHub PAT, ghp_••••". */
export const hitLines = (hits) => hits.map((h) => where(h) + ": " + h.kind + ", " + h.masked);

/** The card: tool secret_scan, its hits (masked), what would run. Always asks: no rule, mode or hook answers it. */
export function secretCard(id, hits, action, what) {
  const word = typeof action === "string" ? action : actionWord(action);
  return {
    tool: "secret_scan", id, action: word, what: String(what || "").slice(0, 300),
    hits: hits.slice(0, SHOW_MAX).map((h) => ({ file: String(h.file).slice(0, 300), line: h.line, kind: h.kind, masked: h.masked, ...(h.commit ? { commit: h.commit } : {}) })),
    ...(hits.length > SHOW_MAX ? { more: hits.length - SHOW_MAX } : {}),
    why: "This " + word + " adds what looks like " + (hits.length === 1 ? "a secret" : hits.length + " secrets") + ". Secrets that leave this computer always ask first.",
    strict: true, hooksMayAllow: false,
  };
}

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
