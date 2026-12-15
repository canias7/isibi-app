// RUN IN BACKGROUND AND SAVE A WORKFLOW IN A LOCAL CHAT (2026-12-03): both work on the person's own computer in the
// reference's docs (interactive-mode: "Press Ctrl+B to move a regular Bash tool invocation to the background"; workflows:
// "select the run you want to keep, and press s", to .claude/workflows/ or ~/.claude/workflows/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";

test("the runner and the desktop app allow /bgmove and /wfsave", () => {
  assert.ok(RUN.LOCAL_PATHS.has("/bgmove") && RUN.LOCAL_PATHS.has("/wfsave"));
  const app = readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8");
  assert.match(app, /"\/wfctl", "\/bgmove", (?:"\/forknow", )?"\/wfsave",/);
});

test("the runner answers them itself: nothing running to move; no such workflow to save (both places)", async () => {
  const d = mkdtempSync(join(tmpdir(), "lbw-")), proj = join(d, "p"), home = join(d, "h");
  mkdirSync(proj); mkdirSync(home);
  const r = await RUN.makeLocalRunner({ folder: proj, send: () => {}, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash" }, platform: "linux" });
  try {
    const m = await r.call("POST", "/bgmove", { project: "local-x" });
    assert.equal(m.status, 200); assert.equal(m.body.ok, false); assert.match(m.body.why, /no command of Coder's is running/);
    const s = await r.call("POST", "/wfsave", { project: "local-x", run: "wf-1" });
    assert.equal(s.body.ok, false); assert.match(s.body.why, /no longer|no such/);
    const ps = await r.call("POST", "/wfsave", { project: "local-x", run: "wf-1", personal: true });
    assert.equal(ps.body.ok, false);
  } finally { await r.close(); rmSync(d, { recursive: true, force: true }); }
});

test("the page sends Run in background and Save to the runner in a local chat (not 'Not available')", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const lb = js.slice(js.indexOf("async function localBackground"), js.indexOf("async function localBackground") + 3000);
  assert.doesNotMatch(lb, /Not available in a local chat yet/);
  assert.match(lb, /localCall\('POST', '\/bgmove'/);
  assert.match(lb, /localCall\('POST', '\/wfsave', \{ project: p\.id, run: b\.workflow, \.\.\.\(b\.where === 'personal' \? \{ personal: true \}/);
});

test("a finished run saved locally: to the folder's .coder/workflows, or to ~/.coder/workflows on this computer", async () => {
  const d = mkdtempSync(join(tmpdir(), "lbw2-")), proj = join(d, "p"), home = join(d, "h");
  mkdirSync(proj); mkdirSync(home);
  const r = await RUN.makeLocalRunner({ folder: proj, send: () => {}, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash" }, platform: "linux" });
  const A = await import("../container/coder-agents.mjs");
  const { writeFileSync, existsSync } = await import("node:fs");
  mkdirSync(A.RUNS_DIR, { recursive: true });
  const script = "export const meta = { name: 'tidy-up', description: 'Tidy' }\nawait agent('tidy')\n";
  writeFileSync(join(A.RUNS_DIR, "wf-987654.json"), JSON.stringify({ script }));
  try {
    const s = await r.call("POST", "/wfsave", { project: "local-x", run: "wf-987654" });
    assert.equal(s.body.ok, true, JSON.stringify(s.body));
    assert.ok(existsSync(join(proj, ".coder", "workflows", "tidy-up.js")));
    const ps = await r.call("POST", "/wfsave", { project: "local-x", run: "wf-987654", personal: true });
    assert.equal(ps.body.ok, true, JSON.stringify(ps.body)); assert.equal(ps.body.personal, true);
    assert.ok(existsSync(join(home, ".coder", "workflows", "tidy-up.js")));
  } finally { rmSync(join(A.RUNS_DIR, "wf-987654.json"), { force: true }); await r.close(); rmSync(d, { recursive: true, force: true }); }
});

import { test as t2 } from "node:test";
import assert2 from "node:assert/strict";
import { readFileSync as rf2 } from "node:fs";
t2("the saved-workflow note never shows the .coder folder", () => {
  const src = rf2(new URL("../public/coder.js", import.meta.url), "utf8");
  assert2.match(src, /Saved to this repository\\'s workflows\./);
  assert2.doesNotMatch(src, /'Saved to ' \+ r\.data\.path/);
});
