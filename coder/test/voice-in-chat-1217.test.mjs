// VOICE MODE'S MESSAGE IN THE CHAT (owner, 2026-12-17: "when the ai is done talking the ai talks to the chat ... remember how
// messaging another session works, that it shows the ai from both sides"): what the voice passes on shows like a message from
// another chat, named "Voice" with the voice's round badge, and Coder's answer under it. The talk itself stays in the bubble.
// The page in Chromium with the desktop app's bridge stubbed; no model or network call. VOICE_SHOT=<dir> saves screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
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
  // (What the voice passed on, after the person talked with it in the bubble: the voice's own words, as from "Voice".)
  { type: "chatmsg", from: "Voice", ref: "voice", chat: "", kind: "voice", text: "Please run the tests and tell me if anything fails.", at: NOW - 120000 },
  { type: "done", text: "All 12 tests pass. Nothing failed.", at: NOW - 100000 },
  // (A Voice chat item an earlier build saved: not shown.)
  { type: "voicechat", lines: [{ who: "you", text: "hey, how's it going" }], secs: 40, at: NOW - 90000 },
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


const shot = async (p, n) => { const d = process.env.VOICE_SHOT; if (d) { mkdirSync(d, { recursive: true }); await p.screenshot({ path: join(d, n) }); } };

test("VIC1 the voice's message shows as a message from Voice (purple bubble, the voice's badge, no link), Coder's answer under it; the talk is not in the chat", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, ctx, errors } = await site(browser, { dark });
      const f = await p.evaluate(() => [...document.querySelectorAll(".cd-thread .cd-peer")].map((row) => ({ from: row.querySelector(".cd-peer-from").textContent, text: row.querySelector(".cd-peer-bubble").textContent, badge: !!row.querySelector(".cd-peer-av-voice svg"), coderLogo: !!row.querySelector(".cd-peer-av svg.cl-mark"), link: !!row.querySelector("[data-peer-chat]"), next: (row.nextElementSibling && row.nextElementSibling.textContent) || "" })));
      assert.equal(f.length, 1);
      assert.deepEqual({ from: f[0].from, text: f[0].text, badge: f[0].badge, coderLogo: f[0].coderLogo, link: f[0].link }, { from: "Voice", text: "Please run the tests and tell me if anything fails.", badge: true, coderLogo: false, link: false });
      const thread = await p.evaluate(() => document.querySelector(".cd-thread").textContent);
      assert.match(thread, /All 12 tests pass\. Nothing failed\./, "Coder's answer, the other side");
      assert.doesNotMatch(thread, /hey, how's it going|Voice chat ·/, "the talk itself is not in the chat");
      assert.equal(await p.locator(".cd-user .cd-bubble", { hasText: "Please run the tests" }).count(), 0, "never the person's grey bubble");
      await p.locator(".cd-peer").first().scrollIntoViewIfNeeded();
      await shot(p, dark ? "voice-in-chat-dark.png" : "voice-in-chat.png");
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});
