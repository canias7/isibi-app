// THE WORKFLOW RUNTIME AGAINST CLAUDE CODE'S DOCS (2026-11-29, code.claude.com/docs/en/workflows): a runaway script (an
// endless loop after an await) is ended in its own thread and the rest goes on; a schema-bound agent() gets up to five tries,
// then fails with the last validation failure; a self-contradicting schema fails before any subagent starts; the full schema
// is checked, nested; custom and plugin agent types are found as the agent tool finds them; stallMs restarts a silent agent.
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";

const G = await import("../container/coder-agents.mjs");
const META = "export const meta = { name: 'w', description: 'd' }\n";

test("an endless loop after an await on a cached agent() result is stopped with a clear error, and the next pass still runs", { timeout: 20_000 }, async () => {
  const key = JSON.stringify(["x", null, ""]) + "#0";
  const t0 = Date.now();
  const r = await G.workflowStep({ script: META + "await agent('x'); while (true) {}", done: [[key, { ok: "hi" }]] }, { timeoutMs: 500 });
  assert.equal(r.status, "error");
  assert.match(r.error, /ran for more than 0\.5 seconds .*endless loop/);
  assert.ok(Date.now() - t0 < 15_000);
  // A plain microtask loop too, with no agent at all.
  const r2 = await G.workflowStep({ script: META + "await null; for (;;) {}", done: [] }, { timeoutMs: 300 });
  assert.equal(r2.status, "error");
  const ok = await G.workflowStep({ script: META + "return 1 + 1;", done: [] });
  assert.deepEqual([ok.status, ok.result], ["done", 2]);
});

test("a schema contradiction is caught before the subagent starts; the full schema is checked, nested", async () => {
  const bad = { type: "object", properties: { a: { type: "string" } }, required: ["a", "b"], additionalProperties: false };
  assert.match(G.schemaContradiction(bad), /requires the key “b”, but its additionalProperties: false rules that key out/);
  assert.match(G.schemaContradiction({ type: "object", properties: { x: bad } }), /→ x requires the key “b”/);
  assert.equal(G.schemaContradiction({ type: "object", properties: { a: {} }, required: ["a"], additionalProperties: false }), "");
  const r = await G.workflowStep({ script: META + "return await agent('x', { schema: " + JSON.stringify(bad) + " });", done: [] });
  assert.equal(r.status, "error"); assert.match(r.error, /contradicts itself, so the subagent never started/);
  const S = { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { v: { type: "string", enum: ["a", "b"] }, n: { type: "integer" } }, required: ["v"], additionalProperties: false } } }, required: ["items"] };
  assert.equal(G.schemaAnswer('{"items":[{"v":"a","n":2}]}', S).value.items[0].n, 2);
  assert.match(G.schemaAnswer('{"items":[{"v":"c"}]}', S).error, /items\[0\]\.v should be one of "a", "b"/);
  assert.match(G.schemaAnswer('{"items":[{"v":"a","n":1.5}]}', S).error, /items\[0\]\.n should be integer/);
  assert.match(G.schemaAnswer('{"items":[{"v":"a","z":1}]}', S).error, /has the key z, which the schema doesn't allow/);
  assert.match(G.schemaAnswer('{"items":[{}]}', S).error, /missing the required key v/);
  assert.match(G.schemaAnswer('{"items":"no"}', S).error, /should be array/);
});

const kOf = (startSub, extra = {}) => {
  const replies = [];
  return { replies, k: { reply: (t) => replies.push(t), emit: () => {}, runs: new Map(), isSub: false, readText: async () => ({ error: "missing" }), writeText: async () => ({}), step: G.workflowStep, budget: { take: () => true, run: (f) => f(), caps: { total: 10 } }, startSub, stopped: async () => false, ...extra } };
};
const doneRun = (text) => ({ status: "done", messages: [{ role: "assistant", content: text }], usage: [] });

