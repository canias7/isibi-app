// A LOCAL CHAT'S HISTORY STAYS ON THE PERSON'S COMPUTER (2026-12-24; src/coder-kept.mjs, desktop/chat-store.js, public/coder.js storeCall):
//   KS1-KS6 Coder's server: a new chat's small record, nothing of its words in the bucket whatever is sent, pages' lines, Share,
//           side questions, feedback, the list, Keep chats for;
//   KP1-KP6 the page, with the real server code, the real store on a real disk and the real local runner: a whole life of a chat with
//           not one of its words on the server; offline; an app from before; a browser; the chats from before; Keep chats for.
//   KS7, KP7-KP11 the chats from before, which an app that keeps its chats doesn't show: said plainly, never counted or deleted for
//           it, their timed prompts off and named; and an app like 0.1.96, for which nothing of this changes.
//   KP12 a full disk: a new chat works, and is kept whole once there is room.
// KEPT_SHOTS=<folder> saves screenshots. No model, no network, no account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import fs, { readdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import * as R from "../src/coder-routes.mjs";
import * as K from "../src/coder-kept.mjs";
import * as W from "../src/coder-page-watch.mjs";
import * as RET from "../src/coder-retention.mjs";
import { lineInWatchers, watchPage } from "../src/coder-artifact-share.mjs";
import { chromium, say, callTool, waitFor, sleep, withChat, send, running, idle, chatText, seesText } from "./chat-harness.mjs";

