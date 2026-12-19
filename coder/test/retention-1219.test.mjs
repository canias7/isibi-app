// KEEP CHATS FOR (owner-approved, 2026-12-19; src/coder-retention.mjs; the computer's side: desktop/test/chat-retention-1219.test.mjs).
// Claude Code's cleanupPeriodDays: 30 days by default, the sweep at start, memory never deleted.
//  KC1 the cutoff math and the setting's values.
//  KC2 what is old: local, quiet since before the cutoff; never running, starting, waiting, a turn open, a parked card, pinned,
//      Gloopy or a cloud chat.
//  KC3 the server with a fake bucket: the first list only counts (nothing deleted); after "Delete them" the old chats go, and
//      settings, memory, rules, connectors, plugins, schedules and the other chats are untouched.
//  KC4 Forever never deletes; "Keep them (set to Forever)" deletes nothing.
//  KC5 pins of each device: a chat pinned on any device is kept; unpinned, it goes.
//  KC6-KC7 the page: Settings, General, Keep chats for (its five choices, saved); the first-time notice blocks deletion until
//      a button is clicked; Escape answers nothing. RETENTION_SHOTS=<folder> saves the screenshots (deviceScaleFactor 1).
// No model calls; no real storage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as K from "../src/coder-retention.mjs";
import * as R from "../src/coder-routes.mjs";

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 19, 12);
const uid = "user-1234567890abcdef";
const me = { id: uid, email: "ana@test.dev" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), httpEtag: '"' + m.get(k).length + '"' } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); return {}; }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const env = (bucket) => ({ CODER_ON: "on", CODER_USERS: "ana@test.dev", CODER_BUCKET: bucket });
const go = (bucket, path, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { ...init, headers: { "content-type": "application/json", ...(init.headers || {}) } }), env(bucket), {}, { authUser: async () => me, cloudPaused: true });
/** The list, as a device asks for it: its id and its pins in two headers. */
const list = async (bucket, dev, pinned) => (await go(bucket, "projects", dev ? { headers: { "x-coder-dev": dev, "x-coder-pinned": pinned } } : {})).json();
const CID = "c".repeat(32);
const local = (id, at, more = {}) => ({ id, name: "shop", repo: "", title: "Chat " + id, where: "local", computer: "Mac", computerId: CID, folder: "/Users/ana/shop", turn: 3, status: "idle", at, ...more });
const put = (b, k, v) => b.m.set(k, JSON.stringify(v));
const chatKeys = (b, id) => [...b.m.keys()].filter((k) => k.startsWith("coder/" + uid + "/" + id + "/"));

test("KC1 the cutoff: N days before now; Forever has none; the default is 30 days; the setting's values are checked", () => {
  assert.equal(K.chatCutoff(30, NOW), NOW - 30 * DAY);
  assert.equal(K.chatCutoff(7, NOW), NOW - 7 * DAY);
  assert.equal(K.chatCutoff(365, NOW), NOW - 365 * DAY);
  assert.equal(K.chatCutoff("forever", NOW), null);
  assert.equal(K.chatCutoff("nonsense", NOW), NOW - 30 * DAY, "a bad value is the default");
  assert.deepEqual([...K.KEEP_CHATS], [7, 30, 90, 365, "forever"]);
  assert.equal(K.keepChatsOf({}), 30); assert.equal(K.keepChatsOf({ keepChats: 0 }), 30); assert.equal(K.keepChatsOf({ keepChats: "forever" }), "forever");
  assert.equal(R.prefsOf({}).keepChats, 30); assert.equal(R.prefsOf({}).keepChatsAsked, false);
  assert.equal(R.prefsChange({}, { keepChats: 90 }).prefs.keepChats, 90);
  assert.equal(R.prefsChange({}, { keepChats: "forever", keepChatsAsked: true }).prefs.keepChatsAsked, true);
  assert.match(R.prefsChange({}, { keepChats: 0 }).error, /7, 30, 90 or 365 days, or forever/);
  assert.match(R.prefsChange({}, { keepChats: "30" }).error, /7, 30, 90 or 365/);
  assert.match(R.prefsChange({}, { keepChatsAsked: false }).error, /only be answered/);
  // (Another setting's change keeps the choice.)
  assert.equal(R.prefsChange({ keepChats: 7, keepChatsAsked: true }, { suggestOff: true }).prefs.keepChats, 7);
  assert.equal(R.prefsChange({ keepChats: 7, keepChatsAsked: true }, { suggestOff: true }).prefs.keepChatsAsked, true);
});

