// PAGES A (2026-12-07, owner-approved): a page comment sent to Coder reaches a LOCAL chat; a quiet watch stops after the
// Settings choice (1h, 3.5h default, 8h, 1 day); "Comments are waiting" shown in Plan and after Ctrl+X Ctrl+K; a comment
// reaches whoever last published the page (the chat, or its helper); /tasks has a "Watching pages" section with a Stop per
// page; Ctrl+X Ctrl+K also stops comment replies; a stopped watch says why (idle, connection lost, made room); at most 25
// watched pages per chat, and at 25 the owner is asked whether to drop the oldest.
//
//   PAGES_A_SHOTS=<folder> node --test test/pages-a-1207.test.mjs   saves the 2x screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
const W = await import("../src/coder-page-watch.mjs");
const C = await import("../src/coder-artifact-comments.mjs");
const SH = await import("../src/coder-artifact-share.mjs");
const ART = await import("../src/coder-artifacts.mjs");
const R = await import("../src/coder-routes.mjs");

const KEY = { CODER_TOKEN_KEY: "k".repeat(40) };
const CID = "0123456789abcdef0123456789abcdef";
const memBucket = () => {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer.slice(0) }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : new Uint8Array(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
};
const json = async (b, k) => { const o = await b.get(k); return o ? JSON.parse(await o.text()) : null; };
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const localChat = (b, chat, extra = {}) => b.put("coder/u1/" + chat + "/meta.json", JSON.stringify({ id: chat, where: "local", computerId: CID, status: "idle", mode: "default", turn: 1, ...extra }));
const publish = (b, chat, title, extra = {}) => ART.artifactNow(KEY, b, "u1", { kind: "coder" }, { op: "publish", title, html: "<title>" + title + "</title><p>x</p>", ...extra }, { chat, now: extra.now || 1000 });
const lines = async (b, chat) => ((await json(b, "coder/u1/" + chat + "/events.json")) || []).filter((e) => e.type === "note").map((e) => e.text);

