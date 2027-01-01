// "SIGN IN TO NOTION AGAIN" (2026-12-29; src/signin-ended.mjs, public/signin-again.js): a connector's sign-in has ended and a schedule or an
// alert needs it. The Worker's own code over pretend storage, with a made-up connector server and sign-in server; then the real page in a real
// browser. No AI call, no request outside. SHOTS=<folder> keeps a picture of the card in each place.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { join } from "node:path";
import * as M from "../src/coder-mcp.mjs";
import * as S from "../src/signin-ended.mjs";
import { signInsMinute } from "../worker.js";
import { handleCoder } from "../src/coder-routes.mjs";
import { changeSchedules, editSchedule } from "../src/gloopy-schedules.mjs";
import { writeTriggers, readTriggers, writeCrons, readCrons } from "../src/coder-schedules.mjs";
import { changePush, cleanSub, readNews } from "../src/coder-push.mjs";
import { isPlace } from "../src/team-place.mjs";
import { seal } from "../src/coder-github.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { alertsRig, LIN } from "./fixtures/alerts-rig.mjs";
import { shell, IOS_UA } from "./fixtures/phone-shell.mjs";
import { fakeDevice } from "./fixtures/push-device.mjs";

const N = "https://mcp.notion.com/mcp", L = "https://mcp.linear.app/mcp", AUTH = "https://auth.example.com", UID = "u1", MAIN = "gloopy-main", NY = "America/New_York", MIN = 60_000, H = 60 * MIN, DAY = 24 * H;
/** 7:30 in the morning in New York, and the 8:00 of that day. */
const T = Date.parse("2027-01-12T12:30:00Z"), EIGHT = T + 30 * MIN;
const j = (v, s = 200, h = {}) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json", ...h } });
const TOOLS = [{ name: "search", title: "Search", description: "Search.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }];
/** `w.dead`: people whose tokens and renewals are refused. `w.down`: nothing answers. `w.asked`: every address asked. */
function net() {
  const w = { who: { sub: "1", email: "ana@x.y" }, dead: new Set(), owner: new Map(), n: 0, down: false, asked: [], pushed: [], ttl: 3600 };
  w.fetchFn = async (url, init = {}) => {
    const u = String(url), h = init.headers || {}; w.asked.push(u);
    if (u.startsWith("https://fcm.googleapis.com/")) { w.pushed.push(await w.dev.open(init.body)); return new Response(null, { status: 201 }); }
    if (w.down) throw new TypeError("fetch failed");
    if (u.startsWith(AUTH + "/.well-known/")) return j({ issuer: AUTH, authorization_endpoint: AUTH + "/authorize", token_endpoint: AUTH + "/token", registration_endpoint: AUTH + "/register", code_challenge_methods_supported: ["S256"] });
    if (u === AUTH + "/register") return j({ client_id: "client-1" }, 201);
    if (u === AUTH + "/token") {
      const f = new URLSearchParams(init.body), old = f.get("refresh_token"), who = old ? w.owner.get(old) : w.who; if (old && (!who || w.dead.has(who.email))) return j({ error: "invalid_grant" }, 400);
      const n = ++w.n; w.owner.set("a" + n, who); w.owner.set("r" + n, who);
      return j({ access_token: "a" + n, refresh_token: "r" + n, expires_in: w.ttl, id_token: "x." + Buffer.from(JSON.stringify({ iss: AUTH, aud: f.get("client_id") || "client-1", sub: who.sub, email: who.email })).toString("base64url") + ".x" });
    }
    const at = [N, L].find((x) => u.startsWith(new URL(x).origin)); if (!at) return new Response("no", { status: 404 });
    if (u.includes("/.well-known/oauth-protected-resource")) return j({ resource: at, authorization_servers: [AUTH] });
    const o = w.owner.get(String(h.authorization || "").replace("Bearer ", "")); if (!o || w.dead.has(o.email)) return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="' + new URL(at).origin + '/.well-known/oauth-protected-resource"' } });
    const m = JSON.parse(init.body); if (!("id" in m)) return new Response(null, { status: 202 });
    return j({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "n", version: "1" } } : m.method === "tools/list" ? { tools: TOOLS } : { content: [{ type: "text", text: "done" }] } });
  };
  return w;
}
const EMAIL = "me@x.y", HOST = { GLOOPY_ON: "on", GLOOPY_HOST_URL: "https://host.example", GLOOPY_HOST_SECRET: "test-only-secret-".repeat(3), GLOOPY_USERS: EMAIL, CODER_CLOUD_ON: "on", CODER_CLOUD_USERS: EMAIL };
/** One account with Notion signed in on both sides, a device that takes notifications, and what a test does to them. */
async function place({ device = true } = {}) {
  const bucket = bucketOf(), w = net(), env = { CODER_ON: "on", CODER_USERS: EMAIL, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket, CODER_PUBLIC_URL: "https://gofarther.test", APP_ORIGIN: "https://gofarther.test", ...HOST }, x = { bucket, w, env, ids: { mates: {}, coder: {} } }; x.id = x.ids.mates;
  x.sign = async (name, url, side, who, aid) => {
    if (who) w.who = who; const id = x.ids[side], r = id[name] ? await M.signInAccount(env, bucket, UID, id[name], { aid: aid || (who ? "" : id[name]), nonce: "n", side, fetchFn: w.fetchFn }) : await M.addConnector(env, bucket, UID, { name, url, nonce: "n", side, fetchFn: w.fetchFn });
    await M.finishSignIn(env, bucket, { state: new URL(r.signIn).searchParams.get("state"), code: "ok", nonce: "n", fetchFn: w.fetchFn }); if (r.connector) id[name] = r.connector.id;
  };
  x.view = async (side = "mates", name = "Notion") => (await M.readConnectors(bucket, UID, side)).find((c) => c.id === x.ids[side][name]);
  /** The service ends the sign-in, and a call finds out. */
  x.end = async (side = "mates", name = "Notion", aid = "") => { const c = M.accountsOf(await x.view(side, name)).find((a) => !aid || a.aid === aid), who = aid ? c.account : "ana@x.y"; w.dead.add(who); await M.callTool(env, bucket, UID, c.id, "search", {}, { fetchFn: w.fetchFn, side, one: aid ? aid : "" }).catch(() => {}); w.dead.delete(who); assert.equal(M.accountsOf(await x.view(side, name)).find((a) => a.aid === c.aid).status, "auth"); };
  x.jobs = (...l) => changeSchedules(bucket, UID, EMAIL, (d) => { d.items = l.map((o, i) => ({ id: "sabcdefgh" + i, name: "Notion summary", task: "Send me a summary of my Notion tasks.", tz: NY, every: "day", time: "08:00", next: EIGHT, at: T - DAY, last: 0, runs: 0, ...o })); });
  x.tasks = async (...l) => { const d = await readTriggers(bucket, UID); d.items = l.map((o, i) => ({ id: "trig_abcdefgh000" + i, name: "Morning report", prompt: "Write the report.", enabled: true, tz: NY, cron: "0 8 * * *", next: EIGHT, at: T - DAY, runs: [], ...o })); await writeTriggers(bucket, UID, EMAIL, d); };
  x.tick = (now = T) => signInsMinute(env, { fetchFn: w.fetchFn, now });
  x.card = (chat = MAIN, now = T) => S.endedCard(env, UID, chat, now);
  x.chat = (id, o = {}) => bucket.put("coder/" + UID + "/" + id + "/meta.json", JSON.stringify({ id, ...o }));
  x.go = async (m, p, b) => { const r = await handleCoder(new Request("https://gofarther.test/api/coder" + p, { method: m, headers: { Authorization: "Bearer ok", "content-type": "application/json" }, ...(b ? { body: JSON.stringify(b) } : {}) }), env, { waitUntil() {} }, { authUser: async () => ({ id: UID, email: EMAIL }), fetchFn: w.fetchFn, cloudPaused: true }); return { status: r.status, ...(await r.json()) }; };
  if (device) { w.dev = await fakeDevice(); await changePush(env, bucket, UID, (c) => ({ ...c, subs: [cleanSub(w.dev.sub)] })); }
  await x.sign("Notion", N, "mates");
  return x;
}
const LINE = "Notion signed you out. Your 8:00 AM summary needs it.", TITLE = "Sign in to Notion again";

