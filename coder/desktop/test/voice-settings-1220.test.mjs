// LIGHT OR DARK AND THE DICTATION LANGUAGE, KEPT BY THE APP (2026-12-20; look.js, voice:look): what an app kept before is sent to
// the page, which takes it at once. In an app that has the page's look (and not the present layout), the page's Settings has no Theme
// row or Dictation language row; the website keeps both. Fakes only, no paid call. VOICE_SET_SHOTS=<dir> saves screenshots.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname, extname } from "node:path";
import { mkdirSync, readFileSync, existsSync, statSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const SHOTS = process.env.VOICE_SET_SHOTS || "";
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const PUB = join(here, "..", "..", "public") + "/";
const LK = require("../look.js");

const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

test("VS1 look.js: the page's own values until one is chosen here; a choice is kept, sent to Coder's page, and wins after", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "look-")), "look.json");
  const pushed = [];
  let page = { theme: "dark", language: "fr" };
  const L = LK.makeLook({ file, ask: async () => page, push: (v) => { pushed.push(v); return true; } });
  let v = await L.get();
  assert.equal(v.theme, "dark"); assert.equal(v.language, "fr");
  assert.deepEqual(v.themes.map((t) => t.name), ["Light", "Dark"]);
  assert.equal(v.langs.length, 20);
  assert.deepEqual(L.saved(), {}, "nothing kept yet");
  v = await L.set({ theme: "light" });
  assert.equal(v.theme, "light"); assert.equal(v.language, "fr", "the page's language kept with it");
  assert.deepEqual(pushed, [{ theme: "light", language: "fr" }], "told to Coder's page at once");
  page = { theme: "dark", language: "de" }; // (the page's own copy no longer counts)
  v = await L.get();
  assert.equal(v.theme, "light"); assert.equal(v.language, "fr");
  v = await L.set({ language: "ja" });
  assert.equal(v.language, "ja");
  assert.deepEqual(pushed.at(-1), { theme: "light", language: "ja" });
  // (Kept on disk: a new start reads it.)
  const L2 = LK.makeLook({ file, ask: async () => null });
  assert.deepEqual(L2.saved(), { theme: "light", language: "ja" });
  // Only known values.
  const bad = await L.set({ theme: "purple", language: "xx" });
  assert.ok(bad.error);
  assert.deepEqual(LK.clean({ theme: "dark", language: "klingon", other: 1 }), { theme: "dark" });
  // Coder closed (no page): the defaults, and a choice is still kept for when it opens.
  const L3 = LK.makeLook({ file: join(mkdtempSync(join(tmpdir(), "look-")), "look.json"), ask: () => null, push: () => false });
  assert.deepEqual([(await L3.get()).theme, (await L3.get()).language], ["light", "en"]);
  assert.equal((await L3.set({ theme: "dark" })).theme, "dark");
  assert.deepEqual(L3.saved(), { theme: "dark", language: "en" });
});

test("VS2 the same languages as Coder's dictation; the app's wiring (the page reads; packed)", () => {
  const box = { window: {} };
  vm.runInNewContext(readFileSync(PUB + "coder-voice.js", "utf8"), box);
  const page = (box.window.CoderVoice || box.CoderVoice || {}).LANGS;
  assert.ok(Array.isArray(page) && page.length, "coder-voice.js's LANGS read");
  assert.deepEqual(LK.LANGS, JSON.parse(JSON.stringify(page)));
  const m = src("main.js");
  assert.match(m, /ipcMain\.handle\("voice:pageLook", allowed\(/);
  assert.match(m, /win\.webContents\.send\("voice:look", v\)/);
  assert.match(m, /voicePage\.ask\("look", \{\}\)/);
  assert.match(src("preload.js"), /look: \(\) => ipcRenderer\.invoke\("voice:pageLook"\)/);
  assert.match(src("preload.js"), /onLook: \(fn\)/);
  assert.ok(JSON.parse(src("package.json")).build.files.includes("look.js"), "look.js packed");
});

// ── CODER'S PAGE ──
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, name + ".png") }); } };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
async function openPage(b, { desktop = false, look = {}, at = "/" } = {}) {
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'email', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: SHOTS ? 2 : 1 });
  if (desktop) await ctx.addInitScript((look) => {
    window.__replies = {};
    window.gofartherDesktop = { voice: { onCmd: (fn) => { window.__cmd = fn; return () => {}; }, reply: async (id, v) => { window.__replies[id] = v; return true; }, event: async () => true, show: async () => true, settings: async () => ({}), save: async () => ({}), look: async () => look, onLook: (fn) => { window.__look = fn; return () => {}; } } };
  }, look);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(({ "GET /api/coder/projects": { projects: [] }, "GET /api/coder/github": { connected: false }, "GET /api/coder/settings": { prefs: {} } })[m + " " + u.pathname] || {}) });
    const file = join(PUB, u.pathname === "/" || /^\/(settings|appearance)(\/|$)/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  return { page, errors, ctx };
}
const openGeneral = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:settings")));
  await page.waitForSelector(".cd-set-page", { timeout: 15000 });
  if (!(await page.$(".cd-set-page .cd-settings #cdSetStop"))) await page.click('.ac-row[data-ac="settings"]');
  await page.waitForSelector(".cd-set-page .cd-settings #cdSetStop", { timeout: 15000 });
};

