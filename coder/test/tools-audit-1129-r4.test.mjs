// TOOLS AUDIT 2026-11-29, ROUND 4, against Claude Code's docs (code.claude.com/docs/en/scheduled-tasks.md, permissions.md,
// sub-agents.md): /loop (a fixed interval through cron_create, rounded to a clean cron step; self-paced through
// schedule_wakeup; a bare /loop runs .claude/loop.md, ~/.claude/loop.md or the maintenance prompt); Agent(type) and
// Agent(param:value) deny and ask rules on the agent tool and on workflow agents; subagent API errors. A scripted AI: no model
// is called.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as A from "../container/coder-agent.mjs";
import * as G from "../container/coder-agents.mjs";
import * as P from "../container/coder-perms.mjs";
import * as L from "../container/coder-loop.mjs";
import { slashTurn } from "../src/coder-routes.mjs";
import { BUILTIN_PROMPT_COMMANDS, expansionOf } from "../container/coder-hookevents.mjs";

const ROOT = "/home/dev/shop";
const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && /You are an agent for Coder|You run as a subagent of Coder/.test(String(m.content)));
async function job(steps, { rules = null, mode = "auto", ask = async () => ({ choice: "yes" }), sub = null } = {}) {
  const events = [], seen = [], cards = [];
  let n = 0;
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); if (sub && isSub(req)) return sub(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }),
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-r4", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async (pid) => ask(pid), toolSearch: "false", nestedSkills: false,
  }, { text: "go", mode, rules });
  // (A handed-back report: its own message after the call's result, 2026-12-09; put back in place of the note.)
  const handed = (msgs, i) => { const c = msgs[i].content; if (typeof c !== "string" || !c.startsWith("The subagent delivered its report through SubagentHandback.")) return c; const h = msgs.slice(i + 1).find((m) => m.role === "user" && String(m.content).startsWith("A report from the agent ")); return h ? String(h.content).replace(/^[^\n]*\n/, "") + c.replace(/^[^\n]*/, "") : c; };
  const told = (id) => { for (const req of seen) { const i = req.messages.findIndex((m) => m.role === "tool" && m.tool_call_id === id); if (i < 0) continue; const c = handed(req.messages, i); return typeof c === "string" ? c.replace(/^\[Subagent hand-back\][^\n]*\n/, "").replace(/^  /gm, "") : c; } return ""; };
  for (const e of events) if (e.type === "permission") cards.push(e);
  return { events, seen, told, cards };
}
const handback = () => say("", [call("subagent_handback", { message: "ok" }, "h")]);

// ── /loop ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("R1 /loop 5m <prompt> schedules a fixed interval with cron_create (*/5) and runs the prompt now", () => {
  const t = slashTurn("/loop 5m check the deploy");
  assert.equal(t.label, "/loop 5m check the deploy");
  assert.equal(t.loop.mode, "fixed"); assert.equal(t.loop.cron, "*/5 * * * *");
  assert.match(t.text, /cron_create once with cron "\*\/5 \* \* \* \*", recurring true/);
  assert.match(t.text, /<<<LOOP PROMPT\ncheck the deploy\n>>>/);
  assert.match(t.text, /job ID/); assert.match(t.text, /run the prompt once now/);
  assert.doesNotMatch(t.text, /does not map to a clean cron step/);
});

test("R2 intervals: s rounds up to a minute; 7m and 90m round to a clean step and say what was picked; h, d, and a trailing 'every 2 hours'", () => {
  assert.equal(L.parseLoop("30s ping").interval.cron, "* * * * *");
  const seven = L.parseLoop("7m x").interval; assert.equal(seven.cron, "*/6 * * * *"); assert.equal(seven.rounded, true);
  assert.match(slashTurn("/loop 7m x").text, /“7m”, which does not map to a clean cron step, so it runs every 6 minutes instead: tell the owner/);
  assert.equal(L.parseLoop("90m x").interval.cron, "0 */2 * * *");
  assert.equal(L.parseLoop("2h x").interval.cron, "0 */2 * * *");
  assert.equal(L.parseLoop("1d x").interval.cron, "0 0 * * *");
  const tr = L.parseLoop("check the build every 2 hours");
  assert.equal(tr.interval.cron, "0 */2 * * *"); assert.equal(tr.prompt, "check the build");
  assert.equal(L.parseLoop("check every hour").interval.cron, "0 * * * *");
  assert.equal(L.parseLoop("check whether CI passed").interval, null);
});

