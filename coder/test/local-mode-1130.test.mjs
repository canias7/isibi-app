// LOCAL MODE, PHASE 1 (2026-11-30; docs/local-mode-plan.md): the New chat screen's Cloud | Local switch (the owner's
// Option A), the Local folder list, the "Trust this folder?" dialog, and the locked ☁ / 🖥 chip in an existing chat.
// Local works only inside the desktop app (its preload's `local` bridge); in a plain browser it is shown but disabled.
// A Local chat starts from Start (phase 2, 2026-11-30: local-mode-1130b.test.mjs and the browser checks there).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const preload = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");

test("LM1 the page finds Local only through the desktop app's bridge", () => {
  assert.match(page, /const DESKTOP_LOCAL = typeof window !== 'undefined' && window\.gofartherDesktop && window\.gofartherDesktop\.local \?/);
  // (2026-12-03: the Cloud | Local switch was deleted with the rest of the cloud.)
  assert.doesNotMatch(page, /whereNow|data-where/);
});

test("LM2 the switch is on New chat only (the Repositories page left 2026-12-04)", () => {
  // (2026-12-03, "nothing from the cloud shown": the Cloud | Local switch is gone from the page; the desktop app's New chat is
  // the local one, a browser's is the repository list.)
  // (2026-12-04: the browser's cloud repository list is gone too; outside the desktop app the page points to it.)
  assert.doesNotMatch(page, /New chat: pick a repository/);
  assert.match(page, /return centerHTML\(playFig\(\) \+ '<b class="cd-title">Open the desktop app to start a chat<\/b>/);
  assert.doesNotMatch(page, /playFig\(\) \+ whereHTML\(\) \+ '<b class="cd-title">/);
  assert.match(page, /if \(DESKTOP_LOCAL && !GLOOPY\) \{ if \(!S\.local\) setTimeout\(loadLocal, 0\); return newLocalHTML\(\) \+ trustHTML\(\); \}/);
});

test("LM3 the wording: trust dialog, desktop app open; no Claude names; the old folder list and Start are gone", () => {
  for (const s of ["desktop app open", "Trust this folder?", "Trust folder", "Cancel"]) assert.ok(page.includes(s), s);
  for (const s of ["Open the desktop app to use Local", "New chat: pick a folder", 'id="cdLocalStart"']) assert.equal(page.includes(s), false, s);
});

test("LM4 an existing chat no longer shows a Cloud or Local chip (2026-12-03: nothing from the cloud shown)", () => {
  assert.doesNotMatch(page, /class="cd-where-lock"/);
});

test("LM5 dark styles for the trust dialog; none left for the deleted switch and folder list", () => {
  assert.ok(css.includes("#gfApp .cd-trust"));
  for (const s of [".cd-where", ".cd-folder"]) assert.equal(css.includes("#gfApp " + s), false, s);
});

test("LM6 the desktop bridge: five calls, each checked to come from the app's own pages", () => {
  for (const c of ["info", "recent", "choose", "trust", "forget"]) assert.match(preload, new RegExp(c + ": \\(p?\\) => ipcRenderer\\.invoke\\(\"local:" + c + "\""));
  for (const c of ["info", "recent", "choose", "trust", "forget"]) assert.match(main, new RegExp('ipcMain\\.handle\\("local:' + c + '", allowed\\('));
  assert.match(main, /dialog\.showOpenDialog\(win, \{ title: "Choose a folder to work in", properties: \["openDirectory", "createDirectory"\] \}\)/);
});

// ---- In Chromium ----
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LOCAL_MODE_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "local-mode-1130-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
// The desktop app's bridge, stubbed: two remembered folders (one trusted), a folder dialog that gives a third.
const BRIDGE = `(() => { const F = [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }, { path: '/Users/ana/projects/notes', label: '~/projects/notes', name: 'notes', trusted: false }];
  window.__trusted = []; window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', platform: 'darwin' }), recent: async () => F.map((x) => ({ ...x })),
  choose: async () => { const f = { path: '/Users/ana/projects/new app', label: '~/projects/new app', name: 'new app', trusted: false }; if (!F.some((x) => x.path === f.path)) F.unshift(f); return { ...f }; },
  trust: async (p) => { const f = F.find((x) => x.path === p); if (!f) return false; f.trusted = true; window.__trusted.push(p); return true; }, forget: async () => true } }; })();`;

async function site(browser, { desktop, dark } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch {} }); // (Dark is chosen on the device since 2026-12-11; the computer's own setting is no longer followed.)
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  if (desktop) await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }, { repo: "ana/notes", private: true }] },
        "GET /api/coder/projects": { projects: [{ id: "c1", title: "Fix the cart", repo: "ana/shop", at: Date.now() }] },
        "GET /api/coder/projects/c1": { project: { id: "c1", title: "Fix the cart", repo: "ana/shop", branch: "coder/fix-cart", at: Date.now() }, events: [{ type: "user", text: "Fix the cart" }, { type: "answer", text: "Done." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  // (2026-12-03: the desktop's new chat is the new-chat screen, with no Cloud | Local switch.)
  if (desktop) await p.waitForSelector("#cdNlForm", { timeout: 15000 });
  else await p.waitForSelector("#cdNeedDesktop", { timeout: 15000 });
  return { ctx, p, errors };
}

test("browser: in the desktop app, Local lists folders, asks to trust a new one, and Start is ready", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: true });
    // (2026-12-03: no Cloud | Local switch and no folder list; the new-chat screen's chips instead.)
    assert.equal(await p.$("[data-where]"), null);
    assert.equal(await p.$(".cd-repo"), null);
    // (Waited for: the line says "Connecting to this computer…" until the desktop app has answered.)
    await p.waitForSelector(".cd-local-conn:has-text('Connected')");
    assert.match(await p.textContent(".cd-local-conn"), /Connected: Ana’s MacBook · desktop app open/);
    await shot(p, "2-local-desktop");
    // Open folder…: the app's dialog gives a new one, which asks; Cancel leaves it untrusted.
    await p.click("#cdNlOpenFolder");
    await p.waitForSelector("#cdTrustWrap");
    assert.equal(await p.textContent(".cd-trust-path"), "/Users/ana/projects/new app");
    await p.click("#cdTrustNo");
    await p.waitForSelector("#cdTrustWrap", { state: "detached" });
    assert.deepEqual(await p.evaluate(() => window.__trusted), []);
    // Again, and Trust folder trusts and picks it: the chip shows its name.
    await p.click("#cdNlOpenFolder");
    await p.waitForSelector("#cdTrustWrap");
    await shot(p, "4-trust");
    await p.click("#cdTrustYes");
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").includes("new app"));
    assert.deepEqual(await p.evaluate(() => window.__trusted), ["/Users/ana/projects/new app"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: in a plain browser, New chat has no Cloud | Local switch and a chat has no Cloud chip (2026-12-03)", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: false });
    await p.waitForSelector(".cd-title");
    assert.equal(await p.textContent(".cd-title"), "Open the desktop app to start a chat");
    assert.equal(await p.$('[data-where="local"]'), null, "no switch");
    await shot(p, "3-no-switch");
    await p.click('.gf-item[data-chat="c1"]');
    await p.waitForSelector(".cd-thread, .cd-log", { timeout: 10000 });
    assert.equal(await p.$(".cd-where-lock"), null, "no Cloud chip");
    assert.equal(await p.$(".cd-where"), null, "no switch in an existing chat");
    await shot(p, "5-locked");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: dark mode, Local in the desktop app", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: true, dark: true });
    await p.waitForSelector(".cd-nl-ptab");
    // (Read in the page from the element that is there now: the page redraws while it loads, and a handle taken a moment
    // earlier is of an element already replaced, whose colour reads as "". Seen on the deploy's runner, 2026-12-05.)
    const bg = await p.waitForFunction(() => { const e = document.querySelector(".cd-nl-ptab"); const c = e && e.isConnected ? getComputedStyle(e).backgroundColor : ""; return c === "rgb(37, 37, 37)" ? c : false; }, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => p.evaluate(() => { const e = document.querySelector(".cd-nl-ptab"); return e ? getComputedStyle(e).backgroundColor : "(none)"; }));
    assert.equal(bg, "rgb(37, 37, 37)");
    await shot(p, "6-local-dark");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
