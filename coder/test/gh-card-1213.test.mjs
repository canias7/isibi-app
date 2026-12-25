// (Since 2026-12-24 in a new CLOUD chat only: a chat on this computer has no GitHub picker.)
// THE CONNECT GITHUB CARD ON THE NEW-CHAT PAGE (owner, 2026-12-13): with GitHub not connected and "GitHub repository" chosen,
// a white card (GitHub mark, "Connect your GitHub account", a grey line, a black Connect GitHub button) takes the greyed row's place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const SHOTS = process.env.GHCARD_SHOTS || "";

test("GK1 the card's markup, text and click", () => {
  assert.match(PAGE, /<div class="cd-nl-ghcard" id="cdNlGhCard" data-nl-ghoff>' \+ ICON\.gh \+ '<div class="cd-nl-ghcard-txt"><b>Connect your GitHub account<\/b><span>Then pick any of your repositories to work on\.<\/span><\/div><button type="button" class="cd-nl-ghcard-btn" id="cdNlGhOff" data-nl-ghoff>Connect GitHub<\/button><\/div>/);
  assert.match(PAGE, /on\('\[data-nl-ghoff\]', 'click', \(e\) => \{ e\.stopPropagation\(\); S\.nlMenu = ''; connectGithub\(\); \}\);/);
  assert.equal(PAGE.includes("Connect GitHub to pick a repository"), false);
});

test("GK2 the card's look, light and dark", () => {
  assert.match(CSS, /\.cd-nl-ghcard \{[^}]*padding: 12px 14px[^}]*border: 1px solid #e9e9e9; border-radius: 12px/);
  assert.match(CSS, /\.cd-nl-ghcard > svg \{[^}]*width: 22px; height: 22px/);
  assert.match(CSS, /\.cd-nl-ghcard-txt span \{ font: 13px/);
  assert.match(CSS, /\.cd-nl-ghcard-btn \{[^}]*background: #151515; color: #fff; font: 700 13px/);
  assert.match(DARK, /\.cd-nl-ghcard \{ background: #262626/);
  assert.match(DARK, /\.cd-nl-ghcard-btn \{ background: #e4e4e4/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const DESK = "window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '0123456789abcdef0123456789abcdef', platform: 'linux', signedIn: true }), recent: async () => [], clone: async (r) => ({ path: '/home/ana/.coder/repos/' + r.replace('/', '__') }), choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), call: async () => ({ status: 200, body: { ok: true } }) } };";

async function site(browser, st, { width = 1280, height = 820, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: "block" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.addInitScript(DESK);
  await ctx.addInitScript(() => { try { localStorage.setItem("gf_runs_on", '{"coder":"cloud"}'); } catch (e) {} });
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
      if (u.pathname === "/api/coder/projects") return j({ projects: [], cloud: true });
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

async function open(browser, st, opt) {
  const r = await site(browser, st, opt);
  await r.p.$eval("#cdSideNew", (b) => b.click());
  await r.p.waitForSelector("#cdNlForm", { timeout: 10000 });
  await r.p.waitForSelector("#cdNlGhCard #cdNlGhOff");
  return r;
}

test("GK3 browser: not connected shows the card; its text; the button starts the GitHub sign-in", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { connected: false, started: 0 };
    const { p, errors } = await open(browser, st);
    assert.equal((await p.textContent("#cdNlGhCard b")).trim(), "Connect your GitHub account");
    assert.equal((await p.textContent("#cdNlGhCard .cd-nl-ghcard-txt span")).trim(), "Then pick any of your repositories to work on.");
    assert.equal((await p.textContent("#cdNlGhOff")).trim(), "Connect GitHub");
    const w = await p.evaluate(() => [document.querySelector("#cdNlGhCard").getBoundingClientRect().width, document.querySelector(".cd-nl-ptabs").getBoundingClientRect().width]);
    assert.ok(Math.abs(w[0] - w[1]) < 1, "same width as the tabs: " + w);
    assert.equal(await p.$("[data-cl-repo]"), null);
    await Promise.all([p.waitForURL(/github=connected|\/$/, { timeout: 10000 }), p.click("#cdNlGhOff")]);
    assert.equal(st.started, 1, "one sign-in, not two");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GK4 browser: a click on the card itself starts the sign-in too", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { connected: false, started: 0 };
    const { p, errors } = await open(browser, st);
    await Promise.all([p.waitForURL(/github=connected|\/$/, { timeout: 10000 }), p.click("#cdNlGhCard b")]);
    assert.equal(st.started, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GK5 browser: phone width, the text wraps, the button stays, no sideways scroll; light and dark", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of [false, true]) for (const [width, height, name] of [[1280, 820, "desktop"], [390, 844, "phone"]]) {
      const st = { connected: false, started: 0 };
      const { p, errors } = await open(browser, st, { width, height, dark });
      const m = await p.evaluate(() => {
        const c = document.querySelector("#cdNlGhCard").getBoundingClientRect(), b = document.querySelector("#cdNlGhOff").getBoundingClientRect();
        return { sw: document.documentElement.scrollWidth, vw: window.innerWidth, cr: c.right, br: b.right, bw: b.width };
      });
      assert.ok(m.sw <= m.vw, "no sideways scroll at " + width + ": " + JSON.stringify(m));
      assert.ok(m.br <= m.cr && m.bw > 80, "the button stays inside the card: " + JSON.stringify(m));
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, name + "-" + (dark ? "dark" : "light") + ".png") }); }
      assert.deepEqual(errors, []);
      await p.context().close();
    }
  } finally { await browser.close(); }
});