test("SE1 half an hour before the schedule that needs it: one notification and one card, with these words; two ticks at once, and the next ones, send no second", async () => {
  const x = await place(); await x.jobs({}); await x.end();
  assert.equal(await x.tick(T - 5 * MIN).then((r) => r.said), 0, "35 minutes before: not yet"); assert.equal(await x.tick(T + MIN), null, "looked for every five minutes");
  const [a, b] = await Promise.all([x.tick(), x.tick()]); assert.equal(a.said + b.said, 1);
  assert.deepEqual(x.w.pushed.map((p) => [p.title, p.body, p.url]), [[TITLE, LINE, "/gloopy?chat=" + MAIN]]);
  const c = await x.card(); assert.deepEqual([c.title, c.line, c.side, c.connector, c.account], [TITLE, LINE, "mates", x.id.Notion, x.id.Notion]);
  assert.equal(await x.card("gloopy-chat-0a0a0a0a0a0a"), null, "in its own chat alone");
  for (let t = T + 5 * MIN; t < T + H; t += 5 * MIN) await x.tick(t); await x.tick(T + DAY); assert.equal(x.w.pushed.length, 1, "one for this ended sign-in, the next day's run too");
  assert.deepEqual((await readNews(x.bucket, UID)).news.map((n) => [n.title, n.body]), [[TITLE, LINE]], "and the desktop app's own notification");
});

test("SE2 signed in again, from the card, the Connectors page or another device: the card is gone; ended once more, it is a new message", async () => {
  const x = await place(); await x.jobs({}); await x.end(); await x.tick(); assert.ok(await x.card());
  await x.sign("Notion", N, "mates"); assert.equal(await x.card(), null); assert.deepEqual(x.bucket.read(S.endedKey(UID)).asks, {});
  await x.end(); await x.tick(T + 5 * MIN); assert.ok(await x.card()); assert.equal(x.w.pushed.length, 2);
  await M.setConnectorState(x.bucket, UID, x.id.Notion, { disabled: true, side: "mates" }); assert.equal(await x.card(), null, "turned off: nothing to sign in to");
});

test("SE3 Not now: gone, and nothing more that day by the person's own clock; the next day, before the next run, it comes once more", async () => {
  const x = await place(); await x.jobs({ id: "severy0010", every: "hours", hours: 1, anchor: T, next: EIGHT, name: "Notion check" }); await x.end(); await x.tick(); const c = await x.card();
  assert.deepEqual(await x.go("POST", "/connectors/ended", { id: c.id, tz: NY }), { status: 200, ok: true }); assert.equal(await x.card(), null);
  assert.equal(S.dayEnds(T, NY), Date.parse("2027-01-13T05:00:00Z"), "midnight in New York"); assert.equal(S.dayEnds(Date.parse("2027-03-14T12:00:00Z"), NY), Date.parse("2027-03-15T04:00:00Z"), "a day the clocks change");
  const x2 = await place(); await x2.jobs({}); await x2.end(); await x2.tick(); assert.equal(await S.notNow(x2.env, UID, (await x2.card()).id, NY, T), true);
  for (const t of [T + 5 * MIN, T + 25 * MIN]) await x2.tick(t); assert.equal(x2.w.pushed.length, 1); assert.equal(await x2.card(MAIN, T + 25 * MIN), null);
  await x2.jobs({ next: EIGHT + DAY }); await x2.tick(T + DAY); assert.equal(x2.w.pushed.length, 2); assert.equal((await x2.card(MAIN, T + DAY)).line, LINE);
  assert.equal(await S.notNow(x2.env, UID, "e-nothing", NY, T), false);
});

