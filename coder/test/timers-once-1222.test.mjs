// A CHAT'S TIMED PROMPTS RUN ONCE (2026-12-22, the combined check of the tool-by-tool round). Since 2026-12-21 the desktop app
// keeps each chat's cron_create jobs and the page takes them back as it starts. The same page code runs up to three times in
// one window (Coder's view, Gloopy's hidden one, and split view's second pane), and each took them back and ran them: a kept
// job ran twice after a restart, three times with split view open. Now one set of timers per window. The page as split view's
// tests serve it (splitview-1215.test.mjs), the desktop app faked, no model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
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
const FOLDER = "/Users/ana/work/app";

// THE DESKTOP APP, FAKED: only in the window's own top frame, as Electron's preload (the pane borrows it). One runner per chat.
const BRIDGE = `(() => { if (window.top !== window) return; window.__calls = [];
  const R = {}; const r = (c) => (R[c] = R[c] || { ev: [], chunks: [], at: 0, last: null, started: 0 });
  const mk = (xs) => xs.map((x) => Object.assign({ at: Date.now() }, x));
  const TURN = (c) => [[{ type: 'bash', id: c + '1', command: 'ls ' + c, desc: 'List' }], [{ type: 'result', id: c + '1', code: 0, output: 'a.js' }], [{ type: 'done', text: 'Answer in ' + c }]];
  window.__next = (c) => { const x = r(c); if (x.at < x.chunks.length) x.ev.push(...mk(x.chunks[x.at++])); };
  window.__runner = (c) => { const x = r(c); return { running: !!x.last && x.at < x.chunks.length, events: x.ev.length }; };
  const desk = { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
    termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
    paneBounds: async (o) => { window.__bounds = o; return { ok: true }; }, paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
    previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} };
  window.__wakes = []; window.__runs = [];
  window.gofartherDesktop = { desk,
    scheduled: { list: async () => [], onRun: (fn) => { window.__runs.push(fn); return () => {}; }, ready: async () => true, onChanged: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'app', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: (fn) => { window.__wakes.push(fn); return () => {}; },
    call: async (q) => { const path = q.path.split('?')[0], c = q.chat; window.__calls.push([q.method, path, c]); const x = r(c);
      if (path === '/turn') { x.last = q.body; x.at = 0; x.chunks = TURN(c); x.started = Date.now(); x.ev = x.ev.concat(mk([{ type: 'user', text: q.body.text }])); window.__next(c); return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', files: [], add: 0, del: 0 } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; const running = !!x.last && x.at < x.chunks.length;
        return { status: 200, body: { running, started: x.started, events: x.ev.slice(since), next: x.ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;

const CHATS = [["local-a", "Auth fix"], ["local-b", "Docs page"], ["local-c", "Cart bug"]];
const TITLES = {}; // (SV9: longer names, set per test)
const proj = (id, title) => ({ id, name: "app", repo: "", title, base: "", branch: "", where: "local", kind: "folder", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });

async function site({ W = 1400, H = 820, extra = "" } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  if (extra) await ctx.addInitScript(extra);
  await ctx.addInitScript(() => { try { localStorage.removeItem("gf_theme"); } catch (e) { /* none */ } });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      const one = /^\/api\/coder\/projects\/(local-[abc])(\/.*)?$/.exec(u.pathname);
      if (one) {
        const p = proj(one[1], (TITLES[one[1]]) || CHATS.find(([i]) => i === one[1])[1]);
        if (!one[2]) return j({ project: p, events: [{ type: "user", text: "Earlier question in " + p.title, at: Date.now() - 120000 }, { type: "done", text: "Earlier answer in " + p.title, at: Date.now() - 110000 }], messages: [], queue: [] });
        if (one[2] === "/local-save") return j({ ok: true, project: p });
        if (one[2] === "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        return j({ error: "lives on", local: true }, 409);
      }
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: CHATS.map(([id, title], k) => ({ id, title, repo: "", where: "local", kind: "folder", folder: FOLDER, computer: "vm", computerId: CID, at: Date.now() - k * 1000 })) },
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
  ctx.on("page", (pg) => pg.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === "local-a"; }, null, { timeout: 15000 });
  await p.waitForSelector("#cdIn");
  return { browser, p, errors };
}
const row = (id) => '#gfRecents .gf-item[data-chat="' + id + '"]';
const mainShows = (p) => p.evaluate(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project ? S.project.id : ""; });
const pane = (p) => p.frames().find((f) => /\/pane/.test(f.url()));
const paneShows = async (p) => { const f = pane(p); return f ? f.evaluate(() => { const S = window.CoderView && window.CoderView._state; return S && S.phase === "chat" && S.project ? S.project.id : ""; }).catch(() => "") : ""; };
async function waitPane(p, id) {
  for (let i = 0; i < 150; i++) { if ((await paneShows(p)) === id) return; await p.waitForTimeout(100); }
  assert.fail("the second pane never showed " + id + " (it shows " + (await paneShows(p)) + ")");
}

// The app's kept timers: `jobs(now)` per chat; what the page saves is kept in window.__kept, each load counted.
const KEEP = (jobs) => `(() => { if (window.top !== window) return; const L = window.gofartherDesktop.local; window.__loads = 0; window.__kept = (${jobs})(Date.now());
  L.cronsLoad = async () => { window.__loads++; return JSON.parse(JSON.stringify(window.__kept)); };
  L.cronsSave = async (o) => { window.__saves = (window.__saves || []).concat([o.chat]); if (o.jobs.length) window.__kept[o.chat] = JSON.parse(JSON.stringify(o.jobs)); else delete window.__kept[o.chat]; return { ok: true }; };
})();`;
const turns = (p, c) => p.evaluate((x) => window.__calls.filter((q) => q[1] === "/turn" && q[2] === x).length, c);
const ONCE = "(now) => ({ 'local-b': [{ id: 'aaaaaaa1', cron: '7 3 1 1 *', prompt: 'the kept prompt', recurring: false, durable: false, at: now, next: now + MS }] })";

// (A one-time prompt due on :00, :15, :30 or :45 runs up to 5 minutes early, SC7, so one made for a few seconds from now is
// already past then, and rightly dropped. Started in such a minute, these tests failed; they wait for the next one.)
const clearMinute = async () => { while (new Date(Date.now() + 20_000).getMinutes() % 15 === 0 || new Date().getMinutes() % 15 === 0) await new Promise((ok) => setTimeout(ok, 1000)); };

test("TO1 a kept one-time prompt runs once after a restart: one view of the page takes the timers back, not Gloopy's too", skip, async () => {
  await clearMinute();
  const { browser, p, errors } = await site({ extra: KEEP(ONCE.replace("MS", "5000")) });
  try {
    await p.waitForTimeout(1000);
    assert.equal(await p.evaluate(() => window.__loads), 1, "the kept timers are read once");
    await p.waitForFunction(() => window.__calls.some((q) => q[1] === "/turn" && q[2] === "local-b"), null, { timeout: 15000 });
    await p.waitForTimeout(2500);
    assert.equal(await turns(p, "local-b"), 1);
    assert.deepEqual(await p.evaluate(() => window.__kept), {}, "and it is off the app's list");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TO2 split view's second pane uses the window's timers: nothing is read again, a due prompt runs once, in the pane that shows its chat", skip, async () => {
  await clearMinute();
  const { browser, p, errors } = await site({ extra: KEEP(ONCE.replace("MS", "9000")) });
  try {
    await p.evaluate(() => 0);
    await p.click(row("local-b"), { modifiers: ["Alt"] });
    await waitPane(p, "local-b");
    const f = pane(p);
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => window.__loads), 1, "the pane read nothing");
    assert.equal(await f.evaluate(() => window.CoderView.split.timers.map.get("local-b").crons.length), 1, "the pane knows its chat's timer");
    await p.waitForFunction(() => window.__calls.some((q) => q[1] === "/turn" && q[2] === "local-b"), null, { timeout: 20000 });
    await f.waitForFunction(() => /the kept prompt/.test(document.getElementById("cdLog").textContent), null, { timeout: 5000 });
    await p.waitForTimeout(2500);
    assert.equal(await turns(p, "local-b"), 1);
    assert.deepEqual(await p.evaluate(() => window.__kept), {});
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TO3 a private chat's timed prompts are never handed to the app to keep", () => {
  const page = readFileSync(join(PUB, "coder.js"), "utf8");
  const at = page.indexOf("  function lcPersist() {");
  assert.match(page.slice(at, page.indexOf("  // (What the app kept, back in this page", at)), /isPrivateId\(id\)\) continue;/);
});