test("KC2 what is old: quiet since before the cutoff, local; running, starting, waiting, a turn open, a parked card, pinned, Gloopy and cloud chats are kept", () => {
  const o = { keep: 30, now: NOW };
  const old = NOW - 31 * DAY;
  assert.equal(K.chatIsOld(local("local-a1", old), o), true);
  assert.equal(K.chatIsOld(local("local-a1", NOW - 30 * DAY), o), false, "exactly at the cutoff is kept");
  assert.equal(K.chatIsOld(local("local-a1", NOW - 30 * DAY - 1), o), true);
  assert.equal(K.chatIsOld(local("local-a1", NOW - 29 * DAY), o), false);
  assert.equal(K.chatIsOld(local("local-a1", old), { keep: 90, now: NOW }), false);
  assert.equal(K.chatIsOld(local("local-a1", old), { keep: 7, now: NOW }), true);
  assert.equal(K.chatIsOld(local("local-a1", 0), o), false, "no time known: kept");
  for (const busy of [{ status: "running" }, { status: "starting" }, { starting: { id: "m1" } }, { waiting: "question" }, { turnOpen: NOW - 40 * DAY }, { pending: { kind: "ask" } }, { parked: { pid: "p1", kind: "ask" } }]) {
    assert.equal(K.chatIsOld(local("local-a1", old, busy), o), false, JSON.stringify(busy));
    assert.equal(K.chatBusy(local("local-a1", old, busy)), true);
  }
  assert.equal(K.chatIsOld(local("local-a1", old), { ...o, pinned: new Set(["local-a1"]) }), false, "pinned");
  assert.equal(K.chatIsOld({ id: "cloud-1", repo: "a/b", at: old, status: "idle" }, o), false, "a paused cloud chat");
  assert.equal(K.chatIsOld({ ...local("gloopy-main", old), gloopy: true }, o), false, "Gloopy");
  assert.equal(K.chatIsOld(local("local-a1", old), { keep: "forever", now: NOW }), false, "Forever");
});

