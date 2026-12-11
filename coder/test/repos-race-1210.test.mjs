// GITHUB'S STATUS NOT YET KNOWN IS NEVER "CONNECT GITHUB" (live bug, 2026-12-10: in the desktop app, ~40 s after start with
// a restored chat open, Repositories said "Connect GitHub to see your repositories" although GitHub was connected; a reload
// fixed it). Repositories, Settings' GitHub row and the new-chat picker now ask GET /github themselves when the status is
// unknown or old, show "Loading…" meanwhile, and after a failed ask a "Try again" line, never Connect GitHub.
// (Fake /github: the first `slow` asks (default 1: the startup one) wait `delay` ms; later asks fail while `fail` is set.)
// REPOSRACE_SHOT=<folder> saves 2x screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("RR1 the code: one shared GitHub ask; Repositories, Settings and the picker wait for it", () => {
  assert.match(PAGE, /function ghEnsure\(force\)/);
  assert.match(PAGE, /S\.github = g\.data; S\.ghAt = Date\.now\(\)/);
  const repos = PAGE.slice(PAGE.indexOf("  async function showRepos() {"), PAGE.indexOf("  // A REPOSITORY'S NAME"));
  assert.ok(repos.indexOf("if (!ghKnown())") < repos.indexOf("if (!gh.connected)"));
  assert.match(PAGE, /!ghKnown\(\) \? '<div class="cd-set-row" id="cdSetGh">'/);
  assert.match(PAGE, /: !ghKnown\(\) \? \(nlAskGh\(\)/);
  assert.match(PAGE, /if \(ghStale\(\)\) \{ await ghEnsure\(\); draw\(\); \}/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.REPOSRACE_SHOT || "";
const shot = async (p, name) => { if (!SHOT) return; mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: join(SHOT, "reposrace-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const DESK = "window.__clones = []; window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '0123456789abcdef0123456789abcdef', platform: 'linux', signedIn: true }), recent: async () => [], clone: async (r) => { window.__clones.push(r); return { path: '/home/ana/.coder/repos/' + r.replace('/', '__') }; }, choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), call: async () => ({ status: 200, body: { ok: true } }) } };";

async function site(browser, st, { desktop = true, path = "/" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  if (desktop) await ctx.addInitScript(DESK);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github/start") { st.started++; return j({ ok: true, url: "https://gofarther.test/?github=connected" }); }
      if (m === "POST" && u.pathname === "/api/coder/github/disconnect") { st.connected = false; return j({ ok: true }); }
      if (u.pathname === "/api/coder/github") { const n = ++st.asks; if (st.delay && n <= (st.slow || 1)) await new Promise((r) => setTimeout(r, st.delay)); if (st.fail && n > 1) return j({ error: "down" }, 500); return j(st.connected ? { ok: true, connected: true, login: "ana" } : { ok: true, connected: false }); }
      if (u.pathname === "/api/coder/github/repos") return j({ repos: [{ repo: "ana/shop" }, { repo: "ana/blog", private: true }], install: "https://github.com/apps/gofarther-coder/installations/new" });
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
  await p.goto("https://gofarther.test" + path, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew", { timeout: 15000 });
  return { p, errors };
}
const withBrowser = async (fn) => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };
const noConnect = (p, sel) => p.evaluate((s) => { window.__sawConnect = false; const o = new MutationObserver(() => { if (document.querySelector(s)) window.__sawConnect = true; }); o.observe(document.body, { childList: true, subtree: true }); }, sel);

test("RR2 browser: Repositories opened while GET /github is slow shows Loading…, never Connect GitHub, then the list", skip, () => withBrowser(async (browser) => {
  const st = { connected: true, started: 0, asks: 0, delay: 2500, slow: 2 };
  const { p, errors } = await site(browser, st);
  await noConnect(p, "#cdRpConnect");
  await p.click("#cdSideRepos");
  await p.waitForSelector("#cdRpGhWait", { timeout: 5000 });
  assert.equal(await p.$("#cdRpConnect"), null);
  await shot(p, "loading");
  await p.waitForSelector('[data-rp-repo="ana/shop"]', { timeout: 15000 });
  assert.match(await p.textContent(".cd-repos-page"), /Signed in as ana\./);
  assert.equal(await p.evaluate(() => window.__sawConnect), false, "Connect GitHub never shown");
  assert.deepEqual(errors, []);
}));

test("RR3 browser: GET /github failing shows a Try again line, not Connect GitHub; Try again lists the repositories", skip, () => withBrowser(async (browser) => {
  const st = { connected: true, started: 0, asks: 0, delay: 30000, fail: true };
  const { p, errors } = await site(browser, st);
  await p.click("#cdSideRepos");
  await p.waitForSelector("#cdRpGhFail", { timeout: 10000 });
  assert.equal(await p.$("#cdRpConnect"), null);
  assert.match(await p.textContent("#cdRpGhFail"), /could not be checked/);
  await shot(p, "failed");
  st.fail = false;
  await p.click("#cdRpGhRetry");
  await p.waitForSelector('[data-rp-repo="ana/shop"]', { timeout: 10000 });
  assert.equal(await p.$("#cdRpConnect"), null);
  assert.deepEqual(errors, []);
}));

test("RR4 browser: Settings' GitHub row waits for the status (no Not connected), then shows Connected as ana", skip, () => withBrowser(async (browser) => {
  const st = { connected: true, started: 0, asks: 0, delay: 30000, fail: true };
  const { p } = await site(browser, st);
  await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "github" })));
  await p.waitForSelector("#cdSetGhFail", { timeout: 10000 });
  assert.equal(await p.$("#cdSetGhOn"), null);
  st.fail = false;
  await p.click("#cdSetGhRetry");
  // (Connected: Settings shows only Code review and Auto-fix per repository, 2026-12-11.)
  await p.waitForSelector("#cdSetRv", { timeout: 10000 });
  assert.equal(await p.$("#cdSetGh"), null);
  assert.equal(await p.$("#cdSetGhOn"), null);
}));
