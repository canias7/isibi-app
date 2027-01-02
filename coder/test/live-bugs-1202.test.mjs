// FIXES FROM THE LIVE TEST OF 2026-12-02 (test account on gofarther.dev). Stand-ins only: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const S = await import("../container/server.mjs");
const A = await import("../container/coder-agent.mjs");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const agents = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const view = readFileSync(new URL("../public/page-view.js", import.meta.url), "utf8");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// 1. Stop all on two helpers each running a 60-second command: the commands ran on to "Completed".
test("LB12-1 cutWatch ends a helper's command once its stop flag is on, and only then", async () => {
  let on = false;
  const killed = [], marks = [];
  const w = S.cutWatch(async () => on, () => 4321, "m1", { every: 5, kill: (p) => killed.push(p), endMark: (m) => marks.push(m) });
  await wait(30);
  assert.deepEqual(killed, [], "nothing ended while the helper runs");
  on = true;
  await wait(30);
  assert.deepEqual(killed, [4321]);
  assert.deepEqual(marks, ["m1"]);
  assert.equal(w.fired, true);
  await wait(30);
  assert.equal(killed.length, 1, "once");
  // A command that returned first is never ended later.
  const k2 = [];
  const w2 = S.cutWatch(() => true, () => 9, "", { every: 5, kill: (p) => k2.push(p), endMark: () => {} });
  w2.end();
  await wait(30);
  assert.deepEqual(k2, []);
  assert.equal(S.cutWatch(null, () => 1, ""), null, "no stop flag: no watch");
});
test("LB12-2 the service's exec watches a helper's stop flag while its command runs", () => {
  assert.match(server, /moveAfterS = 0, mover = null, asker = "", seenAs = "", seenFork = false, toolCwd = "", addRoot = "", cut = null, wtDir = "", noKeys = false \}\) => \{/);
  assert.match(server, /cutW = tool \|\| hook \? null : cutWatch\(cut, \(\) => leader, mark\);/);
  assert.match(server, /if \(cutW\) cutW\.end\(\);/);
});
test("LB12-3 a helper's exec carries its stop flag, and a card it waits on is withdrawn as a stop", async () => {
  let stopped = false, seen = null;
  const d = A.subExec([], { exec: async (o) => { seen = o; return { code: 0 }; }, stopped: async () => stopped, stopNow: () => stopped,
    ask: async (pid, o) => { for (;;) { if (o.gone && o.gone()) return { choice: "gone" }; await wait(5); } } });
  await d.exec({ command: "sleep 60" });
  assert.equal(typeof seen.cut, "function");
  await d.exec({ command: "x", tool: true });
  assert.equal(seen.cut, undefined, "a file tool's own step is not watched");
  const a = d.ask("p1", {});
  await wait(20);
  stopped = true;
  assert.deepEqual(await a, { choice: "stop" });
  assert.match(agent, /stopNow: \(\) => stopReq\(\) === true/);
});
test("LB12-4 Stop all keeps every stopped helper off the panel", () => {
  assert.match(page, /const gone = new Set\(\);/);
  assert.match(page, /S\.background = bgList\(\)\.filter\(\(x\) => !gone\.has\(x\.id\)\);/);
});

