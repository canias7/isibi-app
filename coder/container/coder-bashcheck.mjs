// CLAUDE CODE'S CHECKS ON A COMMAND, BEFORE AND AFTER IT RUNS (tool 4, bash; the owner, 2026-11-09: "do all of those and
// double check again against the claude code docs pls"). Each is read from Claude Code's docs and from Claude Code 2.1.319
// itself (its words, tried for real on 2026-11-09), on the command as coder-shell.mjs reads it.
import { deviceDriveMsys, driveMsys, sameWinName, winCriticalMsys, winNetworkOrDevice, winPathKind, plainWinPath, relInside } from "./coder-winpath.mjs";
import { msysToWin } from "./coder-winshell.mjs";
import { posix, win32 as pathWin } from "node:path";
import { lstatSync, readlinkSync, statSync, readdirSync, realpathSync } from "node:fs";
import { parseShell, unwrapped, leadWords, topTexts, basename } from "./coder-shell.mjs";
import { MAC_KERNEL_DIRS } from "./coder-cmdsafety.mjs";
export { MAC_KERNEL_DIRS, macKernelPath, FIND_PRUNE_DELETE, findPruneDelete } from "./coder-cmdsafety.mjs";

// ── WHAT AN EXIT CODE MEANS ──────────────────────────────────────────────────
// Claude Code's tools reference: "A command that exits 1 counts as a valid result for the Bash tool only when Claude Code
// recognizes exit code 1 as a benign outcome for that command: grep, rg, egrep, fgrep, find, diff, test, and [, plus git
// diff and git grep. Every other command that exits 1 counts as a failure". Its own table (2.1.319): grep, rg, egrep and
// fgrep "No matches found", find "Some directories were inaccessible", diff "Files differ", test and [ "Condition is
// false"; git diff "Files differ", git grep "No matches found"; for these an exit code of 2 or more is the failure. The
// command that decides is the last one (`jg(e).at(-1)`).
const BENIGN_ONE = new Map([["grep", "No matches found"], ["rg", "No matches found"], ["egrep", "No matches found"], ["fgrep", "No matches found"], ["find", "Some directories were inaccessible"], ["diff", "Files differ"], ["test", "Condition is false"], ["[", "Condition is false"]]);
/** git's own options before its subcommand (git -C dir diff, git -c a=b grep …). */
const GIT_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--config-env", "--super-prefix"]);
export function gitSubcommand(words) {
  for (let k = 1; k < words.length; k++) {
    const t = words[k];
    if (GIT_WITH_VALUE.has(t)) { k++; continue; }
    if (t.startsWith("-")) continue;
    return t;
  }
  return "";
}
/** `{ isError, message }` for a command's exit code, as Claude Code reads it. */
export function exitMeaning(command, code) {
  if (!Number.isInteger(code)) return { isError: true, message: "" };
  // (The whole command read at once, so a here-document's lines and a comment are never taken for the last command.)
  const cmds = (parseShell(String(command || "")).commands || []).filter((c) => !c.inScript);
  const lastTop = cmds.reduce((n, c) => Math.max(n, c.top), 0);
  const words = unwrapped(cmds.find((c) => c.top === lastTop)?.words || []).map((w) => w.text);
  const prog = basename(words[0] || "");
  let meaning = BENIGN_ONE.get(prog);
  if (prog === "git") { const sub = gitSubcommand(words); meaning = sub === "diff" ? "Files differ" : sub === "grep" ? "No matches found" : undefined; }
  if (meaning !== undefined) return { isError: code >= 2, message: code === 1 ? meaning : "" };
  return { isError: code !== 0, message: code !== 0 ? "Command failed with exit code " + code : "" };
}

// ── SLEEP ────────────────────────────────────────────────────────────────────
// Claude Code 2.1.319 refuses a foreground command whose first part is `sleep N` with N of 25 seconds or more (tried:
// "Blocked: standalone sleep 30. …", "Blocked: sleep 26 followed by: echo hi. …"), and never moves a command that
// starts with `sleep` to the background at its timeout (its docs: "unless the command starts with sleep").
export const SLEEP_BLOCK_S = 25;
// (Claude Code 2.1.336, tried on 2026-12-04 and read in its program: that is its ONLY sleep refusal. The first part of the
// command must be exactly `sleep <number>` (digits, a fraction allowed, no unit: `sleep 1m` is not looked at), the number 25
// or more; `sleep 24; echo ok`, a lone `sleep 20` and a lone `sleep 3` all run there. Coder also refused a lone `sleep N` of
// 2 to 24 seconds, from 2.1.300's words, which the program no longer has: taken out, live test 1204 item 10.)
export function sleepBlocked(command) {
  const parts = topTexts(command);
  if (!parts.length) return "";
  const m = /^sleep\s+(\d+(?:\.\d*)?)\s*$/.exec(parts[0].trim());
  if (!m) return "";
  const n = parseFloat(m[1]);
  if (!(n >= SLEEP_BLOCK_S)) return "";
  const rest = parts.slice(1).join(" ").trim();
  const what = rest ? "sleep " + n + " followed by: " + rest : "standalone sleep " + n;
  // (Claude Code 2.1.322's words, with Coder's name for its Monitor tool; Bash docs pass 9.)
  return "Blocked: " + what + ". To wait for a condition, use monitor with an until-loop (e.g. `until <check>; do sleep 2; done`). To wait for a command you started, use run_in_background: true. Do not chain shorter sleeps to work around this block.";
}
export function leadsWithSleep(command) {
  const parts = topTexts(command);
  const first = parts[0] ? parts[0].trim().split(/\s+/)[0] : "";
  return first === "sleep";
}

// ── THE FILES A COMMAND WRITES ───────────────────────────────────────────────
// Claude Code's permissions docs, Redirections: "for > file, >> file, or 2> file, the check covers … protected paths, and
// the working directories"; "Claude Code also checks the files a tee command writes, including in a pipeline such as
// make | tee build.log"; "Targets with no file behind them aren't checked: /dev/null, file-descriptor forms such as 2>&1".
// `afterCd`: a `cd` (or pushd) ran earlier in the same command, so a relative target's folder is not certain.
const NO_FILE = new Set(["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty"]);
export function writeTargets(command) {
  const r = parseShell(command);
  const out = [];
  let cdSeen = false;
  const add = (word, how) => {
    if (!word || NO_FILE.has(word.text) || /^&?-?\d*$/.test(word.text) && how === "dup") return;
    out.push({ path: word.text, raw: word.raw, unsure: word.expand || word.glob || word.subst, afterCd: cdSeen, how });
  };
  for (const c of r.commands) {
    const w = unwrapped(c.words);
    const prog = w[0] ? basename(w[0].text) : "";
    for (const x of c.redirects) {
      if (x.heredoc || !x.target) continue;
      if (x.op === ">&" || x.op === "<&") { if (/^\d+$|^-$/.test(x.target.text)) continue; if (x.op === "<&") continue; }
      if (x.op.includes(">") || x.op === "<>") add(x.target, x.op);
    }
    if (prog === "tee") {
      for (let k = 1; k < w.length; k++) { const t = w[k].text; if (t === "--") continue; if (t.startsWith("-") && t.length > 1) continue; add(w[k], "tee"); }
    }
    if (prog === "cd" || prog === "pushd" || prog === "popd" || prog === "chdir") cdSeen = true;
  }
  return { ok: r.ok, targets: out };
}

