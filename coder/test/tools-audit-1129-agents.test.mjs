// TOOLS AUDIT 2026-11-29, AGENTS: subagents get Claude Code's tool set (sub-agents.md "Available tools": a background
// subagent keeps Read, Grep, Glob, LSP, Bash, PowerShell, Edit, Write, NotebookEdit, WebFetch, WebSearch, TodoWrite, Skill,
// ToolSearch, EnterWorktree, ExitWorktree, Monitor, TaskStop, SendMessage, Artifact, ListPlugins, ListSkills, SearchPlugins and
// SearchSkills; a foreground one also ListAgents; ExitWorktree not for an isolated one); the subagent's instructions name
// subagent_handback only when it has that tool; TaskStop's not-found error lists the running background agents, including
// those another agent spawned. A scripted AI: no model is called.
import test from "node:test";
import assert from "node:assert/strict";
import { runCoder, STOCK_TOOLS } from "../container/coder-agent.mjs";
import * as G from "../container/coder-agents.mjs";

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const names = (list) => list.map((t) => t.function.name);
const stock = [...STOCK_TOOLS.values()];
const CC_BG = ["bash", "read", "edit", "write", "notebook_edit", "grep", "glob", "lsp", "web_fetch", "web_search", "todo_write", "tool_search", "enter_worktree", "exit_worktree", "monitor", "stop_job", "send_message", "artifact", "list_plugins", "list_skills", "search_plugins", "search_skills"];

test("TA1 a background general-purpose subagent gets every tool Claude Code's background subagent keeps", () => {
  const got = names(G.subagentTools(stock, "general-purpose", null, { mode: "default" }));
  for (const n of CC_BG) assert.ok(got.includes(n), n + " missing: " + got.join(", "));
  assert.ok(got.includes("agent"));
  assert.ok(G.SUBAGENT_BACKGROUND.includes("skill"), "skill when the chat has skills");
  assert.ok(!got.includes("list_agents"), "ListAgents is not kept in the background");
  assert.ok(!got.includes("subagent_handback"), "not in default mode");
  for (const n of ["ask_user", "enter_plan_mode", "workflow", "end_conversation", "schedule_wakeup"]) assert.ok(!got.includes(n), n);
});

test("TA2 a foreground subagent also gets list_agents; an isolated one gets no exit_worktree but keeps enter_worktree", () => {
  const fg = names(G.subagentTools(stock, "general-purpose", null, { mode: "auto", background: false }));
  assert.ok(fg.includes("list_agents"));
  assert.ok(fg.includes("subagent_handback"));
  const iso = names(G.subagentTools(stock, "general-purpose", null, { isolated: true }));
  assert.ok(!iso.includes("exit_worktree"));
  assert.ok(iso.includes("enter_worktree"));
});

test("TA3 a custom agent's tools list takes Claude Code's names for the new tools", () => {
  const r = G.resolveAgentTools("x", { name: "x", description: "d", tools: ["Read", "TodoWrite", "TaskStop", "Monitor", "ToolSearch", "SendMessage", "Artifact", "ListSkills", "SearchSkills", "ListPlugins", "SearchPlugins", "EnterWorktree", "ExitWorktree"], disallowedTools: [] });
  assert.deepEqual(r.names.sort(), ["read", "todo_write", "stop_job", "monitor", "tool_search", "send_message", "artifact", "list_skills", "search_skills", "list_plugins", "search_plugins", "enter_worktree", "exit_worktree"].sort());
  const d = G.resolveAgentTools("y", { name: "y", description: "d", tools: null, disallowedTools: ["TaskStop", "Monitor"] });
  assert.ok(!d.names.includes("stop_job") && !d.names.includes("monitor") && d.names.includes("todo_write"));
});

test("TA4 Explore and Plan get the read-only tools of the set, never edit or write", () => {
  for (const t of ["Explore", "Plan"]) {
    const got = names(G.subagentTools(stock, t, null, { mode: "default" }));
    for (const n of ["todo_write", "tool_search", "monitor", "stop_job", "lsp", "list_skills", "search_skills"]) assert.ok(got.includes(n), t + " " + n);
    for (const n of ["edit", "write", "notebook_edit", "agent"]) assert.ok(!got.includes(n), t + " " + n);
  }
});

test("TA5 the subagent's instructions name subagent_handback only when it has that tool", () => {
  assert.match(G.SUBAGENT_SYSTEM, /call subagent_handback/);
  const off = G.fitHandback(G.SUBAGENT_SYSTEM, false);
  assert.doesNotMatch(off, /subagent_handback/);
  assert.match(off, /final answer/);
  assert.equal(G.fitHandback(G.SUBAGENT_SYSTEM, true), G.SUBAGENT_SYSTEM);
  const tail = G.fitHandback(G.systemFor("x", { name: "x", description: "d", prompt: "Do x." }), false);
  assert.doesNotMatch(tail, /subagent_handback/);
  assert.match(G.SUBAGENT_TAIL, /subagent_handback/);
});