withPw("VS6 Coder's Settings in the desktop app has no Theme row and no Dictation language row; the website keeps both; /appearance still opens Settings", async (b) => {
  const web = await openPage(b);
  // (Appearance and Voice are pages of their own since 2026-12-26.)
  const to = async (page, k, sel) => { await openGeneral(page); await page.evaluate((x) => window.CoderPage.open(x), k); await page.waitForSelector(".cd-set-page " + sel); };
  await to(web.page, "appearance", "#cdSetTheme");
  assert.equal(await web.page.locator("#cdSetTheme").count(), 1, "the website: Theme");
  await to(web.page, "voice", '[data-voice-set="language"]');
  assert.equal(await web.page.locator('[data-voice-set="language"]').count(), 1, "the website: Dictation language");
  await web.ctx.close();
  const d = await openPage(b, { desktop: true });
  await openGeneral(d.page);
  assert.equal(await d.page.locator("#cdSetTheme").count(), 0, "no Theme row");
  assert.equal(await d.page.locator("#cdSetAppearHead").count(), 0, "no Appearance heading");
  await d.page.evaluate(() => window.CoderPage.open("general")); await d.page.waitForSelector('.ac-row[data-ac="voice"]');
  assert.equal(await d.page.locator('.ac-row[data-ac="appearance"]').count(), 0, "no Appearance row in General");
  await to(d.page, "voice", '[data-voice-set="enabled"]');
  assert.equal(await d.page.locator('[data-voice-set="language"]').count(), 0, "no Dictation language row");
  assert.equal(await d.page.locator('[data-voice-set="enabled"]').count(), 1, "the other dictation rows stay");
  assert.doesNotMatch(await d.page.textContent(".cd-settings"), /Dictation language|Theme/);
  assert.deepEqual(d.errors, []);
  await d.ctx.close();
  const o = await openPage(b, { desktop: true, at: "/appearance" });
  await o.page.waitForSelector(".cd-set-page .cd-settings", { timeout: 15000 });
  assert.equal(new URL(o.page.url()).pathname, "/settings/appearance"); assert.equal(await o.page.locator("#cdSetTheme").count(), 0);
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
});

withPw("VS7 Coder's page takes the app's choice: on opening, and at once on a change (dark or light, the dictation language), saved its usual way; it answers 'look'", async (b) => {
  const { page, errors, ctx } = await openPage(b, { desktop: true, look: { language: "de" } });
  await page.waitForFunction(() => typeof window.__look === "function" && typeof window.__cmd === "function");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("gf_voice") || "{}").language === "de");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
  // The app's "look" question: the page's own values.
  await page.evaluate(() => window.__cmd({ id: "v1", op: "look", args: {} }));
  await page.waitForFunction(() => "v1" in window.__replies);
  assert.deepEqual(await page.evaluate(() => window.__replies.v1), { theme: "light", language: "de" });
  // Dark sent by the app: the page turns dark at once.
  await page.evaluate(() => window.__look({ theme: "dark", language: "ja" }));
  const st = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, saved: localStorage.getItem("gf_theme"), css: (document.getElementById("gfDarkCss") || document.querySelector('link[href="/coder-dark.css"]') || {}).media, lang: window.CoderVoice.settings().language }));
  assert.deepEqual(st, { theme: "dark", saved: "dark", css: "all", lang: "ja" });
  await page.waitForTimeout(300);
  await shot(page, "coder-dark");
  // And back to Light; an unknown value changes nothing.
  await page.evaluate(() => window.__look({ theme: "light", language: "xx" }));
  assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem("gf_theme"), window.CoderVoice.settings().language]), ["light", null, "ja"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});
