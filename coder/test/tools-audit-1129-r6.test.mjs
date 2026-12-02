// TOOLS AUDIT 2026-11-29, ROUND 6, against Claude Code's docs (code.claude.com/docs/en/permissions.md, sub-agents.md):
// Tool(param:value) deny and ask rules on every built-in tool's inputs; an MCP allow rule for a server named with "__"; agent
// memory under the memory switch; CLAUDE_CODE_SUBAGENT_MODEL(_FORCE), CLAUDE_CODE_EFFORT_LEVEL, CLAUDE_CODE_SUBAGENT_EFFORT and
// CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS; the chat's effort only on the chat's model. No model is called.
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "../container/coder-agents.mjs";
import * as P from "../container/coder-perms.mjs";
import { CODER_MODELS } from "../container/coder-model.mjs";

const ROOT = "/home/dev/shop";
const M1 = CODER_MODELS[0].id, OLD = "grok-older"; // (Coder has one model: "another model" is the chat on an older one.)

// ── 1. Tool(param:value) on every built-in tool ─────────────────────────────────────────────────────────────────────
test("R6-1 parseRule: param rules on Read, Edit, Write, NotebookEdit, WebFetch, TaskStop, TodoWrite, AskUserQuestion; path patterns kept", () => {
  assert.deepEqual(P.parseRule("Read(offset:5)").param, { name: "offset", value: "5" });
  assert.deepEqual(P.parseRule("Read(limit : 10)").param, { name: "limit", value: "10" });
  assert.deepEqual(P.parseRule("Read(pages:1-3)").param, { name: "pages", value: "1-3" });
  assert.deepEqual(P.parseRule("Edit(replace_all:true)").param, { name: "replace_all", value: "true" });
  assert.deepEqual(P.parseRule("NotebookEdit(edit_mode:delete)").param, { name: "edit_mode", value: "delete" });
  assert.deepEqual(P.parseRule("WebFetch(prompt:*)").param, { name: "prompt", value: "*" });
  assert.deepEqual(P.parseRule("Write(content:*secret*)").param, { name: "content", value: "*secret*" });
  assert.deepEqual(P.parseRule("TaskStop(task_id:*)").param, { name: "task_id", value: "*" });
  assert.equal(P.parseRule("KillShell(task_id:b1)").tool, "TaskStop");
  assert.ok(P.parseRule("TodoWrite(todos:*)").param);
  assert.ok(P.parseRule("AskUserQuestion(questions:*)").param);
  assert.ok(P.parseRule("ExitPlanMode(plan:*)").param);
  // (Path patterns and the primary fields as before.)
  assert.deepEqual(P.parseRule("Read(./.env)"), { tool: "Read", spec: "./.env" });
  assert.equal(P.parseRule("Read(file_path:x)"), null);
  assert.equal(P.parseRule("WebFetch(url:x)"), null);
  assert.equal(P.parseRule("WebFetch(domain:a.com)").spec, "domain:a.com");
  // (No startup warnings or shape errors for them.)
  for (const r of ["Read(offset:*)", "Write(content:*)", "WebFetch(prompt:x)", "Edit(replace_all:true)"]) { assert.equal(P.ruleProblem(r), "", r); assert.equal(P.ruleWarning("deny", r), null, r); }
});

