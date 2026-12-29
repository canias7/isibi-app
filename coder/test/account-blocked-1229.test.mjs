// A BLOCKED ACCOUNT, AT EVERY PLACE THAT WOULD LET IT IN (2026-12-29; the mark: src/coder-account-scope.mjs, made by src/admin-door.mjs). Nothing of it is
// deleted: with the mark gone all of it works again. The real Worker with fakes around it. No network, no key, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { block, unblock } from "../src/admin-door.mjs";
import { blockedKey, BLOCKED_WORDS } from "../src/coder-account-scope.mjs";
import { placeShut } from "../src/team-place.mjs";
import { proofFor, makeTicket, makeRouteTicket, readRouteTicket } from "../src/coder-auth.mjs";
import { handleSignin } from "../src/coder-signin.mjs";
import { handleOAuth } from "../src/coder-oauth.mjs";
import { handleMfa } from "../src/coder-twofactor.mjs";
import { handleModel, modelPass, MODEL_PATH } from "../src/coder-model-gate.mjs";
import { egressPass } from "../src/coder-egress.mjs";
import { gitPass } from "../src/coder-git.mjs";
import { livePass } from "../src/coder-live.mjs";
import { DESKTOP_HEADER, DESKTOP_PATH, DESKTOP_INSTALLS_PATH } from "../src/coder-local.mjs";
import { pagePass, publicPass, dbPass } from "../src/gloopy-pages.mjs";
import { voicePass, readPass, talkMeter } from "../src/plan-voice.mjs";
import { findLink, changeList } from "../src/coder-artifacts.mjs";
import { findInvite, makeInvite } from "../src/coder-artifact-share.mjs";
import { triggerHookCall, skipMissed as skipCoder, githubTriggerEvent, TRIGGER_HOOKS, ghIndexKey } from "../src/coder-schedules.mjs";
import { skipMissed as skipMates, changeSchedules, schedulesKey, DUE_PREFIX } from "../src/gloopy-schedules.mjs";
import { watchTick, WATCH_DUE } from "../src/gloopy-watches.mjs";
import { world, bucket as teamBucket } from "./team-fakes.mjs";
import { world as secure } from "./secure-fakes.mjs";
import { talk } from "./messages-fakes.mjs";
import { rig } from "./fixtures/mate-rig.mjs";
import { PHONE_ENV } from "./fixtures/fake-lines.mjs";
import { LINES_PREFIX, linesTick } from "../src/gloopy-lines.mjs";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { alertsRig } from "./fixtures/alerts-rig.mjs";

const BY = "owner@example.com", MIN = 60_000;
const run = (name, f, o) => test(name, async () => { const w = world({ more: { ADMIN_EMAILS: BY }, ...o }); try { await f(w); } finally { w.end(); } });
const shut = async (w, uid) => { const r = await block(w.env, { uid, why: "Test", by: BY }); assert.equal(r.ok, true, JSON.stringify(r)); }, open = async (w, uid) => { const r = await unblock(w.env, { uid, why: "Test", by: BY }); assert.equal(r.ok, true, JSON.stringify(r)); };
const isBlocked = (r, status = 403) => { assert.equal(r.status, status, JSON.stringify(r.d)); assert.equal(r.d.blocked, true); assert.equal(r.d.error, BLOCKED_WORDS); };
// (The rigs' people are "u1" and "u2"; a mark is for ids as the live ones are: U is the first one under such an id.)
const U = "11111111-1111-4111-8111-111111111111";
async function real(r) {
  const as = r.deps.authUser; r.deps.authUser = async (q) => { const u = await as(q); return u && u.id === "u1" ? { ...u, id: U } : u; };
  for (const [k, o] of [...r.bucket.m]) if (/\bu1\b/.test(k + " " + o.text)) { r.bucket.m.delete(k); r.bucket.m.set(k.replace(/\bu1\b/g, U), { ...o, text: o.text.replace(/\bu1\b/g, U) }); }
  return r;
}
const mark = (r, uid = U) => r.bucket.put(blockedKey(uid), JSON.stringify({ at: 1, why: "Test" })), unmark = (r, uid = U) => r.bucket.delete(blockedKey(uid));

