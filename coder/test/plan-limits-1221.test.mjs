// PLAN MODE, enter_plan_mode AND exit_plan_mode AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the owner: test the
// tools "at its full limits and parameters", group 3 "Plans"). Runs test/plan-ai-live.mjs with its scripted model (PLANAI_DRY=1):
// Coder's real local runner, each scenario's tool calls made exactly as written, each plan card answered as the page answers it,
// every check read from the tool's answer, the cards, the mode events and the disk.
// The checks that fail today are the findings in docs/tool-by-tool.md (the Plans section, PM…), left for the owner to decide:
// they are listed here so a change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; PM = the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  "pm-manual|no approval asked for a blank plan (Claude Code 2.1.352)", // PM1
  "pm-deny|with exit_plan_mode denied, the note doesn't tell Coder to call it", // PM2
]);

test("PM1221: plan mode, enter_plan_mode and exit_plan_mode at every parameter and limit, through the real runner (scripted model)", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs it (suite plan-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "plan-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "plan-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, PLANAI_DRY: "1", PLANAI_QUIET: "1", PLANAI_OUT: out }, encoding: "utf8", timeout: 580_000 });
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const set = process.platform === "darwin" ? "mac-dry" : "linux-dry";
    const res = JSON.parse(readFileSync(join(out, "results-" + set + ".json"), "utf8"));
    const errors = res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]);
    assert.deepEqual(errors, []);
    const failing = [], fixedNow = [];
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const key = s.id + "|" + c.name;
      if (!c.pass && !KNOWN.has(key)) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && KNOWN.has(key)) fixedNow.push(key);
    }
    assert.ok(n >= 65, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
