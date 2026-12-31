// MATE'S CALLS AND MEETINGS ON THE PLAN (2026-12-25; src/plan-lines.mjs): the real Worker with a pretend phone service, voice and meeting
// service. Nothing is dialled, nothing is paid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, sleep } from "./fixtures/cloud-rig.mjs";
import { fakeLines, SocketPair, PHONE_ENV, MEET_ENV, uses } from "./fixtures/fake-lines.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { lineAsk } from "../container/gloopy-lines.mjs";
import { dollars, ABROAD_MINUTE, monthOf } from "../src/plan-config.mjs";
import { lineStart, lineOver, lineCost, lineDropped } from "../src/plan-lines.mjs";
import { account } from "../src/plan-ledger.mjs";
import { planEnv, planSpace, member, KEYS } from "./plan-fakes.mjs";

const M = "local-1", CALL = lineAsk("phone_call", { op: "call", number: "+1 800 555 0199", who: "Luigi's", goal: "Move the table to 8.", at_night: true }), MEET = (at) => lineAsk("meeting", { op: "join", link: "https://meet.google.com/abc-defg-hij", title: "Weekly plan", ...(at ? { at: new Date(at).toISOString() } : {}) });
async function on(mode = "on", paid = true) {
  const r = await rig(), f = fakeLines(r.deps.fetchFn); r.f = f;
  Object.assign(r.env, PHONE_ENV, MEET_ENV, KEYS, { GLOOPY_ON: "on", GLOOPY_USERS: "me@x.y", CODER_USERS: "everyone", CODER_PLANS: mode, PLAN_ACCOUNT: planSpace() });
  Object.assign(r.deps, { fetchFn: f.fetch, socketPair: SocketPair, switching: (phone) => ({ status: 101, phone }), lineSaveMs: 5 });
  r.waits = []; r.raw = (q) => handleCoder(q, r.env, { waitUntil: (p) => r.waits.push(p) }, r.deps);
  if (paid) await member(r.env);
  r.ask = (ask) => r.json("gloopy/lines", { method: "POST", body: { chat: M, ask: { ...ask, ...(ask.at ? {} : { at: undefined }) } } });
  r.look = async (id) => (await r.json("gloopy/lines?chat=" + M + "&ids=" + id)).lines[id];
  // (As if it had last been asked about long ago.)
  r.old = async (id, set = {}) => { const k = "coder/u1/gloopy/lines/" + M + "/" + id + ".json", d = r.bucket.read(k); await r.bucket.put(k, JSON.stringify({ ...d, lookedAt: 0, ...(d.tellAt ? { tellAt: 1 } : {}), ...set })); };
  r.plan = () => r.env.PLAN_ACCOUNT.of("u1") || {}; r.used = () => (r.plan().month || {}).used || 0; r.lines = () => Object.values(r.plan().days || {}).reduce((a, d) => a + (d.lines || 0), 0);
  r.burn = async () => { await account(r.env, "u1", "open", { id: "all", est: 1 }); await account(r.env, "u1", "close", { id: "all", ticks: monthOf("pro") }); };
  return r;
}

