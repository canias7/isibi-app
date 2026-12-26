// THE PROFILE MOVES TO THE VOICE VIEW (owner, 2026-12-19, voice first stage 3): in the desktop app, Settings has no Profile any
// more (it opens on General; /settings/profile leads there); the voice view's Profile panel changes the name and photo with
// the app's own sign-in (desktop/voice-profile.js) and the page reads its profile again after. The website keeps Settings >
// Profile as it was.
//   VP1  the website: Settings lists Profile and General and opens on Profile
//   VP2  the desktop app: Settings lists General only and opens on it; /settings/profile opens General
//   VP3  the desktop app: a change made in the voice view's Profile is read again by the page (the voice bridge's profileReload)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };

async function open(browser, { desktop = false, at = "/" } = {}) {
  const store = { name: "", photo: false, posts: [] };
  const api = (m, p, body) => {
    if (p === "/api/coder/profile" && m === "GET") return [200, { ok: true, name: store.name, photo: store.photo, photoAt: store.photo ? 1 : 0 }];
    if (p === "/api/coder/profile" && m === "POST") { store.name = String(body.name || ""); store.posts.push(["name", store.name]); return [200, { ok: true, name: store.name }]; }
    if (p === "/api/coder/profile/photo" && m === "POST") { store.photo = true; store.posts.push(["photo"]); return [200, { ok: true, photoAt: 2 }]; }
    if (p === "/api/coder/profile/photo" && m === "DELETE") { store.photo = false; store.posts.push(["rmphoto"]); return [200, { ok: true }]; }
    if (p === "/api/test-signed-out") { store.out = (store.out || 0) + 1; return [200, {}]; }
    return [200, ({ "GET /api/coder/projects": { projects: [] }, "GET /api/coder/github": { connected: false } })[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'email', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => { await fetch('/api/test-signed-out', { method: 'POST' }); return true; }, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: 1 });
  if (desktop) await ctx.addInitScript(() => {
    window.__replies = {};
    window.gofartherDesktop = { voice: { onCmd: (fn) => { window.__cmd = fn; return () => {}; }, reply: async (id, v) => { window.__replies[id] = v; if (window.__reply) window.__reply(id, v); return true; }, event: async () => true, show: async () => true, settings: async () => ({}), save: async () => ({}) } };
  });
  const page = await ctx.newPage();
  const replies = {};
  await page.exposeFunction("__reply", (id, v) => { replies[id] = v; });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { let b = {}; try { b = JSON.parse(route.request().postData() || "{}"); } catch { b = {}; } const [st, out] = api(m, u.pathname, b); return route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(out) }); }
    const file = path.join(PUB, u.pathname === "/" || /^\/(settings)(\/|$)/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  return { page, errors, store, replies };
}
const items = (page) => page.$$eval(".cd-set-item", (x) => x.map((b) => b.textContent.trim()));

test("VP1 the website: Settings opens on General, with Two-step sign-in and Delete account; Edit profile has its own address", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:settings")));
    await page.waitForSelector(".cd-set-page");
    assert.deepEqual(await items(page), ["General", "Help", "Sign out"]);
    assert.equal(new URL(page.url()).pathname, "/settings/general");
    assert.equal(await page.locator('.ac-row[data-ac="two-step"], .ac-row[data-ac="delete-account"]').count(), 2);
    const own = await open(browser, { at: "/settings/profile" }); await own.page.waitForSelector(".cd-set-profile", { timeout: 15000 }); assert.equal(new URL(own.page.url()).pathname, "/settings/profile");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("VP2 the desktop app: Settings has no Profile and opens on General; /settings/profile and /settings open General", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, { desktop: true });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:settings")));
    await page.waitForSelector(".cd-set-page");
    assert.deepEqual(await items(page), ["General", "Help"]);
    assert.equal(await page.locator('.ac-row[data-ac="two-step"], .ac-row[data-ac="delete-account"], .ac-row[data-ac="out"]').count(), 0, "those are in the voice view's own Profile");
    assert.equal(new URL(page.url()).pathname, "/settings/general");
    assert.equal(await page.locator(".cd-set-profile").count(), 0, "no Profile section");
    for (const at of ["/settings/profile", "/settings"]) {
      const o = await open(browser, { desktop: true, at });
      await o.page.waitForSelector(".cd-set-page", { timeout: 15000 });
      assert.deepEqual(await items(o.page), ["General", "Help"], at);
      assert.equal(await o.page.locator(".cd-set-profile").count(), 0, at);
      assert.deepEqual(o.errors, [], at);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("VP3 the desktop app: a change made in the voice view's Profile is read again here (profileReload), so the sidebar shows it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, store, replies } = await open(browser, { desktop: true });
    await page.waitForFunction(() => typeof window.__cmd === "function");
    await page.waitForFunction(() => window.gfProfile && window.gfProfile.get().name === "Ana");
    store.name = "Ana Maria"; // (changed in the voice view, through the app: voice-profile.js)
    await page.evaluate(() => window.__cmd({ id: "v1", op: "profileReload", args: {} }));
    for (let i = 0; i < 100 && !("v1" in replies); i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(replies.v1, { ok: true });
    assert.equal(await page.evaluate(() => window.gfProfile.get().name), "Ana Maria");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