const require = createRequire(import.meta.url), { makeChatStore } = require("../desktop/chat-store.js"), { makeChatRetention } = require("../desktop/chat-retention.js");
const uid = "user-1234567890abcdef", me = { id: uid, email: "ana@test.dev" }, PC = "0123456789abcdef0123456789abcdef", ME = "a".repeat(24), DAY = 86_400_000;
const mkBucket = () => { const m = new Map(), puts = []; let n = 0; const tag = new Map(); return { m, puts, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), etag: "e" + tag.get(k), httpEtag: '"e' + tag.get(k) + '"' } : null; }, async put(k, v, o) { const c = o && o.onlyIf; if (c && c.etagMatches && c.etagMatches !== "e" + tag.get(k)) return null; if (c && c.etagDoesNotMatch && m.has(k)) return null; puts.push([k, String(v)]); m.set(k, String(v)); tag.set(k, ++n); return { etag: "e" + n }; }, async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async head(k) { return m.has(k) ? {} : null; }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, uploaded: new Date() })), truncated: false }; } }; };
const env = (b) => ({ CODER_ON: "on", CODER_USERS: me.email, CODER_BUCKET: b, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") });
const asked = [];
const go = async (b, method, path, body, headers = {}) => { const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder" + path, { method, headers: { "content-type": "application/json", ...headers }, ...(body ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) }), env(b), {}, { authUser: async () => me, cloudPaused: true, sideAnswer: async (msgs, thread, q) => { asked.push({ msgs, thread, q }); return "Aside: 42."; } }); return { status: r.status, data: await r.json() }; };
const key = (id, f) => "coder/" + uid + "/" + id + "/" + f;
const NEW = { where: "local", folder: "/Users/ana/shop", computer: "Ana's Mac", computerId: PC, kind: "folder", keep: "computer" };
const make = async (b) => (await go(b, "POST", "/projects", NEW)).data.project;
/** Every key and value ever written that has one of these words. */
const leaks = (b, words) => b.puts.filter(([k, v]) => words.some((w) => v.includes(w) || k.includes(w))).map(([k]) => k);

test("KS1 a new chat's record is small: only the fields that are named, no title, no turn; an app from before gets a chat as before", async () => {
  const b = mkBucket(), p = await make(b);
  assert.equal(p.kept, "computer"); assert.match(p.id, K.LOCAL_ID);
  const rec = JSON.parse(b.m.get(key(p.id, "meta.json")));
  for (const k of Object.keys(rec)) assert.ok(K.RECORD_FIELDS.includes(k), k);
  for (const k of ["title", "goal", "context", "queue", "events", "messages", "turn", "cwd", "lastSave"]) assert.ok(!K.RECORD_FIELDS.includes(k), k);
  assert.deepEqual([...b.m.keys()].filter((k) => k.includes(p.id)), [key(p.id, "meta.json")]);
  const old = (await go(b, "POST", "/projects", { ...NEW, keep: undefined })).data.project;
  assert.equal(old.kept, undefined);
  assert.equal((await go(b, "POST", "/projects/" + old.id + "/local-save", { events: [{ type: "user", text: "hi" }], messages: [] })).status, 200);
  assert.equal((await go(b, "GET", "/projects/" + old.id)).data.events.length, 1);
});

test("KS1b a new Mate on this computer: the server writes its greeting and keeps none of it, not its name, its job or the person's", async () => {
  const b = mkBucket(), r = await go(b, "POST", "/projects", { ...NEW, gloopy: { name: "Zebrina", job: "Read my zebra emails every morning" }, person: "Zeb" });
  assert.match(r.data.hello.events[0].text, /^Hi Zeb! I'm Zebrina/); assert.match(r.data.hello.events[0].text, /I ask before I open anything else/); assert.deepEqual(r.data.hello.events.map((e) => e.type), ["text", "hello", "hello"]); assert.match(r.data.hello.events[0].text, /on this computer, in my own folder, and I ask before/); assert.match(r.data.hello.events[2].text, /Keep this computer on/); assert.match(r.data.hello.note, /not the owner/);
  assert.deepEqual(leaks(b, ["Zeb", "zebra"]), []); assert.equal((await go(b, "POST", "/projects", NEW)).data.hello, undefined);
});

test("KS2 whatever is sent for a kept chat, none of its words reach the bucket", async () => {
  const b = mkBucket(), { id } = await make(b), S = "ZEBRA";
  const ev = [{ type: "user", text: S }, { type: "done", text: S }], ms = [{ role: "user", content: S }];
  for (const [path, body] of [["/local-save", { events: ev, messages: ms, title: S, goal: { reason: S }, context: { x: S }, cwd: "/" + S }], ["/local-save", { partial: true, events: ev, title: S }], ["/local-save", { replace: true, events: ev, messages: ms }], ["", { title: S }], ["/goal", { condition: S }], ["/autocompact", { value: "500k" }], ["/archive", { archived: true }]]) {
    const r = await go(b, "POST", "/projects/" + id + path, body);
    assert.equal(r.status, 409, path); assert.equal(r.data.error, "This chat is kept on Ana's Mac. Open it in the desktop app there.");
  }
  const rec = await go(b, "POST", "/projects/" + id + "/local-record", { ...NEW, used: true, title: S, events: ev, messages: ms, goal: { condition: S }, note: S, status: S });
  assert.equal(rec.status, 200);
  assert.deepEqual((await go(b, "POST", "/suggest-cards", { project: id, card: "c1", added: [S] })).data, { ok: true, state: null });
  const q = await go(b, "POST", "/projects/" + id + "/btw", { question: S + "?", messages: ms, thread: [{ q: S, a: S }] });
  assert.equal(q.status, 200); assert.equal(q.data.answer, "Aside: 42."); assert.equal(q.data.row.q, S + "?");
  assert.deepEqual([asked.at(-1).msgs, asked.at(-1).thread.length], [ms, 1], "answered from what came with it");
  assert.deepEqual(leaks(b, [S]), []);
  const g = await go(b, "GET", "/projects/" + id);
  assert.deepEqual([g.data.events, g.data.messages, g.data.kept, g.data.project.title], [[], [], true, ""]);
});

test("KS3 the small record: its time, archive, made again when it is lost; only its own computer may say; gone deletes all of it", async () => {
  const b = mkBucket(), { id } = await make(b), rec = (x) => go(b, "POST", "/projects/" + id + "/local-record", { ...NEW, ...x });
  const past = Date.now() - 5 * DAY; await b.put(key(id, "meta.json"), JSON.stringify({ ...JSON.parse(b.m.get(key(id, "meta.json"))), at: past, pr: { number: 7 }, prRepo: "o/r" }));
  assert.equal((await rec({ at: past - DAY })).data.project.at, past, "never back in time");
  assert.ok((await rec({ at: Date.now() + DAY })).data.project.at <= Date.now(), "never the future");
  assert.equal((await rec({ used: true })).data.project.pr.number, 7);
  assert.ok((await rec({ archived: true })).data.project.archived); assert.equal((await rec({ archived: false })).data.project.archived, undefined);
  assert.equal((await rec({ computerId: "f".repeat(32) })).status, 409); assert.equal((await rec({ computerId: "" })).status, 409);
  assert.equal((await rec({ computerId: "f".repeat(32), gone: true })).status, 409);
  b.m.delete(key(id, "meta.json"));
  assert.equal((await rec({ used: true })).data.project.id, id, "made again");
  assert.equal((await go(b, "POST", "/projects/shop-aaaa0001/local-record", NEW)).status, 404, "only a local chat's id");
  assert.equal((await go(b, "POST", "/projects/local-x/local-record", NEW)).status, 404);
  assert.equal((await rec({ gone: true })).status, 200); assert.deepEqual([...b.m.keys()].filter((k) => k.includes(id)), []);
  assert.equal((await rec({ gone: true })).status, 200, "twice is no matter"); assert.ok(!b.m.has(key(id, "meta.json")));
  // (A chat from before is never turned into one, nor deleted by this.)
  const old = (await go(b, "POST", "/projects", { ...NEW, keep: undefined })).data.project.id;
  for (const x of [{}, { gone: true }]) assert.equal((await go(b, "POST", "/projects/" + old + "/local-record", { ...NEW, ...x })).status, 404);
  assert.ok(b.m.has(key(old, "meta.json")));
});

test("KS4 a line about the chat's pages waits for the desktop app, is given until it is taken, and is no step on the server", async () => {
  const b = mkBucket(), { id } = await make(b);
  await W.lineInChat(b, uid, id, "Comments are waiting on Page: Prices"); await watchPage(b, uid, "page1", uid, id); await lineInWatchers(b, uid, "page1", "A second line");
  assert.ok(!b.m.has(key(id, "events.json")));
  const rec = (x) => go(b, "POST", "/projects/" + id + "/local-record", { ...NEW, ...x }), first = (await rec({})).data;
  assert.ok(first.project.noteAt > 0); assert.ok(first.lines.length >= 1); assert.match(first.lines[0].text, /Comments are waiting/);
  assert.equal((await rec({})).data.lines.length, first.lines.length, "still there until taken");
  assert.deepEqual((await rec({ seen: first.lines.map((l) => l.nid) })).data.lines, []); assert.deepEqual((await rec({})).data.lines, []);
  for (let i = 0; i < 30; i++) await K.keepPageLine(b, uid, id, { type: "note", text: "n" + i });
  assert.equal((await rec({})).data.lines.length, K.PAGE_LINES_MAX);
});

test("KS5 Share: the link shows the copy that was sent, keys hidden, and it goes with Private and with the chat", async () => {
  const b = mkBucket(), { id } = await make(b), share = (x) => go(b, "POST", "/projects/" + id + "/share", x), k = "sk-ant-api03-" + "A".repeat(80);
  assert.equal((await share({ visibility: "public" })).status, 409, "not without the copy");
  assert.equal((await share({ visibility: "public", snapshot: { title: "Shop", events: [{ type: "user", text: "Key " + k }, { type: "done", text: "Done" }] } })).data.project.visibility, "public");
  const s = await go(b, "GET", "/shared/" + id);
  assert.deepEqual([s.data.shared.title, s.data.events.length], ["Shop", 2]); assert.ok(!JSON.stringify([s.data, ...b.puts]).includes(k));
  await share({ visibility: "private" });
  assert.equal((await go(b, "GET", "/shared/" + id)).status, 404); assert.ok(!b.m.has(key(id, "shared.json")));
  await share({ visibility: "public", snapshot: { title: "Shop", events: [] } });
  assert.equal((await go(b, "DELETE", "/projects/" + id)).status, 200); assert.deepEqual([...b.m.keys()].filter((x) => x.includes(id)), []);
});

test("KS6 the list, the empty ones' sweep and Keep chats for: a kept chat is never old here; the app is told every device's pins", async () => {
  const b = mkBucket(), { id } = await make(b), old = { ...JSON.parse(b.m.get(key(id, "meta.json"))), at: Date.now() - 400 * DAY };
  await b.put("coder/" + uid + "/settings.json", JSON.stringify({ keepChats: 7, keepChatsAsked: true }));
  assert.equal((await go(b, "GET", "/projects")).data.projects[0].empty, true);
  await b.put(key(id, "meta.json"), JSON.stringify({ ...old, used: true }));
  const l = (await go(b, "GET", "/projects", null, { "x-coder-dev": "device-0001", "x-coder-pinned": "local-pin00001", "x-coder-keeps": "1" })).data;
  assert.deepEqual([l.projects[0].id, l.projects[0].kept, l.projects[0].title, l.projects[0].name, l.projects[0].empty], [id, "computer", "", "shop", undefined]);
  assert.deepEqual([l.retention.deleted, l.retention.pending, l.retention.pinned], [[], 0, ["local-pin00001"]]);
  assert.equal((await go(b, "GET", "/projects")).data.retention.pinned, undefined);
  assert.equal(RET.chatIsOld({ ...old, used: true }, { keep: 7, now: Date.now() }), false);
  await b.put(key(id, "meta.json"), JSON.stringify(old));
  assert.deepEqual((await go(b, "GET", "/projects")).data.projects, [], "never used, and old: gone");
});

// ── THE PAGE ──
const skip = chromium ? { timeout: 150000 } : { skip: "no browser here", timeout: 150000 };
const SHOTS = process.env.KEPT_SHOTS || "";
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, n + ".png") }); };
/** The page over the real server code; `store`: with the desktop app's store (else an app from before). */
async function real(answer, f, { store = true, seed = null, wire = null } = {}) {
  const b = mkBucket();
  if (seed) await seed(b);
  await withChat(answer, async (x) => {
    const w = { fail: null, store: null, calls: [], now: 0 };
    // (`full`: this computer's disk is full; the store's own files can't be written.)
    const fsx = { ...fs, promises: { ...fs.promises, open: (...a) => (w.full ? Promise.reject(Object.assign(new Error("no space"), { code: "ENOSPC" })) : fs.promises.open(...a)) } };
    const S = () => (w.store ||= makeChatStore({ fsx, home: x.c.home, owner: () => ME, now: () => w.now || Date.now() }));
    const old = makeChatRetention({ file: join(x.c.top, "ret.json"), home: x.c.home, scratchRoot: "" });
    await x.ctx.exposeBinding("__chats", async (_s, o) => { w.calls.push(o.op); const r = await S().run(o); return o.op === "list" && w.shut ? { ...r, unread: w.shut } : r; });
    await x.ctx.exposeBinding("__ret", async (_s, o) => { const r = old.apply(o); if (!o.store) return r; const k = await S().sweep({ ...o, running: [] }); return { ...r, store: true, pending: k.pending, forgot: k.forgot, kept: k.forgot }; });
    await x.ctx.addInitScript(([pc, on, proj]) => { const L = window.gofartherDesktop.local; L.info = async () => ({ computer: "Ana's Mac", computerId: pc, platform: "darwin", signedIn: true }); L.signin = async () => ({ ok: true, computerId: pc }); L.scratch = async () => ({ path: proj, label: "~/shop", name: "shop", trusted: true }); L.retention = (o) => window.__ret(JSON.parse(JSON.stringify(o))); if (on) L.chats = (o) => window.__chats(JSON.parse(JSON.stringify(o))); }, [PC, store, x.c.proj]);
    const reqs = [];
    await x.ctx.route(/https:\/\/gofarther\.test\/api\/coder\//, async (route) => {
      const q = route.request(), u = new URL(q.url()), h = q.headers();
      if (w.fail) { if (w.fail === "off") return route.abort("internetdisconnected"); return route.fulfill({ status: 503, contentType: "application/json", body: "{}" }); }
      if (!/^\/api\/coder\/(projects|settings|chat-timers|feedback|shared|suggest-cards)/.test(u.pathname)) return route.fallback();
      reqs.push([q.method(), u.pathname.slice(10), q.postData() || "", h["x-coder-keeps"]]);
      const r = await go(b, q.method(), u.pathname.slice(10) + u.search, q.postData() || undefined, Object.fromEntries(Object.entries(h).filter(([k]) => /^x-coder-(dev|pinned|keeps)$/.test(k))));
      return route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.data) });
    });
    const reload = async () => { await x.p.reload({ waitUntil: "domcontentloaded" }); await x.p.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" }); await sleep(400); };
    if (wire) await wire(x, w);
    await reload();
    x.errors.length = 0;
    await f({ ...x, b, w, S, reqs, reload });
  });
}
const newChat = async (p, t) => { await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); await p.fill("#cdNlIn", t); await p.press("#cdNlIn", "Enter"); };
const rows = (p) => p.evaluate(() => [...document.querySelectorAll(".gf-item[data-chat]")].map((x) => [x.dataset.chat, x.querySelector(".gf-item-t").textContent.trim()]));
const open = async (p, id, t) => { await p.click(`.gf-item[data-chat="${id}"]`); await seesText(p, t); await sleep(200); };
const WORDS = ["ZEBRA", "QUAGGA", "OKAPI", "TAPIR", "LEMUR", "GECKO"];

