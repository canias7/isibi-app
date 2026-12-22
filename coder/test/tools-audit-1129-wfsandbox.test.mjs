// THE WORKFLOW SANDBOX AND RESUME AGAINST CLAUDE CODE'S DOCS (2026-11-29, code.claude.com/docs/en/workflows): the script can
// reach no host object ("No direct filesystem or shell access from the workflow itself"), so no constructor trick gives it the
// worker's process or require; a resumed run replays only the unchanged prefix of completed agents, in start order, and the
// first failed, stopped or changed agent and every agent after it run again; the tool's description says agent() throws when
// awaited directly. The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";

const G = await import("../container/coder-agents.mjs");
const META = "export const meta = { name: 'w', description: 'd' }\n";
const key = (p, n = 0) => JSON.stringify([p, null, ""]) + "#" + n;

const ESCAPES = [
  "__log.constructor('return process')()",
  "__agent.constructor('return process')()",
  "__phase.constructor('return process')()",
  "log.constructor('return process')()",
  "agent.constructor('return process')()",
  "phase.constructor('return process')()",
  "parallel.constructor('return process')()",
  "this.constructor.constructor('return process')()",
  "globalThis.constructor.constructor('return process')()",
  "(() => {}).constructor('return process')()",
  "Object.getPrototypeOf(async () => {}).constructor('return process')()",
  "agent('x').constructor.constructor('return process')()",
  "(() => { try { null.f(); } catch (e) { return e.constructor.constructor('return process')(); } })()",
  "(() => { try { __log(Symbol()); } catch (e) { return e.constructor.constructor('return process')(); } })()",
  "(() => { try { agent({ toString() { throw 1; } }); } catch (e) { return e; } })()",
  "Object.getPrototypeOf(globalThis)",
  "eval('process')",
  "typeof require === 'function' ? require('fs') : null",
  "typeof process === 'object' ? process : null",
];

test("no constructor or error trick reaches the worker's process or require", async () => {
  for (const ex of ESCAPES) {
    const script = META + "let got; try { got = " + ex + "; } catch (e) { got = { threw: String(e && e.message) }; }\n"
      + "const p = got && typeof got === 'object' ? got : null;\n"
      + "return { proc: !!(p && (p.pid || p.mainModule || p.binding || (p.versions && p.versions.node))), req: !!(p && typeof p.readFileSync === 'function') };";
    const r = await G.workflowStep({ script, done: [] });
    assert.notEqual(r.status, "pending", ex);
    if (r.status === "done") assert.deepEqual(r.result, { proc: false, req: false }, ex);
    else assert.equal(r.status, "error", ex);
  }
  // A failed agent's error object, caught, is the sandbox's own.
  const r = await G.workflowStep({ script: META + "try { await agent('x'); } catch (e) { let p = null; try { p = e.constructor.constructor('return process')(); } catch { } return { proc: !!(p && p.pid), mine: e instanceof Error }; }", done: [[key("x"), { error: "boom" }]] });
  assert.deepEqual([r.status, r.result], ["done", { proc: false, mine: true }]);
  // The bridge names no longer exist at all.
  const g = await G.workflowStep({ script: META + "return [typeof __agent, typeof __log, typeof __phase, typeof process, typeof require];", done: [] });
  assert.deepEqual(g.result, ["undefined", "undefined", "undefined", "undefined", "undefined"]);
});

test("tampering with the sandbox's own builtins doesn't break the host's read of the pass", async () => {
  const r = await G.workflowStep({ script: META + "JSON.stringify = () => ({ evil: true }); Promise.prototype.then = function () { return this; }; log('hi'); return 1;", done: [] });
  assert.equal(r.status === "done" || r.status === "error", true);
  const r2 = await G.workflowStep({ script: META + "log('a'); phase('P'); return await agent('x');", done: [[key("x"), { ok: "hi" }]] });
  assert.deepEqual([r2.status, r2.result, r2.logs], ["done", "hi", ["a", "## P"]]);
});