test("SE4 nothing when no active schedule needs it: another app, paused, all paused, turned off, removed, never signed in, only more permission wanted", async () => {
  const quiet = async (x, why, at = T) => { const r = await x.tick(at); assert.equal(x.w.pushed.length, 0, why); assert.equal((r && r.said) || 0, 0, why); assert.equal(await x.card(), null, why); };
  const x = await place(); await x.end(); await quiet(x, "no schedule");
  await x.jobs({ name: "Weather", task: "Tell me the weather." }); await quiet(x, "it doesn't use it");
  await x.jobs({ paused: true }); await quiet(x, "paused");
  await x.jobs({}); await changeSchedules(x.bucket, UID, EMAIL, (d) => { d.paused = true; }); await quiet(x, "all paused"); await changeSchedules(x.bucket, UID, EMAIL, (d) => { d.paused = false; });
  await M.setConnectorState(x.bucket, UID, x.id.Notion, { disabled: true, side: "mates" }); await quiet(x, "turned off"); await M.setConnectorState(x.bucket, UID, x.id.Notion, { disabled: false, side: "mates" });
  await M.removeConnector(x.bucket, UID, x.id.Notion, "mates"); await quiet(x, "removed");
  const y = await place(); await y.jobs({}); await quiet(y, "it is signed in");
  // (A place in a team that is shut to its person: everything as in the open one, under that place's name.)
  const t = await place(); await t.jobs({}); await t.end(); const its = "0a0a0a0a-0a0a-8a0a-8a0a-0a0a0a0a0a0a"; assert.ok(isPlace(its)); for (const [k, v] of [...t.bucket.m]) { t.bucket.m.delete(k); t.bucket.m.set(k.replaceAll("/" + UID, "/" + its), { ...v, text: v.text.replaceAll('"' + UID + '"', '"' + its + '"') }); } await t.tick(); assert.equal(t.w.pushed.length, 0); assert.equal(t.bucket.read(S.endedKey(its)), null, "a team's place, with teams off");
  const z = await place(); z.env.GLOOPY_ON = "off"; await z.jobs({}); await z.end(); await quiet(z, "Mates are off");
});

test("SE5 a sign-in that runs out before the run is renewed quietly; refused, it has ended; a service that is down has ended nothing; tried once, and only for what is due", async () => {
  // (Signed in just now by the real clock, for an hour: the run is two hours on.)
  const now = Math.floor(Date.now() / (5 * MIN)) * 5 * MIN + 100 * MIN, due = { next: now + 30 * MIN }, tokens = (x) => x.w.asked.filter((u) => u === AUTH + "/token").length;
  const x = await place(); await x.jobs(due); let n = tokens(x); await x.tick(now); assert.equal(tokens(x), n + 1, "renewed"); assert.equal(x.w.pushed.length, 0); await x.tick(now + 5 * MIN); assert.equal(tokens(x), n + 1, "once");
  const y = await place(); await y.jobs(due); y.w.dead.add("ana@x.y"); await y.tick(now); assert.equal(y.w.pushed.length, 1, "refused: it ended"); assert.equal((await y.view()).status, "auth"); assert.ok(await y.card(MAIN, now));
  const z = await place(); await z.jobs(due); z.w.down = true; await z.tick(now); assert.equal(z.w.pushed.length, 0); assert.equal((await z.view()).status, "ok");
  const q = await place(); await q.jobs({ ...due, name: "Weather", task: "Tell me the weather." }); n = tokens(q); await q.tick(now); await q.jobs({ next: now + 3 * H }); await q.tick(now); assert.equal(tokens(q), n, "nobody needs it soon");
});

test("SE6 what a schedule needs: what its runs really used, kept with its words; before that, an app its words name, taken strictly when the name is an everyday word", async () => {
  const x = await place(); await x.sign("Linear", L, "mates"); await x.jobs({ name: "Morning", task: "Send me what is open." });
  const run = (id = "sabcdefgh0") => ({ kind: "gloopy", run: { id } }), which = { id: x.id.Linear, tool: "search" };
  assert.equal(await S.noteUse(x.env, x.bucket, UID, MAIN, { kind: "gloopy" }, which, {}, "", T), false, "the person's own message is no schedule's run");
  assert.equal(await S.noteUse(x.env, x.bucket, UID, MAIN, run(), which, {}, "", T), true); assert.equal(await S.noteUse(x.env, x.bucket, UID, MAIN, run(), which, {}, "", T + 1), false, "written once");
  await x.end("mates", "Linear"); await x.end(); await x.tick(); assert.deepEqual(x.w.pushed.map((p) => p.body), ["Linear signed you out. Your 8:00 AM morning needs it."], "Linear, which it used, and not Notion");
  await x.jobs({ name: "Morning", task: "Send me the news." }); assert.ok(await x.card(), "its card stays with the schedule it names");
  const uses = x.bucket.read(S.endedKey(UID)).uses, cs = await M.connectorsNow(x.bucket, UID, "mates"), need = (o, now = T) => S.needsOf({ key: "schedule:sabcdefgh0", name: "", ...o }, cs, uses, now).map((n) => n.c.name);
  assert.deepEqual(need({ words: "Send me what is open." }), ["Linear"]); assert.deepEqual(need({ words: "Send me the news." }), [], "other words start over"); assert.deepEqual(need({ words: "Send me what is open." }, T + 46 * DAY), [], "too long ago");
  assert.deepEqual(need({ words: "sum up my notion tasks" }), ["Notion"]); assert.deepEqual(need({ words: "x", name: "Notion summary" }), ["Notion"]); assert.deepEqual(need({ words: "The notional value, by Notions" }), []);
  assert.deepEqual(need({ words: "Fit a linear trend. Linear is fine." }), [], "an everyday word"); assert.deepEqual(need({ words: "List my Linear issues" }), ["Linear"]);
  assert.deepEqual(need({ words: "List my Linear issues", only: ["Notion"] }), ["Notion"], "a chosen list is the whole answer"); assert.deepEqual(need({ words: "my Notion tasks", only: [] }), []);
});

