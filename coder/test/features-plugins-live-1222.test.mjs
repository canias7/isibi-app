// The account's plugins and skills as the person uses them, through Coder's real local runner with the scripted model
// (features-plugins-scenarios.mjs, 2026-12-22): this computer's run of the scenarios the Windows and Mac buttons run. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("FPL the account's plugins and skills in a real local chat, scripted model", { timeout: 280_000 }, () => {
  const out = mkdtempSync(join(tmpdir(), "fpl-"));
  try {
    execFileSync(process.execPath, [new URL("./plugins-ai-live.mjs", import.meta.url).pathname], { env: { ...process.env, PLUGINSAI_DRY: "1", PLUGINSAI_ONLY: "fp-all", PLUGINSAI_OUT: out, PLUGINSAI_QUIET: "1" }, timeout: 270_000, stdio: "ignore" });
    const r = JSON.parse(readFileSync(join(out, "results-linux-dry.json"), "utf8")).results;
    assert.equal(r.length, 3);
    assert.deepEqual(r.flatMap((s) => [...(s.error ? [s.id + ": " + s.error] : []), ...s.checks.filter((k) => !k.pass).map((k) => s.id + ": " + k.name + " (" + k.detail + ")")]), []);
    assert.ok(r.reduce((n, s) => n + s.checks.length, 0) >= 48);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
