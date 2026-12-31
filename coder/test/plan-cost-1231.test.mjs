// THE MONEY AUDIT, 2026-12-31: is a call counted at what it really costs, also when it is cut off, refused or one of many side by side, and does a
// month hold no more than was paid for. The streamed lines here have the shape of the AI's own (docs, "The event stream").
import test from "node:test";
import assert from "node:assert/strict";
import { metered, streamReader, callKind, usageCost } from "../src/plan-meter.mjs";
import { tokensCost, dollars, monthOf, TICKS, PLAN, REFUSED_FEE, PICTURE, VOICE_TEXT, SEARCH_TICKS, X_SEARCH } from "../src/plan-config.mjs";
import { talkMeter, textsIn, searchIn } from "../src/plan-voice.mjs";
import * as L from "../src/plan-ledger.mjs";
import { planEnv, member, callBody, AI_URL } from "./plan-fakes.mjs";

const enc = new TextEncoder(), DAY = 86_400_000;
const spent = (env, uid = "u1") => { const s = env.PLAN_ACCOUNT.of(uid); return s ? Object.values(s.days).flatMap((d) => Object.values(d)).reduce((a, b) => a + b, 0) : 0; };
const post = (body = callBody()) => ({ method: "POST", body });
const line = (o) => "data: " + JSON.stringify(o) + "\n\n";
const said = (delta, n = 21) => line({ sequence_number: n, type: "response.output_text.delta", delta, item_id: "msg_0f3c1d7e-0000-4000-8000-1234567890ab", output_index: 1, content_index: 0, logprobs: [] });
const done = (ticks, o = {}) => line({ sequence_number: 66, type: "response.completed", response: { id: "r", model: "grok-4.7", status: "completed", output: [], tools: [], ...o, usage: { input_tokens: 100, output_tokens: 9, cost_in_usd_ticks: ticks } } });
const read = (lines, input = 1000) => { const m = streamReader("grok-4.7", input); for (const l of lines) m.take(enc.encode(l)); return m.cost(); };
const base = (input = 1000) => tokensCost("grok-4.7", { input, cached: input >> 1 });

