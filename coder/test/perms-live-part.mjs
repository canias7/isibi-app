// THE PERMISSIONS PAGE AND THE RULES, FOR REAL, NO AI CALL (2026-12-22; docs/features/permissions.md). Runs test/perms-live.mjs in five parts, a test file each
// (perms-live-1222 and -b to -e), so that they run side by side (2026-12-26: the deploy is as slow as its slowest file, and in three
// parts one still took over six minutes):
// Coder's real local runner with a scripted model, on this computer's own shells and disk: every command row at each value in
// both lists, the special rows, reading outside, typed rules against the same thing written in other ways, a folder's own
// settings trusted and not, and 600 rules a list. It found that a full rule list dropped the page's last "Never" rows, that
// "Reading files outside" on Never still let `cat ../notes.txt` run, and the ways past a rule in permissions-1222.test.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const skip = process.platform === "win32" ? "the Windows button runs it (suite modes-dry)" : false;
/** The groups named, each check as it should be, and at least `least` of them run. */
export function permsLive(groups, least) {
  const out = mkdtempSync(join(tmpdir(), "perms-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "perms-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, PERMS_QUIET: "1", PERMS_OUT: out, PERMS_ONLY: groups }, encoding: "utf8", timeout: 880_000 });
    const res = JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac" : "linux") + "-dry.json"), "utf8"));
    assert.deepEqual(res.failed.map((f) => f.cell + ": expected " + f.want + ", saw " + f.saw + " (" + f.out + ")"), [], r.stderr.slice(0, 1000));
    assert.ok(res.total >= least, "only " + res.total + " checks ran");
  } finally { rmSync(out, { recursive: true, force: true }); }
}
