// GLOOPY'S PAGES WORK THE SAME WAY (owner, 2026-11-30: "yes make gloopy pages work the same way"): each Gloopy page gets its
// own gofarther.dev/page/<22-letter link> from the same code as Coder's (the same index, Worker route, sandboxed frame and
// rules: private by default, only its signed-in owner, shared the same way). A page gets its link the first time its card
// asks (Open in chat or Copy link), older pages included, and a new version keeps it. Gloopy's card has Copy link and Open in
// chat, which opens the same small window (⤢ makes it the big one) in Gloopy's tab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pageLinkInfo, servePageContent, artifactPages, findLink, artifactNow, linkKey, NOT_THERE, CONTENT_SANDBOX } from "../src/coder-artifacts.mjs";
import { matePages, oldLookCsp } from "../src/mate-pages.mjs";
import { ARTIFACT_CSP } from "../src/gloopy-pages.mjs";
import { keepPages } from "./fixtures/mate-pages.mjs";
import { handleCoder, GLOOPY_ID } from "../src/coder-routes.mjs";

/** A page as a Mate's was kept until 2026-12-28. */
async function oldPage(b, p) { await b.put("coder/u1/gloopy/pages.json", JSON.stringify([{ id: p.id, title: p.title, version: 1, at: T0, updated: T0, size: p.html.length }])); await b.put("coder/u1/gloopy/pages/" + p.id + ".html", p.html); }
const linkOf = async (b, id) => ((await (await artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ link: id }) }), envOf(b), b, "u1", { side: "mates" })).json()).link || "").split("/").pop();
const T0 = Date.UTC(2026, 10, 30, 10, 0, 0);
function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const envOf = (bucket) => ({ CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" });
const owner = async () => ({ id: "u1", email: "ana@test.dev" }), other = async () => ({ id: "u2", email: "bo@test.dev" }), nobody = async () => null;

async function onePage() {
  const bucket = fakeBucket(), env = envOf(bucket);
  await oldPage(bucket, { id: "pgloopy0001", title: "Flights to Paris", html: "<html><body><h1>Flights</h1></body></html>" });
  return { bucket, env };
}

test("GL1 a Mate page gets its own link once, kept with it and through a new version; a chat of Coder's can read it and not change it", async () => {
  const { bucket } = await onePage();
  const l = await linkOf(bucket, "pgloopy0001");
  assert.match(l, /^[A-Za-z0-9]{22}$/);
  assert.equal(await linkOf(bucket, "pgloopy0001"), l, "the same link each time");
  assert.deepEqual(JSON.parse(bucket.m.get(linkKey(l))), { uid: "u1", id: "pgloopy0001" });
  await keepPages(bucket, "u1", [{ id: "pgloopy0001", title: "Flights to Paris", html: "<h1>Flights v2</h1>" }], T0 + 1000);
  const p = (await matePages(bucket, "u1"))[0];
  assert.deepEqual([p.version, p.link], [2, l], "a new version keeps its link");
  assert.equal(await linkOf(bucket, "pnotthere01"), "");
  assert.equal((await findLink(bucket, l)).page.id, "pgloopy0001");
  const chat = { kind: "coder" }; assert.equal((await artifactNow(envOf(bucket), bucket, "u1", chat, { op: "get", link: l })).title, "Flights to Paris");
  assert.match((await artifactNow(envOf(bucket), bucket, "u1", chat, { op: "publish", link: l, html: "<p>x</p>", title: "x", force: true })).error, /Mate/); assert.equal((await matePages(bucket, "u1"))[0].version, 2);
});

test("GL2 the link's info and content: private, only its signed-in owner; the content under Mate's sandboxed rules", async () => {
  const { bucket, env } = await onePage();
  const l = await linkOf(bucket, "pgloopy0001");
  for (const who of [nobody, other]) { const r = await pageLinkInfo(env, bucket, l, who); assert.equal(r.status, 404); assert.deepEqual(await r.json(), { error: NOT_THERE }); }
  const info = await (await pageLinkInfo(env, bucket, l, owner, T0)).json();
  assert.deepEqual([info.ok, info.public, info.title, info.role, info.mate], [true, false, "Flights to Paris", "owner", "Mate"]);
  const get = (q = "") => servePageContent(env, bucket, l, new URL("https://gofarther.dev/page/" + l + "/content" + q), T0);
  for (const q of ["", "?e=" + (T0 + 60_000) + "&t=wrong"]) assert.equal((await get(q)).status, 404);
  const ok = await get(info.content.slice(info.content.indexOf("?")));
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /Flights/);
  // (An old page keeps the pictures it could show; published again, it is under Coder's rules.)
  const csp = ok.headers.get("content-security-policy"); const rest = (c) => c.replace(/^sandbox [^;]*/, CONTENT_SANDBOX); assert.equal(csp, rest(oldLookCsp((await matePages(bucket, "u1"))[0]))); assert.match(csp, /img-src https: data: blob:/); assert.match(csp, /connect-src 'none'/); assert.doesNotMatch(csp, /allow-same-origin/);
  await keepPages(bucket, "u1", [{ id: "pgloopy0001", title: "Flights to Paris", html: "<h1>Flights v2</h1>" }], T0 + 1000);
  const next = await (await pageLinkInfo(env, bucket, l, owner, T0)).json(), again = await get(next.content.slice(next.content.indexOf("?"))); assert.equal(again.headers.get("content-security-policy"), rest(ARTIFACT_CSP));
});

test("GL3 through the Worker routes: Mate's pages { link } answers the link; /api/coder/page-link and sharing work as Coder's", async () => {
  const { bucket, env } = await onePage();
  const as = (user) => ({ authUser: async () => user });
  const go = (p, init = {}, user = { id: "u1", email: "ana@test.dev" }) => handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { authorization: "Bearer t", "content-type": "application/json" } }), env, {}, as(user));
  await go("gloopy");
  const r = await go("projects/" + GLOOPY_ID + "/pages", { method: "POST", body: JSON.stringify({ link: "pgloopy0001" }) });
  assert.equal(r.status, 200, await r.clone().text());
  const link = (await r.json()).link;
  assert.match(link, /^https:\/\/gofarther\.dev\/page\/[A-Za-z0-9]{22}$/);
  const l = link.split("/page/")[1];
  assert.equal((await go("projects/" + GLOOPY_ID + "/pages", { method: "POST", body: JSON.stringify({ link: "pgloopy0001" }) }).then((x) => x.json())).link, link);
  assert.equal((await go("projects/" + GLOOPY_ID + "/pages", { method: "POST", body: JSON.stringify({ link: "pnotthere01" }) })).status, 404);
  assert.equal((await go("page-link/" + l)).status, 200, "the owner");
  assert.equal((await go("page-link/" + l, {}, { id: "u2", email: "bo@test.dev" })).status, 404, "someone else");
  // Shared with bo as a viewer: bo opens it too. Made public: anyone does. 
  bucket.m.set("coder/people/x.json", "{}");
  const share = await go("page-share/" + l, { method: "POST", body: JSON.stringify({ public: true }) });
  assert.equal(share.status, 200, await share.clone().text());
  assert.equal((await share.json()).public, true);
  assert.equal((await matePages(bucket, "u1"))[0].public, true);
  assert.equal((await pageLinkInfo(env, bucket, l, nobody)).status, 200, "public: anyone");
  assert.equal((await go("page-share/" + l, {}, { id: "u2", email: "bo@test.dev" })).status, 403, "only the owner shares it");
  assert.equal((await go("page-comments/" + l)).status, 200, "its comments, as on a page of Coder's");
  await go("page-share/" + l, { method: "POST", body: JSON.stringify({ public: false }) });
  assert.equal((await pageLinkInfo(env, bucket, l, nobody)).status, 404, "private again");
});

