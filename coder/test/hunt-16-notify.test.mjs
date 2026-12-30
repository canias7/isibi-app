// NOTIFICATIONS: a team message reaches the phone app too, quiet hours by the person's own clock, and every limit of a notification.
// Apple and Google are stand-ins; the keys are made here; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { changePush, readPush, cleanSub, pushesFor, notifyOwner, markSeen, keepNews, readNews, MAX_DEVICES, NOTIFY_MAX, NEWS_KEEP } from "../src/coder-push.mjs";
import { cleanNative } from "../src/coder-push-native.mjs";
import { pushTo, quietNow, cleanQuiet } from "../src/messages-notify.mjs";

const pem = (k) => k.privateKey.export({ type: "pkcs8", format: "pem" });
const KEYS = { APNS_KEY_P8: pem(generateKeyPairSync("ec", { namedCurve: "P-256" })), APNS_KEY_ID: "KEY1234567", APNS_TEAM_ID: "TEAM123456", FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p", client_email: "a@b.c", private_key: pem(generateKeyPairSync("rsa", { modulusLength: 2048 })) }) };
const IOS = "a1".repeat(32), DROID = "fGx1:" + "APA91b".repeat(20), GONE = "b2".repeat(32);
const envOf = (keys = KEYS) => ({ CODER_BUCKET: bucketOf(), CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), ...keys });
const phones = (env, uid, ...tokens) => changePush(env, env.CODER_BUCKET, uid, (c) => ({ ...c, subs: tokens.map((t) => cleanNative({ native: t === DROID ? "android" : "ios", token: t })) }));
const services = () => { const seen = []; return { seen, fetchFn: async (u, o) => { seen.push({ u: String(u), body: o.body }); return String(u).includes("oauth2") ? Response.json({ access_token: "x" }) : String(u).includes(GONE) ? Response.json({ reason: "Unregistered" }, { status: 410 }) : Response.json({}); } }; };

test("HN1 a message reaches the phone app, iPhone and Android, each once; one without the app any more is forgotten; without keys nothing is asked", async () => {
  const env = envOf(), s = services(); await phones(env, "u1", IOS, DROID, GONE); await phones(env, "t_u1", IOS);
  const msg = { title: "Ana", body: "hi\n there", tag: "messages-c1", url: "/messages?team=t&c=c1" };
  assert.equal(await pushTo(env, [{ uid: "u1", place: "t_u1" }], msg, s), 2);
  const apple = s.seen.filter((x) => x.u.includes("/3/device/" + IOS)), google = s.seen.filter((x) => x.u.includes("fcm.googleapis.com")); assert.equal(apple.length, 1); assert.equal(google.length, 1);
  assert.deepEqual(JSON.parse(apple[0].body).aps.alert, { title: "Ana", body: "hi there" }); assert.equal(JSON.parse(google[0].body).message.data.url, msg.url);
  assert.deepEqual((await readPush(env, env.CODER_BUCKET, "u1")).subs.map((x) => x.token), [IOS, DROID]);
  const off = envOf({}), t = services(); await phones(off, "u1", IOS); assert.equal(await pushTo(off, [{ uid: "u1", place: "" }], msg, t), 0); assert.equal(t.seen.length, 0); assert.equal((await readPush(off, off.CODER_BUCKET, "u1")).subs.length, 1);
});

test("HN2 quiet hours: to the minute, over midnight, by that person's clock and through a clock change", () => {
  const q = (from, to, tz = "UTC") => ({ on: true, from, to, tz }), at = (...a) => Date.UTC(2026, ...a);
  for (const [h, m, is] of [[19, 59, false], [20, 0, true], [23, 59, true], [0, 0, true], [7, 59, true], [8, 0, false]]) assert.equal(quietNow(q("20:00", "08:00"), at(11, 7, h, m)), is, h + ":" + m);
  assert.equal(quietNow(q("09:00", "10:00"), at(11, 7, 9, 0)), true); assert.equal(quietNow(q("09:00", "10:00"), at(11, 7, 10, 0)), false); assert.equal(quietNow(q("09:00", "09:00"), at(11, 7, 9, 0)), false); assert.equal(quietNow({ ...q("00:00", "23:59"), on: false }, at(11, 7, 9)), false);
  assert.equal(quietNow(q("20:00", "08:00", "America/New_York"), at(2, 7, 12, 30)), true, "7:30 the day before the change"); assert.equal(quietNow(q("20:00", "08:00", "America/New_York"), at(2, 8, 12, 30)), false, "8:30 the day of it");
  assert.deepEqual(cleanQuiet({ on: 1, from: "24:00", to: "8:00", tz: "Nowhere/X" }), { on: false, from: "20:00", to: "08:00", tz: "UTC" }); assert.deepEqual(cleanQuiet(null), { on: false, from: "20:00", to: "08:00", tz: "UTC" });
});

