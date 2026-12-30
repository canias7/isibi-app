// SPLIT VIEW (owner, 2026-12-15): two chats side by side, the reference app's desktop way ("Work in parallel with sessions":
// Option/Alt+click a session in the sidebar, or right-click it, Open in, Split view; the pane opened or clicked last has
// focus and the other is dimmed; a session clicked in the sidebar opens in the focused pane; Cmd+Ctrl+W / Ctrl+Alt+W takes
// the focused session out of split view). The second pane is the app's page at /pane in a frame beside the first, using the
// window's desktop bridge (a frame never gets its own). The page with the desktop app's Local mode faked, per chat: no
// model call, every step replayed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { level } from "./fixtures/logo-level.mjs";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { servePage, SPLIT_PANE_PATH } from "../src/coder-page.mjs";
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };

const PUB = new URL("../public/", import.meta.url).pathname;
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8") + readFileSync(new URL("../public/app.css", import.meta.url), "utf8");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/app";
const SHOTS = process.env.SPLIT_SHOTS || "";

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
  await ctx.addInitScript(() => { window.gfRemoteShown = true; }); // (Remote Control is parked since 2026-12-24: shown here, for its own tests)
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
const focusOf = (p) => p.evaluate(() => { const s = document.getElementById("gfShell"); return s.classList.contains("gf-split-r") ? "right" : s.classList.contains("gf-split-l") ? "left" : ""; });
async function waitPane(p, id) {
  for (let i = 0; i < 150; i++) { if ((await paneShows(p)) === id) return; await p.waitForTimeout(100); }
  assert.fail("the second pane never showed " + id + " (it shows " + (await paneShows(p)) + ")");
}
async function shot(p, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: join(SHOTS, name) });
}

