// THE TASK LIST'S TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the owner asked for task_create, task_get,
// task_list, task_update and todo_write to be tested "at their full limit and parameters"). Runs test/tasks-ai-live.mjs with its
// scripted model (TASKSAI_DRY=1): Coder's real local runner, each scenario's tool calls made exactly as written, every check read
// from the tool's answer, the page's checklist events and the list's file.
// The checks that fail today are the findings in docs/tool-by-tool.md (the task list's section), left for the owner to decide:
// they are listed here so a change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; TL = the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  "deps|task_update: an unknown id: not reported as added (Claude Code 2.1.335)", // TL1
  "deps|task_get: task_get leaves out a completed blocker (Claude Code 2.1.332)", // TL2
  "hooks|task_update: completing and renaming at once: the hook sees the new subject and keeps it open (Claude Code 2.1.334)", // TL3
  "hooks|the renaming update's TaskCompleted got the new subject (Claude Code 2.1.334)", // TL3
  "helper|task_list: the chat's list after the helper has the helper's task", // TL4
  "helper|task_create: the chat's next task: #3, the helper's kept", // TL4
  "helper|on disk after the turn: the chat's two tasks and the helper's", // TL4
  "helper|the page's checklist shows the helper's task", // TL4
  "helper|the helper is not also offered todo_write (a second list of its own)", // TL5
  "many|the page's checklist has every task (Claude Code's list has no cap; its view shows 5 at a time)", // TL6
  "todo|the page got 150 items for a list of 150 (Claude Code's list has no cap)", // TL6
  "deps|the page's checklist marks a blocked task as blocked", // TL7
]);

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
