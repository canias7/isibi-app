// THE CHAT ROW'S MENU AND A WIDER SIDEBAR (owner, 2026-12-11):
//   RM1  The ⋯ menu has Rename, Pin, a line, then Delete in red; no Archive in it, no × on the row.
//   RM2  Rename turns the row's name into a box in the sidebar: Enter saves (POST title), Esc puts it back, at most 80.
//   RM3  Pin moves the chat to a "Pinned" group above Recents, kept under gf_pinned; the menu then says Unpin.
//   RM4  Delete asks "Delete this chat? This can't be undone." with Cancel and Delete, then deletes.
//   RM5  The sidebar is 276px wide on a wide screen; the chat box is not under it at 960x600 or 1280x800.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const PUB = new URL("../public/", import.meta.url).pathname;
const CSS = readFileSync(new URL("../public/app.css", import.meta.url), "utf8");
const MENUS = readFileSync(new URL("../public/mate-skills.css", import.meta.url), "utf8"); // (every small menu's look)
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = !chromium && "playwright not installed";
const SHOTS = process.env.ROWMENU_SHOTS || "";

test("RM0 the source: no × remove button, no Archive item written in for every chat, red Delete, 276px sidebar", () => {
  assert.doesNotMatch(PAGE, /class="gf-x"/);
  assert.doesNotMatch(PAGE, /data-archive="/);
  assert.match(MENUS, /\.gf-menu :is\([^)]*\.gf-rowmenu-del[^)]*\) \{ color: var\(--mks-red\); \}/);
  assert.match(CSS, /^\.gf-sidewrap \{[^}]*flex-direction: column;[^}]*width: 276px;/m);
  assert.match(PAGE, /maxlength="80" aria-label="Chat name"/);
  assert.match(PAGE, /localStorage\.getItem\('gf_pinned'/);
});

async function openPage(browser, size = { width: 1280, height: 800 }) {
  const ORIGIN = "https://gofarther.test";
  const at = Date.now();
  const st = { posts: [], deletes: [] };
  const titles = { c1: "Fix the login page", c2: "Add dark mode", c3: "Write the README" };
  const gone = new Set();
  const list = () => Object.keys(titles).filter((id) => !gone.has(id)).map((id, i) => ({ id, title: titles[id], repo: "ana/shop", status: "idle", at: at - i * 1000 }));
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e) + (process.env.RM_DEBUG ? e.stack : "")));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    const m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const id = (u.pathname.match(/^\/api\/coder\/projects\/([^/]+)$/) || [])[1];
      let body = {};
      if (m === "DELETE" && id) { st.deletes.push(id); gone.add(id); body = { ok: true }; }
      else if (m === "POST" && id) { const b = JSON.parse(route.request().postData() || "{}"); st.posts.push([id, b]); if (b.title) titles[id] = b.title; body = { project: { id, title: titles[id] } }; }
      else if (m === "GET" && id) body = { project: { id, title: titles[id], repo: "ana/shop", base: "main", branch: "coder/" + id, status: "idle", mode: "default", turn: 1, at }, events: [], queue: [] };
      else body = { "/api/coder/github": { connected: true, login: "ana" }, "/api/coder/projects": { projects: list() }, "/api/coder/settings": { prefs: {} } }[u.pathname] || {};
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.gf-item[data-chat="c2"]', { timeout: 15000 });
  return { page, st, errors };
}
const openMenu = async (page, id) => { await page.hover('.gf-item[data-chat="' + id + '"]'); await page.click('.gf-item[data-chat="' + id + '"] [data-rowmenu]'); await page.waitForSelector(".gf-rowmenu"); };

