// WHAT THE PLAN STOPS AND WHAT IT NEVER LOSES (2026-12-25), through the real routes: chats, schedules, reading, deleting, voice. A
// stand-in model; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { rig } from "./fixtures/mate-rig.mjs";
import { ghRig } from "./fixtures/github-stand-in.mjs";
import { put, say } from "./fixtures/cloud-rig.mjs";
import { writeSchedules, readSchedules } from "../src/gloopy-schedules.mjs";
import { GLOOPY_ID } from "../container/gloopy-chats.mjs";
import { voicePass, readPass, voiceLine, talkMeter, VOICE_LINE_PATH } from "../src/plan-voice.mjs";
import { VOICE_MINUTE, VOICE_TEXT, PLAN, monthOf } from "../src/plan-config.mjs";
import { accountDeleteRoute } from "../src/coder-account-delete.mjs";
import { handleLegal } from "../src/coder-legal.mjs";
import { apiErrorText } from "../container/coder-model.mjs";
import { stopAnswer } from "../src/plan-meter.mjs";
import { account } from "../src/plan-ledger.mjs";
import { planEnv, planSpace, member, KEYS } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const plansOnIn = (r, mode = "on") => { Object.assign(r.env, { CODER_PLANS: mode, PLAN_ACCOUNT: planSpace(), XAI_API_KEY: "k", ...KEYS, CODER_USERS: "everyone" }); };
const burn = async (env, uid = "u1", times = 1) => { await account(env, uid, "open", { id: "all", est: 1 }); await account(env, uid, "close", { id: "all", ticks: monthOf("pro") * times }); };