test("R3 /loop <prompt> with no interval is self-paced: schedule_wakeup with the same prompt, 60 to 3600 seconds, stop: true when done", () => {
  const t = slashTurn("/loop check whether CI passed");
  assert.equal(t.loop.mode, "dynamic");
  assert.match(t.text, /self-paced \/loop\. Run the first iteration now/);
  assert.match(t.loop.prompt, /^\(Self-paced \/loop iteration\.\) check whether CI passed/);
  assert.match(t.loop.prompt, /schedule_wakeup with this whole prompt, word for word/);
  assert.match(t.loop.prompt, /between 60 and 3600/); assert.match(t.loop.prompt, /stop: true/);
  assert.ok(t.loop.prompt.length <= 4000, "fits cron_create and schedule_wakeup's 4,000-character prompt");
  assert.ok(slashTurn("/loop " + "x".repeat(9000)).loop.prompt.length <= 4000);
});

test("R4 a bare /loop (or an interval only) runs .coder/loop.md, then ~/.coder/loop.md (first 25,000 bytes), else the maintenance prompt", () => {
  const bare = slashTurn("/loop");
  assert.equal(bare.loop.mode, "dynamic");
  assert.match(bare.text, /with no prompt \(its default prompt\)/);
  assert.match(bare.loop.prompt, /\.coder\/loop\.md exists at the root[\s\S]*first 25,000 bytes \(head -c 25000[\s\S]*~\/\.coder\/loop\.md/);
  for (const step of ["Continue any unfinished work from this conversation", "Tend to the current branch's pull request: review comments, failed CI runs, merge conflicts", "cleanup pass such as a bug hunt or a simplification"]) assert.ok(L.MAINTENANCE_PROMPT.includes(step), step);
  assert.match(L.MAINTENANCE_PROMPT, /permission checks/);
  const fixed = slashTurn("/loop 15m");
  assert.equal(fixed.loop.cron, "*/15 * * * *");
  assert.ok(fixed.text.includes(L.DEFAULT_LOOP_PROMPT));
});

test("R5 /loop is a built-in prompt command (UserPromptExpansion), on the page's / list, no longer an alias of /scheduled; the machine ships its module", () => {
  assert.ok(BUILTIN_PROMPT_COMMANDS.includes("loop"));
  assert.equal(expansionOf("/loop 5m x").command_source, "builtin");
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(page, /\['\/loop', 'Do something again and again/);
  assert.match(page, /\['\/scheduled', 'See and cancel scheduled tasks', \['crons', 'routines'\]\]/);
  assert.match(readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8"), / coder-loop\.mjs /);
  assert.equal(slashTurn("/looping"), null);
});

// ── Agent rules ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("R6 Agent(type) and Agent(param:value) parse (Task too), whitespace around the colon ignored, * a wildcard; bare Agent stays the Tools page's", () => {
  assert.deepEqual(P.parseRule("Agent(model : opus)").param, { name: "model", value: "opus" });
  assert.deepEqual(P.parseRule("Task(isolation:worktree)").param, { name: "isolation", value: "worktree" });
  assert.equal(P.parseRule("Agent(Explore)").agentType, "Explore");
  assert.equal(P.parseRule("Agent(acme:helper)").agentType, "acme:helper", "a plugin agent's name is a type, not a parameter");
  assert.equal(P.parseRule("Agent"), null); assert.equal(P.parseRule("Agent(*)"), null);
  assert.ok(P.ruleSaved("Agent(model:opus)"));
  const R = { deny: ["Agent( model :opus )"], ask: ["Agent(isolation:*)", "Agent(Expl*)", "Agent(run_in_background:true)"] };
  assert.equal(P.agentRuleFor(R, "deny", { model: "opus" }), "Agent( model :opus )");
  assert.equal(P.agentRuleFor(R, "deny", { model: "grok-4.3" }), "");
  assert.equal(P.agentRuleFor(R, "ask", {}), "", "an omitted parameter never matches");
  assert.equal(P.agentRuleFor(R, "ask", { isolation: "worktree" }), "Agent(isolation:*)");
  assert.equal(P.agentRuleFor(R, "ask", { subagent_type: "Explore" }), "Agent(Expl*)");
  assert.equal(P.agentRuleFor(R, "ask", { run_in_background: true }), "Agent(run_in_background:true)");
  assert.equal(P.agentRuleDenied("Agent(model:opus)"), "Permission to use Agent with model:opus has been denied.");
});

test("R7 an Agent(model:grok-4.7) deny rule refuses that agent call in Claude Code's words; another call still starts", async () => {
  let ran = 0;
  const t = await job([say("", [call("agent", { subagent_type: "general-purpose", description: "a", prompt: "x", model: "grok-4.7", run_in_background: false }, "a1"), call("agent", { subagent_type: "general-purpose", description: "b", prompt: "y", run_in_background: false }, "a2")]), say("done")], { rules: { allow: [], ask: [], deny: ["Agent(model: grok-4.7)"] }, sub: () => { ran++; return handback(); } });
  assert.match(t.told("a1"), /Permission to use Agent with model:grok-4\.7 has been denied\./);
  assert.match(t.told("a2"), /^ok/);
  assert.equal(ran, 1);
});

test("R8 an Agent(isolation:worktree) or Agent(type) ask rule shows the owner a card first; Yes starts it, No refuses it", async () => {
  const yes = await job([say("", [call("agent", { description: "a", prompt: "x", subagent_type: "Explore", run_in_background: false }, "a1")]), say("done")], { rules: { allow: [], ask: ["Agent(Explore)"], deny: [] }, sub: () => handback() });
  assert.equal(yes.cards.filter((c) => c.tool === "agent").length, 1);
  assert.match(yes.cards[0].why, /Agent\(Explore\)/);
  assert.match(yes.told("a1"), /^ok/);
  let ran = 0;
  const no = await job([say("", [call("agent", { subagent_type: "general-purpose", description: "a", prompt: "x", isolation: "worktree", run_in_background: false }, "a1"), call("agent", { subagent_type: "general-purpose", description: "b", prompt: "y", run_in_background: false }, "a2")]), say("done")], { rules: { allow: [], ask: ["Agent(isolation : worktree)"], deny: [] }, ask: async () => ({ choice: "no" }), sub: () => { ran++; return handback(); } });
  assert.equal(no.cards.filter((c) => c.tool === "agent").length, 1);
  assert.equal(ran, 0, "the refused agent never starts, and the No ends the turn before the next one");
});

const kOf = (startSub, extra = {}) => {
  const replies = [];
  return { replies, k: { reply: (t) => replies.push(t), emit: () => {}, runs: new Map(), isSub: false, agents: new Map(), readText: async () => ({ error: "missing" }), writeText: async () => ({}), step: G.workflowStep, budget: { take: () => true, run: (f) => f(), left: () => 9, caps: { total: 10, atOnce: 3 } }, startSub, stopped: async () => false, ...extra } };
};
const doneRun = (text) => ({ status: "done", messages: [{ role: "assistant", content: text }], usage: [] });
const META = "export const meta = { name: 'w', description: 'd' }\n";

test("R9 workflow agents: an Agent deny rule fails that agent() call; an ask rule asks first (Yes runs it, No fails it)", async () => {
  const rules = { deny: ["Agent(model:opus)"], ask: ["Agent(Plan)"] };
  const asked = [];
  let answer = { ok: true };
  const seen = [];
  const { k, replies } = kOf(async (o) => { seen.push(o.type); return doneRun("fine"); }, { agentRule: (input, kind) => P.agentRuleFor(rules, kind, input), askAgent: async (rule, input) => { asked.push([rule, input.subagent_type]); return answer; } });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: META + "return await agent('x', { model: 'opus' });" } }, k);
  assert.match(replies.at(-1), /Permission to use Agent with model:opus has been denied/);
  assert.deepEqual(seen, []);
  await G.agentToolCall({ id: "w2", name: "workflow", args: { script: META + "return await agent('x', { subagent_type: 'Plan' });" } }, k);
  assert.deepEqual(asked, [["Agent(Plan)", "Plan"]]); assert.deepEqual(seen, ["Plan"]);
  answer = { ok: false, why: "The owner said no." };
  await G.agentToolCall({ id: "w3", name: "workflow", args: { script: META + "return await agent('x', { subagent_type: 'Plan' });" } }, k);
  assert.match(replies.at(-1), /The owner said no\./); assert.deepEqual(seen, ["Plan"]);
});