// ── IN CHROMIUM, GLOOPY'S TAB (stubbed API; no model calls) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
const ORIGIN = "https://gofarther.test";
const LINK = ORIGIN + "/page/" + "G".repeat(22);
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
async function openGloopy(browser, opts) {
  const now = Date.now();
  const project = { id: "c1", title: "Fix the login button", repo: "ana/shop", base: "main", branch: "coder/c1", status: "done", mode: "acceptEdits", turn: 1, at: now };
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Hi", at: now - 9000 }, { type: "done", text: "Hello.", at: now - 8000 }], queue: [] },
    "GET /api/coder/gloopy": { gloopy: { id: "g1" }, browser: false, cards: [], logins: [] },
    "GET /api/coder/projects/g1": { project: { id: "g1", title: "Mate", agent: "gloopy", status: "done", turn: 1, at: now }, events: [{ type: "user", text: "Make me a page of flights to Paris", at: now - 9000 }, { type: "page", id: "pgloopy0001", title: "Flights to Paris", version: 1 }, { type: "done", text: "Here it is.", at: now - 8000 }], queue: [] },
    "GET /api/coder/connectors": { ok: true, connectors: [], catalog: [], callback: "", later: [] },
    "GET /api/coder/settings": { prefs: {} },
  };
  const ctx = await browser.newContext({ ...opts, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [], asked = [];
  page.on("pageerror", (e) => { if (!/sandboxed/.test(String(e))) errors.push(String(e)); });
  await page.route(ORIGIN + "/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><body style='margin:0;font:22px system-ui;background:#fff'><div style='padding:28px'><h1 style='margin:0 0 14px'>Flights to Paris</h1><div style='display:flex;gap:14px'><div style='background:#e8f0fe;padding:20px;border-radius:12px'>Fri · €89</div><div style='background:#e6f4ea;padding:20px;border-radius:12px'>Sat · €112</div></div></div></body>" });
    if (m === "POST" && u.pathname === "/api/coder/projects/g1/pages") { asked.push(JSON.parse(req.postData() || "{}")); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, link: LINK, title: "Flights to Paris" }) }); }
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    const file = path.join(PUB, u.pathname === "/" || u.pathname === "/gloopy" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.gf-tab[data-agent="gloopy"]:not([hidden])', { state: "attached", timeout: 15000 });
  await page.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click());
  await page.waitForSelector("#gfGloopyApp .cd-pagecard", { timeout: 15000 });
  return { page, errors, asked };
}