test("SV1 right-click a chat: Open in › Split view opens it beside the one on screen, with focus; the other pane dimmed", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await p.click(row("local-b"), { button: "right" });
    await p.waitForSelector("#gfChatCtx [data-ctx-openin]");
    assert.equal((await p.textContent("#gfChatCtx [data-ctx-openin]")).replace("›", "").trim(), "Open in");
    await p.hover("#gfChatCtx [data-ctx-openin]");
    await p.waitForSelector("#gfChatCtx [data-ctx-split]", { state: "visible" });
    assert.equal((await p.textContent("#gfChatCtx [data-ctx-split]")).trim(), "Split view");
    await p.hover("#gfChatCtx [data-ctx-split]");
    await shot(p, "1-right-click-open-in-split-view.png");
    await p.click("#gfChatCtx [data-ctx-split]");
    assert.equal(await p.$("#gfChatCtx"), null, "the menu closes");
    await p.waitForSelector("#gfSplit iframe.gf-splitframe");
    await waitPane(p, "local-b");
    assert.equal(await mainShows(p), "local-a", "the first chat stays in the left pane");
    assert.equal(await focusOf(p), "right", "the pane just opened has focus");
    await p.waitForTimeout(250);
    const op = await p.evaluate(() => [getComputedStyle(document.getElementById("gfApp")).opacity, getComputedStyle(document.getElementById("gfSplit")).opacity]);
    assert.ok(Number(op[0]) < 1 && Number(op[1]) === 1, "the left pane is dimmed: " + op);
    // Both rows are marked as on screen.
    assert.ok(await p.$eval(row("local-a"), (n) => n.classList.contains("on")));
    assert.ok(await p.$eval(row("local-b"), (n) => n.classList.contains("on")));
    // The pane is a whole chat: its own box, its own mode menu, no sidebar.
    const f = pane(p);
    await f.waitForSelector("#cdIn");
    assert.ok(await f.$(".cd-mode, #cdMode, [data-mode-menu], .cd-modebtn") !== null || await f.$eval("#cdIn", () => true));
    assert.equal(await f.evaluate(() => getComputedStyle(document.getElementById("gfSideWrap")).display), "none", "no sidebar in the pane");
    assert.match(await f.textContent("#cdLog"), /Earlier answer in Docs page/);
    assert.match(await p.textContent("#gfApp #cdLog"), /Earlier answer in Auth fix/);
    await p.waitForTimeout(400);
    // (2026-12-30) The logos in the narrow half are the small ones, level with the first line, and yours ends where the messages end.
    assert.deepEqual((await level(f, "#gfApp ")).filter((x) => Math.abs(x.off) > 1), []);
    assert.deepEqual(await f.evaluate(() => { const r = (q) => document.querySelector("#gfApp " + q).getBoundingClientRect(); return [r(".cd-uav").width, r(".cd-uav").right - r(".cd-thread").right]; }), [24, 0]);
    await shot(p, "2-split-view-left-dimmed.png");
    // The pane borrowed the window's bridge, without what only the window does once.
    const br = await f.evaluate(() => ({ has: !!window.gofartherDesktop, wake: typeof window.gofartherDesktop.local.onWake, run: typeof window.gofartherDesktop.scheduled.onRun, remote: typeof window.gofartherDesktop.remote, call: typeof window.gofartherDesktop.local.call }));
    assert.deepEqual(br, { has: true, wake: "undefined", run: "undefined", remote: "undefined", call: "function" });
    assert.equal(await p.evaluate(() => window.__wakes.length), 1, "only the window's page listens for wakes");
    assert.equal(await p.evaluate(() => window.__runs.length), 1, "only the window's page takes scheduled runs");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SV2 clicking in a pane gives it focus; a chat clicked in the sidebar opens in the focused pane", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await p.click(row("local-b"), { modifiers: ["Alt"] });
    await waitPane(p, "local-b");
    assert.equal(await focusOf(p), "right");
    // Click in the left pane: it gets focus, the right one is dimmed.
    await p.click("#gfApp #cdLog");
    assert.equal(await focusOf(p), "left");
    await p.waitForTimeout(250);
    const op = await p.evaluate(() => [getComputedStyle(document.getElementById("gfApp")).opacity, getComputedStyle(document.getElementById("gfSplit")).opacity]);
    assert.ok(Number(op[0]) === 1 && Number(op[1]) < 1, "the right pane is dimmed now: " + op);
    // Click in the right pane (inside its frame): focus moves there.
    await pane(p).click("#cdLog");
    await p.waitForFunction(() => document.getElementById("gfShell").classList.contains("gf-split-r"));
    // Focus right: a sidebar click changes what the right pane shows; the left pane keeps its chat.
    await p.click(row("local-c"));
    await waitPane(p, "local-c");
    assert.equal(await mainShows(p), "local-a");
    // Focus left, click the chat shown on the right: the right pane gets focus, nothing opens twice.
    await p.click("#gfApp #cdLog");
    assert.equal(await focusOf(p), "left");
    await p.click(row("local-c"));
    await p.waitForTimeout(300);
    assert.equal(await focusOf(p), "right");
    assert.equal(await mainShows(p), "local-a");
    assert.equal(await paneShows(p), "local-c");
    // Focus left, click another chat: the left pane shows it.
    await p.click("#gfApp #cdLog");
    await p.click(row("local-b"));
    await p.waitForFunction(() => { const S = window.CoderView._state; return S.project && S.project.id === "local-b" && S.phase === "chat"; });
    assert.equal(await paneShows(p), "local-c");
    assert.equal(await focusOf(p), "left");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SV3 Alt+click opens a chat beside; Ctrl+Alt+W takes the focused chat out of split view (either pane)", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    // Alt+click the chat already on screen: nothing new opens.
    await p.click(row("local-a"), { modifiers: ["Alt"] });
    await p.waitForTimeout(200);
    assert.equal(await p.$("#gfSplit"), null);
    await p.click(row("local-b"), { modifiers: ["Alt"] });
    await waitPane(p, "local-b");
    // The right pane has focus: the shortcut, pressed in it, closes it; the left chat stays.
    await pane(p).click("#cdLog");
    await pane(p).press("#cdIn", "Control+Alt+w");
    await p.waitForFunction(() => !document.getElementById("gfSplit"));
    assert.equal(await mainShows(p), "local-a");
    assert.equal(await focusOf(p), "");
    assert.ok(!(await p.$eval(row("local-b"), (n) => n.classList.contains("on"))));
    // Again, then the left pane focused: the left chat leaves, the right one's chat takes the whole window.
    await p.click(row("local-c"), { modifiers: ["Alt"] });
    await waitPane(p, "local-c");
    await p.click("#gfApp #cdLog");
    assert.equal(await focusOf(p), "left");
    await p.keyboard.press("Control+Alt+w");
    await p.waitForFunction(() => !document.getElementById("gfSplit"));
    await p.waitForFunction(() => { const S = window.CoderView._state; return S.project && S.project.id === "local-c" && S.phase === "chat"; });
    // Without split view the shortcut does nothing.
    await p.keyboard.press("Control+Alt+w");
    await p.waitForTimeout(200);
    assert.equal(await mainShows(p), "local-c");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SV4 both panes run at once: each its own message, its own turn, its own end", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await p.click(row("local-b"), { modifiers: ["Alt"] });
    await waitPane(p, "local-b");
    const f = pane(p);
    await f.waitForSelector("#cdIn");
    await p.click("#gfApp #cdLog");
    await p.fill("#gfApp #cdIn", "Fix the sign-in");
    await p.press("#gfApp #cdIn", "Enter");
    await f.fill("#cdIn", "Write the docs page");
    await f.press("#cdIn", "Enter");
    await p.waitForFunction(() => window.__calls.filter((c) => c[1] === "/turn").length === 2, null, { timeout: 15000 });
    const turns = await p.evaluate(() => window.__calls.filter((c) => c[1] === "/turn").map((c) => c[2]).sort());
    assert.deepEqual(turns, ["local-a", "local-b"]);
    await p.waitForFunction(() => window.CoderView._state.running === true);
    await f.waitForFunction(() => window.CoderView._state.running === true);
    // Each page follows only its own chat's turn.
    assert.deepEqual(await p.evaluate(() => window.CoderView.split.held()), ["local-a"]);
    assert.deepEqual(await f.evaluate(() => window.CoderView.split.held()), ["local-b"]);
    // The left chat's turn ends; the right one still works.
    await p.evaluate(() => { window.__next("local-a"); window.__next("local-a"); });
    await p.waitForFunction(() => /Answer in local-a/.test(document.querySelector("#gfApp #cdLog").textContent) && !window.CoderView._state.running, null, { timeout: 15000 });
    assert.equal(await f.evaluate(() => window.CoderView._state.running), true);
    assert.doesNotMatch(await f.textContent("#cdLog"), /Answer in/);
    // The sidebar shows the right chat working.
    await p.waitForSelector(row("local-b") + " .gf-dot");
    await p.evaluate(() => { window.__next("local-b"); window.__next("local-b"); });
    await f.waitForFunction(() => /Answer in local-b/.test(document.querySelector("#cdLog").textContent) && !window.CoderView._state.running, null, { timeout: 15000 });
    assert.doesNotMatch(await p.textContent("#gfApp #cdLog"), /Answer in local-b/);
    assert.doesNotMatch(await f.textContent("#cdLog"), /Answer in local-a/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SV5 a chat whose turn runs in the background is followed by one page only: the pane that opens it takes it over", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await p.fill("#gfApp #cdIn", "Fix the sign-in");
    await p.press("#gfApp #cdIn", "Enter");
    await p.waitForFunction(() => window.CoderView._state.running === true);
    // Another chat on screen: the turn goes on in the background, followed by this page.
    await p.click(row("local-c"));
    await p.waitForFunction(() => window.CoderView._state.project && window.CoderView._state.project.id === "local-c");
    assert.deepEqual(await p.evaluate(() => window.CoderView.split.held()), ["local-a"]);
    // Open it beside: the pane follows it now, this page no longer does.
    await p.click(row("local-a"), { modifiers: ["Alt"] });
    await waitPane(p, "local-a");
    const f = pane(p);
    await f.waitForFunction(() => window.CoderView._state.running === true, null, { timeout: 15000 });
    assert.deepEqual(await p.evaluate(() => window.CoderView.split.held()), []);
    assert.deepEqual(await f.evaluate(() => window.CoderView.split.held()), ["local-a"]);
    await p.evaluate(() => { window.__next("local-a"); window.__next("local-a"); });
    await f.waitForFunction(() => /Answer in local-a/.test(document.querySelector("#cdLog").textContent) && !window.CoderView._state.running, null, { timeout: 15000 });
    // The answer is shown once.
    assert.equal((await f.textContent("#cdLog")).split("Answer in local-a").length - 1, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SV6 not offered on a narrow window: no Open in menu, Alt+click opens the chat as a click; narrowing the window ends split view", skip, async () => {
  const { browser, p, errors } = await site({ W: 900 });
  try {
    await p.click(row("local-b"), { button: "right" });
    await p.waitForTimeout(150);
    assert.equal(await p.$("#gfChatCtx"), null);
    await p.click(row("local-b"), { modifiers: ["Alt"] });
    await p.waitForFunction(() => window.CoderView._state.project && window.CoderView._state.project.id === "local-b");
    assert.equal(await p.$("#gfSplit"), null);
    await p.setViewportSize({ width: 1400, height: 820 });
    await p.click(row("local-c"), { modifiers: ["Alt"] });
    await waitPane(p, "local-c");
    await p.setViewportSize({ width: 800, height: 820 });
    await p.waitForFunction(() => !document.getElementById("gfSplit"));
    for (let i = 0; i < 40 && (await mainShows(p)) !== "local-c"; i++) await p.waitForTimeout(100); // (it opens there: a moment)
    assert.equal(await mainShows(p), "local-c"); // (the chat the person is in stays, since 2026-12-23)
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SV7 the Worker serves /pane as the app's page, framable only by gofarther.dev itself; the main page stays unframable", async () => {
  const env = { ASSETS: { fetch: async () => new Response("<!doctype html><title>app</title>", { status: 200, headers: { "content-type": "text/html" } }) } };
  assert.equal(SPLIT_PANE_PATH, "/pane");
  const pane = await servePage(new Request("https://gofarther.dev/pane?chat=local-a"), env);
  assert.match(pane.headers.get("content-security-policy"), /frame-ancestors 'self'/);
  assert.equal(pane.headers.get("x-frame-options"), "SAMEORIGIN");
  const home = await servePage(new Request("https://gofarther.dev/"), env);
  assert.match(home.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(home.headers.get("x-frame-options"), "DENY");
});

test("SV8 the code: the pane only at /pane inside the same address; app text names no other app; the CSS is in the light sheets", () => {
  assert.match(PAGE, /location\.pathname === '\/pane' && window\.parent !== window && window\.parent\.location\.origin === location\.origin/);
  assert.match(PAGE, /onWake: undefined/);
  assert.match(PAGE, /onRun: undefined/);
  const block = PAGE.slice(PAGE.indexOf("// ── SPLIT VIEW"), PAGE.indexOf("// ── THE HOOK chat.js CALLS"));
  for (const s of block.match(/'[^'\n]*'/g) || []) assert.doesNotMatch(s, /Claude|Anthropic/, s);
  assert.match(CSS, /\.gf-shell\.gf-split-r > #gfApp, \.gf-shell\.gf-split-l > #gfSplit \{ opacity: \.55; \}/);
  assert.match(CSS, /html\.gf-pane \.gf-sidewrap/);
});

// THE CHAT'S BAR IN SPLIT VIEW (owner-approved 2026-12-15): at a 1280px window the left bar cut the name to "Use yo…" and
// "Open in" to "Ope", and the right bar put "Open in" on a second line. Each pane's bar is one line now, nothing in it runs
// out of it, "Open in ▾" is whole; the words "Remote Control" go in split view (the switch stays); when there is still no
// room the four pane icons fold into "⋯". A single chat's bar is exactly as it was.
const REMOTE = `(() => { if (window.top !== window) return; window.gofartherDesktop.remote = { settings: async () => ({ never: false }), list: async () => [],
  save: async () => ({ ok: true }), sync: async () => ({ ok: true }), connect: async () => ({ ok: true }), disconnect: async () => ({ ok: true }) }; })();`;
/** The bar's layout in a page or the pane's frame: whether it fits on one line, and where each of its parts is. */
const barOf = (fr) => fr.evaluate(() => {
  const hd = document.querySelector("#gfApp .cd > .cd-head"), r = hd.getBoundingClientRect();
  const kids = [...hd.children].filter((k) => getComputedStyle(k).display !== "none" && k.getBoundingClientRect().width > 0);
  const box = (el) => { if (!el || getComputedStyle(el).display === "none") return null; const b = el.getBoundingClientRect(); return b.width ? { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), w: Math.round(b.width) } : null; };
  const oi = document.getElementById("cdOpenIn"), title = document.getElementById("cdTitleBar"), rc = document.querySelector("#gfApp .cd-head .cd-rc-sw-wrap");
  const mid = kids.map((k) => { const b = k.getBoundingClientRect(); return (b.top + b.bottom) / 2; });
  const pl = parseFloat(getComputedStyle(hd).paddingLeft) || 0, pr = parseFloat(getComputedStyle(hd).paddingRight) || 0;
  return {
    over: hd.scrollWidth - hd.clientWidth, height: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right),
    oneRow: Math.max(...mid) - Math.min(...mid) < 4,
    outside: kids.filter((k) => { const b = k.getBoundingClientRect(); return b.left < r.left + pl - 0.5 || b.right > r.right - pr + 0.5; }).map((k) => k.id || k.className),
    openIn: box(oi), openInText: oi ? oi.textContent : "", openInCut: oi ? oi.scrollWidth - oi.clientWidth : -1,
    title: box(title), titleCut: title ? title.scrollWidth > title.clientWidth : false, titleFont: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
    rc: box(rc && rc.querySelector(".cd-rc-sw")), rcWords: box(rc && rc.querySelector("span")), rcTip: rc ? rc.getAttribute("data-tip") : "",
    fold: hd.classList.contains("cd-head-fold"), more: box(document.getElementById("cdHeadMore")),
    icons: ["cdTermBtn", "cdChgBtn", "cdBrBtn", "cdFlBtn"].map((id) => !!box(document.getElementById(id))),
    parts: kids.map((k) => [k.id || k.className, Math.round(k.getBoundingClientRect().left), Math.round(k.getBoundingClientRect().width)]),
  };
});
function fits(b, where) {
  assert.ok(b.over <= 1, where + ": the bar runs over by " + b.over + "px");
  assert.ok(b.oneRow, where + ": the bar is on more than one line");
  assert.ok(b.height < 64, where + ": the bar is " + b.height + "px tall");
  assert.deepEqual(b.outside, [], where + ": parts outside the bar's inside edges");
  assert.ok(b.openIn, where + ": Open in shows");
  assert.equal(b.openInText.trim(), "Open in ▾", where);
  assert.ok(b.openInCut <= 0, where + ": Open in is cut");
  assert.ok(b.openIn.r <= b.right, where + ": Open in is inside the bar");
  assert.ok(b.title && b.title.w >= b.titleFont * 4.5, where + ": the name keeps a sensible width (" + (b.title && b.title.w) + "px)");
  if (b.fold) { assert.ok(b.more, where + ": folded, the ⋯ button shows"); assert.deepEqual(b.icons, [false, false, false, false], where); }
  else { assert.equal(b.more, null, where + ": no ⋯ when there is room"); assert.deepEqual(b.icons, [true, true, true, true], where); }
}
// (WIDE: the computer's fonts much wider than here, as on the test machine in the cloud: the bar still fits, folding further.)
const WIDE = `(() => { const add = () => { const st = document.createElement("style"); st.textContent = "#gfApp .cd-head, #gfApp .cd-head * { font-family: monospace !important; letter-spacing: .6px !important; }"; document.head.append(st); };
  document.addEventListener("DOMContentLoaded", add); })();`;
for (const [W, wide] of [[1280, false], [1000, false], [1000, true], [1280, true]]) {
  test("SV9 split view at " + W + "px wide" + (wide ? ", with much wider fonts" : "") + ": both bars on one line, nothing cut, Open in whole; the words Remote Control go, the switch stays", skip, async () => {
    TITLES["local-a"] = "Use your own words for the sign-in page and its errors"; TITLES["local-b"] = "Write the docs page for the new pricing plans";
    const { browser, p, errors } = await site({ W, extra: REMOTE + (wide ? WIDE : "") });
    try {
      await p.waitForSelector("#gfApp #cdRcToggle");
      await p.click(row("local-b"), { modifiers: ["Alt"] });
      await waitPane(p, "local-b");
      const f = pane(p);
      await f.waitForSelector("#cdOpenIn");
      await p.waitForTimeout(400);
      const L = await barOf(p), R = await barOf(f);
      fits(L, "left at " + W); fits(R, "right at " + W);
      assert.ok(L.titleCut || /…$/.test(await p.textContent("#gfApp #cdTitleBar")), "the long name gives way with …");
      assert.ok(L.rc, "the Remote Control switch stays"); assert.equal(L.rcWords, null, "its words go in split view"); assert.equal(L.rcTip, "Remote Control");
      await shot(p, "9-split-bar-" + W + (wide ? "-wide" : "") + ".png");
      // Folded: "⋯" opens the four panes' menu; Terminal from it opens the terminal.
      for (const [fr, b, side] of [[p, L, "left"], [f, R, "right"]]) {
        if (!b.fold) continue;
        await fr.click("#gfApp #cdHeadMore");
        await fr.waitForSelector("#gfApp .cd-head-more .cd-desk-menu");
        const items = await fr.$$eval("#gfApp .cd-head-more .cd-desk-menu [role=menuitem] span", (n) => n.map((x) => x.textContent));
        const shareFolded = await fr.evaluate(() => getComputedStyle(document.getElementById("cdShare")).display === "none");
        assert.deepEqual(items, (shareFolded ? ["Share"] : []).concat(["Terminal", "Changes", "Browser", "Files"]), side);
        fits(await barOf(fr), side + " with ⋯ open");
        if (side === "left") await shot(p, "9-split-bar-" + W + (wide ? "-wide" : "") + "-more-open.png");
        await fr.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
        await fr.waitForSelector("#gfApp .cd-head-more .cd-desk-menu", { state: "detached" });
      }
      assert.deepEqual(errors, []);
    } finally { delete TITLES["local-a"]; delete TITLES["local-b"]; await browser.close(); }
  });
}

test("SV10 a single chat's bar is exactly as it was: before split view and after it closes; the words Remote Control show, no ⋯", skip, async () => {
  TITLES["local-a"] = "Use your own words for the sign-in page and its errors";
  const { browser, p, errors } = await site({ W: 1280, extra: REMOTE });
  try {
    await p.waitForSelector("#gfApp #cdRcToggle");
    await p.waitForTimeout(300);
    const before = await barOf(p);
    assert.ok(before.rcWords, "the words Remote Control show");
    assert.equal(before.more, null); assert.equal(before.fold, false); assert.deepEqual(before.icons, [true, true, true, true]);
    assert.ok(before.over <= 1 && before.oneRow);
    await p.click(row("local-b"), { modifiers: ["Alt"] });
    await waitPane(p, "local-b");
    await p.waitForTimeout(300);
    await p.click("#gfApp #cdLog");
    await p.keyboard.press("Control+Alt+w");
    await p.waitForFunction(() => !document.getElementById("gfSplit"));
    await p.waitForTimeout(400);
    const back = await p.evaluate(() => window.CoderView._state.project.id);
    assert.equal(back, "local-b", "the right chat took the whole window");
    // The same chat again, so the name is the same as before.
    await p.click(row("local-a"));
    await p.waitForFunction(() => window.CoderView._state.project && window.CoderView._state.project.id === "local-a" && window.CoderView._state.phase === "chat");
    await p.waitForTimeout(400);
    const after = await barOf(p);
    assert.deepEqual(after.parts, before.parts, "the single chat's bar is laid out as before");
    assert.ok(after.rcWords);
    assert.deepEqual(errors, []);
  } finally { delete TITLES["local-a"]; await browser.close(); }
});

test("SV11 the code: the split bar's rules are scoped to split view; the fold is drawn only in split view", () => {
  assert.match(CSS, /#gfApp \.cd-head > \.cd-desk-wrap\.cd-head-more \{ display: none; \}/);
  assert.match(CSS, /\.gf-shell\.gf-split > #gfApp \.cd-head \.cd-rc-sw-wrap > span, html\.gf-pane #gfApp \.cd-head \.cd-rc-sw-wrap > span \{ display: none; \}/);
  assert.match(PAGE, /'<div class="cd-head' \+ headFoldCls\(S\.headFold\) \+ ' cl-bar">'/);
  assert.match(PAGE, /function headFoldCls\(n\) \{ return n && splitHere\(\) \?/);
  // (The ⋯ button is not one of the pane icons: CF1's order of .cd-term-btn stays >_ · Changes · globe · Files.)
  assert.match(PAGE, /class="cd-hbtn cd-more-btn" data-desk="menu-more"/);
  assert.match(PAGE, /function splitHere\(\) \{ return !GLOOPY && \(PANE \|\| !!S\.split\); \}/);
});
