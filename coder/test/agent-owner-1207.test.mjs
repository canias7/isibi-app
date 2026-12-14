// THE AGENT TOOL, THE OWNER'S ITEM-BY-ITEM REVIEW (2026-12-07): type names matched without case or separators; a missing
// subagent_type runs general-purpose, as in the reference (CODER_SUBAGENT_TYPE_STRICT=1 refuses it); every background helper stopped after
// 10 minutes with no progress; no cap on helpers in all; a helper's edits are not in the chat's rewind checkpoints; the commit
// credit line names the model. The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const M = await import("../container/coder-model.mjs");
const S = await import("../container/server.mjs");

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ROOT = "/data/coder/projects/owner1207";
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
const sysOf = (req) => String(((req.messages || []).find((m) => m.role === "system") || {}).content || "");
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "owner1207", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
const opts = (text) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] } });
// (A handed-back report arrives as its own message after the call's result, 2026-12-09: put back in place of the note.)
const handedIn = (msgs, at, t) => { const id = (/agentId: (\S+)/.exec(t) || [])[1]; if (!id || !t.startsWith("The subagent delivered its report through SubagentHandback.")) return t; const h = msgs.slice(at + 1).find((m) => m.role === "user" && typeof m.content === "string" && m.content.startsWith("A report from the agent ") && m.content.split("\n")[0].includes("(" + id + ")")); return h ? t.replace(/^[^\n]*/, h.content.replace(/^[^\n]*\n/, "").replace(/^\[Subagent hand-back\][^\n]*\n/, "").replace(/^  /gm, "")) : t; };
const toolAnswer = (r, id) => { const at = r.messages.findIndex((m) => m.role === "tool" && m.tool_call_id === id); return handedIn(r.messages, at, String((r.messages[at] || {}).content || "").replace(/^\[Subagent hand-back\][^\n]*\n/, "").replace(/^  /gm, "")); };
const reviewer = () => G.parseAgentFile("---\nname: code-reviewer\ndescription: Reviews code\ntools: Read, Grep\n---\nYou review code.\n", ".coder/agents/code-reviewer.md").def;

/** One main turn that makes the given agent calls, then answers; helpers answer "done <their system's first words>". */
async function oneTurn(calls, extra = {}) {
  let mi = 0;
  const subs = [];
  const send = async (req) => {
    if (isSub(req) || sysOf(req).includes("You review code.")) { subs.push(sysOf(req)); return say("", [call("subagent_handback", { message: "finished" }, "hb" + subs.length)]); }
    return mi++ === 0 ? say("", calls) : say("ok");
  };
  const r = await A.runCoder(base(send, extra), opts("go"));
  return { r, subs };
}

// ── 1 ── (row 81)
test("O1 the type is matched without case, spaces, dashes or underscores; an exact name wins; two equal matches are refused, naming both", async () => {
  assert.deepEqual(G.matchAgentType("Code Reviewer", ["general-purpose", "code-reviewer"]), { type: "code-reviewer" });
  assert.deepEqual(G.matchAgentType("code_reviewer", ["code-reviewer"]), { type: "code-reviewer" });
  assert.deepEqual(G.matchAgentType("CodeReviewer", ["code-reviewer"]), { type: "code-reviewer" });
  assert.deepEqual(G.matchAgentType("explore", ["general-purpose", "Explore", "Plan"]), { type: "Explore" });
  assert.deepEqual(G.matchAgentType("General Purpose", ["general-purpose"]), { type: "general-purpose" });
  assert.deepEqual(G.matchAgentType("code_reviewer", ["code-reviewer", "code_reviewer"]), { type: "code_reviewer" }, "exact wins");
  assert.match(G.matchAgentType("Code Reviewer", ["code-reviewer", "code_reviewer"]).error, /ambiguous: it matches code-reviewer, code_reviewer/);
  assert.deepEqual(G.matchAgentType("nobody", ["code-reviewer"]), { type: "nobody" });
  // Live loop: "Code Reviewer" starts the code-reviewer agent; an ambiguous one is the tool's error.
  const { r, subs } = await oneTurn([call("agent", { description: "review", prompt: "review it", subagent_type: "Code Reviewer", run_in_background: false }, "a1")], { customAgents: async () => [reviewer()] });
  assert.match(toolAnswer(r, "a1"), /finished[\s\S]*agentId: a[0-9a-f]{16} · completed/);
  assert.ok(subs.some((s) => s.includes("You review code.")), "the custom agent's own instructions");
  const two = { ...reviewer(), name: "code_reviewer" };
  const amb = await oneTurn([call("agent", { description: "review", prompt: "review it", subagent_type: "CodeReviewer", run_in_background: false }, "a1")], { customAgents: async () => [reviewer(), two] });
  assert.match(toolAnswer(amb.r, "a1"), /^error: Agent type 'CodeReviewer' is ambiguous/);
  assert.equal(amb.subs.length, 0);
});

