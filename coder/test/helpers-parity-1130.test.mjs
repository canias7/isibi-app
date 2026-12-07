// HELPERS PARITY PASS (2026-11-30): what Claude Code's subagents had that Coder's helpers lacked, built. A custom agent's
// color (one of eight, a dot on its step), Agent(worker, researcher) in tools (only for the agent the chat runs as), and
// the repository's `agent` setting: the chat runs as that agent (its instructions, tools, model, effort, initialPrompt).
// The model is stubbed: no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const G = await import("../container/coder-agents.mjs");
const A = await import("../container/coder-agent.mjs");
const ROOT = "/work/shop";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content)));
const sys = (req) => String(((req.messages || []).find((m) => m.role === "system") || {}).content || "");
const agentExec = (files) => async (x) => (x.command === G.agentFilesScript() ? { code: 0, output: files.map((f) => G.AGENT_FILES_MARK + f.file + "\n" + f.text + "\n").join("") } : null);

async function job(steps, { exec = null, opts = {}, sub = null } = {}) {
  const events = [], seen = [];
  let n = 0;
  const r = await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); if (sub && isSub(req)) return sub(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => { if (exec) { const r = await exec(x); if (r) return r; } return /--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-1130", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false,
  }, { text: "go", mode: "auto", ...opts });
  const told = (id) => { for (const req of seen) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { r, events, seen, told };
}

const REVIEWER = "---\nname: reviewer\ndescription: Reviews code\ncolor: Purple\ntools: Read, Grep\n---\nYou review code.";
const COORD = "---\nname: coordinator\ndescription: Coordinates\ntools: Agent(reviewer, Explore), Read, Bash\nmodel: " + G.AGENT_MODELS[0] + "\neffort: low\ninitialPrompt: Start by listing the files.\n---\nYou coordinate helpers.";

