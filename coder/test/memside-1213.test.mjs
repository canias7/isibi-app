// MEMORY IN THE SIDEBAR (owner, 2026-12-13: "put memory in left side bar instead of settings"), and GitHub off the Settings
// menu: Settings is Account (Profile) and App (General, Permissions); /memory and /settings/memory open the Memory page,
// /settings/github opens Plugins > Connectors, where GitHub's Code review and Auto-fix now live.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.MEMSIDE_SHOT || "";

test("MS1 the code: a Memory sidebar item; no Memory or GitHub in the Settings menu", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /id="cdSideMemory"' \+ \(ready \? '' : ' disabled'\) \+ '>' \+ SIDE_ICON\.memory \+ 'Memory<\/button>/);
  assert.doesNotMatch(js, /\['memory', 'Memory', 'memory'\]/);
  assert.doesNotMatch(js, /\['Connections', \[\['github'/);
  assert.match(js, /'\/settings\/memory': 'memory'/);
  assert.match(js, /'\/settings\/github': 'pconnectors'/);
});

async function open(browser, url) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Hi" }, { type: "answer", text: "Done." }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
    "GET /api/coder/push": { configured: true, subs: [] },
    "GET /api/coder/memory": { personal: "Use tabs.", personalRules: {}, memoryFiles: {}, edited: {} },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", colorScheme: "light" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  return { page, ctx, errors };
}

test("MS2 browser: Memory in the sidebar opens its own page; Settings has no Memory or GitHub", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, ctx, errors } = await open(browser, "/");
    const items = await page.$$eval("#gfSide .gf-nav, .gf-sidewrap .gf-nav", (x) => x.map((b) => b.id));
    assert.ok(items.indexOf("cdSideMemory") === items.indexOf("cdSidePlugins") + 1, "Memory right after Plugins: " + items);
    await page.click("#cdSideMemory");
    await page.waitForSelector(".cd-page[data-page='memory'] .cd-memory");
    assert.equal(await page.$(".cd-set-page"), null, "not inside Settings");
    assert.equal(new URL(page.url()).pathname, "/memory");
    assert.match(await page.textContent(".cd-memory"), /Instructions \/ Rules/);
    if (SHOT) await page.screenshot({ path: SHOT });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await page.waitForSelector(".cd-set-page .cd-set-nav");
    assert.deepEqual(await page.$$eval(".cd-set-nav .cd-set-item", (x) => x.map((b) => b.textContent)), ["Profile", "General", "Activity"]); // (Activity 2026-12-19) (Permissions moved to the sidebar's More, 2026-12-17)
    assert.deepEqual(await page.$$eval(".cd-set-nav .cd-set-group", (x) => x.map((b) => b.textContent)), ["Account", "App"]);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("MS3 browser: old routes /memory, /settings/memory and /settings/github", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const u of ["/memory", "/settings/memory"]) {
      const { page, ctx } = await open(browser, u);
      await page.waitForSelector(".cd-page[data-page='memory'] .cd-memory");
      assert.equal(await page.$(".cd-set-page"), null);
      assert.equal(new URL(page.url()).pathname, "/memory");
      await ctx.close();
    }
    const { page, ctx } = await open(browser, "/settings/github");
    await page.waitForFunction(() => location.pathname === "/plugins/connectors", null, { timeout: 10000 });
    assert.equal(await page.$(".cd-set-page"), null);
    await ctx.close();
  } finally { await browser.close(); }
});
