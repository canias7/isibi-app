// TOO MANY HELPERS AT ONCE: THE EXTRA ONE IS REFUSED, NOT QUEUED (the owner 2026-12-14: "No, refuse it. It's better.").
// Claude Code's sub-agents docs, "Concurrent subagent limit": "By default, at least 20 subagents can run at once in a
// session. At the limit, spawning another with the Agent tool fails with `Concurrent subagent limit reached`, and the error
// tells Claude not to retry. Spawning succeeds again when the running count drops below the limit." "An in-session fork you
// start with /subtask takes a slot while it runs and is never blocked by the limit." "Resuming a subagent that already
// finished takes a fresh slot without checking the limit, so resumes can push the running count past it." "Agents that
// other features run, such as workflow agents and agent team teammates, follow their own limits instead."
//   AL1  the real local runner, a scripted model: at the limit the extra agent call of one message gets the refusal as its
//        result, shows no helper on the page, and never starts later; once one finishes a NEW call starts;
//   AL2  helpers Coder waits for (foreground) count the same;
//   AL3  a helper's own helpers (nested) count toward the same limit, and the helper is the one told;
//   AL4  a resumed helper (send_message) takes a slot without being refused; the next new one is refused;
//   AL5  the default is 20: 20 run, the 21st is refused; the tool's own words and list_agents promise no queue;
//   AL6  the owner's /subtask fork and a skill's own fork are not refused; a fork Coder starts itself is;
//   AL7  a workflow's agent() calls are unchanged: over their own limit they wait their turn and all run.
// No model call anywhere: the "model" is a local stub on 127.0.0.1.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as G from "../container/coder-agents.mjs";
import * as RUN from "../container/coder-local.mjs";

process.env.CODER_LOCAL_TEST = "1";
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f, ms = 15_000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(20); } return false; };
const tmp = (x) => mkdtempSync(join(tmpdir(), "al-" + x + "-"));
const REFUSED = /^error: Concurrent subagent limit reached: /;
const bgAgent = (h, more = {}) => ({ name: "agent", args: { description: "helper " + h, prompt: "[[H:" + h + "]] do it", subagent_type: "general-purpose", run_in_background: true, ...more } });

/**
 * The real runner with a scripted model. `main` is the chat's rounds and `helpers[name]` a helper's (its task holds
 * "[[H:name]]"): each round is { gate?, calls? | text? }; a gate holds the answer until the test opens it. A helper with no
 * script answers "<name> finished" once its own gate (its name) is opened.
 */
