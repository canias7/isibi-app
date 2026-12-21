// THE TASK LIST'S TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; tool group 5 of the test program: task_create,
// task_get, task_list, task_update and todo_write at every parameter and limit). Runs test/tasks-ai-live.mjs with its
// scripted model (TASKSAI_DRY=1): Coder's real local runner, each scenario's tool calls made exactly as written, every check read
// from the tool's answer, the page's checklist events and the list's file.
// A check that fails is a finding in docs/tool-by-tool.md (the task list's section); one still open is listed in KNOWN, so a
// change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; TL = the finding's number in docs/tool-by-tool.md.
// (TL1 to TL7 were fixed on 2026-12-21: none is left. OT1, a task blocking itself or two blocking each other, is the owner's
// call and its checks only record what Coder does.)
const KNOWN = new Set([]);

test("TL1221: task_create, task_get, task_list, task_update and todo_write at every parameter and limit, through the real runner (scripted model)", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs it (suite tasks-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "tasks-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "tasks-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, TASKSAI_DRY: "1", TASKSAI_QUIET: "1", TASKSAI_OUT: out }, encoding: "utf8", timeout: 580_000 });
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
    assert.ok(n >= 150, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