/** An account with every kind of thing kept, and chats of every kind. */
function account(settings = {}) {
  const b = mkBucket(), k = (s) => "coder/" + uid + "/" + s, now = Date.now();
  put(b, k("settings.json"), { model: "grok-4.7", ...settings });
  put(b, k("memory/repo/MEMORY.md.json"), { text: "remember" });
  put(b, k("instructions/personal.json"), { text: "be brief" });
  put(b, k("rules/shop.json"), { allow: ["Bash(ls)"] });
  put(b, k("tool-choices.json"), { bash: "ask" });
  put(b, k("plugins.json"), [{ name: "lint" }]);
  put(b, k("desktop-installs.json"), [{ id: CID, computer: "Mac", at: now }]);
  put(b, "connectors/" + uid + ".json", [{ id: "c1", name: "Drive" }]);
  put(b, "connectors/" + uid + "-settings.json", { off: [] });
  put(b, k("schedules.json"), [{ id: "s1" }]);
  const chat = (m) => { put(b, k(m.id + "/meta.json"), m); put(b, k(m.id + "/events.json"), [{ type: "user", text: "hi" }]); put(b, k(m.id + "/messages.json"), [{ role: "user", content: "hi" }]); };
  chat(local("local-old1", now - 40 * DAY));
  chat(local("local-old2", now - 100 * DAY));
  chat(local("local-new1", now - 2 * DAY));
  chat(local("local-run1", now - 40 * DAY, { status: "running" }));
  chat(local("local-ask1", now - 40 * DAY, { turnOpen: now - 40 * DAY }));
  chat(local("local-pin1", now - 40 * DAY));
  chat({ id: "cloud-old1", repo: "ana/shop", title: "cloud", turn: 2, status: "idle", at: now - 300 * DAY });
  return b;
}
const notChats = (b) => [...b.m.entries()].filter(([key]) => !/^coder\/[^/]+\/(local|cloud)-[^/]+\//.test(key)).sort();

test("KC3 the server: the first list only counts; after the answer the old chats go and nothing else changes", async () => {
  const b = account();
  const before = notChats(b);
  const r1 = await list(b, "devA12345", "local-pin1");
  assert.deepEqual(r1.retention, { keep: 30, asked: false, pending: 2, deleted: [] }, "two old chats would go; the running, waiting and pinned ones are not counted");
  assert.equal(r1.projects.length, 7);
  assert.equal(chatKeys(b, "local-old1").length, 3, "nothing deleted before the answer");
  // "Delete them".
  const s = await go(b, "settings", { method: "POST", body: JSON.stringify({ prefs: { keepChatsAsked: true } }) });
  assert.equal(s.status, 200);
  const r2 = await list(b, "devA12345", "local-pin1");
  assert.deepEqual(r2.retention.deleted.sort(), ["local-old1", "local-old2"]);
  assert.deepEqual(r2.projects.map((x) => x.id).sort(), ["cloud-old1", "local-ask1", "local-new1", "local-pin1", "local-run1"]);
  for (const id of ["local-old1", "local-old2"]) assert.deepEqual(chatKeys(b, id), [], id + " gone whole");
  for (const id of ["local-new1", "local-run1", "local-ask1", "local-pin1", "cloud-old1"]) assert.equal(chatKeys(b, id).length, 3, id + " kept");
  // Settings, memory, rules, connectors, plugins and schedules: as they were (settings.json changed only by the answer itself;
  // chat-pins.json is the pins record).
  const after = new Map(notChats(b));
  for (const [key, v] of before) if (!key.endsWith("/settings.json")) assert.equal(after.get(key), v, key);
  const set = JSON.parse(b.m.get("coder/" + uid + "/settings.json"));
  assert.equal(set.model, "grok-4.7"); assert.equal(set.keepChatsAsked, true);
  // The next list deletes nothing more.
  assert.deepEqual((await list(b, "devA12345", "local-pin1")).retention.deleted, []);
});

test("KC4 Forever never deletes; \"Keep them (set to Forever)\" deletes nothing and stops the notice", async () => {
  const b = account({ keepChats: "forever", keepChatsAsked: true });
  const r = await (await go(b, "projects")).json();
  assert.deepEqual(r.retention, { keep: "forever", asked: true, pending: 0, deleted: [] });
  assert.equal(r.projects.length, 7);
  // A 10-year-old chat too.
  put(b, "coder/" + uid + "/local-ancient/meta.json", local("local-ancient", Date.now() - 3650 * DAY));
  assert.equal((await (await go(b, "projects")).json()).retention.deleted.length, 0);
  const b2 = account();
  assert.equal((await (await go(b2, "projects")).json()).retention.pending, 3, "pinned nowhere yet: the pinned one counts too");
  await go(b2, "settings", { method: "POST", body: JSON.stringify({ prefs: { keepChats: "forever", keepChatsAsked: true } }) });
  const r2 = await (await go(b2, "projects")).json();
  assert.deepEqual(r2.retention, { keep: "forever", asked: true, pending: 0, deleted: [] });
  assert.equal(r2.projects.length, 7);
});

test("KC5 pins of each device: a chat pinned on any device stays; once unpinned everywhere, it goes", async () => {
  const b = account({ keepChatsAsked: true });
  // Device A pins local-old1; device B has no pins.
  await list(b, "devA12345", "local-old1,local-pin1");
  const rB = await list(b, "devB12345", "");
  assert.ok(rB.projects.some((x) => x.id === "local-old1"), "pinned on device A");
  assert.ok(!rB.projects.some((x) => x.id === "local-old2"));
  assert.ok(rB.projects.some((x) => x.id === "local-pin1"));
  // Device A unpins it.
  const rA = await list(b, "devA12345", "local-pin1");
  assert.deepEqual(rA.retention.deleted, ["local-old1"]);
  // A bad device id or bad chat ids change nothing.
  assert.deepEqual(K.pinIds("local-a1,../x,,LOCAL,local-a1"), ["local-a1"]);
});

// ── THE PAGE ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
const PUB = fileURLToPath(new URL("../public/", import.meta.url));
const SHOTS = process.env.RETENTION_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const bridge = `(() => { window.__ret = []; const ok = async () => ({ ok: true });
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: ok, focus: async () => true, termStart: ok, termInput: ok, termStop: ok, onTerm: () => () => {}, termResize: ok, termBuffer: async () => ({ ok: true, data: '' }), termPop: ok, termDock: ok, onTermDock: () => () => {},
      paneBounds: ok, paneNav: ok, paneClear: ok, paneFile: ok, onBrowser: () => () => {}, previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: ok, onPreview: () => () => {} },
    local: { envs: async () => [], info: async () => ({ computer: 'Mac', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => [],
      choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => null, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: ok, stop: ok,
      retention: async (o) => { window.__ret.push(o); return { keep: o.keep, asked: o.asked, forgot: o.deleted || [] }; },
      call: async () => ({ status: 200, body: { ok: true } }) } }; })();`;

async function site(browser, bucket) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: "block", userAgent: "Mozilla/5.0 (Macintosh) Chrome/130 GoFartherDesktop/1.0" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }); try { localStorage.setItem('gf_pinned', JSON.stringify(['local-pin1'])); } catch (e) {}" + bridge);
  const errors = [], posts = [], lists = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      // The real Worker for the list and the settings, on the fake bucket.
      if (u.pathname.startsWith("/api/coder/projects") || u.pathname === "/api/coder/settings") {
        if (m === "POST") posts.push(JSON.parse(req.postData() || "{}").prefs);
        const h = req.headers();
        if (m === "GET" && u.pathname === "/api/coder/projects") lists.push({ dev: h["x-coder-dev"], pinned: h["x-coder-pinned"] });
        const r = await go(bucket, u.pathname.slice("/api/coder/".length) + u.search, m === "POST" ? { method: "POST", body: req.postData() } : { headers: Object.fromEntries(["x-coder-dev", "x-coder-pinned"].filter((k) => k in h).map((k) => [k, h[k]])) });
        return route.fulfill({ status: r.status, contentType: "application/json", body: await r.text() });
      }
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/connectors": { connectors: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const path = u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname;
    const file = join(PUB, path);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => { errors.push(String(e)); if (process.env.RET_DEBUG) console.log(e.stack); }));
  const p = await ctx.newPage();
  return { p, errors, posts, lists };
}
const shot = async (el, name) => { if (SHOTS) await el.screenshot({ path: join(SHOTS, name) }); };