run("every signed-in call: refused in one plain sentence, at once, and answered again once it is opened", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"); assert.equal((await ana.get("/profile")).status, 200); await leo.get("/profile");
  await shut(w, ana.id);
  const calls = [["GET", "/profile"], ["GET", "/projects"], ["POST", "/projects", {}], ["POST", "/projects/abc12345/message", { text: "hi" }], ["GET", "/settings"], ["GET", "/gloopy"], ["GET", "/schedules"], ["GET", "/connectors"], ["GET", "/team"], ["POST", "/team", { name: "x", every: "month" }], ["GET", "/plan"], 
    ["POST", "/feedback", { title: "x" }], ["POST", "/voice/session", {}], ["POST", "/account/delete", { confirm: "x" }], ["GET", "/nothing-here"]];
  for (const [m, p, b] of calls) { const r = await ana.call(m, p, b); assert.equal(r.status, 403, p); isBlocked(r); }
  // The desktop app's own addresses, with its credential or without; Remote Control; the runner's calls.
  const app = { [DESKTOP_HEADER]: "a".repeat(32) + "." + "b".repeat(43), "x-coder-desktop-app": "1", "x-coder-local-chat": "local-12345678" };
  for (const p of [DESKTOP_PATH, DESKTOP_INSTALLS_PATH, MODEL_PATH, "/api/coder/environment", "/api/coder/mcp-calls", "/api/coder/remote/poll", "/api/coder/desktop/vault"].map((x) => x.replace("/api/coder", ""))) {
    const r = await ana.call("POST", p, { install: "a".repeat(32) }, { headers: app }); assert.ok(r.status === 403 || r.status === 404, p + " " + r.status); if (r.status === 403) assert.equal(r.d.error, BLOCKED_WORDS, p);
  }
  isBlocked(await ana.call("POST", MODEL_PATH.replace("/api/coder", ""), {}, { headers: app })); isBlocked(await ana.call("POST", DESKTOP_PATH.replace("/api/coder", ""), { install: "a".repeat(32) }, { headers: app }));
  assert.equal((await leo.get("/profile")).status, 200, "nobody else");
  await open(w, ana.id); assert.equal((await ana.get("/profile")).status, 200);
});

run("storage that can't be read: a moment's trouble is not seen; longer, \"try again\" and nobody is signed out or let in", async (w) => {
  const ana = w.as("ana"); await ana.get("/profile"); const get = w.bucket.get; let bad = 2;
  w.bucket.get = async (k, ...a) => { if (k === blockedKey(ana.id) && bad-- > 0) throw new Error("R2"); return get(k, ...a); };
  assert.equal((await ana.get("/profile")).status, 200, "two failed reads: tried again");
  bad = 1e9; const r = await ana.get("/profile"); assert.equal(r.status, 503); assert.ok(!r.d.blocked && !r.d.ended);
  await assert.rejects(placeShut(w.env, ana.id)); w.bucket.get = get; assert.equal((await ana.get("/profile")).status, 200);
});

run("one more small read for a call, not more", async (w) => {
  const ana = w.as("ana"); await ana.get("/profile"); let n = 0; const get = w.bucket.get; w.bucket.get = (k, ...a) => { if (k === blockedKey(ana.id)) n++; return get(k, ...a); };
  await ana.get("/profile"); assert.equal(n, 1);
});

