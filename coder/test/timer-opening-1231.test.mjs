// A CHAT'S TIMER THAT COMES DUE JUST AS ITS CHAT IS OPENED (2026-12-31): the page first asks the chat's program whether a turn runs there, and what is sent
// meanwhile waits. A timer's prompt was dropped without a word when another chat was opened before the answer, or when a second timer was due in the same
// moment; a one-time one never ran. The page as timers-once-1222.test.mjs serves it, the desktop app faked, no model call.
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
      if (path === '/state') { if (window.__slow === c) await new Promise((ok) => { (window.__held = window.__held || []).push(ok); }); const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; const running = !!x.last && x.at < x.chunks.length;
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
const prompts = (p, c) => p.evaluate((x) => window.__said.filter((q) => q[0] === x).map((q) => q[1].split("\n").at(-1)), c);
const SAID = "(() => { if (window.top !== window) return; const L = window.gofartherDesktop.local, was = L.call; window.__said = []; L.call = async (q) => { if (q.path === '/turn') window.__said.push([q.chat, q.body.text]); return was(q); }; })();";
/** `n` one-time timers of the chat b, due now. */
const due = (p, n) => p.evaluate((k) => { const T = window.CoderView.split.timers, now = Date.now(); T.map.set("local-b", { off: false, wake: null, lastWake: null, crons: Array.from({ length: k }, (_, i) => ({ id: "aaaaaaa" + (i + 1), cron: "7 3 1 1 *", prompt: "timer " + (i + 1), recurring: false, durable: false, at: now, next: now, fire: now })) }); T.changed(); }, n);
/** Those that wait for their next try, due at once (a minute is not waited for here). */
const again = (p) => p.evaluate(() => { const x = window.CoderView.split.timers.map.get("local-b"); for (const c of x ? x.crons : []) c.fire = 0; });
const answer = (p) => p.evaluate(() => { window.__slow = ""; for (const ok of window.__held || []) ok(); });
const finish = (p) => p.evaluate(() => { for (let i = 0; i < 4; i++) window.__next("local-b"); });
async function opening(n) {
  const x = await site({ extra: SAID }), { p } = x; await p.waitForTimeout(500);
  await p.evaluate(() => { window.__slow = "local-b"; }); await p.click(row("local-b")); await p.waitForFunction(() => (window.__held || []).length > 0); assert.equal(await mainShows(p), "local-b");
  await due(p, n); await p.waitForTimeout(2500); assert.deepEqual(await prompts(p, "local-b"), [], "not while it is being looked at"); return x;
}

test("TL1 a timer comes due as its chat opens, and another chat is opened before the look is over: it runs all the same, once", skip, async () => {
  const { browser, p, errors } = await opening(1); try {
    await p.click(row("local-a")); await p.waitForFunction(() => window.CoderView._state.project?.id === "local-a"); await answer(p); await p.waitForTimeout(1500); await again(p);
    await p.waitForFunction(() => window.__said.some((q) => q[0] === "local-b"), null, { timeout: 8000 }); await p.waitForTimeout(1500); assert.deepEqual(await prompts(p, "local-b"), ["timer 1"]); assert.deepEqual(await prompts(p, "local-a"), []); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
test("TL2 two timers due as the chat opens: both run, one after the other", skip, async () => {
  const { browser, p, errors } = await opening(2); try {
    await answer(p); await p.waitForFunction(() => window.__said.length > 0, null, { timeout: 8000 }); assert.deepEqual(await prompts(p, "local-b"), ["timer 1"]); await p.waitForTimeout(1500); assert.deepEqual(await prompts(p, "local-b"), ["timer 1"], "not into the turn that runs");
    await finish(p); await p.waitForFunction(() => window.__said.length > 1, null, { timeout: 15000 }); await finish(p); await p.waitForTimeout(2500); assert.deepEqual(await prompts(p, "local-b"), ["timer 1", "timer 2"]); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