// ── WHERE A PATH REALLY LEADS ────────────────────────────────────────────────
/**
 * A PATH WITH ITS LINKS FOLLOWED (Bash docs pass 3, the owner, 2026-11-10: "Ok yes do that"; Claude Code's permissions
 * docs, Symlinks: "When a file path Claude requests goes through a symlink, the permission check covers two paths: the one
 * Claude requested and the file it resolves to"; a write through a link that "resolves outside the working directories", or
 * "to a protected path that the requested path doesn't name", is asked about). Every link on the way is followed, the last
 * one too (a link to nothing yet still says where a write would land); what isn't there yet is kept as written. "" when it
 * can't be worked out: a loop, more than 40 links, a link that can't be read. Read on Coder's machine, where the AI's
 * commands see the same folders at the same places (the admin sandbox shows them where they are).
 */
/**
 * WHAT A WILDCARD NAMES ON THIS MACHINE (2026-12-18), for holding the owner's Read and Edit rules to it: a full pattern such as
 * "/work/app/.en?" or "/work/app/*\/.env" → the full paths the shell would put in its place, as bash does it by default (`*`
 * and `?` never match a name's leading dot unless the pattern's part starts with one; `[...]` and `[!...]` sets; a backslash
 * keeps the next character as it is). [] when it names nothing; null when that can't be known (the folder it starts from is
 * not there, a character class such as [:alpha:], more than `max` names looked at).
 */
export function expandGlob(pattern, { readdir = readdirSync, stat = statSync, lstat = lstatSync, max = 5000, win = WIN } = {}) {
  if (typeof pattern !== "string" || !pattern.startsWith("/")) return null;
  const segs = pattern.split("/").filter((x) => x !== "" && x !== ".");
  if (segs.includes("..")) return null;
  const first = segs.findIndex(globbed);
  if (first < 0) return [pattern];
  const base = "/" + segs.slice(0, first).join("/");
  try { if (!stat(onDisk(base, win)).isDirectory()) return null; } catch { return null; }
  let cur = [base === "/" ? "" : base], looked = 0;
  for (let i = first; i < segs.length; i++) {
    const seg = segs[i], next = [];
    if (!globbed(seg)) for (const c of cur) next.push(c + "/" + unescapeGlob(seg));
    else {
      const re = globSegmentRe(seg);
      if (!re) return null;
      for (const c of cur) {
        let names;
        try { names = readdir(onDisk(c || "/", win)); } catch { continue; }
        for (const n of names) {
          if (++looked > max) return null;
          const name = String(n);
          if (name.startsWith(".") && !seg.startsWith(".")) continue;
          if (re.test(name)) next.push(c + "/" + name);
        }
      }
    }
    cur = next;
    if (!cur.length) return [];
  }
  return cur.filter((p) => { try { lstat(onDisk(p, win)); return true; } catch { return false; } });
}
/** Whether one part of a path has an unescaped wildcard. */
function globbed(seg) {
  for (let k = 0; k < seg.length; k++) { if (seg[k] === "\\") { k++; continue; } if (seg[k] === "*" || seg[k] === "?" || seg[k] === "[") return true; }
  return false;
}
const unescapeGlob = (seg) => seg.replace(/\\(.)/g, "$1");
/** One part of a pattern as a regular expression for one name; null for what isn't handled ([:class:], [=x=], [.x.]). */
function globSegmentRe(seg) {
  let out = "";
  const esc = (c) => c.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
  for (let k = 0; k < seg.length; k++) {
    const c = seg[k];
    if (c === "\\") { k++; if (k < seg.length) out += esc(seg[k]); continue; }
    if (c === "*") { out += "[^/]*"; continue; }
    if (c === "?") { out += "[^/]"; continue; }
    if (c === "[") {
      let j = k + 1, neg = false;
      if (seg[j] === "!" || seg[j] === "^") { neg = true; j++; }
      let body = "", first = true;
      while (j < seg.length && (seg[j] !== "]" || first)) {
        if (seg[j] === "[" && /[:=.]/.test(seg[j + 1] || "")) return null;
        const ch = seg[j] === "\\" && j + 1 < seg.length ? seg[++j] : seg[j];
        if (ch === "-" && body && seg[j + 1] && seg[j + 1] !== "]") { body += "-"; first = false; j++; continue; }
        body += ch === "-" ? "\\-" : esc(ch);
        first = false;
        j++;
      }
      if (j >= seg.length) { out += "\\["; continue; }
      out += "[" + (neg ? "^" : "") + body + "]";
      k = j;
      continue;
    }
    out += esc(c);
  }
  try { return new RegExp("^" + out + "$"); } catch { return null; }
}
/** Whether a path is a folder on this machine: true, false for anything else that is there, null when nothing is or it can't be read. */
export function isFolder(p, { stat = statSync, win = WIN } = {}) {
  try { return stat(onDisk(p, win)).isDirectory(); } catch { return null; }
}
/** Whether something is at a full path on this machine, its links followed (the read block checks only words that name one). */
export function pathExists(p, { stat = statSync, win = WIN } = {}) {
  if (typeof p !== "string" || !p.startsWith("/")) return false;
  try { stat(onDisk(p, win)); return true; } catch { return false; }
}
const WIN = process.platform === "win32";
/** A path of the shell checks as this machine opens it: on Windows, Git Bash's `/d/x` is `D:\x` (Node reads it as a folder called d). FC30. */
const onDisk = (p, win) => (win ? msysToWin(p) : p);
const WIN_DRIVE = /^(?:([A-Za-z]):(?=[\\/]|$)|\/(?:cygdrive\/)?([A-Za-z])(?=\/|$))/;
/**
 * A WINDOWS DRIVE PATH WITH ITS LINKS FOLLOWED (FC30, 2026-12-22): junctions and links, in any spelling, `/d/x`, `D:\x` or `D:/x`,
 * given back in the spelling it came in. Before, `/d/x` was looked up as a folder called d, never there, so a link was never
 * seen, and `D:\x` was no path at all. A link to another computer is not followed there (looking would contact it): its place
 * is given as `//server/share/…`. A drive mounted in a folder is that folder. "" as realPath.
 */