run("signing in: an emailed code, a refresh, Google or GitHub, and two-factor", async (w) => {
  const ana = w.as("ana", "ana@example.com"); await ana.get("/profile"); await shut(w, ana.id);
  const session = { access_token: ana.token, refresh_token: "rt2", expires_in: 3600, user: { id: ana.id, email: ana.email } }, sb = async () => Response.json(session);
  const ask = async (p, b) => { const r = await handleSignin(new Request("https://gofarther.dev/api/auth/" + p, { method: "POST", body: JSON.stringify(b) }), w.env, { fetchFn: sb }); return { status: r.status, d: await r.json() }; };
  const verify = async () => ask("verify", { email: ana.email, code: "123456", type: "email", ticket: await makeTicket(w.env, ana.email, "email") }), refresh = async () => ask("refresh", { refresh_token: "rt", proof: await proofFor(w.env, "sid-ana") });
  isBlocked(await verify()); const f = await refresh(); isBlocked(f, 401); assert.equal(f.d.ended, true); assert.ok(!JSON.stringify(f.d).includes("rt2"), "no new session");
  const flow = async (desktop) => { const s = "S".repeat(43); await w.bucket.put("coder/oauth/flow/" + s + ".json", JSON.stringify({ h: "h".repeat(43), provider: "google", desktop, verifier: "v", x: Date.now() + MIN })); return handleOAuth(new Request("https://gofarther.dev/api/auth/oauth/callback?s=" + s + "&code=C"), w.env, { fetchFn: sb }); };
  assert.equal((await flow(false)).headers.get("location"), "/#gf_oauth_error=blocked"); const page = await flow(true); assert.ok(!page.headers.get("location")); assert.match(await page.text(), /This account is blocked/); assert.deepEqual(w.bucket.keys("coder/oauth/done/"), []);
  // (Blocked between its return and the page's asking.)
  const k = "K".repeat(43), i = "I".repeat(43); await w.bucket.put("coder/oauth/done/" + i + ".json", JSON.stringify({ h: createHash("sha256").update(k).digest("base64url"), session, proof: "p", x: Date.now() + MIN }));
  const c = await handleOAuth(new Request("https://gofarther.dev/api/auth/oauth/claim", { method: "POST", body: JSON.stringify({ id: i, k }) }), w.env, { fetchFn: sb }); isBlocked({ status: c.status, d: await c.json() });
  for (const [a, status] of [["status", 403], ["enroll", 403], ["enable", 403], ["off", 403], ["trust", 409]]) { const r = await handleMfa(new Request("https://gofarther.dev/api/auth/mfa/" + a, { method: "POST", headers: { authorization: "Bearer " + ana.token, "x-coder-proof": await proofFor(w.env, "sid-ana"), "content-type": "application/json" }, body: "{}" }), w.env, { fetchFn: async () => Response.json({ id: ana.id, email: ana.email, factors: [] }) }); const d = await r.json(); isBlocked({ status: r.status, d }, status); }
  await open(w, ana.id); assert.equal((await verify()).status, 200); assert.equal((await refresh()).status, 200); assert.match((await flow(false)).headers.get("location"), /^\/#gf_oauth=/);
});

test("a company's own sign-in lets a blocked person in neither way", async () => {
  const w = secure(); try {
    const t = await w.withSso(), leo = await w.join(t.owner, t.id, "leo@sunny-shop.com"); assert.equal(await w.pass(leo, t.id, { email: leo.email }), "ok");
    // (The person's own account blocked while the company's page is open.)
    const a = await w.call("/api/coder/team/" + t.id + "/security/go", { who: leo, body: { from: "web" } }); assert.ok(a.d.url);
    await w.env.CODER_BUCKET.put(blockedKey(leo.uid), "{}"); assert.match((await w.call(w.company(a.d.url, { email: leo.email }))).to, /gf_sso(_error)?=blocked/);
    assert.equal((await w.call("/api/coder/team/" + t.id + "/security/go", { who: leo, body: { from: "web" } })).status, 403);
    await w.env.CODER_BUCKET.delete(blockedKey(leo.uid)); assert.equal(await w.pass(leo, t.id, { email: leo.email }), "ok");
  } finally { w.close(); }
});

run("every pass and ticket handed out before stops at the next call, and is good again after", async (w) => {
  const ana = w.as("ana"), uid = ana.id, chat = uid + "/p-abc12345", now = Date.now(); await ana.get("/profile");
  const ticket = await makeRouteTicket(w.env, uid, 1), voice = await voicePass(w.env, uid, "grok-voice-3.0"), model = await modelPass(w.env, chat, 1, now + 9e6), passes = {
    route: async () => !!(await readRouteTicket(w.env, ticket)), voice: async () => !!(await readPass(w.env, voice.token)), model: async () => !!(await modelPass(w.env, chat, 1, now + 9e6)), egress: async () => !!(await egressPass(w.env, chat, 1)), git: async () => !!(await gitPass(w.env, chat, 1, now + 9e6)), live: async () => !!(await livePass(w.env, chat, 1)),
    page: async () => !!(await pagePass(w.env, uid, "p1", now + 9e6)), public: async () => !!(await publicPass(w.env, uid, "p1")), database: async () => !!(await dbPass(w.env, uid, "p1")) };
  for (const [k, f] of Object.entries(passes)) assert.equal(await f(), true, k);
  await shut(w, uid); assert.equal(await placeShut(w.env, uid), "blocked"); for (const [k, f] of Object.entries(passes)) assert.equal(await f(), false, k);
  let asked = 0; const r = await handleModel(new Request("https://x" + MODEL_PATH, { method: "POST", headers: { "x-coder-chat": chat, "x-coder-turn": "1", "x-coder-pass": model, "x-coder-until": String(now + 9e6) }, body: "{}" }), w.env, { fetchFn: async () => { asked++; return new Response("{}"); } }); assert.ok(r.status >= 400); assert.equal(asked, 0, "no AI call");
  await open(w, uid); for (const [k, f] of Object.entries(passes)) assert.equal(await f(), true, k);
  // A talk that is on ends within a minute.
  let said = "", t = 0; const m = talkMeter({ ...w.env, CODER_PLANS: "count" }, uid, { onStop: (x) => { said = x; }, now: () => t, timer: () => 1, untimer: () => {} }); assert.equal(await m.start(), null, "not on a plan that is used up"); t = MIN; await m.roll(); assert.equal(said, ""); await shut(w, uid); t = 2 * MIN; await m.roll(); assert.equal(said, BLOCKED_WORDS);
});

run("its places in teams; the team and everybody else in it go on", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), at = await w.join(t, ana, leo), o = { team: t.id }; assert.equal((await leo.get("/profile", o)).status, 200);
  await shut(w, leo.id); for (const p of ["/profile", "/projects", "/team/" + t.id]) isBlocked(await leo.get(p, o)); assert.equal(await placeShut(w.env, at.place), "blocked"); assert.equal(!!(await egressPass(w.env, at.place + "/p-abc12345", 1)), false);
  assert.equal((await ana.get("/profile", o)).status, 200); assert.equal((await ana.get("/team/" + t.id)).status, 200);
  await open(w, leo.id); assert.equal((await leo.get("/profile", o)).status, 200); assert.equal(await placeShut(w.env, at.place), false);
  // (Only the place's mark there, or only the account's: shut both ways.)
  await w.bucket.put(blockedKey(leo.id), "{}"); assert.equal((await leo.get("/profile", o)).status, 403); await w.bucket.delete(blockedKey(leo.id)); await w.bucket.put(blockedKey(at.place), "{}"); assert.equal((await leo.get("/profile", o)).status, 403);
});

