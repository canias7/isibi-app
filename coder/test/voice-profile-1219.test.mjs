// THE PROFILE MOVES TO THE VOICE VIEW (owner, 2026-12-19, voice first stage 3): in the desktop app, Settings has no Profile any
// more (it opens on General; /settings/profile leads there), and the voice view's Profile panel asks Coder's page for the
// profile, changes the name and photo and signs out through the voice bridge (vmDo's profile ops, window.gfProfile). The
// website keeps Settings > Profile as it was.
//   VP1  the website: Settings lists Profile and General and opens on Profile
//   VP2  the desktop app: Settings lists General only and opens on it; /settings/profile opens General
//   VP3  the desktop app: the voice bridge's profile, setName, setPhoto, removePhoto and signOut ops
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
// (A 1×1 PNG, as base64.)
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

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

test("VP1 the website keeps Settings > Profile: Settings lists Profile and General and opens on Profile", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:settings")));
    await page.waitForSelector(".cd-set-page");
    assert.deepEqual(await items(page), ["Profile", "General"]);
    assert.equal(new URL(page.url()).pathname, "/settings/profile");
    assert.equal(await page.locator(".cd-set-profile").count(), 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("VP2 the desktop app: Settings has no Profile and opens on General; /settings/profile and /settings open General", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, { desktop: true });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:settings")));
    await page.waitForSelector(".cd-set-page");
    assert.deepEqual(await items(page), ["General"]);
    assert.equal(new URL(page.url()).pathname, "/settings/general");
    assert.equal(await page.locator(".cd-set-profile").count(), 0, "no Profile section");
    for (const at of ["/settings/profile", "/settings"]) {
      const o = await open(browser, { desktop: true, at });
      await o.page.waitForSelector(".cd-set-page", { timeout: 15000 });
      assert.deepEqual(await items(o.page), ["General"], at);
      assert.equal(await o.page.locator(".cd-set-profile").count(), 0, at);
      assert.deepEqual(o.errors, [], at);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("VP3 the desktop app: the voice view's Profile asks the page: profile, setName, setPhoto, removePhoto, signOut", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, store, replies } = await open(browser, { desktop: true });
    await page.waitForFunction(() => typeof window.__cmd === "function");
    const ask = async (id, op, args = {}) => { await page.evaluate(([id, op, args]) => window.__cmd({ id, op, args }), [id, op, args]); for (let i = 0; i < 100 && !(id in replies); i++) await new Promise((r) => setTimeout(r, 100)); return replies[id]; };
    assert.deepEqual(await ask("v1", "profile"), { name: "Ana", email: "ana@test.dev", photo: "", letter: "A", plan: "Free while testing" });
    const n = await ask("v2", "setName", { name: "Ana Maria" });
    assert.equal(n.ok, true); assert.equal(n.name, "Ana Maria");
    assert.deepEqual(store.posts[0], ["name", "Ana Maria"]);
    const bad = await ask("v3", "setName", { name: "a\nb" });
    assert.equal(bad.ok, false); assert.match(bad.error, /line breaks/);
    const ph = await ask("v4", "setPhoto", { data: PNG, type: "image/png" });
    assert.equal(ph.ok, true, JSON.stringify(ph)); assert.match(ph.photo, /^data:image\/jpeg;base64,/, "made small as Settings did");
    assert.deepEqual(store.posts[1], ["photo"]);
    const nope = await ask("v5", "setPhoto", { data: PNG, type: "image/gif" });
    assert.equal(nope.ok, false);
    const rm = await ask("v6", "removePhoto");
    assert.equal(rm.ok, true); assert.equal(rm.photo, "");
    assert.deepEqual(store.posts[2], ["rmphoto"]);
    assert.deepEqual(await ask("v7", "signOut"), { ok: true });
    for (let i = 0; i < 50 && !store.out; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(store.out, 1, "signed out (window.gfSignOut, as Settings' Sign out)");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
