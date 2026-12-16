// Nothing waits for GitHub any more (owner 2026-12-04, after Disconnect GitHub greyed the sidebar): signed in with GitHub
// NOT connected, every page a local user needs opens, nothing is greyed, and no "Connect GitHub" wall covers the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("NG1 the page never switches to the Connect GitHub wall on a refusal; Memory asks GitHub only when connected", () => {
  assert.equal(/S\.phase = 'connect'/.test(PAGE), false);
  // (Since 2026-12-16 the Memory page asks GitHub nothing at all: it lists folders on this computer. nocloudmem-1216.)
  const mem = PAGE.slice(PAGE.indexOf("async function showMemory()"), PAGE.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
  assert.doesNotMatch(mem, /\/github\/repos/);
  assert.equal(PAGE.includes("Connect GitHub first."), false);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/shop", mode: "default", turn: 1, at: Date.now(), status: "idle" };
const BRIDGE = `window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '/Users/ana/shop', label: '~/shop', name: 'shop', trusted: true }],
  choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
  signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), call: async () => ({ status: 200, body: { ok: true } }) } };`;
const WALL = /Connect your GitHub|Connect GitHub first|connect GitHub first/;

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      // GitHub disconnected: the Worker's real answers.
      if (u.pathname.startsWith("/api/coder/github/")) return j({ error: "connect GitHub first", connect: true }, 409);
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return j({ error: "lives on", local: true }, 409);
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/memory": { personal: "", personalRules: {}, memoryFiles: {} },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors };
}
const skip = { skip: !chromium && "playwright not installed" };
const noWall = async (p, what) => { await p.waitForTimeout(400); assert.equal(WALL.test(await p.textContent("body")), false, what + ": a Connect GitHub wall"); };

test("NG2 in the page, GitHub disconnected: sidebar active; New chat, a local chat, Pages, Schedule, Tools, Memory, Permission rules, Settings, Plugins, Connectors all open", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 });
    const greyed = await p.$$eval("[id^=cdSide]", (bs) => bs.filter((b) => b.disabled || b.getAttribute("aria-disabled") === "true").map((b) => b.id));
    assert.deepEqual(greyed, []);
    await noWall(p, "a local chat");
    if (process.env.NOGH_SHOT) await p.screenshot({ path: process.env.NOGH_SHOT });
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm", { timeout: 10000 }); await noWall(p, "New chat");
    for (const id of ["#cdSidePages", "#cdSideSchedule", "#cdSideTools", "#cdSideMemory", "#cdSideRules", "#cdSidePlugins", "#cdSideConnectors"]) {
      const b = await p.$(id); if (!b || !(await b.isVisible())) continue;
      await b.click(); await noWall(p, id);
      if (id === "#cdSideMemory") { const r = await p.$("#cdMemRepo"); if (r) { await r.click(); await noWall(p, "Memory's repository menu"); } }
      await p.keyboard.press("Escape");
    }
    await p.evaluate(() => { location.hash = "#settings"; }); await noWall(p, "Settings");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
