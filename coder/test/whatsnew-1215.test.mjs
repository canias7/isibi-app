// WHAT'S NEW AFTER AN UPDATE (owner, 2026-12-15: mockup A, "but the card a bit bigger"). Since 2026-12-20 (owner: "the release
// notes gotta go in the control center not coder") the box after an update is the desktop app's voice view's
// (coder/desktop/test/whatsnew-voice-1220.test.mjs): Coder's page never draws it, even if a bridge still offered pending().
// Since 2026-12-20 Coder's page has no /changelog or /release-notes either: every version's notes are the voice view's All
// updates (What's new › See all updates). Release notes live only in the control center.
// The page harness is repo-chip-x-1214's, trimmed. WHATSNEW_SHOT=<dir> saves the light-theme screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
// The notes as the app bundles them (coder/desktop/release-notes), read with the app's own reader.
const { loadNotes, NOTES_DIR } = require("../desktop/whats-new.js");
const NOTES = loadNotes(NOTES_DIR);
const OLDER = { version: "0.1.51", fixed: ["A chat could keep running after you pressed Stop"], new: ["The Connectors tab is one list with one + Add"] };
const ALL = [...NOTES, OLDER];

// news: null (no whatsNew on the bridge: a plain browser has no bridge at all), or { pending }.
const bridge = (news) => `(() => { window.__calls = []; window.__shown = 0; window.__all = 0;
  ${news ? `window.gofartherDesktop = { whatsNew: { pending: () => new Promise((r) => { window.__release = () => r(${JSON.stringify(news.pending)}); }), shown: async () => { window.__shown++; return { ok: true }; }, all: async () => { window.__all++; return { version: ${JSON.stringify(NOTES[0].version)}, versions: ${JSON.stringify(ALL)} }; } } };` : "window.gofartherDesktop = {};"}
  if (${news ? "true" : "false"}) Object.assign(window.gofartherDesktop, {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
      choose: async () => ({ path: '${FOLDER}' }), trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      scratch: async () => ({ path: '/home/ana/.coder/chats/new-1' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
        if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (path === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
        return { status: 200, body: { ok: true } }; } } });
})();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, { W = 1280, H = 800, news = { pending: NOTES[0] }, open = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: "light" });
  await ctx.addInitScript(bridge(news));
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 12 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors };
}
const shot = async (p, n) => { if (process.env.WHATSNEW_SHOT) { mkdirSync(process.env.WHATSNEW_SHOT, { recursive: true }); await p.screenshot({ path: join(process.env.WHATSNEW_SHOT, n) }); } };
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const card = (p) => p.locator(".cd-news-wrap .cd-news");

test("WNP1 source: no What's new card, no /changelog or /release-notes, no All updates card, no bridge use, no styles left", () => {
  assert.doesNotMatch(JS, /DESKTOP_NEWS|NEWS_CMD|showNewsAll|newsAllHtml|newsCard|cd-news|gofartherDesktop\.whatsNew/);
  assert.doesNotMatch(JS, /\['\/changelog'|'release-notes'/);
  assert.doesNotMatch(JS, /What’s new in Coder|What's new in Coder/);
  assert.doesNotMatch(CSS, /cd-news/);
  assert.doesNotMatch(readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8"), /cd-news/);
  assert.doesNotMatch(readFileSync(new URL("../public/docs.html", import.meta.url), "utf8"), /\/changelog|\/release-notes/);
});

test("WNP2 the desktop app after an update: Coder's page never draws the card, even with notes pending on the bridge, and never marks them seen", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click('.gf-item[data-chat="local-hk1"]');
    await p.waitForSelector("#cdIn");
    await p.waitForTimeout(1500);
    assert.equal(await p.evaluate(() => typeof window.__release), "undefined", "pending() is never asked");
    assert.equal(await p.locator(".cd-news-wrap").count(), 0);
    assert.equal(await p.evaluate(() => window.__shown), 0);
    await shot(p, "whatsnew-none-in-coder.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("WNP3 /changelog is gone: not in the / list or /help, even in the desktop app with notes on the bridge", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click('.gf-item[data-chat="local-hk1"]');
    await p.waitForSelector("#cdIn");
    await p.fill("#cdIn", "/c");
    await p.waitForSelector(".cd-slash");
    const list = await p.locator(".cd-slash").innerText();
    assert.ok(list.includes("/clear"), "the / list shows");
    assert.ok(!list.includes("/changelog") && !list.includes("release-notes"), "no /changelog in the / list");
    await p.fill("#cdIn", "/help");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-help-wrap");
    assert.equal(await p.locator('.cd-help-wrap [data-help-cmd="/changelog"]').count(), 0, "not in /help");
    assert.ok(await p.locator('.cd-help-wrap [data-help-cmd="/clear"]').count(), "/help lists commands");
    assert.equal(await p.evaluate(() => window.__all), 0, "the page never asks for the notes");
    assert.equal(await p.locator(".cd-news-wrap").count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("WNP6 a plain browser (no whatsNew on the bridge): no card and no error", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { news: null });
    await p.waitForTimeout(1200);
    assert.equal(await p.locator(".cd-news-wrap").count(), 0);
    assert.equal(await p.evaluate(() => !!(window.gofartherDesktop && window.gofartherDesktop.whatsNew)), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