test("SE7 a Mate's run that calls a connector's tool through the real way in is what is kept", async () => {
  const x = await place(); await x.jobs({ name: "Morning", task: "Send me what is open." }); await M.setPerms(x.bucket, UID, x.id.Notion, { tool: "search", perm: "allow", side: "mates" });
  const meta = { id: MAIN, kind: "gloopy", turn: 3, run: { id: "sabcdefgh0" } }; await x.chat(MAIN, meta);
  const { tools, map } = M.toolsFor(await M.connectorsNow(x.bucket, UID, "mates")); assert.ok(tools.length); await M.keepJobTools(x.bucket, UID, MAIN, 3, map);
  const key = Object.keys(map)[0]; 
  const r = await M.mcpCallFor(x.env, x.bucket, UID, MAIN, "3", meta, { tool: key, args: {} }, { fetchFn: x.w.fetchFn, now: T, cloud: true, used: S.noteUse }); const said = await r.json();
  if (said.isError || said.error) assert.fail(JSON.stringify(said)); assert.deepEqual(Object.keys(x.bucket.read(S.endedKey(UID)).uses), ["schedule:sabcdefgh0"]);
  assert.match(readFileSync(new URL("../worker.js", import.meta.url), "utf8"), /handleMcp\(request, env, \{ used: noteUse, ctx \}\)/, "and the site hands it over");
});

test("SE8 several schedules, one message, and it names the first; that one deleted, the card is the next one's, with no second notification", async () => {
  const x = await place(); await x.chat("gloopy-chat-0a0a0a0a0a0a", { kind: "gloopy" });
  await x.jobs({ name: "Notion digest", next: EIGHT + 10 * MIN, chat: "gloopy-chat-0a0a0a0a0a0a" }, { next: EIGHT - 5 * MIN }); await x.end(); await x.tick(T + 10 * MIN); assert.equal(x.w.pushed.length, 1); assert.match(x.w.pushed[0].body, /Your 7:55 AM summary/); assert.ok(await x.card());
  await changeSchedules(x.bucket, UID, EMAIL, (d) => { d.items = d.items.filter((s) => s.id === "sabcdefgh0"); }); assert.equal(await x.card(), null, "its schedule is gone");
  await x.tick(T + 15 * MIN); assert.equal(x.w.pushed.length, 1); assert.match((await x.card("gloopy-chat-0a0a0a0a0a0a")).line, /Your 8:10 AM digest needs it\./);
});

test("SE8b its schedule moved or renamed while the card is up: the card says the new time and name, a one-time one that ran keeps its words", async () => {
  const x = await place(); await x.end(); await x.jobs({}); await x.tick(); assert.equal((await x.card()).line, LINE);
  const spec = { name: "Tasks list", task: "Send me a summary of my Notion tasks.", tz: NY, every: "day", time: "18:00" }; await changeSchedules(x.bucket, UID, EMAIL, (d) => editSchedule(d, "sabcdefgh0", { name: spec.name, spec }, T + MIN));
  for (const at of [T + 2 * MIN, T + 30 * H]) assert.equal((await x.card(MAIN, at)).line, "Notion signed you out. Your 6:00 PM tasks list needs it.");
  assert.equal(x.w.pushed.length, 1);
  const y = await place(); await y.sign("Notion", N, "coder"); await y.end("coder"); await y.chat("night-1"); const run = [{ chat: "night-1", at: T - DAY, via: "schedule" }];
  await y.tasks({ connectors: ["Notion"], runs: run }); await y.tick(); assert.match((await y.card("night-1")).line, /Your 8:00 AM morning report needs it\.$/);
  await y.tasks({ connectors: ["Notion"], runs: run, name: "Weekly list", cron: "15 9 * * 1", next: T + 6 * DAY + 105 * MIN }); assert.match((await y.card("night-1")).line, /Your 9:15 AM weekly list needs it\.$/);
  const z = await place(); await z.end(); await z.jobs({ every: undefined, time: undefined, once: EIGHT }); await z.tick(); await z.jobs(); assert.equal((await z.card(MAIN, EIGHT + MIN)).line, LINE);
});
test("SE9 the edges: made less than half an hour before, every few minutes, once only, and a Mate that was deleted", async () => {
  const x = await place(); await x.end(); await x.jobs({ next: T + 7 * MIN }); await x.tick(); assert.equal(x.w.pushed[0].body, "Notion signed you out. Your 7:37 AM summary needs it.");
  const y = await place(); await y.end(); for (let i = 0; i < 6; i++) { await y.jobs({ next: T + (i * 5 + 3) * MIN, every: "hours", hours: 1, anchor: T }); await y.tick(T + i * 5 * MIN); } assert.equal(y.w.pushed.length, 1);
  const z = await place(); await z.end(); await z.jobs({ every: undefined, time: undefined, once: EIGHT, next: EIGHT }); await z.tick(); assert.ok(await z.card()); await z.jobs(); assert.ok(await z.card(MAIN, EIGHT + H), "it ran without it: still there to press"); assert.equal(await z.card(MAIN, EIGHT + 13 * H), null);
  const g = await place(); await g.end(); await g.jobs({ chat: "gloopy-chat-0b0b0b0b0b0b" }); await g.tick(); assert.equal(g.w.pushed[0].url, "/gloopy?chat=" + MAIN); assert.ok(await g.card(MAIN));
});

test("SE10 several accounts of one app: only when every ticked one has ended, or the one its runs used, which is then named", async () => {
  const x = await place(); await x.jobs({}); await x.sign("Notion", N, "mates", { sub: "2", email: "ana@shop.x" }); const l = M.accountsOf(await x.view()); assert.equal(l.length, 2);
  await x.end("mates", "Notion", l[1].aid); await x.tick(); assert.equal(x.w.pushed.length, 0, "the other one still works");
  const d = x.bucket.read(S.endedKey(UID)) || {}; await x.bucket.put(S.endedKey(UID), JSON.stringify({ ...d, uses: { "schedule:sabcdefgh0": { w: S.wordsMark("Send me a summary of my Notion tasks."), on: { [x.id.Notion + " " + l[1].aid]: T } } } }));
  await x.tick(T + 5 * MIN); assert.equal(x.w.pushed.length, 1); const c = await x.card(); assert.equal(c.account, l[1].aid); assert.equal(c.line, "Notion signed you out of " + l[1].account + ". Your 8:00 AM summary needs it.");
  const r = await x.go("POST", "/connectors/" + c.connector + "/accounts/" + c.account + "?for=mates", {}); assert.match(r.signIn, /^https:\/\/auth\.example\.com\/authorize\?/, "Sign in opens that account's own sign-in");
});

