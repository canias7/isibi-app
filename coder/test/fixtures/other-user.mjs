// THE FILE TOOLS RUN AS ANOTHER USER (1001), as on a cloud machine, when the tests run as root. A copy of the code in a folder only
// root may enter (a temp folder, a home folder) can't be read by that user, and every such run then failed with "Cannot find module"
// (2026-12-25). Then the agent's code is copied, once a run, to a folder that user can read, and run from there.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CONTAINER = new URL("../../container/", import.meta.url).pathname;
let at = "";
/** The path of one of the agent's files that user 1001 can run. */
export function forOtherUser(name) {
  if (at) return at + name;
  at = CONTAINER;
  if (!process.getuid || process.getuid() !== 0) return at + name;
  if (spawnSync("setpriv", ["--reuid=1001", "--regid=1001", "--clear-groups", "cat", CONTAINER + name], { stdio: "ignore" }).status !== 0) {
    const dir = mkdtempSync(join(tmpdir(), "coder-code-"));
    process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
    cpSync(CONTAINER, dir, { recursive: true });
    chmodSync(dir, 0o755);
    at = dir + "/";
  }
  return at + name;
}