test("TA6 live loop: a default-mode foreground subagent is sent the new tools and no handback words", async () => {
  const s = scripted([say("", [call("agent", { subagent_type: "general-purpose", description: "look", prompt: "look around", run_in_background: false }, "a1")]), say("found 3 files"), say("done")]);
  const r = await runCoder({ send: s.send, exec: async () => ({ code: 0, output: "" }), emit: () => {} }, { text: "go", mode: "default" });
  assert.equal(r.status, "done");
  const sub = s.seen[1];
  const got = names(sub.tools);
  for (const n of ["task_create", "task_get", "task_list", "task_update", "monitor", "stop_job", "send_message", "list_skills", "search_skills", "enter_worktree", "exit_worktree", "list_agents"]) assert.ok(got.includes(n), n + ": " + got.join(", "));
  // (A foreground helper of a chat with the task tools has those, not todo_write as well: TL5, 2026-12-21.)
  assert.ok(!got.includes("todo_write"));
  assert.ok(!got.includes("subagent_handback"));
  assert.doesNotMatch(sub.messages[0].content, /subagent_handback/);
  assert.match(String(s.seen[2].messages.find((m) => m.role === "tool" && m.tool_call_id === "a1").content), /found 3 files/);
});

test("TA7 a rule that denies a tool keeps it from the subagent, as from the chat", async () => {
  const s = scripted([say("", [call("agent", { subagent_type: "general-purpose", description: "look", prompt: "look", run_in_background: false }, "a1")]), say("ok"), say("done")]);
  await runCoder({ send: s.send, exec: async () => ({ code: 0, output: "" }), emit: () => {} }, { text: "go", mode: "default", rules: { allow: [], ask: [], deny: ["Monitor", "TodoWrite"] } });
  const got = names(s.seen[1].tools);
  assert.ok(!got.includes("monitor") && !got.includes("todo_write"), got.join(", "));
  assert.ok(got.includes("stop_job"));
});

test("TA8 a subagent's todo_write keeps its own list: the chat's saved list and checklist are untouched", async () => {
  let saved = 0; const ev = [];
  const s = scripted([say("", [call("todo_write", { todos: [{ content: "a", status: "in_progress", activeForm: "Doing a" }] }, "t1")]), say("report")]);
  const r = await runCoder({ send: s.send, exec: async () => ({ code: 0, output: "" }), emit: (e) => ev.push(e), todos: { load: async () => [], save: async () => { saved++; } } }, { text: "x", tools: G.subagentTools(stock, "general-purpose", null, { mode: "default" }), subagent: { type: "general-purpose" }, mode: "default" });
  assert.equal(r.status, "done");
  assert.equal(saved, 0);
  assert.ok(!ev.some((e) => e.type === "todo"));
  assert.doesNotMatch(String(r.messages.find((m) => m.role === "tool" && m.tool_call_id === "t1").content), /No such tool|no such tool/);
});

test("TA9 a subagent's tool_search answers from its own tools; list_skills runs in a subagent", async () => {
  const s = scripted([say("", [call("tool_search", { query: "select:monitor" }, "q1"), call("list_skills", {}, "l1")]), say("report")]);
  const r = await runCoder({ send: s.send, exec: async () => ({ code: 0, output: "" }), emit: () => {} }, { text: "x", tools: G.subagentTools(stock, "general-purpose", null, { mode: "default" }), subagent: { type: "general-purpose" }, mode: "default" });
  for (const id of ["q1", "l1"]) assert.doesNotMatch(String(r.messages.find((m) => m.role === "tool" && m.tool_call_id === id).content), /No such tool|no such tool/i, id);
  assert.equal(names(s.seen[0].tools).filter((n) => n === "tool_search").length, 1);
});

test("TA10 TaskStop's not-found error lists the running background agents, those another agent spawned too", async () => {
  const own = new Map([["agent-1", { done: false, kind: "agent", entry: { description: "check the docs" } }]]);
  const other = new Map([["agent-2", { done: false, kind: "agent", entry: { description: "run the tests" } }], ["agent-3", { done: true, kind: "agent", entry: { description: "finished" } }]]);
  const m = G.noTaskFound("nope", new Set([own, other]), own);
  assert.match(m, /^No task found with ID: nope\. Running background agents:/);
  assert.match(m, /- agent-1: check the docs\n/);
  assert.match(m, /- agent-2: run the tests \(spawned by another agent\)/);
  assert.doesNotMatch(m, /agent-3/);
  assert.equal(G.noTaskFound("x", new Set([new Map()])), "No task found with ID: x");
  // (In the loop: the job's registry reaches stop_job, and an agent another loop spawned can be stopped by its id.)
  const s = scripted([say("", [call("stop_job", { job: "nope" }, "s1"), call("stop_job", { job: "agent-9" }, "s2")]), say("done")]);
  const other2 = new Map([["agent-9", { done: false, kind: "agent", entry: { description: "deep work" } }]]);
  const r = await runCoder({ send: s.send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, agentBgAll: new Set([other2]) }, { text: "x" });
  const told = (id) => String(r.messages.find((m) => m.role === "tool" && m.tool_call_id === id).content);
  assert.match(told("s1"), /agent-9: deep work \(spawned by another agent\)/);
  assert.match(told("s2"), /Successfully stopped task: agent-9/);
  assert.equal(other2.get("agent-9").entry.stopReq, true);
});

test("TA11 a subagent can message an agent it started (SendMessage is kept)", async () => {
  const said = [];
  const k = { emit: () => {}, reply: (t) => said.push(t), isSub: true, agents: new Map(), runs: new Map(), budget: G.subagentBudget({ atOnce: 2, total: 5 }), stopped: async () => false, startSub: async () => ({ status: "done", messages: [{ role: "assistant", content: "hi back" }], usage: [] }) };
  await G.agentToolCall({ id: "x1", name: "agent", args: { subagent_type: "general-purpose", description: "d", prompt: "p", name: "kid", run_in_background: false } }, k);
  await G.agentToolCall({ id: "x2", name: "send_message", args: { to: "kid", message: "again" } }, k);
  assert.doesNotMatch(said.at(-1), /can't message/);
  assert.match(said.at(-1), /hi back/);
});