test("PA1 end to end: a comment sent to Coder for a local chat waits in the inbox and only that chat's computer takes it", async () => {
  const b = memBucket();
  await localChat(b, "local-a1");
  const pub = await publish(b, "local-a1", "Menu");
  assert.equal(pub.watched, true);
  const page = (await json(b, "coder/u1/artifacts/pages.json")).find((p) => p.id === pub.id);
  assert.equal(page.coderChat, "local-a1");
  const t = (await C.commentChange(b, "u1", page.id, { uid: "u1", name: "ana" }, { op: "add", text: "make the title red" })).thread;
  let cloud = 0;
  const coderAs = (chat, msg) => W.deliverToChat(b, "u1", chat, msg, async () => { cloud++; return { status: 409 }; }, 2000);
  const r = await C.sendToCoder(b, "u1", page, "https://gofarther.dev/page/x", t.id, "ana", coderAs, 2000);
  assert.deepEqual(r, { ok: true, queued: true, local: true });
  assert.equal(cloud, 0, "never the paused cloud route");
  // The same message again (a retry) is kept once.
  await coderAs("local-a1", { text: "again", mid: "pc" + t.id + (2000).toString(36) });
  assert.deepEqual(await W.takeInbox(b, "u1", "f".repeat(32)), [], "another computer takes nothing");
  const got = await W.takeInbox(b, "u1", CID);
  assert.equal(got.length, 1);
  assert.equal(got[0].chat, "local-a1");
  assert.match(got[0].text, /^\[Page comment sent to Coder\] page "Menu"/);
  assert.match(got[0].text, new RegExp("thread " + t.id));
  assert.match(got[0].text, /make the title red/);
  assert.deepEqual(await W.takeInbox(b, "u1", CID), [], "taken once");
  assert.ok((await C.readThreads(b, "u1", page.id))[0].sent, "the thread is marked sent");
  // A cloud chat still goes to its message route.
  await b.put("coder/u1/chat-cld/meta.json", JSON.stringify({ id: "chat-cld", status: "idle" }));
  await W.deliverToChat(b, "u1", "chat-cld", { text: "x", mid: "m1" }, async () => { cloud++; return { status: 202, data: {} }; });
  assert.equal(cloud, 1);
  // The route wires it: coderAs goes through deliverToChat; GET /page-inbox takes by computer.
  assert.match(ROUTES, /return deliverToChat\(bucket, who, m\[2\], msg, async \(\) => \{/);
  assert.match(ROUTES, /takeInbox\(bucket, uid, String\(url\.searchParams\.get\("computer"\)/);
});

test("PA3 a quiet watch stops after the Settings choice (3.5 h by default) and the chat says (idle)", async () => {
  assert.deepEqual(W.WATCH_IDLE_HOURS, [1, 3.5, 8, 24]);
  assert.equal(R.prefsOf({}).pageWatchHours, 3.5);
  assert.equal(R.prefsOf({ pageWatchHours: 8 }).pageWatchHours, 8);
  assert.equal(R.prefsChange({}, { pageWatchHours: 24 }).prefs.pageWatchHours, 24);
  assert.match(R.prefsChange({}, { pageWatchHours: 2 }).error, /quiet page watch/);
  const b = memBucket();
  await localChat(b, "local-a1");
  const p1 = await publish(b, "local-a1", "Old", { now: 1000 });
  const p2 = await publish(b, "local-a1", "Busy", { now: 1000 });
  const H = 3_600_000;
  // A comment on Busy is activity; Old stays quiet.
  await C.commentChange(b, "u1", p2.id, { uid: "u1", name: "ana" }, { op: "add", text: "hi" }, { now: 1000 + 3 * H });
  assert.equal(await W.sweepIdle(b, "u1", 3.5 * H, 1000 + 3.5 * H), 1);
  assert.deepEqual((await W.watchesOf(b, "u1", "local-a1")).map((w) => w.title), ["Busy"]);
  assert.equal((await SH.watchersOf(b, "u1", p1.id)).length, 0, "the page no longer has the chat as a watcher");
  assert.deepEqual(await lines(b, "local-a1"), ["Stopped watching Page: “Old” (idle). Ask Coder to republish the page to restart the watch."]);
  // Republishing starts it again.
  await publish(b, "local-a1", "Old", { id: p1.id, now: 2 * H });
  assert.equal((await W.watchesOf(b, "u1", "local-a1")).length, 2);
});

test("PA12 Comments are waiting is shown in Plan, for every comment, and no turn starts", async () => {
  const b = memBucket();
  await localChat(b, "local-a1", { mode: "plan" });
  const pub = await publish(b, "local-a1", "Plan page");
  const page = (await json(b, "coder/u1/artifacts/pages.json"))[0];
  let calls = 0;
  for (const text of ["one", "two"]) {
    const t = (await C.commentChange(b, "u1", page.id, { uid: "u1", name: "ana" }, { op: "add", text })).thread;
    assert.deepEqual(await C.sendToCoder(b, "u1", page, "L", t.id, "ana", async () => { calls++; return { status: 202 }; }, 5000), { ok: true, waiting: true });
  }
  assert.equal(calls, 0);
  const l = await lines(b, "local-a1");
  assert.equal(l.length, 2, "always shown");
  assert.match(l[0], /^Comments are waiting on Page: “Plan page”: this chat is in Plan/);
  assert.ok(pub.ok);
});

test("PA13 a comment reaches whoever last published the page: the chat, or the helper that did", async () => {
  const b = memBucket();
  await localChat(b, "local-a1");
  const pub = await publish(b, "local-a1", "Made by a helper", { helper: "agent-7f3" });
  let page = (await json(b, "coder/u1/artifacts/pages.json")).find((p) => p.id === pub.id);
  assert.equal(page.coderHelper, "agent-7f3");
  const t = (await C.commentChange(b, "u1", page.id, { uid: "u1", name: "ana" }, { op: "add", text: "fix it" })).thread;
  assert.match(C.commentTurnText(page, "L", t, "ana"), /The helper agent-7f3 published this page last: if it is still running, hand this thread to it with send_message/);
  // The chat itself publishing again makes it the one.
  await publish(b, "local-a1", "Made by a helper", { id: pub.id });
  page = (await json(b, "coder/u1/artifacts/pages.json")).find((p) => p.id === pub.id);
  assert.equal(page.coderHelper, undefined);
  assert.doesNotMatch(C.commentTurnText(page, "L", t, "ana"), /The helper/);
  // The machine sends the helper's id with a helper's publish.
  const RES = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  const AG = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(RES, /\.\.\.\(h\.helperId \? \{ helper: String\(h\.helperId\)\.slice\(0, 64\) \} : \{\}\)/);
  assert.match(AG, /helperId: subagent && typeof subagent === "object" && subagent\.id \? String\(subagent\.id\) : ""/);
});

test("PA15 after Ctrl+X Ctrl+K a chat's comments wait, and the chord asks the server to stop them", async () => {
  const b = memBucket();
  await localChat(b, "local-a1");
  await publish(b, "local-a1", "Doc");
  const page = (await json(b, "coder/u1/artifacts/pages.json"))[0];
  const r = await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ stopChatReplies: "local-a1" }) }), KEY, b, "u1");
  assert.equal((await r.json()).ok, true);
  assert.equal(await W.chatRepliesStopped(b, "u1", "local-a1"), true);
  const t = (await C.commentChange(b, "u1", page.id, { uid: "u1", name: "ana" }, { op: "add", text: "hi" })).thread;
  let calls = 0;
  assert.deepEqual(await C.sendToCoder(b, "u1", page, "L", t.id, "ana", async () => { calls++; return { status: 202 }; }, 9000), { ok: true, waiting: true });
  assert.equal(calls, 0);
  assert.match((await lines(b, "local-a1")).pop(), /replies are stopped in this chat \(Ctrl\+X Ctrl\+K\)/);
  const chord = PAGE.slice(PAGE.indexOf("if (k !== 'k' || !chordXAt"), PAGE.indexOf("keyHint('Press Ctrl+X Ctrl+K again"));
  assert.ok(chord.includes("JSON.stringify({ stopChatReplies: chat })"));
  assert.equal(chord.includes("No background helpers are running."), false, "the chord works with no helpers too");
});