test("Messages in a team: an open line ends at once, and nothing is read or written until it is opened again", async () => {
  const w = talk({ more: { ADMIN_EMAILS: BY } }); try {
    const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); const m = w.at(leo, t), all = await m.all(), line = await m.line(), hers = await w.at(ana, t).line(); assert.equal(line.open, true); assert.equal((await m.say(all, "one")).status, 200);
    await shut(w, leo.id); assert.equal(line.open, false, "closed at once"); isBlocked(await m.say(all, "two")); isBlocked(await m.get("/start")); assert.equal((await w.at(ana, t).say(all, "three")).status, 200); assert.ok(!JSON.stringify(line.got).includes("three")); void hers;
    await open(w, leo.id); assert.equal((await m.say(all, "four")).status, 200);
  } finally { w.end(); }
});

test("what it shared by link: not there while it is blocked, there again after", async () => {
  const b = teamBucket(), u = "33333333-3333-4333-8333-000000000001"; await b.put("coder/page-links/" + "l".repeat(22) + ".json", JSON.stringify({ uid: u, id: "pabcdefghij" })); const { token } = await makeInvite(b, u, "pabcdefghij", "viewer"); await changeList(b, u, () => [{ id: "pabcdefghij", link: "l".repeat(22), title: "x" }]);
  const link = () => findLink(b, "l".repeat(22)), invite = () => findInvite(b, token), l = await link(), i = await invite(); assert.ok(l && i);
  await b.put(blockedKey(u), "{}"); assert.equal(await link(), null); assert.equal(await invite(), null); await b.delete(blockedKey(u)); assert.deepEqual(await link(), l); assert.deepEqual(await invite(), i);
});

