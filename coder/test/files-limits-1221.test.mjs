// GREP, GLOB AND NOTEBOOK_EDIT AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the owner: "just test them at their
// full limit and parameters"). Runs test/files-ai-live.mjs with its scripted model (FILESAI_DRY=1): Coder's real local runner,
// each scenario's tool calls made exactly as written, every check read from the tool's answer and the disk.
// The checks that failed were the findings in docs/tool-by-tool.md (sections 5 to 7); all fixed 2026-12-21. KNOWN lists any
// still open, so a change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of the findings still open; FL = the finding's number in docs/tool-by-tool.md. All seven (FG1, FG2,
// FL1, FL2, FW1, FW2, FW3) were fixed on 2026-12-21 (files-fix-1221.test.mjs), so none is left.
const KNOWN = new Set([]);

test("FL1221: grep, glob and notebook_edit at every parameter and limit, through the real runner (scripted model)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite files-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "files-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "files-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, FILESAI_DRY: "1", FILESAI_QUIET: "1", FILESAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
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
    assert.ok(n >= 130, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
