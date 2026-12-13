// WHERE THE TESTS' PICTURES OF THE PAGE GO (2026-12-13). Eleven test files used to write their screenshots straight into
// docs/screens on every run; a browser never draws a page the same twice, so every run of the tests left changed pictures
// in git. Now they go to a throwaway folder, removed when the test file ends. To refresh the kept pictures on purpose:
//   UPDATE_SCREENS=1 node --test test/<file>.test.mjs
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let dir = "";
/** The folder for this run's pictures, ending in a slash: docs/screens only with UPDATE_SCREENS=1, else a temp folder. */
export function screensDir(env = process.env) {
  if (env.UPDATE_SCREENS === "1") return new URL("../../docs/screens/", import.meta.url).pathname;
  if (!dir) {
    dir = mkdtempSync(path.join(tmpdir(), "coder-screens-")) + path.sep;
    process.on("exit", () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* the system clears it */ } });
  }
  return dir;
}