test("HP1 color: one of Claude Code's eight is kept (any case); anything else is dropped", () => {
  assert.equal(G.parseAgentFile(REVIEWER).def.color, "purple");
  assert.equal(G.parseAgentFile(REVIEWER.replace("Purple", "magenta")).def.color, "");
  assert.deepEqual([...G.AGENT_COLORS], ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"]);
});

test("HP2 Agent(a, b) in tools: the allowlist is read, bare Agent is any type, and the tools list still parses", () => {
  const d = G.parseAgentFile(COORD).def;
  assert.deepEqual(d.spawnTypes, ["reviewer", "Explore"]);
  assert.equal(G.spawnTypesOf("Agent, Read"), null);
  assert.deepEqual(G.spawnTypesOf(["Task(worker)", "Bash"]), ["worker"]);
  assert.ok(G.resolveAgentTools("coordinator", d).names.includes("agent"));
});

test("HP3 mainAgentOf finds a custom or plugin agent by name or plugin:name", () => {
  const defs = [{ name: "reviewer" }, { name: "kit:auditor" }];
  assert.equal(G.mainAgentOf("reviewer", defs).name, "reviewer");
  assert.equal(G.mainAgentOf("auditor", defs).name, "kit:auditor");
  assert.equal(G.mainAgentOf("kit:auditor", defs).name, "kit:auditor");
  assert.equal(G.mainAgentOf("nobody", defs), null);
  assert.equal(G.mainAgentOf("", defs), null);
});

test("HP4 mainAgentKeeps: tools and disallowedTools decide the chat's tools; connector tools by mcp__ rules", () => {
  const d = G.parseAgentFile(REVIEWER).def;
  assert.equal(G.mainAgentKeeps(d, "read"), true);
  assert.equal(G.mainAgentKeeps(d, "bash"), false);
  assert.equal(G.mainAgentKeeps(d, "mcp__github__x"), false);
  const open = G.parseAgentFile("---\nname: o\ndescription: d\ndisallowedTools: Bash, mcp__slack\n---\n").def;
  assert.equal(G.mainAgentKeeps(open, "bash"), false);
  assert.equal(G.mainAgentKeeps(open, "edit"), true);
  assert.equal(G.mainAgentKeeps(open, "mcp__slack__post"), false);
  assert.equal(G.mainAgentKeeps(open, "mcp__github__x"), true);
});

test("HP5 initialPrompt is prepended to the first message only", () => {
  const d = G.parseAgentFile(COORD).def;
  assert.equal(G.mainAgentText(d, "fix it", true), "Start by listing the files.\n\nfix it");
  assert.equal(G.mainAgentText(d, "fix it", false), "fix it");
});

test("HP6 a helper's step carries its definition's color in the result", async () => {
  const j = await job([say("", [call("agent", { description: "Review", prompt: "Review it", subagent_type: "reviewer", run_in_background: false }, "c1")]), say("Reviewed.")], { exec: agentExec([{ file: "reviewer.md", text: REVIEWER }]), sub: () => say("All good.") });
  const res = j.events.find((e) => e.type === "result" && e.id === "c1");
  assert.ok(res, "the agent step's result");
  assert.equal(res.color, "purple");
});

test("HP7 the `agent` setting: the chat runs as the agent (instructions, tools, model, effort, initialPrompt, said in a note)", async () => {
  const j = await job([say("Done.")], { exec: agentExec([{ file: "coordinator.md", text: COORD }, { file: "reviewer.md", text: REVIEWER }]), opts: { mainAgent: "coordinator", text: "fix it" } });
  const req = j.seen[0];
  assert.match(sys(req), /You are running as the agent "coordinator"/);
  assert.match(sys(req), /You coordinate helpers\./);
  const names = (req.tools || []).map((t) => t.function.name);
  assert.ok(names.includes("read") && names.includes("bash") && names.includes("agent"), names.join(","));
  assert.ok(!names.includes("write") && !names.includes("edit"), names.join(","));
  assert.ok(JSON.stringify(req.messages).includes("Start by listing the files.\\n\\nfix it"));
  assert.equal(req.model, G.AGENT_MODELS[0]);
  assert.ok(j.events.some((e) => e.type === "note" && /runs as the agent coordinator/.test(e.text)));
  for (const e of j.events) if (e.type === "note") assert.doesNotMatch(String(e.text), /Claude|Anthropic/);
});

test("HP8 the main agent's Agent(reviewer, Explore) allowlist refuses other types; allowed ones start", async () => {
  const j = await job([say("", [call("agent", { description: "Plan", prompt: "Plan it", subagent_type: "Plan", run_in_background: false }, "p1"), call("agent", { description: "Review", prompt: "Review it", subagent_type: "reviewer", run_in_background: false }, "p2")]), say("Done.")], { exec: agentExec([{ file: "coordinator.md", text: COORD }, { file: "reviewer.md", text: REVIEWER }]), opts: { mainAgent: "coordinator" }, sub: () => say("ok") });
  assert.match(j.told("p1"), /allow starting only reviewer, Explore agents/);
  assert.doesNotMatch(j.told("p2"), /allow starting only/);
});

test("HP8b no subagent_type while the main agent's Agent(...) allowlist leaves out general-purpose: the reference's error, naming the allowed agents", async () => {
  const j = await job([say("", [call("agent", { description: "Do", prompt: "Do it", run_in_background: false }, "p1")]), say("Done.")], { exec: agentExec([{ file: "coordinator.md", text: COORD }, { file: "reviewer.md", text: REVIEWER }]), opts: { mainAgent: "coordinator" }, sub: () => say("ok") });
  assert.match(j.told("p1"), /^error: subagent_type is required: the general-purpose agent is not available in this session\. Available agents: Explore, reviewer/);
});

test("HP9 an unknown agent setting is said and the chat runs as Coder", async () => {
  const j = await job([say("Done.")], { exec: agentExec([]), opts: { mainAgent: "ghost" } });
  assert.ok(j.events.some((e) => e.type === "note" && /no agent has that name/.test(e.text)));
  assert.doesNotMatch(sys(j.seen[0]), /You are running as the agent/);
});

test("HP10 repoSettings reads the agent setting from .claude/settings.json", async () => {
  const S = await import("../container/server.mjs");
  const d = mkdtempSync(join(tmpdir(), "coder-hp10-"));
  try {
    mkdirSync(join(d, ".claude"));
    writeFileSync(join(d, ".claude/settings.json"), JSON.stringify({ agent: "coordinator" }));
    assert.equal(S.repoSettings(d, { trust: true }).agent, "coordinator");
    writeFileSync(join(d, ".claude/settings.json"), JSON.stringify({ agent: "-x" }));
    assert.equal(S.repoSettings(d, { trust: true }).agent, "");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("HP11 the page draws the color dot on a helper's step, for the eight colors only", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /cd-agent-dot is-/);
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  for (const c of G.AGENT_COLORS) assert.match(css, new RegExp("#gfApp \\.cd-agent-dot\\.is-" + c));
});
