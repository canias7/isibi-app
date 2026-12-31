// AN ANSWER NOBODY WAITED FOR, 2026-12-31: Stop, a closed tab, an app that went away. What it cost is still counted, at its real cost when the AI
// says it in time; else from what was sent, what came and what it searched. And no single call can search without end.
import test from "node:test";
import assert from "node:assert/strict";
import { metered, streamReader } from "../src/plan-meter.mjs";
import { modelCallBody, MODEL_MAX_TURNS } from "../src/coder-model-gate.mjs";
import { tokensCost, SEARCH_TICKS } from "../src/plan-config.mjs";
import { planEnv, member, callBody, AI_URL } from "./plan-fakes.mjs";

const enc = new TextEncoder(), dec = new TextDecoder(), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const open = (env) => Object.values(env.PLAN_ACCOUNT.of("u1").open);
const post = (body = callBody()) => ({ method: "POST", body });
const line = (o) => "data: " + JSON.stringify(o) + "\n\n";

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