test("KP1 a chat's whole life in the app: sent, answered, reloaded, renamed, a goal, /btw, /clear, archived, deleted; not one word of it on the server", skip, async () => {
  let n = 0;
  await real(async (req) => (++n === 1 ? callTool("bash", { command: "echo QUAGGA" }) : say("Answer OKAPI " + n)), async ({ p, b, S, reqs, reload, D, errors }) => {
    await newChat(p, "Count the ZEBRA files"); await seesText(p, "Answer OKAPI"); await idle(p);
    const id = (await S().run({ op: "list" })).chats[0].id;
    await waitFor(async () => (await S().run({ op: "read", id })).project.turn === 1);
    await reload(); await waitFor(async () => (await rows(p)).length === 1);
    assert.match((await rows(p))[0][1], /ZEBRA/); await open(p, id, "Answer OKAPI"); assert.match(await chatText(p), /Count the ZEBRA files[\s\S]*Answer OKAPI/);
    await shot(p, "1-chat-after-reload");
    // (Coder still knows the conversation after the reload.)
    const was = D.seen.length; await send(p, "And TAPIR?"); await waitFor(() => D.seen.length > was); await idle(p);
    assert.match(JSON.stringify(D.seen.at(-1).req.messages), /ZEBRA[\s\S]*TAPIR/);
    await waitFor(async () => (await S().run({ op: "read", id })).project.turn === 2);
    await send(p, "/btw what is LEMUR?"); await seesText(p, "Aside: 42."); assert.match(JSON.stringify(asked.at(-1).msgs), /ZEBRA/);
    assert.equal((await S().run({ op: "btw", id })).thread.length, 1); await p.keyboard.press("Escape");
    await send(p, "/rename GECKO chat"); await waitFor(async () => (await S().run({ op: "read", id })).project.title === "GECKO chat");
    await send(p, "/goal LEMUR is done"); await waitFor(async () => !!(await S().run({ op: "read", id })).project.goal); await sleep(400); await idle(p);
    await send(p, "/clear"); await waitFor(async () => !(await S().run({ op: "read", id })).messages.length);
    assert.equal((await S().run({ op: "read", id })).project.goal, null);
    assert.equal(JSON.parse(b.m.get(key(id, "meta.json"))).used, true);
    assert.deepEqual(leaks(b, WORDS), [], "nothing of it was ever written");
    assert.deepEqual(reqs.filter((r) => /local-save|\/goal|\/archive/.test(r[1])), [], "nor sent");
    assert.deepEqual(reqs.filter((r) => WORDS.some((w) => r[2].includes(w))).map((r) => r[1].split("/").pop()), ["btw"], "but for the side question itself");
    await p.hover(`.gf-item[data-chat="${id}"]`); await p.click(`[data-rowmenu="${id}"]`); await p.click(`[data-delete="${id}"]`); await p.click(".cd-sure-yes");
    await waitFor(async () => !(await rows(p)).length);
    assert.equal((await S().run({ op: "state", id })).state, "none"); assert.deepEqual([...b.m.keys()].filter((k) => k.includes(id)), []);
    assert.deepEqual(errors, []);
  });
});

