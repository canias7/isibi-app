/**
 * THE STALE HELPER-WORKTREE SWEEP IN A LOCAL CHAT (2026-12-04). On Coder's own machines the sweep is the service's
 * (server.mjs worktreeNow, op "sweep"). In a local chat there is no such service: the worktrees are made by the owner's own
 * git, so the sweep runs with it too, from the runner, at a job's start. The rules are the same ones
 * (coder-worktree.mjs sweepStaleWorktrees; the reference worktrees docs, "Clean up subagent and background-session
 * worktrees"): only helpers' worktrees (.claude/worktrees/agent-* and wf-*), older than `days`, with no changed or untracked
 * file, no commit that is on no remote, not locked by the owner, and not locked by a job that is still running. Its branch
 * goes with it. git's own `worktree remove` is used without --force, so git refuses once more when something changed.
 */
import { execFile } from "node:child_process";
import { stat, lstat, readFile } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { sweepStaleWorktrees, sparseUndoScript, WORKTREE_DIR, SWEEP_DAYS_DEFAULT } from "./coder-worktree.mjs";

const run = (bin, args, { cwd, env, timeoutMs = 30_000 } = {}) => new Promise((done) => {
  execFile(bin, args, { cwd, env, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
    done({ code: err ? (Number.isInteger(err.code) ? err.code : 1) : 0, stdout: String(stdout || "") });
  });
});

/** The main checkout of the repository `dir` is in ("" when it is in none, or its git folder is not a plain .git). */
export async function mainCheckoutOf(dir, { env = process.env, bin = "git" } = {}) {
  const r = await run(bin, ["-C", dir, "rev-parse", "--path-format=absolute", "--git-common-dir"], { env });
  const common = r.code === 0 ? r.stdout.trim() : "";
  return common && /[\\/]\.git$/.test(common) ? dirname(common) : "";
}

/**
 * Sweeps the repository `dir` is in. → { ok, removed: [{ path, branch }] }. Never throws; a folder outside git sweeps nothing.
 * `live`: { runningJobs: Set, currentJobOf(chat) }, for a lock of Coder's whose job has ended (coder-worktree.mjs lockIsStale).
 */
export async function localWorktreeSweep({ dir, days = SWEEP_DAYS_DEFAULT, live = null, now = Date.now(), env = process.env, bin = "git" } = {}) {
  try {
    const main = typeof dir === "string" && dir ? await mainCheckoutOf(dir, { env, bin }) : "";
    if (!main) return { ok: true, removed: [] };
    const base = join(main, WORKTREE_DIR);
    const git = (args, { workTree = "" } = {}) => run(bin, ["-C", workTree || main, ...args], { env });
    // (A worktree's age: its folder's last change, or its record's in the git folder, whichever is later.)
    const age = async (w) => {
      const a = await stat(w).then((x) => x.mtimeMs, () => NaN);
      const admin = String(await readFile(join(w, ".git"), "utf8").catch(() => "")).replace(/^gitdir:\s*/, "").trim();
      const b = admin ? await stat(admin).then((x) => x.mtimeMs, () => NaN) : NaN;
      return Number.isFinite(b) ? Math.max(Number.isFinite(a) ? a : 0, b) : a;
    };
    const remove = async (w, br) => {
      if (!resolve(w).startsWith(base + "/") && !resolve(w).startsWith(base + "\\")) return false;
      const gone = !(await lstat(w).then(() => true, () => false));
      if ((await git(gone ? ["worktree", "prune"] : ["worktree", "remove", w])).code !== 0) return false;
      // (Only the branch Coder made for a helper's worktree, and only when git agrees nothing on it is unmerged or unpushed
      // work the sweep missed: the sweep already checked, so -D, as the helper's own finish does.)
      if (br && /^worktree-(agent|wf)-[A-Za-z0-9._-]{1,200}$/.test(br)) await git(["branch", "-D", br]);
      // (A sparse worktree gone: extensions.worktreeConfig undone when Coder turned it on and no worktree needs it. 2026-12-08.)
      await run("sh", ["-c", sparseUndoScript(main)], { env });
      return true;
    };
    return { ok: true, removed: await sweepStaleWorktrees({ main, git, age, remove, days, now, live }) };
  } catch { return { ok: true, removed: [] }; }
}