test("PA16 a watch that stops says why: idle, connection lost, made room", async () => {
  assert.equal(W.stoppedText("X", "idle"), "Stopped watching Page: “X” (idle). Ask Coder to republish the page to restart the watch.");
  assert.match(W.stoppedText("X", "lost"), /\(connection lost\)/);
  assert.match(W.stoppedText("X", "room"), /\(made room for a newer watch\)/);
  const b = memBucket();
  await b.put("coder/u1/chat-aaa/meta.json", JSON.stringify({ id: "chat-aaa", status: "idle" }));
  const page = { id: "pabcdefghij", title: "Doc", chat: "chat-aaa" };
  await SH.watchPage(b, "u1", page.id, "u1", "chat-aaa");
  const t = (await C.commentChange(b, "u1", page.id, { uid: "u1", name: "me" }, { op: "add", text: "x" })).thread;
  const r = await C.sendToCoder(b, "u1", page, "L", t.id, "me", async () => ({ status: 503 }), 1000, { wait: async () => {} });
  assert.equal(r.stopped, true);
  assert.match((await json(b, "coder/u1/chat-aaa/page-notices.json")).at(-1).text, /^Stopped watching Page: “Doc” \(connection lost\)/);
});

test("PA17 at most 25 watched pages per chat; at 25 the owner is asked, and Yes drops the oldest (made room)", async () => {
  assert.equal(W.WATCH_MAX, 25);
  const b = memBucket();
  await localChat(b, "local-a1");
  // (Spaced out so the 20-a-minute publish limit from pages B is not hit.)
  const ids = [];
  for (let i = 0; i < 25; i++) ids.push((await publish(b, "local-a1", "P" + i, { now: 1000 + i * 4000 })).id);
  const r = await publish(b, "local-a1", "New one", { now: 200000 });
  assert.equal(r.ok, true, "the publish itself goes through");
  assert.equal(r.watched, false);
  assert.match(r.text, /already watches 25 pages, the most it can/);
  assert.match(r.text, /“P0”/);
  const meta = await json(b, "coder/u1/local-a1/meta.json");
  assert.equal(meta.watchFull.title, "New one");
  assert.equal(meta.watchFull.oldest.title, "P0");
  // No: nothing changes.
  const no = await (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ watchRoom: "local-a1", drop: false }) }), KEY, b, "u1")).json();
  assert.equal(no.project.watchFull, undefined);
  assert.equal((await W.watchesOf(b, "u1", "local-a1")).length, 25);
  // Asked again, Yes: P0 goes, the new page is watched, and the chat says why P0 stopped.
  await publish(b, "local-a1", "New one", { id: r.id, now: 210000 });
  const yes = await (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ watchRoom: "local-a1", drop: true }) }), KEY, b, "u1")).json();
  assert.equal(yes.ok, true);
  const titles = (await W.watchesOf(b, "u1", "local-a1")).map((w) => w.title);
  assert.equal(titles.length, 25);
  assert.ok(titles.includes("New one"));
  assert.equal(titles.includes("P0"), false);
  assert.equal((await SH.watchersOf(b, "u1", ids[0])).length, 0);
  assert.equal((await SH.watchersOf(b, "u1", r.id)).length, 1);
  assert.ok((await lines(b, "local-a1")).includes("Stopped watching Page: “P0” (made room for a newer watch). Ask Coder to republish the page to restart the watch."));
});