test("KP2 offline: the list and the chats are there; a turn's end is kept with no server, and the server hears of it later", skip, async () => {
  await real(async () => say("Answer."), async ({ p, b, w, S, reload, D }) => {
    await newChat(p, "First words"); await seesText(p, "Answer."); await idle(p); const id = (await S().run({ op: "list" })).chats[0].id;
    await waitFor(async () => (await S().run({ op: "read", id })).project.turn === 1); await sleep(300);
    for (const how of ["off", "503"]) {
      w.fail = how; await reload(); await waitFor(async () => (await rows(p)).length === 1); await open(p, id, "Answer.");
      assert.doesNotMatch(await p.textContent("body"), /could not be loaded/);
      await send(p, "/rename Kept " + how); await waitFor(async () => (await S().run({ op: "read", id })).project.title === "Kept " + how);
    }
    // (The network goes while Coder works: the answer is kept, with no line that it is not saved.)
    w.fail = null; await reload(); await open(p, id, "Answer."); D.hold.turn = { waiting: 0, wait: new Promise((ok) => { D.go = ok; }) };
    await send(p, "Second"); await waitFor(() => D.hold.turn.waiting > 0); w.fail = "off"; D.go(); await waitFor(async () => (await S().run({ op: "read", id })).project.turn === 2);
    await sleep(500); assert.doesNotMatch(await p.textContent("body"), /not saved yet/);
    // (The server lost its record: made again with the next look at the list.)
    b.m.delete(key(id, "meta.json")); w.fail = null; await reload(); await waitFor(() => b.m.has(key(id, "meta.json"))); assert.equal(JSON.parse(b.m.get(key(id, "meta.json"))).kept, "computer");
  });
});