// 2. A restarted workflow agent left the workflow at "1 agent running"; Stop all did not end it.
test("LB12-5 a restart starts the agent over at once and cuts the old run", () => {
  assert.match(agents, /if \(o\.row && record\.restart\.has\(o\.row\.n\)\) \{ record\.restart\.delete\(o\.row\.n\); cut = true; fin = true; held\.begun\(\); clearInterval\(tick\); return resolve\(\{ status: "stalled", restarted: true/);
  assert.match(agents, /stopReq: \(\) => record\.stopReq \|\| stalled \|\| cut \|\|/);
});
test("LB12-6 Stop all stops a workflow through its own background row when it has one", () => {
  assert.match(page, /b\.wfRun && !b\.bgId \? await wfControl\(b\.wfRun, \{ stop: true \}, null, p\) : await stopBg\(bgStopId\(b\), null, p\);/);
  assert.match(page, /b\.wfRun && !b\.bgId \? 'data-wf-stop="' \+ esc\(b\.wfRun\) : 'data-bg-stop="' \+ esc\(bgStopId\(b\)\)/);
});

// 3. One workflow shown as two rows.
test("LB12-7 a workflow's machine row folds into its block's row", () => {
  const at = page.indexOf("function bgLive()"), src = page.slice(at, page.indexOf("\n  }\n", at) + 4);
  const fn = new Function("wfRows", "bgList", "S", src + "\nreturn bgLive();");
  const out = fn(() => [{ id: "wf:wf-1", wfRun: "wf-1", helper: "workflow", at: 0 }], () => [{ id: "h3", helper: "workflow", agentId: "wf-1", at: 77 }, { id: "h4", helper: "agent", agentId: "agent-1" }, { id: "job1" }], {});
  assert.deepEqual(out.map((b) => b.id), ["wf:wf-1", "h4", "job1"]);
  assert.equal(out[0].bgId, "h3");
  assert.equal(out[0].at, 77);
  // One that ended stays its own row; one the page stopped gives way to the machine's.
  // (While the turn runs; once it is over, the machine's ended row is the only one: live-bugs-1202b.)
  assert.equal(fn(() => [{ id: "wf:wf-1", wfRun: "wf-1" }], () => [{ id: "h3", helper: "workflow", agentId: "wf-1", ended: "stopped" }], { running: true }).length, 2);
  assert.deepEqual(fn(() => [{ id: "wf:wf-1", wfRun: "wf-1" }], () => [{ id: "h3", helper: "workflow", agentId: "wf-1", ended: "stopped" }], {}).map((b) => b.id), ["h3"]);
  assert.deepEqual(fn(() => [{ id: "wf:wf-1", wfRun: "wf-1" }], () => [{ id: "h3", helper: "workflow", agentId: "wf-1" }], { project: { id: "c1" }, wfGone: { "c1 wf-1": true } }).map((b) => b.id), ["h3"]);
  assert.equal((page.match(/\[\.\.\.wfRows\(\), \.\.\.bgList\(\)\]/g) || []).length, 0, "the panel and Stop all both use bgLive");
});

// 4. A Design page's PNG: "Ready to save: Home.png" and nothing came, on /page/… and in the Pages window.
test("LB12-8 the page's own link offers a handed-off file as a Save button", () => {
  assert.match(view, /if \(d\.claudeDownload\) return offerSave\(d\.claudeDownload\);/);
  assert.match(view, /\(info\.caps \|\| \[\]\)\.indexOf\('downloads'\) < 0/);
  assert.match(view, /'Save ' \+ name/);
  assert.match(view, /a\.download = name/);
});

// 5. A scheduled prompt made by /proactive or /loop showed only after a reload.
test("LB12-9 a schedule step, and every job's end, has the chat's schedules asked again", () => {
  assert.match(page, /const schedStep = \(e\) => !!e && e\.type === 'bash' && e\.tool === 'schedule';/);
  assert.match(page, /if \(!GLOOPY && fresh\.some\(schedStep\)\) setTimeout/);
  assert.match(page, /if \(justEnded\) loadChatSched\(id\);/);
  assert.match(agent, /emit\(\{ type: "bash", id: c\.id, tool: "schedule"/);
});

// 6. Delete token removes the webhook trigger: Claude Code's routines docs, "Turn off API access: click Delete token ... This
// removes the API trigger". Coder already does that; kept.
// (Back on 2026-12-24 with cloud tasks: a task that a web address starts has its token's controls, in words.)
test("LB12-10 a cloud task's form can make a token, make it again and delete it", () => {
  for (const x of ["data-sc-tok>Generate token<", "data-sc-tok>Regenerate<", "data-sc-tokdel>Delete token<"]) assert.ok(page.includes(x), x);
});