test("stopped half way: what had come is counted by its own letters, not by the wrapping of each piece", () => {
  const lines = Array.from({ length: 1000 }, (_, i) => said("word", i)); // (about a thousand tokens)
  const out = read(lines) - base();
  assert.ok(out >= tokensCost("grok-4.7", { output: 900 }) && out <= tokensCost("grok-4.7", { output: 1300 }), (out / TICKS).toFixed(4) + " dollars for a thousand words");
  assert.equal(read([said('a \\"quoted\\" b\n')]) - base() < tokensCost("grok-4.7", { output: 12 }), true);
});
test("stopped half way: the thinking that came is counted, and a tool's call that came whole", () => {
  const think = line({ type: "response.output_item.done", output_index: 0, item: { type: "reasoning", id: "rs", summary: [], encrypted_content: "A".repeat(16_000) } });
  assert.ok(read([think, said("Hi")]) - base() >= tokensCost("grok-4.7", { output: 2900 }));
  const call = line({ type: "response.output_item.done", output_index: 1, item: { type: "function_call", call_id: "c", name: "Write", arguments: "x".repeat(8000) } });
  const whole = read([call]) - base(); assert.ok(whole >= tokensCost("grok-4.7", { output: 2000 }));
  // (The same call, its pieces first: once.)
  const bits = Array.from({ length: 80 }, () => line({ type: "response.function_call_arguments.delta", delta: "x".repeat(100), item_id: "fc", output_index: 1 }));
  assert.ok(Math.abs(read([...bits, call]) - base() - whole) < tokensCost("grok-4.7", { output: 20 }));
});
test("stopped while it was still thinking: the time it thought is counted, though nothing came", () => {
  let t = 0; const cut = (secs, lines = []) => { t = 0; const m = streamReader("grok-4.7", 1000, () => t); t = secs * 1000; for (const l of lines) m.take(enc.encode(l)); t += 60_000 * (lines.length ? 1 : 0); return m.cost() - base(); };
  assert.equal(cut(0), 0); assert.equal(cut(60), tokensCost("grok-4.7", { output: 3000 })); assert.equal(cut(9999), tokensCost("grok-4.7", { output: 30_000 }));
  assert.equal(cut(2, [said("word".repeat(1000))]), tokensCost("grok-4.7", { output: 1000 }), "what came counts when it is more, and time spent writing isn't thinking");
  assert.equal(cut(60, [done(777)]) + base(), 777);
});
test("an answer's own cost is read whatever the tools it repeats are called", () => {
  assert.equal(read([said("Hi"), done(777, { tools: [{ type: "function", name: "t", parameters: { delta: "x", type: "response.x.delta" } }] })]), 777);
});
test("an answer that failed costs nothing; one that ended without saying its cost is counted at what was sent", () => {
  assert.equal(read([line({ type: "response.failed", response: { error: { message: "no" } } })]), 0);
  assert.equal(read([line({ type: "error", message: "Internal error during token generation" })]), 0);
  assert.equal(read([line({ type: "response.completed", response: { status: "completed", output: [] } })]), base());
});
test("a call given up on after a time is counted as what was sent, as a stopped one is", async () => {
  for (const name of ["AbortError", "TimeoutError"]) {
    const env = await member(planEnv());
    await assert.rejects(metered(env, "u1", { fetchFn: async () => { throw new DOMException("x", name); } })(AI_URL, post("y".repeat(40_000))));
    assert.equal(spent(env), tokensCost("grok-4.7", { input: 10_000, cached: 5000 }), name);
  }
});
test("a request refused for what it asks is charged by the AI, so it is counted; other refusals are not", async () => {
  const say = (status, error) => async () => Response.json({ code: "x", error }, { status });
  const env = await member(planEnv()), r = await metered(env, "u1", { fetchFn: say(403, "Content violates usage guidelines. Failed check: X") })(AI_URL, post());
  assert.equal(r.status, 403); assert.match((await r.json()).error, /usage guidelines/); assert.equal(spent(env), REFUSED_FEE);
  for (const [status, words] of [[403, "Your team is blocked"], [400, "Could not decrypt"], [429, "slow down"], [500, "usage guidelines"]]) await metered(env, "u1", { fetchFn: say(status, words) })(AI_URL, post());
  assert.equal(spent(env), REFUSED_FEE);
});

