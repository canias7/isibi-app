// /subtask, /tasks AND THE HELPER TREE (2026-12-03; the sub-agents docs, "Fork the current conversation" and nested subagents;
// the commands docs' /subtask and /tasks rows; the errors docs' 15,000-token warning; Explore's thoroughness level; the
// workflows docs' "View raw script"). The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const G = await import("../container/coder-agents.mjs");
const A = await import("../container/coder-agent.mjs");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ROOT = "/work/shop";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const isFork = (req) => (req.messages || []).some((m) => m.role === "user" && String(m.content).includes(G.FORK_DIRECTIVE));

async function job(steps, { text = "go", mode = "auto", deps = {}, fork = null } = {}) {
  const seen = [], events = [];
  let n = 0;
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); if (isFork(req)) return fork ? fork(req) : say("FORK DONE"); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }),
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-1203", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false, ...deps,
  }, { text, mode });
  return { seen, events, forks: seen.filter(isFork), parent: seen.filter((r) => !isFork(r)) };
}

test("ST1 /subtask <task>: the task, and the fork's name from its first words", () => {
  assert.deepEqual(A.subtaskOf("/subtask draft unit tests for the parser changes so far"), { task: "draft unit tests for the parser changes so far", name: "draft unit tests for the" });
  assert.deepEqual(A.subtaskOf("/subtask"), { task: "", name: "" });
  assert.equal(A.subtaskOf("/subtasks x"), null);
  assert.equal(A.subtaskOf("please /subtask x"), null);
  assert.ok(A.subtaskName("a ".repeat(200)).length <= A.SUBTASK_NAME_MAX);
});

test("ST2 /subtask starts a fork in the background, even with fork mode off; its row names it from the task", async () => {
  const t = await job([say("The fork is running.")], { text: "/subtask draft unit tests for the parser changes so far", deps: { spawnEnv: { CLAUDE_CODE_FORK_SUBAGENT: "0" } } });
  assert.equal(t.forks.length, 1, "one fork request");
  assert.match(JSON.stringify(t.forks[0].messages), /draft unit tests for the parser changes so far/);
  const card = t.events.find((e) => e.type === "agent" && e.agentType === "fork");
  assert.ok(card, "the fork's line");
  assert.equal(card.description, "draft unit tests for the");
  assert.equal(card.background, true);
  assert.match(JSON.stringify(t.parent[0].messages), /<command-name>\/subtask<\/command-name>/);
});

test("ST3 a bare /subtask says its usage and starts nothing", async () => {
  const t = await job([say("")], { text: "/subtask" });
  assert.equal(t.forks.length, 0);
  assert.ok(t.events.some((e) => e.type === "note" && e.text === A.SUBTASK_USAGE));
});

test("ST4 /subtask and /tasks (and /bashes) in the / menu; /tasks opens the background panel without an AI call", () => {
  assert.match(PAGE, /\['\/subtask', 'Start a copy of this chat in the background/);
  assert.match(PAGE, /\['\/tasks', 'See and stop what runs in the background of this chat, helpers that have finished too', \['bashes'\]\]/);
  assert.match(PAGE, /\/\^\\\/\(tasks\|bashes\)\$\/i\.test\(text\)\) \{ boxEmpty\(\); openBgPanel\(\); return; \}/);
  // (Each helper row names its model, and its effort when it has one.)
  // (As the composer's button shows them, "Grok 4.7 · Low", since live fix 1215.)
  assert.match(PAGE, /b\.model \? '<span class="cd-bgp-type">' \+ esc\(modelEffortLabel\(b\.model, b\.effort\)\)/);
  // (Since 2026-12-15 a helper's card names its type, a fork's says Fork: bgAgentType, bgwin-1215.)
  assert.match(PAGE, /const bgAgentType = \(t\) => \(typeof GLOOPY !== 'undefined' && GLOOPY \? 'Helper' : t === 'fork' \? 'Fork' : t && typeof t === 'string' \? t\.slice\(0, 60\) : 'Helper'\);/);
});

// The page's bgTree, taken from coder.js and run here.
const treeSrc = PAGE.slice(PAGE.indexOf("  function bgTree(rows) {"), PAGE.indexOf("  // (The path back to main,"));
const bgTree = new Function(treeSrc + "\nreturn bgTree;")();

test("ST5 nested helpers as a tree: children under their parent, each row with descendants marked (+N)", () => {
  const rows = bgTree([
    { id: "a", evId: "c1" }, { id: "b", evId: "agent-1-c2", parentEv: "c1" }, { id: "c", evId: "agent-1-agent-1-c3", parentEv: "agent-1-c2" },
    { id: "d", evId: "c4" }, { id: "s", desc: "shell" }, { id: "e", evId: "agent-1-c5", parentEv: "c1" },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r._depth, r._more]), [["a", 0, 3], ["b", 1, 1], ["c", 2, 0], ["e", 1, 0], ["d", 0, 0], ["s", 0, 0]]);
  // (A child whose parent is not in the list is a top row.)
  assert.deepEqual(bgTree([{ id: "x", evId: "k", parentEv: "gone" }]).map((r) => r._depth), [0]);
  assert.match(PAGE, /' <span class="cd-bgp-more">\(\+' \+ b\._more \+ '\)<\/span>'/);
  assert.match(PAGE, /data-bg-back="1">main<\/button>/);
  // (Since 2026-12-15 the chat's scheduled rows are parked, not in the Background window: bgwin-1215.)
  assert.match(PAGE, /\.concat\(chatHelperRows\(\)\);/);
});

