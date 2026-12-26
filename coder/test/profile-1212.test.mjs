// CHANGE PHOTO AND EDIT NAME (owner, 2026-12-12): Settings > Profile changes the account's display name and photo, kept per
// account in the bucket (src/coder-profile.mjs); the page's one source is window.gfProfile (public/profile.js), which the
// sidebar footer and the Profile page both draw from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";

const R = await import("../src/coder-routes.mjs");
const P = await import("../src/coder-profile.mjs");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function fakeBucket() {
  const m = new Map();
  return { m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).slice().buffer }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : new Uint8Array(v instanceof ArrayBuffer ? v : v.buffer ? v : v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
const UID = "user-1234567890abcdef";
const ENV = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", APP_ORIGIN: "https://gofarther.dev" };
const as = (id, email) => ({ authUser: async () => ({ id, email }), container: () => null });
async function go(bucket, p, init = {}, who = as(UID, "me@x.y")) {
  const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/profile" + p, init), { ...ENV, CODER_BUCKET: bucket }, {}, who);
  const type = r.headers.get("content-type") || "";
  return { status: r.status, type, headers: r.headers, data: /json/.test(type) ? await r.json() : null, bytes: /json/.test(type) ? null : new Uint8Array(await r.arrayBuffer()) };
}
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const WEBP = new Uint8Array([...new TextEncoder().encode("RIFF"), 4, 0, 0, 0, ...new TextEncoder().encode("WEBPVP8 ")]);
const up = (bytes, type) => ({ method: "POST", headers: { "content-type": type }, body: bytes });

test("profile route: the name is saved per account, trimmed and checked; empty clears it", async () => {
  const b = fakeBucket();
  assert.deepEqual((await go(b, "")).data, { ok: true, name: "", photo: false, photoAt: 0 });
  let x = await go(b, "", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "  Ana  Silva  " }) });
  assert.equal(x.status, 200); assert.equal(x.data.name, "Ana  Silva");
  assert.equal(JSON.parse(b.m.get(P.meKey(UID))).name, "Ana  Silva");
  for (const [bad, why] of [["a\nb", /control/], ["tab\there", /control/], ["\u0007bell", /control/], ["x".repeat(41), /40 characters/], [42, /text/]]) {
    x = await go(b, "", { method: "POST", body: JSON.stringify({ name: bad }) });
    assert.equal(x.status, 400, JSON.stringify(bad)); assert.match(x.data.error, why);
  }
  assert.equal((await go(b, "")).data.name, "Ana  Silva", "a refused name changes nothing");
  assert.equal((await go(b, "", { method: "POST", body: JSON.stringify({ name: "é".repeat(40) }) })).status, 200, "40 characters, counted as characters");
  x = await go(b, "", { method: "POST", body: JSON.stringify({ name: "   " }) });
  assert.equal(x.data.name, ""); assert.equal("name" in JSON.parse(b.m.get(P.meKey(UID))), false);
  assert.equal((await go(b, "", { method: "POST", body: "{nope" })).status, 400);
  assert.equal((await go(b, "", { method: "PUT", body: "{}" })).status, 405);
});