test("GL4 in Chromium, Mate's tab: Copy link and Open in chat; the window shows the page's link, drags, ⤢ expands, Escape closes", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, asked } = await openGloopy(browser, { viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
    const C = "#gfGloopyApp .cd-pagecard";
    assert.deepEqual(await page.$$eval(C + " button, " + C + " a", (l) => l.map((x) => x.textContent)), ["Copy link", "Open in chat"]);
    if (process.env.PWIN_SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, "page-window-1130-gloopy-card.png") }); }
    await page.click(C + " [data-page-winid]");
    await page.waitForSelector("#cdPageWinHost #cdPageWin .cd-pwin-frame");
    assert.deepEqual(asked, [{ link: "pgloopy0001" }], "the link asked from Mate's own pages route");
    assert.equal(await page.getAttribute("#cdPageWin .cd-pwin-frame", "src"), LINK);
    assert.ok(await page.isVisible("#cdPageWin"), "seen in Mate's tab");
    assert.equal(await page.textContent("#cdPageWin .cd-pwin-t"), "Flights to Paris");
    await page.waitForTimeout(500);
    if (process.env.PWIN_SHOTS) await page.screenshot({ path: path.join(SHOTS, "page-window-1130-gloopy-normal.png") });
    const b0 = await page.evaluate(([s_, a_]) => ((w) => w.getBoundingClientRect().toJSON())(document.querySelector(s_), a_), ["#cdPageWin", null]);
    await page.mouse.move(b0.x + 60, b0.y + 20); await page.mouse.down(); await page.mouse.move(b0.x - 200, b0.y + 120, { steps: 6 }); await page.mouse.up();
    const b1 = await page.evaluate(([s_, a_]) => ((w) => w.getBoundingClientRect().toJSON())(document.querySelector(s_), a_), ["#cdPageWin", null]);
    assert.ok(Math.abs(b1.x - (b0.x - 260)) < 3 && Math.abs(b1.y - (b0.y + 100)) < 3, "dragged");
    await page.click("#cdPageWin [data-pwin-size]");
    assert.ok(await page.$eval("#cdPageWin", (w) => w.classList.contains("is-big")));
    assert.ok(await page.isVisible("#cdPageWinBack.is-on"));
    await page.waitForTimeout(300);
    if (process.env.PWIN_SHOTS) await page.screenshot({ path: path.join(SHOTS, "page-window-1130-gloopy-expanded.png") });
    await page.keyboard.press("Escape");
    assert.equal(await page.$("#cdPageWin"), null);
    // Copy link copies the page's own link.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
    await page.click(C + " [data-page-copyid]");
    await page.waitForFunction((c) => document.querySelector(c + " [data-page-copyid]").textContent === "Copied", C);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), LINK);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
