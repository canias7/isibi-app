// THE BROWSER PANE STAYS WITH ITS CHAT (owner, 2026-12-17, desktop app 0.1.63 on a Mac: with the Browser pane open he went to
// Settings, Profile, and the pane's checkout page stayed drawn over it on the right: "where ever i went the page went with me").
// The pane's page is the app's own web view laid over the window, so the page has to tell it to hide. These tests stub the
// desktop bridge, draw the "web view" where paneBounds puts it (as the app does), and check that Settings, Pages, Schedule,
// Plugins, Memory, a window or a menu over the pane, the new-chat screen and another chat each send a hide, and that coming back
// to the chat with the pane open sends its place again. No model calls.
// PANEHIDE_SHOTS=<folder> saves screenshots; PANEHIDE_PUB=<folder> serves another copy of public/ (the before picture).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = process.env.PANEHIDE_PUB || new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PANEHIDE_SHOTS || "";
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, n) }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "c".repeat(32);
const A = "/Users/ana/shop", B = "/Users/ana/blog";

test("source: the place sent to the app checks what covers the pane, and any change to the page looks again", () => {
  const f = JS.slice(JS.indexOf("function deskBrowserCovered"), JS.indexOf("async function deskPreview"));
  assert.match(f, /if \(PAGE\.cur \|\| S\.phase !== 'chat'\) return true;/, "a page over the chat, or no chat");
  assert.match(f, /\[aria-modal="true"\]/, "an open window");
  assert.match(f, /document\.elementFromPoint\(x, y\)/, "something else where the pane's page is");
  assert.match(f, /new MutationObserver\(look\)/);
  assert.match(f, /const show = on && !deskBrowserCovered\(pane, r0\);/);
  assert.match(JS, /deskBrowserWatch\(\);\n    return pane;/, "watching starts with the pane");
  assert.doesNotMatch(f, /Claude|Anthropic/);
});

// The desktop bridge, with a stand-in for the app's web view: a box drawn on top of everything where paneBounds puts it.
const bridge = () => `(() => { const ok = async () => ({ ok: true }); window.__pb = [];
  const view = () => { let v = document.getElementById('fakeView'); if (!v && document.body) { v = document.createElement('div'); v.id = 'fakeView';
    v.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;background:#fff;border-top:3px solid #635bff;font:600 15px system-ui;color:#1a1a1a;padding:24px;box-sizing:border-box;display:none';
    v.innerHTML = '<div style="font-size:20px;margin-bottom:14px">Checkout</div><div style="color:#666;margin-bottom:18px">Pro plan, $20.00 / month</div><div style="border:1px solid #ddd;border-radius:6px;padding:12px;margin-bottom:10px">Card number</div><div style="border:1px solid #ddd;border-radius:6px;padding:12px;margin-bottom:18px">MM / YY &nbsp; CVC</div><div style="background:#635bff;color:#fff;border-radius:6px;padding:12px;text-align:center">Pay</div>';
    document.body.append(v); } return v; };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: ok, filesList: async () => ({ files: [], cut: false }), changes: async () => ({ ok: true, git: false, files: [] }),
      previewList: async () => ({ found: false, configurations: [], errors: [] }), paneNav: ok, paneClear: ok, onPreview: () => {}, onBrowser: () => {},
      paneBounds: async (o) => { window.__pb.push(o); const v = view(); if (v) { if (o.folder && o.width > 0) Object.assign(v.style, { display: 'block', left: o.x + 'px', top: o.y + 'px', width: o.width + 'px', height: o.height + 'px' }); else v.style.display = 'none'; }
        return { ok: true, url: o.folder ? 'https://pay.example.test/checkout' : '' }; },
      onTerm: () => () => {}, onTermDock: () => () => {}, termResize: ok, termInput: ok, termStop: ok, termStart: ok, termBuffer: async () => ({ ok: true, buffer: '' }) },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${A}', name: 'shop', trusted: true }, { path: '${B}', name: 'blog', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => null, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }), start: ok, stop: ok,
      call: async (q) => { if (q.path.startsWith('/state')) return { status: 200, body: { running: false, events: [], next: 0 } };
        if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } };
        return { status: 200, body: { ok: true } }; } } }; })();`;

const chat = (id, folder, title) => ({ id, name: folder.split("/").pop(), repo: "", title, base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder, mode: "default", turn: 1, at: Date.now(), status: "idle" });
const CHATS = [chat("local-ph1", A, "Pay for the plan"), chat("local-ph2", B, "Write a post")];

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });" + bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      for (const c of CHATS) {
        const P = "/api/coder/projects/" + c.id;
        if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (m === "GET" && u.pathname === P) return j({ project: c, events: [{ type: "user", text: c.title, at: 1 }, { type: "done", text: "Done.", at: 2 }], messages: [], queue: [] });
        if (u.pathname.startsWith(P + "/")) return j({ ok: true, project: c });
      }
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: CHATS }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const path = u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname;
    const file = join(PUB, path);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors };
}

