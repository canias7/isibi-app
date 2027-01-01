// PAGES AS CARDS (option B1, 2026-11-30): /pages is a grid of cards (3 a row on desktop, 2 on tablet, 1 on phone), each
// with a sandboxed, non-interactive preview of its own link, its name and a grey line, and a ⋯ menu with Share, Copy link,
// Open in new tab, Pin/Unpin, Versions and Delete. A click anywhere else on the card opens the page window.
//
// Pictures: docs/screens/pages-grid-1130.png and pages-grid-1130-menu.png (1400x900, scale 2), written every run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { screensDir } from "./shots.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const L = (c) => "https://gofarther.test/page/" + c.repeat(22);
const SAMPLE = (title, color) => "<!doctype html><html><body style='margin:0;font-family:Georgia,serif;background:#fff'><div style='padding:60px 80px'><h1 style='font-size:64px;margin:0 0 30px'>" + title + "</h1><div style='height:20px;width:360px;background:#eeebe5;border-radius:10px;margin-bottom:36px'></div><div style='height:220px;border-radius:20px;background:" + color + "'></div><div style='height:20px;width:480px;background:#eeebe5;border-radius:10px;margin-top:36px'></div></div></body></html>";

const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("PG1 the card styles live under #gfApp, with dark ones, and no product names in the cards", () => {
  for (const c of ["cd-pgc-grid", "cd-pgc-prev", "cd-pgc-frame", "cd-pgc-more", "cd-pgc-menu"]) assert.match(CSS, new RegExp("#gfApp \\." + c + "\\b"), c);
  assert.match(JS, /"cd-pgc-menu gf-menu"/); // (its rows are the small menus' own, mate-skills.css: 2027-01-01)
  assert.ok(!/^\.cd-pgc/m.test(CSS), "every card rule is scoped");
  assert.match(readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8"), /\.cd-pgc-more/);
  const part = JS.slice(JS.indexOf("async function showPagesList"), JS.indexOf("async function showSchedule"));
  assert.doesNotMatch(part.replace(/\/\/.*$/gm, ""), /Claude|Anthropic/);
});

test("browser: the grid, the previews, the ⋯ menu's actions and a card click", { skip: !chromium && "playwright not installed" }, async () => {
  const data = { pages: [
    { id: "pcanias00001", title: "Canias", version: 2, at: Date.now() - 6 * 86400e3, updated: Date.now() - 5 * 86400e3, link: L("a") },
    { id: "pq4dash00001", title: "Q4 dashboard", type: "dashboard", version: 4, at: Date.now() - 86400e3, updated: Date.now() - 2 * 3600e3, link: L("b"), shared: true, comments: 3 },
    { id: "plaunch00001", title: "Launch deck", type: "slides", version: 1, at: Date.now() - 86400e3, updated: Date.now() - 86400e3, link: L("c"), public: true },
  ], types: [{ id: "slides", name: "Slides", description: "A deck" }, { id: "dashboard", name: "Dashboard", description: "Numbers" }],
  shared: [{ url: L("d"), title: "Team roadmap", role: "viewer", owner: "bo@test.dev", updatedAt: new Date(Date.now() - 3 * 86400e3).toISOString() }] };
  const colors = { a: "linear-gradient(90deg,#e7e2d8,#d5dbe3)", b: "linear-gradient(90deg,#d3ebe0,#b9d7e6)", c: "linear-gradient(90deg,#f0d9c8,#e8c8c8)", d: "linear-gradient(90deg,#e3e0f2,#cfd8ee)" };
  const posts = [];
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://gofarther.test" });
    const page = await ctx.newPage();
    const errors = [];
    // (Playwright's service-worker block trips in the sandboxed previews; that is the harness, not the page.)
    page.on("pageerror", (e) => { if (!/Service worker is disabled/.test(String(e))) errors.push(String(e)); });
    await ctx.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      const j = (o) => route.fulfill({ contentType: "application/json", body: JSON.stringify(o) });
      if (u.pathname.startsWith("/page/")) { const c = u.pathname.slice(6, 7); const p = [...data.pages, ...data.shared.map((s) => ({ ...s, link: s.url }))].find((x) => x.link === L(c)); return route.fulfill({ contentType: "text/html", body: SAMPLE(p ? p.title : "Page", colors[c] || "#eee") }); }
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/coder/pages" && m === "POST") {
          const body = JSON.parse(route.request().postData() || "{}"); posts.push(body);
          if (body.pin || body.unpin) { const p = data.pages.find((x) => x.id === (body.pin || body.unpin)); if (body.pin) p.pinned = true; else delete p.pinned; return j({ ok: true, pages: data.pages }); }
          if (body.versions) return j({ ok: true, version: 2, versions: [{ version: 2, at: new Date().toISOString(), files: true }, { version: 1, at: new Date(Date.now() - 86400e3).toISOString(), files: true }] });
          if (body.remove) { data.pages = data.pages.filter((x) => x.id !== body.remove); return j({ ok: true, pages: data.pages }); }
        }
        if (u.pathname === "/api/coder/pages") return j({ ok: true, pages: data.pages, types: data.types, shared: data.shared });
        if (u.pathname === "/api/coder/github") return j({ connected: true, login: "ana" });
        if (u.pathname === "/api/coder/projects") return j({ projects: [] });
        return j({});
      }
      const isApp = ["/", "/pages"].includes(u.pathname);
      const file = path.join(PUB, isApp ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/pages", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-pages-box .cd-pgc-grid .cd-pgc", { timeout: 15000 });

    // The grid: 3 a row on desktop, the shared one as a card too.
    const cols = await page.evaluate(([s_, a_]) => ((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length)(document.querySelector(s_), a_), [".cd-pages-box .cd-pgc-grid", null]);
    assert.equal(cols, 3);
    assert.deepEqual(await page.$$eval(".cd-pages-box .cd-pgc-name", (l) => l.map((b) => b.textContent)), ["Q4 dashboard", "Launch deck", "Canias", "Team roadmap"]);
    const metas = await page.$$eval(".cd-pages-box .cd-pgc-meta", (l) => l.map((b) => b.textContent));
    assert.match(metas[0], /^Dashboard · Shared · Updated .* · 3 comments$/);
    assert.match(metas[1], /^Slides · Public · Updated /);
    assert.match(metas[2], /^Page · Private · Updated /);
    assert.match(metas[3], /^Can view · From bo@test.dev · Updated /);
    // Each preview is the page's own link, sandboxed, lazy and not clickable.
    const frames = await page.evaluate(([s_, a_]) => ((l) => l.map((f) => [f.getAttribute("src"), f.getAttribute("sandbox"), f.getAttribute("loading"), getComputedStyle(f).pointerEvents]))([...document.querySelectorAll(s_)], a_), [".cd-pgc-frame", null]);
    assert.deepEqual(frames, [[L("b"), null, "lazy", "none"], [L("c"), null, "lazy", "none"], [L("a"), null, "lazy", "none"], [L("d"), null, "lazy", "none"]]); // 2026-12-01: no outer sandbox, like Claude Code (the page link sandboxes its own content)
    // The menu is hidden until ⋯ is pressed.
    assert.equal(await page.isVisible('[data-pg-del="pcanias00001"]'), false);
    await page.waitForTimeout(800);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, "pages-grid-1130.png") });
    await page.click('[data-pg-more="pcanias00001"]');
    const items = await page.$$eval(".cd-pgc[data-pg='pcanias00001'] .cd-pgc-menu:not([hidden]) .cd-pgc-mi", (l) => l.map((b) => b.textContent));
    assert.deepEqual(items, ["Open in new tab", "Share", "Copy link", "Pin", "Versions", "Pause replies", "Delete"]);
    assert.equal(await page.evaluate(([s_, a_]) => ((b) => getComputedStyle(b).color)(document.querySelector(s_), a_), ['[data-pg-del="pcanias00001"]', null]), "rgb(200, 48, 44)");
    await page.screenshot({ path: path.join(SHOTS, "pages-grid-1130-menu.png") });
    // Escape closes it.
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".cd-pgc-menu:not([hidden])"));

    // Share: the share window, with the page's link id.
    await page.evaluate(() => { window.__shared = []; window.GFShare = { open: (o) => window.__shared.push(o.link) }; });
    await page.click('[data-pg-more="pcanias00001"]');
    await page.click('[data-pg-share]:visible');
    assert.deepEqual(await page.evaluate(() => window.__shared), ["a".repeat(22)]);
    // Copy link.
    await page.click('[data-pg-more="pcanias00001"]');
    await page.click('.cd-pgc[data-pg="pcanias00001"] [data-pg-copy]');
    await page.waitForFunction(() => document.querySelector('.cd-pgc[data-pg="pcanias00001"] [data-pg-copy]').textContent === "Copied");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), L("a"));
    await page.keyboard.press("Escape");
    // Open in new tab.
    await page.click('[data-pg-more="pcanias00001"]');
    const [tab] = await Promise.all([ctx.waitForEvent("page"), page.click('.cd-pgc[data-pg="pcanias00001"] a.cd-pgc-mi')]);
    await tab.waitForLoadState("domcontentloaded");
    assert.equal(tab.url(), L("a"));
    await tab.close();
    // Pin, then Unpin.
    await page.click('[data-pg-more="pcanias00001"]');
    await page.click('[data-pg-pin="pcanias00001"]');
    await page.waitForSelector('.cd-pgc.is-pinned[data-pg="pcanias00001"]');
    assert.deepEqual(posts.at(-1), { pin: "pcanias00001" });
    assert.equal(await page.$eval(".cd-pages-box .cd-pgc", (c) => c.dataset.pg), "pcanias00001", "pinned first");
    await page.click('[data-pg-more="pcanias00001"]');
    assert.equal((await page.textContent('[data-pg-pin="pcanias00001"]')).trim(), "Unpin");
    await page.click('[data-pg-pin="pcanias00001"]');
    await page.waitForFunction(() => !document.querySelector(".cd-pgc.is-pinned"));
    // Versions: a window over the cards (2027-01-01; a list under the card before).
    await page.click('[data-pg-more="pcanias00001"]');
    await page.click('[data-pg-vers="pcanias00001"]');
    await page.waitForSelector(".mm-vers .cd-list-ver");
    assert.deepEqual(posts.at(-1), { versions: "pcanias00001" });
    await page.click(".mm-vers [data-x]"); await page.waitForSelector(".mm-vers", { state: "detached" });
    // Delete, after the question.
    await page.click('[data-pg-more="pcanias00001"]');
    await page.click('[data-pg-del="pcanias00001"]');
    await page.click("body > .cd-sure .cd-sure-yes");
    await page.waitForFunction(() => !document.querySelector('.cd-pgc[data-pg="pcanias00001"]'));
    assert.deepEqual(posts.at(-1), { remove: "pcanias00001" });

    // A click on the card opens the page window with its link; a click on ⋯ does not.
    await page.click('[data-pg-more="plaunch00001"]');
    assert.equal(await page.$("#cdPageWin"), null);
    await page.keyboard.press("Escape");
    await page.click('.cd-pgc[data-pg="plaunch00001"] .cd-pgc-prev');
    await page.waitForSelector("#cdPageWin iframe");
    assert.equal(await page.getAttribute("#cdPageWin iframe", "src"), L("c"));
    assert.equal((await page.textContent("#cdPageWin .cd-pwin-t")).trim(), "Launch deck");
    await page.click("#cdPageWin [data-pwin-x]");

    // Tablet 2 a row, phone 1.
    await page.setViewportSize({ width: 900, height: 900 });
    assert.equal(await page.evaluate(([s_, a_]) => ((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length)(document.querySelector(s_), a_), [".cd-pages-box .cd-pgc-grid", null]), 2);
    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(await page.evaluate(([s_, a_]) => ((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length)(document.querySelector(s_), a_), [".cd-pages-box .cd-pgc-grid", null]), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll on a phone");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
