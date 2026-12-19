// BASH IN ITS OWN PID NAMESPACE WHILE THE ENVIRONMENT SCRUB IS ON, ON LINUX (2026-12-19; Claude Code's env-vars docs,
// CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "On Linux, the scrub also runs Bash subprocesses in an isolated PID namespace so they
// can't read host process environments through `/proc`. As a side effect, `ps`, `pgrep`, and `kill` can't see or signal host
// processes."; changelog 2.1.98: "Added subprocess sandboxing with PID namespace isolation on Linux when
// CLAUDE_CODE_SUBPROCESS_ENV_SCRUB is set"). Here the environment's CODER_SUBPROCESS_ENV_SCRUB.
//
// util-linux's `unshare`, as the person's own user (a user namespace that maps their own user id, so files, git and every
// program see the same user as before), with a PID namespace and its own /proc: the command sees only its own processes,
// so the scrubbed credentials can't be read back from another process's /proc/<pid>/environ. Only where that works without
// root: tried once (`pidNsProbe`), and where it doesn't (no unshare, user namespaces turned off, an old unshare without
// --map-current-user) commands run as before, with nothing said. Not on Mac or Windows, and not inside the optional sandbox,
// which has its own PID namespace (coder-local-sandbox.mjs).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Where unshare may be: the system's own folders only (never one from the AI's PATH, which the AI can write to). */
export const UNSHARE_PATHS = Object.freeze(["/usr/bin/unshare", "/bin/unshare", "/usr/sbin/unshare", "/sbin/unshare"]);
/** The options: a user namespace for the person's own id (no root needed), a PID namespace and its own /proc. */
export const PIDNS_FLAGS = Object.freeze(["--user", "--map-current-user", "--pid", "--fork", "--mount-proc", "--kill-child"]);
/** As root (a container run as root): no user namespace is needed. */
export const PIDNS_ROOT_FLAGS = Object.freeze(["--pid", "--fork", "--mount-proc", "--kill-child"]);

/**
 * Whether unshare gives a command its own PID namespace here, and how: `{ file, flags }`, or null. `run` is spawnSync (a fake in
 * the tests); `exists` and `uid` likewise. Inside, the command's shell must be process 1 and see no process it didn't start.
 */
export function pidNsProbe({ platform = process.platform, run = spawnSync, exists = existsSync, uid = typeof process.getuid === "function" ? process.getuid() : -1 } = {}) {
  if (platform !== "linux") return null;
  const file = UNSHARE_PATHS.find((p) => { try { return exists(p); } catch { return false; } });
  if (!file) return null;
  for (const flags of uid === 0 ? [PIDNS_FLAGS, PIDNS_ROOT_FLAGS] : [PIDNS_FLAGS]) {
    let r = null;
    try { r = run(file, [...flags, "--", "/bin/sh", "-c", "echo \"$$:$(id -u)\""], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "pipe"] }); } catch { r = null; }
    const out = r && r.status === 0 ? String(r.stdout || "").trim() : "";
    // (Process 1, and the same user id as outside: the person's files stay theirs.)
    if (out === "1:" + uid || (uid < 0 && /^1:\d+$/.test(out))) return { file, flags: [...flags] };
  }
  return null;
}
let probed;
/** The probe's answer, worked out once for this process. */
export function pidNs() {
  if (probed === undefined) probed = pidNsProbe();
  return probed;
}
/**
 * The `boxed` start for execIn (server.mjs): `(command, env) → { file, args, env }`, the shell run by unshare; null when the
 * scrub is off, it is not Linux, or no PID namespace can be made here.
 */
export function pidNsBox({ scrub = false, shell = "bash", ns = undefined } = {}) {
  if (!scrub) return null;
  const how = ns === undefined ? pidNs() : ns;
  if (!how || !how.file) return null;
  const sh = typeof shell === "string" && shell ? shell : "bash";
  return (command, env) => ({ file: how.file, args: [...how.flags, "--", sh, "-c", command], env });
}