test("SE11 Coder's cloud schedules: a task by its own list, its card in its newest run's chat; a prompt that repeats in a chat, in that chat; an archived chat is quiet", async () => {
  const x = await place(); await x.sign("Notion", N, "coder"); await x.end("coder"); await x.chat("abc1", {});
  await x.tasks({ connectors: [] }); await x.tick(); assert.equal(x.w.pushed.length, 0, "it may use none");
  await x.tasks({ connectors: ["Notion"], runs: [{ at: T - DAY, result: "ran", chat: "abc1" }, { at: T - H, result: "ran", chat: "gone1" }] }); await x.tick();
  assert.deepEqual(x.w.pushed.map((p) => [p.title, p.body]), [[TITLE, "Notion signed you out. Your 8:00 AM morning report needs it."]]); assert.match(x.w.pushed[0].url, /chat=abc1/); assert.equal((await x.card("abc1")).side, "coder"); assert.equal(await x.card(), null);
  const y = await place(); await y.sign("Notion", N, "coder"); await y.end("coder"); await y.chat("abc2", {}); const c = await readCrons(y.bucket, UID, "abc2"); c.items = [{ id: "a1b2c3d4", cron: "0 8 * * *", prompt: "Check my Notion board", next: EIGHT, at: T - DAY, tz: NY, recurring: true }]; await writeCrons(y.bucket, UID, EMAIL, "abc2", c);
  await y.tick(T + 25 * MIN); assert.equal(y.w.pushed.length, 1); assert.equal((await y.card("abc2")).line, "Notion signed you out. Your 8:00 AM task needs it."); await y.chat("abc2", { archived: true }); assert.equal(await y.card("abc2"), null);
});

test("SE12 a Mate's alert that finds the sign-in ended says it the same way, and not a second time in the chat", async () => {
  const x = await place(); await M.setPerms(x.bucket, UID, x.id.Notion, { tool: "search", perm: "allow", side: "mates" }); await x.end();
  // (At noon: ten minutes later is the same day.)
  const at = new Date().setUTCHours(12, 0, 0, 0), w = { id: "wabcdefgh01", kind: "app", connector: x.id.Notion, app: "Notion", tool: "search", args: {}, name: "New tasks", task: "Tell me.", on: ["new"], at: at - H, until: at + DAY, next: at - 1, minutes: 10, again: true, chat: MAIN };
  assert.equal(await S.alertEnded(x.env, UID, "mates", w, { fetchFn: x.w.fetchFn, now: at, chat: MAIN }), true); assert.equal(await S.alertEnded(x.env, UID, "mates", w, { fetchFn: x.w.fetchFn, now: at + 10 * MIN, chat: MAIN }), true);
  assert.deepEqual(x.w.pushed.map((p) => p.body), ["Notion signed you out. Your alert “New tasks” needs it."]);
  await x.sign("Notion", N, "mates"); assert.equal(await S.alertEnded(x.env, UID, "mates", w, { fetchFn: x.w.fetchFn, now: at, chat: MAIN }), false);
});

test("SE13 the words: the time by the schedule's own clock, the name in plain words, a long one cut kindly", () => {
  const say = (name, app = "Notion", tz = NY) => S.whatWords(name, app, EIGHT, tz);
  for (const [n, out] of [["Notion summary", "Your 8:00 AM summary needs it."], ["Weekly report", "Your 8:00 AM weekly report needs it."], ["Monday plan", "Your 8:00 AM Monday plan needs it."], ["PR digest", "Your 8:00 AM PR digest needs it."], ["8:00 AM summary", "Your 8:00 AM summary needs it."], ["", "Your 8:00 AM task needs it."], ["Team notes", "Your 8:00 AM team notes need it."], ["Morning news", "Your 8:00 AM morning news needs it."], ["Site status", "Your 8:00 AM site status needs it."],
    ["Check my tasks", "Your 8:00 AM schedule “Check my tasks” needs it."], ["Go through every open task in my workspace and tell me", "Your 8:00 AM schedule “Go through every open task in my workspace and…” needs it."]]) assert.equal(say(n), out);
  assert.equal(say("Notion summary", "Notion", "Europe/Paris"), "Your 2:00 PM summary needs it."); assert.equal(say("Notion summary", "Notion", "Mars/Base"), "Your 1:00 PM summary needs it.");
});

test("SE14 the way in: the card for a chat, nothing without one, and nobody else's", async () => {
  const x = await place(); await x.jobs({ next: Date.now() + 20 * MIN }); await x.end(); await x.tick(Math.ceil(Date.now() / (5 * MIN)) * 5 * MIN);
  assert.equal((await x.go("GET", "/connectors/ended?chat=" + MAIN)).card.title, TITLE); assert.equal((await x.go("GET", "/connectors/ended")).card, null); assert.equal((await x.go("GET", "/connectors/ended?chat=other")).card, null); assert.equal((await x.go("DELETE", "/connectors/ended")).status, 405);
});

test("SE15 an alert of Coder's: its look finds the sign-in ended, and the message goes out once", async () => {
  const r = await alertsRig(); try {
    r.apps([LIN()]); r.ai.read = () => ({ connector: "Linear", events: [], also: [], condition: "", when: "a new issue", repos: [], question: "", tool: "list_issues", args: {} });
    const a = await r.make({ instructions: "When a new issue is in Linear, look at it.", connectors: ["Linear"] }); if (a.error || !(await r.alerts()).length) return assert.fail(JSON.stringify(a).slice(0, 300));
    const box = await seal(r.env, { oauth: { access: "a", refresh: "r" } }); r.apps([LIN({ auth: "oauth", status: "auth", box })]);
    r.due(); await r.minute(); r.due(); await r.minute(Date.now() + H);
    assert.deepEqual(Object.values(r.bucket.read(S.endedKey("u1")).asks).map((x) => [x.title, x.line, x.need.kind]), [["Sign in to Linear again", "Linear signed you out. Your alert “" + (await r.alerts())[0].name + "” needs it.", "alert"]]);
  } finally { r.stop(); }
});

