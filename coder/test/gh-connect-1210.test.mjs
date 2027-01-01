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
  assert.match(PAGE, /const ghStart = async \(page\) => \{ const r = await call\('\/github\/start'\)\.catch\(\(\) => null\); if \(r && r\.status === 200 && r\.data && r\.data\.url\) \{ ghFrom\(page === true\); outSignIn\(r\.data\.url\); return \{ status: 200 \}; \}/);
  assert.match(PAGE, /const r = await ghStart\(\); if \(r\.status === 200\) return true;/);
  // (In the phone app a sign-in opens in the phone's own browser sheet, 2026-12-24; everywhere else in this window.)
  assert.match(PAGE, /const outSignIn = \(url\) => \{ if \(window\.SigninAgain\) window\.SigninAgain\.forget\(\); if \(window\.gfPhone\) window\.gfPhone\.signIn\(url\); else window\.location\.href = url; \};/);
  // (Settings' Connect and Disconnect moved to the Connectors page: owner, 2026-12-11, gh-ui-1211.)
  assert.ok(!/id="cdSetGhOn"/.test(PAGE) && !/id="cdSetGhOff"/.test(PAGE));
  // (GitHub's row on the Connectors page starts it too, 2026-12-27; and it comes back there, 2027-01-01.)
  assert.match(readFileSync(new URL("../public/coder-connectors.js", import.meta.url), "utf8"), /sign: async \(\) => \{ if \(last\) return gh\.connect\(\);/); assert.match(PAGE, /connect: \(\) => ghStart\(true\)/);
  // (The picker's Connect GitHub is gone, owner 2026-12-11: its greyed repository option starts the sign-in.)
  assert.equal(PAGE.includes('id="cdNlGhConnect"'), false);
  assert.match(PAGE, /id="cdNlGhOff" data-nl-ghoff>Connect GitHub</);
  assert.equal(PAGE.includes("Connect GitHub in Settings"), false);
  assert.match(PAGE, /on\('\[data-nl-ghoff\]', 'click', \(e\) => \{ e\.stopPropagation\(\); S\.nlMenu = ''; connectGithub\(\); \}\);/);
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
  await ctx.addInitScript(() => { try { localStorage.setItem("gf_runs_on", '{"coder":"cloud"}'); } catch (e) {} });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github/start") { st.started++; return j({ ok: true, url: "https://gofarther.test/?github=connected" }); }
      if (m === "POST" && u.pathname === "/api/coder/github/disconnect") { st.connected = false; return j({ ok: true }); }
      if (u.pathname === "/api/coder/connectors") return j({ connectors: [], catalog: [] });
      if (u.pathname === "/api/coder/github") return j(st.connected ? { ok: true, connected: true, login: "ana" } : { ok: true, connected: false });
      if (u.pathname === "/api/coder/github/repos") return st.off ? j({ error: "GitHub is off. Turn it on in Plugins, under Connectors.", githubOff: true }, 409) : j({ repos: [{ repo: "ana/shop" }] });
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
// (GitHub left Settings on 2026-12-13: its old route opens Plugins > Connectors, where GitHub is connected.)
test("GC3 browser: Settings has no GitHub; its old route opens the Connectors page with Connect (2026-12-13)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { connected: false, started: 0 };
    const { p, errors } = await site(browser, st);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "github" })));
    await p.waitForSelector('.mcx-row[data-row="github"] [data-cx="sign"]', { timeout: 10000 });
    assert.equal(await p.$(".cd-set-page"), null);
    assert.equal(await p.$("#cdSetGhOn"), null);
    assert.equal(await p.$("#cdSetGhOff"), null);
    assert.equal(st.started, 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GC4 browser: a new cloud chat's repository picker, not connected, shows the Connect GitHub card; a click starts the sign-in (2026-12-11)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { connected: false, started: 0 };
    const { p, errors } = await site(browser, st);
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlForm", { timeout: 10000 });
    await p.waitForSelector("#cdNlGhCard #cdNlGhOff");
    assert.equal(await p.$("#cdNlGhConnect"), null);
    assert.equal((await p.textContent("#cdNlGhOff")).trim(), "Connect GitHub");
    await Promise.all([p.waitForURL(/github=connected|\/$/, { timeout: 10000 }), p.click("#cdNlGhOff")]);
    // (The address may already end in "/", so the wait above can return before the click's request is counted: a busy machine
    // failed here, 2026-12-13. Wait for the count itself.)
    for (let k = 0; k < 100 && st.started < 1; k++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(st.started, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("GC5 browser: GitHub is off: the repository picker says so in one line, starts no sign-in, and has the repositories once it is on (2026-12-27)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const st = { connected: true, started: 0, off: true }, { p, errors } = await site(browser, st);
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlRepoErr", { timeout: 10000 }).catch(async () => { await p.click("#cdNlRepo"); await p.waitForSelector("#cdNlRepoErr", { timeout: 10000 }); });
    assert.match(await p.textContent("#cdNlRepoErr"), /^GitHub is off\. Turn it on in Plugins, under Connectors\./); assert.equal(await p.$("#cdNlGhOff"), null);
    st.off = false; await p.click("[data-nl-reporetry]"); await p.waitForSelector('text=ana/shop', { timeout: 10000 }).catch(() => p.waitForSelector("text=shop", { timeout: 5000 })); assert.equal(st.started, 0); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
