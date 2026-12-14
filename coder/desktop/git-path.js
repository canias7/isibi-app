// WHICH GIT CODER RUNS (owner, 2026-12-14). A new Windows user had no git at all, and picking a GitHub repository said
// "Connect GitHub" although she had. The Windows app now carries MinGit (Git for Windows' small copy made for apps to
// ship; fetch-mingit.js puts it in resources/git/), and this file chooses, each time it is asked (so a git installed while
// the app is open is used at once, with no restart):
//   Windows: the person's own git first: a git.exe on PATH, then Git for Windows' standard install folders
//            (%ProgramFiles%\Git\cmd, %LocalAppData%\Programs\Git\cmd), which PATH can miss right after an install until
//            Windows is restarted; else the copy the app carries; else none.
//   Mac, Linux: the computer's own `git`, as before (nothing is carried).
// Only when the carried copy is the one chosen is its cmd folder put first on the PATH Coder gives its runner (local.js),
// so the agent's own git commands find it; a person's own git leaves PATH alone. The carried copy is never put on the
// system's PATH and writes no system-wide settings: its own settings file is inside the app's folder (resources/git/etc).
"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** The pinned MinGit release (fetch-mingit.js downloads exactly this file and refuses any other bytes). */
const MINGIT_VERSION = "2.56.1.2";
const MINGIT_TAG = "v2.56.1.windows.2";
const MINGIT_FILE = "MinGit-2.56.1.2-64-bit.zip";
// (SHA-256 of MINGIT_FILE: the value in the release's own SHA-256 table, as Scoop's mingit manifest copies it from the
// release page (ScoopInstaller/Main bucket/mingit.json, 2.56.1.2), and the same as the file downloaded on 2026-12-14.)
const MINGIT_SHA256 = "e9a9cad9be796c049d2bf709aadb728d85615011675b8e0c67548bda66f30d28";

const fileThere = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const pathKey = (env) => Object.keys(env || {}).find((k) => k.toUpperCase() === "PATH") || "PATH";
const sameDir = (a, b) => path.win32.resolve(a).replace(/[\\/]+$/, "").toLowerCase() === path.win32.resolve(b).replace(/[\\/]+$/, "").toLowerCase();

/** The copy the app carries (Windows only), or "" when it has none (a run from source, a Mac, a build from before). */
function bundledGit({ resourcesPath = process.resourcesPath, platform = process.platform, exists = fileThere } = {}) {
  if (platform !== "win32" || !resourcesPath) return "";
  const p = path.win32.join(resourcesPath, "git", "cmd", "git.exe");
  try { return exists(p) ? p : ""; } catch { return ""; }
}

/**
 * The git Coder runs now: { kind, path, dir }.
 *   kind "user":    the person's own git (Windows); path its git.exe
 *   kind "bundled": the copy the app carries (Windows); dir its cmd folder, put first on the runner's PATH
 *   kind "system":  Mac and Linux: `git` from PATH, exactly as before
 *   kind "none":    Windows with no git at all (path "")
 */
function chooseGit({ platform = process.platform, env = process.env, exists = fileThere, resourcesPath = process.resourcesPath } = {}) {
  if (platform !== "win32") return { kind: "system", path: "git", dir: "" };
  const carried = bundledGit({ resourcesPath, platform, exists });
  const carriedDir = carried ? path.win32.dirname(carried) : "";
  const dirs = String(env[pathKey(env)] || "").split(";").map((d) => d.trim().replace(/^"(.*)"$/, "$1")).filter(Boolean);
  // 1. A git.exe on PATH (only absolute folders: never one in whatever folder the app happens to be in), not the carried one.
  for (const d of dirs) {
    if (!path.win32.isAbsolute(d) || (carriedDir && sameDir(d, carriedDir))) continue;
    const f = path.win32.join(d, "git.exe");
    if (exists(f)) return { kind: "user", path: f, dir: "" };
  }
  // 2. Git for Windows' standard install folders (for everyone, then for one person).
  const roots = [...new Set([env.ProgramFiles, env.ProgramW6432, "C:\\Program Files"].filter((x) => typeof x === "string" && x))];
  const places = [...roots.map((r) => path.win32.join(r, "Git", "cmd", "git.exe")), ...(env.LOCALAPPDATA ? [path.win32.join(env.LOCALAPPDATA, "Programs", "Git", "cmd", "git.exe")] : [])];
  for (const f of places) if (exists(f)) return { kind: "user", path: f, dir: "" };
  // 3. The app's own copy.
  if (carried) return { kind: "bundled", path: carried, dir: carriedDir };
  return { kind: "none", path: "", dir: "" };
}