test("SE16 signed in as somebody else: the card and the Connectors page say it in a whole sentence, with the account's name or without one, and the card names no button it doesn't have", async () => {
  const file = (n) => readFileSync(new URL("../public/" + n, import.meta.url), "utf8"), kept = new Map(), none = () => {};
  const w = { addEventListener: none }, at = { location: { search: "", href: "https://gofarther.test/" }, history: { replaceState: none }, document: { addEventListener: none, hidden: false }, localStorage: { getItem: (k) => kept.get(k) || null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }, URL, URLSearchParams, setInterval: none, setTimeout: none, console };
  const c = vm.createContext({ ...at, window: w }); for (const f of ["signin-again.js", "mate-connectors.js"]) vm.runInContext(file(f), c);
  const card = { id: "k1", title: "Sign in to Notion again", line: "x", connector: "c1", account: "a1", app: "Notion", name: "", side: "mates" };
  const v = w.SigninAgain.make({ S: { root: null }, mates: true, chat: () => "gloopy-main", draw: none, esc: String, badge: String, signIn: none, call: async (path) => (path === "/connectors/finish" ? { status: 400, data: { why: "other" } } : { status: 200, data: { card } }) }); await v.look();
  for (const [account, how] of [["ana@work.test", "as ana@work.test"], ["", "with the one from before"]]) {
    const said = "You signed in with a different account, so nothing changed. Sign in " + how;
    assert.equal(w.MateConnectors.wrongOne({ why: "other", account }, "Notion"), said + ", or open Notion and press “+ Add another account”.");
    kept.set("gf_signin_chat", JSON.stringify({ chat: "gloopy-main", mates: true, app: "Notion", account, state: "s1", at: Date.now() }));
    assert.ok(await w.SigninAgain.back({ connector: "finish", for: "mates", state: "s1", code: "x" }));
    assert.equal((/role="alert">([^<]*)</.exec(v.html()) || [])[1], said + ".");
  }
});

// ── THE PAGE ──
const chromium = (() => { for (const from of [import.meta.url, "/opt/node22/lib/node_modules/"]) { try { return createRequire(from)("playwright").chromium; } catch { /* the next one */ } } return null; })();
const skip = { skip: !chromium && !process.env.CODER_TESTS_NEED_BROWSER && "playwright not installed" }, SHOTS = process.env.SHOTS || "", CARD = ".cd-sia";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const open = async () => (browser = browser || (await chromium.launch()));
const shot = async (p, n) => { if (SHOTS) { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500); await p.screenshot({ path: join(SHOTS, n + ".png") }); } };
/** Notion, signed in and then ended, in a rig's own storage. `side` whose. */
async function ended(r, side) {
  const w = net(), was = r.deps.fetchFn; r.deps.fetchFn = async (u, o) => (/^https:\/\/(auth\.example|mcp\.notion|fcm\.)/.test(String(u)) ? w.fetchFn(u, o) : was(u, o)); r.env.CODER_PUBLIC_URL = r.env.APP_ORIGIN = "https://gofarther.test";
  const a = await M.addConnector(r.env, r.bucket, UID, { name: "Notion", url: N, nonce: "n", side, fetchFn: w.fetchFn }); await M.finishSignIn(r.env, r.bucket, { state: new URL(a.signIn).searchParams.get("state"), code: "ok", nonce: "n", fetchFn: w.fetchFn });
  const x = { w, id: a.connector.id }; x.end = async () => { w.dead.add("ana@x.y"); await M.callTool(r.env, r.bucket, UID, x.id, "search", {}, { fetchFn: w.fetchFn, side }).catch(() => {}); w.dead.delete("ana@x.y"); }; x.again = async () => { const s = await M.signInAccount(r.env, r.bucket, UID, x.id, { aid: x.id, nonce: "n", side, fetchFn: w.fetchFn }); await M.finishSignIn(r.env, r.bucket, { state: new URL(s.signIn).searchParams.get("state"), code: "ok", nonce: "n", fetchFn: w.fetchFn }); };
  await x.end(); return x;
}
/** The service's own sign-in page, with a yes and a no, and the way back to the site. */
async function service(p, r) {
  await p.route("https://auth.example.com/authorize**", (route) => { const q = new URL(route.request().url()).searchParams, to = q.get("redirect_uri") + "?state=" + encodeURIComponent(q.get("state")); return route.fulfill({ contentType: "text/html", body: "<h1>Notion</h1><a id=yes href='" + to + "&code=ok'>Allow</a> <a id=no href='" + to + "&error=access_denied'>No</a>" }); });
  await p.route("**/api/coder/connectors/callback**", async (route) => { const u = new URL(route.request().url()), h = await route.request().allHeaders(), a = await handleCoder(new Request("https://gofarther.dev" + u.pathname + u.search, { redirect: "manual", headers: { cookie: h.cookie || "", "x-user": UID } }), r.env, { waitUntil() {} }, r.deps); return route.fulfill({ contentType: "text/html", body: "<script>location.replace(" + JSON.stringify(a.headers.get("location")) + ")</script>" }); });
}
const cardText = (p) => p.innerText(CARD + ":visible"), gone = (p) => p.waitForFunction((s) => !document.querySelector(s), CARD), near = (p) => p.evaluate((s) => { const c = document.querySelector(s), r = c.getBoundingClientRect(), y = c.querySelector("[data-sia=yes]").getBoundingClientRect(), n = c.querySelector("[data-sia=no]").getBoundingClientRect(); return { inside: r.left >= 0 && r.right <= innerWidth, order: n.left < y.left && Math.abs(y.top - n.top) < 2, black: getComputedStyle(c.querySelector("[data-sia=yes]")).backgroundColor }; }, CARD);
const FAST = "window.__gfSignMs = 400;";