test("a scheduled task's web address: 403 while blocked (not 404: it works again after)", async () => {
  const w = world(); try {
    const u = "33333333-3333-4333-8333-000000000001", hook = "hook_" + "a".repeat(16), call = () => triggerHookCall(new Request("https://x/", { method: "POST", headers: { authorization: "Bearer x" } }), w.env, { coder: async () => { throw new Error("never"); } }, w.bucket, hook).then((r) => r, () => null);
    await w.bucket.put(TRIGGER_HOOKS + hook + ".json", JSON.stringify({ uid: u, email: "a@b.co", trigger: "t1", hash: "0" }));
    const r = await triggerHookCall(new Request("https://x/", { method: "POST" }), w.env, {}, hook).catch(call); await w.bucket.put(blockedKey(u), "{}"); const s = await triggerHookCall(new Request("https://x/", { method: "POST" }), w.env, {}, hook);
    assert.ok(!r || r.status !== 403); assert.equal(s.status, 403); assert.doesNotMatch(await s.text(), /block/i, "whoever calls isn't told why");
  } finally { w.end(); }
});

test("in the cloud: nothing due runs, its computer is put to sleep at the next tick, and unblocked nothing starts all at once", async () => {
  const r = await real(await rig()); try {
    await r.json("gloopy"); r.answer = () => say1("Read."); const key = schedulesKey(U), one = r.schedule(U); await changeSchedules(r.bucket, U, "me@x.y", (d) => { d.items.push(one); });
    await mark(r); const kept = r.bucket.m.get(key).text; for (let i = 0; i < 3; i++) assert.equal((await r.tick()).status, 200); assert.equal(r.seen.length, 0, "no AI call"); assert.equal(r.bucket.m.get(key).text, kept); assert.ok(r.bucket.m.has(DUE_PREFIX + U + ".json"), "its schedule stays");
    // Unblocked: what was missed is passed over and said; the next one is in the future.
    assert.equal(await skipMates(r.bucket, U), 1); await unmark(r); await r.tick(); assert.equal(r.seen.length, 0); const d = r.bucket.read(key); assert.ok(d.items[0].next > Date.now()); assert.match(JSON.stringify(d), /The account was blocked/); assert.equal(await skipMates(r.bucket, U), 0);
    // At work when it is blocked: the computer rests at the next tick, and the record of the job stays.
    r.hold = () => true; await r.send("gloopy-main", "long work"); await r.gate(); await mark(r); r.calls.length = 0; await r.tick(); assert.ok(r.calls.some((c) => /rest|renew/.test(c)), JSON.stringify(r.calls)); assert.ok([...r.bucket.m.keys()].some((k) => k.startsWith("coder/running-jobs/" + U))); await unmark(r);
    // The other account's is never touched.
    await mark(r); r.open(); await new Promise((ok) => setTimeout(ok, 300)); await r.json("gloopy", { user: "u2" }); const n = r.seen.length, z = await r.send("gloopy-main", "hello", { user: "u2" }); assert.equal(z.status, 200, JSON.stringify(z)); assert.ok(!z.queued, JSON.stringify(z)); await r.until("gloopy-main", "u2"); assert.ok(r.seen.length > n);
    // The list of blocked accounts can't be read: the tick is refused, not taken, and comes again.
    const list = r.bucket.list; r.bucket.list = async (o) => { if (/blocked/.test(o.prefix)) throw new Error("R2"); return list(o); }; await assert.rejects(async () => { const x = await r.tick(); if (x.status >= 500) throw new Error("refused"); }); r.bucket.list = list; assert.equal((await r.tick()).status, 200);
  } finally { r.stop(); }
});
const say1 = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });

