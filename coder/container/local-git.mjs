// A LOCAL CHAT'S CHANGES (2026-12-02, the owner's mockups pr-mock 1-2): the Changes card (in the details panel) and its diff,
// with the person's OWN git on their computer, in the chat's folder. Read only: nothing here writes to the folder, and nothing
// reaches Coder's server or GitHub.
// (NO GITHUB HERE: GitHub's buttons, tools and tokens are the cloud chats' only since 2026-12-24. In a local chat Coder runs the
// computer's own git and gh in a command when asked, a push included, with the person's own sign-in.)
import { execFile, execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { GIT_NAME_SRC, GIT_OPTS_SRC } from "./coder-gitforms.mjs";
import { QUIET_SUBMODULES } from "./coder-quiet-git.mjs";

/** The paths the desktop app may call for this. */
export const GIT_PATHS = ["/git/changes", "/git/diff"];
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const MAX_PATCH = 400 * 1024;

/** Runs a program in the folder: { code, out, err } (never throws). (GCM_INTERACTIVE=never, 2026-12-14: Git for Windows'
 * Credential Manager never opens a sign-in window for Coder's own git commands.) */
export function runIn(cwd, env) {
  return (cmd, args, { timeout = 60000, env: extra = null } = {}) => new Promise((ok) => {
    execFile(cmd, args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_OPTIONAL_LOCKS: "0", NO_COLOR: "1", ...(extra || {}) }, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (e, out, err) => {
      ok({ code: e ? (typeof e.code === "number" ? e.code : 127) : 0, out: String(out || ""), err: String(err || (e && e.code === "ENOENT" ? "not found" : "")) });
    });
  });
}

/** Lines in an untracked file (a binary or big one counts 0). */
function lineCount(file) {
  try {
    if (statSync(file).size > 2 * 1024 * 1024) return 0;
    const t = readFileSync(file);
    if (t.includes(0)) return 0;
    const s = t.toString("utf8");
    return s ? s.split("\n").length - (s.endsWith("\n") ? 1 : 0) : 0;
  } catch { return 0; }
}

/** `git diff --numstat` lines into files: { path, add, del }; with `-z`, names as they are and a renamed file's old name in `from`. */
export function parseNumstat(text) {
  const files = [];
  if (String(text || "").includes("\0")) {
    const t = String(text).split("\0"), at = new Map();
    for (let i = 0; i < t.length; i++) {
      const m = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(t[i]);
      if (!m) continue;
      let path = m[3], from = "";
      if (!path) { from = t[++i]; path = t[++i]; }
      // (A file with a merge conflict comes twice: once, with the most lines.)
      const f = { path, add: Number(m[1]) || 0, del: Number(m[2]) || 0, ...(from ? { from } : {}) }, had = at.get(path);
      if (path && (!had || had.add + had.del < f.add + f.del)) at.set(path, f);
    }
    return [...at.values()];
  }
  for (const l of String(text || "").split("\n")) {
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(l);
    if (m) files.push({ path: m[3], add: m[1] === "-" ? 0 : Number(m[1]), del: m[2] === "-" ? 0 : Number(m[2]) });
  }
  return files;
}

async function isRepo(run) { const r = await run("git", ["rev-parse", "--is-inside-work-tree"]); return r.code === 0 && r.out.trim() === "true"; }
// (The person's own git settings, colours, another diff program, other prefixes, change nothing here; paths are the chat's folder's own,
// which may be a folder inside the repository; a name with other letters than plain English is read as it is. 2026-12-26.)
const DIFFS = (quiet) => ["-c", "core.quotePath=false", "--literal-pathspecs", "diff", ...(quiet ? QUIET_SUBMODULES : []), "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/"];
async function tracked(run, b, quiet) { return parseNumstat((await run("git", [...DIFFS(quiet), "--relative", "-M", "--numstat", "-z", b])).out); }
async function base(run) { const r = await run("git", ["rev-parse", "--verify", "-q", "HEAD"]); return r.code === 0 ? "HEAD" : EMPTY_TREE; }
async function untracked(run) { const r = await run("git", ["ls-files", "--others", "--exclude-standard", "-z"]); return r.code === 0 ? r.out.split("\0").filter((f) => f && !f.endsWith("/")) : []; } // (a repository inside this one is named as a folder: no file)