test("KP3 an app from before, with no store: its chats are on the server as they were, and one kept by a newer app says to update", skip, async () => {
  let kept = "";
  await real(async () => say("Answer."), async ({ p, b, reload }) => {
    await newChat(p, "Old way"); await seesText(p, "Answer."); await idle(p);
    const saved = () => [...b.m.keys()].map((k) => /\/(local-[a-z0-9]+)\/messages\.json$/.exec(k)).find(Boolean);
    assert.ok(await waitFor(() => !!saved())); const id = saved()[1];
    await waitFor(() => JSON.parse(b.m.get(key(id, "meta.json"))).turn === 1);
    await reload(); await open(p, id, "Answer.");
    await open(p, kept, "This chat is kept on this computer. Update the desktop app to open it."); assert.equal(await p.locator("#cdIn").count(), 0); await shot(p, "2-older-app");
  }, { store: false, seed: async (b) => { kept = (await make(b)).id; await go(b, "POST", "/projects/" + kept + "/local-record", { ...NEW, used: true }); } });
});

test("KP4 a browser's view: no row, and by its address one grey line says where the chat is kept", skip, async () => {
  let kept = "";
  await real(async () => say("x"), async ({ browser, p, ctx, b }) => {
    // (A plain browser: no desktop app at all.)
    await ctx.addInitScript(() => { delete window.gofartherDesktop; });
    await p.reload({ waitUntil: "domcontentloaded" }); await waitFor(() => p.evaluate(() => !!(window.CoderView && window.CoderView._state.projects)));
    // (Not listed in a browser since 2026-12-24; opened by its address it says where it is.)
    assert.deepEqual(await rows(p), []); await p.evaluate((id) => { window.CoderView.split.open(id); }, kept); await seesText(p, "This chat is kept on Ana's Mac. Open it in the desktop app there.");
    const s = await p.$eval("#cdLocalAway", (e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopWidth, c.boxShadow]; });
    assert.equal(await p.locator(".cd-starts, #cdShare, #cdIn").count(), 0, "nothing is offered that can't be done here"); assert.equal(await p.textContent("#cdTitleBar"), "shop");
    assert.deepEqual(s, ["rgba(0, 0, 0, 0)", "0px", "none"]); await shot(p, "3-browser"); void browser; void b;
  }, { store: false, seed: async (b) => { kept = (await make(b)).id; await go(b, "POST", "/projects/" + kept + "/local-record", { ...NEW, used: true }); } });
});

test("KP5 the chats from before on the server are not listed or opened in an app with a store, and stay untouched; a damaged one says so", skip, async () => {
  let old = "", was = "";
  await real(async () => say("Answer."), async ({ p, b, S, c, reload }) => {
    assert.deepEqual(await rows(p), []);
    await p.goto("https://gofarther.test/?chat=" + old, { waitUntil: "domcontentloaded" }); await sleep(1500);
    assert.doesNotMatch(await p.textContent("body"), /Old secret/);
    await newChat(p, "New one"); await seesText(p, "Answer."); await idle(p); const id = (await S().run({ op: "list" })).chats[0].id;
    await waitFor(async () => (await S().run({ op: "read", id })).project.turn === 1);
    assert.equal([...b.m].filter(([k]) => k.includes(old)).map(([k, v]) => k + v).join("|"), was, "nothing of it changed or deleted");
    const root = join(c.home, ".coder", "projects"), f = join(root, readdirSync(root).find((d) => existsSync(join(root, d, id + ".steps.jsonl"))), id + ".steps.jsonl"), good = readFileSync(f, "utf8");
    writeFileSync(f, good.slice(0, -20)); await reload(); await p.click(`.gf-item[data-chat="${id}"]`); await seesText(p, "could not be read, so nothing was changed");
    assert.equal(readFileSync(f, "utf8"), good.slice(0, -20)); await shot(p, "4-damaged");
  }, { seed: async (b) => { old = (await go(b, "POST", "/projects", { ...NEW, keep: undefined })).data.project.id; await go(b, "POST", "/projects/" + old + "/local-save", { events: [{ type: "user", text: "Old secret" }], messages: [{ role: "user", content: "Old secret" }], title: "Old secret" }); was = [...b.m].filter(([k]) => k.includes(old)).map(([k, v]) => k + v).join("|"); } });
});