function realWinPath(p, { lstat, readlink, max, long }) {
  const m = WIN_DRIVE.exec(p), msys = !m[1], sep = !msys && p.includes("\\") ? "\\" : "/";
  const split = (x) => x.split(/[\\/]+/).filter((y) => y && y !== ".");
  const todo = split(p.slice(m[0].length));
  let drive = m[1] || m[2], cur = [], hops = 0;
  const out = () => {
    const all = cur.slice();
    for (const x of todo) { if (x === "..") all.pop(); else all.push(x); }
    return msys ? "/" + [drive, ...all].join("/") : drive + ":" + sep + all.join(sep);
  };
  while (todo.length) {
    const seg = todo.shift();
    if (seg === "..") { cur.pop(); continue; }
    const at = drive.toUpperCase() + ":\\" + [...cur, seg].join("\\");
    let st = null;
    try { st = lstat(at); } catch { st = null; }
    if (!st) { todo.unshift(seg); return out(); }
    // (A short 8.3 name, ENV~1, by the long one the disk keeps for it: a deny rule on .env knew only that one. 2026-12-22.)
    if (!st.isSymbolicLink()) { let name = seg; if (/~\d/.test(seg)) { try { name = pathWin.basename(String(long(at))) || seg; } catch { name = seg; } } cur.push(name); continue; }
    if (++hops > max) return "";
    let to = "";
    try { to = plainWinPath(String(readlink(at))); } catch { return ""; }
    if (!to) return "";
    if (/^[\\/]{2}[?.][\\/]Volume\{/i.test(to)) { cur.push(seg); continue; }
    if (winNetworkOrDevice(to)) { const net = winPathKind(to).path; return /^[\\/]{2}[^?.\\/]/.test(net) ? "//" + [...split(net), ...todo].join("/") : ""; }
    const d = /^([A-Za-z]):/.exec(to);
    if (d) { drive = msys ? d[1].toLowerCase() : d[1].toUpperCase(); cur = []; to = to.slice(2); } else if (/^[\\/]/.test(to)) cur = [];
    todo.unshift(...split(to));
  }
  return out();
}
export function realPath(p, { lstat = lstatSync, readlink = readlinkSync, max = 40, win = WIN, long = realpathSync.native } = {}) {
  if (win && typeof p === "string" && WIN_DRIVE.test(p)) return realWinPath(p, { lstat, readlink, max, long });
  if (typeof p !== "string" || !p.startsWith("/")) return "";
  const todo = p.split("/").filter((x) => x && x !== ".");
  let cur = "", hops = 0;
  while (todo.length) {
    const seg = todo.shift();
    if (seg === "..") { cur = cur.slice(0, cur.lastIndexOf("/")); continue; }
    // (Never into macOS's /.vol, /.nofollow or /.resolve, by its own path or through a link: it can reach a network mount,
    // and where it leads can't be known before it is approved. "", as for a link that can't be followed. 2026-12-19.)
    if (!cur && MAC_KERNEL_DIRS.includes(seg)) return "";
    const next = cur + "/" + seg;
    let st = null;
    try { st = lstat(next); } catch { st = null; }
    if (!st) {
      const out = cur.split("/").filter(Boolean);
      for (const r of [seg, ...todo]) { if (r === "..") out.pop(); else if (r !== ".") out.push(r); }
      return "/" + out.join("/");
    }
    if (st.isSymbolicLink()) {
      if (++hops > max) return "";
      let to = "";
      try { to = String(readlink(next)); } catch { return ""; }
      if (!to) return "";
      if (to.startsWith("/")) cur = "";
      todo.unshift(...to.split("/").filter((x) => x && x !== "."));
      continue;
    }
    cur = next;
  }
  return cur || "/";
}
/**
 * WHERE A WINDOWS PATH REALLY IS (2026-12-22, FC24): `/c/x/y`, every link and junction on the way followed, given back in that
 * spelling; what is not there yet as it is named; "" for a link that leads nowhere. (Its names as the disk has them, short 8.3 ones made long, and what is not there yet too, for the memory folder.)
 */
export function realDrivePath(p, { real = realpathSync.native, lstat = lstatSync } = {}) {
  const rest = [];
  for (let at = msysToWin(String(p || "")); ; ) {
    try { return driveMsys(pathWin.join(real(at), ...rest)); } catch { /* not there, or a link to nowhere */ }
    try { if (lstat(at).isSymbolicLink()) return ""; } catch { /* not there */ }
    const up = pathWin.dirname(at);
    if (!at || up === at) return "";
    rest.unshift(pathWin.basename(at)); at = up;
  }
}
/**
 * WHERE A PATH LEADS, as the chat's folders name it: `realPath`, given back under a working folder's own name when that
 * folder is itself reached through a link (so its files don't look as if they led out of it). "" as realPath.
 */
export function leadsTo(full, workdirs = [], real = realPath) {
  const to = real(full);
  if (!to) return "";
  for (const w of workdirs) {
    if (typeof w !== "string" || !w) continue;
    // (A Windows folder, `D:\proj`, and a path the checks spell `/d/proj/x`: relInside reads both. FC30.)
    const rw = real(w), rel = rw && rw !== w ? relInside(rw, to) : null;
    if (rel !== null) { const top = (full.startsWith("/") && driveMsys(w)) || w; return rel ? top.replace(/[\\/]+$/, "") + (top.includes("\\") ? "\\" : "/") + (top.includes("\\") ? rel.replace(/\//g, "\\") : rel) : top; }
  }
  return to;
}

// ── DANGEROUS REMOVALS ───────────────────────────────────────────────────────
// Claude Code's permission-modes docs, Critical paths: "Critical paths are the directories Claude Code protects from rm
// and rmdir commands, such as the filesystem root, your home directory, and your working directory". In auto mode, away
// from a terminal, Claude Code "denies it"; Coder asks no one about commands, so it does the same. Claude Code's own
// words (2.1.319) for each kind; those of a variable target, a backslash, a top-level name and a mounted drive, and "rmdir"
// for an rmdir, as Claude Code 2.1.325's raw program has them (2026-11-14, round 3).
const NEEDS = " This requires explicit approval and cannot be auto-allowed by permission rules.";
export const RM_UNCHECKED = "This command could not be checked for dangerous rm operations: the shell may read it differently than it was parsed. This requires explicit approval.";
// (A command with no rm in it that the check cannot read: Claude Code 2.1.327's refusal, from its program (2.1.328), with
// Coder's name and "the owner"; a harmless one may be sent again in plain syntax. M-a-19.)
export const RM_UNCHECKED_NO_RM = "Coder can't be sure it read this command the way the shell will, so it can't rule out a dangerous removal. This requires explicit approval. A command that deletes nothing can be sent again in plain syntax that bash and zsh both read, and that is not a workaround. A command that deletes anything, by rm or any other means, needs the owner: do not send that part again.";
const SYSTEM_WHY = "This command would remove a critical system directory.";
const WORKSPACE_WHY = "This command would remove a workspace directory (the working directory, an additional working directory, or one of their parent directories).";
const MOUNT_WHY = "This command would remove a mounted drive, the folder that holds mounted drives, or a file or folder at the top level of a drive.";
const GLOB_DEEP_WHY = "This command's glob pattern traverses directories that cannot be statically enumerated.";
const CD_GLOB_WHY = "This command changes directories before the removal, so the relative glob target cannot be statically resolved.";
const SUBST_WHY = "Dangerous rm operation detected: the target is the output of a command substitution (`$(...)` or backticks) and cannot be checked before the command runs." + NEEDS + "\n\nRun the substitution on its own first, then remove the literal paths it prints.";
const SCRIPT_WHY = "Dangerous rm operation in a shell -c script: its target is built from a variable or command output known only when it runs, and if that is empty the rm can reach a directory like / or your home directory." + NEEDS + " Pass a literal path, or guard the value with ${NAME:?}.";
const BACKSLASH_WHY = "A backslash-only target is the drive root in Git Bash on Windows.";
/** Names a variable may stand before, which make a removal of a top-level folder when the variable is empty (Claude Code: "such as mnt, tmp, usr, or Users"). */
const TOP_NAMES = new Set(["bin", "boot", "data", "dev", "etc", "home", "lib", "lib32", "lib64", "media", "mnt", "opt", "proc", "root", "run", "sbin", "snap", "srv", "sys", "tmp", "usr", "var", "work", "Users", "Applications", "Library", "System", "Volumes", "private"]);
/** Substitutions that print a folder: a variable set from one names the working directory or the repository's root. */
const DIR_SUBST = /^\$\(\s*(pwd(\s+-[LP])?|git\s+rev-parse\s+--show-(toplevel|cdup|prefix)|dirname\b[^)]*|realpath\b[^)]*|readlink\s+-f\b[^)]*|cd\b[^)]*&&\s*pwd)\s*\)$|^`\s*pwd\s*`$/;