test("Mate: no plan starts nothing and keeps everything readable; with a plan it works; off, as before", async () => {
  const r = await rig(); try {
    await r.json("gloopy"); assert.equal((await r.send(GLOOPY_ID, "hello")).status, 200); await r.until(GLOOPY_ID); const had = r.seen.length;
    plansOnIn(r);
    const no = await r.send(GLOOPY_ID, "again"); assert.equal(no.status, 402); assert.equal(no.plan.which, "none"); assert.match(no.error, /no plan yet/);
    assert.equal(r.seen.length, had); assert.equal((await r.json("projects/" + GLOOPY_ID)).status, 200); assert.equal((await r.json("projects")).status, 200);
    await member(r.env); assert.equal((await r.send(GLOOPY_ID, "again")).status, 200); await r.until(GLOOPY_ID); assert.ok(r.seen.length > had);
    plansOnIn(r, "count"); assert.equal((await r.send(GLOOPY_ID, "counted only")).status, 200); await r.until(GLOOPY_ID);
  } finally { r.stop(); }
});
test("Mate's schedule at the limit: waits, says so once, runs once when it can", async () => {
  const r = await rig(); try {
    await r.json("gloopy"); await r.send(GLOOPY_ID, "hello"); await r.until(GLOOPY_ID); plansOnIn(r); await member(r.env); await burn(r.env); const had = r.seen.length;
    await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1")] });
    for (let i = 0; i < 4; i++) await r.tick();
    assert.equal(r.seen.length, had); assert.equal(r.events(GLOOPY_ID).filter((e) => /Paused “News”/.test(e.text || "")).length, 1);
    const it = (await readSchedules(r.bucket, "u1")).items[0]; assert.ok(it.held && it.next < Date.now(), "still due");
    // (Days later, the plan starts again.)
    r.env.PLAN_ACCOUNT = planSpace(); await member(r.env); await r.tick(); await r.until(GLOOPY_ID); await r.tick(); await r.tick();
    assert.equal(r.words().filter((w) => /Read the news/.test(w)).length, 1); assert.equal((await readSchedules(r.bucket, "u1")).items[0].held, undefined);
  } finally { r.stop(); }
});
test("Coder's scheduled task at the limit: waits, its history says so once, runs once when it can; Run now says why not", async () => {
  const r = await ghRig(); try {
    const make = await r.json("schedules", { method: "POST", body: { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *" } } }); assert.equal(make.status, 200);
    plansOnIn(r); await member(r.env); await burn(r.env); const read = () => r.bucket.read("coder/u1/triggers.json");
    const t = read(); t.items[0].next = Date.now() - 60_000; await put(r, "coder/u1/triggers.json", t); const d = r.bucket.read("coder/trigger-due/u1.json"); await put(r, "coder/trigger-due/u1.json", { ...d, next: 1 });
    for (let i = 0; i < 3; i++) await r.tick(); await r.settle(); assert.equal(r.seen.length, 0); assert.ok(read().items[0].held); assert.equal(JSON.stringify(read()).match(/Waiting\. You've used/g).length, 1, JSON.stringify(read()));
    r.answer = () => say("Hi."); r.env.PLAN_ACCOUNT = planSpace(); await member(r.env); const d2 = r.bucket.read("coder/trigger-due/u1.json"); if (d2) await put(r, "coder/trigger-due/u1.json", { ...d2, next: 1 });
    for (let i = 0; i < 3; i++) { await r.tick(); await r.settle(); } assert.equal(r.seen.length, 1); assert.equal(read().items[0].held, undefined);
  } finally { r.stop(); }
});
test("the limit's words reach the chat as they are", async () => {
  const body = await stopAnswer({ which: "month", resetsAt: Date.UTC(2027, 0, 4) }).text(), e = Object.assign(new Error("AI call failed: 402 " + body.slice(0, 160)), { status: 402 });
  assert.match(apiErrorText(e), /^You've used all of this month's plan\.$/); assert.doesNotMatch(apiErrorText(e), /API Error|\{/);
});
test("a voice pass: this account's, for two minutes, not to be changed", async () => {
  const env = planEnv("on", { CODER_TOKEN_KEY: "t".repeat(40), CODER_PUBLIC_URL: "https://test.gofarther.dev" }), now = Date.now(), v = await voicePass(env, "u1", "grok-voice-3.0", now);
  assert.equal(v.url, "wss://test.gofarther.dev" + VOICE_LINE_PATH + "?model=grok-voice-3.0"); assert.deepEqual(await readPass(env, v.token, now), { uid: "u1", model: "grok-voice-3.0" });
  assert.equal(await readPass(env, v.token, now + 121_000), null); assert.equal(await readPass({ CODER_TOKEN_KEY: "z".repeat(40) }, v.token, now), null);
  const other = await voicePass(env, "u2", "grok-voice-3.0", now); assert.equal(await readPass(env, other.token.split(".")[0] + "." + v.token.split(".")[1], now), null);
});
test("a talk is counted by the minute, and ends when the plan is used up", async () => {
  const env = await member(planEnv()); let t = 0, stopped = "";
  const m = talkMeter(env, "u1", { onStop: (w) => { stopped = w; }, now: () => t, timer: () => 1, untimer: () => {} }); assert.equal(await m.start(), null);
  m.said("text"); t = 60_000; await m.roll(); t = 90_000; await m.end(); await m.end();
  assert.equal(env.PLAN_ACCOUNT.of("u1").month.used, Math.round(VOICE_MINUTE * 1.5) + VOICE_TEXT);
  const n = talkMeter(env, "u1", { onStop: (w) => { stopped = w; }, now: () => t, timer: () => 1, untimer: () => {} }); await n.start(); await burn(env, "u1", 2); await n.roll(); assert.match(stopped, /^You've used all of/);
});
test("the voice line: handed on both ways, the server's key never sent to the app, closed and counted once", async () => {
  const env = await member(planEnv("on", { CODER_TOKEN_KEY: "t".repeat(40) })), sock = () => { const l = {}; return { sent: [], l, accept() {}, send(x) { this.sent.push(x); }, close(c) { this.closed = c; }, addEventListener(k, f) { (l[k] = l[k] || []).push(f); }, on(k, e) { for (const f of l[k] || []) f(e); } }; };
  const here = sock(), ai = sock(); let asked = null; const v = await voicePass(env, "u1", "grok-voice-3.0");
  const req = (tok) => new Request("https://coder.gofarther.dev" + VOICE_LINE_PATH + "?model=x&conversation_id=c1", { headers: { upgrade: "websocket", "sec-websocket-protocol": "xai-client-secret." + tok } });
  const o = { fetchFn: async (u, i) => { asked = { u, i }; return { webSocket: ai }; }, pair: () => [sock(), here], upgraded: () => "up" };
  assert.equal(await voiceLine(req(v.token), env, null, o), "up"); assert.match(asked.u, /model=grok-voice-3\.0&conversation_id=c1$/);
  here.on("message", { data: '{"type":"x"}' }); ai.on("message", { data: "sound" }); assert.deepEqual(ai.sent, ['{"type":"x"}']); assert.deepEqual(here.sent, ["sound"]);
  here.on("close", { code: 1000 }); assert.equal(ai.closed, 1000); await new Promise((ok) => setTimeout(ok, 20)); assert.equal(Object.keys(env.PLAN_ACCOUNT.of("u1").open || {}).length, 0);
  assert.equal((await voiceLine(req("nope"), env, null, o)).status, 403); assert.equal((await voiceLine(req((await voicePass(env, "u9", "grok-voice-3.0")).token), env, null, o)).status, 402); assert.equal((await voiceLine(req(v.token), planEnv("off"), null, o)).status, 404);
});
test("the voice line: words sent as bytes are read and counted as those sent as text", async () => {
  // (As the runtime does it: bytes, or a Blob when nothing was said.)
  const env = await member(planEnv("on", { CODER_TOKEN_KEY: "t".repeat(40) })), sock = () => { const l = {}; return { binaryType: "blob", sent: [], accept() {}, send(x) { this.sent.push(typeof x === "string" ? x : x instanceof ArrayBuffer ? new TextDecoder().decode(x) : String(x)); }, close() {}, addEventListener(k, f) { (l[k] = l[k] || []).push(f); }, on(k, e) { for (const f of l[k] || []) f(e); }, frame(t) { const b = new TextEncoder().encode(t); this.on("message", { data: this.binaryType === "blob" ? new Blob([b]) : b.buffer }); } }; };
  const here = sock(), ai = sock(), v = await voicePass(env, "u1", "grok-voice-3.0"), words = JSON.stringify({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: "Hello" }] } });
  await voiceLine(new Request("https://coder.gofarther.dev" + VOICE_LINE_PATH, { headers: { upgrade: "websocket", "sec-websocket-protocol": "xai-client-secret." + v.token } }), env, null, { fetchFn: async () => ({ webSocket: ai }), pair: () => [sock(), here], upgraded: () => "up" });
  // (Closed also when a check fails, or the line would keep the test going.)
  try { for (let i = 0; i < 5; i++) here.frame(words); assert.deepEqual(ai.sent, Array(5).fill(words)); ai.frame("sound"); assert.deepEqual(here.sent, ["sound"]); } finally { here.on("close", { code: 1000 }); }
  await new Promise((ok) => setTimeout(ok, 20)); const used = env.PLAN_ACCOUNT.of("u1").month.used; assert.ok(used >= 5 * VOICE_TEXT && used < 5 * VOICE_TEXT + VOICE_MINUTE / 60, String(used));
});
test("deleting the account: the plan ends first; if that can't be done nothing is deleted; no plan, no obstacle", async () => {
  const U = "11111111-1111-4111-8111-111111111111", V = "22222222-2222-4222-8222-222222222222", S = fakeStripe(), gone = [], env = planEnv(); env.CODER_BUCKET = { async get() { return null; }, async put() { return {}; }, async head() { return null; }, async list() { return { objects: [{ key: "coder/" + U + "/a.json" }], truncated: false }; }, async delete(k) { gone.push(...[].concat(k)); } };
  const c = await (await S.fetch("https://api.stripe.com/v1/customers", { method: "POST", body: "metadata[uid]=" + U, headers: { authorization: "Bearer " + KEYS.STRIPE_SECRET_KEY } })).json(); await account(env, U, "customer", { id: c.id });
  S.subs.push({ id: "sub_1", customer: c.id, status: "active", items: { data: [] } });
  const del = (uid) => accountDeleteRoute(new Request("https://gofarther.dev/api/coder/account/delete", { method: "POST", body: '{"confirm":"DELETE"}', headers: { "content-type": "application/json", authorization: "Bearer t" } }), env, env.CODER_BUCKET, { id: uid, email: uid + "@x.test" }, { fetchFn: (u, i) => (String(u).startsWith("https://api.stripe.com") ? S.fetch(u, i) : Promise.resolve(new Response("{}", { status: 200 }))) });
  S.down = true; const no = await del(U); assert.equal(no.status, 502); assert.match((await no.json()).error, /nothing was deleted/); assert.equal(gone.filter((k) => k === "coder/" + U + "/a.json").length, 0);
  S.down = false; assert.equal((await del(U)).status, 200); assert.equal(S.subs[0].status, "canceled"); assert.ok(gone.includes("coder/" + U + "/a.json")); assert.equal((await del(V)).status, 200);
});
test("Privacy and Terms speak of paying only while plans are on", async () => {
  const get = async (p, plans) => handleLegal(new Request("https://gofarther.dev" + p), p, { plans }).text();
  for (const p of ["/terms", "/privacy"]) assert.doesNotMatch(await get(p, false), /Stripe|\$20/);
  assert.match(await get("/terms", true), /\$20 a month, or \$200 a year[\s\S]*plus tax[\s\S]*renews by itself, every month or every year[\s\S]*cancel any time[\s\S]*within 14 days of buying[\s\S]*Changes to the service/); assert.match(await get("/privacy", true), /never reaches us/); assert.doesNotMatch(await get("/terms", true), /trial/i);
});

test("PW-MV a Mate's voice chat with plans on: the line is this server's own address (counted), never the AI's; no plan, no talk and no new line; ending always works", async () => {
  const { mateVoiceRoute } = await import("../src/gloopy-voice.mjs"), { bucketOf } = await import("./fixtures/mate-rig.mjs");
  const env = planEnv("on", { CODER_TOKEN_KEY: "t".repeat(40), CODER_PUBLIC_URL: "https://coder.gofarther.dev" }), T = "taaaaaaaa1", b = bucketOf(); let out = 0;
  const go = (uid, body, e = env) => mateVoiceRoute(new Request("https://gofarther.dev/api/coder/voice/mate", { method: "POST", body: JSON.stringify(body) }), e, b, uid, Date.now(), async () => { out++; return new Response(JSON.stringify({ value: "s" })); }, "p@x.test");
  await member(env, "u1");
  assert.equal((await go("u1", { op: "start", talk: T, mate: "gloopy-main", name: "Rosa" })).status, 200);
  const p = await (await go("u1", { op: "line", talk: T })).json();
  assert.match(p.url, /^wss:\/\/gofarther\.dev\/api\/coder\/voice\/line\?model=/); assert.equal((await readPass(env, p.token)).uid, "u1"); assert.equal(out, 0, "no key was asked for");
  const no = await go("u9", { op: "start", talk: T, mate: "gloopy-main", name: "Rosa" }); assert.equal(no.status, 402); assert.ok((await no.json()).error);
  assert.equal((await go("u9", { op: "line", talk: T })).status, 402); assert.equal((await go("u9", { op: "end", talk: T })).status, 200);
  const off = await (await go("u1", { op: "line", talk: T }, planEnv("off"))).json(); assert.match(off.url, /^wss:\/\/api\.x\.ai\//); assert.equal(out, 1);
});

test("a task on this computer that waited for the plan starts in the place it waited in, for the account it waited for", async () => {
  const kept = new Map(), nothing = () => {}, code = readFileSync(new URL("../public/plans.js", import.meta.url), "utf8");
  // (The page as it loads in one place: what has to wait, and what starts once this place's plan has room.)
  const page = async (who, team, stopped, hold) => {
    const started = [], window = { gofartherDesktop: {}, addEventListener: nothing, dispatchEvent: nothing, Auth: { userId: () => who, team: () => team } };
    vm.runInNewContext(code, { window, document: { addEventListener: nothing, visibilityState: "visible" }, localStorage: { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, v) }, CustomEvent: class {}, setInterval: nothing, setTimeout: nothing, clearTimeout: nothing });
    window.gfPlan.onFree((name) => started.push(name)); window.gfPlan.use(async () => ({ status: 200, data: { ok: true, on: true, state: "active", stopped: stopped ? { which: "month" } : null } }), null);
    await window.gfPlan.stoppedNow(); if (hold) window.gfPlan.hold(hold); return started.join();
  };
  await page("ana", "aaaaaaaaaaaa", true, "team-news"); await page("ana", "", true, "my-news");
  assert.equal(await page("leo", "", false), ""); assert.equal(await page("ana", "", false), "my-news"); assert.equal(await page("ana", "", false), "");
  assert.equal(await page("ana", "aaaaaaaaaaaa", false), "team-news");
});