// ── API errors in subagents ──────────────────────────────────────────────────────────────────────────────────────────
const agentK = (res) => ({ env: {}, isSub: true, agents: new Map(), budget: { take: () => true, run: (f) => f(), left: () => 9, caps: { total: 10, atOnce: 3 } }, chat: { model: "grok-4.3" }, startSub: async () => res });

test("R10 foreground, cut off by an API error after writing text: that partial text, with a note it was cut off and didn't finish", async () => {
  const st = await G.startAgent({ id: "a1", args: { subagent_type: "general-purpose", description: "d", prompt: "x", run_in_background: false } }, agentK({ status: "send", why: "429 rate limit", messages: [{ role: "assistant", content: "Found two of the three files" }], usage: [] }));
  const out = await st.entry.promise;
  assert.equal(out.code, 0);
  assert.match(out.text, /^Found two of the three files\n\n\[Note: this subagent was cut off by an API error \(429 rate limit\) and didn't finish its task/);
  assert.equal(out.result.status, "completed");
  assert.equal(st.entry.status, "failed (API error)");
});

test("R11 foreground with no text (only tool calls): fails with 'Agent terminated early due to an API error' and the detail", async () => {
  const st = await G.startAgent({ id: "a1", args: { subagent_type: "general-purpose", description: "d", prompt: "x", run_in_background: false } }, agentK({ status: "send", why: "500 server error", messages: [{ role: "assistant", content: "", tool_calls: [{ id: "c", type: "function", function: { name: "bash", arguments: "{}" } }] }], usage: [] }));
  const out = await st.entry.promise;
  assert.equal(out.code, 1);
  assert.match(out.text, /^Agent terminated early due to an API error: 500 server error/);
  assert.equal(out.result.status, "failed");
  assert.match(out.label, /^Agent failed: /);
});

test("R12 background: marked failed; the notification names the API error and includes the subagent's last output", async () => {
  const k = agentK({ status: "send", why: "overloaded", messages: [{ role: "assistant", content: "Halfway there" }], usage: [] });
  k.isSub = false;
  const st = await G.startAgent({ id: "a1", args: { subagent_type: "general-purpose", description: "d", prompt: "x" } }, k);
  assert.equal(st.entry.background, true);
  const out = await st.entry.promise;
  const bg = new Map([[st.entry.id, { entry: st.entry, done: true, out, kind: "agent" }]]);
  const [n] = G.takeBgAgents(bg);
  assert.equal(n.ok, false);
  assert.match(n.text, /<status>failed<\/status>/);
  assert.match(n.text, /failed on an API error: overloaded/);
  assert.match(n.text, /Its last output:\n {2}Halfway there/);
  assert.equal(G.statusWords("send"), "failed (API error)");
});

test("R4-loop rounding: the next unit up is a candidate (50m → hourly, 45m → hourly, 20h → daily)", async () => {
  const L = await import("../container/coder-loop.mjs");
  assert.equal(L.intervalCron(3000).cron, "0 * * * *");
  assert.equal(L.intervalCron(2700).cron, "0 * * * *");
  assert.equal(L.intervalCron(72000).cron, "0 0 * * *");
  assert.equal(L.intervalCron(420).cron, "*/6 * * * *");
  assert.equal(L.intervalCron(300).cron, "*/5 * * * *");
});
