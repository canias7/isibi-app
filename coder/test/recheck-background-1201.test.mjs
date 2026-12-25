// BACKGROUND TASKS RECHECK (2026-12-01). A subagent's own background commands and monitors at its end, as Claude Code's:
// tools-reference "A command that a foreground subagent started stops when that subagent's run ends, whether it finished,
// failed, or was interrupted. A command that the main conversation or a background subagent started keeps running after a
// final response"; Monitor tool "When you stop a subagent that started monitors, for example from /tasks, those monitors
// stop with it".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { subJobsToStop, subExec, stopSubJobs } from "../container/coder-agent.mjs";

const started = [{ pid: 11, monitor: false }, { pid: 12, monitor: true }];

test("RB1201a a foreground subagent's background commands and monitors all stop at its end", () => {
  assert.deepEqual(subJobsToStop(started, { background: false }).map((x) => x.pid), [11, 12]);
  assert.deepEqual(subJobsToStop(started, { background: false, stopped: true }).map((x) => x.pid), [11, 12]);
});

test("RB1201b a background subagent's commands keep running when it ends; its monitors stop only when it was stopped", () => {
  assert.deepEqual(subJobsToStop(started, { background: true }), []);
  assert.deepEqual(subJobsToStop(started, { background: true, stopped: true }).map((x) => x.pid), [12]);
  assert.deepEqual(subJobsToStop(null, {}), []);
});

test("RB1201c subExec notes background commands, moved commands and monitors, not foreground or tool runs", async () => {
  const got = [];
  const d = subExec(got, { exec: async (o) => (o.fg ? { code: 0, output: "" } : o.moved ? { pid: 3, jobId: "b3" } : { pid: o.pid }) });
  await d.exec({ command: "a", inBg: true, pid: 1 });
  await d.exec({ command: "m", monitor: true, pid: 2 });
  await d.exec({ command: "slow", moved: true });
  await d.exec({ command: "f", fg: true });
  await d.exec({ command: "cat x", tool: true, pid: 9 });
  assert.deepEqual(got, [{ pid: 1, monitor: false }, { pid: 2, monitor: true }, { pid: 3, monitor: false }]);
  assert.equal(subExec(got, {}).exec, undefined);
});

test("RB1201d stopSubJobs stops the live ones through Coder's service and skips the gone", async () => {
  const stopped = [];
  const bg = { alive: async (p) => p !== 11, stop: async (p) => { stopped.push(p); return true; } };
  assert.equal(await stopSubJobs(bg, started), 1);
  assert.deepEqual(stopped, [12]);
  assert.equal(await stopSubJobs(null, started), 0);
  assert.equal(await stopSubJobs(bg, []), 0);
});

test("RB1201e the subagent run is wired to them", () => {
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(src, /runCoder\(subExec\(subStarted, \{ \.\.\.deps/);
  assert.match(src, /await stopSubJobs\(deps\.bg, subJobsToStop\(subStarted, \{ background: subBg === true, workflow: subWf === true, stopped: typeof stopReq === "function" && stopReq\(\) === true \}\)\)/);
});

// STOP ALL in the Background tasks panel (Claude Code's Ctrl+X Ctrl+K: "Stop all running background subagents in this
// session"): helpers and workflows only, shown from two of them.
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const stopAllSrc = /const bgStopAllOf = (\(running\) => [^\n]+);/.exec(page)[1];
const bgIsHelper = (b) => b.helper === "agent" || b.helper === "workflow";
const bgStopAllOf = new Function("bgIsHelper", "return " + stopAllSrc)(bgIsHelper);

test("RB1201f Stop all picks running helpers and workflows, never shells or monitors", () => {
  const rows = [{ id: "h1", helper: "agent" }, { id: "w1", wfRun: "r1" }, { id: "b1" }, { id: "m1", monitor: true }, { id: "h2", helper: "agent", ended: "stopped" }, { id: "h3", helper: "workflow" }];
  assert.deepEqual(bgStopAllOf(rows).map((b) => b.id), ["h1", "w1", "h3"]);
  assert.deepEqual(bgStopAllOf(null), []);
});

test("RB1201g the link shows only from two, on the Background window's Helpers and Workflows, and stops each the way its own Stop does", () => {
  assert.match(page, /\['helpers', 'workflows'\]\.includes\(kind\) && bgStopAllOf\(bgTree\(list\.filter\(\(b\) => !b\.ended\)\)\)\.length >= 2 \? '<button type="button" class="cd-bgp-all" data-bg-stopall="1"' \+ \(S\.project && S\.bgStoppingAll === S\.project\.id \? ' disabled>Stopping…' : '>Stop all'\) \+ '<\/button>'/);
  assert.match(page, /on\('\[data-bg-stopall\]', 'click', \(e\) => \{ stopAllBg\(e\.currentTarget\); \}\);/);
  // (2026-12-02, live-bugs-1202: a workflow with its own background row is stopped through that row.)
  assert.match(page, /if \(b\.wfRun && !b\.bgId\) await wfControl\(b\.wfRun, \{ stop: true \}, null, p\);\s*else await stopBg\(b\.bgId \|\| b\.id, null, p\);/);
  assert.match(css, /\.cd-bgp-all \{[^}]*color: #727272/);
});