// (Claude Code 2.1.325's raw program, 2026-11-14, round 3: "rm" or "rmdir", as the command is; after the backslash-only,
// top-level-name and mounted-drive refusals a paragraph of advice of their own, `then`.)
const say = (target, why, prog = "rm", then = "") => "Dangerous " + prog + " operation detected: '" + target + "'\n\n" + why + NEEDS + (then ? "\n\n" + then : "");
const BACKSLASH_THEN = "Write the directory you mean as a path, for example /c/work/build or C:/work/build.";
const LITERAL_THEN = "Use a literal absolute path instead.";
const MOUNT_THEN = "If you meant something deeper inside, name it by its full path.";

// ── A TARGET THAT IS A SHELL VARIABLE, IN CLAUDE CODE 2.1.325'S WORDS (its jRe, from its raw program; 2026-11-14, round 3) ─────
// The command as written from rm on ("Dangerous rm operation detected in `rm -rf "$DIR"/*`"), what the variable is set from
// when the command sets it from a folder, and its advice: guard the variable, bind a positional, or use a literal path.
/** Variables that are normally set: a `${NAME:?}` guard on one would not stop the removal (Claude Code's list). */
const NORMALLY_SET = new Set(["HOME", "USERPROFILE", "HOMEPATH", "HOMEDRIVE", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "APPDATA", "LOCALAPPDATA", "SYSTEMDRIVE", "SYSTEMROOT", "WINDIR", "PROGRAMFILES", "PROGRAMW6432", "PROGRAMDATA", "ALLUSERSPROFILE", "PUBLIC", "HOMESHARE", "XDG_RUNTIME_DIR", "PWD", "OLDPWD", "TMPDIR", "TMP", "TEMP"]);
/** The most of the command, or of a variable's value, shown (Claude Code's 120 characters, then "…"). */
const SHOWN_MAX = 120;
const cutShown = (s) => { let c = s.slice(0, SHOWN_MAX); if (/[\uD800-\uDBFF]$/.test(c)) c = c.slice(0, -1); return c; };
/**
 * Words as Claude Code shows them: each unquoted $( … ) or `…` as "$(…)", white space and control characters as one space.
 * (Inside quotes it keeps them as written, as Claude Code's first reading does.)
 */