test("RM1-RM4 the row menu in the browser", { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, st, errors } = await openPage(browser);
    assert.equal(await page.$(".gf-x"), null, "no × on the row");
    await openMenu(page, "c2");
    const items = await page.$$eval(".gf-rowmenu > *", (n) => n.map((x) => (x.getAttribute("role") === "separator" ? "---" : x.textContent)));
    // (The website's chats run in the cloud, and those can be archived since 2026-12-24.)
    assert.deepEqual(items, ["Rename", "Pin", "Archive", "---", "Delete"]);
    assert.equal(await page.$eval(".gf-rowmenu-del", (b) => getComputedStyle(b).color), "rgb(200, 48, 44)");
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, "rowmenu-built-1.png") }); }
    // RM3 Pin
    await page.click(".gf-rowmenu [data-pin]");
    await page.waitForSelector('#cdPinned .gf-item[data-chat="c2"]');
    assert.equal(await page.textContent("#cdPinned .gf-pin-h"), "Pinned");
    assert.equal(await page.$('#gfRecents .gf-item[data-chat="c2"]'), null);
    assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem("gf_pinned"))), ["c2"]);
    const y = await page.evaluate(() => [document.getElementById("cdPinned").getBoundingClientRect().top, document.querySelector(".gf-rec:not(.gf-pin-h)").getBoundingClientRect().top]);
    assert.ok(y[0] < y[1], "Pinned is above Recents");
    await openMenu(page, "c2");
    assert.equal(await page.textContent(".gf-rowmenu [data-pin]"), "Unpin");
    await page.keyboard.press("Escape");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "rowmenu-built-2.png") });
    // RM2 Rename: Esc puts it back, Enter saves.
    await openMenu(page, "c1");
    await page.click(".gf-rowmenu [data-rename]");
    await page.waitForSelector("#cdSideRenameIn");
    assert.equal(await page.getAttribute("#cdSideRenameIn", "maxlength"), "80");
    await page.fill("#cdSideRenameIn", "Nope");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("cdSideRenameIn"));
    assert.equal(st.posts.length, 0);
    await openMenu(page, "c1");
    await page.click(".gf-rowmenu [data-rename]");
    await page.fill("#cdSideRenameIn", "Login page fix");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => /Login page fix/.test(document.querySelector('.gf-item[data-chat="c1"]').textContent));
    assert.deepEqual(st.posts, [["c1", { title: "Login page fix" }]]);
    // RM4 Delete asks first; Cancel keeps it, Delete deletes.
    await openMenu(page, "c3");
    await page.click(".gf-rowmenu [data-delete]");
    await page.waitForSelector(".cd-sure-title");
    assert.equal(await page.textContent(".cd-sure-title"), "Delete this chat?");
    assert.match(await page.textContent(".cd-sure-text"), /^This can't be undone\./);
    assert.equal(await page.textContent(".cd-sure-no"), "Cancel");
    assert.equal(await page.textContent(".cd-sure-yes"), "Delete");
    await page.click(".cd-sure-no");
    assert.deepEqual(st.deletes, []);
    await openMenu(page, "c3");
    await page.click(".gf-rowmenu [data-delete]");
    await page.click(".cd-sure-yes");
    await page.waitForFunction(() => !document.querySelector('.gf-item[data-chat="c3"]'), null, { timeout: 5000 });
    assert.deepEqual(st.deletes, ["c3"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

for (const size of [{ width: 960, height: 600 }, { width: 1280, height: 800 }]) {
  test("RM5 the sidebar is 276px and the chat box clears it at " + size.width + "x" + size.height, { skip }, async () => {
    const browser = await chromium.launch();
    try {
      const { page, errors } = await openPage(browser, size);
      const side = await page.$eval(".gf-sidewrap", (e) => e.getBoundingClientRect().width);
      assert.equal(Math.round(side), 276);
      const box = await page.evaluate(() => { const b = [...document.querySelectorAll("textarea")].find((t) => t.getClientRects().length && t.getBoundingClientRect().width > 50); return b ? b.getBoundingClientRect().left : null; });
      if (box !== null) assert.ok(box >= 300, "the message box starts right of the sidebar: " + box);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll");
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

test("RM6 the settings screen fits beside the 276px sidebar at 960x600 and 1280x800", { skip }, async () => {
  const browser = await chromium.launch();
  try {
    for (const size of [{ width: 960, height: 600 }, { width: 1280, height: 800 }]) {
      const { page, errors } = await openPage(browser, size);
      await page.click("#gfGear");
      await page.waitForSelector(".cd-set-nav", { timeout: 5000 });
      await page.waitForTimeout(600);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "rowmenu-settings-" + size.width + ".png") });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll at " + size.width);
      const r = await page.$eval(".cd-set-nav", (n) => { const a = n.getBoundingClientRect(); return [a.left, a.right]; });
      assert.ok(r[1] <= size.width, "the settings menu fits: " + r);
      assert.deepEqual(errors, []);
    }
  } finally { await browser.close(); }
});
