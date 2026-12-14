// CLAUDE CODE'S AGENT, SUBAGENTHANDBACK, LISTAGENTS, SENDMESSAGE AND WORKFLOW IN CODER (2026-11-23; coder-agents.mjs).
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const H = await import("../container/coder-hooks.mjs");
const TS = await import("../container/coder-toolsearch.mjs");
const T = await import("../container/coder-tools.mjs");

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ROOT = "/data/coder/projects/agents-t";
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
const userText = (req) => (req.messages || []).filter((m) => m.role === "user").map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "agents-t", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
const opts = (text) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] } });
// (A foreground report's no-authority header, 2026-11-28, left off here: subagents-cc-1128b tests it.)
// (A handed-back report arrives as its own message after the call's result, 2026-12-09: put back in place of the note.)
const handedIn = (msgs, at, t) => { const id = (/agentId: (\S+)/.exec(t) || [])[1]; if (!id || !t.startsWith("The subagent delivered its report through SubagentHandback.")) return t; const h = msgs.slice(at + 1).find((m) => m.role === "user" && typeof m.content === "string" && m.content.startsWith("A report from the agent ") && m.content.split("\n")[0].includes("(" + id + ")")); return h ? t.replace(/^[^\n]*/, h.content.replace(/^[^\n]*\n/, "").replace(/^\[Subagent hand-back\][^\n]*\n/, "").replace(/^  /gm, "")) : t; };
const toolAnswer = (r, id) => { const at = r.messages.findIndex((m) => m.role === "tool" && m.tool_call_id === id); return handedIn(r.messages, at, String((r.messages[at] || {}).content || "").replace(/^\[Subagent hand-back\][^\n]*\n/, "").replace(/^  /gm, "")); };

/** A background workflow's result, from its task notification. */
const wfResult = (r, id) => { for (const m of r.messages) { const x = new RegExp("<task-id>" + id + "</task-id>[\\s\\S]*?<result>\\n([\\s\\S]*?)\\n</result>").exec(String(m.content || "")); if (x) return x[1]; } return ""; };

test("the tools: agent, list_agents, workflow and subagent_handback upfront; send_message held back; Claude Code's names for hooks; the caps in the descriptions", () => {
  const names = A.CODER_TOOLS.map((t) => t.function.name);
  for (const n of ["agent", "subagent_handback", "list_agents", "send_message", "workflow"]) assert.ok(names.includes(n), n);
  assert.ok(TS.DEFERRED_TOOLS.includes("send_message"));
  for (const n of ["agent", "subagent_handback", "list_agents", "workflow"]) assert.ok(!TS.DEFERRED_TOOLS.includes(n), n + " is upfront");
  assert.deepEqual(["agent", "subagent_handback", "list_agents", "send_message", "workflow"].map((n) => H.ccTool(n)), ["Agent", "SubagentHandback", "ListAgents", "SendMessage", "Workflow"]);
  for (const t of [G.AGENT_TOOL, G.SEND_MESSAGE_TOOL]) assert.match(t.function.description, /at most 20 subagents run at the same time: at that limit one more agent call fails with "Concurrent subagent limit reached", that agent is not started and not queued, and the call is not to be retried until a running agent has finished; there is no limit on how many in all/);
  // (A workflow has its own caps, as Claude Code's: 2026-11-30.)
  assert.match(G.WORKFLOW_TOOL.function.description, /capped at min\(16, available CPUs - 2\) per workflow.*capped at 1000.*at most 4096 items/);
  assert.deepEqual(G.AGENT_TOOL.function.parameters.required, ["description", "prompt"]);
  assert.ok(A.NOT_FROM_GITHUB.includes("agent") && A.NOT_FROM_GITHUB.includes("workflow"), "not from GitHub");
  assert.match(readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8"), / coder-agents\.mjs /);
  assert.equal(typeof T.TOOLS.workflow_step, "function");
});

test("the caps: 20 at once by default and no limit in all (2026-12-07); CODER_MAX_SUBAGENTS_AT_ONCE changes the first", async () => {
  assert.deepEqual(G.subagentCaps({}), { atOnce: 20, total: Infinity });
  assert.deepEqual(G.subagentCaps({ CODER_MAX_SUBAGENTS_AT_ONCE: "2", CODER_MAX_SUBAGENTS_TOTAL: "4" }), { atOnce: 2, total: Infinity });
  // (2026-12-14: helpers past the limit are refused, not queued (test/agent-limit-1214.test.mjs), so the helpers' budget no
  // longer holds a run back; the queue this test pinned is now only a workflow's.)
  const b = G.workflowBudget({ atOnce: 3, total: Infinity });
  let running = 0, peak = 0;
  await Promise.all(Array.from({ length: 8 }, () => b.run(async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running--; })));
  assert.equal(peak, 3, "a workflow: never more than 3 at once");
  const h = G.subagentBudget({ atOnce: 3, total: Infinity });
  const free = [h.hold(), h.hold(), h.hold()];
  assert.equal(h.full(), true); free[0](); free[0]();
  assert.equal(h.running, 2); assert.equal(h.full(), false);
});