async function changes(run, cwd, quiet) {
  if (!(await isRepo(run))) return { ok: true, repo: false };
  const b = await base(run);
  // (Before the first commit HEAD names a branch that isn't there yet: its name all the same.)
  const br = await run("git", b === "HEAD" ? ["rev-parse", "--abbrev-ref", "HEAD"] : ["symbolic-ref", "--short", "HEAD"]);
  const files = await tracked(run, b, quiet);
  for (const f of await untracked(run)) files.push({ path: f, add: lineCount(join(cwd, f)), del: 0, untracked: true });
  const branch = br.code === 0 ? br.out.trim() : "";
  return { ok: true, repo: true, branch, files, add: files.reduce((a, f) => a + f.add, 0), del: files.reduce((a, f) => a + f.del, 0) };
}

async function diff(run, cwd, quiet) {
  const DIFF = DIFFS(quiet);
  if (!(await isRepo(run))) return { ok: true, repo: false, files: [] };
  const b = await base(run);
  const out = [];
  // (One file's lines up to MAX_PATCH, and MAX_PATCH in all; past that no more diffs are made, so a thousand files are not a thousand gits.)
  let size = 0;
  const patchOf = async (args) => { if (size > MAX_PATCH) return ""; const p = (await run("git", args)).out; if (p.length > MAX_PATCH) return ""; size += p.length; return p; };
  for (const f of await tracked(run, b, quiet)) out.push({ ...f, patch: await patchOf([...DIFF, "--relative", "-M", b, "--", ...(f.from ? [f.from] : []), f.path]) });
  for (const f of await untracked(run)) out.push({ path: f, add: lineCount(join(cwd, f)), del: 0, untracked: true, patch: await patchOf([...DIFF, "--no-index", "--", process.platform === "win32" ? "NUL" : "/dev/null", f]) });
  return { ok: true, repo: true, files: out };
}

/** Answers one of GIT_PATHS in the folder: { status, body }. `run` is given by tests; `quiet`: a folder opened read only, `env` then coder-quiet-git.mjs's. */
export async function localGit(path, body, { cwd, env = process.env, run = null, quiet = false } = {}) {
  const R = run || runIn(cwd, env);
  const p = String(path || "").split("?")[0];
  const b = p === "/git/changes" ? await changes(R, cwd, quiet) : p === "/git/diff" ? await diff(R, cwd, quiet) : null;
  return b ? { status: 200, body: b } : { status: 404, body: { error: "not found" } };
}

const drive = (p) => (process.platform === "win32" ? String(p).replace(/^\/(?:cygdrive\/|mnt\/)?([a-z])(?=\/|$)/i, "$1:") : String(p));
/**
 * AN ALIAS IN GIT'S OWN SETTINGS, as git itself reads them from `cwd` (the repository's, the person's, the computer's, each with
 * what it includes): its values, [] for none. Only `git config` runs, with nothing of the command's that could name a program.
 */
