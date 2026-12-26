// CODER'S MINI WINDOW IS THE SAME SCREEN AS FULL SIZE, ONLY SMALLER (owner-approved fix, 2026-12-20: "at 50% should be the
// same screen that when is 100, but like a mini version of it"). The desktop app's Coder window zooms the page out (0.5 at
// its default 420 points, coder-window.js autoZoom), so the page is 768 to about 1100 CSS px wide. At 840 the chat's bar ran
// off the right ("Remote Control … Open in ▾" cut) and the page scrolled sideways. Inside the desktop app (html.gf-desktop)
// the page keeps its full-size arrangement at every width it gets: the same sidebar, the same bar items in the same places
// (the title gives way with "…" first), the same chat column and box, no sideways scroll. The website in a normal browser
// keeps its narrow and phone layouts.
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
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8") + readFileSync(new URL("../public/app.css", import.meta.url), "utf8");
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

async function site({ W = 1400, H = 820, extra = "", desktop = true, scale = 1 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: scale });
  await ctx.addInitScript(() => { window.gfRemoteShown = true; }); // (Remote Control is parked since 2026-12-24: shown here, for its own tests)
  if (desktop) await ctx.addInitScript(BRIDGE);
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
  // (The website at a phone's width opens on New chat, its round button for the menu. A wait that fails closes the browser: left open, it kept
  // this file from ending until its time limit.)
  try { await p.waitForSelector(!desktop && W <= 760 ? "#cdMenu" : "#cdSideNew:not([disabled])", { timeout: 15000 }); } catch (e) { await browser.close(); throw e; }
  if (!desktop) { await p.waitForTimeout(400); return { browser, p, errors }; }
  await p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === "local-a"; }, null, { timeout: 15000 });
  await p.waitForSelector("#cdIn");
  return { browser, p, errors };
}

const LONG = "Create a file called notes.txt that contains the text buy milk and then read it back to me";
TITLES["local-a"] = LONG;
/** What the page shows at this width: sideways overflow, the sidebar, the bar's visible items and whether each is whole. */
const layout = (p) => p.evaluate(() => {
  const W = window.innerWidth, vis = (el) => !!el && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden" && el.getBoundingClientRect().width > 0;
  const hd = document.querySelector("#gfApp .cd > .cd-head");
  const items = [...hd.querySelectorAll("button, a, .cd-title-bar, .cd-rc-sw-wrap")].filter(vis).filter((el) => !el.closest(".cd-head-min"));
  const name = (el) => el.id || (el.getAttribute("aria-label") || "") || el.className.toString().split(" ")[0];
  const side = document.getElementById("gfSideWrap") || document.querySelector(".gf-sidewrap");
  const title = document.getElementById("cdTitleBar"), oi = document.getElementById("cdOpenIn");
  const comp = document.querySelector("#gfApp .cd-composewrap"), log = document.querySelector("#gfApp .cd-log");
  return {
    W, scrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth,
    desktop: document.documentElement.classList.contains("gf-desktop"),
    side: vis(side) ? Math.round(side.getBoundingClientRect().width) : 0,
    menuBtn: [...document.querySelectorAll(".cd-menu")].some(vis), headMin: [...document.querySelectorAll(".cd-head-min")].some(vis),
    items: items.map(name),
    outside: items.filter((el) => { const b = el.getBoundingClientRect(); return b.left < -0.5 || b.right > W + 0.5; }).map(name),
    headOver: hd.scrollWidth - hd.clientWidth, headOneRow: (() => { const m = [...hd.children].filter(vis).map((k) => { const b = k.getBoundingClientRect(); return (b.top + b.bottom) / 2; }); return Math.max(...m) - Math.min(...m) < 4; })(),
    titleCut: title ? title.scrollWidth > title.clientWidth : null, titleEll: title ? getComputedStyle(title).textOverflow : "",
    openIn: oi && vis(oi) ? (() => { const b = oi.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), cut: oi.scrollWidth - oi.clientWidth }; })() : null,
    compose: comp && vis(comp) ? (() => { const b = comp.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; })() : null,
    log: log ? (() => { const b = log.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; })() : null,
  };
});
const REMOTE = `(() => { if (window.top !== window || !window.gofartherDesktop) return; window.gofartherDesktop.remote = { settings: async () => ({ never: false }), list: async () => [],
  save: async () => ({ ok: true }), sync: async () => ({ ok: true }), connect: async () => ({ ok: true }), disconnect: async () => ({ ok: true }) }; })();`;