test("agent runs a subagent on Coder's loop with the chat's model and effort and its own tools; its subagent_handback is the call's answer; send_message resumes it with its history; list_agents lists it", async () => {
  const seen = [];
  let subTurn = 0;
  const main = [
    say("", [call("agent", { run_in_background: false, description: "Find the config", prompt: "Where is the config loaded?", subagent_type: "Explore", name: "finder" }, "a1")]),
    say("", [call("list_agents", {}, "l1")]),
    say("", [call("send_message", { to: "finder", message: "And where is it saved?" }, "s1")]),
    say("Done."),
  ];
  let mi = 0;
  const send = async (req) => {
    seen.push({ sub: isSub(req), model: req.model, effort: req.effort, tools: (req.tools || []).map((t) => t.function.name), text: userText(req), n: (req.messages || []).length });
    if (isSub(req)) { subTurn++; return subTurn === 1 ? say("", [call("subagent_handback", { message: "It is loaded in src/config.js." }, "h1")]) : say("", [call("subagent_handback", { message: "It is saved in src/save.js." }, "h2")]); }
    return main[Math.min(mi++, main.length - 1)];
  };
  const r = await A.runCoder(base(send), { ...opts("find the config"), model: "grok-x", effort: "low" });
  // (Helper ids are random since 2026-12-14, agentid-1214: the id is read from the run, not assumed to be agent-1.)
  const aid = /agentId: (\S+)/.exec(toolAnswer(r, "a1"))[1];
  assert.match(aid, /^a[0-9a-f]{16}$/);
  assert.ok(toolAnswer(r, "a1").startsWith("It is loaded in src/config.js.\n\nagentId: " + aid + " (name: finder) · completed"));
  assert.ok(toolAnswer(r, "l1").includes("- " + aid + " (finder) · Explore · completed · Find the config"));
  assert.match(toolAnswer(r, "l1"), /Subagents in this job: 1 started, no limit in all \(at most 20 running at once, 0 running now; one more than that is refused, not queued\)/);
  assert.match(toolAnswer(r, "s1"), /^It is saved in src\/save\.js\./);
  const subs = seen.filter((s) => s.sub);
  assert.equal(subs.length, 2);
  for (const s of subs) { assert.equal(s.model, "grok-x"); assert.equal(s.effort, "low"); }
  assert.ok(subs[0].tools.includes("subagent_handback") && subs[0].tools.includes("read"));
  for (const n of ["agent", "workflow", "edit", "write", "send_message"]) assert.ok(!subs[0].tools.includes(n), "an Explore agent has no " + n);
  assert.match(subs[1].text, /Where is the config loaded\?[\s\S]*And where is it saved\?/, "resumed with its history");
  assert.ok(subs[1].n > subs[0].n);
});