export function shownWords(text) {
  const s = String(text);
  let out = "", q = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\" && q !== "'") { out += ch + (s[i + 1] ?? ""); i++; continue; }
    if (q) { if (ch === q) q = null; out += ch; continue; }
    if (ch === "'" || ch === "\"") { q = ch; out += ch; continue; }
    if (ch === "`") { const e = s.indexOf("`", i + 1); if (e > i) { out += "$(\u2026)"; i = e; continue; } }
    if (ch === "$" && s[i + 1] === "(" && s[i + 2] !== "(") {
      let level = 0, j = i + 1;
      for (; j < s.length; j++) { if (s[j] === "(") level++; else if (s[j] === ")" && --level === 0) break; }
      if (j < s.length) { out += "$(\u2026)"; i = j; continue; }
    }
    out += ch;
  }
  return out.replace(/[\s\p{Cc}]+/gu, " ");
}
/** A target without its closing quotes' trailing "/", "/*" or "/." (Claude Code's ffn). */
function withoutTail(e) {
  let n = e.length;
  while (n > 0 && /["']/.test(e[n - 1])) n--;
  let r = n;
  while (r > 0 && /[/*.]/.test(e[r - 1])) r--;
  return r < n && e[r] === "/" ? e.slice(0, r) : e;
}
/** The variable a word is, quoted or not ($D, "${D}", ${D:?}), or undefined (Claude Code's mfn). */
const onlyVariable = (e) => { const m = /^["']*\$(?:\{([A-Za-z_][A-Za-z0-9_]*)(?::?[?-][^}]*)?\}|([A-Za-z_][A-Za-z0-9_]*))["']*$/.exec(e); return m ? m[1] ?? m[2] : undefined; };
/** The quote a place in a word is inside: '"', "'" or null (Claude Code's URe). */
function quoteAt(s, n) {
  let q = null;
  for (let i = 0; i < n; i++) {
    const h = s[i];
    if (h === "\\" && (q === null || (q === "\"" && /["\\$`]/.test(s[i + 1] ?? "")))) { i++; continue; }
    if (q === null) { if (h === "\"" || h === "'") q = h; } else if (h === q) q = null;
  }
  return q;
}
/**
 * What a variable set from a folder-printing command or $PWD is (Claude Code's `becomes`): pwd "prints the current directory",
 * git rev-parse "prints a git value such as the repository root", dirname and cd its own words. (realpath and readlink -f, and
 * a dirname or a cd of a plain folder, are caught by Coder only: Claude Code does not count them; said as they are.)
 */
function folderValue(value) {
  const x = value.replace(/^"|"$/g, "");
  if (/^\$\{?PWD\}?\/?$/.test(x)) return { value, becomes: "is the current directory" };
  if (!DIR_SUBST.test(x)) return null;
  const inner = x.startsWith("`") ? x.slice(1, -1) : x.slice(2, -1);
  let becomes = "prints a folder";
  if (/^\s*git\s+rev-parse\b/.test(inner)) becomes = "prints a git value such as the repository root";
  else if (/^\s*pwd(?![A-Za-z0-9_-])/.test(inner)) becomes = "prints the current directory";
  else {
    const m = /^\s*(cd|dirname)(?![A-Za-z0-9_-])/.exec(inner);
    if (m) {
      const arg = (/^\s*(?:cd|dirname)\s+(?:--?\w*\s+)*([^\s;&|]*)/.exec(inner) || [])[1];
      const plain = arg !== undefined && arg !== "" && !/[$`]/.test(arg) && !/^(?:""|'')$/.test(arg);
      const up = (p) => p.replace(/\/+[^/]*\/*$/, "") || (p.startsWith("/") ? "/" : ".");
      if (m[1] === "dirname") becomes = plain ? "prints " + up(arg.replace(/^(["'])(.*)\1$/, "$2")) : "prints the current directory (as `.`) when its input is empty";
      else becomes = plain ? "prints the current directory" : "prints the current directory when its input is empty (`cd \"\"` stays put)";
    }
  }
  return { value, becomes };
}
/**
 * CLAUDE CODE'S REFUSAL OF A VARIABLE TARGET: `prog` rm or rmdir, `words` the command's words from rm on, `at` the target's
 * place among them, `inSubst` the command is inside a $( … ), `reparsed` it is read again before it runs (a double-quoted
 * shell -c script), `derived` { value, becomes } when the command set the variable from a folder.
 */
function variableRmWhy({ prog, words, at, inSubst = false, reparsed = false, derived = null }) {
  const raws = words.map((x) => x.raw);
  const all = shownWords(raws.join(" "));
  const s = shownWords(raws[at]);
  let h = all;
  if (all.length > SHOWN_MAX) h = cutShown(all) + "\u2026" + (shownWords(raws.slice(0, at + 1).join(" ")).length <= SHOWN_MAX ? "" : " " + s);
  const names = [], parts = [];
  const guarded = s.replace(/\$(?:\{([A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*!])(?::?-(?:["']{2}|"?\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?"?)?)?\}|([A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*!]))/g, (written, braced, fallback, bare, offset) => {
    const name = braced ?? bare;
    names.push(name);
    let g = "${" + name + ":?}";
    if (fallback !== undefined) { names.push(fallback); g = "${" + name + ":-${" + fallback + ":?}}"; }
    if (quoteAt(s, offset) === null) g = "\"" + g + "\"";
    parts.push({ name, written, guarded: g });
    return g;
  });
  const list = names.length ? [...new Set(names)] : ["VAR"];
  const vars = list.map((n) => "$" + n).join(" or ");
  const where = inSubst ? " (inside a command substitution)" : "";
  const head = "Dangerous " + prog + " operation detected in `" + h + "`" + where + ". ";
  if (derived) {
    const name = onlyVariable(withoutTail(s)) ?? list[0];
    const value = derived.value.replace(/[\s\p{Cc}]+/gu, " ");
    const shown = value.length > SHOWN_MAX ? cutShown(value) + "\u2026" : value;
    return head + "This command sets $" + name + " from `" + shown + "`, which " + derived.becomes + ", so this " + prog + " can remove that directory. A `${" + name + ":?}` guard does not help, because $" + name + " is not empty." + NEEDS + "\n\n" + LITERAL_THEN;
  }
  const hint = (() => {
    const normally = list.filter((n) => NORMALLY_SET.has(n.toUpperCase())).map((n) => "$" + n).join(" or ");
    if (normally) return "use a literal absolute path: " + normally + " is normally set, so a guard on it would not stop this " + prog;
    const positional = (n) => /^(?:[0-9]+|[@*!])$/.test(n);
    const bound = list.filter(positional);
    if (bound.length) {
      const rewrite = parts.filter((p) => !positional(p.name) && !reparsed).map((p) => "`" + p.written + "` as `" + p.guarded + "`").join(" and ");
      return "bind " + bound.map((n) => "$" + n).join(" or ") + (rewrite ? " and rewrite its " + rewrite : "") + " (in an inline `sh -c` script, single-quote the script so this shell does not expand the positional) or use a literal absolute path";
    }
    if (reparsed) return "use a literal absolute path: this " + prog + " is parsed again before it runs (it is inside a quoted string or after eval), so a pasted guard's quotes would not protect it";
    const rest = parts.reduce((t, p) => t.replace(p.guarded, ""), guarded);
    if (!parts.length || rest.includes("$")) return "use a literal absolute path: this check cannot verify part of this target";
    return "rewrite it as `" + guarded + "`, which makes the shell stop with an error instead of running " + prog + " when " + vars + " is unset or empty, or use a literal absolute path";
  })();
  return head + "The target '" + s + "' is a shell variable expansion: when " + vars + " is unset or empty it becomes `/`, `/*` or a top-level path." + NEEDS + "\n\nThis check does not fire on a target that cannot expand to the filesystem root: " + hint + ".";
}

// ── WINDOWS SPELLINGS OF A PATH (Claude Code 2.1.84, 2.1.292 and 2.1.296: "dangerous removals of Windows drive roots (`C:\`,
// `C:\Windows`, etc.)", "`rm -rf` on the 8.3 short name or another alternate Windows spelling of the home folder or a drive",
// "`rm -rf /c/Users/<name>` in Git Bash") ──────────────────────────────────────────────────────────────────────────────
/**
 * A drive path in Git Bash's form, `/c/Users/dev`, from `C:\Users\dev`, `C:/Users/dev`, `C:`, `/C/Users/dev` or
 * `/cygdrive/c/…` (the drive letter made small); "" for any other path.
 */
export function drivePath(p) {
  const s = String(p ?? "");
  const d = driveMsys(s);
  if (d) return d;
  const m = /^\/(?:cygdrive\/)?([A-Za-z])(?:\/(.*))?$/s.exec(s);
  if (m) return posix.normalize("/" + m[1].toLowerCase() + "/" + String(m[2] || "")).replace(/(.)\/$/, "$1");
  return "";
}
/** Whether drive path `inner` is `outer` or inside it, by Windows' way of naming (sameWinName for each level). */
function winWithin(inner, outer) {
  const i = inner.split("/").filter(Boolean), o = outer.split("/").filter(Boolean);
  return o.length <= i.length && o.every((x, k) => sameWinName(x, i[k]));
}

/**
 * Why this command is a dangerous removal ("" when it is not). `cwd`: where the command starts. `home`: the AI's home.
 * `workdirs`: the project's folder first, then the chat's other repositories (Claude Code's additional working
 * directories).
 */
/**
 * (`off`: the environment's switches, Claude Code's CLAUDE_CODE_DISABLE_SUBSTITUTION_RM_PROMPT, …_INLINE_SHELL_RM_PROMPT
 * and …_MOUNTED_DRIVE_RM_PROMPT, here CODER_: `subst`, a target that is only a substitution's output; `inline`, a
 * critical path typed directly in a -c script; `mounted`, the mounted drive prompt.)
 */
export function dangerousRm(command, { cwd = "/", home = "/home/dev", workdirs = [], off = {} } = {}) {
  const src = String(command || "");
  const r = parseShell(src);
  // (Any command the shell may read differently, rm in it or not: Claude Code's docs, "a removal could sit in an unchecked
  // part, even with no rm present". Bash docs pass 9: Coder said so only when the text named rm.)
  if (!r.ok) return /(^|[^A-Za-z0-9_-])rm(dir)?([^A-Za-z0-9_-]|$)/.test(src) ? RM_UNCHECKED : RM_UNCHECKED_NO_RM;
  // (A Windows folder, `C:\Users\dev\proj`, in Git Bash's spelling, `/c/Users/dev/proj`, as its commands name it.)
  const work = workdirs.filter((d) => typeof d === "string").map((d) => drivePath(d) || d).filter((d) => d.startsWith("/")).map((d) => posix.normalize(d).replace(/\/$/, "") || "/");
  const primary = work[0] || "";
  // Variables the command itself sets: to a folder-printing substitution (never safe), or to something else.
  // (Each with what it was set from and what that is, in Claude Code 2.1.325's words: folderValue.)
  const fromDirSubst = new Map(), assigned = new Set();
  // Where the command's own `cd`s take it: a literal folder, or unknown.
  // (Per bracket group too: a cd inside ( ), { }, $( ) or a bash -c script moves only the commands of that group, as the
  // shell does; each group starts from where its enclosing part was. M-r2-03, L-machine-27.)
  const topAt = { here: posix.normalize(drivePath(cwd) || cwd || "/"), known: true, cdSeen: false };
  const groupAt = new Map();
  const atFor = (c) => { let at = topAt; for (const g of c.groups || []) { if (!groupAt.has(g)) groupAt.set(g, { ...at }); at = groupAt.get(g); } return at; };
  const homeDir = posix.normalize(drivePath(home) || home || "/home/dev");
  // (Bash docs pass 9, Claude Code 2.1.281: "a variable derived from the working directory" too: one set from $PWD, after
  // export, local, declare, typeset or readonly, or a copy of one: `D=$PWD; rm -rf "$D"` was not caught.)
  // (A copy of one is what its source was set from, as in Claude Code.)
  const derived = (v) => { const x = v.replace(/^"|"$/g, ""); const copy = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?\/?$/.exec(x); return folderValue(v) || (copy && copy[1] !== "PWD" ? fromDirSubst.get(copy[1]) || null : null); };
  for (const c of r.commands) {
    const lw = leadWords(c.words);
    const decl = !!lw[0] && !lw[0].quoted && /^(export|local|declare|typeset|readonly)$/.test(lw[0].text);
    const words = decl ? [...c.words.slice(0, c.words.length - lw.length), ...lw.slice(1).filter((x) => !/^[-+]/.test(x.text))] : c.words;
    for (const w of words) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(w.raw);
      if (!m) { if (decl) continue; break; }
      assigned.add(m[1]);
      const d = derived(m[2]);
      if (d) fromDirSubst.set(m[1], d); else fromDirSubst.delete(m[1]);
    }
  }
  // (A positional parameter the command gives a value itself, with `set -- …` or in a function it defines: Claude Code
  // flags `$1` only when nothing does.)
  const positionalGiven = /(^|[;&|\n({]\s*)set\s+--\s+[^\s;&|$`]/.test(src) || /(^|[\s;&|({])[A-Za-z_][A-Za-z0-9_]*\s*\(\s*\)\s*\{|(^|[\s;&|({])function\s+[A-Za-z_]/.test(src);
  for (const c of [...r.commands, ...r.hidden]) {
    const w = unwrapped(c.words);
    const prog = w[0] ? basename(w[0].text) : "";
    const at = atFor(c);
    if (prog === "cd" || prog === "pushd" || prog === "chdir") {
      at.cdSeen = true;
      const t = w.find((x, k) => k > 0 && !x.text.startsWith("-"));
      if (t && !t.expand && !t.glob && !t.subst) { at.here = t.text.startsWith("/") ? posix.normalize(t.text) : t.tilde ? posix.normalize(homeDir + t.text.slice(1)) : posix.join(at.here, t.text); }
      else at.known = false;
      continue;
    }
    if (prog === "popd") { at.known = false; at.cdSeen = true; continue; }
    // (Read the wide way too, as Claude Code 2.1.323 reads commands for deny and ask rules (unwrapSteps): settings written
    // together whose last letter takes a value. The owner, 2026-11-13, "Yes all 7": `sudo -nu root rm -rf /` and
    // `env -iu FOO rm -rf ~` were read as running `root` and `FOO`, so this check never saw the rm, and in Auto they ran.)
    const ww = unwrapped(c.words, { wide: true });
    // (After a variable that may be empty or `sudo`, as scripts write it: `$SUDO rm -rf ~` runs rm.)
    const past = [];
    for (let v = w; v.length > 1 && /^(?:\$[A-Za-z_]\w*|\$\{[^{}]*\})+$/.test(v[0].raw || "");) past.push(v = unwrapped(v.slice(1)));
    for (const v of [...(ww.length !== w.length || ww.some((x, k) => x !== w[k]) ? [w, ww] : [w]), ...past]) {
      const why = rmWhy(v, c, at);
      if (why) return why;
    }
  }
  return "";
  function rmWhy(w, c, at) {
    const prog = w[0] ? basename(w[0].text) : "";
    if (prog !== "rm" && prog !== "rmdir") return "";
    const args = [];
    let opts = true, recursive = prog === "rmdir";
    for (let k = 1; k < w.length; k++) {
      const a = w[k];
      if (opts && a.text === "--") { opts = false; continue; }
      if (opts && /^-[A-Za-z]+$/.test(a.text) && !a.quoted) { if (/[rR]/.test(a.text)) recursive = true; continue; }
      if (opts && a.text.startsWith("--") && !a.quoted) { if (a.text === "--recursive") recursive = true; continue; }
      args.push(a);
    }
    for (const a of args) {
      const why = targetDanger(a, { c, prog, words: w, recursive, here: at.here, hereKnown: at.known, cdSeen: at.cdSeen, homeDir, work, primary, fromDirSubst, assigned, positionalGiven, off: off || {} });
      if (why) return why;
    }
    return "";
  }
}

function targetDanger(a, { c, prog = "rm", words = [a], recursive, here, hereKnown, cdSeen, homeDir, work, primary, fromDirSubst, assigned, positionalGiven = false, off = {} }) {
  // (Claude Code 2.1.325's refusal of a variable target names the command from rm on: variableRmWhy.)
  const varWhy = (derived = null) => variableRmWhy({ prog, words, at: Math.max(0, words.indexOf(a)), inSubst: !!c.inSubst, reparsed: !!c.inScript && c.scriptQuote === "double", derived });
  const raw = a.raw, text = a.text;
  // INSIDE A SHELL -c SCRIPT: a double-quoted script's variables are the outer shell's (empty $1 there); a single-quoted
  // one's are its own, and a $1 the script is given counts as given.
  if (c.inScript && /\$|`/.test(text)) {
    const positional = /^\$\{?([0-9@*])\}?/.exec(text);
    const given = c.scriptQuote === "single" && positional && Array.isArray(c.scriptArgs) && c.scriptArgs.length >= 2;
    if (!given && !/\$\{[A-Za-z_][A-Za-z0-9_]*:\?[^}]*\}/.test(text)) return SCRIPT_WHY;
    // "A single-quoted script that binds $1 to a real value, as sh -c 'rm -rf "$1"/*' _ {} does, isn't flagged."
    if (given) return "";
  }
  // A CRITICAL PATH TYPED DIRECTLY IN A -c SCRIPT, with CODER_DISABLE_INLINE_SHELL_RM_PROMPT: not checked.
  if (off.inline && c.inScript && !/\$|`/.test(text)) return "";
  // ONLY A SUBSTITUTION'S OUTPUT, when recursive (Claude Code: rm -rf "$(pwd)"); not with CODER_DISABLE_SUBSTITUTION_RM_PROMPT.
  if (recursive && a.subst && /^(\$\([^]*\)|`[^`]*`)$/.test(text)) return off.subst ? "" : SUBST_WHY;
  // ONLY BACKSLASHES.
  if (/^\\+$/.test(text)) return say(raw, BACKSLASH_WHY, prog, BACKSLASH_THEN);
  // A VARIABLE FROM A FOLDER-PRINTING SUBSTITUTION ("A ${D:?} guard doesn't clear this check, because the variable isn't empty").
  // (Only the folder itself, `$D`, `$D/` or `$D/*`, as Claude Code's: `"$ROOT/dist"` is a folder inside it.)
  const v = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)(:\?[^}]*)?\}?(.*)$/s.exec(text);
  if (v && fromDirSubst.has(v[1]) && /^(\/|\/\*)?$/.test(v[3])) return varWhy(fromDirSubst.get(v[1]));
  // A GLOB OR TRAILING SLASH DIRECTLY UNDER A VARIABLE, unguarded ("rm -rf "$DIR"/*": "The command becomes a removal from
  // the filesystem root when the variable is empty"); positional parameters the same, when nothing gives them a value.
  const under = /^\$\{?([A-Za-z_][A-Za-z0-9_]*|[0-9@*])(:\?[^}]*)?\}?\/(\*\/?|\.\*|)$/s.exec(text);
  if (under && !under[2] && !(positionalGiven && !c.inScript && /^[0-9@*]$/.test(under[1]))) return varWhy();
  // A POSITIONAL PARAMETER ON ITS OWN (Claude Code 2.1.261: "also catch `rm -rf` on positional parameters"): `rm -rf $1`,
  // "$1", "$@", ${1}, when nothing in the command gives it a value.
  if (recursive && /^\$(?:[1-9@*]|\{(?:[1-9][0-9]*|[@*])\})$/.test(text) && !positionalGiven) return varWhy();
  // THE WORKING FOLDER BY ITS VARIABLE (Claude Code 2.1.281 and 2.1.330: "a variable derived from the working directory", "more
  // `rm` commands aimed at … the working folder"): $PWD, "$PWD", ${PWD} and $OLDPWD, alone or with a trailing / or /*; a
  // ${PWD:?} guard does not help, as the shell always sets it.
  const cwdVar = /^\$\{?(PWD|OLDPWD)(?::\?[^}]*)?\}?(\/|\/\*|\/\.\*)?$/.exec(text);
  if (cwdVar) return say(raw, "The target is $" + cwdVar[1] + ", which the shell sets to " + (cwdVar[1] === "PWD" ? "the current directory" : "the directory it was in before the last cd") + ", so this " + prog + " would remove a working directory. A `${" + cwdVar[1] + ":?}` guard does not help, because $" + cwdVar[1] + " is not empty.", prog, LITERAL_THEN);
  // A VARIABLE FOLLOWED BY A TOP-LEVEL FOLDER'S NAME ("rm -rf "$TMPDIR/mnt"": when it is empty, /mnt goes).
  const top = /^\$\{?([A-Za-z_][A-Za-z0-9_]*|[0-9@*])(:\?[^}]*)?\}?\/([^/]+)\/?$/s.exec(text);
  if (top && !top[2] && TOP_NAMES.has(top[3]) && top[1] !== "HOME") return say(raw, "The target starts with a shell expansion this check cannot read and ends in a top-level directory name: if the expansion is empty, this removes '/" + top[3] + "'.", prog, LITERAL_THEN);
  // WHERE IT IS: ~ and $HOME are the home folder; a trailing substitution counts as empty ("rm -rf ~/$(cmd)": the home
  // folder); a relative target counts from where the command is.
  // (A device-prefixed drive path, \\?\C:\x or \??\C:\x, is that drive's path, in Git Bash's spelling /c/x, so a drive's
  // root or a folder at its top is seen for what it is: coder-winpath.mjs, 2026-12-19.)
  let path = (deviceDriveMsys(text) || text).replace(/^\$\{?HOME\}?(?=\/|$)/, homeDir);
  if (a.tilde) path = path.replace(/^~(?=\/|$)/, homeDir);
  // (Only a TRAILING one: a target that starts with a substitution and goes on, "$(pwd)/dist", is an expansion this check
  // cannot read, not flagged, as Claude Code's list has it. L-machine-27.)
  if (/\$\(|`/.test(path)) { path = path.replace(/(\$\([^]*\)|`[^`]*`)$/, ""); if (/\$\(|`/.test(path)) return ""; }
  if (/\$/.test(path)) return ""; // another variable: not known before it runs, and none of the cases above
  // (A Windows spelling, `C:/Windows`, `C:\`, `/C/Users/Dev`: Git Bash's own, `/c/…`. drivePath.)
  if (drivePath(path)) path = drivePath(path) + (/[\\/]$/.test(path) && drivePath(path) !== "/" ? "/" : "");
  const relative = !path.startsWith("/");
  // A RELATIVE GLOB AFTER A cd IN THE SAME COMMAND (Claude Code's example: "cd logs && rm -rf a/*").
  // (Only one that ends in /* or /*/, or a bare *: "cd sub && rm -f *.o" is not. L-machine-27.)
  if (relative && a.glob && cdSeen && /(^|\/)\*\/?$/.test(path)) return say(raw, CD_GLOB_WHY, prog);
  if (relative) {
    // (With the folder unknown, only "." and ".." themselves and a path that climbs out with "..": not "./x". L-machine-27.)
    if (!hereKnown) { const n = posix.normalize(path).replace(/\/$/, ""); return n === "." || n === ".." || n.startsWith("../") ? say(raw, "This command's removal target cannot be statically resolved to a directory.", prog) : ""; }
    path = posix.join(here, path);
  }
  let target = posix.normalize(path).replace(/\/$/, "") || "/", whole = false;
  if (a.glob && /[*?[]/.test(path)) {
    const parts = path.split("/");
    const trailing = parts[parts.length - 1] === "";
    if (trailing) parts.pop();
    const firstGlob = parts.findIndex((x) => /[*?[]/.test(x));
    // Through folders it cannot list first ("rm -rf logs/*/*", "rm -rf logs/*/").
    // (Only a target that ends in /* or /*/: a glob in the middle, "packages/*/dist", names no folder it could empty. L-machine-27.)
    const lastGlob = /^\*$/.test(parts[parts.length - 1]);
    if (lastGlob && (firstGlob < parts.length - 1 || trailing)) return say(raw, GLOB_DEEP_WHY, prog);
    if (firstGlob < parts.length - 1) return "";
    // Only a glob that takes a folder's whole contents counts as removing that folder ("rm -rf <dir>/*"); "*.log" does not.
    if (!/^(\*|\.\*|\*\.\*|\.\[!.\]\*|\{\*,\.\*\}|\.\?\*)$/.test(parts[parts.length - 1])) return "";
    target = posix.normalize(parts.slice(0, -1).join("/") || "/").replace(/\/$/, "") || "/";
    whole = true;
  }
  // THE ROOT, A TOP-LEVEL FOLDER, THE HOME FOLDER (and the folders above it).
  if (target === "/" || /^\/[^/]+$/.test(target)) return say(raw, SYSTEM_WHY, prog);
  // (On a Windows drive, `/c/…`: letters in any case and 8.3 short names name the same folder, and the drive's own system
  // folders are critical: Windows, Program Files, ProgramData, Users.)
  const onDrive = /^\/[a-z](\/|$)/.test(target);
  const holds = (outer) => (onDrive && /^\/[a-z](\/|$)/.test(outer) ? winWithin(outer, target) : outer === target || outer.startsWith(target + "/"));
  if (onDrive && winCriticalMsys(target)) return say(raw, SYSTEM_WHY, prog);
  // (macOS's /private/etc, /private/var, /private/tmp and /private/home: /etc, /var, /tmp and /home there. Claude Code 2.1.113.)
  if (/^\/private\/(etc|var|tmp|home)$/.test(target)) return say(raw, SYSTEM_WHY, prog);
  if (holds(homeDir)) return say(raw, SYSTEM_WHY, prog);
  // THE WORKING DIRECTORY AND ITS PARENTS; another working directory and its parents only for a glob under them.
  if (primary && holds(primary)) return say(raw, WORKSPACE_WHY, prog);
  if (whole) for (const d of work.slice(1)) if (holds(d)) return say(raw, WORKSPACE_WHY, prog);
  // MOUNTED DRIVES (a recursive removal, or a /* under one).
  // (Claude Code 2.1.325: "Dangerous rm operation detected: '<the path, as resolved>'", then its advice; "on mounted drive
  // path: …" is only its reason's line.)
  if (!off.mounted && (recursive || whole) && mountShape(target)) return say(path, MOUNT_WHY, prog, MOUNT_THEN);
  return "";
}
/**
 * THE CARD'S ONE-LINE REASON for a dangerous delete, in Claude Code's words (M-r2-31): "Dangerous rm operation on mounted
 * drive path: <path>" for a mounted drive; "Dangerous rm operation on critical path: <path>" for /mnt, /media, /run/media or
 * /Volumes themselves. '' for any other kind (its card keeps the long text). Grok is always told the long text.
 */
export function rmCardReason(why) {
  const m = /^Dangerous (rm|rmdir) operation detected: '([^]*?)'\n\n/.exec(String(why || ""));
  if (!m) return "";
  const p = posix.normalize(m[2]).replace(/(.)\/$/, "$1");
  if (String(why).includes(MOUNT_WHY)) return "Dangerous " + m[1] + " operation on mounted drive path: " + p;
  if (["/mnt", "/media", "/run/media", "/Volumes"].includes(p) && String(why).includes(SYSTEM_WHY)) return "Dangerous " + m[1] + " operation on critical path: " + p;
  return "";
}
function mountShape(p) {
  const s = p.split("/").filter(Boolean);
  if (s[0] === "mnt") return s.length === 2 || (s.length === 3 && /^[a-z]$/.test(s[1]));
  if (s[0] === "media") return s.length >= 2 && s.length <= 4;
  if (s[0] === "run" && s[1] === "media") return s.length >= 2 && s.length <= 5;
  if (s[0] === "Volumes") return s.length >= 2 && s.length <= 3;
  return false;
}

export { leadWords };

// ── GITHUB CHANGES GO THROUGH CODER'S GITHUB TOOLS (2026-11-26) ──────────────
// Claude Code's cloud session: "You do NOT have access to the gh CLI… use the GitHub MCP server tools (mcp__github__*) for
// ALL GitHub interactions"; its environment hands gh no write access, so the model uses the tools. Coder's gh stays for
// reading (gh api GET, searches); a change to GitHub made with it (gh pr create/edit/merge/comment/close/ready/reopen,
// gh issue create/edit/comment/close, gh api with -X/--method POST/PATCH/PUT/DELETE or with fields, which make a POST)
// is answered with the tool to use instead, so the chat shows the GitHub step.
const GH_PR_TOOL = {
  create: "pull_request (it pushes this chat's work and opens the pull request; branch, base and draft are its settings)",
  edit: "pull_request (called again, it updates the open pull request's title and description)",
  comment: "pr_update with op \"comment\" (or reply_review / op \"reply\" to answer a review comment)",
  ready: "pr_update with op \"ready\"",
  merge: "none: merging is the owner's to do on GitHub; tell them the pull request is ready",
  close: "none: closing is the owner's to do on GitHub; tell them",
  reopen: "none: reopening is the owner's to do on GitHub; tell them",
  review: "pr_comments (findings on the pull request's lines)",
};
const ghWords = (text) => (String(text).match(/"[^"]*"|'[^']*'|\S+/g) || []).map((w) => w.replace(/^["']|["']$/g, ""));
// (The lines a here-document gives to `cat`, `tee` or git are a file's or a message's text, not commands, unless a shell reads them.)
function noFileText(command) {
  const r = parseShell(command);
  if (!r.ok || r.commands.some((c) => /^(?:\S*\/)?(?:(?:ba|z|da|k)?sh|eval|source|\.|xargs|sudo|env|command)$/.test((c.words[0] && c.words[0].text) || ""))) return command;
  let text = String(command);
  for (const c of r.commands) if (/^(?:cat|tee|git)$/.test((c.words[0] && c.words[0].text) || "")) for (const x of c.redirects || []) if (x.heredoc && x.body) text = text.replace("\n" + x.body, () => "\n");
  return text;
}
/** "" when the command makes no change to GitHub with gh; else Claude-Code-style words pointing to Coder's GitHub tool. */
export function ghWriteBlocked(command) {
  for (const part of topTexts(noFileText(command))) {
    let w = ghWords(part);
    while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) w = w.slice(1);
    if (w[0] === "command" || w[0] === "env") w = w.slice(1);
    if (basename(w[0] || "") !== "gh") continue;
    const sub = w[1], act = w[2];
    let tool = "";
    if (sub === "pr" && GH_PR_TOOL[act]) tool = GH_PR_TOOL[act];
    else if (sub === "issue" && ["create", "edit", "comment", "close", "reopen", "delete"].includes(act)) tool = "none for issues: tell the owner what to write, or ask before anything else";
    else if (sub === "api") {
      let method = "";
      let fields = false;
      for (let k = 2; k < w.length; k++) {
        const t = w[k];
        const m = /^(?:-X|--method)(?:=|$)(.*)$/.exec(t);
        if (m) { method = (m[1] || w[k + 1] || "").toUpperCase(); continue; }
        if (/^-X[A-Za-z]+$/.test(t)) { method = t.slice(2).toUpperCase(); continue; }
        if (/^(-f|-F|--field|--raw-field|--input)(=|$)/.test(t)) fields = true;
      }
      if (!method && fields) method = "POST";
      if (method && method !== "GET" && method !== "HEAD") {
        const path = w.slice(2).find((t) => /^\/?(repos|graphql)\b/.test(t)) || "";
        tool = /\/pulls\/\d+\/comments\b|\/pulls\/comments\//.test(path) ? "reply_review (or pr_update op \"reply\")"
          : /\/issues\/\d+\/comments\b/.test(path) ? "pr_update with op \"comment\""
          : /\/pulls\/\d+\/reviews\b/.test(path) ? "pr_comments"
          : /\/pulls\b/.test(path) ? "pull_request (it opens the pull request, or updates the open one's title and description)"
          : /\/git\/refs\b|\/branches\b|\/contents\//.test(path) ? "push_branch (or pull_request with branch, for a new named branch)"
          : "pull_request, pr_update, pr_comments, reply_review, auto_fix or push_branch, whichever fits";
      }
    }
    if (tool) return "Not run: changes to GitHub go through Coder's GitHub tools, not gh or curl (gh here is for reading: gh api GET and searches). Use " + tool + ". The chat then shows the GitHub step.";
  }
  return "";
}