test("a call counts its whole cost once, however often it is asked about and whoever says it is over", async () => {
  const r = await on(); try {
    const a = await r.ask(CALL); assert.equal(a.error, undefined, a.error); assert.equal(Object.values(r.plan().open).length, 1, "it holds its place while it goes"); assert.equal(r.used(), 0);
    await r.f.answer(r); uses(r.f.voices[0], "hang_up", { outcome: "done", summary: "Moved." }); await sleep(60); await r.f.over(r, "completed", 65); await r.f.over(r, "completed", 65); await Promise.all(r.waits);
    const d = await r.look(a.id); assert.equal(d.state, "done"); await Promise.all([r.look(a.id), r.look(a.id)]);
    assert.ok(d.cost > 0); assert.equal(r.used(), dollars(d.cost)); assert.equal(r.lines(), dollars(d.cost)); assert.deepEqual(r.plan().open, {});
  } finally { r.stop(); }
});
test("a call nobody answered, and one the phone service refused, cost nothing and hold nothing", async () => {
  const r = await on(); try {
    const a = await r.ask(CALL); await r.f.over(r, "no-answer", 0); await Promise.all(r.waits); assert.equal((await r.look(a.id)).state, "failed");
    r.f.refuse = { status: 400, code: 21211 }; assert.ok((await r.ask(CALL)).error); assert.equal(r.used(), 0); assert.deepEqual(r.plan().open, {});
  } finally { r.stop(); }
});
test("no plan, or used up: nothing is dialled or joined, and Mate is told why; one under way goes on", async () => {
  const none = await on("on", false); try { assert.match((await none.ask(CALL)).error, /no plan/); assert.match((await none.ask(MEET())).error, /no plan/); assert.equal(none.f.posts.length, 0); } finally { none.stop(); }
  const r = await on(); try {
    const a = await r.ask(MEET()); await r.burn(); assert.match((await r.ask(CALL)).error, /You've used/); assert.equal(r.f.calls.length, 0);
    const [bot] = [...r.f.guests.keys()], now = Date.now(); r.f.stage(bot, "in_call_recording", null, now - 3_600_000); await r.old(a.id); assert.equal((await r.look(a.id)).state, "on");
    r.f.stage(bot, "call_ended", "call_ended_by_host", now); r.f.stage(bot, "done", null, now); await r.old(a.id); await r.look(a.id); await r.old(a.id); assert.equal((await r.look(a.id)).state, "done");
    assert.equal(r.used(), monthOf("pro") + dollars(0.65)); await r.look(a.id); assert.equal(r.used(), monthOf("pro") + dollars(0.65));
  } finally { r.stop(); }
});
test("a meeting booked for later holds nothing till then; used up by then, it is called off and says why", async () => {
  const r = await on(); try {
    const at = Date.now() + 3 * 3_600_000, a = await r.ask(MEET(at)); assert.equal(a.state, "planned", JSON.stringify(a)); assert.equal(Object.values(r.plan().open)[0].est, 0); await r.burn();
    await r.old(a.id); assert.equal((await r.look(a.id)).state, "planned", "not before its time"); await r.old(a.id, { joinAt: Date.now() + 60_000 });
    const d = await r.look(a.id); assert.equal(d.state, "failed"); assert.match(d.why, /You've used/); assert.equal(r.f.guests.size, 0); assert.equal(r.used(), monthOf("pro"));
  } finally { r.stop(); }
});
test("the chat deleted while one goes on: what it came to so far is counted", async () => {
  const r = await on(); try {
    const a = await r.ask(MEET()); await r.old(a.id, { state: "on", startedAt: Date.now() - 1_800_000 }); await r.json("gloopy/lines", { method: "POST", body: { chat: M, drop: true } });
    assert.ok(Math.abs(r.used() - dollars(0.325)) < dollars(0.01), String(r.used())); assert.deepEqual(r.plan().open, {});
  } finally { r.stop(); }
});
test("only counted, or off: nothing is refused; off, nothing is written either", async () => {
  for (const mode of ["count", "off"]) { const r = await on(mode, false); try {
    const a = await r.ask(CALL); assert.equal(a.error, undefined); await r.f.answer(r); await r.f.over(r); await sleep(40); await Promise.all(r.waits); await r.old(a.id, { over: { at: 1, status: "completed", seconds: 65 } }); await r.look(a.id);
    if (mode === "count") assert.ok(r.lines() > 0); else assert.equal(r.env.PLAN_ACCOUNT.calls, 0);
  } finally { r.stop(); } }
});
test("a call abroad adds its phone part; a three-hour meeting outlives the time an answer may take; an account that can't be checked dials nothing", async () => {
  assert.equal(lineCost({ cost: 0.16, seconds: 61, more: true }), dollars(0.16) + 2 * ABROAD_MINUTE);
  const env = await member(planEnv()), now = Date.now(), m = { uid: "u1", id: "m1", kind: "meeting", email: "a@x.test" }; assert.equal(await lineStart(env, m, 10_800, now), "");
  await account(env, "u1", "may", {}, now + 4 * 3_600_000); await lineOver(env, { ...m, cost: 1.95 }, now + 4 * 3_600_000); assert.equal(env.PLAN_ACCOUNT.of("u1").month.used, dollars(1.95));
  await lineDropped(env, null, now); env.PLAN_ACCOUNT.fail = true; assert.match(await lineStart(env, { ...m, id: "m2" }, 60, now), /could not be checked/);
});
test("a call the person takes over is two calls, and both are counted: the second by its own minutes, dearer when their phone is abroad", async () => {
  const { settleCall } = await import("../src/gloopy-lines.mjs"), T = Date.UTC(2027, 0, 5), base = { kind: "call", at: T, joined: T, country: "US", state: "on", bridged: { at: T + 60_000, how: "left", seconds: 60 }, over: { at: T + 600_000, status: "completed", seconds: 600 } };
  const plain = settleCall(base, T + 700_000).cost, took = (home) => settleCall({ ...base, state: "taken", taken: { at: T + 60_000, home } }, T + 700_000);
  assert.equal(plain, 0.26); assert.equal(took(true).cost, 0.39); assert.equal(took(false).cost, 1.61); assert.equal(took(true).why, "You took it over.");
  const r = await on();
  try {
    const { id } = await r.ask(CALL); await r.f.answer(r);
    assert.equal((await r.json("gloopy/lines/" + id, { method: "POST", body: { chat: M, do: "take", number: "+1 415 555 0132" } })).line.state, "taken");
    const { taken } = r.bucket.read("coder/u1/gloopy/lines/" + M + "/" + id + ".json"); assert.equal(taken.home, true); assert.ok(taken.at > 0);
    await r.f.over(r, "completed", 65); await Promise.all(r.waits); const d = await r.look(id);
    assert.ok(d.cost >= 0.05, d.cost + ": two minutes of the first call, one of the second"); assert.equal(r.used(), dollars(d.cost)); assert.deepEqual(r.plan().open, {});
  } finally { r.stop(); }
});