// ── 2 ── (row 5)
test("O2 a missing subagent_type runs general-purpose, as in the reference; CODER_SUBAGENT_TYPE_STRICT=1 refuses it, naming the agents", async () => {
  const no = await oneTurn([call("agent", { description: "x", prompt: "do x", run_in_background: false }, "a1")]);
  assert.match(toolAnswer(no.r, "a1"), /finished[\s\S]*agentId: a[0-9a-f]{16} · completed/);
  assert.equal(no.subs.length, 1, "general-purpose started");
  const empty = await oneTurn([call("agent", { description: "x", prompt: "do x", subagent_type: " ", run_in_background: false }, "a1")]);
  assert.equal(empty.subs.length, 1);
  const strict = await oneTurn([call("agent", { description: "x", prompt: "do x", run_in_background: false }, "a1")], { spawnEnv: { CODER_SUBAGENT_TYPE_STRICT: "1" } });
  assert.match(toolAnswer(strict.r, "a1"), /^error: subagent_type is required\. Available agents: general-purpose, Explore, Plan/);
  assert.equal(strict.subs.length, 0, "nothing started");
  assert.equal(G.TYPE_STRICT_VAR, "CODER_SUBAGENT_TYPE_STRICT");
  assert.equal(G.TYPE_FALLBACK_VAR, undefined, "the old switch is gone");
  assert.doesNotMatch(G.AGENT_TOOL.function.parameters.properties.subagent_type.description, /\(required\)/);
  assert.match(G.AGENT_TOOL.function.parameters.properties.subagent_type.description, /left out, the general-purpose agent runs/);
  assert.match(G.noGeneralNote(["Explore"]), /^error: subagent_type is required: the general-purpose agent is not available in this session\. Available agents: Explore$/);
});

// ── 3 ── (row 69)
test("O3 a background helper with no progress for the stall time is stopped and the chat told; a slow tool call isn't a stall; the setting's name", async () => {
  assert.equal(G.STALL_VAR, "CODER_ASYNC_AGENT_STALL_TIMEOUT_MS");
  assert.equal(G.stallMsOf(0, {}), 600_000, "10 minutes by default");
  assert.equal(G.stallMsOf(0, { CODER_ASYNC_AGENT_STALL_TIMEOUT_MS: "1200", CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS: "900" }), 1200, "Coder's name wins");
  assert.equal(G.stallMsOf(0, { CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS: "900" }), 900);
  assert.match(G.stallReport(600_000), /^Agent stalled: no progress for 10 minutes, so Coder stopped it \(CODER_ASYNC_AGENT_STALL_TIMEOUT_MS changes the time\)/);
  // A helper whose model never answers: stopped after 300 ms, not left hanging.
  let mi = 0, release = () => {};
  const hang = new Promise((ok) => { release = ok; });
  const send = async (req) => {
    if (isSub(req)) { await hang; return say("too late"); }
    return mi++ === 0 ? say("", [call("agent", { description: "slow one", prompt: "do it", subagent_type: "general-purpose", run_in_background: true }, "a1")]) : say("ok");
  };
  const t0 = Date.now();
  const r = await A.runCoder(base(send, { spawnEnv: { CODER_ASYNC_AGENT_STALL_TIMEOUT_MS: "300" } }), opts("go"));
  release();
  const all = r.messages.map((m) => String(m.content || "")).join("\n");
  assert.match(all, /Agent stalled: no progress for 0 s|Agent stalled: no progress for/);
  assert.match(all, /failed \(stalled\)/);
  assert.ok(Date.now() - t0 < 20_000);
  // A helper on a foreground run is not watched (its chat is waiting on it), and one whose tool call is slow isn't stalled.
  let mj = 0, subN = 0;
  const send2 = async (req) => {
    if (isSub(req)) { subN++; return subN === 1 ? say("", [call("bash", { command: "sleep 1" }, "b1")]) : say("finished"); }
    return mj++ === 0 ? say("", [call("agent", { description: "slow tool", prompt: "do it", subagent_type: "general-purpose", run_in_background: true }, "a1")]) : say("ok");
  };
  const slowExec = async () => { await new Promise((ok) => setTimeout(ok, 700)); return { code: 0, output: "" }; };
  const r2 = await A.runCoder(base(send2, { exec: slowExec, spawnEnv: { CODER_ASYNC_AGENT_STALL_TIMEOUT_MS: "300" } }), opts("go"));
  const all2 = r2.messages.map((m) => String(m.content || "")).join("\n");
  assert.doesNotMatch(all2, /Agent stalled/);
  assert.match(all2, /finished/);
});