test("profile route: a photo is accepted only as JPEG, PNG or WebP whose bytes match, 200 KB at most; served back only to its owner, privately; removed", async () => {
  const b = fakeBucket();
  for (const [bytes, type] of [[JPEG, "image/jpeg"], [PNG, "image/png"], [WEBP, "image/webp"]]) {
    const x = await go(b, "/photo", up(bytes, type));
    assert.equal(x.status, 200, type); assert.equal(x.data.photo, true); assert.ok(x.data.photoAt > 0);
    const g = await go(b, "/photo");
    assert.equal(g.status, 200); assert.equal(g.type, type);
    assert.deepEqual([...g.bytes], [...bytes]);
    assert.match(g.headers.get("cache-control"), /^private/);
    assert.equal(g.headers.get("x-content-type-options"), "nosniff");
  }
  // (The kinds, the claimed kind against the bytes, the size.)
  assert.equal((await go(b, "/photo", up(JPEG, "image/gif"))).status, 415);
  assert.equal((await go(b, "/photo", up(new TextEncoder().encode("<svg onload=x>"), "image/svg+xml"))).status, 415);
  const lie = await go(b, "/photo", up(new TextEncoder().encode("<html>hello</html>"), "image/png"));
  assert.equal(lie.status, 415); assert.match(lie.data.error, /isn't the picture/);
  assert.equal((await go(b, "/photo", up(PNG, "image/jpeg"))).status, 415, "PNG bytes sent as JPEG");
  const big = new Uint8Array(P.PHOTO_MAX + 1); big.set(JPEG.slice(0, 3));
  assert.equal((await go(b, "/photo", up(big, "image/jpeg"))).status, 413);
  assert.equal((await go(b, "/photo", up(new Uint8Array(0), "image/jpeg"))).status, 400);
  // ANOTHER ACCOUNT sees only its own (none), under its own prefix.
  const other = as("user-other000000000", "me@x.y");
  assert.equal((await go(b, "/photo", {}, other)).status, 404);
  assert.deepEqual((await go(b, "", {}, other)).data, { ok: true, name: "", photo: false, photoAt: 0 });
  assert.ok([...b.m.keys()].every((k) => k.startsWith("coder/" + UID + "/") || k.startsWith("coder/user-other000000000/") || !/me/.test(k)));
  // NOT IN CODER_USERS, or not signed in: refused before anything.
  assert.equal((await go(b, "/photo", {}, as(UID, "stranger@x.y"))).status, 403);
  assert.equal((await go(b, "/photo", {}, { authUser: async () => null, container: () => null })).status, 401);
  // REMOVED.
  const d = await go(b, "/photo", { method: "DELETE" });
  assert.equal(d.status, 200); assert.equal(d.data.photo, false);
  assert.equal(b.m.has(P.photoKey(UID)), false);
  assert.equal((await go(b, "/photo")).status, 404);
  assert.equal((await go(b, "/nope")).status, 404);
});

test("profile: sniffImage reads the magic numbers; the page loads profile.js before coder.js; sign-in is untouched", () => {
  assert.equal(P.sniffImage(JPEG), "image/jpeg"); assert.equal(P.sniffImage(PNG), "image/png"); assert.equal(P.sniffImage(WEBP), "image/webp");
  assert.equal(P.sniffImage(new TextEncoder().encode("GIF89a")), "");
  const html = read("public/index.html");
  assert.ok(html.indexOf("/auth.js") < html.indexOf("/profile.js") && html.indexOf("/profile.js") < html.indexOf("/coder.js"));
  assert.doesNotMatch(read("src/coder-profile.mjs"), /supabase/i);
  assert.doesNotMatch(read("public/profile.js") + read("src/coder-profile.mjs"), /Claude|Anthropic/);
  assert.match(read("public/app.js"), /addEventListener\('gf-profile', (?:meFoot\)|\(\) => \{ meFoot\(\);)/);
});

// ── THE PAGE, IN A BROWSER ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PROFILE_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function openApp(browser, { width = 1280, height = 800, scale = 1, failPhoto = false, theme = "" } = {}) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
  };
  const store = { name: "", photo: null, photoType: "", photoAt: 0 };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana Silva', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, verifyCode: async () => ({}) };" + (theme ? "try{localStorage.setItem('gf_theme','" + theme + "')}catch(e){}" : "");
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", deviceScaleFactor: scale });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const shown = () => ({ ok: true, name: store.name, photo: !!store.photo, photoAt: store.photoAt });
  await page.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname === "/api/coder/profile") {
      if (m === "POST") { const n = String(JSON.parse(req.postData() || "{}").name || "").trim(); if (n.length > 40) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "The name can be 40 characters at most." }) }); store.name = n; }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(shown()) });
    }
    if (u.pathname === "/api/coder/profile/photo") {
      if (m === "POST") {
        if (failPhoto) return route.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ error: "The photo is too big: 200 KB at most." }) });
        store.photo = req.postDataBuffer(); store.photoType = req.headers()["content-type"]; store.photoAt = Date.now();
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(shown()) });
      }
      if (m === "DELETE") { store.photo = null; store.photoAt = 0; return route.fulfill({ contentType: "application/json", body: JSON.stringify(shown()) }); }
      return store.photo ? route.fulfill({ contentType: store.photoType, body: store.photo }) : route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    }
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#gfMeAv", { state: "attached" });
  return { page, errors, ctx, store };
}
// A real picture to upload: 400×300, made in the page (a face-ish circle on a colour), as PNG bytes.
const fakePhoto = (page) => page.evaluate(() => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#3a7bd5"; g.fillRect(0, 0, 400, 300); g.fillStyle = "#f2c9a0"; g.beginPath(); g.arc(200, 150, 90, 0, 7); g.fill(); g.fillStyle = "#3b2a20"; g.fillRect(110, 50, 180, 50); return c.toDataURL("image/png").split(",")[1]; });
const shot = async (page, name, el) => { if (!SHOTS) return; const clip = el ? await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, el) : undefined; await page.screenshot({ path: path.join(SHOTS, name + ".png"), ...(clip ? { clip } : {}) }); };

