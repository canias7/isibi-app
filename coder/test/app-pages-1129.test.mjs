import { existsSync } from "node:fs";
// EACH SIDEBAR PANEL ITS OWN PAGE, AT ITS OWN ADDRESS (the owner, 2026-11-29): the Worker serves the app's page at
// /tools, /permissions, /plugins/skills… (and Gloopy's /gloopy/settings), never in place of /api, /docs or a real file;
// the page (coder.js PAGE) opens each panel in the main area, not as a pop-up, and keeps the address.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { servePage, isAppPath, APP_PATHS } from "../src/coder-page.mjs";

const APP = "<!doctype html><title>app</title>";
const env = {
  ASSETS: {
    fetch: async (req) => {
      const p = new URL(req.url).pathname;
      if (p === "/") return new Response(APP, { headers: { "content-type": "text/html" } });
      if (p === "/docs") return new Response("DOCS", { headers: { "content-type": "text/html" } });
      if (p === "/coder.js") return new Response("JS", { headers: { "content-type": "text/javascript" } });
      return new Response("nope", { status: 404 });
    },
  },
};
const get = async (p) => (await servePage(new Request("https://gofarther.dev" + p), env)).text();

test("every page's address serves the app's page, in Coder's tab and Mate's", async () => {
  for (const p of ["/tools", "/permissions", "/plugins", "/plugins/skills", "/plugins/connectors", "/settings", "/notifications", "/gloopy/settings", "/tools/"]) {
    assert.equal(await get(p), APP, p);
  }
  assert.ok(APP_PATHS.includes("/plugins/skills"));
});

test("real files, /docs and the API are not taken over", async () => {
  assert.equal(await get("/docs"), "DOCS");
  assert.equal(await get("/coder.js"), "JS");
  assert.equal(isAppPath("/api/coder/tools"), false);
  assert.equal(isAppPath("/docs"), false);
  assert.equal(isAppPath("/toolsx"), false);
});

test("the page opens the sidebar's panels as pages with their own addresses", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  // (Notifications and Appearance are sections of General since 2026-12-13.)
  for (const k of ["permissions", "connectors"]) assert.match(js, new RegExp("PAGE\\.mount\\([a-z]+, '" + k + "'"), k);
  // (Settings' own pages share two builders since 2026-12-26: each mounts under the key it was asked for.)
  assert.equal(js.split("PAGE.mount(wrap, at, () =>").length, 3);
  assert.match(js, /'replaceState' : 'pushState'\]\(how === 'up' \? \{ up: 1 \} : null, '', want/);
  assert.match(js, /addEventListener\('popstate'/);
  assert.doesNotMatch(js, /CoderProjectsUI|cdSideProjects/, "Projects removed (2026-11-29)");
  assert.match(readFileSync(new URL("../public/mate-skills.js", import.meta.url), "utf8"), /P\.mount\(page, keyOf\(\)/);
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ──────────────────────────────────────────────────────────
import { createRequire } from "node:module";
import { statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { SHOWN_TOOL_ROWS as TOOL_ROWS, SHOWN_TOOL_GROUPS as TOOL_CHOICE_GROUPS } from "../container/coder-toolchoices.mjs";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PAGES_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function openApp(browser, start = "/") {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
    "GET /api/coder/tool-choices": { ok: true, rows: TOOL_ROWS, groups: TOOL_CHOICE_GROUPS, choices: {} },
    "GET /api/coder/permissions": { rules: { allow: ["Bash(npm test *)"], ask: ["Bash(git push *)"], deny: ["Read(./.env)"], dirs: [] }, notices: {} },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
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
  await page.goto("https://gofarther.test" + start, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  return { page, errors, ctx };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "pages-1129-" + name + ".jpg"), type: "jpeg", quality: 72 }); };
const at = (page) => new URL(page.url()).pathname;

// (Since the settings screen, 2026-12-11: Tools and Permission rules are one section, opened from the gear. Since 2026-12-17
// the owner's Permissions page is in the sidebar, under More, at /permissions: test/perm-sidebar-1217.test.mjs.)
test("pages: Permissions opens from the sidebar's More as a page with its address; back, forward, Back to chat", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser);
    await page.click("#cdSideMore");
    await page.click('.gf-moremenu [data-side-more="permissions"]');
    await page.waitForSelector("#gfApp .cd-page .cd-tools .cd-pm-fold");
    await page.waitForSelector(".cd-page .cd-rules");
    assert.equal(at(page), "/permissions");
    assert.equal(await page.$("body > .cd-sure"), null, "not a pop-up");
    await shot(page, "tools");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await page.waitForSelector(".cd-page .cd-settings");
    assert.equal(at(page), "/settings/coder"); // (Coder settings, a page of its own since 2026-12-26)
    assert.equal(await page.$$eval(".cd-page", (x) => x.length), 1, "one page at a time");
    await page.goBack();
    await page.waitForSelector(".cd-page .cd-tools");
    assert.equal(at(page), "/permissions");
    await page.goForward();
    await page.waitForSelector(".cd-page .cd-settings");
    await shot(page, "settings");
    await page.click(".cd-set-back");
    await page.waitForFunction(() => !document.querySelector(".cd-page") && location.pathname === "/");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("pages: opening /tools or /plugins/skills directly shows that page, and a reload keeps it", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser, "/tools");
    await page.waitForSelector("#gfApp .cd-page .cd-tools .cd-pm-fold", { timeout: 15000 });
    assert.equal(at(page), "/permissions", "the old address leads to the page");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#gfApp .cd-page .cd-tools .cd-pm-fold", { timeout: 15000 });
    assert.equal(at(page), "/permissions");
    const p2 = await openApp(browser, "/plugins/skills");
    await p2.page.waitForSelector(".cd-page .mks-tabs", { timeout: 15000 });
    assert.equal(at(p2.page), "/plugins/skills");
    assert.deepEqual([...errors, ...p2.errors], []);
  } finally { await browser.close(); }
});

// THE REPOSITORIES PAGE (gone 2026-12-04, back 2026-12-10 for local chats: repos-page-1210): the sidebar item and
// /repositories open it as a page.
test("pages: no Repositories in the sidebar (removed 2026-12-11); New chat still works", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser);
    assert.equal(await page.$("#cdSideRepos"), null, "no Repositories item");
    // NEW CHAT's picker is still the main-area screen, not a page.
    await page.click("#cdSideNew");
    await page.waitForSelector(".cd-center .cd-title");
    assert.match(await page.textContent(".cd-center .cd-title"), /Cloud chats are not on yet/); // (what a browser says while they are off: runs-on-1224)
    assert.equal(await page.$(".cd-page"), null);
    assert.equal(at(page), "/");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("Projects is removed (owner, 2026-11-29): no /projects page, no panel, no projects tool", () => {
  const ex = (p) => existsSync(new URL("../" + p, import.meta.url));
  assert.ok(!APP_PATHS.includes("/projects"));
  for (const p of ["public/coder-projects.js", "src/coder-owner-projects.mjs", "container/coder-projects.mjs"]) assert.ok(!ex(p), p);
  assert.doesNotMatch(readFileSync(new URL("../public/index.html", import.meta.url), "utf8"), /coder-projects/);
  assert.doesNotMatch(readFileSync(new URL("../container/coder-toolchoices.mjs", import.meta.url), "utf8"), /"id": "projects"/);
});
