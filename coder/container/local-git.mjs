// A LOCAL CHAT'S CHANGES (2026-12-02, the owner's mockups pr-mock 1-2): the Changes card (in the details panel) and its diff,
// with the person's OWN git on their computer, in the chat's folder. Read only: nothing here writes to the folder, and nothing
// reaches Coder's server or GitHub.
// (NO GITHUB HERE, owner, 2026-12-05: Create PR, the pull request's status and "Merge when ready" were removed with the card's
// button: /git/pr, /git/prstatus and /git/merge are gone. Coder itself may still run git and gh in a command when asked.)
// (GITHUB AGAIN, 2026-12-10, the owner's plan: /git/push and /git/pull, run only from the person's own buttons on the card.)
import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { GIT_NAME_SRC, GIT_OPTS_SRC } from "./coder-gitforms.mjs";

/** The paths the desktop app may call for this (also in LOCAL_PATHS and desktop/local.js PATHS; that list still names the
 * three removed ones until the app's next build, and the runner refuses them). */
export const GIT_PATHS = ["/git/changes", "/git/diff", "/git/push", "/git/pull"];
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const MAX_PATCH = 400 * 1024;

/** Runs a program in the folder: { code, out, err } (never throws). (GCM_INTERACTIVE=never, 2026-12-14: Git for Windows'
 * Credential Manager never opens a sign-in window for Coder's own git commands, such as the background fetch; a token call
 * turns the helpers off altogether, githubAuthEnv.) */