test("no cap in all: CODER_MAX_SUBAGENTS_TOTAL=1 no longer refuses a second agent; subagent_handback in the main chat is refused", async () => {
  const main = [
    say("", [call("agent", { subagent_type: "general-purpose", run_in_background: false, description: "one", prompt: "do one" }, "a1"), call("agent", { subagent_type: "general-purpose", run_in_background: false, description: "two", prompt: "do two" }, "a2"), call("subagent_handback", { message: "x" }, "h0")]),
    say("ok"),
  ];
  let mi = 0;
  const send = async (req) => { if (isSub(req)) return say("finished"); return main[Math.min(mi++, main.length - 1)]; };
  const r = await A.runCoder(base(send, { subagentEnv: { CODER_MAX_SUBAGENTS_TOTAL: "1" } }), opts("go"));
  const ids = ["a1", "a2"].map((c) => (/^finished\n\nagentId: (a[0-9a-f]{16}) /.exec(toolAnswer(r, c)) || [])[1]);
  assert.ok(ids[0] && ids[1] && ids[0] !== ids[1], "two agents, two ids: " + ids);
  assert.doesNotMatch(toolAnswer(r, "a2"), /cap of subagents/);
  assert.match(toolAnswer(r, "h0"), /only a subagent hands back/);
});

test("workflow: the script's passes run in the sandbox (stubbed in-process here); agent() calls run as subagents, parallel() side by side within the cap, schema answers parsed; resumeFromRunId reuses done calls", async () => {
  const script = `export const meta = { name: 'review', description: 'review files' }
phase('Review')
const found = await parallel(args.files.map((f) => () => agent('review ' + f, { label: f, schema: { type: 'object', required: ['ok'] } })))
log('reviewed ' + found.length)
return { found }`;
  const prompts = [];
  let mi = 0;
  // (A workflow runs in the background, as Claude Code's: the call answers at once, and its result is a task notification.)
  const main = [say("", [call("workflow", { script, args: { files: ["a.js", "b.js", "c.js", "d.js"] } }, "w1")]), say("Launched."), say("", [call("workflow", { resumeFromRunId: "wf_1" }, "w2")]), say("Launched again."), say("ok")];
  let live = 0, peak = 0;
  const send = async (req) => {
    if (isSub(req)) {
      live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live--;
      const t = userText(req); prompts.push(t);
      return say("", [call("subagent_handback", { message: "```json\n" + JSON.stringify({ ok: !/b\.js/.test(t) }) + "\n```" }, "h")]);
    }
    return main[Math.min(mi++, main.length - 1)];
  };
  const r = await A.runCoder(base(send, { workflowStep: G.workflowStep }), opts("review"));
  assert.match(toolAnswer(r, "w1"), /^Workflow launched in the background\.\ntaskId: wf_1 · taskType: local_workflow · runId: wf_1\nworkflowName: review\nsummary: review files/);
  const w1 = wfResult(r, "wf_1");
  assert.match(w1, /^workflow “review” · runId wf_1 · 4 agents run/);
  assert.match(w1, /## Review\nreviewed 4/);
  assert.deepEqual(JSON.parse(w1.split("result:\n")[1]), { found: [{ ok: true }, { ok: false }, { ok: true }, { ok: true }] });
  assert.ok(peak <= 3, "at most 3 at once, was " + peak);
  assert.equal(prompts.length, 4, "the resumed run reused all four");
  assert.match(wfResult(r, "wf_2"), /runId wf_2 · 0 agents run/);
  assert.match(prompts[0], /JSON Schema/);
});

test("workflow scripts: meta is required; Date.now and Math.random throw; a failing script's error comes back", async () => {
  assert.match((await G.workflowStep({ script: "return 1" })).error, /must begin with export const meta/);
  const m = "export const meta = { name: 'x', description: 'y' }\n";
  assert.deepEqual((await G.workflowStep({ script: m + "return args.n + 1", args: { n: 1 } })).result, 2);
  assert.match((await G.workflowStep({ script: m + "return Date.now()" })).error, /Date\.now\(\) is not available/);
  assert.match((await G.workflowStep({ script: m + "return Math.random()" })).error, /Math\.random\(\) is not available/);
  const p = await G.workflowStep({ script: m + "const a = await agent('x'); return a" });
  assert.equal(p.status, "pending");
  assert.equal(p.pending.length, 1);
  assert.equal((await G.workflowStep({ script: m + "const a = await agent('x'); return a", done: [[p.pending[0].key, { ok: "hi" }]] })).result, "hi");
  assert.match(String(G.splitScript("export const meta = { name: foo(), description: 'y' }").error), /literal/);
});
