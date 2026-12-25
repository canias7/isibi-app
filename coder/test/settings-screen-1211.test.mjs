// THE SETTINGS SCREEN (owner's approved design, 2026-12-11): the gear, the avatar and the name open a full-page settings
// screen whose own left menu takes the sidebar's place (Account: Profile; App: General (with Notifications and Appearance since 2026-12-13), Tools &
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

test("settings: the account pop-up, More and Plugins' drop-down are gone", () => {
  const html = read("index.html"), js = read("coder.js"), app = read("app.js");
  assert.doesNotMatch(html, /id="gfMenu"|id="gfOut"|id="gfSettings"/);
  assert.doesNotMatch(app, /gfMenu/);
  // (A new More, holding Permissions, came back to the sidebar on 2026-12-17 at the owner's word: perm-sidebar-1217.)
  assert.doesNotMatch(js, /SIDE_PLUGINS|sidePlugins|gf-sinfo/);
  // (Delete account, 2026-12-24: there was no way to delete one when this was written; the server has had one since 2026-12-19, and the
  // Privacy page sends people to it. In an app window from before the new layout the voice view's own Profile has it: as-a-person-1224 AP15.)
  assert.match(js, /else if \(!window\.gofartherDesktop\) deleteRow\(\);/);
  assert.match(js, /\['Account', \[\['profile', 'Profile'/);
  // (Connectors left Settings on 2026-12-12: only the Plugins page's Connectors tab.)
  // (Memory and GitHub left Settings on 2026-12-13: Memory is in the sidebar, GitHub on Plugins > Connectors.)
  assert.doesNotMatch(js, /\['Connections', \[\['github', 'GitHub', 'github'\]\]\]/);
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
    assert.deepEqual(await page.$$eval(".cd-set-group", (x) => x.map((y) => y.textContent)), ["Account", "App"]);
    assert.deepEqual(await page.$$eval(".cd-set-item", (x) => x.map((y) => y.textContent)), ["Profile", "General", "Activity"]); // (Activity 2026-12-19) (Permissions left for the sidebar's More, 2026-12-17)
    assert.equal(await page.textContent("#cdSetName"), "Ana Silva");
    assert.equal(await page.textContent("#cdSetMail"), "ana@test.dev");
    assert.equal(await page.textContent("#cdSetProv"), "Google");
    assert.equal(await page.textContent("#cdSetGhLogin"), "Connected as ana");
    assert.match(await page.textContent(".cd-set-profile"), /Free while testing/);
    assert.equal(await page.locator("#cdSetDelOpen").count(), 1); assert.equal(await page.locator("#cdSetDelGo").count(), 0); // (one press only opens it)
    await shot(page, "profile");
    await page.click('.cd-set-item[data-set="settings"]');
    await page.waitForSelector(".cd-set-page .cd-settings #cdSetStop");
    assert.equal(at(page), "/settings/general");
    assert.equal(await page.isVisible(".cd-settings .cd-set-ghpart"), false, "GitHub rows are in their own section");
    await shot(page, "general");
    // (Appearance is a section of General since 2026-12-13.)
    await page.click('.cd-set-item[data-set="profile"]');
    await page.waitForSelector(".cd-set-page .cd-set-profile");
    await page.click('.cd-set-item[data-set="settings"]');
    await page.waitForSelector(".cd-set-genpart #cdSetTheme");
    await shot(page, "appearance");
    await page.goBack();
    await page.waitForSelector(".cd-set-page .cd-set-profile");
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
    // (The Permissions addresses open its own page since 2026-12-17, not a Settings section.)
    const { page, errors } = await openApp(browser, "/tools");
    await page.waitForSelector('.cd-page[data-page="permissions"] .cd-tools .cd-pm-fold', { timeout: 15000 });
    assert.equal(at(page), "/permissions");
    for (const from of ["/permission-rules", "/settings/tools", "/settings/permissions", "/permissions"]) {
      await page.goto("https://gofarther.test" + from, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('.cd-page[data-page="permissions"] .cd-tools', { timeout: 15000 });
      assert.equal(at(page), "/permissions", from);
      assert.equal(await page.locator(".cd-set-page").count(), 0, from);
    }
    for (const [from, to, sel] of [["/settings", "/settings/profile", ".cd-set-profile"], ["/notifications", "/settings/general", ".cd-settings #cdSetNotifyHead"], ["/settings/notifications", "/settings/general", ".cd-settings #cdSetNotifyHead"], ["/settings/appearance", "/settings/general", ".cd-settings #cdSetTheme"]]) {
      await page.goto("https://gofarther.test" + from, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".cd-set-page " + sel, { timeout: 15000 });
      assert.equal(at(page), to, from);
      await shot(page, to.split("/").pop());
    }
    await page.click(".cd-set-back");
    await page.waitForFunction(() => !document.querySelector(".cd-page"));
    await page.click("#cdSidePlugins");
    // (Since 2026-12-13: the Plugins page opens on its Skills tab; it has no Plugins tab, pluginstabs-1212.)
    await page.waitForSelector(".cd-page .pgx");
    assert.equal(at(page), "/plugins/skills");
    await page.click('[data-hub-tab="skills"]');
    await page.waitForSelector(".cd-page .sk [data-sk-open]");
    assert.equal(at(page), "/plugins/skills");
    await page.click("#gfGear");
    await page.click('.cd-set-item[data-set="settings"]');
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

// GENERAL, DESIGN "1" (owner, 2026-12-13): Notifications and Appearance are sections of General (no menu items of their own);
// grey uppercase labels, each section a white rounded card of rows, switches (36x20, dark when on) in place of checkboxes.
test("settings: General holds Notifications then Appearance, as cards of rows with switches", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser, "/settings/general");
    await page.waitForSelector(".cd-set-page .cd-settings #cdSetNotifyHead");
    const heads = await page.$$eval(".cd-set-genpart > .cd-set-head", (x) => x.map((y) => y.textContent));
    // (2026-12-14 to 12-15 General started with "Files outside your folders"; since 2026-12-15 that is a row on the
    // Permissions page, Folders, so General starts with Notifications again.)
    assert.deepEqual(heads.slice(0, 4), ["Notifications", "Appearance", "Chats", "Commands"]); // (Chats: Keep chats for, 2026-12-19)
    const head = await page.$eval("#cdSetNotifyHead", (h) => { const c = getComputedStyle(h); return [c.textTransform, c.fontSize, c.letterSpacing]; });
    assert.deepEqual(head, ["uppercase", "12px", "0.6px"]);
    const rows = await page.$$eval("#cdSetNotifyHead + .cd-set-gcard > *", (x) => x.map((y) => y.querySelector("b").textContent));
    assert.deepEqual(rows, ["On for this computer", "When a job finishes", "When Coder needs you"]);
    const card = await page.$eval("#cdSetNotifyHead + .cd-set-gcard", (c) => { const s = getComputedStyle(c); return [s.borderRadius, s.borderTopWidth, s.backgroundColor]; });
    assert.deepEqual(card, ["12px", "1px", "rgb(255, 255, 255)"]);
    assert.ok(await page.$("#cdSetAppearHead + .cd-set-gcard #cdSetTheme"), "the theme row in its card");
    // Every checkbox in General's cards is a switch, its control on the right.
    const sw = await page.$eval("#cdSetStop", (i) => { const s = getComputedStyle(i), r = i.getBoundingClientRect(), t = i.parentElement.querySelector("span").getBoundingClientRect(); return [s.appearance, Math.round(r.width), Math.round(r.height), s.backgroundColor, r.left > t.left]; });
    assert.deepEqual(sw, ["none", 36, 20, "rgb(31, 30, 29)", true]);
    assert.equal(await page.$$eval(".cd-set-genpart .cd-notify-sw", (x) => x.filter((l) => !l.closest(".cd-set-gcard") && !l.closest("details")).length), 0);
    // A notification switch saves through /push/settings, as on the old page.
    await page.click("#cdPushDecides");
    await page.waitForSelector("#cdNotifyNote");
    assert.equal(await page.textContent("#cdNotifyNote"), "Saved.");
    assert.equal(await page.isChecked("#cdPushDecides"), true);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "general-built.png"), fullPage: false });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
