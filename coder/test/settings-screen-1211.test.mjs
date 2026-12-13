// THE SETTINGS SCREEN (owner's approved design, 2026-12-11): the gear, the avatar and the name open a full-page settings
// screen whose own left menu takes the sidebar's place (Account: Profile, Notifications; App: General, Appearance, Tools &
// permissions, Memory; Connections: GitHub, Connectors), each section at /settings/<name>; the old addresses lead there; the
// account pop-up and the sidebar's More group are gone; Plugins is one item that opens Skills.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath, APP_PATHS } from "../src/coder-page.mjs";
import { SHOWN_TOOL_ROWS as TOOL_ROWS, SHOWN_TOOL_GROUPS as TOOL_CHOICE_GROUPS } from "../container/coder-toolchoices.mjs";

const read = (p) => readFileSync(new URL("../public/" + p, import.meta.url), "utf8");

test("settings: the account pop-up, More and Plugins' drop-down are gone; no Delete account", () => {
  const html = read("index.html"), js = read("coder.js"), app = read("app.js");
  assert.doesNotMatch(html, /id="gfMenu"|id="gfOut"|id="gfSettings"/);
  assert.doesNotMatch(app, /gfMenu/);
  assert.doesNotMatch(js, /cdSideMore|SIDE_MORE|SIDE_PLUGINS|sidePlugins|gf-sinfo/);
  assert.doesNotMatch(js + app, /Delete account/);
  assert.match(js, /\['Account', \[\['profile', 'Profile'/);
  // (Connectors left Settings on 2026-12-12: only the Plugins page's Connectors tab.)
  assert.match(js, /\['Connections', \[\['github', 'GitHub', 'github'\]\]\]/);
});

test("settings: every section's address and the old ones are served the app", () => {
  for (const p of ["/settings/profile", "/settings/notifications", "/settings/general", "/settings/appearance", "/settings/tools", "/settings/memory", "/settings/github", "/settings/connectors", "/tools", "/memory", "/connectors", "/permission-rules", "/settings", "/notifications"]) assert.ok(isAppPath(p), p);
  assert.ok(APP_PATHS.includes("/settings/profile"));
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.SET_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function openApp(browser, start = "/", gh = { connected: true, login: "ana" }) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const API = {
    "GET /api/coder/github": gh,
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
    "GET /api/coder/push": { configured: true, subs: [] },
    "GET /api/coder/memory": { personal: "", personalRules: {}, memoryFiles: {} },
    "GET /api/coder/tool-choices": { ok: true, rows: TOOL_ROWS, groups: TOOL_CHOICE_GROUPS, choices: {} },
    "GET /api/coder/permissions": { rules: { allow: ["Bash(npm test *)"], ask: [], deny: ["Read(./.env)"], dirs: [] }, notices: {} },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana Silva', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => { window.__out = 1; return true; }, verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 1 });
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
const at = (page) => new URL(page.url()).pathname;
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "set-" + name + ".png") }); };

test("settings: gear opens Profile full page; menu moves between sections with addresses; Back to app and Escape return", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser);
    await page.click("#gfRecents .gf-item");
    await page.click("#gfGear");
    await page.waitForSelector(".cd-set-page .cd-set-profile");
    assert.equal(at(page), "/settings/profile");
    assert.equal(await page.isVisible("#gfSideWrap"), false, "the sidebar gives way");
    assert.equal((await page.textContent(".cd-set-title")).trim(), "Profile");
    assert.equal((await page.textContent(".cd-set-item.on")).trim(), "Profile");
    assert.deepEqual(await page.$$eval(".cd-set-group", (x) => x.map((y) => y.textContent)), ["Account", "App", "Connections"]);
    assert.deepEqual(await page.$$eval(".cd-set-item", (x) => x.map((y) => y.textContent)), ["Profile", "Notifications", "General", "Appearance", "Permissions", "Memory", "GitHub"]);
    assert.equal(await page.textContent("#cdSetName"), "Ana Silva");
    assert.equal(await page.textContent("#cdSetMail"), "ana@test.dev");
    assert.equal(await page.textContent("#cdSetProv"), "Google");
    assert.equal(await page.textContent("#cdSetGhLogin"), "Connected as ana");
    assert.match(await page.textContent(".cd-set-profile"), /Free while testing/);
    assert.doesNotMatch(await page.textContent(".cd-set-page"), /Delete account/);
    await shot(page, "profile");
    await page.click('.cd-set-item[data-set="settings"]');
    await page.waitForSelector(".cd-set-page .cd-settings #cdSetStop");
    assert.equal(at(page), "/settings/general");
    assert.equal(await page.isVisible(".cd-settings .cd-set-ghpart"), false, "GitHub rows are in their own section");
    await shot(page, "general");
    await page.click('.cd-set-item[data-set="permissions"]');
    await page.waitForSelector(".cd-set-page .cd-tools .cd-tl-row");
    await page.waitForSelector(".cd-set-page .cd-rules");
    assert.equal(at(page), "/settings/permissions");
    assert.equal(await page.textContent(".cd-set-sub"), "Rules");
    assert.equal(await page.$$eval(".cd-page", (x) => x.length), 1);
    await shot(page, "tools");
    await page.click('.cd-set-item[data-set="github"]');
    await page.waitForSelector(".cd-set-page .cd-settings .cd-set-ghpart:not([hidden])");
    assert.equal(at(page), "/settings/github");
    await shot(page, "github");
    await page.click('.cd-set-item[data-set="appearance"]');
    await page.waitForSelector("#cdSetTheme");
    await shot(page, "appearance");
    await page.goBack();
    await page.waitForSelector(".cd-set-page .cd-set-ghpart:not([hidden])");
    await page.click(".cd-set-back");
    await page.waitForFunction(() => !document.querySelector(".cd-page") && location.pathname === "/");
    assert.ok(await page.isVisible("#gfSideWrap"));
    // (The name opens it too; Escape leaves.)
    await page.click("#gfEmail");
    await page.waitForSelector(".cd-set-page .cd-set-profile");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".cd-page") && location.pathname === "/");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("settings: old addresses redirect to sections; Plugins opens Skills; Sign out; theme", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser, "/tools");
    await page.waitForSelector(".cd-set-page .cd-tools .cd-tl-row", { timeout: 15000 });
    assert.equal(at(page), "/settings/permissions");
    for (const [from, to, sel] of [["/memory", "/settings/memory", ".cd-memory"], ["/settings", "/settings/profile", ".cd-set-profile"], ["/notifications", "/settings/notifications", ".cd-notify"], ["/permission-rules", "/settings/permissions", ".cd-tools"], ["/settings/tools", "/settings/permissions", ".cd-tools"], ["/permissions", "/settings/permissions", ".cd-tools"]]) {
      await page.goto("https://gofarther.test" + from, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".cd-set-page " + sel, { timeout: 15000 });
      assert.equal(at(page), to, from);
      await shot(page, to.split("/").pop());
    }
    await page.click(".cd-set-back");
    await page.waitForFunction(() => !document.querySelector(".cd-page"));
    await page.click("#cdSidePlugins");
    // (Since 2026-12-12: the Plugins page on its Plugins tab; /connectors now opens its Connectors tab, pluginstabs-1212.)
    await page.waitForSelector(".cd-page .pgx");
    assert.equal(at(page), "/plugins");
    await page.click('[data-hub-tab="skills"]');
    await page.waitForSelector(".cd-page .sk [data-sk-open]");
    assert.equal(at(page), "/plugins/skills");
    await page.click("#gfGear");
    await page.click('.cd-set-item[data-set="appearance"]');
    await page.selectOption("#cdSetTheme", "dark");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(43, 42, 39)");
    await page.selectOption("#cdSetTheme", "light");
    assert.equal(await page.evaluate(() => localStorage.getItem("gf_theme")), null);
    await page.click('.cd-set-item[data-set="profile"]');
    await page.click("#cdSetOut");
    await page.waitForFunction(() => location.pathname === "/" && !document.querySelector(".cd-set-page") || window.__out === 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