const WIDTHS = [768, 840, 1013, 1440];
const MINI = process.env.MINI_SHOTS || ""; // (a folder for the pictures, MW5)

test("MW1 in the desktop app's Coder window, 768 to 1440 px wide: the full-size screen at every width, nothing cut, no sideways scroll", skip, async () => {
  const seen = {};
  for (const W of WIDTHS) {
    const { browser, p, errors } = await site({ W, H: 800, extra: REMOTE });
    try {
      await p.waitForSelector("#cdOpenIn");
      const L = await layout(p);
      const at = W + ": " + JSON.stringify(L);
      assert.ok(L.desktop, "the desktop app's flag is on");
      assert.ok(L.scrollW <= W && L.bodyScrollW <= W, "no sideways scroll at " + at);
      assert.equal(L.side, 276, "the full-size sidebar at " + at);
      assert.equal(L.menuBtn, false, "no ☰ at " + W);
      assert.equal(L.headMin, false, "no phone bar at " + W);
      assert.ok(L.headOneRow && L.headOver <= 0, "the bar is one line, nothing runs past it at " + at);
      assert.deepEqual(L.outside, [], "every item of the bar inside the window at " + at);
      assert.ok(L.openIn && L.openIn.r <= W && L.openIn.cut <= 0, "Open in ▾ whole at " + at);
      assert.ok(L.compose && L.compose.l >= 276 && L.compose.r <= W, "the box in the chat column at " + at);
      assert.equal(L.titleEll, "ellipsis");
      if (W < 1013) assert.ok(L.titleCut, "the long name gives way first (…) at " + W);
      seen[W] = L.items;
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
  for (const W of WIDTHS) assert.deepEqual(seen[W], seen[1440], "the same bar items at " + W + " as at full size");
  assert.ok(seen[1440].includes("cdRcToggle") && seen[1440].includes("cdOpenIn") && seen[1440].includes("cdTitleBar"));
});

test("MW2 the new-chat screen in the desktop app at 768: the sidebar, no ☰, no sideways scroll", skip, async () => {
  const { browser, p, errors } = await site({ W: 768, H: 800, extra: REMOTE });
  try {
    await p.click("#cdSideNew");
    await p.waitForFunction(() => window.CoderView._state.phase !== "chat");
    await p.waitForTimeout(200);
    const L = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, W: innerWidth, side: document.getElementById("gfSideWrap").getBoundingClientRect().width, sideX: document.getElementById("gfSideWrap").getBoundingClientRect().left,
      menu: [...document.querySelectorAll("#gfApp :is(.cd-menu, #cdMenu)")].some((m) => getComputedStyle(m).display !== "none" && m.getBoundingClientRect().width > 0) }));
    assert.ok(L.sw <= L.W, JSON.stringify(L));
    assert.equal(L.side, 276); assert.equal(L.sideX, 0); assert.equal(L.menu, false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("MW3 the website in a normal browser keeps its own layouts: the phone's at 375 (ready to type; the menu fills it, a chat covers the menu and its button leads back), the same left side as on a wide one at 768", skip, async () => {
  for (const W of [375, 768, 900]) {
    const { browser, p } = await site({ W, H: 760, desktop: false });
    try {
      const look = () => p.evaluate(() => { const s = document.getElementById("gfSideWrap"), cs = getComputedStyle(s), r = s.getBoundingClientRect();
        return { shown: cs.visibility === "visible" && r.right > 0, desktop: document.documentElement.classList.contains("gf-desktop"), pos: cs.position, dir: cs.flexDirection, right: r.right, w: Math.round(r.width), sw: document.documentElement.scrollWidth,
          menu: [...document.querySelectorAll("#gfApp :is(.cd-menu, #cdMenu)")].some((m) => getComputedStyle(m).display !== "none" && m.getBoundingClientRect().width > 0) }; });
      let L = await look();
      const at = W + ": " + JSON.stringify(L);
      assert.equal(L.desktop, false);
      if (W === 375) {
        assert.equal(L.pos, "fixed", at); assert.ok(!L.shown && L.menu && L.sw <= 375, "ready to type, " + at);
        await p.click("#gfApp #cdMenu"); await p.waitForTimeout(500); L = await look(); assert.ok(L.shown && L.w === 375 && L.sw <= 375, "the list fills the screen, " + JSON.stringify(L));
        await p.click("#phAdd"); await p.waitForTimeout(500); L = await look();
        assert.ok(!L.shown && L.menu && L.sw <= 375, "a chat covers it, with its button, " + JSON.stringify(L));
        await p.click("#gfApp #cdMenu"); await p.waitForTimeout(500); L = await look();
        assert.ok(L.shown && L.w === 375, "its button leads back, " + JSON.stringify(L));
      }
      else if (W === 768) { assert.notEqual(L.pos, "fixed"); assert.equal(L.dir, "column", "one left side, " + at); assert.equal(L.w, 276); assert.equal(L.menu, false); }
      else { assert.equal(L.dir, "column"); assert.equal(L.w, 276); assert.equal(L.menu, false); }
    } finally { await browser.close(); }
  }
});

test("MW4 the rules: only the desktop app's window keeps the desktop arrangement; never a split-view pane", () => {
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8"), app = readFileSync(new URL("../public/app.css", import.meta.url), "utf8");
  assert.match(app, /^\.gf-sidewrap \{[^}]*flex-direction: column;[^}]*width: 276px;/m, "one left side, the same in every window (2026-12-25)");
  // (From 761 px only: narrower is the person's own zoom, Ctrl +, and keeps the phone's layout as before.)
  for (const m of css.match(/@media[^{]*\{\n  \.gf-desktop/g) || []) assert.match(m, /@media \(min-width: 761px\)/, m);
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").match(/\.gf-desktop[^{,]*/g) || []) assert.match(m, /^\.gf-desktop:not\(\.gf-pane\) /, m);
});

if (process.env.MINI_SHOTS) {
  test("MW5 pictures: the page at 840 scaled into the 420x400 window, beside the 1440 full view scaled to the same width", skip, async () => {
    mkdirSync(MINI, { recursive: true });
    const shots = {};
    for (const [W, H] of [[840, 800], [1440, 1371]]) {
      const { browser, p } = await site({ W, H, extra: REMOTE });
      try { await p.waitForSelector("#cdOpenIn"); await p.waitForTimeout(300); shots[W] = (await p.screenshot()).toString("base64"); } finally { await browser.close(); }
    }
    const b = await chromium.launch();
    try {
      const p = await b.newPage({ viewport: { width: 420 * 2 + 30, height: 400 + 40 }, deviceScaleFactor: 1 });
      await p.setContent(`<body style="margin:0;background:#2a2d33;font:12px sans-serif;color:#ddd;display:flex;gap:30px;padding:0"><div><div style="height:20px">mini: 840 px page in the 420x400 window (50%)</div><img style="width:420px;height:400px;display:block" src="data:image/png;base64,${shots[840]}"></div><div><div style="height:20px">full: 1440 px page, scaled to the same width</div><img style="width:420px;display:block" src="data:image/png;base64,${shots[1440]}"></div></body>`);
      await p.screenshot({ path: join(MINI, "mini-840-vs-full-1440.png") });
      const q = await b.newPage({ viewport: { width: 420, height: 400 }, deviceScaleFactor: 1 });
      await q.setContent(`<body style="margin:0"><img style="width:420px;height:400px;display:block" src="data:image/png;base64,${shots[840]}"></body>`);
      await q.screenshot({ path: join(MINI, "mini-840-in-420x400.png") });
    } finally { await b.close(); }
  });
}