test("R6-2 Read, Edit and NotebookEdit calls: a deny or ask rule on one of their inputs applies; a call leaving it out is not matched", () => {
  const rules = { deny: ["Read(offset:5)", "NotebookEdit(edit_mode:delete)"], ask: ["Edit(replace_all:true)", "Read(pages:*)"] };
  const d = P.fileToolDecision("read", ROOT + "/a.txt", { rules, root: ROOT, input: { path: "a.txt", offset: 5 } });
  assert.equal(d.verdict, "deny"); assert.equal(d.why, "Permission to use Read with offset:5 has been denied.");
  assert.equal(P.fileToolDecision("read", ROOT + "/a.txt", { rules, root: ROOT, input: { path: "a.txt" } }).verdict, "");
  assert.equal(P.fileToolDecision("read", ROOT + "/a.pdf", { rules, root: ROOT, input: { path: "a.pdf", pages: "1-2" } }).verdict, "ask");
  const e = P.fileToolDecision("edit", ROOT + "/a.txt", { rules, root: ROOT, input: { path: "a.txt", old_str: "a", new_str: "b", replace_all: true } });
  assert.equal(e.verdict, "ask"); assert.equal(e.rule, "Edit(replace_all:true)");
  // (Edit's rule is on Edit's own input: a Write call is not matched.)
  assert.equal(P.fileToolDecision("write", ROOT + "/a.txt", { rules, root: ROOT, input: { path: "a.txt", content: "x", replace_all: true } }).verdict, "");
  assert.equal(P.fileToolDecision("notebook_edit", ROOT + "/n.ipynb", { rules, root: ROOT, input: { path: "n.ipynb", edit_mode: "delete" } }).verdict, "deny");
  // (A param rule never acts as a path rule: a file named "offset:5" is not matched by it.)
  assert.equal(P.fileToolDecision("read", ROOT + "/offset:5", { rules: { deny: ["Read(offset:5)"] }, root: ROOT, input: { path: "offset:5" } }).verdict, "");
  // (Edit's old_string as Claude Code names it, from Coder's old_str.)
  assert.equal(P.toolParamRule({ deny: ["Edit(old_string:*password*)"] }, "deny", "edit", { old_str: "my password" }), "Edit(old_string:*password*)");
});

test("R6-3 WebFetch(prompt:…) deny and ask rules; the other built-in tools' inputs (TaskStop, TodoWrite, ExitPlanMode, TaskUpdate)", () => {
  const d = P.fetchDecision("https://a.com/x", { mode: "default", rules: { deny: ["WebFetch(prompt:*token*)"] }, input: { url: "https://a.com/x", prompt: "find the token" } });
  assert.equal(d.verdict, "deny"); assert.equal(d.why, "Permission to use WebFetch with prompt:*token* has been denied.");
  const a = P.fetchDecision("https://a.com/x", { mode: "auto", rules: { ask: ["WebFetch(prompt:*)"] }, input: { url: "https://a.com/x", prompt: "hi" } });
  assert.equal(a.verdict, "ask"); assert.equal(a.rule, "WebFetch(prompt:*)");
  assert.equal(P.fetchDecision("https://a.com/x", { mode: "auto", rules: { ask: ["WebFetch(prompt:*)"] }, input: { url: "https://a.com/x" } }).verdict, "allow");
  assert.equal(P.toolParamRule({ deny: ["TaskStop(task_id:b*)"] }, "deny", "stop_job", { job: "b12" }), "TaskStop(task_id:b*)");
  assert.equal(P.toolParamRule({ deny: ["TaskStop(task_id:b*)"] }, "deny", "stop_job", { job: "x1" }), "");
  assert.equal(P.toolParamRule({ ask: ["ExitPlanMode(plan:*)"] }, "ask", "exit_plan_mode", { plan: "do it" }), "ExitPlanMode(plan:*)");
  assert.equal(P.toolParamRule({ deny: ["TaskUpdate(status:deleted)"] }, "deny", "task_update", { taskId: "1", status: "deleted" }), "TaskUpdate(status:deleted)");
  // (A list is no scalar: never matched.)
  assert.equal(P.toolParamRule({ deny: ["TodoWrite(todos:*)"] }, "deny", "todo_write", { todos: [] }), "");
  assert.equal(P.toolParamDenied("TaskStop(task_id:b*)"), "Permission to use TaskStop with task_id:b* has been denied.");
});

