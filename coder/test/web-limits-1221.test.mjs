// WEB_SEARCH AND WEB_FETCH AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the owner: test the Web tools "at their
// full limit and parameters"). Runs test/web-ai-live.mjs with its scripted model (WEBAI_DRY=1): Coder's real local runner, each
// scenario's tool calls made exactly as written, the web played by the script's own site and gate, every check read from what the
// tool gave the model, the site's log and what the search's and reader's requests carried.
// A check that fails is a finding in docs/tool-by-tool.md (section 8): listed in KNOWN while it is open, so a change to any of
// them (fixed, or a new failure) shows. Every check passes since the 2026-12-21 fixes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of known failures; W = the finding's number in docs/tool-by-tool.md. The five of 2026-12-21 (WF1,
// WF2, WF3, WS1, WS2) were fixed the same day, so none is left; their unit tests: web-fixes-1221.test.mjs.
const KNOWN = new Set([]);

test("WL1221: web_search and web_fetch at every parameter and limit, through the real runner (scripted model, the script's own web)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite web-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "web-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "web-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, WEBAI_DRY: "1", WEBAI_QUIET: "1", WEBAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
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
    assert.ok(n >= 85, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
