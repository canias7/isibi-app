/**
 * THE "/" AND "@" LISTS STAY INSIDE THE WINDOW (2026-12-05).
 *
 * Found live in the desktop app: a bare "/" in a local chat's box drew all 46 commands at full height (2066 px in an
 * 860 px window), so the page itself scrolled by 1415 px and the sidebar, the title bar and the chat went out of view.
 * The "@" list of files is drawn by the same rule and did the same in a folder with many files.
 *
 * Now the list is never taller than 45% of the window, nor than the room above the box; it scrolls inside itself; the
 * page behind it never scrolls; and the row picked with the arrow keys is kept in view inside the list (the reference
 * app's list is a short window of matches that moves with the selection).
 *
 *   SH1  the wiring is in the page and its styles; no vendor names
 *   SH2  "/" at 1280 x 860: bounded, scrolls inside, the page stays put, the picked row is in view all the way down,
 *        round to the top and back to the end; the wheel moves the list and not the page; a pick still works
 *   SH2b the box holding "! npm test" has nothing to scroll (it showed scrollbar arrows on Linux: a quarter pixel over)
 *   SH3  "@" with many files: the same
 *   SH4  a small window (640 x 520): the same, and the box stays on screen
 *   SH5  a chat with nothing in it yet, and the new-chat screen: the same
 *   SH6  screenshots for the owner (only with SLASH_SHOTS)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const SHOTS = process.env.SLASH_SHOTS || "", TAG = process.env.SLASH_TAG || "after";

test("SH1 the list's limit is in the styles, the page fits it to the room above the box and keeps the picked row in view; no vendor names", () => {
  assert.match(CSS, /\.cd-mention\[role="listbox"\] \{ max-height: min\(45vh, var\(--cd-list-room, 45vh\)\); overflow-y: auto; overscroll-behavior: contain; \}/);
  assert.match(PAGE, /function listFit\(root, top\) \{/);
  assert.match(PAGE, /listFit\(root, listTop\);/, "after every redraw");
  assert.doesNotMatch(PAGE.slice(PAGE.indexOf("function listFit("), PAGE.indexOf("function listFit(") + 1600), /scrollIntoView/, "the list is moved by its own scrollTop: the page is never asked to scroll");
  for (const [name, text] of [["coder.js", PAGE], ["coder.css", CSS], ["coder-dark.css", DARK]]) assert.equal(/Claude|Anthropic/.test(text), false, "no vendor names in " + name);
});

// ── In the browser ───────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = process.env.SLASH_PUB ? process.env.SLASH_PUB.replace(/\/?$/, "/") : new URL("../public/", import.meta.url).pathname;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/shop-front";
// A folder with many files, so the "@" list is long too.
const FILES = Array.from({ length: 60 }, (_, i) => "src/parts/part-" + String(i + 1).padStart(2, "0") + ".js");

/** The desktop app's side, as far as these checks need it: a local chat that is not running, and its folder's files. */
const bridge = () => `(() => { window.__calls = [];
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop-front', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'master', add: 0, del: 0, files: [] } };
      if (path === '/git/prstatus') return { status: 200, body: { ok: true, pr: null } };
      if (path === '/state') return { status: 200, body: Object.assign({ running: false, events: [], next: 0 }, /files=1/.test(q.path) ? { files: ${JSON.stringify(FILES)} } : {}) };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const chat = (id, title, events) => ({ meta: { id, name: "shop-front", repo: "", title, base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: events.length ? 2 : 0, at: Date.now(), status: "idle" }, events });
// One chat with a long talk in it (the box sits at the bottom), one with nothing yet (the box sits under the greeting).
const LONG = Array.from({ length: 14 }, (_, i) => [{ type: "user", text: "Question " + (i + 1) + " about the cart" }, { type: "done", text: "Answer " + (i + 1) + ": the cart total is worked out in cart.js, from the lines and the tax table." }]).flat();
const CHATS = [chat("local-shop1", "Fix the cart", LONG), chat("local-shop2", "A new one", [])];

async function site(browser, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      for (const c of CHATS) {
        const P = "/api/coder/projects/" + c.meta.id;
        if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: c.meta });
        if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (m === "GET" && u.pathname === P) return j({ project: c.meta, events: c.events, messages: [], queue: [] });
        if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      }
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: CHATS.map((c) => ({ id: c.meta.id, title: c.meta.title, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() })) },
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
  if (o.chat !== "") {
    await p.click('.gf-item[data-chat="' + (o.chat || "local-shop1") + '"]');
    await p.waitForFunction((want) => !!document.querySelector("#cdIn") && (!want || document.body.textContent.includes(want)), o.chat === "local-shop2" ? "What should we work on" : "Answer 14");
  }
  // (A small window: the chat is opened in the wide one, where the sidebar's row can be clicked, then the window is made small.)
  if (o.w) { await p.setViewportSize({ width: o.w, height: o.h }); await p.waitForFunction(([w, h]) => window.innerWidth === w && window.innerHeight === h && !!document.querySelector("#cdIn"), [o.w, o.h]); }
  return { p, errors, close: () => ctx.close() };
}

/** What is on screen: the list, its picked row, the box, and how far the page itself has scrolled. */
const look = (p) => p.evaluate(() => {
  const rect = (x) => { if (!x) return null; const r = x.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; };
  const l = document.querySelector('.cd-mention[role="listbox"]');
  const rows = l ? [...l.querySelectorAll(".cd-mention-i")] : [];
  const on = l ? l.querySelector(".cd-mention-i.on") : null;
  const de = document.documentElement, se = document.scrollingElement || de;
  // (Every box that can scroll up the tree from the list, the page included: none of them may have moved for the list.)
  const moved = []; for (let x = l && l.parentElement; x; x = x.parentElement) if (x.scrollTop && x.id !== "cdLog") moved.push((x.id || x.className || x.tagName) + ":" + x.scrollTop);
  return { rows: rows.length, at: rows.indexOf(on), list: rect(l), on: rect(on), top: l ? l.scrollTop : 0, inner: l ? l.scrollHeight : 0, client: l ? l.clientHeight : 0,
    box: rect(document.querySelector("#cdIn")), head: rect(document.querySelector(".cd > .cd-head")), win: window.innerHeight, page: se.scrollTop + window.scrollY, pageH: de.scrollHeight, moved,
    side: rect(document.querySelector("#cdSideNew")) };
});
/** Types into the box with real keys, and waits for the list to be drawn for it. */
const typeFor = async (p, text, rows) => {
  await p.click("#cdIn");
  await p.keyboard.type(text);
  await p.waitForFunction((n) => document.querySelectorAll('.cd-mention[role="listbox"] .cd-mention-i').length >= n && document.activeElement && document.activeElement.id === "cdIn", rows, { timeout: 15000 });
};
/** One arrow key, then waits for the pick to be on row `want` of a list that is on screen. */
const arrow = async (p, key, want) => {
  await p.keyboard.press(key);
  await p.waitForFunction((n) => { const l = document.querySelector('.cd-mention[role="listbox"]'); return !!l && [...l.querySelectorAll(".cd-mention-i")].indexOf(l.querySelector(".cd-mention-i.on")) === n; }, want, { timeout: 15000 });
};
/** The rules, for whatever is on screen now. */
function bounded(s, what) {
  assert.ok(s.list, what + ": the list is there");
  assert.ok(s.list.h <= s.win * 0.45 + 1, what + ": the list is at most 45% of the window (" + Math.round(s.list.h) + " of " + s.win + ")");
  assert.ok(s.list.top >= (s.head ? s.head.bottom : 0) - 1, what + ": the list starts under the title bar, on screen (top " + Math.round(s.list.top) + ")");
  assert.ok(s.list.bottom <= s.box.top + 1, what + ": the list is above the box");
  assert.equal(s.page, 0, what + ": the page has not scrolled");
  assert.deepEqual(s.moved, [], what + ": nothing around the list has scrolled");
  assert.ok(s.pageH <= s.win, what + ": the page is no taller than the window (" + s.pageH + ")");
  assert.ok(s.box.bottom <= s.win && s.box.top >= 0, what + ": the box is on screen");
  if (s.side) assert.ok(s.side.top >= 0, what + ": the sidebar is where it was");
}
const inView = (s, what) => assert.ok(s.on && s.on.top >= s.list.top - 1 && s.on.bottom <= s.list.bottom + 1, what + ": the picked row (" + s.at + ") is inside the list: row " + (s.on && Math.round(s.on.top)) + "-" + (s.on && Math.round(s.on.bottom)) + ", list " + Math.round(s.list.top) + "-" + Math.round(s.list.bottom));

/** Down to the end row by row, once more round to the top, and Up round to the end again: the pick is in view at each. */
async function walk(p, what, fits) {
  let s = await look(p);
  const n = s.rows;
  if (fits) assert.ok(s.inner <= s.client + 1, what + ": a list that fits is shown whole, with nothing to scroll");
  else assert.ok(s.inner > s.client + 40, what + ": the list is longer than its window, so it scrolls inside itself");
  assert.equal(s.at, 0); assert.equal(s.top, 0, what + ": it opens at its top");
  for (let i = 1; i < n; i++) { await arrow(p, "ArrowDown", i); s = await look(p); inView(s, what + ", down"); bounded(s, what + ", down to " + i); }
  if (!fits) assert.ok(s.top > 0 && Math.abs(s.top + s.client - s.inner) <= 2, what + ": at the last row the list has scrolled to its end");
  await arrow(p, "ArrowDown", 0); s = await look(p); inView(s, what + ", round to the top"); assert.equal(s.top, 0);
  await arrow(p, "ArrowUp", n - 1); s = await look(p); inView(s, what + ", up to the end"); bounded(s, what + ", up to the end");
  await arrow(p, "ArrowUp", n - 2); s = await look(p); inView(s, what + ", one up");
  return n;
}

test("SH2 \"/\" in a chat at 1280 x 860: the list is bounded and scrolls inside, the page stays put, the picked row stays in view to the end and back, the wheel moves the list only, and a pick still works", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await typeFor(p, "/", 30);
    let s = await look(p);
    assert.ok(s.rows >= 30, "the whole list of commands: " + s.rows);
    bounded(s, "a bare /");
    assert.ok(s.list.h >= 200, "and it is not squeezed either: " + Math.round(s.list.h));
    const n = await walk(p, "/");
    // The wheel over the list moves the list; at its end, the page does not take over.
    const r = await p.evaluate(() => { const l = document.querySelector('.cd-mention[role="listbox"]'); l.scrollTop = 0; const b = l.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await p.mouse.move(r.x, r.y);
    await p.mouse.wheel(0, 300);
    await p.waitForFunction(() => document.querySelector('.cd-mention[role="listbox"]').scrollTop > 100);
    await p.mouse.wheel(0, 20000);
    await p.waitForFunction(() => { const l = document.querySelector('.cd-mention[role="listbox"]'); return Math.abs(l.scrollTop + l.clientHeight - l.scrollHeight) <= 2; });
    await p.mouse.wheel(0, 2000);
    bounded(await look(p), "after the wheel");
    // A letter narrows it: short lists are as tall as their rows, and the pick is the first again.
    await p.keyboard.type("comp");
    await p.waitForFunction(() => document.querySelectorAll('.cd-mention[role="listbox"] .cd-mention-i').length === 1);
    s = await look(p);
    assert.equal(s.at, 0); assert.ok(s.list.h < 60, "one row is one row tall"); bounded(s, "/comp");
    // Tab still picks the row.
    await p.keyboard.press("Tab");
    assert.equal(await p.waitForFunction(() => { const i = document.querySelector("#cdIn"); return i && i.value === "/compact " ? i.value : false; }).then((h) => h.jsonValue()), "/compact ");
    assert.ok(n >= 30);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SH2b the box holding \"! npm test\" has nothing to scroll: its lines are whole pixels, so it is as tall as its text and as the plain box (no scrollbar arrows at its right edge)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    const box = () => p.evaluate(() => { const i = document.querySelector("#cdIn"), cs = getComputedStyle(i); return { h: i.getBoundingClientRect().height, line: parseFloat(cs.lineHeight), pad: parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), inner: i.scrollHeight, client: i.clientHeight }; });
    await p.click("#cdIn");
    await p.keyboard.type("npm test");
    await p.waitForFunction(() => document.querySelector("#cdForm").classList.contains("has-text"));
    const plain = await box();
    await p.fill("#cdIn", "");
    await p.click("#cdIn");
    await p.keyboard.type("! npm test");
    await p.waitForFunction(() => document.querySelector("#cdForm").classList.contains("is-shell") && document.querySelector("#cdIn").value === "! npm test");
    const shell = await box();
    assert.equal(shell.line, Math.round(shell.line), "a whole number of pixels a line: " + shell.line);
    assert.ok(shell.h >= shell.line + shell.pad, "the box is as tall as its line and padding: " + shell.h + " for " + (shell.line + shell.pad));
    assert.ok(shell.inner <= shell.client, "nothing to scroll");
    assert.equal(shell.h, plain.h, "and as tall as the plain box: no jump when ! is typed");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SH3 \"@\" in a folder with many files (its list is 8 files and 5 helper types at most): the same limit, the same scrolling, the page stays put, Enter picks the row", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    // (2026-12-14: the other open chat on this computer, "A new one", is listed after them, as its own group.)
    await typeFor(p, "look at @", 14);
    const s = await look(p);
    assert.equal(s.rows, 14, "8 files, the 5 helper types and the 1 other chat");
    bounded(s, "a bare @");
    await walk(p, "@");
    // Enter picks the row the arrows are on: round to the first again, a file.
    await arrow(p, "ArrowDown", 13); await arrow(p, "ArrowDown", 0);
    const want = await p.evaluate(() => document.querySelector(".cd-mention-i.on").dataset.file);
    await p.keyboard.press("Enter");
    assert.equal(await p.waitForFunction(() => { const i = document.querySelector("#cdIn"); return i && !document.querySelector(".cd-mention") && /@src/.test(i.value) ? i.value : false; }).then((h) => h.jsonValue()), "look at @" + want + " ");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SH4 a small window (640 x 520): both lists fit above the box, the page stays put, the picked row stays in view", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { w: 640, h: 520 });
    await typeFor(p, "/", 30);
    assert.ok((await look(p)).list.h >= 100, "a few rows still show");
    bounded(await look(p), "/ in a small window");
    await walk(p, "/ in a small window");
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector(".cd-mention"));
    await p.fill("#cdIn", "");
    await typeFor(p, "@", 13);
    bounded(await look(p), "@ in a small window");
    await walk(p, "@ in a small window");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SH5 a chat with nothing in it yet (the box under the greeting), and a very short window: the list takes the room there is and no more", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { chat: "local-shop2" });
    await typeFor(p, "/", 30);
    bounded(await look(p), "/ in an empty chat");
    await walk(p, "/ in an empty chat");
    // The window made very short while the list is open: the list gives way to the room there is (less than 45% of this
    // window), the box and the page stay.
    await p.setViewportSize({ width: 900, height: 340 });
    await p.waitForFunction(() => { const l = document.querySelector('.cd-mention[role="listbox"]'); return !!l && window.innerHeight === 340 && l.getBoundingClientRect().height < 149 && l.getBoundingClientRect().top >= 55 && document.documentElement.scrollHeight <= 340; });
    const s = await look(p);
    bounded(s, "/ in a 340 px window"); inView(s, "/ in a 340 px window");
    assert.ok(s.list.h < 340 * 0.45 - 4 && s.list.h >= 36, "held to the room there is: " + Math.round(s.list.h));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── The owner's screenshots (only with SLASH_SHOTS) ──────────────────────────────────────────────────────────────
test("SH6 screenshots, for the owner", { skip: !SHOTS ? "set SLASH_SHOTS to take them" : !chromium ? "playwright not installed" : false }, async () => {
  const browser = await chromium.launch();
  try {
    const shot = (p, name) => p.screenshot({ path: join(SHOTS, TAG + "-" + name + ".png") });
    const end = async (p) => { const n = await p.evaluate(() => document.querySelectorAll(".cd-mention-i").length); await arrow(p, "ArrowUp", n - 1); };
    { const { p, close } = await site(browser);
      await typeFor(p, "/", 30); await shot(p, "1-slash-1280x860");
      await end(p); await shot(p, "2-slash-last-row-picked");
      await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".cd-mention")); await p.fill("#cdIn", "");
      await typeFor(p, "look at @", 13); await shot(p, "3-at-files-1280x860");
      await p.fill("#cdIn", ""); await p.click("#cdIn"); await p.keyboard.type("! npm test"); await p.waitForFunction(() => document.querySelector("#cdForm").classList.contains("is-shell")); await shot(p, "6-bang-npm-test");
      await close(); }
    { const { p, close } = await site(browser, { chat: "local-shop2" }); await typeFor(p, "/", 30); await shot(p, "4-slash-empty-chat"); await close(); }
    { const { p, close } = await site(browser, { w: 640, h: 520 }); await typeFor(p, "/", 30); await shot(p, "5-slash-640x520");
      await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".cd-mention")); await p.fill("#cdIn", "");
      await typeFor(p, "@", 13); await shot(p, "7-at-files-640x520"); await close(); }
  } finally { await browser.close(); }
});