test("replay is positional: an unchanged prefix is reused; the first changed agent and all after it are pending again", async () => {
  const replay = [[key("a"), { ok: "A" }], [key("b"), { ok: "B" }], [key("c"), { ok: "C" }]];
  // Same script: all three replay.
  const same = await G.workflowStep({ script: META + "const a = await agent('a'); const b = await agent('b'); const c = await agent('c'); return [a, b, c];", done: [], replay });
  assert.deepEqual([same.status, same.result, same.replayed], ["done", ["A", "B", "C"], 3]);
  // b's prompt changed: a replays; b2 and c (which completed before) run again.
  const p1 = await G.workflowStep({ script: META + "await agent('a'); await agent('b2'); return await agent('c');", done: [], replay });
  assert.deepEqual([p1.status, p1.pending.map((p) => p.key), p1.replayed], ["pending", [key("b2")], 1]);
  const p2 = await G.workflowStep({ script: META + "await agent('a'); await agent('b2'); return await agent('c');", done: [[key("b2"), { ok: "B2" }]], replay });
  assert.deepEqual(p2.pending.map((p) => p.key), [key("c")]);
});

test("a run's saved record keeps its agents in the order they started, the failed one in its place", async () => {
  const replayOf = (record) => G.settledInOrder(record);
  // A record as a run leaves it: a done, b failed, c done (started after b).
  const rec = { done: new Map([[key("a"), { ok: "A" }], [key("c"), { ok: "C" }], [key("b"), { error: "b broke" }]]), order: [key("a"), key("b"), key("c")], replay: [], replayed: 0 };
  assert.deepEqual(replayOf(rec).map((x) => x[0]), [key("a"), key("b"), key("c")]);
  const saved = {};
  await G.saveRun({ writeText: async (p, t) => { saved.t = t; return {}; } }, { ...rec, runId: "wf-7", script: META + "1", scriptPath: "", args: null });
  assert.deepEqual(JSON.parse(saved.t).done.map((x) => x[0]), [key("a"), key("b"), key("c")]);
});

test("the workflow tool, end to end: a resumed run reruns the failed agent and reuses the ones that finished, before and after it; a changed one and all after it run", async () => {
  const calls = [], files = new Map();
  let failB = true;
  const k = {
    reply: () => {}, emit: () => {}, runs: new Map(), bg: new Map(), isSub: false, depth: 0, env: {}, chat: {},
    readText: async (p) => (files.has(p) ? { text: files.get(p) } : { error: "missing" }), writeText: async (p, t) => { files.set(p, t); return {}; },
    step: G.workflowStep, budget: { take: () => true, run: (f) => f(), caps: { total: 10 } },
    startSub: async ({ prompt }) => { const p = prompt.split("\n")[0]; calls.push(p); return p === "b" && failB ? { status: "error", messages: [], usage: [] } : { status: "done", messages: [{ role: "assistant", content: p.toUpperCase() }], usage: [] }; },
  };
  const go = async (id, args) => { await G.agentToolCall({ id, name: "workflow", args }, k); const b = [...k.bg.values()].at(-1); await b.promise; return b; };
  const script = META + "const a = await agent('a'); let b; try { b = await agent('b'); } catch (e) { b = 'failed'; } const c = await agent('c'); return [a, b, c];";
  const first = await go("w1", { script });
  assert.deepEqual(calls, ["a", "b", "c"]);
  // Resume with b fixed: only b (failed) runs again; a and c, which finished, return their saved results (HL4, 2026-12-21,
  // Claude Code 2.1.353: "a resumed one no longer reruns agents that had finished out of order"; c ran again before).
  failB = false; calls.length = 0;
  const second = await go("w2", { resumeFromRunId: first.entry.id });
  assert.deepEqual(calls, ["b"]);
  assert.match(second.out.text, /"A",\s*"B",\s*"C"/);
  // Resumed again unchanged: everything replays, nothing runs.
  calls.length = 0;
  const third = await go("w3", { resumeFromRunId: second.entry.id });
  assert.deepEqual(calls, []);
  assert.match(third.out.text, /"A",\s*"B",\s*"C"/);
  // The first prompt edited: every agent runs again, even ones that completed.
  calls.length = 0;
  await go("w4", { resumeFromRunId: third.entry.id, script: script.replace("agent('a')", "agent('a2')") });
  assert.deepEqual(calls, ["a2", "b", "c"]);
});

test("the Workflow tool's description says agent() throws when awaited directly, as the docs do", () => {
  const d = G.WORKFLOW_TOOL.function.description;
  assert.doesNotMatch(d, /gives null when the agent failed, its answer didn't match the schema/);
  assert.match(d, /Awaited directly, it throws when the agent fails or its answer still doesn't match the schema/);
  assert.match(d, /every agent that completed returns its saved result, whatever order the agents finished in; one that failed, was stopped or hadn't finished runs again; from the first agent whose prompt or options changed, it and every agent after it run again/);
});
