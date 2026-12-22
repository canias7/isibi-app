// THE GIT COMMAND A PERSON'S RULE MEANS (2026-12-22): git takes options of its own before its command, `git -C dir push`,
// `git -c key=value push -f`, `git --no-pager push`, and may be named by a path, `git.exe` or `git-push`; a deny or ask rule on
// `git push`, the Permissions page's rows too, was written past by any of them. Here a git command is said again the plain way,
// `git push …`, with an alias put in where it can be seen (`-c alias.x=push`, a setting in the environment, the repository's or the
// person's own git settings), and with a push that forces or a hard reset said with its option first, as those rows' rules read.
//
// FOR DENY AND ASK RULES ONLY. An allow rule never reads these: `-c`, `--exec-path` and an alias can make git run a program, so
// `Bash(git status)` does not allow `git -c core.pager=… status` (coder-perms.mjs allowTexts keeps its one form, a plain -C).
/** git's options before its command that take the next word. */
const VALUED = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix", "--attr-source"]);
/** The same as text, for the checks that read a command with an expression: options between `git` and its command. */
const VAL = "(?:\"[^\"]*\"|'[^']*'|[^\\s\"'])+";
export const GIT_OPTS_SRC = "(?:\\s+(?:(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env|--super-prefix|--attr-source)\\s+" + VAL + "|(?!(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env|--super-prefix|--attr-source)\\s)--?[\\w-]+(?:=" + VAL + ")?))*";
/** `git` at the start of a part, however it is named: git, git.exe, /usr/bin/git, "C:\Program Files\Git\cmd\git.exe". One group. */
export const GIT_NAME_SRC = "(^|[^\\w.-])git(?:\\.exe)?[\"']?";

/** git's own commands: an alias never takes one's place, so only another word is looked up. */
const OWN = new Set("add am annotate apply archive bisect blame branch bundle cat-file check-attr check-ignore check-mailmap check-ref-format checkout checkout-index cherry cherry-pick citool clean clone column commit commit-graph commit-tree config count-objects credential describe diff diff-files diff-index diff-tree difftool fast-export fast-import fetch fetch-pack filter-branch fmt-merge-msg for-each-ref for-each-repo format-patch fsck gc get-tar-commit-id grep gui hash-object help hook index-pack init init-db instaweb interpret-trailers log ls-files ls-remote ls-tree mailinfo mailsplit maintenance merge merge-base merge-file merge-index merge-tree mergetool mktag mktree multi-pack-index mv name-rev notes pack-objects pack-redundant pack-refs patch-id prune prune-packed pull push quiltimport range-diff read-tree rebase receive-pack reflog refs remote repack replace replay request-pull rerere reset restore rev-list rev-parse revert rm send-email send-pack shell shortlog show show-branch show-index show-ref sparse-checkout stage stash status stripspace submodule subtree switch symbolic-ref tag unpack-file unpack-objects update-index update-ref update-server-info upload-archive upload-pack var verify-commit verify-pack verify-tag version whatchanged worktree write-tree".split(" "));

const word = (t) => ({ text: t, raw: t });
const unknown = (w) => !!(w && (w.expand || w.subst));
const isGit = (n) => /^git$/i.test(n);
const nameOf = (t) => String(t ?? "").replace(/^.*[\\/]/, "").replace(/\.exe$/i, "");
/** Whether a push overwrites what is on the remote: --force and its kin, -f in a bundle of letters, --mirror, or a `+ref`. */
export const pushForces = (args) => args.some((w) => /^--(force|force-w[a-z-]*|force-i[a-z-]*|mir[a-z]*)(=.*)?$/.test(w) || (/^-[a-zA-Z]+$/.test(w) && w.includes("f")) || /^\+./.test(w));

/**
 * What a command sets that git reads, over all its parts: aliases by name (small letters), from the environment's own settings
 * (GIT_CONFIG_KEY_0 …, GIT_CONFIG_PARAMETERS) and `git config alias.x …` before it is used; and GIT_DIR, GIT_CONFIG_GLOBAL.
 * `lists`: each part's words, as text.
 */
export function gitSettingsIn(lists) {
  const aliases = new Map(), keys = new Map(), values = new Map(), env = {};
  const add = (k, v) => { const n = aliasName(k); if (n && typeof v === "string") aliases.set(n, [...(aliases.get(n) || []), v]); };
  for (const list of lists) {
    list.forEach((t, i) => {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(t);
      if (m) {
        const n = /^GIT_CONFIG_(KEY|VALUE)_(\d+)$/.exec(m[1]);
        if (n) (n[1] === "KEY" ? keys : values).set(n[2], m[2]);
        else if (m[1] === "GIT_CONFIG_PARAMETERS") for (const p of m[2].matchAll(/'(alias\.[^'=]+)'?='?([^']*)'/gi)) add(p[1], p[2]);
        else if (/^GIT_(DIR|CONFIG_GLOBAL|CONFIG_SYSTEM)$/.test(m[1])) env[m[1]] = m[2];
        env["$" + m[1]] = m[2];
      } else if (/^alias\../i.test(t) && list.slice(0, i).includes("config") && list[i + 1] !== undefined) add(t, list[i + 1]);
    });
  }
  for (const [n, k] of keys) if (values.has(n)) add(k, values.get(n));
  return { aliases, env };
}
/** `alias.X` or `alias.X.command` (git 2.52's longer form) → x; "" for another setting. */
const aliasName = (key) => { const m = /^alias\.(.+?)(?:\.command)?$/i.exec(String(key || "").trim()); return m ? m[1].toLowerCase() : ""; };

