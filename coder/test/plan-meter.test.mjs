// THE METER (2026-12-25): every AI call counted once, at its real cost, also many at a time and cut off half way.
import test from "node:test";
import assert from "node:assert/strict";
import { metered, bodyTokens, usageCost, gate, hold } from "../src/plan-meter.mjs";
import { plansMode, tokensCost, freeEmail, TICKS, PLAN, SPOKEN_CHAR, monthOf } from "../src/plan-config.mjs";
import { LOST_MS, account } from "../src/plan-ledger.mjs";
import { planEnv, sse, callBody, AI_URL, member } from "./plan-fakes.mjs";

const spent = (env, uid = "u1") => { const s = env.PLAN_ACCOUNT.of(uid); return s ? Object.values(s.days).flatMap((d) => Object.values(d)).reduce((a, b) => a + b, 0) : 0; };
const post = (body = callBody()) => ({ method: "POST", body });

test("off: the very same fetch comes back, and nothing is counted; on without keys only counts", async () => {
  const f = async () => sse();
  assert.equal(metered(planEnv("off"), "u1", { fetchFn: f }), f);
  assert.equal(metered({ CODER_PLANS: "on" }, "u1", { fetchFn: f }), f, "no place to count in: off");
  assert.equal(plansMode(planEnv("on")), "on");
  assert.equal(plansMode(planEnv("on", { STRIPE_SECRET_KEY: "" })), "count");
  assert.equal(await gate(planEnv("off"), "u1", "a@x.test"), null);
});
test("a streamed answer is handed on unchanged and counted at the cost it states, once", async () => {
  const env = await member(planEnv()), want = await sse().text();
  const r = await metered(env, "u1", { fetchFn: async () => sse({ ticks: 123456789 }) })(AI_URL, post());
  assert.equal((await r.text()).replace("123456789", "500000000"), want);
  assert.equal(spent(env), 123456789);
  assert.deepEqual(env.PLAN_ACCOUNT.of("u1").open, {});
});
test("an answer in one piece, its words still there for the caller", async () => {
  const env = await member(planEnv());
  const r = await metered(env, "u1", { fetchFn: async () => Response.json({ output: [1], usage: { cost_in_usd_ticks: 77 } }) })(AI_URL, post());
  assert.deepEqual((await r.json()).output, [1]);
  assert.equal(spent(env), 77);
});
test("200 calls at the same time are all counted", async () => {
  const env = planEnv("count"), go = metered(env, "u1", { fetchFn: async () => sse({ ticks: 1000 }) });
  await Promise.all(Array.from({ length: 200 }, async () => (await go(AI_URL, post())).text()));
  assert.equal(spent(env), 200_000);
});
test("many at once can't run past the month by more than what may finish", async () => {
  const env = await member(planEnv()); let sent = 0; const h0 = await hold(env, "u1", { est: 1 }); await h0.close(monthOf("pro") - TICKS);
  const go = metered(env, "u1", { fetchFn: async () => { sent++; await new Promise((ok) => setTimeout(ok, 5)); return sse({ ticks: TICKS / 10 }); } });
  const rs = await Promise.all(Array.from({ length: 200 }, async () => { const r = await go(AI_URL, post("x".repeat(100_000))); await r.text(); return r.status; }));
  // (Those too many at once are told to wait a moment, 429; test/plan-cost-1231.test.mjs. Asked again when the month is used up: 402.)
  assert.ok(rs.every((x) => x === 200 || x === 402 || x === 429)); assert.ok(sent < 60, sent + " went out");
  for (let i = 0; i < 30; i++) await (await go(AI_URL, post("x".repeat(100_000)))).text();
  assert.equal((await go(AI_URL, post())).status, 402);
});
test("cut off by the reader: counted from what was sent and what came, once", async () => {
  const env = await member(planEnv());
  const r = await metered(env, "u1", { fetchFn: async () => sse({ cut: "hang" }) })(AI_URL, post("y".repeat(40_000)));
  const rd = r.body.getReader(); for (let i = 0; i < 4; i++) await rd.read();
  await rd.cancel();
  const s = spent(env), least = tokensCost("grok-4.7", { input: 10_000, cached: 5000 });
  assert.ok(s >= least && s < least * 1.2, String(s));
  assert.deepEqual(env.PLAN_ACCOUNT.of("u1").open, {});
});
test("cut off by the network: counted too, and the error goes on", async () => {
  const env = await member(planEnv());
  const r = await metered(env, "u1", { fetchFn: async () => new Response(new ReadableStream({ pull(c) { c.error(new Error("gone")); } }), { headers: { "content-type": "text/event-stream" } }) })(AI_URL, post("y".repeat(4000)));
  await assert.rejects(r.text());
  assert.ok(spent(env) > 0);
});
test("a call never closed is counted at its guess after a while", async () => {
  const env = await member(planEnv()), t = Date.now();
  await account(env, "u1", "open", { id: "a", est: 500 }, t);
  await account(env, "u1", "may", {}, t + LOST_MS + 1);
  assert.equal(spent(env), 500);
  await account(env, "u1", "close", { id: "a", ticks: 900 }, t + LOST_MS + 2);
  assert.equal(spent(env), 500, "closed late: not twice");
});
test("a refused or failed call costs nothing", async () => {
  const env = await member(planEnv());
  await metered(env, "u1", { fetchFn: async () => new Response("no", { status: 429 }) })(AI_URL, post());
  await assert.rejects(metered(env, "u1", { fetchFn: async () => { throw new Error("net"); } })(AI_URL, post()));
  assert.equal(spent(env), 0);
});
test("speech by its letters, pictures at their cost, a video at the look that finds it done, once", async () => {
  const env = await member(planEnv()), F = (b) => ({ fetchFn: async () => b() });
  await metered(env, "u1", F(() => new Response(new Uint8Array(9), { headers: { "content-type": "audio/mpeg" } })))("https://api.x.ai/v1/tts", post(JSON.stringify({ text: "hello" })));
  assert.equal(spent(env), 5 * SPOKEN_CHAR);
  await metered(env, "u1", F(() => Response.json({ data: [], usage: { cost_in_usd_ticks: 1000 } })))("https://api.x.ai/v1/images/generations", post("{}"));
  assert.equal(spent(env), 5 * SPOKEN_CHAR + 1000);
  await metered(env, "u1", F(() => Response.json({ request_id: "vid1" })))("https://api.x.ai/v1/videos/generations", post(JSON.stringify({ duration: 5 })));
  const look = metered(env, "u1", F(() => Response.json({ status: "pending" }))), done = metered(env, "u1", F(() => Response.json({ status: "done", usage: { cost_in_usd_ticks: 4000 } })));
  await look("https://api.x.ai/v1/videos/vid1");
  assert.equal(spent(env), 5 * SPOKEN_CHAR + 1000);
  await done("https://api.x.ai/v1/videos/vid1"); await done("https://api.x.ai/v1/videos/vid1");
  assert.equal(spent(env), 5 * SPOKEN_CHAR + 5000);
});
test("other addresses go straight through, uncounted", async () => {
  const env = planEnv(); env.PLAN_ACCOUNT.fail = true;
  const r = await metered(env, "u1", { fetchFn: async () => new Response("gh") })("https://api.github.com/x");
  assert.equal(await r.text(), "gh"); assert.equal(env.PLAN_ACCOUNT.calls, 0);
});
test("the count can't be reached: with plans on nothing is spent; while only counting, nobody is stopped", async () => {
  for (const [mode, status] of [["on", 503], ["count", 200]]) {
    const env = await member(planEnv(mode)); env.PLAN_ACCOUNT.fail = true;
    const r = await metered(env, "u1", { fetchFn: async () => sse() })(AI_URL, post());
    assert.equal(r.status, status, mode); await r.text();
  }
});
test("the price: over 200,000 tokens all of it costs more; pictures aren't counted by their letters", () => {
  assert.equal(tokensCost("grok-4.7", { input: 1_000_000 / 10 }), TICKS * 0.2);
  assert.equal(tokensCost("grok-4.7", { input: 200_000, cached: 100_000, output: 1000 }), Math.round(TICKS * (0.4 + 0.1 + 0.012)));
  assert.ok(bodyTokens('{"image_url":"data:image/png;base64,' + "A".repeat(4_000_000) + '"}') < 2000);
  assert.equal(usageCost({ input_tokens: 10, output_tokens: 0, cost_in_usd_ticks: 0 }, "x"), 0);
  assert.equal(usageCost({}, "x"), null);
});
test("the free list: the emails written out, never the word everyone", () => {
  const env = { CODER_USERS: "owner@x.test,everyone", CODER_FREE_USERS: "friend@x.test" };
  assert.ok(freeEmail(env, "Owner@x.test")); assert.ok(freeEmail(env, "friend@x.test"));
  assert.ok(!freeEmail(env, "stranger@x.test")); assert.ok(!freeEmail(env, "everyone")); assert.ok(!freeEmail(env, ""));
});
test("someone on the free list is counted and never stopped, also where only the account is known", async () => {
  const env = planEnv();
  assert.equal(await gate(env, "o", "owner@x.test"), null);
  const go = metered(env, "o", { fetchFn: async () => sse({ ticks: monthOf("pro") }) });
  for (let i = 0; i < 3; i++) assert.equal((await (await go(AI_URL, post())).text()).length > 0, true);
  assert.equal(await gate(env, "o"), null); assert.equal(spent(env, "o"), 3 * monthOf("pro"));
});
test("the refusal is plain, names no price and is not tried again", async () => {
  const env = await member(planEnv());
  env.PLAN_ACCOUNT.all.clear();
  const r = await metered(env, "u1", { fetchFn: async () => assert.fail("went out") })(AI_URL, post());
  assert.equal(r.status, 402); assert.equal(r.headers.get("x-should-retry"), "false");
  const j = await r.json(); assert.match(j.error.message, /has no plan yet/); assert.ok(!/\$|token|cost/.test(j.error.message));
  assert.equal((await gate(env, "u1", "a@x.test")).status, 402);
});