const LOOKS = [["website", {}], ["website-dark", { dark: true }], ["phone", { width: 390, height: 844, on: false }], ["phone-dark", { width: 390, height: 844, on: false, dark: true }]];
for (const [look, o] of LOOKS) test("SEP1 " + look + ": the card in a Mate's chat, its words and its two buttons; Not now takes it away, and it stays away", skip, async () => {
  const { matePage } = await import("./fixtures/mate-page.mjs"), { say } = await import("./fixtures/mate-rig.mjs");
  const y = await matePage(await open(), { web: true, on: false, width: 1280, height: 820, ...(SHOTS ? { scale: 2 } : {}), ...o, tz: NY, init: FAST }), { p, r } = y; try {
    r.answer = () => say("Done. You’ll get your Notion summary every day at 8:00 AM."); await p.locator("#gfGloopyApp :is(#cdIn, #cdNlIn):visible").first().fill("Every morning at 8, send me a summary of my Notion tasks"); await p.keyboard.press("Enter"); await p.waitForFunction(() => /You’ll get your Notion summary/.test(document.querySelector("#gfGloopyApp .cd-thread")?.innerText || "")); await r.until(MAIN);
    const n = await ended(r, "mates"); await changeSchedules(r.bucket, UID, EMAIL, (d) => { d.items.push({ id: "sabcdefgh0", name: "Notion summary", task: "Send me a summary of my Notion tasks.", tz: NY, every: "day", time: "08:00", next: EIGHT, at: T - DAY, last: 0, runs: 0 }); });
    await signInsMinute(r.env, { fetchFn: n.w.fetchFn, now: T }); await p.waitForSelector("#gfGloopyApp " + CARD);
    assert.deepEqual((await cardText(p)).split(/\n+/), [TITLE + "?", LINE, "Not now", "Sign in"]); const at = await near(p); assert.deepEqual([at.inside, at.order], [true, true]); await shot(p, "mate-" + look);
    await p.click(CARD + " [data-sia=no]"); await gone(p); await p.waitForTimeout(1000); assert.equal(await p.locator(CARD).count(), 0); assert.ok(Object.values(r.bucket.read(S.endedKey(UID)).asks)[0].no > Date.now()); assert.deepEqual(y.errors, []);
  } finally { await y.end(); }
});

test("SEP2 Sign in opens the service's own sign-in and comes back to the same chat: said no, the card says so; signed in, it is gone; signed in on another device, it goes by itself", skip, async () => {
  const { matePage } = await import("./fixtures/mate-page.mjs"), y = await matePage(await open(), { web: true, on: false, width: 1280, height: 820, tz: NY, init: FAST }), { p, r } = y; try {
    const n = await ended(r, "mates"), due = () => changeSchedules(r.bucket, UID, EMAIL, (d) => { d.items = [{ id: "sabcdefgh0", name: "Notion summary", task: "Send me a summary of my Notion tasks.", tz: NY, every: "day", time: "08:00", next: EIGHT, at: T - DAY, last: 0, runs: 0 }]; }), tick = () => signInsMinute(r.env, { fetchFn: n.w.fetchFn, now: T });
    await due(); await tick(); await service(p, r);
    // (The browser's Back from there shows the page as it was left, its button waiting: it can be pressed again. The page left is played by an answer that opens nothing. 2027-01-01.)
    const nothing = (route) => route.fulfill({ status: 204, body: "" }); await p.route("https://auth.example.com/**", nothing); await p.click(CARD + " [data-sia=yes]"); await p.waitForSelector(CARD + " [data-sia=yes][disabled]"); await p.waitForTimeout(900); assert.equal(await p.locator(CARD + " [data-sia=yes][disabled]").count(), 1);
    await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))); await p.waitForSelector(CARD + " [data-sia=yes]:not([disabled])"); await p.unroute("https://auth.example.com/**", nothing);
    await p.click(CARD + " [data-sia=yes]"); await p.waitForURL(/auth\.example\.com/); await p.click("#no"); await p.waitForSelector("#gfGloopyApp " + CARD);
    assert.match(p.url(), /^https:\/\/gofarther\.test\/gloopy/); await p.waitForFunction((s) => /did not finish/.test(document.querySelector(s).innerText), CARD); assert.equal(await p.locator(".mcx").count(), 0, "not the Connectors page");
    // (The service's own trouble is said as that, with its short code, as the Connectors page says it. 2027-01-01.)
    await p.click(CARD + " [data-sia=yes]"); await p.waitForURL(/auth\.example\.com/); await p.goto("https://gofarther.test/?connector=failed&why=AADSTS7000215&for=mates"); await p.waitForFunction((s) => /Nothing is wrong with your account\. Try again in a few minutes\. Code: AADSTS7000215/.test((document.querySelector(s) || {}).innerText || ""), CARD);
    await p.click(CARD + " [data-sia=yes]"); await p.waitForURL(/auth\.example\.com/); await p.click("#yes"); await p.waitForSelector("#gfGloopyApp #cdForm", { state: "attached" }); await p.waitForFunction(() => location.host === "gofarther.test" && !/connector=/.test(location.search)); await p.waitForTimeout(900); assert.equal(await p.locator(CARD).count(), 0); assert.equal((await M.readConnectors(r.bucket, UID, "mates"))[0].status, "ok");
    await n.end(); await signInsMinute(r.env, { fetchFn: n.w.fetchFn, now: T + 5 * MIN }); await p.waitForSelector(CARD); await n.again(); await gone(p); assert.deepEqual(y.errors, []);
  } finally { await y.end(); }
});