test("profile page: Edit name and Change photo update the Profile page and the sidebar avatar at once; Remove photo goes back to the letter", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, store } = await openApp(browser, { scale: SHOTS ? 2 : 1 });
    assert.equal((await page.textContent("#gfMeAv")).trim(), "A");
    await page.click("#gfEmail"); await page.click('#acCard [data-ac="profile"]'); // (the card, 2026-12-26)
    await page.waitForSelector(".cd-set-profile #cdSetNameEd");
    await shot(page, "profile-before");
    assert.equal(await page.textContent("#cdSetName"), "Ana Silva");
    // EDIT NAME: shown at once, saved on the account, in the footer too.
    await page.click("#cdSetNameEd");
    await page.fill("#cdSetNameIn", "  Ana Paula  ");
    await page.click("#cdSetNameOk");
    await page.waitForFunction(() => document.querySelector("#cdSetName") && document.querySelector("#cdSetName").textContent === "Ana Paula");
    assert.equal(store.name, "Ana Paula");
    assert.equal(await page.textContent("#gfEmail"), "Ana Paula");
    // An empty name is refused inline; Cancel keeps the name.
    await page.click("#cdSetNameEd"); await page.fill("#cdSetNameIn", "  "); await page.click("#cdSetNameOk");
    assert.match(await page.textContent("#cdSetErr"), /1 to 40/);
    await page.click("#cdSetNameNo");
    assert.equal(await page.textContent("#cdSetName"), "Ana Paula");
    // CHANGE PHOTO: cropped to 256×256 JPEG here, sent, and drawn in both places.
    const b64 = await fakePhoto(page);
    await page.setInputFiles("#cdSetPhotoIn", { name: "me.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
    await page.waitForSelector(".cd-set-profile .cd-set-av img.gf-pav-img");
    await page.waitForFunction(() => !!document.querySelector("#gfMeAv img.gf-pav-img"));
    await page.waitForFunction(() => !document.querySelector("#cdSetPhoto").disabled);
    assert.equal(store.photoType, "image/jpeg");
    assert.ok(store.photo.length > 500 && store.photo.length <= 60 * 1024, "small: " + store.photo.length);
    assert.deepEqual([...store.photo.subarray(0, 3)], [0xff, 0xd8, 0xff]);
    const dims = await page.evaluate(() => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.src = document.querySelector("#gfMeAv img").src; }));
    assert.deepEqual(dims, [256, 256]);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".cd-set-av img")).objectFit), "cover");
    assert.equal(await page.isVisible("#cdSetPhotoRm"), true);
    assert.equal(await page.evaluate(() => window.gfProfile.get().name), "Ana Paula");
    await shot(page, "profile-after");
    // A RELOAD shows the photo again (from the account, and from this device while offline).
    await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !!document.querySelector("#gfMeAv img.gf-pav-img"));
    await page.waitForSelector("#gfSideWrap .gf-col", { state: "visible" });
    await page.waitForTimeout(300);
    await shot(page, "sidebar-with-photo", "#gfSideWrap .gf-col");
    // A PHOTO THAT CAN'T LOAD: the letter.
    await page.evaluate(() => { document.querySelector("#gfMeAv img").src = "data:image/png;base64,AAAA"; });
    await page.waitForFunction(() => document.querySelector("#gfMeAv").textContent === "A" && !document.querySelector("#gfMeAv img"));
    // REMOVE PHOTO.
    await page.click("#gfEmail"); await page.click('#acCard [data-ac="profile"]'); // (the card, 2026-12-26)
    await page.waitForSelector("#cdSetPhotoRm:not([hidden])");
    await page.click("#cdSetPhotoRm");
    await page.waitForFunction(() => !document.querySelector(".cd-set-av img") && document.querySelector(".cd-set-profile .cd-set-av").textContent === "A");
    assert.equal(store.photo, null);
    assert.equal(await page.isVisible("#cdSetPhotoRm"), false);
    assert.equal(await page.textContent("#gfMeAv"), "A");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("profile page: a refused photo goes back and says why inline; phone and dark layouts", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser, { failPhoto: true });
    await page.click("#gfEmail"); await page.click('#acCard [data-ac="profile"]'); // (the card, 2026-12-26)
    await page.waitForSelector("#cdSetPhotoIn", { state: "attached" });
    const b64 = await fakePhoto(page);
    await page.setInputFiles("#cdSetPhotoIn", { name: "me.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
    await page.waitForSelector("#cdSetErr");
    assert.match(await page.textContent("#cdSetErr"), /too big/);
    assert.equal(await page.$("#gfMeAv img"), null, "the optimistic photo was taken back");
    assert.equal(await page.textContent("#gfMeAv"), "A");
    await page.setInputFiles("#cdSetPhotoIn", { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
    await page.waitForFunction(() => /Pick a picture/.test(document.querySelector("#cdSetErr").textContent));
    assert.deepEqual(errors, []);
    // PHONE: the links wrap under the name, nothing spills sideways.
    const phone = await openApp(browser, { width: 390, height: 800, theme: "dark" });
    await phone.page.evaluate(() => window.CoderPage.open("profile"));
    await phone.page.waitForSelector(".cd-set-profile #cdSetNameEd");
    assert.ok(await phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await phone.page.click("#cdSetNameEd");
    assert.ok(await phone.page.evaluate(() => { const r = document.querySelector("#cdSetNameIn").getBoundingClientRect(); return r.right <= innerWidth && r.width > 80; }));
    await shot(phone.page, "profile-phone-dark");
    assert.deepEqual(phone.errors, []);
  } finally { await browser.close(); }
});
