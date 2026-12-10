// CONNECT GITHUB, BACK IN SETTINGS (live test, 2026-12-10): the local repository picker said "Connect GitHub in Settings",
// and Settings had no way to. Settings now has a GitHub row (Connect GitHub, or the account and Disconnect), and the
// picker's message is a button that starts the same sign-in (GET /github/start, the server's GitHub App flow). In the
// desktop app GitHub's sign-in pages stay in the window (desktop/links.js), so the return lands back in the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");

test("GC1 the page's code: one connectGithub (GET /github/start, then GitHub in this window); Settings and the picker use it", () => {
  assert.match(PAGE, /async function connectGithub\(\) \{\s*const r = await call\('\/github\/start'\);\s*if \(r\.status === 200 && r\.data && r\.data\.url\) \{ location\.href = r\.data\.url;/);
  assert.match(PAGE, /id="cdSetGhOn">Connect GitHub<\/button>/);
  assert.match(PAGE, /id="cdSetGhOff">Disconnect<\/button>/);
  assert.match(PAGE, /id="cdNlGhConnect" data-gh-connect><span>Connect GitHub<\/span>/);
  assert.equal(PAGE.includes("Connect GitHub in Settings"), false);
  assert.match(PAGE, /on\('#cdNlGhConnect', 'click', \(e\) => \{ e\.stopPropagation\(\); S\.nlMenu = ''; connectGithub\(\); \}\);/);
  // The server's start and return are the ones the old cloud picker used, unchanged.
  assert.match(ROUTES, /what === "start" && request\.method === "GET"/);
  assert.match(ROUTES, /return Response\.redirect\(back \+ "\?github=connected", 302\);/);
  // The Disconnect ask no longer says it can't be connected again.
  assert.doesNotMatch(PAGE, /can\\'t be connected again from here/);
});

test("GC2 desktop app: GitHub's sign-in, authorize and install pages stay in the window; the return comes back to the app", () => {
  const { isInsideApp } = require("../desktop/links.js");
  for (const u of ["https://github.com/login/oauth/authorize?client_id=x&state=y", "https://github.com/login?return_to=%2Flogin%2Foauth%2Fauthorize", "https://github.com/sessions/two-factor/app", "https://github.com/session", "https://github.com/apps/gofarther-coder/installations/new", "https://gofarther.dev/?github=connected"])
    assert.equal(isInsideApp(u), true, u);
  for (const u of ["https://github.com/ana/shop", "https://example.com/"]) assert.equal(isInsideApp(u), false, u);
});

// ── In the browser ──
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const DESK = "window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '0123456789abcdef0123456789abcdef', platform: 'linux', signedIn: true }), recent: async () => [], clone: async (r) => ({ path: '/home/ana/.coder/repos/' + r.replace('/', '__') }), choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), call: async () => ({ status: 200, body: { ok: true } }) } };";

async function site(browser, st) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block" });
  await ctx.addInitScript(DESK);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github/start") { st.started++; return j({ ok: true, url: "https://gofarther.test/?github=connected" }); }
      if (m === "POST" && u.pathname === "/api/coder/github/disconnect") { st.connected = false; return j({ ok: true }); }
      if (u.pathname === "/api/coder/github") return j(st.connected ? { ok: true, connected: true, login: "ana" } : { ok: true, connected: false });
      if (u.pathname === "/api/coder/github/repos") return j({ repos: [{ repo: "ana/shop" }] });
      if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
      return j({});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors };
}
const openSettings = async (p) => { await p.click("#gfGear"); await p.click("#gfSettings"); await p.waitForSelector(".cd-settings #cdSetGh", { timeout: 10000 }); };

test("GC3 browser: Settings' Connect GitHub starts the sign-in and comes back connected, as ana, with Disconnect", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { connected: false, started: 0 };
    const { p, errors } = await site(browser, st);
    await openSettings(p);
    assert.match(await p.textContent("#cdSetGh"), /Not connected/);
    st.connected = true; // GitHub's return: the server has the connection now.
    await Promise.all([p.waitForURL(/github=connected|\/$/, { timeout: 10000 }), p.click("#cdSetGhOn")]);
    assert.equal(st.started, 1);
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await openSettings(p);
    assert.equal(await p.textContent("#cdSetGhLogin"), "ana");
    await p.click("#cdSetGhOff");
    await p.click(".cd-sure:not(.cd-settings) .cd-sure-yes, .cd-sure-box:not(.cd-settings) .cd-sure-yes");
    for (let i = 0; i < 100 && st.connected; i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(st.connected, false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GC4 browser: the local repository picker, not connected, offers a Connect GitHub button that starts the sign-in", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { connected: false, started: 0 };
    const { p, errors } = await site(browser, st);
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlForm", { timeout: 10000 });
    await p.click("#cdNlFolder");
    await p.click("#cdNlGithub");
    await p.waitForSelector("#cdNlGhConnect");
    await Promise.all([p.waitForURL(/github=connected|\/$/, { timeout: 10000 }), p.click("#cdNlGhConnect")]);
    assert.equal(st.started, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
