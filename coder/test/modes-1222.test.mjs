// THE TOOLS OF SEVEN GROUPS IN EVERY MODE, UNDER EVERY SETTING, FROM THE CHAT AND FROM A HELPER, NO AI CALL (2026-12-22). Runs
// test/modes-live.mjs: Coder's real local runner with a scripted model, each cell read from the card shown and what the tool
// answered. It found that a helper's web search ran in Manual with no card, even over an ask rule, and that a helper was refused
// a file outside the chat's folders in place of being asked about it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

test("MD1222: every tool, mode and setting does what the Permissions page and the typed rules say, for the chat and for a helper alike", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite modes-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "modes-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "modes-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, MODES_QUIET: "1", MODES_OUT: out }, encoding: "utf8", timeout: 880_000 });
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const res = JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac" : "linux") + "-dry.json"), "utf8"));
    assert.ok(res.total >= 650, "only " + res.total + " checks ran");
    assert.deepEqual(res.failed.map((f) => f.cell + ": expected " + f.want + ", saw " + f.saw + " (" + f.out + ")"), []);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