test("PA wiring: the page's own words carry no vendor names", () => {
  for (const name of ["function watchRoomHTML()", "async function pageInboxTick()", "const PAGE_WATCH_HOURS"]) {
    const i = PAGE.indexOf(name);
    assert.ok(i > 0, name);
    assert.equal(/Claude|Anthropic/.test(PAGE.slice(i, i + 2500)), false, name);
  }
});

// ── IN CHROMIUM, the desktop bridge stubbed ─────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PAGES_A_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const SHOP = "/Users/ana/projects/shop";
const BRIDGE = `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }];
  window.__calls = []; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => { if (!window.__choose) return null; return { ...F[0] }; },
    trust: async () => true, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body && o.body.mode, o.body && o.body.text]);
      if (o.path === '/turn') { window.__n = (window.__n || 0) + 1; ev = [{ type: 'user', text: o.body.text }, { type: 'done', text: 'Answer ' + window.__n + '.' }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };
const FULL = { owner: "u1", id: "pnewpage001", title: "Launch checklist", oldest: { owner: "u1", id: "poldpage001", title: "Pricing draft" }, at: Date.now() };

async function site(browser, st) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const proj = () => ({ ...LOCAL, title: st.title, turn: st.turn, ...(st.full ? { watchFull: FULL } : {}) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); st.title = st.title || b.title; st.turn++; return j({ ok: true, project: proj() }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      if (m === "GET" && u.pathname === "/api/coder/page-inbox") { const c = st.inbox || []; st.inbox = []; return j({ ok: true, comments: c }); }
      if (m === "GET" && u.pathname === "/api/coder/page-watches") return j({ ok: true, watches: st.watches || [], repliesStopped: false, idleHours: 3.5 });
      if (m === "POST" && u.pathname === "/api/coder/pages") { const b = JSON.parse(req.postData() || "{}"); if (b.watchRoom) { st.full = false; return j({ ok: true, project: proj() }); } return j({ ok: true, pages: [] }); }
      if (m === "POST" && u.pathname === "/api/coder/settings") return j({ ok: true, prefs: { pageWatchHours: 8 } });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }] },
        "GET /api/coder/projects": { projects: st.made ? [{ id: "local-shop1", title: st.title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now(), ...(st.turn ? {} : { empty: true }) }] : [] },
        "GET /api/coder/projects/local-shop1": { project: proj(), events: [], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/schedules": { crons: [] },
        "GET /api/coder/pages": { ok: true, pages: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  await p.waitForSelector("#cdNlForm");
  await p.evaluate((d) => { window.__choose = d; }, SHOP);
  await p.click("#cdNlFolder"); await p.click("#cdNlOpenFolder");
  await p.waitForFunction(() => document.querySelector("#cdNlFolder span").textContent === "shop");
  await p.fill("#cdNlIn", "make a page");
  await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => document.body.textContent.includes("Answer 1."));
  await p.waitForSelector("#cdIn");
  return { ctx, p, errors, api };
}
const cmd = async (p, text) => { await p.fill("#cdIn", ""); await p.type("#cdIn", text); await p.press("#cdIn", "Enter"); };
const turnsSent = (p) => p.evaluate(() => window.__calls.filter((x) => x[2] === "/turn").map((x) => x[4]));

test("PA-B1 in the browser: a page comment from the inbox starts the open local chat's turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { turn: 0, title: "" };
    const { p, errors, api } = await site(browser, st);
    st.inbox = [{ chat: "local-shop1", mid: "pcx1", text: "[Page comment sent to Coder] page \"Menu\" (url L), thread cabcdefgh, sent by ana.\n<page-comment>\nana: make the title red\n</page-comment>", at: Date.now() }];
    await p.waitForFunction(() => window.__calls.filter((x) => x[2] === "/turn").length >= 2, null, { timeout: 20000 });
    const t = await turnsSent(p);
    assert.match(t[1], /^\[Page comment sent to Coder\]/);
    assert.ok(api.some(([m, u]) => m === "GET" && u === "/api/coder/page-inbox?computer=" + CID));
    await p.waitForFunction(() => document.body.textContent.includes("Answer 2."));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PA-B2 in the browser: Settings has the quiet-watch row (3.5 hours by default) and saves the choice", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { turn: 0, title: "" };
    const { p, errors, api } = await site(browser, st);
    await cmd(p, "/config");
    await p.waitForSelector("#cdSetPageWatch");
    assert.deepEqual(await p.$$eval("#cdSetPageWatch option", (l) => l.map((o) => o.textContent)), ["1 hour", "3.5 hours (default)", "8 hours", "1 day"]);
    assert.equal(await p.$eval("#cdSetPageWatch", (s) => s.options[s.selectedIndex].textContent), "3.5 hours (default)");
    const row = await p.$("#cdSetPageWatchRow");
    await row.scrollIntoViewIfNeeded();
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "pages-a-1207-settings.png"), clip: await (async () => { const bb = await row.boundingBox(); return { x: Math.max(0, bb.x - 24), y: Math.max(0, bb.y - 56), width: bb.width + 48, height: bb.height + 80 }; })() });
    await p.selectOption("#cdSetPageWatch", "8");
    await p.waitForFunction(() => true);
    await new Promise((ok) => setTimeout(ok, 500));
    assert.ok(api.some(([m, u, b]) => m === "POST" && u === "/api/coder/settings" && /"pageWatchHours":8/.test(b)));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PA-B3 in the browser: /tasks lists the watched pages in their own section, each with Stop", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { turn: 0, title: "", watches: [{ owner: "u1", id: "pmenu000001", title: "Lunch menu", at: Date.now() - 60000 }, { owner: "u1", id: "pprice00001", title: "Pricing draft", at: Date.now() - 3600000 }] };
    const { p, errors, api } = await site(browser, st);
    await cmd(p, "/tasks");
    await p.waitForSelector("[data-bg-sec=watch]");
    assert.match(await p.textContent("[data-bg-sec=watch]"), /Watching pages 2/);
    const names = await p.$$eval(".cd-bgp-card .cd-bgp-name", (l) => l.map((x) => x.textContent));
    assert.ok(names.includes("Lunch menu") && names.includes("Pricing draft"));
    assert.equal(await p.$$eval("[data-bg-x^='watch:']", (l) => l.length), 2, "a Stop per page");
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "pages-a-1207-tasks.png") });
    await p.click("[data-bg-x='watch:pmenu000001']");
    await p.click("[data-bg-xyes='watch:pmenu000001']");
    await p.waitForFunction(() => true);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.ok(api.some(([m, u, b]) => m === "POST" && u === "/api/coder/pages" && /"pauseReplies":"pmenu000001"/.test(b)));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PA-B4 in the browser: at 25 pages the chat asks whether to stop watching the oldest; Yes answers the server", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { turn: 0, title: "", full: true };
    const { p, errors, api } = await site(browser, st);
    await p.waitForSelector(".cd-watchroom");
    const text = await p.textContent(".cd-watchroom");
    assert.match(text, /already watches 25 pages/);
    assert.match(text, /“Pricing draft”/);
    assert.match(text, /“Launch checklist”/);
    assert.equal(/Claude|Anthropic/.test(text), false);
    if (SHOTS) { const el = await p.$(".cd-composewrap"); await el.screenshot({ path: path.join(SHOTS, "pages-a-1207-limit.png") }); }
    await p.click("[data-watch-room=drop]");
    await p.waitForSelector(".cd-watchroom", { state: "detached" });
    assert.ok(api.some(([m, u, b]) => m === "POST" && u === "/api/coder/pages" && /"watchRoom":"local-shop1"/.test(b) && /"drop":true/.test(b)));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PA-B5 in the browser: Ctrl+X Ctrl+K twice stops the chat's comment replies even with no helpers", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { turn: 0, title: "" };
    const { p, errors, api } = await site(browser, st);
    // (Every hint shown is recorded: the chat's redraw right after can replace the line before a poll sees it under load.)
    await p.evaluate(() => { window.__hints = []; new MutationObserver(() => { for (const e of document.querySelectorAll(".cd-keyhint")) window.__hints.push(e.textContent); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    await p.focus("#cdIn");
    for (let i = 0; i < 2; i++) { await p.keyboard.press("Control+x"); await p.keyboard.press("Control+k"); }
    await p.waitForFunction(() => window.__hints.some((t) => /Stopped .*replies to page comments in this chat/.test(t)), null, { timeout: 30000 });
    // (The stop's POST can land just after the hint under load: wait for it, up to 10 s.)
    const sent = () => api.some(([m, u, b]) => m === "POST" && u === "/api/coder/pages" && /"stopChatReplies":"local-shop1"/.test(b));
    for (let i = 0; i < 100 && !sent(); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(sent());
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
