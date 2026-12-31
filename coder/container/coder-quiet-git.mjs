/**
 * GIT IN A FOLDER OPENED READ ONLY (2026-12-31; coder-readonly.mjs). "Read only" says that nothing of the folder's own runs, and Coder's
 * own looks at its git (the branch and status a chat starts with, the Changes card, the @ list) keep to that too: git reads there, and
 * whatever the repository's own settings would have it start is off. What git tells stays as it was: the branch, the changed files,
 * their lines, the last commits. A folder you trust is not touched by any of this.
 *
 * The settings are given in git's own variable for them (what `git -c` uses), which stands over every settings file, those it includes
 * and a worktree's own too, and which every version of git reads.
 */
import { spawnSync } from "node:child_process";

const quote = (s) => "'" + String(s).replace(/'/g, "'\\''").replace(/!/g, "'\\!'") + "'";
/** Off in every repository. (An empty core.fsmonitor is "none" to every version of git.) */
const OFF = ["core.fsmonitor=", "core.hooksPath=/dev/null", "log.showSignature=false", "diff.submodule=short"];
/** For `git status` and `git diff`: a repository inside this one counts by the commit it is on, and is not gone into. */
export const QUIET_SUBMODULES = ["--ignore-submodules=dirty"];
const NAMES_MAX = 200;

/** The filters the settings name (`filter.<name>.…`), or null when they can't all be told. */
function filterNames(folder, env, run) {
  let r = null;
  try { r = run("git", ["config", "-z", "--name-only", "--get-regexp", "^filter\\."], { cwd: folder, env, encoding: "utf8", timeout: 5000, maxBuffer: 1024 * 1024, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; }
  if (!r || r.error || (r.status !== 0 && r.status !== 1)) return null;
  const names = new Set();
  for (const k of String(r.stdout || "").split("\0")) {
    const m = /^filter\.([\s\S]*)\.[^.]*$/i.exec(k);
    if (m) names.add(m[1]);
  }
  return names.size > NAMES_MAX || [...names].some((n) => /[=\r\n]/.test(n)) ? null : [...names];
}

/**
 * The environment for git in `folder`, made from `env`: the settings above, the folder's filters off, and nothing fetched. Where its
 * filters can't be told, git is given no repository at all, and says so as in a folder without one. `run`: spawnSync.
 */
export function quietGitEnv(folder, env = process.env, { run = spawnSync } = {}) {
  const base = { ...env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "none" };
  const set = (list) => [String(env.GIT_CONFIG_PARAMETERS || "").trim(), ...list.map(quote)].filter(Boolean).join(" ");
  const names = filterNames(folder, { ...base, GIT_CONFIG_PARAMETERS: set(OFF) }, run);
  if (!names) return { ...base, GIT_CONFIG_PARAMETERS: set(OFF), GIT_DIR: "/dev/null/none" };
  return { ...base, GIT_CONFIG_PARAMETERS: set([...OFF, ...names.flatMap((n) => ["clean=", "smudge=", "process=", "required=false"].map((k) => "filter." + n + "." + k))]) };
}