/**
 * The environment for the runner (local.js): unchanged unless the carried copy is the chosen git, when its cmd folder goes
 * first on PATH (under the name this computer already uses for it: Path on Windows).
 */
function runnerEnv(env, choice) {
  if (!choice || choice.kind !== "bundled" || !choice.dir) return env;
  const k = pathKey(env);
  const rest = String(env[k] || "");
  return { ...env, [k]: choice.dir + (rest ? ";" + rest : "") };
}

/**
 * THE ENVIRONMENT FOR EVERY GIT COMMAND CODER ITSELF RUNS (a clone, a fetch, a worktree, the Changes pane's status; owner,
 * 2026-12-14: never a sign-in window). Git for Windows' settings (the carried MinGit's etc/gitconfig too) name Git
 * Credential Manager as the credential helper, which can open a login window over the app while a clone runs in the
 * background. So each of Coder's own git commands runs with no terminal prompt (GIT_TERMINAL_PROMPT=0) and Credential
 * Manager told never to ask (GCM_INTERACTIVE=never: a sign-in it already keeps still works, silently; one it would have to
 * ask for fails instead, and the clone says so). `extra`: one command's own settings. With the app's GitHub token
 * (folders.js githubAuthEnv) those also turn the credential helpers off altogether (credential.helper set to nothing, as
 * `-c credential.helper=` does, through git's GIT_CONFIG_* variables), so no helper runs at all for a token call.
 */
function coderGitEnv(extra = null) {
  const own = extra && typeof extra === "object" ? extra : {};
  return { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", ...own };
}
/** Does this environment keep Credential Manager from asking, and (`token`) turn every credential helper off? (tests) */
function noLoginWindow(env, { token = false } = {}) {
  if (!env || env.GIT_TERMINAL_PROMPT !== "0" || env.GCM_INTERACTIVE !== "never") return false;
  if (!token) return true;
  const n = Number(env.GIT_CONFIG_COUNT) || 0;
  for (let i = 0; i < n; i++) if (env["GIT_CONFIG_KEY_" + i] === "credential.helper" && env["GIT_CONFIG_VALUE_" + i] === "") return true;
  return false;
}

/** Said when there is no git to run (instead of "Connect GitHub", which was wrong: 2026-12-14). */
const GIT_MISSING = "Git isn't installed on this computer, so Coder can't get the repository. Install Git from https://git-scm.com/downloads, then try again.";

/** An error a git command gives when there is no git to run. */
function missingError() {
  const e = new Error(GIT_MISSING);
  e.code = "ENOGIT";
  return e;
}

/** Did this git command fail because git itself isn't there (rather than git running and saying no)? */
function isMissing(err, cwd = "") {
  if (!err) return false;
  if (err.code === "ENOGIT") return true;
  // (execFile says ENOENT when the program is missing, and also when the folder it runs in is: only the first counts.)
  if (err.code === "ENOENT") { if (!cwd) return true; try { return fs.statSync(cwd).isDirectory(); } catch { return false; } }
  return false;
}

/** git's own reason for a failure, one or two plain lines, trimmed ("" when it gave none). */
function gitReason(err) {
  if (!err) return "";
  const raw = String(err.stderr != null && String(err.stderr).trim() ? err.stderr : err.message || "");
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^Command failed:/.test(l) && !/^Cloning into /.test(l) && !/^hint:/.test(l));
  const s = lines.slice(-2).join(" ").replace(/^(fatal|error): /i, "").replace(/ (fatal|error): /gi, " ").replace(/Authorization: \S+ \S+/gi, "Authorization: …");
  return s.length > 300 ? s.slice(0, 297) + "…" : s;
}

/** Did git run and GitHub refuse it (no sign-in, no access, no such repository)? */
function isRefused(err) {
  return /could not read Username|terminal prompts disabled|Authentication failed|Repository not found|repository '[^']*' (?:not found|does not exist)|returned error: 40[134]|Invalid username or password|Permission denied \(publickey|Permission to \S+ denied|Write access to repository not granted/i.test(String((err && err.stderr) || "") + "\n" + String((err && err.message) || ""));
}

module.exports = { MINGIT_VERSION, MINGIT_TAG, MINGIT_FILE, MINGIT_SHA256, bundledGit, chooseGit, runnerEnv, coderGitEnv, noLoginWindow, GIT_MISSING, missingError, isMissing, gitReason, isRefused };