for (const [look, phone, dark] of [["website", false, false], ["phone-dark", true, true]]) test("SEP3 " + look + ": the same card in a cloud chat of Coder's, and the way back to it", skip, async () => {
  const { world, openPage } = await import("./fixtures/cloud-page.mjs"), r = await world(); let y = null; try {
    const id = "c-report-1"; await r.bucket.put("coder/u1/index.json", JSON.stringify([{ id, title: "Morning report", at: Date.now(), status: "idle", repo: "" }])); await r.bucket.put("coder/u1/" + id + "/meta.json", JSON.stringify({ id, title: "Morning report", at: Date.now(), created: 1, status: "idle", repo: "", turn: 1, auto: "schedule" }));
    await r.bucket.put("coder/u1/" + id + "/events.json", JSON.stringify([{ type: "user", text: "Write the report from my Notion board.", at: Date.now() - 3 * MIN }, { type: "text", text: "Here is the report. Three tasks are open, and one is late." }, { type: "done", text: "Done." }]));
    const n = await ended(r, "coder"), d = await readTriggers(r.bucket, UID); d.items = [{ id: "trig_abcdefgh0000", name: "Morning report", prompt: "Write the report from my Notion board.", enabled: true, tz: NY, cron: "0 8 * * *", next: EIGHT, at: T - DAY, runs: [{ at: T - DAY, result: "started", chat: id }], hooks: [] }]; await writeTriggers(r.bucket, UID, EMAIL, d);
    await signInsMinute(r.env, { fetchFn: n.w.fetchFn, now: T }); y = await openPage(await open(), r, { phone, dark, at: "/?chat=" + id, init: FAST, ...(SHOTS ? { scale: 2 } : {}) }); const { p } = y; await service(p, r); await p.waitForSelector(CARD);
    assert.deepEqual((await cardText(p)).split(/\n+/), [TITLE + "?", "Notion signed you out. Your 8:00 AM morning report needs it.", "Not now", "Sign in"]); const at = await near(p); assert.deepEqual([at.inside, at.order], [true, true]); await shot(p, "coder-" + look);
    await p.click(CARD + " [data-sia=yes]"); await p.waitForURL(/auth\.example\.com/); await p.click("#yes"); await p.waitForFunction(() => location.host === "gofarther.test" && !/connector=/.test(location.search) && /Three tasks are open/.test(document.body.innerText)); await p.waitForTimeout(900); assert.equal(await p.locator(CARD).count(), 0); assert.equal((await M.readConnectors(r.bucket, UID, "coder"))[0].status, "ok"); assert.deepEqual(y.errors, []);
  } finally { if (y) await y.ctx.close(); r.stop(); }
});

test("SEP4b a desktop app from before a sign-in could come back to it (before 0.1.102) says so and opens nothing: on a chat's card and on both Connectors pages", skip, async () => {
  const OLD = "This version of the app can’t finish a sign-in. Update the app, or connect it at gofarther.dev in your browser: it then shows here too.";
  const { matePage } = await import("./fixtures/mate-page.mjs"), y = await matePage(await open(), { width: 1280, height: 820, tz: NY, init: FAST + "delete window.gofartherDesktop.connectorBack;" }), { p, r } = y; try {
    const n = await ended(r, "mates"); await changeSchedules(r.bucket, UID, EMAIL, (d) => { d.items = [{ id: "sabcdefgh0", name: "Notion summary", task: "Send me a summary of my Notion tasks.", tz: NY, every: "day", time: "08:00", next: EIGHT, at: T - DAY, last: 0, runs: 0 }]; }); await signInsMinute(r.env, { fetchFn: n.w.fetchFn, now: T });
    let went = 0; await p.route("https://auth.example.com/**", (route) => { went++; return route.fulfill({ status: 204, body: "" }); });
    assert.equal(await p.evaluate(() => window.MateConnectors.oldApp()), OLD); await p.waitForSelector(CARD); await p.click(CARD + " [data-sia=yes]"); await p.waitForFunction(([s, t]) => document.querySelector(s).innerText.includes(t), [CARD, OLD]);
    n.w.dead.add("ana@x.y"); await p.evaluate(() => window.GloopyView.connectors()); await p.waitForSelector(".mcx"); await p.locator(".mcx button", { hasText: /^Sign in/ }).first().click(); await p.waitForFunction((t) => document.querySelector(".mcx").innerText.includes(t), OLD);
    await p.waitForTimeout(300); assert.equal(went, 0, "no sign-in page that could never finish"); assert.deepEqual(y.errors, []);
  } finally { await y.end(); }
});

for (const app of ["phone", "desktop"]) test("SEP4 in the " + app + " app the sign-in opens outside it, and its link back is finished in the same chat: the card goes", skip, async () => {
  const { matePage } = await import("./fixtures/mate-page.mjs"), phone = app === "phone", y = await matePage(await open(), phone ? { width: 390, height: 844, on: false, ua: IOS_UA, tz: NY, init: FAST + shell() } : { width: 1280, height: 820, tz: NY, init: FAST + "window.gofartherDesktop.connectorBack = (f) => { window.__back = f; };" }), { p, r } = y; try {
    const n = await ended(r, "mates"); await changeSchedules(r.bucket, UID, EMAIL, (d) => { d.items = [{ id: "sabcdefgh0", name: "Notion summary", task: "Send me a summary of my Notion tasks.", tz: NY, every: "day", time: "08:00", next: EIGHT, at: T - DAY, last: 0, runs: 0 }]; }); await signInsMinute(r.env, { fetchFn: n.w.fetchFn, now: T });
    let went = ""; await p.route("https://auth.example.com/**", (route) => { went = route.request().url(); return route.fulfill({ status: 204, body: "" }); }); await p.waitForSelector(CARD); await p.click(CARD + " [data-sia=yes]");
    await p.waitForFunction((s) => /Finish signing in in your browser/.test(document.querySelector(s).innerText), CARD); if (phone) went = await p.evaluate(() => window.__native.of("Browser.open").at(-1).url); else for (let i = 0; i < 50 && !went; i++) await p.waitForTimeout(40);
    const state = new URL(went).searchParams.get("state"); assert.ok(state); assert.equal(await p.locator(CARD + " [data-sia=yes]:not([disabled])").count(), 1, "it can be pressed again");
    if (phone) { await p.evaluate((s) => window.__native.fire("App", "appUrlOpen", { url: "gofarther://back?connector=finish&for=mates&code=ok&state=" + encodeURIComponent(s) }), state); await p.waitForURL(/\/gloopy/); } else await p.evaluate((s) => window.__back({ connector: "finish", for: "mates", code: "ok", state: s }), state);
    for (let i = 0; i < 100 && (await M.readConnectors(r.bucket, UID, "mates"))[0].status !== "ok"; i++) await p.waitForTimeout(100); assert.equal((await M.readConnectors(r.bucket, UID, "mates"))[0].status, "ok");
    await p.waitForSelector("#gfGloopyApp #cdForm", { state: "attached" }); await gone(p); assert.equal(await p.locator(".mcx").count(), 0); assert.deepEqual(y.errors, []);
  } finally { await y.end(); }
});
