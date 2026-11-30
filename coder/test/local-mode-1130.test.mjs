// LOCAL MODE, PHASE 1 (2026-11-30; docs/local-mode-plan.md): the New chat screen's Cloud | Local switch (the owner's
// Option A), the Local folder list, the "Trust this folder?" dialog, and the locked ☁ / 🖥 chip in an existing chat.
// Local works only inside the desktop app (its preload's `local` bridge); in a plain browser it is shown but disabled.
// A Local chat can't be started yet: Start says "Local chats are coming next".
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
  assert.match(page, /const whereNow = \(\) => \(S\.where === 'local' && DESKTOP_LOCAL \? 'local' : 'cloud'\);/);
  assert.match(page, /if \(w === 'local' && !DESKTOP_LOCAL\) return;/);
});

test("LM2 the switch is on New chat only, never on the Repositories page", () => {
  assert.match(page, /playFig\(\) \+ whereHTML\(\) \+ '<b class="cd-title">New chat: pick a repository<\/b>'/);
  assert.match(page, /if \(mode !== 'repos' && whereNow\(\) === 'local'\) return centerHTML\(playFig\(\) \+ whereHTML\(\) \+ localHTML\(\)\) \+ trustHTML\(\);/);
});

test("LM3 the wording: hint, folder list, Start not yet, trust dialog; no Claude names", () => {
  for (const s of ["Open the desktop app to use Local", "New chat: pick a folder", "Choose a folder to work in…", "desktop app open", "Local chats are coming next", "Trust this folder?", "Trust folder", "Cancel"]) assert.ok(page.includes(s), s);
  const start = page.indexOf("  // CLOUD | LOCAL (2026-11-30");
  const end = page.indexOf("  function pickHTML(mode) {");
  const ui = page.slice(start, end).split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.doesNotMatch(ui, /Claude/);
  assert.match(page, /id="cdLocalStart" disabled aria-disabled="true">Local chats are coming next</);
});

test("LM4 an existing chat shows where it runs, locked", () => {
  assert.match(page, /p\.where === 'local' \? '<span class="cd-where-lock"[^\n]*🖥 Local' \+ LOCK_IC/);
  assert.match(page, /: '<span class="cd-where-lock"[^\n]*☁ Cloud' \+ LOCK_IC/);
});

test("LM5 dark styles for the switch, folders and dialog", () => {
  const dark = css.slice(css.indexOf("/* CLOUD | LOCAL (local mode"));
  for (const s of [".cd-where-opt.on", ".cd-folder", ".cd-trust", ".cd-where-lock"]) assert.ok(dark.includes("#gfApp " + s), s);
  assert.match(dark, /@media \(prefers-color-scheme: dark\)/);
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
  await p.waitForSelector(".cd-where", { timeout: 15000 });
  await p.waitForSelector(".cd-repo", { timeout: 15000 });
  return { ctx, p, errors };
}

test("browser: in the desktop app, Local lists folders, asks to trust a new one, and can't start yet", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: true });
    assert.equal(await p.getAttribute('[data-where="cloud"]', "aria-checked"), "true");
    assert.equal(await p.$eval('[data-where="local"]', (b) => b.disabled), false);
    assert.equal(await p.$(".cd-where-hint"), null);
    await shot(p, "1-cloud");
    await p.click('[data-where="local"]');
    await p.waitForSelector(".cd-folder[data-folder]");
    assert.equal(await p.textContent(".cd-title"), "New chat: pick a folder");
    assert.deepEqual(await p.$$eval(".cd-folder", (l) => l.map((b) => b.textContent)), ["~/projects/shop", "~/projects/notesnot trusted yet", "+Choose a folder to work in…"]);
    assert.match(await p.textContent(".cd-local-conn"), /Connected: Ana’s MacBook · desktop app open/);
    assert.equal(await p.$(".cd-repo"), null);
    // A trusted folder is picked at once; Start says Local chats are next.
    await p.click('[data-folder="/Users/ana/projects/shop"]');
    await p.waitForSelector("#cdLocalStart");
    assert.equal(await p.$eval("#cdLocalStart", (b) => [b.disabled, b.textContent].join("|")), "true|Local chats are coming next");
    assert.equal(await p.$("#cdTrustWrap"), null);
    await shot(p, "2-local-desktop");
    // One not trusted yet: the dialog with its path. Cancel leaves it untrusted.
    await p.click('[data-folder="/Users/ana/projects/notes"]');
    await p.waitForSelector("#cdTrustWrap");
    assert.equal(await p.textContent(".cd-trust-path"), "/Users/ana/projects/notes");
    await p.click("#cdTrustNo");
    await p.waitForSelector("#cdTrustWrap", { state: "detached" });
    assert.deepEqual(await p.evaluate(() => window.__trusted), []);
    // Choose a folder…: the app's dialog gives a new one, which asks; Trust folder trusts and picks it.
    await p.click("#cdChooseFolder");
    await p.waitForSelector("#cdTrustWrap");
    assert.equal(await p.textContent(".cd-trust-path"), "/Users/ana/projects/new app");
    await shot(p, "4-trust");
    await p.click("#cdTrustYes");
    await p.waitForSelector('.cd-folder.on[data-folder="/Users/ana/projects/new app"]');
    assert.deepEqual(await p.evaluate(() => window.__trusted), ["/Users/ana/projects/new app"]);
    // Back to Cloud: the repositories again.
    await p.click('[data-where="cloud"]');
    await p.waitForSelector(".cd-repo");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: in a plain browser Local is shown but disabled, with the hint; a chat shows its locked chip", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: false });
    assert.equal(await p.$eval('[data-where="local"]', (b) => b.disabled), true);
    assert.equal(await p.textContent(".cd-where-hint"), "Open the desktop app to use Local");
    await p.click('[data-where="local"]', { force: true });
    assert.equal(await p.textContent(".cd-title"), "New chat: pick a repository");
    assert.equal(await p.getAttribute('[data-where="cloud"]', "aria-checked"), "true");
    await shot(p, "3-local-disabled");
    await p.click('.gf-item[data-chat="c1"]');
    await p.waitForSelector(".cd-where-lock");
    assert.match(await p.textContent(".cd-where-lock"), /☁ Cloud/);
    assert.equal(await p.$(".cd-where"), null, "no switch in an existing chat");
    await shot(p, "5-locked");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: dark mode, Local in the desktop app", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: true, dark: true });
    await p.click('[data-where="local"]');
    await p.waitForSelector(".cd-folder[data-folder]");
    const bg = await p.$eval(".cd-folder", (b) => getComputedStyle(b).backgroundColor);
    assert.equal(bg, "rgb(38, 38, 36)");
    await shot(p, "6-local-dark");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