const last = (p) => p.evaluate(() => window.__pb[window.__pb.length - 1] || null);
const shown = (p) => p.waitForFunction(() => { const o = window.__pb[window.__pb.length - 1]; return !!(o && o.folder && o.width > 0); }, null, { timeout: 5000 });
const hidden = (p) => p.waitForFunction(() => { const o = window.__pb[window.__pb.length - 1]; return !!(o && !o.folder); }, null, { timeout: 5000 });
const viewRect = (p) => p.$eval("#cdBrwView", (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });

async function openChatWithPane(p, id = "local-ph1") {
  await p.click('.gf-item[data-chat="' + id + '"]'); await p.waitForSelector("#cdBrBtn", { timeout: 15000 });
  await p.click("#cdBrBtn"); await p.waitForSelector("#cdBrowser:not([hidden])");
  await shown(p);
  const o = await last(p);
  assert.equal(o.folder, id === "local-ph1" ? A : B);
  assert.deepEqual([o.x, o.y, o.width, o.height].map(Math.round), await viewRect(p), "the place is the pane's page area");
  return o;
}

test("Settings, Pages, Schedule, Plugins and Memory hide the pane; back in the chat it shows in its place again", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    const first = await openChatWithPane(p);
    await shot(p, "pane-hide-1217-chat.png");
    const go = [
      ["Settings, Profile", () => p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "profile" }))), ".cd-set-page", ".cd-set-back"],
      ["Settings, General", () => p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" }))), ".cd-set-page", ".cd-set-back"],
      // (Permissions, its own page from the sidebar's More menu since 2026-12-17.)
      ["Permissions", async () => { await p.click("#cdSideMore"); await p.click('.gf-moremenu [data-side-more="permissions"]'); }, '.cd-page[data-page="permissions"]', ".cd-page-back"],
      ["Pages", () => p.click("#cdSidePages"), ".cd-page", ".cd-page-back"],
      ["Schedule", () => p.click("#cdSideSchedule"), ".cd-page", ".cd-page-back"],
      ["Plugins", () => p.click("#cdSidePlugins"), ".cd-page", ".cd-page-back"],
      ["Memory", () => p.click("#cdSideMemory"), ".cd-page", ".cd-page-back"],
    ];
    for (const [name, open, sel, back] of go) {
      const n = await p.evaluate(() => window.__pb.length);
      await open(); await p.waitForSelector(sel, { timeout: 5000 });
      await hidden(p);
      if (name === "Settings, Profile") await shot(p, "pane-hide-1217-after-settings.png");
      assert.ok(await p.evaluate((k) => window.__pb.length > k, n), name + ": a hide was sent");
      await p.click(back); await p.waitForFunction((s) => !document.querySelector(s), sel, { timeout: 5000 });
      await shown(p);
      const o = await last(p);
      assert.equal(o.folder, A, name + ": shown again for its folder");
      assert.deepEqual([o.x, o.y, o.width, o.height], [first.x, first.y, first.width, first.height], name + ": in the same place");
    }
    // A window over the pane (as the search dialog or What's new) and a menu over it hide it too, and it comes back after.
    await p.evaluate(() => { const d = document.createElement("div"); d.id = "tWin"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.style.cssText = "position:fixed;left:40%;top:40%;width:200px;height:100px;z-index:90;background:#fff"; document.body.append(d); });
    await hidden(p);
    await p.evaluate(() => document.getElementById("tWin").remove());
    await shown(p);
    const r = await viewRect(p);
    await p.evaluate(([x, y]) => { const d = document.createElement("div"); d.id = "tMenu"; d.style.cssText = "position:fixed;z-index:90;background:#fff;width:180px;height:220px;left:" + (x + 10) + "px;top:" + (y + 10) + "px"; document.body.append(d); }, r);
    await hidden(p);
    await p.evaluate(() => document.getElementById("tMenu").remove());
    await shown(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("the new-chat screen and another chat hide the pane", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await openChatWithPane(p);
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm", { timeout: 5000 });
    await hidden(p);
    assert.equal(await p.$eval("#fakeView", (v) => v.style.display), "none");
    await openChatWithPane(p);
    await p.click('.gf-item[data-chat="local-ph2"]');
    await p.waitForFunction(() => /Write a post/.test(document.body.textContent), null, { timeout: 5000 });
    await hidden(p);
    // Its own pane opens for its own folder, and back in the first chat that chat's folder is shown again.
    await p.click("#cdBrBtn"); await shown(p);
    assert.equal((await last(p)).folder, B);
    await openChatWithPane(p, "local-ph1");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