test("HN3 the limits: ten devices, four notifications of one save, 120 and 240 characters, twenty pieces of news, 45 seconds of looking", async () => {
  const env = envOf(), b = env.CODER_BUCKET, tok = (i) => String(i).padStart(2, "0").repeat(32);
  await phones(env, "u1", ...Array.from({ length: MAX_DEVICES }, (_, i) => tok(i))); assert.equal((await readPush(env, b, "u1")).subs.length, 10);
  await changePush(env, b, "u1", (c) => ({ ...c, subs: [...c.subs, cleanNative({ native: "ios", token: tok(77) })] })); const subs = (await readPush(env, b, "u1")).subs.map((x) => x.token); assert.equal(subs.length, 10); assert.equal(subs.at(-1), tok(77)); assert.ok(!subs.includes(tok(0)), "the oldest goes");
  assert.equal(pushesFor(Array.from({ length: 9 }, () => ({ type: "notify", text: "x" })), { title: "c" }).length, NOTIFY_MAX + 1); assert.deepEqual(pushesFor(null, null), []); assert.deepEqual(pushesFor([null, 5, { type: "notify", text: "" }], {}), []);
  const s = services(), now = Date.now(); await phones(env, "u2", IOS); const say = (o = {}, t = now) => notifyOwner(env, "u2", { kind: "decides", title: "t".repeat(200), body: "b".repeat(500), chat: "c1", ...o }, { ...s, now: t });
  assert.equal((await say()).sent, 1); const a = JSON.parse(s.seen.at(-1).body).aps.alert; assert.equal(a.title.length, 120); assert.equal(a.body.length, 240);
  await markSeen(b, "u2", "c1", { now }); assert.equal((await say({}, now + 44_999)).why, "watching"); assert.equal((await say({}, now + 45_001)).sent, 1); assert.equal((await say({ chat: "c2" })).sent, 1, "another chat");
  await changePush(env, b, "u2", (c) => ({ ...c, decides: false })); assert.equal((await say({ chat: "" })).why, "off"); assert.equal((await say({ chat: "", kind: "actions" })).sent, 1);
  for (let i = 0; i < 25; i++) await keepNews(b, "u2", "c" + i, [{ type: "done" }], [{ kind: "decides", end: true, title: "n" + i, body: "" }], now); const n = (await readNews(b, "u2", now)).news; assert.equal(n.length, NEWS_KEEP); assert.equal(n.at(-1).title, "n24"); assert.equal(new Set(n.map((x) => x.at)).size, 20, "each a time of its own");
});

test("HN4 a browser's address is taken only when it is a push service's, with its two keys whole", () => {
  const p256dh = Buffer.alloc(65, 4).toString("base64url"), auth = Buffer.alloc(16, 1).toString("base64url"), url = "https://fcm.googleapis.com/fcm/send/abc", sub = (o) => cleanSub({ endpoint: url, keys: { p256dh, auth }, ...o });
  assert.ok(sub({})); for (const o of [{ endpoint: "" }, { endpoint: 5 }, { endpoint: "http://fcm.googleapis.com/x" }, { endpoint: "https://example.com/x" }, { endpoint: "https://fcm.googleapis.com.evil.com/x" }, { endpoint: "https://fcm.googleapis.com:8443/x" }, { endpoint: url + "a".repeat(1000) }, { keys: {} }, { keys: { p256dh: p256dh.slice(4), auth } }, { keys: { p256dh, auth: auth + "AAAA" } }]) assert.equal(sub(o), null, JSON.stringify(o).slice(0, 90));
  assert.ok(sub({ endpoint: url + "a".repeat(1000 - url.length) }));
});

test("a notification about a card says it in plain words: a connector's step, a scheduled message, a new task; never a tool's code name or a cron", () => {
  const body = (e, meta = { title: "Shop" }) => pushesFor([e], meta)[0].body;
  const ask = (tool, what) => body({ type: "permission", tool, what });
  assert.equal(ask("connector", "Use Linear: create_issue"), "Linear: Create issue"); assert.equal(ask("connector", "Use Notion: API-post-page"), "Notion: API post page"); assert.equal(ask("connector", "Use Google Drive: getFileById"), "Google Drive: Get file by ID"); assert.equal(ask("connector", "Use Linear"), "Use Linear");
  assert.equal(ask("cron_create", "Schedule a prompt (0 9 * * *): Look at the shop"), "Schedule a message: Look at the shop");
  assert.equal(ask("create_scheduled_task", "Create the scheduled task “Shop: mornings”, on 0 9 * * *: Look at the shop · mode: Auto"), "Create the scheduled task “Shop: mornings”");
  assert.equal(ask("memory", "Keep in memory: prices are in euros"), "Keep in memory: prices are in euros"); assert.equal(ask("other", ""), "It needs your OK.");
  const mate = { kind: "gloopy", name: "Inbox" };
  assert.equal(body({ type: "approval", kind: "connector", step: "Use Supabase: execute_sql", site: "Supabase", why: "Your Permissions page says to ask first." }, mate), "Supabase: Execute SQL");
  assert.equal(body({ type: "approval", kind: "tool", step: "Run a command: ls", site: "", why: "" }, mate), "Run a command: ls");
});
