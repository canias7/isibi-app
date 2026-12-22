// THE PERSON'S OWN INSTRUCTIONS AND HELPERS AS THEY USE THEM, through Coder's real local runner with a scripted model (2026-12-22):
// every scenario of features-ih-scenarios.mjs. The Windows and Mac buttons run the same ones (suite helpers-dry, scenarios ih-all).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("IHSL every instruction file and own helper scenario passes", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs them (suite helpers-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "ih-live-"));
  try {
    const r = spawnSync(process.execPath, [new URL("./helpers-ai-live.mjs", import.meta.url).pathname], { env: { ...process.env, HELPERSAI_DRY: "1", HELPERSAI_ONLY: "ih-all", HELPERSAI_OUT: out, HELPERSAI_QUIET: "1" }, encoding: "utf8", timeout: 580_000 });
    const all = JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac" : "linux") + "-dry.json"), "utf8")).results;
    assert.equal(all.length, 7, String(r.stderr).slice(0, 300));
    assert.deepEqual(all.filter((x) => x.error).map((x) => x.id + ": " + x.error), []);
    assert.deepEqual(all.flatMap((x) => x.checks.filter((c) => !c.pass).map((c) => x.id + ": " + c.name + " (" + c.detail + ")")), []);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
