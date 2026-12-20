// WHAT'S NEW AFTER AN UPDATE (owner, 2026-12-15: mockup A, "but the card a bit bigger"). Since 2026-12-20 (owner: "the release
// notes gotta go in the control center not coder") the box after an update is the desktop app's voice view's
// (coder/desktop/test/whatsnew-voice-1220.test.mjs): Coder's page never draws it, even if a bridge still offered pending().
// /changelog (alias /release-notes) still lists every version's notes in the desktop app. Never in a plain browser.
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

test("WNP1 source: desktop only, its own command, scoped styles, no outside names; no card after an update, no Coder title", () => {
  assert.match(JS, /const DESKTOP_NEWS = typeof window !== 'undefined' && window\.gofartherDesktop && window\.gofartherDesktop\.whatsNew \? window\.gofartherDesktop\.whatsNew : null;/);
  assert.doesNotMatch(JS, /newsOnLaunch|showNewsCard|DESKTOP_NEWS\.pending|DESKTOP_NEWS\.shown|cd-news-all/);
  assert.doesNotMatch(JS, /What’s new in Coder|What's new in Coder/);
  assert.match(JS, /const NEWS_CMD = \/\^\\\/\(changelog\|release-notes\)\(\?:\\s\|\$\)\/i;/);
  assert.match(JS, /\['\/changelog', 'See what changed in each update of the app', \['release-notes'\]\]/);
  const a = JS.indexOf("  // WHAT'S NEW AFTER AN UPDATE (owner, 2026-12-15"), b = JS.indexOf("  function showHelp(opt) {", a);
  assert.ok(a > 0 && b > a);
  assert.doesNotMatch(JS.slice(a, b).replace(/^\s*\/\/.*$/gm, ""), /Claude|Anthropic|\p{Extended_Pictographic}/u);
  for (const l of CSS.split("\n").filter((x) => /cd-news/.test(x) && /\{/.test(x))) assert.match(l.trim(), /^#gfApp /, l);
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

test("WNP3 /changelog: Escape, Got it and a click outside each close it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlIn");
    await p.fill("#cdNlIn", "/changelog");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-news-wrap .cd-news");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".cd-news-wrap").count(), 0, "Escape");
    await p.fill("#cdNlIn", "/changelog");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-news-wrap .cd-news");
    await p.locator(".cd-news-ok").click();
    assert.equal(await p.locator(".cd-news-wrap").count(), 0, "Got it");
    await p.fill("#cdNlIn", "/release-notes");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-news-wrap .cd-news");
    await p.mouse.click(20, 400);
    assert.equal(await p.locator(".cd-news-wrap").count(), 0, "a click outside");
    assert.equal(await p.locator("#cdNlIn").inputValue(), "", "the command left the box");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("WNP4 All updates: every version newest first; scrolls inside in a short, narrow window", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click('.gf-item[data-chat="local-hk1"]');
    await p.waitForSelector("#cdIn");
    await p.fill("#cdIn", "/changelog");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-news-ver");
    const c = card(p);
    assert.equal(await txt(c.locator(".cd-news-t")), "All updates");
    assert.equal(await c.getAttribute("aria-label"), "All updates");
    assert.deepEqual(await c.locator(".cd-news-ver .cd-news-pill").allInnerTexts(), ALL.map((v) => "Version " + v.version));
    assert.equal(await c.locator(".cd-news-all").count(), 0);
    assert.equal(await p.evaluate(() => window.__all), 1);
    await p.mouse.move(0, 0);
    await shot(p, "whatsnew-all.png");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".cd-news-wrap").count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  const b2 = await chromium.launch();
  try {
    const { p, errors } = await site(b2, { W: 390, H: 560 });
    await p.evaluate(() => document.querySelector("#cdSideNew") && document.querySelector("#cdSideNew").click());
    await p.waitForSelector("#cdNlIn");
    await p.fill("#cdNlIn", "/changelog");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-news-ver");
    const c = card(p), box = await c.boundingBox();
    assert.ok(box.x >= 15 && box.x + box.width <= 390 - 15, "inside a narrow window: " + JSON.stringify(box));
    assert.ok(box.y >= 15 && box.y + box.height <= 560 - 15, "inside a short window: " + JSON.stringify(box));
    const sc = await c.locator(".cd-news-body").evaluate((el) => [el.scrollHeight > el.clientHeight, getComputedStyle(el).overflowY]);
    assert.deepEqual(sc, [true, "auto"], "the list scrolls inside the card");
    assert.ok(await c.locator(".cd-news-ok").isVisible(), "Got it stays in view");
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll");
    await shot(p, "whatsnew-narrow.png");
    assert.deepEqual(errors, []);
  } finally { await b2.close(); }
});

test("WNP5 /changelog in a chat opens All updates with no AI turn, and is in the / list and /help", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { news: { pending: null } });
    await p.click('.gf-item[data-chat="local-hk1"]');
    await p.waitForSelector("#cdIn");
    await p.waitForTimeout(800);
    assert.equal(await p.locator(".cd-news-wrap").count(), 0, "no card when the app has nothing pending");
    assert.equal(await p.evaluate(() => window.__shown), 0);
    await p.fill("#cdIn", "/chang");
    assert.ok((await p.locator(".cd-slash").innerText()).includes("/changelog"), "in the / list");
    await p.fill("#cdIn", "/changelog");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-news-ver");
    assert.equal(await txt(card(p).locator(".cd-news-t")), "All updates");
    assert.equal((await p.evaluate(() => window.__calls)).filter(([, path]) => path === "/turn").length, 0, "no turn");
    await p.keyboard.press("Escape");
    await p.fill("#cdIn", "/help");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-help-wrap");
    assert.ok(await p.locator('.cd-help-wrap [data-help-cmd="/changelog"]').count(), "listed in /help");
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
