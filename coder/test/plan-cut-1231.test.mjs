// AN ANSWER NOBODY WAITED FOR, 2026-12-31: Stop, a closed tab, an app that went away. What it cost is still counted, at its real cost when the AI
// says it in time; else from what was sent, what came and what it searched. And no single call can search without end.
import test from "node:test";
import assert from "node:assert/strict";
import { metered, streamReader } from "../src/plan-meter.mjs";
import { modelCallBody, MODEL_MAX_TURNS } from "../src/coder-model-gate.mjs";
import { tokensCost, SEARCH_TICKS } from "../src/plan-config.mjs";
import { planEnv, member, callBody, AI_URL } from "./plan-fakes.mjs";

const enc = new TextEncoder(), dec = new TextDecoder(), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const spent = (env, uid = "u1") => { const s = env.PLAN_ACCOUNT.of(uid); return s ? Object.values(s.days).flatMap((d) => Object.values(d)).reduce((a, b) => a + b, 0) : 0; };
const open = (env) => Object.values(env.PLAN_ACCOUNT.of("u1").open);
const post = (body = callBody()) => ({ method: "POST", body });
const line = (o) => "data: " + JSON.stringify(o) + "\n\n", word = line({ type: "response.output_text.delta", output_index: 0, delta: "hello " });
const last = (ticks) => line({ type: "response.completed", response: { model: "grok-4.7", status: "completed", output: [], usage: { input_tokens: 100, output_tokens: 9, cost_in_usd_ticks: ticks } } });
/** A streamed answer: some words at once, and its last line `ms` later (0: never). `gone.at`: when its own reader was told to stop. */
const slow = (words, ms, ticks, gone = {}) => new Response(new ReadableStream({
  async start(c) { for (let i = 0; i < words; i++) c.enqueue(enc.encode(word)); if (ms) { await wait(ms); try { c.enqueue(enc.encode(last(ticks))); c.close(); } catch { /* told to stop */ } } },
  cancel() { gone.at = Date.now(); },
}), { headers: { "content-type": "text/event-stream" } });
const readSome = async (r, n) => { const rd = r.body.getReader(); for (let i = 0; i < n; i++) await rd.read(); await rd.cancel(); };

test("its reader left with the last word: the cost the answer states right after is the one that counts, once", async () => {
  const env = await member(planEnv());
  await readSome(await metered(env, "u1", { fetchFn: async () => slow(5, 200, 123_456_789) })(AI_URL, post("y".repeat(40_000))), 5);
  assert.equal(spent(env), 123_456_789); assert.deepEqual(open(env), []);
});
test("its reader left half way: the AI is told to stop soon after, and it is counted by what was sent and what came", async () => {
  const env = await member(planEnv()), gone = {}, t = Date.now();
  await readSome(await metered(env, "u1", { fetchFn: async () => slow(5, 0, 0, gone) })(AI_URL, post("y".repeat(40_000))), 5);
  assert.ok(gone.at && gone.at - t < 5000); const least = tokensCost("grok-4.7", { input: 10_000, cached: 5000 });
  assert.ok(spent(env) >= least && spent(env) < least * 1.2); assert.deepEqual(open(env), []);
});
test("an answer in one piece whose asker went away: the server goes on till it is counted, at its real cost", async () => {
  const env = await member(planEnv()), kept = [], ctx = { waitUntil: (p) => kept.push(p) };
  metered(env, "u1", { ctx, fetchFn: async () => { await wait(50); return Response.json({ usage: { cost_in_usd_ticks: 777 } }); } })(AI_URL, post());
  await wait(20); assert.ok(kept.length, "nothing keeps the server at it"); assert.equal(spent(env), 0);
  await Promise.all(kept); await Promise.all(kept); assert.equal(spent(env), 777); assert.deepEqual(open(env), []);
  // (One that fails is the asker's to hear of, not the server's log's.)
  const bad = []; await assert.rejects(metered(env, "u1", { ctx: { waitUntil: (p) => bad.push(p) }, fetchFn: async () => { throw new Error("net"); } })(AI_URL, post())); await Promise.all(bad);
});
test("searches the AI had made before a cut are counted, each with what it read again for it", () => {
  const cost = (n, input = 10_000) => { const m = streamReader("grok-4.7", input); for (let i = 0; i < n; i++) m.take(enc.encode(line({ type: "response.output_item.done", output_index: i, item: { type: "web_search_call", id: "ws" + i, status: "completed", action: { type: "search", query: "q" } } }))); return m.cost(); };
  assert.equal(cost(3) - cost(0), 3 * (SEARCH_TICKS + tokensCost("grok-4.7", { input: 10_000, cached: 10_000 })));
});
test("a call that may search holds the place of its searches too, on both routes", async () => {
  const env = await member(planEnv()); let let_go; const gate = new Promise((ok) => { let_go = ok; }), go = (searches) => metered(env, "u1", { searches, fetchFn: async () => { await gate; return Response.json({ usage: { cost_in_usd_ticks: 1 } }); } })(AI_URL, post());
  const a = go(0), b = go(8); await wait(30); const [x, y] = open(env).sort((p, q) => p.est - q.est);
  assert.equal(y.est - x.est, 8 * SEARCH_TICKS); assert.equal(y.most - x.most, 8 * SEARCH_TICKS); let_go(); await Promise.all([a, b]);
  const { readFileSync } = await import("node:fs");
  for (const f of ["coder-local.mjs", "coder-model-gate.mjs"]) assert.match(readFileSync(new URL("../src/" + f, import.meta.url), "utf8"), /metered\(env, uid, \{[^\n]*searches: made\.searches \}\)/, f);
});
test("a call with the web search always has an end: its turns and one search a turn, whatever it asked for; other calls stay as they were", () => {
  const made = (o) => { const r = modelCallBody(enc.encode(JSON.stringify({ model: "grok-4.7", input: "x", ...o })), { models: new Set(["grok-4.7"]), cacheKey: "k" }); return { ...JSON.parse(dec.decode(r.bytes)), searches: r.searches }; };
  const web = [{ type: "web_search" }], own = [{ type: "function", name: "read" }];
  for (const o of [{}, { max_turns: 0 }, { max_turns: "9" }, { max_turns: 500 }, { parallel_tool_calls: true }]) for (const b of [made({ tools: web, ...o }), made({ ...o, tools: web })]) assert.deepEqual([b.max_turns, b.parallel_tool_calls, b.searches], [MODEL_MAX_TURNS, false, MODEL_MAX_TURNS]);
  const one = made({ tools: web, max_turns: 1, parallel_tool_calls: false }); assert.deepEqual([one.max_turns, one.parallel_tool_calls, one.searches], [1, false, 1]);
  const none = made({ tools: own }); assert.deepEqual([none.max_turns, none.parallel_tool_calls, none.searches], [undefined, undefined, 0]);
  assert.equal(made({ tools: own, parallel_tool_calls: true }).parallel_tool_calls, true);
});