export function runIn(cwd, env) {
  return (cmd, args, { timeout = 60000, env: extra = null } = {}) => new Promise((ok) => {
    execFile(cmd, args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", NO_COLOR: "1", ...(extra || {}) }, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (e, out, err) => {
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

/** `git diff --numstat` lines into files: { path, add, del }. */
export function parseNumstat(text) {
  const files = [];
  for (const l of String(text || "").split("\n")) {
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(l);
    if (m) files.push({ path: m[3], add: m[1] === "-" ? 0 : Number(m[1]), del: m[2] === "-" ? 0 : Number(m[2]) });
  }
  return files;
}

async function isRepo(run) { const r = await run("git", ["rev-parse", "--is-inside-work-tree"]); return r.code === 0 && r.out.trim() === "true"; }
async function base(run) { const r = await run("git", ["rev-parse", "--verify", "-q", "HEAD"]); return r.code === 0 ? "HEAD" : EMPTY_TREE; }
async function untracked(run) { const r = await run("git", ["ls-files", "--others", "--exclude-standard", "-z"]); return r.code === 0 ? r.out.split("\0").filter(Boolean) : []; }

async function changes(run, cwd) {
  if (!(await isRepo(run))) return { ok: true, repo: false };
  const b = await base(run);
  const br = await run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  const ns = await run("git", ["diff", b, "--numstat"]);
  const files = parseNumstat(ns.out);
  for (const f of await untracked(run)) files.push({ path: f, add: lineCount(join(cwd, f)), del: 0, untracked: true });
  const branch = br.code === 0 ? br.out.trim() : "";
  const gh = await ghState(run, cwd, files.length);
  return { ok: true, repo: true, branch, files, add: files.reduce((a, f) => a + f.add, 0), del: files.reduce((a, f) => a + f.del, 0), ...(gh ? { gh } : {}) };
}

// GITHUB (2026-12-10, the owner's plan C-E): a folder whose origin is on github.com shows what is not on GitHub yet, with
// Push and Pull request, and GitHub's newer commits, with Pull. Push and Pull run only from the person's own buttons.
/** owner/repo from a github.com remote address (https, ssh or git@), or "". */
export function githubRepoOf(url) {
  const m = /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|ssh:\/\/git@github\.com(?::\d+)?\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(String(url || "").trim());
  return m ? m[1] + "/" + m[2] : "";
}
// PUSHING WITH THE GITHUB CONNECTION MADE IN THE APP (owner, 2026-12-10: "Yes bro bring it back pls"): like the old cloud
// chats, a local chat's push, pull and fetch go to GitHub with the person's GitHub connection in Coder (Repositories), not the
// computer's own git sign-in. Coder's server hands the runner a short-lived token for the one repository (src/coder-envapi.mjs
// localGitToken), used for that one git command only, through git's environment (GIT_CONFIG_COUNT): never written to disk,
// never in the remote address or .git/config, never on a command line, never shown to Coder's AI or in what a tool says.
// Without a GitHub connection in the app, the computer's own git is used, as before.
export const CONNECT_GITHUB = "Connect GitHub in Repositories to push.";
/** A push or pull request refused because the person can't push to the repository (owner, 2026-12-11; no fork is made). */
export const noPushText = (repo) => "You can't push to " + repo + ". It isn't your repository.";
/** True when git's or GitHub's answer says the person has no push access (not a missing sign-in). */
export const noPushAccess = (t) => /Permission to [^ ]+ denied|denied to |403|Resource not accessible|not have (push|write)|no (push|write) access/i.test(String(t || ""));
/**
 * WHY GIT DIDN'T PUSH, FETCH OR COMMIT, by its real cause (GH7 to GH9, 2026-12-22; before, a repository rule read as "GitHub has newer
 * commits", a refused sign-in as "couldn't be reached", and a hook's own words were lost).
 */
/** git's or a hook's own last words: "remote:" and "error:" taken off, blank and stock lines dropped, at most `max` characters of the end. */
export function gitWords(text, max = 600) {
  const l = String(text || "").replace(/\r/g, "\n").split("\n").map((x) => x.replace(/^\s*(?:remote:\s*)?(?:error:\s*)?/, "").replace(/^! ?\[remote rejected\] .*?\((.*)\)\s*$/, "$1").trim())
    .filter((x) => x && /[A-Za-z0-9]/.test(x) && !/^(To https?:|To git@|failed to push some refs|hint:|Everything up-to-date|(Enumerating|Counting|Compressing|Writing) objects|Delta compression|Resolving deltas|Total \d+)/.test(x));
  const t = l.join(" · ");
  return t.length > max ? "… " + t.slice(-max) : t;
}
const UNREACHED = "GitHub couldn't be reached. Check the connection and try again";
const REFUSED_SIGNIN = "GitHub refused the sign-in. Connect GitHub again in Coder (Connectors, GitHub)";
const offlineSaid = (t) => /Could not resolve host|Failed to connect|Couldn't connect|Connection (timed out|refused|reset|was reset)|Operation timed out|Network is unreachable|Empty reply from server|SSL_ERROR|unexpected disconnect/i.test(t);
/** A refused push: { kind, why }, kind "protected" | "rule" | "behind" | "denied" | "signin" | "offline" | "other". `mine`: with the app's own GitHub connection. */
export function pushFailed(text, { repo = "", branch = "", mine = true } = {}) {
  const t = String(text || ""), words = gitWords(t);
  if (/GH006|protected branch/i.test(t)) return { kind: "protected", why: "GitHub refused: " + branch + " is protected" };
  if (/GH013|GH009|rule violations|push protection|\[remote rejected\]|hook declined/i.test(t)) return { kind: "rule", why: "GitHub refused the push by a rule of the repository" + (words ? ": " + words : "") + ". Pulling won't help; change what is pushed, or tell the owner" };
  if (/non-fast-forward|fetch first|\[rejected\]/i.test(t)) return { kind: "behind", why: "GitHub has newer commits on " + branch };
  if (offlineSaid(t)) return { kind: "offline", why: UNREACHED };
  if (noPushAccess(t)) return { kind: "denied", why: mine ? noPushText(repo) : CONNECT_GITHUB };
  if (/401|Authentication|Invalid username|could not read Username|denied|Permission/i.test(t)) return { kind: "signin", why: mine ? REFUSED_SIGNIN : CONNECT_GITHUB };
  return { kind: "other", why: "the push didn't go through" + (words ? ": " + words : "") };
}
/** A failed fetch, by its cause (a stopped one says nothing: it took too long). */
export function fetchFailed(text, { repo = "" } = {}) {
  const t = String(text || "");
  if (!t.trim() || offlineSaid(t)) return "GitHub couldn't be reached";
  if (/Repository not found|not found|403|denied/i.test(t)) return "GitHub doesn't let this account read " + repo;
  if (/401|Authentication|Invalid username|could not read Username/i.test(t)) return REFUSED_SIGNIN;
  return "GitHub's commits couldn't be fetched (" + gitWords(t, 300) + ")";
}
const noIdentity = (t) => /user\.(name|email)|identity|empty ident|auto-detect email/i.test(String(t || ""));
/** A failed commit: no name and email, else what git or the project's own hook said. */
export const commitFailed = (c, who) => (noIdentity(c.err + c.out) ? ": git doesn't know " + who + " name and email on this computer" : gitWords(c.err + "\n" + c.out) ? ": " + gitWords(c.err + "\n" + c.out) : "");
/**
 * WORK OF THE PERSON'S OWN UNDER WAY IN THE FOLDER (GH2, 2026-12-22): a merge, rebase, cherry-pick or revert not finished yet, and the
 * files still in conflict. A pull never starts on top of one (its clean-up threw the person's merge away, with what they had
 * resolved by hand), and a push never commits files still in conflict. → { what, files }, what "" when there is none.
 */
export async function underWay(run) {
  let what = "";
  for (const [ref, w] of [["MERGE_HEAD", "merge"], ["CHERRY_PICK_HEAD", "cherry-pick"], ["REVERT_HEAD", "revert"]]) if (!what && (await run("git", ["rev-parse", "-q", "--verify", ref])).code === 0) what = w;
  if (!what) for (const d of ["rebase-merge", "rebase-apply"]) { const p = await run("git", ["rev-parse", "--path-format=absolute", "--git-path", d]); if (!what && p.code === 0 && p.out.trim() && existsSync(p.out.trim())) what = "rebase"; }
  return { what, files: await conflicted(run) };
}
async function conflicted(run) { const u = await run("git", ["diff", "--name-only", "--diff-filter=U", "-z"]); return u.code === 0 ? [...new Set(u.out.split("\0").filter(Boolean))] : []; }
const named = (files, n = 10) => files.slice(0, n).join(", ") + (files.length > n ? " and " + (files.length - n) + " more" : "");
/** The environment that gives one git command the token (and turns off the computer's own credential helpers for it). */
export function githubAuthEnv(token) {
  const basic = Buffer.from("x-access-token:" + String(token)).toString("base64");
  return {
    GIT_CONFIG_COUNT: "4",
    GIT_CONFIG_KEY_0: "credential.helper", GIT_CONFIG_VALUE_0: "",
    GIT_CONFIG_KEY_1: "http.https://github.com/.extraheader", GIT_CONFIG_VALUE_1: "Authorization: Basic " + basic,
    // (An ssh origin goes over https for this one command, so the token can be used.)
    GIT_CONFIG_KEY_2: "url.https://github.com/.insteadOf", GIT_CONFIG_VALUE_2: "git@github.com:",
    GIT_CONFIG_KEY_3: "url.https://github.com/.insteadOf", GIT_CONFIG_VALUE_3: "ssh://git@github.com/",
  };
}
/** `auth(repo, write)` (the runner's ask to Coder's server) → { env } (a token), { env: null, none } (no GitHub connection in
 * the app: the computer's own git), { env: null } (no way to ask) or { error } (refused: nothing is sent). */
export async function gitAuth(auth, repo, write) {
  if (typeof auth !== "function" || !repo) return { env: null };
  let r;
  try { r = await auth(repo, write === true); } catch { r = null; }
  if (r && typeof r.token === "string" && r.token) return { env: githubAuthEnv(r.token) };
  if (r && r.none === true) return { env: null, none: true };
  return { error: String((r && r.error) || "error: Coder's server could not be reached").replace(/^error: /, "") };
}
async function originRepo(run) { const o = await run("git", ["remote", "get-url", "origin"]); return o.code === 0 ? githubRepoOf(o.out) : ""; }
const FETCHED = new Map();
const FETCH_EVERY_MS = 60 * 1000;
async function ghState(run, cwd, dirty) {
  const o = await run("git", ["remote", "get-url", "origin"]);
  const repo = o.code === 0 ? githubRepoOf(o.out) : "";
  if (!repo) return null;
  const up = await run("git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  const upstream = up.code === 0 ? up.out.trim() : "";
  let ahead = 0, behind = 0;
  if (upstream) {
    const c = await run("git", ["rev-list", "--left-right", "--count", "HEAD...@{u}"]);
    const m = /^(\d+)\s+(\d+)/.exec(c.out.trim());
    if (c.code === 0 && m) { ahead = Number(m[1]); behind = Number(m[2]); }
  } else {
    // (A branch never pushed: its commits that no remote branch has.)
    const c = await run("git", ["rev-list", "--count", "HEAD", "--not", "--remotes"]);
    if (c.code === 0) ahead = Number(c.out.trim()) || 0;
  }
  return { repo, upstream, ahead, behind, dirty };
}
/** Asks GitHub for its newer commits, at most once a minute per folder (the card looks often). Never changes the files. */
async function fetchSome(run, cwd, auth, now = Date.now()) {
  if (now - (FETCHED.get(cwd) || 0) < FETCH_EVERY_MS) return;
  FETCHED.set(cwd, now);
  const repo = await originRepo(run);
  const a = repo ? await gitAuth(auth, repo, false) : { env: null };
  if (a.error) return;
  await run("git", ["fetch", "--quiet", "origin"], { timeout: 20000, env: a.env });
}
const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
/** The branch GitHub opens by default (origin/HEAD), else main or master when there. */
async function defaultBranch(run) {
  const h = await run("git", ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  if (h.code === 0 && h.out.trim()) return h.out.trim().replace(/^origin\//, "");
  for (const b of ["main", "master"]) { const r = await run("git", ["rev-parse", "--verify", "-q", "refs/remotes/origin/" + b]); if (r.code === 0) return b; }
  return "";
}
/** The branch's own branch on GitHub, origin/<name>, when it is there though it was never tied to it (a first push refused as behind), or "". GH11. */
async function ownOnGithub(run) {
  const b = (await run("git", ["rev-parse", "--abbrev-ref", "HEAD"])).out.trim();
  return b && b !== "HEAD" && (await run("git", ["rev-parse", "--verify", "-q", "refs/remotes/origin/" + b])).code === 0 ? "origin/" + b : "";
}
/** PUSH (the person's button): uncommitted work is committed first, then the branch goes to GitHub. For a pull request, a
 * folder on GitHub's default branch moves to a new branch of its own first, so the pull request has something to compare. */
async function push(run, cwd, body, auth) {
  if (!(await isRepo(run))) return { ok: false, error: "This folder isn't a git repository." };
  const o = await run("git", ["remote", "get-url", "origin"]);
  const repo = o.code === 0 ? githubRepoOf(o.out) : "";
  if (!repo) return { ok: false, error: "This folder has no GitHub repository to push to." };
  const pr = !!(body && body.pr);
  let branch = (await run("git", ["rev-parse", "--abbrev-ref", "HEAD"])).out.trim();
  if (!branch || branch === "HEAD") return { ok: false, error: "This folder isn't on a branch, so there is nothing to push. Switch to a branch first." };
  const uw = await underWay(run);
  if (uw.files.length) return { ok: false, error: "This folder has files still in conflict (" + named(uw.files, 5) + "). Finish or undo that " + (uw.what || "merge") + " first, then push." };
  const base = await defaultBranch(run);
  if (pr && base && branch === base) {
    const nb = "coder/" + stamp();
    const s = await run("git", ["switch", "-c", nb]);
    if (s.code !== 0) return { ok: false, error: "A new branch for the pull request could not be made." };
    branch = nb;
  }
  const st = await run("git", ["status", "--porcelain"]);
  if (st.code === 0 && st.out.trim()) {
    const msg = String((body && body.message) || "").trim().slice(0, 200) || "Changes from Coder";
    const a = await run("git", ["add", "-A"]);
    const c = a.code === 0 ? await run("git", ["commit", "-m", msg]) : a;
    if (c.code !== 0) return { ok: false, error: "Your changes could not be committed" + commitFailed(c, "your") + "." };
  }
  const ga = await gitAuth(auth, repo, true);
  if (ga.error) return { ok: false, error: noPushAccess(ga.error) ? noPushText(repo) : ga.error, branch };
  const p = await run("git", ["push", "-u", "origin", "HEAD"], { timeout: 120000, env: ga.env });
  if (p.code !== 0) {
    const f = pushFailed(p.err + p.out, { repo, branch, mine: !!ga.env });
    const why = f.kind === "behind" ? "GitHub has newer changes on this branch. Pull them first, then push." : f.kind === "other" ? "The push didn't go through. Check your connection and try again." : f.why.replace(/[.\s]+$/, "") + ".";
    return { ok: false, error: why, branch };
  }
  return { ok: true, repo, branch, ...(pr ? { url: "https://github.com/" + repo + "/compare/" + (base && base !== branch ? encodeURIComponent(base) + "..." : "") + encodeURIComponent(branch) + "?expand=1" } : {}) };
}
/** PULL (the person's button): GitHub's newer commits, only when they fit on top (fast-forward). Never overwrites work here. */
async function pull(run, auth) {
  if (!(await isRepo(run))) return { ok: false, error: "This folder isn't a git repository." };
  const repo = await originRepo(run);
  const a = repo ? await gitAuth(auth, repo, false) : { env: null };
  if (a.error) return { ok: false, error: a.error };
  const f = await run("git", ["fetch", "--quiet", "origin"], { timeout: 60000, env: a.env });
  if (f.code !== 0) { const why = fetchFailed(f.err, { repo }); return { ok: false, error: why === "GitHub couldn't be reached" ? why + ". Check your connection and try again." : why + "." }; }
  const up = await run("git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  const from = up.code === 0 && up.out.trim() ? up.out.trim() : await ownOnGithub(run);
  if (!from) return { ok: false, error: "This branch isn't on GitHub yet, so there is nothing to pull." };
  const m = await run("git", ["merge", "--ff-only", from], { timeout: 60000 });
  if (m.code !== 0) {
    const t = m.err + m.out;
    const why = /would be overwritten|untracked working tree/i.test(t) ? "GitHub's changes touch files you changed here, so nothing was pulled. Push or put aside your changes first." : /Not possible to fast-forward|diverg|not a fast-forward/i.test(t) ? "Your copy and GitHub's both have new commits, so they can't be joined automatically. Nothing was changed." : "The pull didn't go through. Nothing was changed.";
    return { ok: false, error: why };
  }
  return { ok: true };
}

async function diff(run) {
  if (!(await isRepo(run))) return { ok: true, repo: false, files: [] };
  const b = await base(run);
  const out = [];
  let size = 0;
  const ns = parseNumstat((await run("git", ["diff", b, "--numstat"])).out);
  for (const f of ns) {
    const d = await run("git", ["diff", b, "--no-color", "--", f.path]);
    const patch = size > MAX_PATCH ? "" : d.out; size += patch.length;
    out.push({ ...f, patch });
  }
  for (const f of await untracked(run)) {
    const d = await run("git", ["diff", "--no-index", "--no-color", "--", process.platform === "win32" ? "NUL" : "/dev/null", f]);
    const patch = size > MAX_PATCH ? "" : d.out; size += patch.length;
    const n = parseNumstat((await run("git", ["diff", "--no-index", "--numstat", "--", process.platform === "win32" ? "NUL" : "/dev/null", f])).out)[0];
    out.push({ path: f, add: n ? n.add : 0, del: 0, untracked: true, patch });
  }
  return { ok: true, repo: true, files: out };
}

/** Answers one of GIT_PATHS in the folder: { status, body }. `run` is given by tests. */
export async function localGit(path, body, { cwd, env = process.env, run = null, auth = null } = {}) {
  const R = run || runIn(cwd, env);
  const p = String(path || "").split("?")[0];
  if (p === "/git/changes" && body && body.fetch === true) await fetchSome(R, cwd, auth);
  const b = p === "/git/changes" ? await changes(R, cwd) : p === "/git/diff" ? await diff(R) : p === "/git/push" ? await push(R, cwd, body, auth) : p === "/git/pull" ? await pull(R, auth) : null;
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

// A LOCAL GITHUB CHAT'S OWN BRANCH, PUSH AND PULL REQUEST (2026-12-10, the cloud's GitHub tools brought back for local chats):
// a chat whose folder is a clone with a github.com origin works on a branch of its own, coder/<chat>, from its first change, and
// never commits to GitHub's default branch. Coder's push_branch pushes that branch (asked first while the git push row is on Ask: coder-agent.mjs
// pushGate), and pull_request opens a draft pull request through Coder's server, which holds the person's GitHub sign-in.
// The default branch counts as protected: nothing is ever pushed to it from here, and nothing is merged.
/** The chat's own branch: coder/<the chat's id, short>. */
export function chatBranchFor(chat) {
  const id = String(chat || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 12);
  return "coder/" + (id || stamp());
}
/** owner/repo of the folder's github.com origin, found at once (the tools are offered only for such a folder), or "". */
export function localGithubRepoSync(cwd, env = process.env) {
  try {
    return githubRepoOf(execFileSync("git", ["remote", "get-url", "origin"], { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0" }, timeout: 10000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).toString());
  } catch { return ""; }
}
/**
 * EACH CHAT ITS OWN BRANCH (owner, 2026-12-11, as Claude Code: a chat never continues another chat's branch). Since
 * 2026-12-11 (later) each GitHub chat has its own worktree (~/.coder/worktrees/<owner>__<repo>/<id>, desktop/folders.js clone),
 * made detached at the branch picked; before the chat's first change it is put on coder/<chat>:
 * - already there: nothing to do;
 * - the branch exists (an older chat reopened): switched back to it;
 * - a new chat: made from where the copy is (the branch picked).
 * A chat from before that still works in the shared copy ~/.coder/repos/<owner>__<repo>: on another chat's coder/… branch, its
 * new branch starts from the default branch, and only when that copy is clean; another chat's uncommitted work is never
 * committed or carried over (the files are named, and the copy stays as it is). → { ok, branch, moved } or { ok: false, why }.
 */
export async function ensureChatBranch(run, chat) {
  if (!(await isRepo(run))) return { ok: false, why: "This folder isn't a git repository." };
  const cur = (await run("git", ["rev-parse", "--abbrev-ref", "HEAD"])).out.trim();
  const want = chatBranchFor(chat);
  if (cur === want) return { ok: true, branch: want, moved: false };
  const otherChat = cur.startsWith("coder/");
  if (otherChat) {
    const st = (await run("git", ["status", "--porcelain"])).out.split("\n").filter(Boolean).map((l) => l.slice(3).trim());
    if (st.length) return { ok: false, why: "This copy has another chat's uncommitted changes on " + cur + " (" + st.slice(0, 5).join(", ") + (st.length > 5 ? ", …" : "") + "), so it stayed there. Start a new chat on the repository to get a copy of its own." };
  }
  const has = await run("git", ["rev-parse", "--verify", "-q", "refs/heads/" + want]);
  let s;
  if (has.code === 0) s = await run("git", ["switch", want]);
  else {
    let from = "";
    const def = otherChat ? await defaultBranch(run) : "";
    if (def) for (const r of ["refs/remotes/origin/" + def, "refs/heads/" + def]) { if ((await run("git", ["rev-parse", "--verify", "-q", r])).code === 0) { from = r.replace(/^refs\/(remotes|heads)\//, ""); break; } }
    s = await run("git", ["switch", "-c", want, ...(from ? ["--no-track", from] : [])]);
  }
  if (s.code !== 0) return { ok: false, why: "The chat's own branch " + want + " could not be opened (" + String(s.err || "").trim().split("\n").pop().slice(0, 160) + "), so the copy stayed on " + (cur || "its branch") + "." };
  return { ok: true, branch: want, moved: true };
}
/** Whether a branch may be pushed to from a chat: never GitHub's default branch (nor main or master). "" or the reason. */
export function protectedWhy(branch, def) {
  const b = String(branch || "");
  if (!b || b === "HEAD") return "error: this folder isn't on a branch";
  if ((def && b === def) || b === "main" || b === "master") return "error: " + b + " is a protected branch; Coder never pushes to it or merges into it. The work stays on the chat's own branch.";
  return "";
}
/**
 * push_branch / pull_request's push in a local GitHub chat (deps.pushNow): onto the chat's own branch, commits what is on the
 * disk, pushes that branch only. → { ok, pushed, changed, sha, branch } or { ok: false, why, changed?, sha? }.
 */
export async function localPushNow(run, { chat, message = "", auth = null } = {}) {
  const o = await run("git", ["remote", "get-url", "origin"]);
  const repo = o.code === 0 ? githubRepoOf(o.out) : "";
  if (!repo) return { ok: false, why: "error: this folder has no GitHub repository to push to" };
  // (Files still in conflict are never committed for the person: GH2, 2026-12-22.)
  const uw = await underWay(run);
  if (uw.files.length) return { ok: false, why: "error: nothing was pushed: this folder has files still in conflict (" + named(uw.files) + ") from a " + (uw.what || "merge") + " under way. Resolve them and git add them first, or ask the owner" };
  const e = await ensureChatBranch(run, chat);
  if (!e.ok) return { ok: false, why: "error: " + e.why };
  const branch = e.branch;
  const no = protectedWhy(branch, await defaultBranch(run)) || (branch.startsWith("coder/") ? "" : "error: Coder pushes only to its own coder/… branches, not " + branch);
  if (no) return { ok: false, why: no };
  let changed = false;
  const st = await run("git", ["status", "--porcelain"]);
  if (st.code === 0 && st.out.trim()) {
    const a = await run("git", ["add", "-A"]);
    const c = a.code === 0 ? await run("git", ["commit", "-m", String(message || "").trim().slice(0, 200) || "Changes from Coder"]) : a;
    if (c.code !== 0) return { ok: false, why: "error: the changes could not be committed" + commitFailed(c, "the person's") };
    changed = true;
  }
  const sha = (await run("git", ["rev-parse", "HEAD"])).out.trim();
  const a = await gitAuth(auth, repo, true);
  if (a.error) return { ok: false, why: "error: " + (noPushAccess(a.error) ? noPushText(repo) : a.error), changed, sha, branch };
  const p = await run("git", ["push", "-u", "origin", "HEAD:refs/heads/" + branch], { timeout: 120000, env: a.env });
  if (p.code !== 0) {
    const { why } = pushFailed(p.err + p.out, { repo, branch, mine: !!a.env });
    return { ok: false, why: "error: " + why, changed, sha, branch };
  }
  return { ok: true, pushed: !/Everything up-to-date/i.test(p.err + p.out), changed, sha, branch, repo };
}
/** Merging from a local chat is refused, as the cloud refused it (gh pr merge, or GitHub's merge API): the reason, or "". */
export function aiMergeWhy(command) {
  const s = String(command || "");
  if (/(^|[^\w.-])gh\s+pr\s+merge\b/.test(s) || /(^|[^\w.-])gh\s+api\b[^\n;|&]*\/pulls\/\d+\/merge\b/.test(s)) return "Coder never merges a pull request; the person merges it on GitHub.";
  return "";
}

/**
 * A GITHUB WORKSPACE'S pull TOOL (owner, 2026-12-11: "the workspace decides how GitHub works"): fetches origin with the GitHub
 * connection made in Coder (gitAuth, a read token for this one repository) and brings `branch` from GitHub (left out: the
 * branch's own upstream, else the default branch) into the working copy: a fast-forward when it can, else a merge commit. A
 * merge that conflicts is undone, so the folder is left as it was. Never pushes, never rewrites history, and never starts while a
 * merge (or rebase …) of the person's own is under way: that one is theirs (GH2, 2026-12-22).
 * → { ok, from, how: "up-to-date" | "fast-forward" | "merge", head } or { ok: false, why }.
 */
export async function localPullNow(run, { branch = "", auth = null } = {}) {
  if (!(await isRepo(run))) return { ok: false, why: "error: this folder isn't a git repository" };
  const want = String(branch || "").trim();
  // (Git's own rules, 2026-12-22: one with #, @, + or an accent was refused.)
  if (want && (want.length > 244 || want === "@" || /[\u0000-\u0020\u007f~^:?*[\\]|\.\.|@\{|\/\/|^[-/]|[./]$/.test(want))) return { ok: false, why: "error: branch must be a branch name" };
  const repo = await originRepo(run);
  if (!repo) return { ok: false, why: "error: this folder has no GitHub repository to pull from" };
  const uw = await underWay(run);
  if (uw.what || uw.files.length) return { ok: false, why: "error: a " + (uw.what || "merge") + " is already under way in this folder" + (uw.files.length ? " (still in conflict: " + named(uw.files) + ")" : "") + ", so nothing was pulled and it was left as it is. Finish it or undo it first; it may be the owner's own, so ask before touching it" };
  const a = await gitAuth(auth, repo, false);
  if (a.error) return { ok: false, why: "error: " + a.error };
  const f = await run("git", ["fetch", "--quiet", "origin"], { timeout: 120000, env: a.env });
  if (f.code !== 0) return { ok: false, why: "error: " + fetchFailed(f.err, { repo }) + ", so nothing was pulled" };
  let from = "";
  if (want) from = "origin/" + want;
  else {
    const up = await run("git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    if (up.code === 0 && up.out.trim()) from = up.out.trim();
    else { from = await ownOnGithub(run); if (!from) { const def = await defaultBranch(run); if (def) from = "origin/" + def; } }
  }
  if (!from) return { ok: false, why: "error: there is no branch on GitHub to pull from; give branch" };
  const has = await run("git", ["rev-parse", "--verify", "-q", from + "^{commit}"]);
  if (has.code !== 0) return { ok: false, why: "error: GitHub has no branch " + from.replace(/^origin\//, "") };
  const head = async () => (await run("git", ["rev-parse", "HEAD"])).out.trim();
  const before = await head();
  const ff = await run("git", ["merge", "--ff-only", from], { timeout: 60000 });
  if (ff.code === 0) { const now = await head(); return { ok: true, from, how: now === before ? "up-to-date" : "fast-forward", head: now }; }
  const inWay = (t) => /would be overwritten|untracked working tree|local changes/i.test(t);
  const IN_WAY = "error: GitHub's changes touch files changed here and not committed, so nothing was pulled. Commit them (or push_branch) first.";
  if (inWay(ff.err + ff.out)) return { ok: false, why: IN_WAY };
  const m = await run("git", ["merge", "--no-edit", from], { timeout: 60000 });
  if (m.code !== 0) {
    // (THE REAL CAUSE, GH10, 2026-12-22: every failure read as "changed the same lines", and a conflict's files were not named.)
    const said = m.err + "\n" + m.out, files = await conflicted(run);
    // (Only the merge started here is undone: none was under way before it.)
    if ((await run("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"])).code === 0) await run("git", ["merge", "--abort"]);
    if (files.length) return { ok: false, why: "error: " + from + " and this copy changed the same lines in " + named(files) + ", so the merge was undone and nothing changed. Tell the owner." };
    if (inWay(said)) return { ok: false, why: IN_WAY };
    if (noIdentity(said)) return { ok: false, why: "error: joining " + from + " needs a merge commit, and git doesn't know the person's name and email on this computer (git config user.name and user.email), so nothing was pulled." };
    return { ok: false, why: "error: " + from + " could not be merged, so nothing was pulled" + (gitWords(said) ? ": " + gitWords(said) : "") };
  }
  return { ok: true, from, how: "merge", head: await head() };
}

/**
 * A GITHUB WORKSPACE'S OWN git push IN bash (owner, 2026-12-11): refused outright, whatever is answered, when it force-pushes,
 * deletes a branch or tag on GitHub, or pushes to main or master. The reason, or "".
 */
export function aiPushRefusedWhy(command) {
  const s = String(command || "");
  for (const part of s.split(/&&|\|\||;|\||\n/)) {
    const m = GIT_PUSH_REST.exec(part);
    if (!m) continue;
    const rest = m[2] || "";
    const words = rest.trim().split(/\s+/).filter(Boolean);
    if (words.some((w) => /^(-f|--force|--force-with-lease(=.*)?|--force-if-includes|--mirror|--prune)$/.test(w) || (/^-[a-zA-Z]+$/.test(w) && w.includes("f")))) return "Coder never force-pushes.";
    if (words.some((w) => w === "--delete" || w === "-d" || (/^-[a-zA-Z]+$/.test(w) && w.includes("d")) || /^:/.test(w))) return "Coder never deletes a branch or tag on GitHub.";
    if (words.some((w) => /^\+/.test(w))) return "Coder never force-pushes.";
    if (words.some((w) => /(^|:)(refs\/heads\/)?(main|master)$/.test(w) || w === "HEAD:main" || w === "HEAD:master")) return "Coder never pushes to main or master.";
  }
  return "";
}
