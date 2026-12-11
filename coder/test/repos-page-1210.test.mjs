// THE REPOSITORIES PAGE, BACK (owner, 2026-12-10: "bring back the Repositories tab as it used to be"), for local chats:
// "Repositories" in the sidebar under New chat, a page at /repositories. Not connected: Connect GitHub. Connected: "Signed in
// as <login>.", Disconnect GitHub, the repositories (a click starts a new local GitHub chat in it, cloned through the desktop
// app as on the new-chat screen), "Or open any public repository" and "Add repositories on GitHub". No code review settings.
// Outside the desktop app the rows can't be used and the page says to open the desktop app.
// REPOS_SHOT=<folder> saves 2x screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const FN = PAGE.slice(PAGE.indexOf("  async function showRepos() {"), PAGE.indexOf("  // A REPOSITORY'S NAME from what was typed"));

test("RP1 the page's code: the sidebar item, its page and route; no code review controls", () => {
  assert.ok(FN.length > 1500);
  assert.match(PAGE, /id="cdSideRepos"' \+ \(S\.github && !S\.github\.connected \? ' data-off="1"/);
  assert.match(PAGE, /on\(sd\.tools, '#cdSideRepos', 'click'/);
  assert.match(PAGE, /repositories: showRepos,/);
  assert.match(FN, /listPage\('repositories', 'Repositories'/);
  for (const bad of ["review", "Code review", "saveReview", "@coder"]) assert.equal(FN.includes(bad), false, bad);
  assert.match(FN, /DESKTOP_LOCAL|nlCanClone\(\)/);
  assert.match(FN, /await showPicker\('new'\);\s*return nlClone\(repo\);/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.REPOS_SHOT || "";
const shot = async (p, name) => { if (!SHOT) return; mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: join(SHOT, "repos-" + name + ".png") }); };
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
      if (u.pathname === "/api/coder/github") return j(st.connected ? { ok: true, connected: true, login: "ana" } : { ok: true, connected: false });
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
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors };
}
const withBrowser = async (fn) => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };
const openRepos = async (p) => { await p.click("#cdSideRepos"); await p.waitForSelector(".cd-page .cd-repos-page", { timeout: 10000 }); };

test("RP2 browser: not connected, Repositories is greyed out and a click opens Connectors, with GitHub's Connect (owner, 2026-12-11)", skip, () => withBrowser(async (browser) => {
  const st = { connected: false, started: 0 };
  const { p, errors } = await site(browser, st);
  assert.match(await p.textContent("#cdSideRepos"), /Repositories/);
  assert.ok(await p.$("#cdSideRepos svg"), "GitHub icon");
  assert.equal(await p.getAttribute("#cdSideRepos", "data-off"), "1");
  assert.match(await p.getAttribute("#cdSideRepos", "class"), /is-off/);
  await p.click("#cdSideRepos");
  await p.waitForSelector(".cx #cxGhConnect", { timeout: 10000 });
  assert.equal(await p.$(".cd-page .cd-repos-page"), null);
  await shot(p, "not-connected");
  st.connected = true;
  await Promise.all([p.waitForURL(/github=connected|\/$/, { timeout: 10000 }), p.click("#cxGhConnect")]);
  assert.equal(st.started, 1);
  assert.deepEqual(errors, []);
}));

test("RP3 browser: connected, the page lists the repositories; a click clones it and opens a new local GitHub chat in it; no code review", skip, () => withBrowser(async (browser) => {
  const st = { connected: true, started: 0 };
  const { p, errors } = await site(browser, st);
  await openRepos(p);
  await p.waitForSelector('[data-rp-repo="ana/shop"]', { timeout: 10000 });
  const text = await p.textContent(".cd-repos-page");
  assert.match(text, /Signed in as ana\./);
  assert.doesNotMatch(text, /Disconnect GitHub|Connect GitHub/);
  assert.match(text, /Or open any public repository/);
  assert.match(text, /Add repositories on GitHub/);
  assert.doesNotMatch(text, /review/i);
  assert.equal(await p.$(".cd-repos-page select"), null, "no code review selects");
  assert.deepEqual(await p.$$eval("[data-rp-repo]", (xs) => xs.map((x) => x.textContent.trim())), ["ana/shop", "ana/blog"]);
  assert.equal(await p.getAttribute('.cd-repos-page a.cd-btn-2', "href"), "https://github.com/apps/gofarther-coder/installations/new");
  await shot(p, "connected");
  await p.click('[data-rp-repo="ana/shop"]');
  await p.waitForSelector("#cdNlForm", { timeout: 10000 });
  await p.waitForFunction(() => window.__clones.length === 1, null, { timeout: 10000 });
  assert.deepEqual(await p.evaluate(() => window.__clones), ["ana/shop"]);
  await p.waitForFunction(() => /ana\/shop/.test(document.querySelector("#cdNlForm").closest(".cd, body").textContent), null, { timeout: 10000 });
  assert.equal(await p.$(".cd-page .cd-repos-page"), null, "the page closed");
  await shot(p, "row-new-chat");
  assert.deepEqual(errors, []);
}));

test("RP4 browser: Or open any public repository clones what was typed (a GitHub address too); a bad name is refused", skip, () => withBrowser(async (browser) => {
  const st = { connected: true, started: 0 };
  const { p, errors } = await site(browser, st);
  await openRepos(p);
  await p.waitForSelector('[data-rp-repo="ana/shop"]', { timeout: 10000 });
  await p.fill("#cdRpOpenRepo", "not a repo");
  await p.click("#cdRpOpenForm button[type=submit]");
  await p.waitForSelector(".cd-repos-page .cd-errline", { timeout: 5000 });
  assert.match(await p.textContent(".cd-repos-page .cd-errline"), /owner\/name/);
  await p.fill("#cdRpOpenRepo", "https://github.com/vercel/next.js");
  await shot(p, "public-box");
  await p.click("#cdRpOpenForm button[type=submit]");
  await p.waitForFunction(() => window.__clones.length === 1, null, { timeout: 10000 });
  assert.deepEqual(await p.evaluate(() => window.__clones), ["vercel/next.js"]);
  await p.waitForSelector("#cdNlForm", { timeout: 10000 });
  assert.deepEqual(errors, []);
}));

test("RP5 browser: outside the desktop app the rows are off and the page says to open the desktop app; /repositories opens the page", skip, () => withBrowser(async (browser) => {
  const st = { connected: true, started: 0 };
  const { p, errors } = await site(browser, st, { desktop: false, path: "/repositories" });
  await p.waitForSelector('.cd-page [data-rp-repo="ana/shop"]', { timeout: 10000 });
  assert.match(await p.textContent("#cdRpNeedDesktop"), /Open the desktop app to work on a repository\./);
  assert.equal(await p.$eval('[data-rp-repo="ana/shop"]', (b) => b.disabled), true);
  assert.equal(await p.$eval("#cdRpOpenRepo", (b) => b.disabled), true);
  await shot(p, "no-desktop");
  assert.deepEqual(errors, []);
}));

test("RP6 browser: the page has no Disconnect GitHub (it is on the Connectors page only, 2026-12-11)", skip, () => withBrowser(async (browser) => {
  const st = { connected: true, started: 0 };
  const { p, errors } = await site(browser, st);
  await openRepos(p);
  await p.waitForSelector('[data-rp-repo="ana/shop"]', { timeout: 10000 });
  assert.equal(await p.$("#cdRpDisconnect"), null);
  assert.equal(await p.$("#cdRpConnect"), null);
  assert.equal(await p.getAttribute("#cdSideRepos", "data-off"), null);
  assert.deepEqual(errors, []);
}));