test("ST6 a nested helper's line names its parent's line (taggedEmit's parent), the tree's link", () => {
  const out = [];
  const em = G.taggedEmit((e) => out.push(e), "agent-1-", "outer", { callId: "c1", on: () => {} });
  em({ type: "agent", id: "c2", status: "running" });
  em({ type: "agent", id: "agent-2-c3", parent: "c2", status: "running" });
  assert.deepEqual(out.map((e) => [e.id, e.parent]), [["agent-1-c2", "c1"], ["agent-1-agent-2-c3", "agent-1-c2"]]);
});

test("ST7 the helper descriptions' 15,000-token warning, the built-in ones not counted", () => {
  assert.equal(G.AGENT_DESC_LIMIT, 15_000);
  assert.equal(G.agentDescWarning([{ name: "a", description: "short" }]), "");
  const big = [{ name: "reviewer", description: "x".repeat(64_792) }];
  assert.equal(G.agentDescWarning(big), "Helper descriptions are over the 15.0k-token limit (~16.2k tokens) · ask Coder to trim helper descriptions in .coder/agents/");
  assert.equal(G.agentDescTokens([{ name: "Explore", description: "y".repeat(80_000) }]), 0);
});

test("ST8 the warning shows at a new chat's start when the repository's helpers' descriptions are over", async () => {
  const defs = [{ name: "big", description: "z".repeat(70_000) }];
  const t = await job([say("hi")], { deps: { customAgents: async () => defs } });
  assert.ok(t.events.some((e) => e.type === "note" && e.warn && /^Helper descriptions are over the 15\.0k-token limit/.test(e.text)));
  const ok = await job([say("hi")], { deps: { customAgents: async () => [{ name: "small", description: "s" }] } });
  assert.ok(!ok.events.some((e) => e.type === "note" && /Helper descriptions are over/.test(String(e.text))));
});

test("ST9 Explore's thoroughness level: quick, medium or very thorough", () => {
  const d = G.AGENT_TYPES.Explore.description;
  assert.match(d, /"quick" for targeted lookups, "medium" for balanced exploration, or "very thorough" for comprehensive analysis/);
  assert.match(G.AGENT_TOOL.function.description, /very thorough/);
});

test("ST10 the workflow card carries its script; the page offers Show script (2026-12-11: the three-line workflow ask)", async () => {
  const script = "export const meta = { name: 'audit', description: 'Audit' };\nawait agent('look');";
  const t = await job([say("", [call("workflow", { script }, "w1")]), say("done")], { mode: "default", deps: { ask: async () => ({ choice: "no" }) } });
  const card = t.events.find((e) => e.type === "permission" && e.tool === "workflow");
  assert.ok(card, "a workflow card");
  assert.equal(card.script, script);
  assert.match(PAGE, /more: 'script' \};/);
  assert.match(PAGE, /\(open \? 'Hide ' : L\.view \? 'View ' : 'Show '\) \+ L\.more/);
  assert.match(PAGE, /cd-wf-raw/);
});