/**
 * The plain forms of one git command: arrays of words (`{ text, raw }`), none for another program. `words` start at the program.
 *  - `settings`: gitSettingsIn's; - `lookup(name, at)`: an alias in git's own settings (local-git.mjs gitAliasAt), `at` = { dirs, gitDir, files, env };
 *  - `split(text)`: an alias's words; - `shell(text)`: called with each command text git hands to a shell (`!…`, `rebase -x …`).
 */
export function gitForms(words, { settings = null, lookup = null, split = (t) => t.trim().split(/\s+/).map(word), shell = null } = {}, depth = 0) {
  if (!words || !words[0] || depth > 8) return [];
  const name = nameOf(words[0].text), G = word("git"), dashed = /^git-([a-z][a-z-]*)$/i.exec(name);
  if (!isGit(name) && !dashed) return [];
  const at = { dirs: [], gitDir: (settings && settings.env.GIT_DIR) || "", files: [], env: (settings && settings.env) || {} };
  const inline = new Map();
  const setting = (k, v) => { const n = aliasName(k); if (n) inline.set(n, v); else if (/^include\.path$/i.test(k)) at.files.push(v); };
  let k = 1;
  if (!dashed) for (; k < words.length; k++) {
    const w = words[k], t = w.text;
    // (A word worked out when it runs, `git $OPTS push`, may be such an option: looked past.)
    if (unknown(w) && !t.startsWith("-") && k + 1 < words.length) continue;
    if (!t.startsWith("-")) break;
    const eq = t.startsWith("--") ? t.indexOf("=") : -1, key = eq > 0 ? t.slice(0, eq) : t;
    let v = eq > 0 ? t.slice(eq + 1) : null;
    if (eq < 0 && VALUED.has(t)) { v = words[k + 1] ? words[k + 1].text : ""; k++; }
    if (v === null) continue;
    if (key === "-C") { if (!unknown(words[k])) at.dirs.push(v); }
    else if (key === "--git-dir") at.gitDir = v;
    else if (key === "-c") { const e = v.indexOf("="); if (e > 0) setting(v.slice(0, e), v.slice(e + 1)); }
    else if (key === "--config-env") { const e = v.lastIndexOf("="), got = e > 0 && settings ? settings.env["$" + v.slice(e + 1)] : undefined; if (got !== undefined) setting(v.slice(0, e), got); }
  }
  const rest = dashed ? [word(dashed[1].toLowerCase()), ...words.slice(1)] : words.slice(k);
  if (!rest.length) return [];
  const sub = rest[0].text, args = rest.slice(1), texts = args.map((x) => x.text), out = [[G, ...rest]];
  // (The plumbing a push is made of, and subtree's push, send commits as well.)
  const push = sub === "push" ? args : sub === "send-pack" || sub === "http-push" ? args : sub === "subtree" && texts.includes("push") ? args.filter((x) => x.text !== "push") : null;
  if (push) { if (sub !== "push") out.push([G, word("push"), ...push]); if (pushForces(texts)) out.push([G, word("push"), word("--force"), ...push]); }
  // (git takes the start of a long option for the whole: --har is --hard.)
  if (sub === "reset" && texts.some((x) => /^--ha(r|rd)?$/.test(x))) out.push([G, rest[0], word("--hard"), ...args.filter((x) => !/^--ha(r|rd)?$/.test(x.text))]);
  // WHAT GIT RUNS FOR SOMEONE ELSE: rebase -x, submodule foreach, bisect run.
  if (shell) {
    const run = (ws) => { const t = ws.map((x) => x.text).join(" ").trim(); if (t) shell(t, depth + 1); };
    if (sub === "rebase") args.forEach((x, i) => { const m = /^(?:--exec=|-x)([\s\S]+)$/.exec(x.text); if (m) run([word(m[1])]); else if ((x.text === "-x" || x.text === "--exec") && args[i + 1]) run([args[i + 1]]); });
    if (sub === "submodule" && texts.includes("foreach")) { let j = texts.indexOf("foreach") + 1; while (texts[j] && texts[j].startsWith("-")) j++; run(args.slice(j)); }
    if (sub === "bisect" && texts[0] === "run") run(args.slice(1));
  }
  if (dashed || OWN.has(sub) || unknown(rest[0])) return out;
  const low = sub.toLowerCase(), said = [];
  if (inline.has(low)) said.push(inline.get(low));
  if (settings) said.push(...(settings.aliases.get(low) || []));
  if (!said.length && lookup) { try { said.push(...(lookup(sub, at) || [])); } catch { /* none can be read */ } }
  for (const v of said) {
    const t = String(v || "").trim();
    if (!t) continue;
    if (t.startsWith("!")) { if (shell) shell(t.slice(1) + " " + args.map((x) => x.raw).join(" "), depth + 1); continue; }
    // (An alias of an alias; what the first was set with goes along.)
    const keep = [...inline].flatMap(([n, x]) => (n === low ? [] : [word("-c"), word("alias." + n + "=" + x)]));
    out.push(...gitForms([G, ...keep, ...at.dirs.flatMap((d) => [word("-C"), word(d)]), ...split(t), ...args], { settings, lookup, split, shell }, depth + 1));
  }
  return out;
}
