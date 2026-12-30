// A MESSAGE FROM ANOTHER OF THE OWNER'S CHATS (the owner-approved look, 2026-12-14): on the right like the owner's own message,
// a light purple bubble, "<name> chat" above it (", · notice" for a notice), Coder's round logo where the owner's picture sits,
// the time under it; never the owner's letter or grey bubble. PEER_SHOT=<dir> saves light/dark, desktop/phone screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const bridge = () => `(() => {
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0];
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 2, at: Date.now(), status: "idle" };
const NOW = Date.now();
const EVENTS = [
  { type: "user", text: "Build the login API.", at: NOW - 600000 },
  { type: "done", text: "The login API is in place: POST /login takes username and password.", at: NOW - 590000 },
  { type: "chatmsg", from: "Website", ref: "local-w1", kind: "message", text: "I changed the login form to send email instead of username. Please update the API to match.", at: NOW - 120000 },
  { type: "done", text: "Updated the API to take email.", at: NOW - 100000 },
  { type: "chatmsg", from: "A chat with a very long name that keeps going and going well past the width of the chat column", ref: "local-w2", kind: "notice", text: "Chat finished its turn.", at: NOW - 60000 },
];

async function site(browser, { W = 1280, H = 800, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  if (dark) await ctx.addInitScript("try { localStorage.setItem('gf_theme', 'dark'); } catch (e) {}");
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: NOW }] },
        ["GET " + P]: { project: LOCALP, events: EVENTS, messages: [{ role: "user", content: "Build the login API." }, { role: "assistant", content: "Done." }], queue: [] },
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
  const open = async () => {
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    if (W < 700) { const t = p.locator(".gf-item[data-chat=\"local-hk1\"]"); await t.waitFor({ state: "attached", timeout: 15000 }); if (!(await t.isVisible())) await p.evaluate(() => document.querySelector('.gf-item[data-chat="local-hk1"]').click()); else await t.click(); }
    else await p.click('.gf-item[data-chat="local-hk1"]');
    await p.locator(".cd-peer").first().waitFor({ timeout: 15000 });
  };
  await open();
  return { p, ctx, errors, open };
}

const shot = async (p, n) => { if (process.env.PEER_SHOT) await p.screenshot({ path: join(process.env.PEER_SHOT, n) }); };
const facts = (p) => p.evaluate(() => [...document.querySelectorAll(".cd-thread .cd-peer")].map((row) => {
  const b = row.querySelector(".cd-peer-bubble").getBoundingClientRect(), col = row.closest(".cd-thread").getBoundingClientRect();
  const av = row.querySelector(".cd-peer-av"), ar = av && av.getBoundingClientRect(), from = row.querySelector(".cd-peer-from");
  return { from: from.textContent, title: from.getAttribute("title"), ellipsis: getComputedStyle(from.querySelector(".cd-peer-n")).textOverflow, clipped: from.querySelector(".cd-peer-n").scrollWidth > from.querySelector(".cd-peer-n").clientWidth,
    kindShown: from.querySelector(".cd-peer-k").getBoundingClientRect().right <= from.getBoundingClientRect().right + 1 && from.querySelector(".cd-peer-k").getBoundingClientRect().width > 0,
    fromColor: getComputedStyle(from).color, bg: getComputedStyle(row.querySelector(".cd-peer-bubble")).backgroundColor,
    rightGap: col.right - b.right, leftGap: b.left - col.left, logo: !!(av && av.querySelector("svg.cl-mark .cl-tile")), avW: ar ? ar.width : 0,
    avRight: ar ? col.right - ar.right : -1, avTopToBubble: ar ? Math.round(ar.top - b.top) : 99, letter: !!row.querySelector(".cd-uav, .gf-pav"),
    meta: (row.querySelector(".cd-meta-t") || {}).textContent || "", ownerBubble: row.querySelector(".cd-bubble:not(.cd-peer-bubble)") !== null,
    rowClass: row.className };
}));

test("PB1 a message from another chat sits on the right in a purple bubble with Coder's round logo, the chat's name above it, the time under it; a notice says so; it survives reload", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, open } = await site(browser);
    const check = async () => {
      const f = await facts(p);
      assert.equal(f.length, 2, "both the message and the notice are drawn");
      assert.equal(f[0].from, "Website");
      assert.match(f[1].from, /^A chat with a very long name .* · notice$/);
      assert.equal(f[1].ellipsis, "ellipsis"); assert.ok(f[1].clipped, "a long name is cut with an ellipsis on one line");
      assert.ok(f[1].kindShown, "\" · notice\" stays whole after the cut name");
      for (const x of f) {
        assert.equal(x.bg, "rgb(236, 232, 251)", "light purple #ece8fb");
        assert.equal(x.fromColor, "rgb(107, 107, 107)", "grey name line");
        assert.ok(x.rightGap < x.leftGap, "right-aligned");
        assert.ok(x.logo, "Coder's own logo"); assert.equal(x.avW, 30);
        assert.ok(x.avRight <= 1, "the logo sits at the right edge, where the owner's picture sits");
        assert.ok(x.avTopToBubble >= 3 && x.avTopToBubble <= 7, "the logo level with the bubble's first line, 2026-12-30 (" + x.avTopToBubble + ")");
        assert.ok(!x.letter, "never the owner's letter");
        assert.ok(!x.ownerBubble, "never the owner's grey bubble");
        assert.match(x.meta, /ago|Just now/); assert.doesNotMatch(x.meta, /✓/, "the time only");
      }
      // The owner's own message keeps its letter; the peer rows are not .cd-user (copy, rewind and counts don't see them).
      assert.equal(await p.locator(".cd-thread .cd-user .cd-uav").count(), 1);
      assert.equal(await p.locator(".cd-peer.cd-user").count(), 0);
      // The logo is round, as beside Coder's messages.
      assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".cd-peer-av .cl-tile")).rx), "50px");
      // Coder's answer after a message from another chat starts a turn: its logo on the left.
      assert.equal(await p.evaluate(() => { const r = document.querySelector(".cd-thread .cd-peer"); let n = r.nextElementSibling; return !!(n && n.classList.contains("cd-aav")); }), true);
    };
    await check();
    await shot(p, "light-desktop.png");
    await p.reload(); await open();
    await check();
    assert.deepEqual(errors, []);
    // The phone's width: 24px logo at the right edge.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(300);
    const f = await facts(p);
    for (const x of f) { assert.equal(x.avW, 24); assert.ok(x.avRight <= 1); assert.ok(x.rightGap < x.leftGap); }
    await p.locator(".cd-peer").first().scrollIntoViewIfNeeded();
    await shot(p, "light-phone.png");
  } finally { await browser.close(); }
});

test("PB2 dark theme: the bubble is a readable purple and the name line a light grey", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p } = await site(browser, { dark: true });
    assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), "dark");
    const f = await facts(p);
    assert.ok(f.length === 2);
    for (const x of f) { assert.equal(x.bg, "rgb(58, 52, 82)"); assert.equal(x.fromColor, "rgb(161, 161, 161)"); }
    await shot(p, "dark-desktop.png");
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
    await p.locator(".cd-peer").first().scrollIntoViewIfNeeded();
    await shot(p, "dark-phone.png");
  } finally { await browser.close(); }
});