test("KC6 Settings, General: Keep chats for, its five choices, 30 days by default, saved on the account", skip, async () => {
  const browser = await chromium.launch();
  try {
    const b = account({ keepChatsAsked: true });
    const { p, errors, posts } = await site(browser, b);
    await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSetKeep", { timeout: 40000 });
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    assert.deepEqual(await p.$$eval("#cdSetKeep option", (o) => o.map((x) => x.textContent)), ["7 days", "30 days (default)", "90 days", "1 year", "Forever"]);
    assert.equal(await p.$eval("#cdSetKeep", (s) => s.value), "30");
    assert.match(await p.textContent("#cdSetKeepRow"), /Keep chats for[\s\S]*Pinned chats, and chats that are working or waiting for you, are kept/);
    await p.$eval("#cdSetKeepRow", (r) => r.scrollIntoView({ block: "center" }));
    await shot(p, "1-settings-general-keep-chats.png");
    // Its menu, open (a native menu is drawn by the system, outside the page: shown here as the same list, under the box).
    await p.evaluate(() => {
      const s = document.getElementById("cdSetKeep"), r = s.getBoundingClientRect();
      const m = document.createElement("div"); m.id = "shotMenu";
      m.style.cssText = "position:fixed;z-index:99999;left:" + (r.right - 190) + "px;top:" + (r.bottom + 4) + "px;width:190px;background:#fff;border:1px solid #e0dbd2;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.16);padding:4px;font:13px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif;color:#1f1e1d";
      m.innerHTML = [...s.options].map((o) => '<div style="padding:7px 10px;border-radius:7px;' + (o.selected ? 'background:#f0ede7;font-weight:600' : '') + '">' + (o.selected ? '✓ ' : '<span style="display:inline-block;width:13px"></span>') + o.textContent + '</div>').join("");
      document.body.append(m);
    });
    await shot(p, "2-keep-chats-menu-open.png");
    await p.evaluate(() => document.getElementById("shotMenu").remove());
    await p.selectOption("#cdSetKeep", "90");
    await p.waitForFunction(() => document.querySelector("#cdSetKeep").value === "90");
    await p.waitForTimeout(300);
    assert.deepEqual(posts.at(-1), { keepChats: 90 });
    assert.equal(JSON.parse(b.m.get("coder/" + uid + "/settings.json")).keepChats, 90);
    await p.selectOption("#cdSetKeep", "forever");
    await p.waitForTimeout(300);
    assert.deepEqual(posts.at(-1), { keepChats: "forever" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("KC7 the first-time notice: nothing deleted until a button; Escape answers nothing; Delete them deletes; the desktop app is told", skip, async () => {
  const browser = await chromium.launch();
  try {
    const b = account();
    const { p, errors, posts, lists } = await site(browser, b);
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector(".cd-keep-ask", { timeout: 40000 });
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    const text = await p.textContent(".cd-keep-ask");
    assert.match(text, /Delete old chats\?[\s\S]*no activity for 30 days[\s\S]*2 chats are older than that[\s\S]*Nothing is deleted until you choose/);
    assert.deepEqual(await p.$$eval(".cd-keep-ask button", (bs) => bs.map((x) => x.textContent)), ["Keep them (set to Forever)", "Delete them"]);
    assert.match(lists[0].dev, /^[0-9a-f]{24}$/); assert.equal(lists[0].pinned, "local-pin1", "this device's pins go with the list");
    await shot(p, "3-first-time-notice.png");
    assert.equal(chatKeys(b, "local-old1").length, 3, "still there while the notice waits");
    assert.deepEqual(posts, []);
    // The desktop app was given the setting, not yet answered: it deletes nothing.
    await p.waitForFunction(() => window.__ret.length > 0);
    assert.equal(await p.evaluate(() => window.__ret[0].asked), false);
    // Escape: no answer; nothing saved, nothing deleted.
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector(".cd-keep-ask"));
    await p.waitForTimeout(300);
    assert.deepEqual(posts, []);
    assert.equal(chatKeys(b, "local-old2").length, 3);
    // Opened again (a new start of the page): Delete them.
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector(".cd-keep-ask", { timeout: 40000 });
    await p.click('.cd-keep-ask [data-keep-ask="delete"]');
    await p.waitForFunction(() => window.__ret.some((o) => o.deleted && o.deleted.length === 2));
    assert.deepEqual(posts, [{ keepChatsAsked: true }]);
    assert.deepEqual(chatKeys(b, "local-old1"), []); assert.deepEqual(chatKeys(b, "local-old2"), []);
    assert.equal(chatKeys(b, "local-pin1").length, 3, "pinned in this browser");
    const told = await p.evaluate(() => window.__ret.find((o) => o.deleted && o.deleted.length));
    assert.deepEqual(told.deleted.sort(), ["local-old1", "local-old2"]); assert.equal(told.asked, true); assert.equal(told.keep, 30);
    assert.ok(told.known.includes("local-new1") && !told.known.includes("local-old1"));
    assert.deepEqual(told.pinned, ["local-pin1"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("KC8 Keep them (set to Forever): saved as Forever, nothing deleted", skip, async () => {
  const browser = await chromium.launch();
  try {
    const b = account();
    const { p, errors, posts } = await site(browser, b);
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector(".cd-keep-ask", { timeout: 40000 });
    await p.click('.cd-keep-ask [data-keep-ask="keep"]');
    await p.waitForFunction(() => window.__ret.some((o) => o.keep === "forever"));
    assert.deepEqual(posts, [{ keepChats: "forever", keepChatsAsked: true }]);
    for (const id of ["local-old1", "local-old2"]) assert.equal(chatKeys(b, id).length, 3);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("KC9 the page's words name no assistant", () => {
  const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const a = JS.indexOf("// KEEP CHATS FOR (owner-approved, 2026-12-19; src/coder-retention.mjs, desktop/chat-retention.js)"), z = JS.indexOf("async function refreshProjects()");
  assert.ok(a > 0 && z > a);
  assert.doesNotMatch(JS.slice(a, z), /Claude|Anthropic/);
  const row = JS.slice(JS.indexOf("// KEEP CHATS FOR (owner-approved, 2026-12-19): chats with no activity"), JS.indexOf("'<div class=\"cd-set-head\">Commands</div>'"));
  assert.doesNotMatch(row, /Claude|Anthropic/);
  assert.match(row, /id="cdSetKeep"/);
});