test("KP6 Keep chats for: the notice counts this computer's chats, Delete them deletes the files and the small records; Share and a report send only when asked", skip, async () => {
  await real(async () => say("Answer PANGOLIN"), async ({ p, b, w, S, reload }) => {
    for (const t of ["Old PANGOLIN one", "Old two"]) { await newChat(p, t); await seesText(p, "Answer PANGOLIN"); await idle(p); await sleep(600); }
    const ids = (await S().run({ op: "list" })).chats.map((c) => c.id); assert.equal(ids.length, 2);
    // Share: the dialog, the copy, brought up to date when asked.
    assert.deepEqual(leaks(b, ["PANGOLIN"]), []);
    await p.evaluate(() => { const x = document.querySelector("#cdShare, [data-share-open], [data-share]"); if (x) x.click(); });
    if (await p.locator(".cd-share").count()) {
      await p.click('[data-share-vis="public"]'); await p.waitForSelector("#cdShareAgain"); assert.match(await p.textContent(".cd-share"), /as it was when you shared it/); await shot(p, "5-share");
      assert.ok(leaks(b, ["PANGOLIN"]).every((k) => k.endsWith("/shared.json"))); await p.click("#cdShareAgain"); await seesText(p, "Updated"); await p.click('[data-share-vis="private"]'); await waitFor(() => ![...b.m.keys()].some((k) => k.endsWith("/shared.json"))); await p.click("#cdShareDone");
    } else assert.fail("no Share button found");
    // A report with the conversation.
    await send(p, "/feedback Broken"); await p.fill('[data-fb-f="w:details"]', "It broke"); await p.check("[data-fb-tr]"); await p.click("[data-fbw-send]"); await seesText(p, "Your report was sent");
    const rep = [...b.m].filter(([k]) => k.startsWith("coder-feedback/")); assert.equal(rep.length, 1); assert.match(rep[0][1], /Answer PANGOLIN/);
    // 40 days later: the open chat stays.
    await p.click("#cdSideNew"); w.now = Date.now() + 40 * DAY; await reload(); await p.waitForSelector(".cd-keep-ask", { timeout: 20000 });
    assert.match(await p.textContent(".cd-keep-ask"), /[12] chats? (is|are) older than that/); assert.equal((await S().run({ op: "list" })).chats.length, 2);
    await p.click('[data-keep-ask="delete"]'); await waitFor(async () => (await S().run({ op: "list" })).chats.length < 2);
    await sleep(1500); // (the second one's deletion may still be under way)
    const left = (await S().run({ op: "list" })).chats.map((c) => c.id), gone = ids.filter((i) => !left.includes(i));
    await waitFor(() => gone.every((i) => !b.m.has(key(i, "meta.json")))); await waitFor(async () => !(await rows(p)).some((r) => gone.includes(r[0])));
    for (const i of left) assert.ok(b.m.has(key(i, "meta.json")), "a chat still here keeps its small record");
  });
});

// ── THE CHATS FROM BEFORE, AFTER AN UPDATE ──
/** A chat saved on the server as 0.1.96 did, last used `days` ago -> its id. */
async function oldChat(b, title, days = 400) {
  const id = (await go(b, "POST", "/projects", { ...NEW, keep: undefined })).data.project.id;
  await go(b, "POST", "/projects/" + id + "/local-save", { events: [{ type: "user", text: title }, { type: "done", text: "Did " + title }], messages: [{ role: "user", content: title }], title });
  await b.put(key(id, "meta.json"), JSON.stringify({ ...JSON.parse(b.m.get(key(id, "meta.json"))), at: Date.now() - days * DAY }));
  const list = "coder/" + uid + "/projects.json"; if (b.m.has(list)) await b.put(list, b.m.get(list).replace(/"at":\d+/g, '"at":' + (Date.now() - days * DAY)));
  return id;
}
const settings = (b, v) => b.put("coder/" + uid + "/settings.json", JSON.stringify(v));
const has = (b, id) => ["meta.json", "messages.json"].every((f) => b.m.has(key(id, f)));
/** The app's own file of timed prompts (desktop/session-crons.js), and the two calls the page has for it. */
const { makeSessionCrons } = require("../desktop/session-crons.js");
const withCrons = (jobs) => async (x, w) => {
  w.crons = makeSessionCrons({ file: join(x.c.top, "session-crons.json") });
  for (const [id, l] of Object.entries(jobs())) w.crons.save(id, l);
  await x.ctx.exposeBinding("__crons", (_s, o) => (o ? w.crons.save(o.chat, o.jobs) : w.crons.load()));
  await x.ctx.addInitScript(() => { const L = window.gofartherDesktop.local; L.cronsLoad = () => window.__crons(null); L.cronsSave = (o) => window.__crons(JSON.parse(JSON.stringify(o))); });
};
const daily = (id, prompt) => ({ id, cron: "0 9 * * *", prompt, recurring: true, at: Date.now() - 5 * DAY, next: Date.now() - DAY, expires: Date.now() + 20 * DAY });
const once = (id, prompt) => ({ id, cron: "30 14 3 5 *", prompt, recurring: false, at: Date.now() - 5 * DAY, next: Date.now() - DAY });
const TOLD = ".cd-tell-list";

