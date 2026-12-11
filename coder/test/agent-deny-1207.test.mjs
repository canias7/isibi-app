// THE AGENT TOOL UNDER THE OWNER'S RULES AND THE TOOLS PAGE (2026-12-07): a written `Agent` (or `Agent(*)`, `Task`) deny rule
// was dropped as unreadable, so the helper still ran in every mode. Claude Code's sub-agents docs: "To stop Claude from
// starting any subagent with the Agent tool, add the tool name `Agent` to the permissions.deny array"; `Agent(name)` refuses
// that type only. Workflow agent() calls follow the same rules. SendMessage and ListAgents rows too. The model is stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const P = await import("../container/coder-perms.mjs");
const { applyToolChoices } = await import("../container/coder-toolchoices.mjs");

const ROOT = "/work/deny-1207";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content)));
const EMPTY = { allow: [], ask: [], deny: [] };
const page = (choices) => applyToolChoices(EMPTY, choices);

async function run(rules, mode, { steps = null, workflow = false } = {}) {
  let ran = 0, asked = 0, n = 0;
  const seen = [], events = [];
  const main = steps || [say("", [call("agent", { description: "e", prompt: "look", subagent_type: "general-purpose", run_in_background: false }, "a1")]), say("done")];
  await A.runCoder({
    send: async (req) => { seen.push(req); if (isSub(req)) { if (!(req.messages || []).some((m) => m.role === "assistant")) ran++; return say("", [call("subagent_handback", { message: "ok" }, "h" + ran)]); } return main[Math.min(n++, main.length - 1)]; },
    exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "" }), emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "deny-1207", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => { asked++; return { choice: "yes" }; }, toolSearch: "false", nestedSkills: false, ...(workflow ? { workflowStep: G.workflowStep } : {}),
  }, { text: "go", mode, rules });
  const offered = (seen[0].tools || []).some((t) => t.function && t.function.name === "agent");
  const told = (id) => { for (const req of seen) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { ran, asked, offered, told, events, seen };
}

test("AD1 a written `Agent` deny (or Agent(*), Task) takes the agent tool away and refuses a call, in Manual, Plan and Auto", async () => {
  for (const rule of ["Agent", "Agent(*)", "Task"]) for (const mode of ["default", "plan", "auto"]) {
    const r = await run({ ...EMPTY, deny: [rule] }, mode);
    assert.equal(r.offered, false, rule + " " + mode + ": not offered");
    assert.equal(r.ran, 0, rule + " " + mode + ": no helper ran");
    assert.match(r.told("a1"), /Permission to use Agent has been denied/, rule + " " + mode);
  }
});

test("AD2 Agent is always allowed (the owner, 2026-12-11): an old saved Never or Ask on the Tools page is ignored, no card, in every mode", async () => {
  for (const v of ["deny", "ask"]) for (const mode of ["auto", "default", "plan"]) { const r = await run(page({ agent: v }), mode); assert.equal(r.offered, true); assert.equal(r.asked, 0, v + " " + mode); assert.equal(r.ran, 1, v + " " + mode); }
});

test("AD3 Agent(Explore) deny refuses Explore only; a general-purpose helper still runs", async () => {
  const steps = [say("", [call("agent", { description: "e", prompt: "x", subagent_type: "Explore", run_in_background: false }, "a1"), call("agent", { description: "g", prompt: "y", subagent_type: "general-purpose", run_in_background: false }, "a2")]), say("done")];
  const r = await run({ ...EMPTY, deny: ["Agent(Explore)"] }, "auto", { steps });
  assert.equal(r.offered, true);
  assert.match(r.told("a1"), /Permission to use Agent with subagent_type Explore has been denied/);
  assert.equal(r.ran, 1);
});

test("AD4 a written `Agent` ask rule still shows a card before the helper starts; the page's choice runs it with no card", async () => {
  for (const rules of [{ ...EMPTY, ask: ["Agent"] }]) { const r = await run(rules, "auto"); assert.equal(r.asked, 1, JSON.stringify(rules)); assert.equal(r.ran, 1); }
  const r = await run(page({ agent: "allow" }), "default");
  assert.equal(r.asked, 0); assert.equal(r.ran, 1);
});

test("AD5 a workflow's agent() calls follow the same rules: a written Agent deny fails them", async () => {
  const script = "export const meta = { name: 'one', description: 'one step' }\nconst a = await agent('x')\nreturn a";
  const steps = [say("", [call("workflow", { script }, "w1")]), say("Launched."), say("ok")];
  for (const rules of [{ ...EMPTY, deny: ["Agent"] }]) { // (the page has no Never on Agent since 2026-12-07)
    const r = await run(rules, "auto", { steps, workflow: true });
    assert.equal(r.ran, 0, JSON.stringify(rules));
  }
  const ok = await run(EMPTY, "auto", { steps, workflow: true });
  assert.equal(ok.ran, 1, "with no rule the step runs");
});

test("AD6 SendMessage and ListAgents: a written deny (bare or (*)) takes the tool away, as their Tools page rows do", async () => {
  for (const [rule, name] of [["SendMessage", "send_message"], ["SendMessage(*)", "send_message"], ["ListAgents", "list_agents"]]) {
    const r = await run({ ...EMPTY, deny: [rule] }, "auto", { steps: [say("done")] });
    const names = (r.seen[0].tools || []).map((t) => t.function && t.function.name);
    assert.ok(!names.includes(name), rule);
  }
  for (const [id, name] of [["sendmessage", "send_message"], ["listagents", "list_agents"]]) {
    const r = await run(page({ [id]: "deny" }), "auto", { steps: [say("done")] });
    assert.ok(!(r.seen[0].tools || []).some((t) => t.function && t.function.name === name), id);
  }
  assert.equal(P.plainToolRule({ ask: ["SendMessage"] }, "ask", "SendMessage"), "SendMessage");
  assert.equal(P.plainToolRule({ ask: ["Bash"] }, "ask", "Bash"), "");
});