// ── 2. MCP allow rule for a server named with "__" ─────────────────────────────────────────────────────────────────
test("R6-4 server reports__v2: mcp__reports__v2 and mcp__reports don't allow its tools; mcp__reports__v2__* does; as deny/ask all three cover it", () => {
  const t = "mcp__reports__v2__run";
  assert.equal(P.wholeRule({ allow: ["mcp__reports__v2"] }, "allow", t, "reports__v2"), "");
  assert.equal(P.wholeRule({ allow: ["mcp__reports"] }, "allow", t, "reports__v2"), "");
  assert.equal(P.wholeRule({ allow: ["mcp__reports__v2__*"] }, "allow", t, "reports__v2"), "mcp__reports__v2__*");
  for (const r of ["mcp__reports__v2", "mcp__reports", "mcp__reports__v2__*"]) { assert.equal(P.wholeRule({ deny: [r] }, "deny", t, "reports__v2"), r); assert.equal(P.wholeRule({ ask: [r] }, "ask", t, "reports__v2"), r); }
  // (A plain server's bare rule still allows its tools; a server ending in "_" needs the wildcard form.)
  assert.equal(P.wholeRule({ allow: ["mcp__reports"] }, "allow", "mcp__reports__run", "reports"), "mcp__reports");
  assert.equal(P.wholeRule({ allow: ["mcp__foo_"] }, "allow", "mcp__foo___run", "foo_"), "");
  assert.equal(P.wholeRule({ allow: ["mcp__linear"] }, "allow", "mcp__linear__create_issue"), "mcp__linear");
});

// ── 3. Agent memory and the memory switch ─────────────────────────────────────────────────────────────────────────
const agentK = (extra = {}) => {
  const seen = [];
  const k = { env: {}, isSub: true, agents: new Map(), budget: { take: () => true, run: (f) => f(), left: () => 9, caps: { total: 10, atOnce: 3 } }, chat: { model: M1 }, root: ROOT,
    customAgents: async () => [{ name: "rev", description: "Reviews", memory: "project", tools: ["grep"], disallowedTools: [] }],
    readText: async () => ({ text: "- remembered" }),
    startSub: async (o) => { seen.push(o); return { status: "done", messages: [{ role: "assistant", content: "ok" }], usage: [] }; }, ...extra };
  return { k, seen };
};
test("R6-5 a memory scope: instructions and read/write/edit with memory on; none of it with the memory switch off", async () => {
  { const { k, seen } = agentK(); const st = await G.startAgent({ id: "a1", args: { description: "d", prompt: "x", subagent_type: "rev", run_in_background: false } }, k); await st.entry.promise;
    assert.match(seen[0].system, /YOUR AGENT MEMORY/); assert.ok(st.entry.toolNames.includes("write")); }
  { const { k, seen } = agentK({ memoryOn: false }); const st = await G.startAgent({ id: "a1", args: { description: "d", prompt: "x", subagent_type: "rev", run_in_background: false } }, k); await st.entry.promise;
    assert.doesNotMatch(seen[0].system, /YOUR AGENT MEMORY/); assert.ok(!st.entry.toolNames.includes("write")); assert.ok(!st.entry.toolNames.includes("edit")); }
});

