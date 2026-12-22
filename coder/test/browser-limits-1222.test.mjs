// THE BUILT-IN BROWSER'S TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-22; tool group 13 of the test program).
// Runs desktop/test/browser-ai-live.mjs with its scripted model (BROWSERAI_DRY=1): Coder's real local runner and the app's real Browser
// pane in a real Electron, on test sites served on this computer.
// A check that fails is a finding in docs/tool-by-tool.md, section 20; those still open are listed in KNOWN with their finding, so
// a change to any of them (fixed, or a new failure) shows. The two slow scenarios (preview-more, batch-slow) are left to the test
// buttons' suite browser-dry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = join(import.meta.dirname, "..", "desktop", "test");
// Finding → the checks it fails (scenario | check).
const KNOWN = {
  // (The owner's calls O-BR4 and O-BR3: a close-tab tool, and helpers with the browser.)
  "O-BR4": [
    "tabs-limit|tabs_close_mcp: Coder can close a tab it opened (Claude Code: tabs_close_mcp)",
  ],
  "O-BR3": [
    "helper|a helper can use the browser (Claude Code: a subagent inherits MCP tools; its changelog speaks of parallel subagents in Chrome)",
  ],
};
const known = new Map(Object.entries(KNOWN).flatMap(([id, list]) => list.map((k) => [k, id])));
const electron = (() => { try { const e = createRequire(join(HERE, "x.js"))("electron"); return typeof e === "string" && existsSync(e) ? e : ""; } catch { return ""; } })();
const xvfb = process.platform === "linux" && !process.env.DISPLAY;
const skip = !electron ? "Electron is not installed here" : process.platform !== "linux" ? "the Mac and Windows buttons run it (suite browser-dry)" : xvfb && spawnSync("sh", ["-c", "command -v xvfb-run"]).status !== 0 ? "no display and no xvfb-run" : false;

test("BR1222: the built-in browser's tools at every parameter and limit, through the real runner and the real Browser pane (scripted model)", { timeout: 900_000, skip }, () => {
  const out = mkdtempSync(join(tmpdir(), "browser-dry-"));
  try {
    const args = [join(HERE, "browser-ai-live.mjs")];
    const r = spawnSync(...(xvfb ? ["xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", process.execPath, ...args]] : [process.execPath, args]), { cwd: join(HERE, ".."), env: { ...process.env, BROWSERAI_DRY: "1", BROWSERAI_QUIET: "1", BROWSERAI_SKIP: "preview-more,batch-slow", BROWSERAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
    assert.equal(r.status, 0, String(r.stderr).slice(0, 2000));
    const res = JSON.parse(readFileSync(join(out, "results-linux-dry.json"), "utf8"));
    assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
    const failing = [], fixedNow = [];
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const key = s.id + "|" + c.name;
      if (!c.pass && !known.has(key)) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && known.has(key)) fixedNow.push(known.get(key) + " " + key);
    }
    assert.ok(n >= 690, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
