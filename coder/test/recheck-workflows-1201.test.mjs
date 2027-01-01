// RE-CHECK OF WORKFLOWS AGAINST CLAUDE CODE'S (2026-12-01). Sources, code.claude.com/docs/en/workflows:
// "| `p` | Pause or resume the run |"; "| `r` | Restart the selected running agent |"; "An agent restarts at most five times,
// counting any restart you ask for with `r`."; "`agent abandoned after 6 attempts`: the attempts ended in different ways";
// "When a workflow schedules more than 25 agents, or its projected token total passes 1.5 million, its progress line in the
// task panel below the input box shows a `Large workflow` warning."; "If you choose a size guideline yourself, its agent count
// replaces the 25-agent threshold. The built-in default guideline leaves the threshold at 25."
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const G = await import("../container/coder-agents.mjs");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const doneRun = (text) => ({ status: "done", messages: [{ role: "assistant", content: text }], usage: [{ in: 10, out: 5 }] });
const kOf = (startSub, extra = {}) => {
  const replies = [], views = [];
  return { replies, views, k: { reply: (t) => replies.push(t), emit: (e) => { if (e && e.wfView) views.push(e.wfView); }, runs: new Map(), isSub: false, readText: async () => ({ error: "missing" }), writeText: async () => {}, step: G.workflowStep, startSub, stopped: async () => false, env: {}, chat: { model: "grok-4.7" }, ...extra } };
};

test("Large workflow: more than 25 agents, or the chosen size guideline's count; 1.5 million tokens", () => {
  assert.equal(G.largeAgentsOf(""), 25);
  assert.equal(G.largeAgentsOf("unrestricted"), 25);
  assert.equal(G.largeAgentsOf("small"), 5);
  assert.equal(G.largeAgentsOf("large"), 50);
  assert.equal(G.isLargeWorkflow(25, 0, ""), false);
  assert.equal(G.isLargeWorkflow(26, 0, ""), true);
  assert.equal(G.isLargeWorkflow(6, 0, "small"), true);
  assert.equal(G.isLargeWorkflow(1, 1_500_001, ""), true);
});

test("a run of 6 agents with the small guideline is marked large in its view; it still runs them all (advisory)", async () => {
  const { k, views, replies } = kOf(async (o) => doneRun("ok"), { workflowSize: "small", wfLive: new Map() });
  const script = "export const meta = { name: 'big', description: 'd' }\nreturn await parallel([1,2,3,4,5,6].map((i) => () => agent('a' + i)));";
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script } }, k);
  assert.equal(views.at(-1).large, true);
  assert.match(replies.at(-1), /6 agents run/);
});

test("pause holds new agents until resume; restart starts the running agent over and counts as a retry", async () => {
  const live = new Map();
  let starts = 0;
  const { k, views, replies } = kOf(async (o) => {
    starts++;
    if (/^first/.test(o.prompt) && starts === 1) { await new Promise((r) => { const t = setInterval(() => { if (o.stopReq()) { clearInterval(t); r(); } }, 5); }); return { status: "stopped", messages: [], usage: [] }; }
    return doneRun("ok " + o.prompt);
  }, { wfLive: live });
  const script = "export const meta = { name: 'p', description: 'd' }\nconst a = await agent('first', { label: 'one' });\nconst b = await agent('second', { label: 'two' });\nreturn [a, b];";
  const p = G.agentToolCall({ id: "w1", name: "workflow", args: { script } }, k);
  for (let i = 0; i < 300 && !live.get("wf_1"); i++) await wait(10);
  const c = live.get("wf_1");
  for (let i = 0; i < 300 && !(views.at(-1) && views.at(-1).agents.length); i++) await wait(10);
  assert.ok(c.pause(true));
  assert.ok(c.restart(1), "the running agent restarts");
  for (let i = 0; i < 300 && starts < 2; i++) await wait(10);
  await wait(150);
  assert.equal(starts, 2, "the second agent waits while the run is paused");
  assert.equal(views.at(-1).agents[0].retry, 1, "the row shows (retry 1)");
  assert.equal(views.at(-1).paused, true);
  assert.ok(c.pause(false));
  await p;
  assert.equal(starts, 3);
  assert.match(replies.at(-1), /"ok first",\n  "ok second"/);
  assert.equal(c.restart(1), false, "only a running agent restarts");
});

test("the machine, the Worker and the page carry pause, resume and restart", () => {
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /body\.pause === true \|\| body\.resume === true \? typeof c\.pause === "function" && c\.pause\(body\.pause === true\)/);
  assert.match(server, /c\.restart\(Number\(body\.agent\)\)/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(routes, /body\.pause === true \? \{ pause: true \} : body\.resume === true \? \{ resume: true \}/);
  assert.match(routes, /restart: true/);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(page, /data-wf-pause=/);
  assert.match(page, /data-wf-restart=/);
  assert.match(page, /Large team: it uses a lot/); // (a workflow is a team of helpers to read, 2026-12-31)
  assert.match(page, /data-bg-tr="wv:'/, "the panel's workflow card opens its transcript");
});