test("Coder's schedules missed while blocked: a repeating one goes on from its next time, a one-time one is over and says so, a loop wakes a little later", async () => {
  const b = teamBucket(), now = Date.UTC(2026, 11, 29, 12), T = (id, more) => ({ id, name: id, enabled: true, cron: "0 9 * * *", tz: "UTC", next: now - 3600_000, prompt: "x", runs: [], hooks: [], at: 1, ...more });
  await b.put("coder/u1/triggers.json", JSON.stringify({ items: [T("trig_day000000001"), T("trig_once00000001", { once: now - 3600_000, cron: "" }), T("trig_later0000001", { next: now + 5000 })] })); await b.put("coder/trigger-due/u1.json", JSON.stringify({ uid: "u1", email: "a@b.co", next: now - 3600_000 }));
  const n = await skipCoder(b, "u1", now), t = b.json("coder/u1/triggers.json"), by = (id) => t && t.items.find((x) => x.id === id);
  assert.equal(n, 2); assert.equal(by("trig_day000000001").next, Date.UTC(2026, 11, 30, 9)); assert.deepEqual([by("trig_once00000001").enabled, by("trig_once00000001").next], [false, null]); assert.equal(by("trig_once00000001").runs.at(-1).result, "skipped"); assert.equal(by("trig_later0000001").next, now + 5000);
  assert.equal(await skipCoder(b, "u1", now), 0);
});

test("watches, webhooks from GitHub for a schedule: kept, and not run", async () => {
  const w = world(); try {
    const b = w.bucket, u = "33333333-3333-4333-8333-000000000001"; await b.put(blockedKey(u), "{}");
    await b.put(WATCH_DUE + u + ".json", JSON.stringify({ uid: u, email: "a@b.co", next: 1 })); await watchTick(w.env, { coder: async () => { throw new Error("never"); }, fetchFn: async () => { throw new Error("never"); } }).catch(() => {}); assert.ok(b.m.has(WATCH_DUE + u + ".json"));
    const rec = { uid: u, email: "a@b.co", trigger: "t1", hook: "h1", checked: true }; await b.put(ghIndexKey(REPO), JSON.stringify([rec])); assert.deepEqual(await githubTriggerEvent(w.env, { allowed: () => true, cloud: true }, "push", { repository: { full_name: REPO } }), []); assert.deepEqual(b.json(ghIndexKey(REPO)), [rec]);
  } finally { w.end(); }
});