test("a picture changed holds what its own pictures cost too, and one given up on after a time is counted", async () => {
  assert.equal(callKind("https://api.x.ai/v1/images/edits", post(JSON.stringify({ n: 1, images: [{}, {}] }))).est, PICTURE * 3);
  assert.equal(callKind("https://api.x.ai/v1/images/generations", post(JSON.stringify({ n: 1 }))).est, PICTURE);
  const env = await member(planEnv());
  await assert.rejects(metered(env, "u1", { fetchFn: async () => { throw new DOMException("x", "TimeoutError"); } })("https://api.x.ai/v1/images/generations", post(JSON.stringify({ n: 1 }))));
  assert.equal(spent(env), PICTURE);
});
test("a search of X is counted by the posts and people it brought", () => {
  const u = { input_tokens: 1000, output_tokens: 0, server_side_tool_usage_details: { web_search_calls: 1, x_search_calls: 1, x_posts_fetched: 20, x_users_fetched: 2 } };
  assert.equal(usageCost(u, "grok-4.7"), tokensCost("grok-4.7", { input: 1000 }) + 25 * SEARCH_TICKS);
});
test("a talk: every text is counted, the very long ones too, and each search once", () => {
  const item = (content) => JSON.stringify({ type: "conversation.item.create", item: { type: "message", role: "user", content } }), t = (text) => ({ type: "input_text", text });
  assert.equal(textsIn(item([t("a")])), 1); assert.equal(textsIn(item([t("a"), t("b")])), 2); assert.equal(textsIn(item([t("x".repeat(300_000))])), 1);
  assert.equal(textsIn(enc.encode(item([t("a")])).buffer), 1); assert.equal(textsIn(JSON.stringify({ type: "input_audio_buffer.append", audio: "AAAA" })), 0); assert.equal(textsIn(new ArrayBuffer(8)), 0);
  const had = new Set(), ev = (o) => searchIn(JSON.stringify(o), had);
  assert.equal(ev({ type: "response.output_item.done", item: { id: "a", type: "web_search_call" } }), "search"); assert.equal(ev({ type: "response.web_search_call.completed", item_id: "a" }), "");
  assert.equal(ev({ type: "response.output_item.done", item: { id: "b", type: "custom_tool_call", name: "x_keyword_search" } }), "x"); assert.equal(ev({ type: "response.output_item.done", item: { id: "c", type: "message" } }), "");
});
test("a talk: many texts in one minute are written down as they come, so they stop at the plan's end; nothing said is lost or counted twice", async () => {
  const env = await member(planEnv()); let stopped = "";
  const m = talkMeter(env, "u1", { onStop: (w) => { stopped = w; }, now: () => 0, timer: () => 1, untimer: () => {} }); assert.equal(await m.start(), null);
  for (let i = 0; i < 150; i++) { m.said("text"); if (i % 10 === 0) await new Promise((ok) => setTimeout(ok, 1)); }
  m.said("x"); await m.end(); assert.equal(spent(env), 150 * VOICE_TEXT + X_SEARCH); assert.equal(stopped, "");
  const n = talkMeter(env, "u1", { onStop: (w) => { stopped = w; }, now: () => 0, timer: () => 1, untimer: () => {} }); await n.start();
  for (let i = 0; i < 20_000 && !stopped; i++) { n.said("text", 5); if (i % 4 === 0) await new Promise((ok) => setTimeout(ok, 0)); }
  assert.match(stopped, /^You've used all of/); await n.end(); assert.ok(spent(env) <= monthOf("pro") + PLAN.finishOver + dollars(0.5), (spent(env) / TICKS).toFixed(2));
});

// ── MANY AT ONCE ──
const T = Date.UTC(2027, 0, 1), MONTH = 31 * DAY;
const plan = (id = "pro", more = {}) => { const s = L.fresh(); s.customer = "cus"; L.apply(s, { seq: 1, customer: "cus", sub: { id: "s", status: "active", plan: id, every: "month", start: T, end: T + MONTH, ...more } }, T); return s; };
/** A thousand small questions at the same moment, each of which may be answered at any length. */
const rush = (s, now, { est = dollars(0.01), most = dollars(0.78), turn = "" } = {}) => { let n = 0; for (let i = 0; i < 1000; i++) if (L.open(s, { id: "r" + i, est, most, turn }, now).ok) n++; return n; };
test("a thousand questions at once can't run a plan's month up many times over", () => {
  const s = plan(), n = rush(s, T); assert.ok(n >= 20, "twenty helpers still work side by side: " + n);
  assert.ok(n * dollars(0.78) <= monthOf("pro") + PLAN.sideOver, n + " at once");
  const x = L.open(s, { id: "one more", est: 1, most: dollars(0.78) }, T); assert.equal(x.ok, false); assert.equal(x.wait, true); assert.equal(x.stop, undefined, "it waits its turn: the plan isn't used up");
  for (let i = 0; i < n; i++) L.close(s, { id: "r" + i, ticks: dollars(0.03) }, T);
  assert.ok(L.open(s, { id: "later", est: 1, most: dollars(0.78) }, T).ok);
});
test("at the end of the month: one long answer may always begin, few beside it, and what was at work finishes a few at a time", () => {
  const s = plan(); L.open(s, { id: "a", est: 1 }, T); L.close(s, { id: "a", ticks: monthOf("pro") - dollars(0.1) }, T);
  assert.ok(L.open(s, { id: "big", est: dollars(1.3), most: dollars(9) }, T).ok); L.close(s, { id: "big", ticks: 1 }, T);
  const n = rush(s, T, { turn: "t" }); assert.ok(n >= 8 && n <= 10, String(n)); // (A few chats with their helpers, and the month nearly used up: nobody waits.)
});
test("a call nobody closed (its computer went away) keeps no place for the others for longer than an answer can take", () => {
  const s = plan(), n = rush(s, T); assert.equal(L.open(s, { id: "x", est: 1, most: dollars(0.78) }, T + 60_000).wait, true);
  assert.ok(n > 0 && L.open(s, { id: "x", est: 1, most: dollars(0.78) }, T + PLAN.answerMs).ok);
});
test("a small question with its own limit on the answer asks for little room; a chat's call can't claim one", () => {
  const u = "https://api.x.ai/v1/responses", small = callKind(u, post(JSON.stringify({ model: "grok-4.7", max_output_tokens: 1500, input: "x" }))).most, chat = callKind(u, post(enc.encode(JSON.stringify({ model: "grok-4.7", tools: [{ parameters: { max_output_tokens: 1 } }] })))).most;
  assert.ok(small < dollars(0.02) && chat > dollars(0.7));
});
test("nobody on the free list waits, and while only counting nobody does", () => {
  for (const o of [{ free: true }, { quiet: true }]) { const s = L.fresh(); for (let i = 0; i < 300; i++) assert.ok(L.open(s, { id: "f" + i, est: 1, most: dollars(0.78), ...o }, T).ok); }
});
test("waiting its turn reads as the AI's own 'busy', which every app already tries again after", async () => {
  const env = await member(planEnv()); let let_go, sent = 0; const gate = new Promise((ok) => { let_go = ok; });
  const go = metered(env, "u1", { fetchFn: async () => { sent++; await gate; return Response.json({ usage: { cost_in_usd_ticks: 1000 } }); } });
  const all = Array.from({ length: 200 }, () => go(AI_URL, post())); await new Promise((ok) => setTimeout(ok, 300));
  assert.ok(sent >= 20 && sent < 30, sent + " went out"); let_go();
  const rs = await Promise.all(all), wait = rs.filter((r) => r.status === 429); assert.equal(wait.length, 200 - sent);
  assert.ok(Number(wait[0].headers.get("retry-after")) > 0 && Number(wait[0].headers.get("retry-after")) <= 60); assert.notEqual(wait[0].headers.get("x-should-retry"), "false");
  assert.equal((await go(AI_URL, post())).status, 200);
});
test("a call waits for its turn without using up its tries, says so once, and is answered", async () => {
  const { coderSend, retryLine, mateRetryLine } = await import("../container/coder-model.mjs"), env = await member(planEnv()), lines = [], waits = []; let let_go, sent = 0; const gate = new Promise((ok) => { let_go = ok; });
  const go = metered(env, "u1", { fetchFn: async () => { sent++; if (sent < 100) await gate; return Response.json({ status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Done." }] }], usage: { cost_in_usd_ticks: 1000 } }); } });
  const others = Array.from({ length: 60 }, () => go(AI_URL, post())); await new Promise((ok) => setTimeout(ok, 200)); assert.ok(sent < 60);
  const send = coderSend({ XAI_API_KEY: "k" }, { fetchFn: (u, i) => go(u, { ...i, body: enc.encode(i.body) }), wait: async (ms) => { waits.push(ms); if (waits.length === 25) { let_go(); await Promise.all(others); } } });
  const r = await send({ messages: [{ role: "user", content: "hi" }], tools: [], onRetry: (x) => lines.push(retryLine(x) + "|" + mateRetryLine(x)) });
  assert.equal(r.message.content, "Done."); assert.equal(waits.length, 25); assert.ok(waits.every((ms) => ms >= 8000 && ms <= 20_000));
  const said = "Many things are running at once. This goes on when one of them is done."; assert.deepEqual(lines.filter((l) => l !== "|"), [said + "|" + said]);
  // (An AI that is busy by itself is asked as often as before.)
  let n = 0; const busy = coderSend({ XAI_API_KEY: "k" }, { fetchFn: async () => { n++; return new Response("{}", { status: 429 }); }, wait: async () => {} });
  await assert.rejects(busy({ messages: [{ role: "user", content: "hi" }], tools: [] }), /429/); assert.equal(n, 11);
});
test("a seat left while its person's work still runs: what that work may cost doesn't go to the next one in the seat too", () => {
  const seat = L.fresh(); L.seat(seat, { sub: { id: "t", status: "active", every: "month", start: T, end: T + MONTH }, full: monthOf("pro"), part: { start: T, list: [{ id: 1, how: "whole", ticks: monthOf("pro") }] } }, T);
  assert.equal(L.leave(structuredClone(seat), {}, T).left, monthOf("pro"), "nothing running: all of it");
  const n = rush(seat, T); assert.ok(n > 10); assert.equal(L.leave(seat, {}, T).left, 0);
  for (let i = 0; i < n; i++) L.close(seat, { id: "r" + i, ticks: dollars(0.78) }, T);
  assert.ok(seat.month.used <= monthOf("pro") + PLAN.sideOver);
});
test("a picture, a video or a call waits too while the answers being written may take what is left; with a few of them it goes as before", async () => {
  const left = dollars(2), s = plan(); L.open(s, { id: "a", est: 1 }, T); L.close(s, { id: "a", ticks: monthOf("pro") - left }, T);
  const n = rush(s, T); assert.ok(n >= 10);
  const x = L.open(s, { id: "v", est: dollars(1.2), whole: true, who: "media" }, T); assert.deepEqual([x.ok, x.wait, x.stop], [false, true, undefined]);
  for (let i = 0; i < 4; i++) L.close(s, { id: "r" + i, ticks: 1 }, T);
  assert.ok(L.open(s, { id: "v", est: dollars(1.2), whole: true, who: "media" }, T).ok);
  L.close(s, { id: "v", ticks: dollars(1.2) }, T); for (let i = 4; i < n; i++) L.close(s, { id: "r" + i, ticks: dollars(0.78) }, T);
  assert.ok(s.month.used <= monthOf("pro") + PLAN.sideOver, (s.month.used / TICKS).toFixed(2));
  // (Mate is told to try again, by the AI's own word for busy; before a call, in words.)
  const { lineStart } = await import("../src/plan-lines.mjs"), env = await member(planEnv()), all = [];
  for (let i = 0; i < 40; i++) all.push((await L.account(env, "u1", "open", { id: "w" + i, est: 1, most: dollars(0.78) })).ok);
  assert.ok(all.includes(false)); assert.match(await lineStart(env, { id: "c1", uid: "u1", kind: "call", country: "US" }, 600), /^Many things are running at once/);
  const r = await metered(env, "u1", { fetchFn: async () => { throw new Error("asked"); } })("https://api.x.ai/v1/videos/generations", post(JSON.stringify({ duration: 6 }))); assert.equal(r.status, 429);
});
test("a flight search has a fee of its own: counted once for each that was answered, nothing for one that failed or was never asked, and none is asked at the limit", async () => {
  const { findOffers } = await import("../src/gloopy-search.mjs"), { bucketOf } = await import("./fixtures/mate-rig.mjs");
  const env = await member(planEnv("on", { DUFFEL_KEY: "k", DUFFEL_STAYS: "on" })), now = Date.UTC(2026, 11, 28), F = { kind: "flights", from: "LIS", to: "JFK", start: "2027-01-05" }; let sent = 0, answer = () => Response.json({ data: { offers: [] } });
  const find = (s) => findOffers(env, bucketOf(), "u1", s, { now, fetchFn: async (u) => { sent++; return answer(u); } });
  assert.equal((await find(F)).ok, true); assert.equal(spent(env), dollars(0.005)); await find(F); assert.equal(spent(env), 2 * dollars(0.005));
  await find({ ...F, from: "Lisbon" }); await find({ kind: "hotels", latitude: 38.7, longitude: -9.1, start: "2027-01-05", end: "2027-01-07" }); assert.deepEqual([sent, spent(env)], [3, 2 * dollars(0.005)]);
  answer = () => new Response("{}", { status: 500 }); assert.match((await find(F)).error, /didn't answer/); assert.equal(spent(env), 2 * dollars(0.005));
  answer = () => { throw new DOMException("late", "TimeoutError"); }; await find(F); assert.equal(spent(env), 3 * dollars(0.005)); // (it may have been searched)
  await L.account(env, "u1", "open", { id: "all", est: 1 }); await L.account(env, "u1", "close", { id: "all", ticks: monthOf("pro") });
  sent = 0; assert.match((await find(F)).error, /plan|used/i); assert.equal(sent, 0);
});
