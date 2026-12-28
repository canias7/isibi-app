// A MESSAGE SENT IN A LOCAL CHAT WHILE IT IS STILL LOADING GOES OUT (2026-12-05).
// Found while steadying the tests that failed now and then on the deploy's machine: a click on a local chat draws its box at
// once, and the chat itself arrives a moment later. Enter pressed in between was held "until the chat has loaded"
// (sendAfterOpen, 2026-11-16), but a local chat's branch of openProject left before the line that sends what was held: the
// text stayed in the box and nothing went out. On a slow machine the tests typed in that gap and then waited 30 seconds for
// an answer that never came (NW8, deploy 9).
//
//   DF1 the page's source: the local branch sends what was held, after its look for a turn already running
//   DF2 in Chromium, the chat's load held back: Enter before it arrives; the message goes out once, when it has loaded
//   DF3 a newer message sent after the load is the one that goes; the held one is not sent after it
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("DF1 the page's source: a local chat's load sends the message that was held for it, after the look for a running turn; a newer send drops a held one", () => {
  assert.match(PAGE, /\(known \? Promise\.resolve\(\) : localAttach\(id\)\)\.catch\(\(\) => \{\}\)\.then\(\(\) => \{ if \(after && S\.sendAfterOpen === after && S\.project && S\.project\.id === id\) \{ S\.sendAfterOpen = null; afterSend\(after\); \} \}\);/);
  assert.match(PAGE, /\|\| !S\.project \|\| S\.queueSending\) return;\n[^\n]*\n    S\.sendAfterOpen = null;/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop";
// The desktop app, stubbed: a turn answers "Done: <the message>".
const BRIDGE = `(() => { window.__calls = []; const ev = {};
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', home: '/Users/ana' }),
    recent: async () => [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }], envs: async () => [], settings: async () => ({}), archived: async () => ({ kept: false, removed: false }),
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { const l = ev[o.chat] = ev[o.chat] || [];
      if (o.path === '/turn') { window.__calls.push(o.body.text); l.length = 0; l.push({ type: 'user', text: o.body.text }, { type: 'done', text: 'Done: ' + o.body.text }); return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) return l.length ? { status: 200, body: { running: false, started: 1, events: l.slice(0), next: l.length, result: { status: 'done', messages: [] } } } : { status: 200, body: { running: false, events: [], next: 0 } };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const chat = (id, title) => ({ id, name: "shop", repo: "", title, base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 1, at: Date.now(), status: "idle" });
const CHATS = { "local-dfa1": chat("local-dfa1", "First chat"), "local-dfb1": chat("local-dfb1", "Second chat") };
const gate = () => { let open; const wait = new Promise((ok) => { open = ok; }); return { wait, open, waiting: 0 }; };
const until = async (f, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await new Promise((ok) => setTimeout(ok, 40)); } return false; };

/** The page with two local chats in the sidebar; `hold[id]`: a gate that chat's own load waits on (`hold.projects`: the list's). */
async function site(browser, hold = {}, { fresh = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) }).catch(() => {});
      const one = /^\/api\/coder\/projects\/(local-[a-z0-9]+)(\/.*)?$/.exec(u.pathname);
      if (one && CHATS[one[1]]) {
        const c = CHATS[one[1]];
        if (m === "POST" && one[2] === "/local-save") return j({ ok: true, project: { ...c, turn: c.turn + 1 } });
        if (one[2] === "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (!one[2]) { if (hold[c.id]) { hold[c.id].waiting++; await hold[c.id].wait; } return j({ project: c, events: [{ at: 1, type: "user", text: "Earlier" }, { at: 2, type: "done", text: "Loaded " + c.title + "." }], messages: [], queue: [] }); }
        return j({});
      }
      if (m === "GET" && u.pathname === "/api/coder/projects" && hold.projects) { hold.projects.waiting++; await hold.projects.wait; }
      const A = {
        "GET /api/coder/pages": { ok: true, pages: [{ id: "pweekly000001", title: "Weekly numbers", version: 1, at: Date.now(), updated: Date.now() }], shared: [], types: [] },
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: Object.values(CHATS).map((c) => ({ id: c.id, title: c.title, repo: "", where: "local", computer: c.computer, computerId: CID, at: c.at })) },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(A[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])");
  if (!fresh) return { p, errors };
  await p.click("#cdSideNew");
  await p.waitForSelector(".cd-local-conn:has-text('Connected')");
  return { p, errors };
}
const calls = (p) => p.evaluate(() => window.__calls);

test("DF2 Enter in a local chat that is still loading: the message goes out once the chat has loaded, once", skip, async () => {
  const browser = await chromium.launch();
  try {
    const g = gate();
    const { p, errors } = await site(browser, { "local-dfa1": g });
    await p.click(".gf-item[data-chat='local-dfa1']");
    // The box is there before the chat is: its load is held back.
    await p.waitForSelector("#cdIn");
    assert.ok(await until(() => g.waiting >= 1), "the chat's load was asked for and waits");
    await p.fill("#cdIn", "ship it");
    await p.press("#cdIn", "Enter");
    assert.deepEqual(await calls(p), [], "nothing can go out before the chat is there");
    assert.equal(await p.inputValue("#cdIn"), "ship it", "and the words are kept in the box meanwhile");
    g.open();
    await p.waitForSelector("text=Done: ship it");
    assert.ok(await p.isVisible("text=Loaded First chat."), "after the chat's own earlier steps");
    await p.waitForFunction(() => document.querySelector("#cdIn") && document.querySelector("#cdIn").value === "");
    assert.deepEqual(await calls(p), ["ship it"], "sent once");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DF3 held for a chat, then another chat is opened: nothing is sent to either; and a message typed after the load goes out alone", skip, async () => {
  const browser = await chromium.launch();
  try {
    const g = gate();
    const { p, errors } = await site(browser, { "local-dfa1": g });
    await p.click(".gf-item[data-chat='local-dfa1']");
    await p.waitForSelector("#cdIn");
    assert.ok(await until(() => g.waiting >= 1));
    await p.fill("#cdIn", "for the first");
    await p.press("#cdIn", "Enter");
    // Another chat is clicked before the first arrives: the first's late answer is dropped, with what was held for it.
    await p.click(".gf-item[data-chat='local-dfb1']");
    await p.waitForSelector("text=Loaded Second chat.");
    g.open();
    await p.fill("#cdIn", "for the second");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector("text=Done: for the second");
    assert.deepEqual(await calls(p), ["for the second"], "only the message sent in the chat on screen");
    assert.equal(await p.isVisible("text=Done: for the first"), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── A PRESS IN THE SIDEBAR THAT A REDRAW CUT IN TWO ──────────────────────────────────────────────────────────────────────────
// The chat's buttons have had this since 2026-11-16 (pressRepair: "a press that a redraw cut in two"); the sidebar's had not.
// Its buttons and rows are drawn afresh when a chat loads, the list changes or a turn starts or ends: a press on More whose
// release came after such a redraw gave no click, and the menu never opened (LE12 on a loaded machine: 30 seconds waiting
// for a Memory row that was never drawn).
test("DF4 the page's source: the press repair covers the sidebar's buttons and its chat rows, the same markup only", () => {
  assert.match(PAGE, /const inSide = \(b\) => !!\(S\.side && \(\(S\.side\.tools && S\.side\.tools\.contains\(b\)\) \|\| \(S\.side\.recents && S\.side\.recents\.contains\(b\)\)\)\);/);
  assert.match(PAGE, /if \(b && b !== d\.el && !b\.disabled && mine\(b\) && b\.outerHTML === d\.html\) b\.click\(\);/);
});

test("DF5 a press on the sidebar's Plugins, and on a chat's row, with the sidebar drawn afresh before the release: each still does its work", skip, async () => {
  const browser = await chromium.launch();
  try {
    const g = gate();
    const { p, errors } = await site(browser, { "local-dfa1": g });
    const press = async (sel) => { const b = await p.locator(sel).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.evaluate((s) => { window.__pressed = document.querySelector(s); }, sel); };
    const redrawn = (sel) => p.evaluate((s) => !!document.querySelector(s) && document.querySelector(s) !== window.__pressed && !window.__pressed.isConnected, sel);
    // MORE: pressed while a chat is loading; the chat arrives (the sidebar is drawn afresh); then the release.
    await p.click(".gf-item[data-chat='local-dfa1']");
    assert.ok(await until(() => g.waiting >= 1));
    // (PLUGINS, one item since the settings screen of 2026-12-11, in place of More.)
    await press("#cdSidePlugins");
    g.open();
    await p.waitForSelector("text=Loaded First chat.");
    // (Since 2026-12-12 the sidebar is only rewritten when it changed, so the pressed copy may stay; either way the press works.)
    await until(() => redrawn("#cdSidePlugins"), 1500);
    await p.mouse.up();
    await p.waitForSelector(".cd-page");
    await p.evaluate(() => window.CoderPage.close());
    // A CHAT'S ROW: pressed; a turn in the open chat starts and ends (the sidebar is drawn afresh); released: that chat opens.
    await press(".gf-item[data-chat='local-dfb1']");
    await p.fill("#cdIn", "run it");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector("text=Done: run it");
    await until(() => redrawn(".gf-item[data-chat='local-dfb1']"), 1500);
    await p.mouse.up();
    await p.waitForSelector("text=Loaded Second chat.");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── A PAGE OPENED WHILE THE APP IS STILL LOADING ─────────────────────────────────────────────────────────────────────────────
// The sidebar's buttons work from the first moment (2026-12-04). Pages clicked before the list of chats had arrived opened,
// and was closed a moment later by the first chat opening by itself: back on the chat, the address "/" again. On a slow
// machine the tests clicked in that gap ("/pages lists the pages": 30 seconds waiting for a list that had been closed).
test("DF6 the page's source: the app's own first chat (or new-chat screen) leaves a page that is already open", () => {
  assert.match(PAGE, /S\.keepPageOnce = !!PAGE\.cur;\n(?:    if \(want && isGloopyChat\(want\)\)[^\n]*\n)?    if \(want && S\.projects\.some/);
  // (openProject leaves one more page open: Mates' own first chat, opened under a page pressed for while Mates' part was loading.)
  const shut = [...PAGE.matchAll(/if \(PAGE\.cur && !S\.keepPageOnce( && !\(GLOOPY && own && PAGE\.cur\.wait\))?\) PAGE\.close\(\);\n    S\.keepPageOnce = false;/g)];
  assert.deepEqual(shut.map((m) => !!m[1]), [false, true], "in showPicker and in openProject");
});

test("DF7 Pages clicked before the chats have loaded stays open when they arrive; Back to chat shows the first chat; a chat clicked later still closes a page", skip, async () => {
  const browser = await chromium.launch();
  try {
    const g = gate();
    const { p, errors } = await site(browser, { projects: g }, { fresh: false });
    assert.ok(await until(() => g.waiting >= 1), "the list of chats was asked for and waits");
    await p.click("#cdSidePages");
    await p.waitForSelector(".cd-page .cd-pages-box .cd-pgc");
    assert.equal(new URL(p.url()).pathname, "/pages");
    // The chats arrive: the first opens by itself, under the page.
    g.open();
    await p.waitForSelector(".gf-item[data-chat='local-dfa1']");
    await p.waitForFunction(() => document.body.textContent.includes("Loaded First chat."));
    assert.equal(await p.isVisible(".cd-page .cd-pages-box .cd-pgc"), true, "the page is still open");
    assert.match(await p.textContent(".cd-page .cd-pages-box"), /Weekly numbers/);
    assert.equal(new URL(p.url()).pathname, "/pages");
    await p.click(".cd-page-back");
    await p.waitForFunction(() => !document.querySelector(".cd-page"));
    assert.ok(await p.isVisible("text=Loaded First chat."));
    // As before: a chat clicked while a page is open closes the page.
    await p.click("#cdSidePages");
    await p.waitForSelector(".cd-page .cd-pages-box .cd-pgc");
    await p.click(".gf-item[data-chat='local-dfb1']");
    await p.waitForSelector("text=Loaded Second chat.");
    assert.equal(await p.$(".cd-page"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── THE DEPLOY'S TEST STEP HAS A TIME LIMIT ──────────────────────────────────────────────────────────────────────────────────
test("DF8 the deploy's test step stops by itself: a test file that never ends fails the deploy with its log after 30 minutes (20 from 2026-12-13 to 2026-12-25, when a part took up to 19)", () => {
  const wf = readFileSync(new URL("../../.github/workflows/deploy-coder.yml", import.meta.url), "utf8");
  const step = wf.split(/\n      - /).find((x) => /^name: Run Coder's tests\n/.test(x));
  assert.ok(step, "the step is there");
  assert.match(step, /\n        timeout-minutes: 30\n/);
  assert.equal(/continue-on-error/.test(step), false);
});