test("@coder on GitHub: nothing starts and nothing is answered for a blocked account; after, it does", async () => {
  const r = await real(await ghRig()); try {
    let id = 0; const cm = () => r.g.hook("issue_comment", { action: "created", issue: { number: 5, pull_request: { url: "x" }, title: "Two" }, comment: { id: ++id, user: { login: "ana", type: "User" }, body: "@coder say hello" }, sender: { login: "ana", type: "User" } });
    await mark(r); await cm(); await r.tick(); assert.equal(r.g.jobs().length, 0); assert.equal(r.g.posts.length, 0); assert.equal(r.seen.length, 0);
    await unmark(r); r.answer = () => say1("Hello."); await cm(); await r.tick(); await r.settle(); await r.tick(); assert.equal(r.seen.length, 1); assert.match(r.g.posts.at(-1).b.body, /Hello\./);
  } finally { r.stop(); }
});

test("alerts: what happens while it is blocked starts nothing and asks no AI; the alert stays, and works after", async () => {
  const r = await real(await alertsRig()); try {
    const m = await r.make({ title: "Reviews" }); assert.equal(m.status, 200, JSON.stringify(m)); r.reads.length = 0;
    await mark(r); await r.g.hook("pull_request", r.opened()); r.due(); await r.minute(); await r.minute(Date.now() + 2 * MIN); assert.equal(r.chats().length, 0); assert.equal(r.reads.length, 0); assert.equal(r.db.rows("SELECT 1 FROM alerts").length, 1);
    await unmark(r); await r.g.hook("pull_request", r.opened({ title: "After" })); assert.equal(r.chats().length, 1); await r.settle();
  } finally { r.stop(); }
});

test("a page's wake, a waiting message and a Mate's web address: nothing starts", async () => {
  const r = await real(await rig()); try {
    await r.json("gloopy"); r.hold = () => true; await r.send("gloopy-main", "first"); await r.gate(); const b = (await r.json("gloopy/chats", { method: "POST" })).project.id; assert.equal((await r.send(b, "second")).queued, true);
    await mark(r); r.open(); const n = r.seen.length; for (let i = 0; i < 4; i++) { await new Promise((ok) => setTimeout(ok, 60)); await r.tick(); } assert.equal(r.seen.length, n, "the waiting message stays where it is"); assert.equal(r.queue(b, U).length, 1);
    const hook = "h" + "a".repeat(20); await r.bucket.put("coder/gloopy-hooks/" + hook + ".json", JSON.stringify({ uid: U, email: "me@x.y", id: "s1" }));
    const { handleCoder } = await import("../src/coder-routes.mjs"), c = await handleCoder(new Request("https://gofarther.dev/api/coder/gloopy-hook/" + hook, { method: "POST" }), r.env, {}, r.deps); assert.equal(c.status, 403); assert.doesNotMatch(await c.text(), /blocked/i);
    await unmark(r); await r.settle(); assert.equal(r.queue(b, U).length, 0, "and goes once it is opened"); assert.ok(r.seen.length > n);
  } finally { r.stop(); }
});

test("a phone call that is on when it is blocked is hung up at the next tick; its record stays, and the Mate hears of it after", async () => {
  const b = teamBucket(), id = "c" + "a".repeat(16), key = LINES_PREFIX + U + ".json", posts = [], now = Date.now(), L = { env: PHONE_ENV, bucket: b, fetchFn: async (u, i = {}) => { posts.push(String(u) + " " + String(i.body || "")); return Response.json({}); } };
  await b.put(key, JSON.stringify({ uid: U, email: "me@x.y", day: "", open: [{ id, mate: "gloopy-main", kind: "call", ref: "CA1" }] })); await b.put("coder/" + U + "/gloopy/lines/gloopy-main/" + id + ".json", JSON.stringify({ id, uid: U, mate: "gloopy-main", kind: "call", state: "on", at: now }));
  const out = await linesTick(L, async () => { throw new Error("never"); }, { blocked: new Set([U]) }, now); assert.equal(out.told, 0); assert.equal(posts.length, 1, JSON.stringify(posts)); assert.match(posts[0], /CA1.*Status=completed/); assert.equal(b.json(key).open.length, 1);
});
