// HOOKS, THE SANDBOX, A FOLDER'S CONNECTORS AND PLUGINS AS THE PERSON USES THEM, through Coder's real local runner with a scripted
// model (2026-12-22): every scenario of features-chs-scenarios.mjs. The Windows and Mac buttons run the same ones (suite plugins-dry,
// scenarios fx-all).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("CHSL every hook, sandbox, folder connector and plugin scenario passes", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs them (suite plugins-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "chs-live-"));
  try {
    const r = spawnSync(process.execPath, [new URL("./plugins-ai-live.mjs", import.meta.url).pathname], { env: { ...process.env, PLUGINSAI_DRY: "1", PLUGINSAI_ONLY: "fx-all", PLUGINSAI_OUT: out, PLUGINSAI_QUIET: "1" }, encoding: "utf8", timeout: 880_000 });
    const all = JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac" : "linux") + "-dry.json"), "utf8")).results;
    assert.ok(all.length >= 17, all.length + " scenarios: " + String(r.stderr).slice(0, 300));
    assert.deepEqual(all.filter((x) => x.error).map((x) => x.id + ": " + x.error), []);
    // (A machine without bubblewrap can't show the two that need it.)
    const noBox = spawnSync("bwrap", ["--ro-bind", "/", "/", "true"]).status !== 0 && process.platform === "linux";
    assert.deepEqual(all.filter((x) => !(noBox && /^fx-box(-self)?$/.test(x.id))).flatMap((x) => x.checks.filter((c) => !c.pass).map((c) => x.id + ": " + c.name + " (" + c.detail + ")")), []);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
