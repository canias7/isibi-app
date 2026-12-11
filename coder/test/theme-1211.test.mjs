// THE THEME IS LIGHT OR DARK, LIGHT BY DEFAULT (owner, 2026-12-11: "get rid of Match system, have Light and Dark, Light as
// default"). No Match system choice; with nothing saved the app is Light even when the computer is set to dark; an old saved
// "system" becomes Light; Dark stays after a reload.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (p) => readFileSync(PUB + p, "utf8");
const SHOT = process.env.THEME_SHOT || "";

test("theme: no Match system anywhere; the dark sheet does not follow the computer", () => {
  const js = read("coder.js"), app = read("app.js"), html = read("index.html"), boot = read("theme-boot.js");
  assert.match(js, /const THEMES = \[\['light', 'Light', ''\], \['dark', 'Dark', ''\]\];/);
  assert.doesNotMatch(js, /'system', 'Match system'|Light or dark, as your computer is set/);
  assert.doesNotMatch(app, /: 'system'/);
  for (const f of ["app.css", "coder.css", "gloopy.css", "coder-logo.css", "coder-plugins.css", "coder-dark.css"]) assert.doesNotMatch(read(f), /prefers-color-scheme/, f);
  assert.match(html, /<link rel="stylesheet" href="\/coder-dark.css" media="not all" id="gfDarkCss" \/>\s*<script src="\/theme-boot.js"><\/script>/);
  assert.match(boot, /t === 'dark' && link\) link.media = 'all'/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

async function open(browser, saved) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, serviceWorkers: "block", colorScheme: "dark" });
  if (saved !== undefined) await ctx.addInitScript((v) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("gf_theme", v); } }, saved);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: u.pathname.endsWith("/projects") ? '{"projects":[]}' : "{}" });
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/settings/appearance", { waitUntil: "load" });
  return { page, errors, ctx };
}
const bg = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("theme: Light with nothing saved on a dark computer; saved system becomes Light; Dark sticks after reload", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    let { page, errors, ctx } = await open(browser);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
    const lightBg = await bg(page);
    assert.notEqual(lightBg, "rgb(43, 42, 39)");
    await page.waitForSelector("#cdSetTheme");
    assert.deepEqual(await page.$$eval("#cdSetTheme option", (o) => o.map((x) => x.value + ":" + x.textContent)), ["light:Light", "dark:Dark"]);
    assert.equal(await page.inputValue("#cdSetTheme"), "light");
    if (SHOT) await page.screenshot({ path: SHOT });
    await page.selectOption("#cdSetTheme", "dark");
    assert.equal(await bg(page), "rgb(43, 42, 39)");
    assert.equal(await page.evaluate(() => localStorage.getItem("gf_theme")), "dark");
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark", "set before the app's scripts run");
    assert.equal(await page.evaluate(() => document.getElementById("gfDarkCss").media), "all");
    await page.waitForSelector("#cdSetTheme");
    assert.equal(await page.inputValue("#cdSetTheme"), "dark");
    assert.deepEqual(errors, []);
    await ctx.close();

    ({ page, errors, ctx } = await open(browser, "system"));
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
    assert.equal(await page.evaluate(() => localStorage.getItem("gf_theme")), null);
    assert.equal(await bg(page), lightBg);
    await page.waitForSelector("#cdSetTheme");
    assert.equal(await page.inputValue("#cdSetTheme"), "light");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