export function gitAliasAt(name, at = {}, { cwd = "", home = "", env = process.env } = {}) {
  if (!/^[\w.-]{1,100}$/.test(String(name || ""))) return [];
  const tilde = (p) => drive(home && /^~(?=\/|\\|$)/.test(p) ? home + p.slice(1) : p), set = {};
  for (const k of ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM"]) if (at.env && at.env[k]) set[k] = tilde(at.env[k]);
  const args = [...(cwd ? ["-C", drive(cwd)] : []), ...(at.dirs || []).flatMap((d) => ["-C", tilde(d)]), ...(at.gitDir ? ["--git-dir=" + tilde(at.gitDir)] : []), ...(at.files || []).flatMap((f) => ["-c", "include.path=" + tilde(f)]),
    "config", "-z", "--get-regexp", "^alias\\." + String(name).toLowerCase().replace(/[.]/g, "\\.") + "(\\.command)?$"];
  try {
    const out = execFileSync("git", args, { cwd: homedir(), env: { ...env, ...(home ? { HOME: drive(home) } : {}), ...set, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" }, timeout: 4000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true, maxBuffer: 1 << 20 }).toString();
    return out.split("\0").map((x) => x.slice(x.indexOf("\n") + 1)).filter(Boolean);
  } catch { return []; }
}

/** A LOCAL CHAT'S PUSH ASKS FIRST (2026-12-10, the owner's plan D; since 2026-12-21, the owner's "B", only while the
 * Permissions page's git push row is on Ask, its default): in a local chat, a command of Coder's that pushes to a remote
 * (git push, with any options before "push") or opens a pull request (gh pr create) is asked about first in every mode, Auto
 * too, and no other rule or earlier word skips it. The row's Always allow lets a plain push go (coder-agent.mjs pushRowOf);
 * a force push and a pull request still ask. The card's reason, or "". Any part of the command counts. `host`: where the push
 * goes (pushHostOf), named on the card; "" says only "Pushing". */
// (git named any way and with any of its own options in front, a quoted folder too: coder-gitforms.mjs. 2026-12-22.)
const GIT_PUSH_SRC = GIT_NAME_SRC + GIT_OPTS_SRC + "\\s+[\"']?push\\b[\"']?";
const GIT_PUSH_RE = new RegExp(GIT_PUSH_SRC), GIT_PUSH_REST = new RegExp(GIT_PUSH_SRC + "([^\\n;&|]*)");
export function aiPushWhy(command, host = "") {
  const s = String(command || "");
  if (/(^|[^\w.-])gh\s+pr\s+create\b/.test(s)) return "Opening a pull request on GitHub always asks first.";
  if (GIT_PUSH_RE.test(s)) return pushWhy(host);
  return "";
}
/** The push card's line: "Pushing to gitlab.com asks first.", or "Pushing asks first." where the remote's host is unknown. */
export const pushWhy = (host = "") => (String(host || "").trim() ? "Pushing to " + String(host).trim().slice(0, 120) + " asks first." : "Pushing asks first.");
/** Whether a command's push is a plain git push the git push row decides: no pull request, no force (`+ref`, -f …) in any part. */
export function plainGitPush(command) {
  const s = String(command || "");
  if (/(^|[^\w.-])gh\s+pr\s+create\b/.test(s) || !GIT_PUSH_RE.test(s)) return false;
  for (const part of s.split(/&&|\|\||;|\||\n/)) {
    const m = GIT_PUSH_REST.exec(part);
    if (!m) continue;
    const words = (m[2] || "").trim().split(/\s+/).filter(Boolean);
    if (words.some((w) => /^(--force|--force-with-lease(=.*)?|--force-if-includes|--mirror)$/.test(w) || (/^-[a-zA-Z]+$/.test(w) && w.includes("f")) || /^\+/.test(w))) return false;
  }
  return true;
}
/** The host a command's git push goes to: its remote's URL (written in the command, or the named remote's, else origin's or
 * the only remote's) read in `cwd`; "" when unknown. "github.com", "gitlab.com", "git.example.com". */
export function pushHostOf(command, cwd, env = process.env) {
  const m = GIT_PUSH_REST.exec(String(command || ""));
  if (!m) return "";
  const target = (m[2] || "").trim().split(/\s+/).filter((w) => w && !w.startsWith("-"))[0] || "";
  const git = (args) => { try { return execFileSync("git", args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0" }, timeout: 5000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).toString().trim(); } catch { return ""; } };
  let url = target && /[:/]/.test(target) ? target : "";
  if (!url && cwd) {
    let name = target;
    if (!name) { const all = git(["remote"]).split(/\s+/).filter(Boolean); name = all.includes("origin") ? "origin" : all.length === 1 ? all[0] : ""; }
    // (As written in the repository's settings, before any insteadOf: the host the person knows the remote by.)
    if (name) url = git(["config", "--get", "remote." + name + ".pushurl"]) || git(["config", "--get", "remote." + name + ".url"]);
  }
  return hostOfUrl(url);
}
/** A remote URL's host: https://h/…, ssh://user@h:22/…, user@h:path; "" for a local path. */
export function hostOfUrl(url) {
  const u = String(url || "").trim();
  let m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^/:]+)/i.exec(u);
  if (m) return /^file$/i.test(u.split(":")[0]) ? "" : m[1].toLowerCase();
  m = /^(?:[^@/\s]+@)?([a-z0-9.-]+\.[a-z]{2,}|[a-z0-9-]+):(?!\/)/i.exec(u);
  return m && !/^[a-z]$/i.test(m[1]) ? m[1].toLowerCase() : "";
}