test("a schema-bound agent() is told what failed and tries again, up to five tries; then the call fails with the last failure", async () => {
  const S = JSON.stringify({ type: "object", properties: { n: { type: "integer" } }, required: ["n"] });
  let calls = [];
  const { k, replies } = kOf(async (o) => { calls.push(o.prompt); return doneRun(calls.length < 3 ? '{"n":"x"}' : '{"n":7}'); });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: META + "return await agent('give n', { schema: " + S + " });" } }, k);
  assert.match(replies.at(-1), /result:\n\{\n  "n": 7\n\}/);
  assert.equal(calls.length, 3);
  assert.match(calls[1], /didn't match the JSON Schema: the answer\.n should be integer, not string/);
  calls = [];
  const b = kOf(async (o) => { calls.push(o.prompt); return doneRun('{"m":1}'); });
  await G.agentToolCall({ id: "w2", name: "workflow", args: { script: META + "return await agent('give n', { schema: " + S + " });" } }, b.k);
  assert.equal(calls.length, 5);
  assert.match(b.replies.at(-1), /^error: .*\n[\s\S]*failed schema validation after 5 attempts; the last failure: the answer is missing the required key n/);
  // Inside parallel() the run carries on with null in its place.
  calls = [];
  const c = kOf(async (o) => { calls.push(o.prompt); return doneRun('{"m":1}'); }, { env: { MAX_STRUCTURED_OUTPUT_RETRIES: "2" } });
  await G.agentToolCall({ id: "w3", name: "workflow", args: { script: META + "return await parallel([() => agent('a', { schema: " + S + " })]);" } }, c.k);
  assert.equal(calls.length, 2);
  assert.match(c.replies.at(-1), /result:\n\[\n  null\n\]/);
});

test("agent({ subagent_type }) finds a custom or plugin agent as the agent tool does; an unknown one fails the call", async () => {
  const seen = [];
  const defs = [{ name: "reviewer", description: "reviews", prompt: "You review code.", tools: ["read"], disallowedTools: [] }];
  const { k, replies } = kOf(async (o) => { seen.push(o); return doneRun("ok"); }, { customAgents: async () => defs, pluginAgents: [{ name: "acme:helper", description: "h", prompt: "Plugin helper.", disallowedTools: [] }] });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: META + "const a = await agent('x', { subagent_type: 'reviewer' }); const b = await agent('y', { subagent_type: 'acme:helper' }); return [a, b];" } }, k);
  assert.doesNotMatch(replies.at(-1), /^error/);
  assert.equal(seen[0].def.name, "reviewer"); assert.match(seen[0].system, /^You review code\./); assert.deepEqual(seen[0].toolNames, ["read"]);
  assert.match(seen[1].system, /^Plugin helper\./);
  await G.agentToolCall({ id: "w2", name: "workflow", args: { script: META + "return await agent('x', { subagent_type: 'nobody' });" } }, k);
  assert.match(replies.at(-1), /Agent type 'nobody' not found\. Available agents: .*reviewer/);
});

test("agent(prompt, { stallMs }) restarts an agent that goes silent, and fails after six silent attempts", { timeout: 20_000 }, async () => {
  let n = 0;
  const notes = [];
  const { k, replies } = kOf(async () => { n++; if (n < 3) return new Promise(() => {}); return doneRun("back"); }, { emit: (e) => { if (e.type === "note" && e.wfView) for (const a of e.wfView.agents) if (a.retry) notes.push(a.label + " (retry " + a.retry + ")"); } });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: META + "return await agent('x', { stallMs: 100 });" } }, k);
  assert.equal(n, 3);
  assert.match(replies.at(-1), /result:\n"back"/);
  // (Now the chat's workflow block: the agent's row gains "(retry 1)", 2026-11-30.)
  assert.ok(notes.some((t) => /\(retry 1\)/.test(t)));
  n = 0;
  const b = kOf(async () => { n++; return new Promise(() => {}); });
  await G.agentToolCall({ id: "w2", name: "workflow", args: { script: META + "return await agent('x', { stallMs: 60 });" } }, b.k);
  assert.equal(n, 6);
  assert.match(b.replies.at(-1), /agent stalled on all 6 attempts/);
  assert.equal(G.stallMsOf(0, { CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS: "1800000" }), 1_800_000);
  assert.equal(G.stallMsOf(undefined, {}), G.STALL_MS);
});