// ── 4 and 5. Model and effort ─────────────────────────────────────────────────────────────────────────────────────
test("R6-6 CLAUDE_CODE_SUBAGENT_MODEL is step 3; not for built-in Explore and Plan unless forced; FORCE ignores the call's and definition's", () => {
  const chat = { model: OLD, effort: "high" };
  const env = { CLAUDE_CODE_SUBAGENT_MODEL: M1 };
  assert.equal(G.resolveAgentModel({}, null, chat, {}).model, OLD);
  assert.equal(G.resolveAgentModel({}, null, chat, { env, type: "general-purpose" }).model, M1);
  assert.equal(G.resolveAgentModel({}, { name: "x", model: "inherit" }, chat, { env, type: "x" }).model, OLD);
  assert.equal(G.resolveAgentModel({}, null, chat, { env, type: "Explore" }).model, OLD);
  assert.equal(G.resolveAgentModel({}, null, chat, { env, type: "Plan" }).model, OLD);
  assert.equal(G.resolveAgentModel({}, { name: "Explore", description: "mine" }, chat, { env, type: "Explore" }).model, M1);
  const forced = { CODER_SUBAGENT_MODEL: M1, CODER_SUBAGENT_MODEL_FORCE: "1" };
  assert.equal(G.resolveAgentModel({}, { name: "x", model: "inherit" }, chat, { env: forced, type: "x" }).model, M1);
  assert.equal(G.resolveAgentModel({}, null, chat, { env: forced, type: "Explore" }).model, M1);
  // (FORCE alone: the call's and the definition's model are ignored; the parent's.)
  const onlyForce = { CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1" };
  assert.equal(G.resolveAgentModel({ model: M1 }, null, chat, { env: onlyForce, type: "general-purpose" }).model, OLD);
  assert.equal(G.resolveAgentModel({}, { name: "x", model: M1 }, chat, { env: onlyForce, type: "x" }).model, OLD);
});

test("R6-7 effort: CLAUDE_CODE_EFFORT_LEVEL first; then the call's, the definition's; CLAUDE_CODE_SUBAGENT_EFFORT; the chat's only on the chat's model", () => {
  const spec = CODER_MODELS[0];
  const chat = { model: M1, effort: "medium" };
  assert.equal(G.resolveAgentModel({ effort: "high" }, { name: "x", effort: "medium" }, chat, { env: { CLAUDE_CODE_EFFORT_LEVEL: "low" } }).effort, "low");
  assert.equal(G.resolveAgentModel({ effort: "high" }, null, chat, {}).effort, "high");
  assert.equal(G.resolveAgentModel({}, { name: "x", effort: "xhigh" }, chat, {}).effort, "xhigh");
  assert.equal(G.resolveAgentModel({}, null, chat, { env: { CODER_SUBAGENT_EFFORT: "high" } }).effort, "high");
  assert.equal(G.resolveAgentModel({}, null, chat, {}).effort, "medium");
  // (A nested subagent: the spawning subagent's effort comes before CLAUDE_CODE_SUBAGENT_EFFORT.)
  assert.equal(G.resolveAgentModel({}, null, chat, { env: { CODER_SUBAGENT_EFFORT: "high" }, nested: true }).effort, "medium");
  // (On another model, the chat's level doesn't apply: that model's own default.)
  assert.equal(G.resolveAgentModel({ model: M1 }, null, { model: OLD, effort: "xhigh" }, {}).effort, spec.effort);
  assert.equal(G.resolveAgentModel({}, null, { model: OLD, effort: "xhigh" }, { env: { CLAUDE_CODE_SUBAGENT_MODEL: M1 } }).effort, spec.effort);
});

test("R6-8 CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS=1: Explore and Plan are gone (refused, not listed); a custom one named Explore still runs", async () => {
  assert.deepEqual(G.builtinTypesOf({ CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS: "1" }).includes("Explore"), false);
  assert.ok(G.builtinTypesOf({}).includes("Plan"));
  const { k } = agentK({ env: { CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS: "1" }, customAgents: async () => [] });
  const r = await G.startAgent({ id: "a1", args: { description: "d", prompt: "x", subagent_type: "Explore" } }, k);
  assert.match(r.error, /Agent type 'Explore' not found\. Available agents: general-purpose, coder, coder-guide, web-fetch/);
  const tool = G.agentToolForEnv(G.AGENT_TOOL, { CODER_DISABLE_EXPLORE_PLAN_AGENTS: "1" });
  assert.doesNotMatch(tool.function.description, /\n- Explore: /); assert.doesNotMatch(tool.function.description, /\n- Plan: /);
  assert.equal(G.agentToolForEnv(G.AGENT_TOOL, {}), G.AGENT_TOOL);
  const { k: k2 } = agentK({ env: { CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS: "1" }, customAgents: async () => [{ name: "Explore", description: "mine", tools: ["grep"], disallowedTools: [] }] });
  const ok = await G.startAgent({ id: "a2", args: { description: "d", prompt: "x", subagent_type: "Explore", run_in_background: false } }, k2);
  assert.ok(ok.entry);
});

test("R7 a workflow's launch object reaches PostToolUse hooks as tool_response; a syntax-check failure is a normal result with error", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(src, /e\.workflowResult && typeof e\.workflowResult === "object" \? e\.workflowResult/);
  const ag = (await import("node:fs")).readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.match(ag, /say\(0, "Workflow launched with an error: the script failed its syntax check/);
});