test("KS7 the server's age sweep: an app that keeps its chats, or a browser, neither counts nor loses the chats it doesn't list; an app from before does, as it did", async () => {
  const b = mkBucket(), id = await oldChat(b, "Old one");
  await settings(b, { keepChats: 30 });
  for (const v of ["1", "0"]) assert.deepEqual((({ pending, deleted }) => [pending, deleted])((await go(b, "GET", "/projects", null, { "x-coder-keeps": v })).data.retention), [0, []], v);
  assert.equal((await go(b, "GET", "/projects")).data.retention.pending, 1);
  await settings(b, { keepChats: 30, keepChatsAsked: true });
  for (const v of ["1", "0"]) { assert.deepEqual((await go(b, "GET", "/projects", null, { "x-coder-keeps": v })).data.retention.deleted, [], v); assert.ok(has(b, id), v); }
  assert.deepEqual((await go(b, "GET", "/projects")).data.retention.deleted, [id]); assert.ok(!has(b, id));
});

test("KP7 an old chat opened by its link says it is from before, not that it was deleted; one that was deleted still says that; no question about old chats", skip, async () => {
  let old = "";
  await real(async () => say("x"), async ({ p, b, reqs }) => {
    await sleep(800); assert.equal(await p.locator(".cd-keep-ask").count(), 0, "nothing is asked about chats that can't be seen");
    assert.ok(reqs.filter((r) => r[0] === "GET" && r[1] === "/projects").every((r) => r[3] === "1"));
    await p.goto("https://gofarther.test/?chat=" + old, { waitUntil: "domcontentloaded" }); await p.waitForSelector("#cdOpenFail");
    const t = await p.textContent("#cdOpenFail"); assert.match(t, /It is from before chats were kept on this computer, and isn’t shown in this version\. Nothing in it was changed\./); assert.doesNotMatch(t, /deleted|another account|connection/);
    assert.equal(await p.locator(".cd-errbar, #cdOpenRetry").count(), 0); await shot(p, "7-old-chat");
    await p.goto("https://gofarther.test/?chat=local-zzzz9999", { waitUntil: "domcontentloaded" }); await seesText(p, "This chat is no longer there."); assert.ok(has(b, old));
  }, { seed: async (b) => { old = await oldChat(b, "Old plan"); await settings(b, { keepChats: 7 }); } });
});

test("KP8 an account that already answered the question: the old chats stay on the server when an app that keeps its chats, or a browser, lists them", skip, async () => {
  let old = "";
  const seed = async (b) => { old = await oldChat(b, "Old plan"); await settings(b, { keepChats: 7, keepChatsAsked: true }); };
  await real(async () => say("x"), async ({ p, b, reload }) => { await reload(); await sleep(500); assert.ok(has(b, old)); assert.deepEqual(await rows(p), []); }, { seed });
  await real(async () => say("x"), async ({ p, ctx, b, reqs }) => {
    await ctx.addInitScript(() => { delete window.gofartherDesktop; }); await b.put("x", "1"); old = await oldChat(b, "Seen by nobody"); reqs.length = 0;
    await p.reload({ waitUntil: "domcontentloaded" }); await waitFor(() => reqs.some((r) => r[1] === "/projects")); await sleep(500);
    assert.ok(reqs.filter((r) => r[0] === "GET" && r[1] === "/projects").every((r) => r[3] === "0")); assert.ok(has(b, old)); assert.equal(await p.locator(".cd-keep-ask").count(), 0);
  }, { store: false });
});

test("KP9 timed prompts of an old chat: off, kept in the app's file whatever their time, named in one notice, and on the Schedule page; a deleted chat's go as before", skip, async () => {
  let old = "";
  await real(async () => say("x"), async ({ p, w, D, reload, errors }) => {
    await p.waitForSelector(TOLD); const t = await p.textContent(TOLD);
    assert.match(t, /Every day at 9:00.AM: Check the build/); assert.match(t, /once: Remind me about the invoice/); assert.doesNotMatch(t, /Gone chat/); assert.equal(await p.locator(TOLD + " li").count(), 2); await shot(p, "8-timed-prompts");
    await p.click(TOLD + " .cd-sure-yes");
    await waitFor(() => (w.crons.load()[old] || []).every((c) => c.held && c.told)); assert.deepEqual(w.crons.load()[old].map((c) => c.prompt), ["Check the build", "Remind me about the invoice"]);
    const was = JSON.stringify(w.crons.load()[old]); await reload(); await sleep(1500);
    assert.equal(await p.locator(TOLD).count(), 0, "said once"); assert.equal(JSON.stringify(w.crons.load()[old]), was); assert.equal(D.seen.length, 0, "nothing ran");
    assert.deepEqual(errors, []);
  }, { seed: async (b) => { old = await oldChat(b, "Old plan", 3); }, wire: withCrons(() => ({ [old]: [daily("aaaaaaa1", "Check the build"), once("aaaaaaa2", "Remind me about the invoice")], "local-zzzz9999": [once("aaaaaaa3", "Gone chat")] })) });
});

