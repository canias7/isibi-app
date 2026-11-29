// CLAUDE CODE'S FORK SUBAGENTS FOR CODER (2026-11-29; the sub-agents docs, "Fork the current conversation", and the tools
// reference's Agent row): subagent_type "fork" while fork mode is on (the default); the fork sees the parent's system prompt,
// tools, model and message history; only its final result comes back; no subagent_handback; a fork can't fork; Agent(fork)
// in the deny rules stops forks; CLAUDE_CODE_FORK_SUBAGENT=0 turns fork mode off; Coder's caps count forks. The model is
// stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";

const G = await import("../container/coder-agents.mjs");
const A = await import("../container/coder-agent.mjs");
const ROOT = "/work/shop";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const isFork = (req) => (req.messages || []).some((m) => m.role === "user" && String(m.content).includes(G.FORK_DIRECTIVE));
const sys = (req) => String(((req.messages || []).find((m) => m.role === "system") || {}).content || "");
const names = (req) => (req.tools || []).map((t) => t.function.name).sort();

async function job(steps, { text = "go", rules = null, mode = "auto", deps = {}, opts = {}, fork = null } = {}) {
  const seen = [], events = [];
  let n = 0;
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); if (fork && isFork(req)) return fork(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }),
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-1129", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false, ...deps,
  }, { text, mode, rules, ...opts });
  const told = (id) => { for (const req of seen.filter((r) => !isFork(r))) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { seen, events, told, parent: seen.filter((r) => !isFork(r)), forks: seen.filter(isFork) };
}

test("F1 fork mode: on by default; CLAUDE_CODE_FORK_SUBAGENT 0 turns it off; the agent tool names subagent_type fork", () => {
  assert.equal(G.FORK_VAR, "CLAUDE_CODE_FORK_SUBAGENT");
  assert.equal(G.forkModeOn({}), true); assert.equal(G.forkModeOn({ CLAUDE_CODE_FORK_SUBAGENT: "1" }), true);
  assert.equal(G.forkModeOn({ CLAUDE_CODE_FORK_SUBAGENT: "0" }), false); assert.equal(G.forkModeOn({ CLAUDE_CODE_FORK_SUBAGENT: "false" }), false);
  assert.match(G.AGENT_TOOL.function.parameters.properties.subagent_type.description, /fork/);
  assert.match(G.AGENT_TOOL.function.description, /subagent_type \\?"fork\\?"/);
  assert.match(G.AGENT_TOOL.function.description, /can't start further forks/);
});

test("F2 a fork sees the parent's system prompt, tools, model and history; only its final words come back", async () => {
  const t = await job([say("Looking first.", [call("bash", { command: "ls", description: "list" }, "b1")]), say("", [call("agent", { description: "try it", prompt: "TRY APPROACH B", subagent_type: "fork", run_in_background: false }, "f1")]), say("done")],
    { text: "fix the parser", opts: { model: "grok-4.3" }, fork: () => say("FORK REPORT: B works") });
  assert.equal(t.forks.length, 1, "one fork request");
  const f = t.forks[0], p = t.parent[1];
  assert.equal(sys(f), sys(p), "same system prompt");
  assert.deepEqual(names(f), names(p).filter((n) => n !== "subagent_handback"), "same tools (but subagent_handback)");
  assert.ok(!names(f).includes("subagent_handback"), "no subagent_handback for a fork");
  assert.equal(f.model, p.model, "same model");
  const flat = JSON.stringify(f.messages);
  assert.match(flat, /fix the parser/); assert.match(flat, /Looking first/); assert.match(flat, /TRY APPROACH B/);
  assert.match(t.told("f1"), /FORK REPORT: B works/);
  assert.ok(!t.parent.some((r) => JSON.stringify(r.messages).includes(G.FORK_DIRECTIVE)), "the fork's own messages stay out of the parent");
});

test("F3 forkMessages: up to the agent call; this call answered as the fork's start, others as not run", () => {
  const convo = [{ role: "system", content: "S" }, { role: "user", content: "hi" }, { role: "assistant", content: "", tool_calls: [{ id: "x1", type: "function", function: { name: "bash", arguments: "{}" } }, { id: "f1", type: "function", function: { name: "agent", arguments: "{}" } }] }];
  const m = G.forkMessages(convo, "f1");
  assert.equal(m[0].role, "user");
  assert.equal(m.length, 4);
  assert.match(m.find((x) => x.tool_call_id === "f1").content, /Fork started/);
  assert.match(m.find((x) => x.tool_call_id === "x1").content, /not run in the fork/);
});

test("F4 a fork can't spawn further forks (its other agent calls still run)", async () => {
  let n = 0;
  const t = await job([say("", [call("agent", { description: "f", prompt: "outer", subagent_type: "fork", run_in_background: false }, "f1")]), say("done")],
    { fork: (req) => (n++ === 0 ? say("", [call("agent", { description: "g", prompt: "again", subagent_type: "fork", run_in_background: false }, "f2")]) : say("inner done")) });
  assert.match(JSON.stringify(t.forks.map((r) => r.messages)), /a fork can.t spawn further forks/);
  assert.match(t.told("f1"), /inner done/);
});

test("F5 Agent(fork) in the deny rules stops forks only; fork mode off says fork isn't found", async () => {
  const d = await job([say("", [call("agent", { description: "f", prompt: "x", subagent_type: "fork", run_in_background: false }, "f1")]), say("done")], { rules: { allow: [], ask: [], deny: ["Agent(fork)"] }, fork: () => say("no") });
  assert.match(d.told("f1"), /Permission to use Agent with subagent_type fork has been denied/);
  assert.equal(d.forks.length, 0);
  const o = await job([say("", [call("agent", { description: "f", prompt: "x", subagent_type: "fork", run_in_background: false }, "f1")]), say("done")], { deps: { spawnEnv: { CLAUDE_CODE_FORK_SUBAGENT: "0" } }, fork: () => say("no") });
  assert.match(o.told("f1"), /Agent type 'fork' not found: fork mode is off/);
  assert.equal(o.forks.length, 0);
});

test("F6 forks share Coder's caps (10 per job): the budget refuses one past the cap", async () => {
  const k = { env: {}, agents: new Map(), budget: { take: () => false, left: () => 0, caps: { total: 10, atOnce: 3 } }, forkOf: () => ({ system: "S", tools: [], messages: [] }), chat: {} };
  const r = await G.startAgent({ id: "f1", args: { description: "f", prompt: "x", subagent_type: "fork" } }, k);
  assert.ok(r.error);
  assert.equal(k.agents.size, 0);
});

test("F7 a fork runs on the chat's model, in the background when left out from the main conversation", async () => {
  let started = null;
  const k = { env: {}, isSub: false, agents: new Map(), budget: { take: () => true, run: (f) => f(), left: () => 9, caps: { total: 10, atOnce: 3 } }, forkOf: () => ({ system: "S", tools: [{ type: "function", function: { name: "bash" } }, { type: "function", function: { name: "subagent_handback" } }], messages: [] }), chat: { model: "grok-4.3", effort: "high" }, startSub: async (o) => { started = o; return { status: "done", messages: [{ role: "assistant", content: "r" }], usage: [] }; } };
  const r = await G.startAgent({ id: "f1", args: { description: "f", prompt: "x", subagent_type: "fork", model: "other" } }, k);
  await r.entry.promise;
  assert.equal(r.entry.model, "grok-4.3"); assert.equal(r.entry.background, true);
  assert.deepEqual(started.fork.tools.map((t) => t.function.name), ["bash"]);
  assert.equal(started.system, "S");
});