async function rig({ limit, main, helpers = {} }) {
  const old = process.env.CODER_MAX_CONCURRENT_SUBAGENTS;
  process.env.CODER_MAX_CONCURRENT_SUBAGENTS = String(limit);
  const gates = {};
  const gate = (n) => gates[n] || (gates[n] = (() => { let open; const p = new Promise((ok) => { open = ok; }); return { p, open }; })());
  const words = (t) => ({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: t }] }], usage: {} });
  const seen = [], bodies = { main: [] }, at = { main: 0 };
  let callN = 0;
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", async () => {
      const json = (j) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
      let j = null;
      try { j = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { j = null; }
      if (req.url !== "/api/coder/model" || !j || !Array.isArray(j.tools) || !j.tools.length) return json(words("READER"));
      const s = JSON.stringify(j.input || "");
      const m = /\[\[H:(\w+)\]\]/.exec(s);
      const who = s.includes("MAIN-GO") ? "main" : m ? m[1] : "?";
      if (who !== "main") seen.push(who);
      (bodies[who] || (bodies[who] = [])).push(j);
      const script = who === "main" ? main : helpers[who];
      if (!script) { await gate(who).p; return json(words(who + " finished")); }
      const r = script[at[who] = (at[who] || 0)]; at[who]++;
      if (!r) return json(words("Done."));
      if (r.gate) await gate(r.gate).p;
      if (r.text !== undefined) return json(words(r.text));
      json({ output: (typeof r.calls === "function" ? r.calls() : r.calls).map((c) => ({ type: "function_call", call_id: who + "-c" + (++callN), name: c.name, arguments: JSON.stringify(c.args) })), usage: {} });
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const CHAT = "limit" + Math.random().toString(36).slice(2, 8);
  const model = { url: "http://127.0.0.1:" + srv.address().port + "/api/coder/model", token: "t", proof: "p", desktop: "d".repeat(8), chat: CHAT };
  const r = await RUN.makeLocalRunner({ folder: tmp("f"), home: tmp("h"), login: {}, chat: CHAT, model, memRoot: tmp("m"), gitRoot: tmp("g"), bgRoot: tmp("b"), env: { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  await r.call("POST", "/turn", { project: CHAT, text: "MAIN-GO", messages: [], mode: "bypassPermissions", allowBypass: true, rules: { allow: [] } });
  const state = async () => (await r.call("GET", "/state?project=" + CHAT + "&since=0")).body;
  /** The results the model was given, by call, in the order the calls were made: [{ name, args, output }]. */
  const results = (who = "main") => {
    const calls = [], out = new Map();
    for (const b of bodies[who] || []) for (const m of b.input || []) {
      if (m && m.type === "function_call" && !calls.some((c) => c.id === m.call_id)) calls.push({ id: m.call_id, name: m.name, args: JSON.parse(m.arguments || "{}") });
      if (m && m.type === "function_call_output") out.set(m.call_id, typeof m.output === "string" ? m.output : JSON.stringify(m.output));
    }
    return calls.map((c) => ({ ...c, output: out.has(c.id) ? out.get(c.id) : null }));
  };
  const close = async () => {
    for (const g of Object.values(gates)) g.open();
    for (const n of ["H1", "H2", "H3", "H4", "H5", "F1", "F2", "F3", "P", "N1", "N2", "B"]) gate(n).open();
    await until(async () => !!(await state()).result, 20_000);
    await Promise.resolve(r.close()).catch(() => {});
    srv.close();
    if (old === undefined) delete process.env.CODER_MAX_CONCURRENT_SUBAGENTS; else process.env.CODER_MAX_CONCURRENT_SUBAGENTS = old;
  };
  return { gate, seen, at, state, results, close };
}
const count = (list, x) => list.filter((y) => y === x).length;
const helperRows = async (R) => ((await R.state()).events || []).filter((e) => e && e.type === "agent").map((e) => e.description);

test("AL1 at the limit the extra agent call is refused with the words, shows no helper, and never starts on its own; after one finishes a NEW call starts", async () => {
  const R = await rig({ limit: 2, main: [
    { calls: [bgAgent("H1"), bgAgent("H2"), bgAgent("H3")] },
    { gate: "main2", calls: [{ name: "list_agents", args: {} }] },
    { gate: "main3", calls: [bgAgent("H4")] },
    { gate: "main4", calls: [bgAgent("H5")] },
    { gate: "main5", text: "Done." },
  ] });
  try {
    assert.ok(await until(() => R.at.main >= 2), "the chat got round 1's results");
    const r1 = R.results().slice(0, 3);
    // (Helper ids are random since 2026-12-14, agentid-1214: each is read from its launch, not assumed to be agent-N.)
    const ids = r1.slice(0, 2).map((x) => (/^Async agent launched successfully\.\nagentId: (a[0-9a-f]{16}) /.exec(x.output) || [])[1]);
    assert.ok(ids[0] && ids[1] && ids[0] !== ids[1], "two helpers, two ids: " + ids);
    assert.equal(r1[2].output, G.concurrentLimitNote(2));
    assert.match(r1[2].output, REFUSED);
    assert.match(r1[2].output, /2 subagents are already running in this job, the most that can run at once\. This agent was not started and is not queued: nothing will start it later\. Do not retry this call\. A new agent call can start again once a running agent has finished/);
    assert.doesNotMatch(r1[2].output, /launched|agentId|wait (its|their) turn/);
    assert.ok(await until(() => R.seen.includes("H1") && R.seen.includes("H2")), "the two within the limit run");
    // (What the page and Coder see: two helpers, no third, waiting or otherwise.)
    assert.deepEqual([...new Set(await helperRows(R))].sort(), ["helper H1", "helper H2"]);
    R.gate("main2").open();
    assert.ok(await until(() => R.at.main >= 3));
    const list = R.results()[3].output;
    assert.ok(list.includes("- " + ids[0] + " · general-purpose · running in the background · helper H1\n- " + ids[1] + " · general-purpose · running in the background · helper H2\n\n"), list.slice(0, 300));
    assert.equal(list.split("\n").filter((l) => /^- a[0-9a-f]{16} /.test(l)).length, 2, "two helpers listed, no third");
    assert.doesNotMatch(list, /helper H3|wait their turn/);
    assert.match(list, /Subagents in this job: 2 started, no limit in all \(at most 2 running at once, 2 running now; one more than that is refused, not queued\)\./);
    // (One finishes: its slot is free at once, and the refused one still does not start.)
    R.gate("H1").open();
    assert.ok(await until(async () => ((await R.state()).events || []).some((e) => e && e.type === "agent" && e.agentId === ids[0] && e.status === "done")), "H1 finished");
    await sleep(300);
    assert.equal(R.seen.includes("H3"), false, "the refused helper never ran");
    // (A NEW request now succeeds, and runs.)
    R.gate("main3").open();
    assert.ok(await until(() => R.at.main >= 4));
    const id4 = (/^Async agent launched successfully\.\nagentId: (a[0-9a-f]{16}) /.exec(R.results()[4].output) || [])[1];
    assert.ok(id4 && !ids.includes(id4), "the new helper has its own id: " + id4);
    assert.equal(R.results()[4].args.description, "helper H4");
    assert.ok(await until(() => R.seen.includes("H4")), "the new helper runs");
    // (And the limit holds again: H2 and H4 run, so a fifth is refused.)
    R.gate("main4").open();
    assert.ok(await until(() => R.at.main >= 5));
    assert.match(R.results()[5].output, REFUSED);
  } finally { await R.close(); }
  assert.equal(R.seen.includes("H3"), false, "to the end of the job, the refused helpers never ran");
  assert.equal(R.seen.includes("H5"), false);
  assert.deepEqual([...new Set(await helperRows(R))].sort(), ["helper H1", "helper H2", "helper H4"]);
});

test("AL2 helpers Coder waits for count the same: two run, the third of the same message is refused", async () => {
  const fg = (h) => bgAgent(h, { run_in_background: false });
  const R = await rig({ limit: 2, main: [{ calls: [fg("F1"), fg("F2"), fg("F3")] }, { text: "Done." }] });
  try {
    assert.ok(await until(() => R.seen.includes("F1") && R.seen.includes("F2")));
    await sleep(200);
    assert.equal(R.seen.includes("F3"), false);
    R.gate("F1").open(); R.gate("F2").open();
    assert.ok(await until(() => R.at.main >= 2));
    const out = R.results().map((c) => c.output);
    const f1 = /\n {2}F1 finished\n {2}\n {2}agentId: (a[0-9a-f]{16}) · completed/.exec(out[0]), f2 = /\n {2}F2 finished\n {2}\n {2}agentId: (a[0-9a-f]{16}) · completed/.exec(out[1]);
    assert.ok(f1 && f2 && f1[1] !== f2[1], "each finished under its own id");
    assert.equal(out[2], G.concurrentLimitNote(2));
  } finally { await R.close(); }
  assert.equal(R.seen.includes("F3"), false);
});

test("AL3 a helper's own helpers count toward the same limit: the helper gets the refusal as its tool result", async () => {
  // (B and P hold the job's two slots, so P's own helper is one too many, whoever asks for it.)
  const R = await rig({ limit: 2, main: [{ calls: [bgAgent("B"), bgAgent("P")] }, { gate: "mainEnd", text: "Done." }],
    helpers: { P: [{ calls: [bgAgent("N1", { run_in_background: false })] }, { gate: "pEnd", text: "P finished" }] } });
  try {
    assert.ok(await until(() => R.at.P >= 2), "the helper got its call's result");
    const out = R.results("P").map((c) => c.output);
    assert.deepEqual(out, [G.concurrentLimitNote(2)], "the nested call was refused, to the helper that made it");
    // (P ends, its slot is free, and the refused nested helper still does not start.)
    R.gate("pEnd").open();
    assert.ok(await until(async () => ((await R.state()).events || []).some((e) => e && e.type === "agent" && e.description === "helper P" && e.status === "done")), "P finished");
    await sleep(300);
    assert.equal(R.seen.includes("N1"), false);
  } finally { await R.close(); }
  assert.equal(R.seen.includes("N1"), false, "the refused nested helper never ran");
});

test("AL4 a resumed helper takes a slot without being refused (the count passes the limit); the next new one is refused", async () => {
  const R = await rig({ limit: 1, main: [
    { calls: [bgAgent("H1", { run_in_background: false })] },
    { calls: [bgAgent("B")] },
    // (To H1 by the id its first run was given, read from that run's result when this round is asked for.)
    { calls: () => [{ name: "send_message", args: { to: (/agentId: (a[0-9a-f]{16}) · completed/.exec(R.results()[0].output) || [])[1], message: "one more thing" } }] },
    { calls: [bgAgent("H3")] },
    { text: "Done." },
  ], helpers: { H1: [{ text: "H1 first answer" }, { text: "H1 second answer" }] } });
  try {
    assert.ok(await until(() => R.at.main >= 5), "the chat got every result while B still runs");
    const out = R.results().map((c) => c.output);
    const h1 = (/\n {2}H1 first answer\n {2}\n {2}agentId: (a[0-9a-f]{16}) · completed/.exec(out[0]) || [])[1];
    assert.ok(h1, out[0]);
    assert.match(out[1], /^Async agent launched successfully\.\nagentId: a[0-9a-f]{16} /);
    assert.ok(!out[1].includes(h1), "B has its own id");
    assert.equal(R.results()[2].args.to, h1, "the message was addressed to H1's id");
    assert.match(out[2], /H1 second answer/, "the resumed helper ran though B held the only slot");
    assert.doesNotMatch(out[2], /Concurrent subagent limit reached/);
    assert.equal(count(R.seen, "H1"), 2);
    assert.equal(out[3], G.concurrentLimitNote(1));
    assert.match(out[3], /1 subagent is already running/);
  } finally { await R.close(); }
  assert.equal(R.seen.includes("H3"), false);
});

const kit = (budget, startSub, extra = {}) => { const said = []; return { said, k: { emit: () => {}, reply: (t) => said.push(t), budget, agents: new Map(), runs: new Map(), env: {}, chat: { model: "grok-4.7", effort: "low" }, customAgents: async () => [], stopped: async () => false, startSub, ...extra } }; };

test("AL5 the default is 20: 20 run, the 21st is refused and nothing waits; the tools' words promise no queue", async () => {
  assert.deepEqual(G.subagentCaps({}), { atOnce: 20, total: Infinity });
  const budget = G.subagentBudget(G.subagentCaps({}));
  let started = 0; const ends = [];
  const { k } = kit(budget, () => { started++; return new Promise((ok) => ends.push(() => ok({ status: "done", messages: [{ role: "assistant", content: "ok" }], usage: [] }))); });
  const call = (i) => ({ id: "a" + i, name: "agent", args: { description: "d" + i, prompt: "p" + i, subagent_type: "general-purpose", run_in_background: true } });
  // (All in one go, as the agent calls of one message start.)
  const got = await Promise.all(Array.from({ length: 25 }, (_, i) => G.startAgent(call(i), k)));
  assert.equal(got.filter((g) => g.entry).length, 20);
  assert.equal(got.filter((g) => g.error === G.concurrentLimitNote(20)).length, 5);
  assert.equal(k.agents.size, 20, "a refused call leaves no agent behind");
  assert.ok(await until(() => started === 20));
  assert.equal(budget.running, 20); assert.equal(budget.full(), true);
  ends[0]();
  assert.ok(await until(() => budget.running === 19), "a finished helper frees its slot");
  await sleep(50);
  assert.equal(started, 20, "none of the refused ones started when a slot came free");
  const next = await G.startAgent(call(99), k);
  assert.ok(next.entry, "a new call starts");
  assert.ok(await until(() => started === 21));
  assert.match((await G.startAgent(call(100), k)).error, REFUSED);
  for (const e of ends) e();
  await Promise.all([...k.agents.values()].map((a) => a.promise));
  assert.equal(budget.running, 0); assert.equal(budget.peak, 20);
  // (The budget itself never holds anyone back.)
  const b = G.subagentBudget({ atOnce: 1, total: Infinity });
  let both = 0, peak = 0;
  await Promise.all([1, 2].map(() => b.run(async () => { both++; peak = Math.max(peak, both); await sleep(5); both--; })));
  assert.equal(peak, 2);
  for (const t of [G.AGENT_TOOL, G.SEND_MESSAGE_TOOL]) {
    assert.match(t.function.description, /at most 20 subagents run at the same time: at that limit one more agent call fails with "Concurrent subagent limit reached", that agent is not started and not queued, and the call is not to be retried until a running agent has finished; there is no limit on how many in all/);
    assert.doesNotMatch(t.function.description, /wait their turn/);
  }
  const src = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src.replace(/workflow[^\n]*/gi, ""), /more wait their turn/);
  assert.doesNotMatch(readFileSync(new URL("../README.md", import.meta.url), "utf8"), /subagents run at once, more wait their turn/);
  for (const f of ["../public/docs.html", "../container/coder-docs.txt", "../public/coder.js"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /helpers?[^.\n]{0,80}wait (its|their) turn/i);
});

test("AL6 the owner's /subtask fork and a skill's own fork are not refused at the limit; a fork Coder starts itself is", async () => {
  const forkOf = () => ({ system: "sys", tools: [{ type: "function", function: { name: "read", description: "r", parameters: { type: "object", properties: {} } } }], messages: [] });
  const hang = () => new Promise(() => {});
  const fork = (id) => ({ id, name: "agent", args: { description: "d", prompt: "p", subagent_type: "fork", run_in_background: true } });
  const budget = G.subagentBudget({ atOnce: 1, total: Infinity });
  const { k } = kit(budget, hang, { forkOf });
  assert.ok((await G.startAgent({ id: "a1", name: "agent", args: { description: "d", prompt: "p", subagent_type: "general-purpose", run_in_background: true } }, k)).entry);
  assert.equal(budget.full(), true);
  assert.equal((await G.startAgent(fork("a2"), k)).error, G.concurrentLimitNote(1), "Coder's own fork is an agent call: refused");
  assert.ok((await G.startAgent(fork("subtask-1"), { ...k, ownerFork: true })).entry, "the owner's /subtask is never blocked");
  assert.equal(budget.running, 2, "and it takes a slot");
  assert.ok((await G.startAgent({ id: "sk1-fork", name: "agent", args: { description: "d", prompt: "p", subagent_type: "general-purpose", run_in_background: true } }, k)).entry, "a skill's own fork is not refused");
  assert.equal(budget.running, 3);
  assert.equal(k.agents.size, 3);
});

test("AL7 a workflow's agent() calls are unchanged: over their own limit they wait their turn, and all of them run", async () => {
  const b = G.workflowBudget({ atOnce: 2, total: 1000 });
  assert.equal(b.full, undefined, "a workflow's budget refuses nobody");
  let running = 0, peak = 0, ran = 0;
  await Promise.all(Array.from({ length: 7 }, () => b.run(async () => { running++; peak = Math.max(peak, running); await sleep(5); running--; ran++; })));
  assert.equal(peak, 2); assert.equal(ran, 7);
  // (Through the workflow tool: five agent() calls with a limit of 2 at once all finish, never more than 2 at a time, though
  // the job's own helper limit is 1 and its one slot is taken.)
  const budget = G.subagentBudget({ atOnce: 1, total: Infinity });
  budget.hold();
  let now = 0, most = 0; const types = [];
  const { k, said } = kit(budget, async (o) => { now++; most = Math.max(most, now); types.push(o.type); await sleep(15); now--; return { status: "done", messages: [{ role: "assistant", content: "fine" }], usage: [] }; },
    { env: { CODER_MAX_SUBAGENTS_AT_ONCE: "2" }, cpus: 8, step: G.workflowStep, readText: async () => ({ error: "missing" }), writeText: async () => ({}), bg: new Map() });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: "export const meta = { name: 'w', description: 'd' }\nconst out = await parallel([1, 2, 3, 4, 5].map((n) => () => agent('task ' + n)));\nreturn out.length;" } }, k);
  const run = [...k.runs.values()][0];
  assert.ok(run, "the workflow launched");
  assert.ok(await until(() => run.status !== "running", 20_000), "the workflow ended");
  assert.equal(types.length, 5, "all five agents ran: " + JSON.stringify([run.status, run.error, said.at(-1)]).slice(0, 400));
  assert.equal(most, 2);
  assert.doesNotMatch(JSON.stringify([run.result, run.error, said]), /Concurrent subagent limit reached/);
  assert.match(G.WORKFLOW_TOOL.function.description, /excess calls queue and run as slots free up/);
});