test("KP10 an app like 0.1.96, which keeps no chats: its old chats are listed and open, Keep chats for asks and deletes, and its timed prompts are neither held nor told", skip, async () => {
  let old = "", recent = "";
  await real(async () => say("Answer."), async ({ p, b, w, reqs }) => {
    await p.waitForSelector(".cd-keep-ask"); assert.match(await p.textContent(".cd-keep-ask"), /1 chat is older than that/);
    assert.ok(reqs.every((r) => r[3] === undefined), "asks as it did"); assert.equal(await p.locator(TOLD).count(), 0);
    assert.deepEqual((await rows(p)).map((r) => r[0]).sort(), [old, recent].sort());
    assert.deepEqual(w.crons.load()[recent].map((c) => [c.prompt, c.held, c.told, c.next > Date.now()]), [["Check the build", undefined, undefined, true]], "back as before: the one past its time dropped, the other's next run");
    await p.click('[data-keep-ask="delete"]'); await waitFor(() => !has(b, old)); assert.ok(has(b, recent));
    await open(p, recent, "Did Recent plan"); assert.equal(await p.locator("#cdOpenFail").count(), 0);
  }, { store: false, seed: async (b) => { old = await oldChat(b, "Old plan"); recent = await oldChat(b, "Recent plan", 2); await settings(b, { keepChats: 30 }); }, wire: withCrons(() => ({ [recent]: [daily("aaaaaaa1", "Check the build"), once("aaaaaaa2", "Remind me")] })) });
});

test("KP11 a folder of chats that can't be opened: the others are listed, and it is said once", skip, async () => {
  await real(async () => say("Answer."), async ({ p, w, reload, S }) => {
    await newChat(p, "Still here"); await seesText(p, "Answer."); await idle(p); await waitFor(async () => (await S().run({ op: "list" })).chats[0]?.turn === 1);
    w.shut = ["-Users-ana-locked"]; await reload(); await p.waitForSelector(TOLD); assert.match(await p.textContent(TOLD), /Some chats could not be read[\s\S]*this folder[\s\S]*~\/\.coder\/projects\/-Users-ana-locked/); await shot(p, "9-folder");
    await p.click(TOLD + " .cd-sure-yes"); assert.equal((await rows(p)).length, 1);
    await reload(); await sleep(800); assert.equal(await p.locator(TOLD).count(), 0);
  });
});

test("KP12 the disk is full: a new chat works all the same, says its answer is not saved, opens again from what the page has, and is kept whole once there is room", skip, async () => {
  const answer = async (req) => { const l = JSON.stringify(req.messages); return say("Answer OKAPI " + (l.includes("TAPIR") ? 3 : l.includes("ZEBRA") ? 2 : 1) + "."); };
  await real(answer, async ({ p, b, w, S, reload, D, errors }) => {
    await newChat(p, "Kept before"); await seesText(p, "Answer OKAPI 1."); await idle(p); await waitFor(async () => (await S().run({ op: "list" })).chats[0]?.turn === 1);
    w.full = true; await newChat(p, "Count the ZEBRA files"); await seesText(p, "Answer OKAPI 2."); await idle(p);
    assert.doesNotMatch(await p.textContent("body"), /Your message is back in the box/);
    await seesText(p, "The last answer in this chat is not saved yet."); await shot(p, "12-full-disk");
    assert.equal((await S().run({ op: "list" })).chats.length, 1); assert.equal((await rows(p)).length, 2, "it is in the list");
    const id = await p.evaluate(() => window.CoderView._state.project.id), other = (await rows(p)).find((x) => x[0] !== id)[0];
    // (Another chat and back: still there, and Coder still knows it.)
    await open(p, other, "Answer OKAPI 1."); await open(p, id, "Answer OKAPI 2."); assert.match(await chatText(p), /Count the ZEBRA files/);
    const was = D.seen.length; await send(p, "And TAPIR?"); await waitFor(() => D.seen.length > was); await seesText(p, "Answer OKAPI 3."); await idle(p);
    assert.match(JSON.stringify(D.seen.at(-1).req.messages), /ZEBRA[\s\S]*TAPIR/);
    // (Room again: the next try keeps all of it, each step once.)
    w.full = false; await seesText(p, "not saved yet"); await p.click("#cdSaveRetry");
    await waitFor(async () => (await S().run({ op: "read", id })).ok); await waitFor(async () => !/not saved yet/.test(await p.textContent("body")));
    const k = await S().run({ op: "read", id }), said = (t) => k.events.filter((e) => e.type === t).map((e) => e.text);
    assert.deepEqual(said("user"), ["Count the ZEBRA files", "And TAPIR?"]); assert.deepEqual(said("done"), ["Answer OKAPI 2.", "Answer OKAPI 3."]); assert.match(JSON.stringify(k.messages), /ZEBRA[\s\S]*TAPIR/);
    await reload(); assert.equal((await rows(p)).length, 2); assert.match((await rows(p)).find((x) => x[0] === id)[1], /ZEBRA/); await open(p, id, "Answer OKAPI 3.");
    assert.deepEqual(leaks(b, WORDS), []); assert.deepEqual(errors, []);
  });
});

test("a local Mate's first words say what its Permissions page says of the rest of the computer", async () => {
  const { hello } = await import("../src/gloopy-hello.mjs"), t = (o) => hello({ name: "A", here: true, ...o }).events[0].text;
  assert.match(t({}), /in my own folder, and I ask before I open anything else\./); assert.match(t({ outside: "allow" }), /in your other folders when a job needs it\./); assert.match(t({ outside: "deny" }), /nowhere else on it\./); assert.doesNotMatch(t({ here: false }), /folder/);
  assert.match(hello({ name: "A", job: "Tell me the news every morning", here: true }).events.at(-1).text, /its window can be closed/);
});