// ── 4 ── (row 80)
test("O4 no cap on helpers in all: 12 in one message all start; only the 20-at-once cap stays", async () => {
  const calls = Array.from({ length: 12 }, (_, i) => call("agent", { description: "unit " + i, prompt: "do " + i, subagent_type: "general-purpose", run_in_background: false }, "a" + i));
  const { r, subs } = await oneTurn(calls);
  assert.equal(subs.length, 12);
  for (let i = 0; i < 12; i++) assert.match(toolAnswer(r, "a" + i), /finished[\s\S]*completed/);
  assert.deepEqual(G.subagentCaps({ CODER_MAX_SUBAGENTS_TOTAL: "3" }), { atOnce: 20, total: Infinity });
});

// ── 5 ── (row 93)
test("O5 rewind: a helper's edits are not snapshotted into the chat's checkpoints; the chat's own edits still are; a foreground forked skill's are", async () => {
  const snapped = [];
  const beforeEdit = (rel) => { snapped.push(rel); return true; };
  let mi = 0;
  const send = async (req) => {
    if (isSub(req)) return req.messages.some((m) => m.role === "tool") ? say("done") : say("", [call("write", { path: "helper.txt", content: "h\n" }, "w2")]);
    if (mi++ === 0) return say("", [call("write", { path: "main.txt", content: "m\n" }, "w1"), call("agent", { description: "write", prompt: "write helper.txt", subagent_type: "general-purpose", run_in_background: false }, "a1")]);
    return say("ok");
  };
  await A.runCoder(base(send, { beforeEdit }), opts("go"));
  assert.ok(snapped.includes("main.txt"), "the chat's own edit is snapshotted: " + JSON.stringify(snapped));
  assert.ok(!snapped.includes("helper.txt"), "the helper's is not: " + JSON.stringify(snapped));
  // A forked skill run in the foreground (its call id ends in -fork) edits during the chat's own turn: kept.
  snapped.length = 0; mi = 0;
  const send2 = async (req) => {
    if (isSub(req)) return req.messages.some((m) => m.role === "tool") ? say("done") : say("", [call("write", { path: "fork.txt", content: "f\n" }, "w3")]);
    if (mi++ === 0) return say("", [call("agent", { description: "general-purpose: sk", prompt: "skill body", subagent_type: "general-purpose", run_in_background: false }, "s1-fork")]);
    return say("ok");
  };
  await A.runCoder(base(send2, { beforeEdit }), opts("go"));
  assert.ok(snapped.includes("fork.txt"), JSON.stringify(snapped));
});

// ── 6 ── (row 103)
test("O6 the commit credit names the model that ran: Coder (Grok 4.7); a helper's prompt names its own model; the owner's own text stays", () => {
  assert.equal(M.coAuthorLine("grok-4.7"), "Co-Authored-By: Coder (Grok 4.7) <coder@gofarther.dev>");
  assert.equal(M.coAuthorLine(""), "Co-Authored-By: Coder <coder@gofarther.dev>");
  assert.equal(M.coAuthorLine("grok-9-test"), "Co-Authored-By: Coder (grok-9-test) <coder@gofarther.dev>");
  const link = "https://gofarther.dev/?chat=abc123";
  assert.equal(S.localCredit("", null, "grok-4.7").commit, "Co-Authored-By: Coder (Grok 4.7) <coder@gofarther.dev>");
  const told = A.localGitRecipes(S.localCredit("", null, "grok-4.7"), "grok-9-test");
  assert.match(told, /exactly as written:\nCo-Authored-By: Coder \(grok-9-test\) <coder@gofarther\.dev>/, "a helper on another model names its own");
  const own = S.localCredit("", S.attributionFrom({ attribution: { commit: "Co-Authored-By: Bot <bot@x.dev>" } }), "grok-4.7");
  assert.match(A.localGitRecipes(own, "grok-9-test"), /exactly as written:\nCo-Authored-By: Bot <bot@x\.dev>/);
  assert.equal(S.localCredit(link, S.attributionFrom({ attribution: false }), "grok-4.7").commit, "");
  assert.match(A.localSystem("base", { platform: "darwin", folder: "/p", git: true, credit: S.localCredit("", null, "grok-4.7") }, "grok-4.7"), /Co-Authored-By: Coder \(Grok 4\.7\) <coder@gofarther\.dev>/);
});
