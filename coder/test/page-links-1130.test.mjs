// EACH PAGE ITS OWN LINK (owner, 2026-11-30): every Coder page (an artifact) has gofarther.dev/page/<link>, a random 22-letter
// id kept with it, which opens it full screen in its own tab. Private pages open only for their signed-in owner (in
// CODER_USERS); public ones for anyone with the link. The page itself runs in a sandboxed frame (no allow-same-origin) from
// /page/<link>/content, which sends a CSP sandbox too. The Pages list and the chat's page cards get Copy link and an Open that
// goes to the new tab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { artifactNow, artifactPages, pageLinkInfo, servePageContent, newLinkId, LINK_ID, linkKey, NOT_THERE } from "../src/coder-artifacts.mjs";
import { pageListKey } from "../src/gloopy-pages.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { pageWrapperHtml, PAGE_LINK_PATH, PAGE_CONTENT_PATH, PAGE_FRAME_SANDBOX, isAppPath } from "../src/coder-page.mjs";

const T0 = Date.UTC(2026, 10, 30, 10, 0, 0);
const KEY = "k".repeat(40);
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
const envOf = (bucket) => ({ CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: KEY, CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" });
const linkOf = (u) => String(u).split("/page/")[1];

test("a link id is 22 base62 letters from crypto, never the same twice", () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) { const l = newLinkId(); assert.match(l, LINK_ID); seen.add(l); }
  assert.equal(seen.size, 2000);
  assert.ok(PAGE_LINK_PATH.test("/page/" + newLinkId()));
  assert.ok(!PAGE_LINK_PATH.test("/page/pabcdefghij"), "the short artifact id is not a link");
  assert.ok(PAGE_CONTENT_PATH.test("/page/" + newLinkId() + "/content"));
  assert.equal(isAppPath("/page/" + newLinkId()), false);
});

test("publish gives a page its link; the list gives every page one (old pages too); remove takes it away", async () => {
  const bucket = fakeBucket(), env = envOf(bucket);
  const made = await artifactNow(env, bucket, "u1", {}, { html: "<p>hi</p>", title: "Weekly numbers" }, { now: T0, chat: "c1" });
  assert.match(made.pageLink, /^https:\/\/gofarther\.dev\/page\/[A-Za-z0-9]{22}$/);
  // An older page, kept before links: none in its row.
  const list = JSON.parse(bucket.m.get(pageListKey("u1", "artifacts")));
  list.push({ id: "poldpage001", title: "Old one", version: 1, at: T0, updated: T0 - 1 });
  bucket.m.set(pageListKey("u1", "artifacts"), JSON.stringify(list));
  bucket.m.set("coder/u1/artifacts/pages/poldpage001.html", "<p>old</p>");
  const got = await (await artifactPages(new Request("https://x/api/coder/pages"), env, bucket, "u1")).json();
  assert.equal(got.pages.length, 2);
  for (const p of got.pages) assert.match(p.link, /^https:\/\/gofarther\.dev\/page\/[A-Za-z0-9]{22}$/);
  assert.equal(got.pages.find((p) => p.id === made.id).link, made.pageLink, "a page keeps its link");
  const again = await (await artifactPages(new Request("https://x/api/coder/pages"), env, bucket, "u1")).json();
  assert.deepEqual(again.pages.map((p) => p.link), got.pages.map((p) => p.link), "the same links each time");
  // { link: id } answers it too (the chat's older cards).
  const one = await (await artifactPages(new Request("https://x/api/coder/pages", { method: "POST", body: JSON.stringify({ link: "poldpage001" }) }), env, bucket, "u1")).json();
  assert.equal(one.link, got.pages.find((p) => p.id === "poldpage001").link);
  // The tool's get answers it as pageLink.
  assert.equal((await artifactNow(env, bucket, "u1", {}, { op: "get", id: made.id })).pageLink, made.pageLink);
  const l = linkOf(made.pageLink);
  assert.ok(bucket.m.has(linkKey(l)));
  await artifactPages(new Request("https://x/api/coder/pages", { method: "POST", body: JSON.stringify({ remove: made.id }) }), env, bucket, "u1");
  assert.equal(bucket.m.has(linkKey(l)), false, "the link's index goes with the page");
  assert.equal((await pageLinkInfo(env, bucket, l, async () => ({ id: "u1" }))).status, 404);
  // The tool's delete too.
  const l2 = linkOf(one.link);
  await artifactNow(env, bucket, "u1", {}, { op: "delete", id: "poldpage001" });
  assert.equal(bucket.m.has(linkKey(l2)), false);
});

async function twoPages() {
  const bucket = fakeBucket(), env = envOf(bucket);
  const priv = await artifactNow(env, bucket, "u1", {}, { html: "<html><head></head><body><h1>Secret plan</h1></body></html>", title: "Secret plan" }, { now: T0 });
  const pub = await artifactNow(env, bucket, "u1", {}, { html: "<h1>Shared numbers</h1>", title: "Shared numbers", public: true }, { now: T0 });
  return { bucket, env, priv: linkOf(priv.pageLink), pub: linkOf(pub.pageLink), privId: priv.id };
}

test("the link's info: public for anyone; private only for its owner; unknown is the same plain 404", async () => {
  const { bucket, env, priv, pub } = await twoPages();
  const nobody = async () => null, owner = async () => ({ id: "u1", email: "ana@test.dev" }), other = async () => ({ id: "u2", email: "bo@test.dev" });
  const p = await (await pageLinkInfo(env, bucket, pub, nobody)).json();
  assert.deepEqual([p.ok, p.public, p.title, p.content], [true, true, "Shared numbers", "/page/" + pub + "/content"]);
  for (const who of [nobody, other]) {
    const r = await pageLinkInfo(env, bucket, priv, who);
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { error: NOT_THERE });
  }
  const mine = await (await pageLinkInfo(env, bucket, priv, owner, T0)).json();
  assert.equal(mine.public, false);
  assert.match(mine.content, new RegExp("^/page/" + priv + "/content\\?e=\\d+&t=[\\w-]+$"));
  for (const bad of [newLinkId(), "short", "../../etc", priv.slice(0, 21) + "!"]) {
    const r = await pageLinkInfo(env, bucket, bad, owner);
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { error: NOT_THERE });
  }
});

test("through the routes: before sign-in, with the same sign-in and CODER_USERS checks", async () => {
  const { bucket, env, priv, pub } = await twoPages();
  const ask = (link, user, headers = {}) => handleCoder(new Request("https://gofarther.dev/api/coder/page-link/" + link, { headers }), env, {}, { authUser: async () => user });
  assert.equal((await ask(pub, null)).status, 200, "public: no sign-in");
  assert.equal((await ask(priv, null)).status, 404, "private: not signed in");
  assert.equal((await ask(priv, { id: "u1", email: "ana@test.dev" })).status, 404, "no sign-in header: not looked at");
  assert.equal((await ask(priv, { id: "u1", email: "ana@test.dev" }, { authorization: "Bearer t" })).status, 200, "the owner");
  assert.equal((await ask(priv, { id: "u1", email: "nope@test.dev" }, { authorization: "Bearer t" })).status, 404, "not in CODER_USERS");
  assert.equal((await ask(priv, { signin: true }, { authorization: "Bearer t" })).status, 404, "a session that must sign in again");
  assert.equal((await ask(priv, { id: "u2", email: "bo@test.dev" }, { authorization: "Bearer t" })).status, 404, "someone else");
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.ok(src.indexOf('parts[0] === "page-link"') < src.indexOf('if (!user || typeof user.id !== "string") return json({ error: "sign in first" }, 401);'));
});

test("the content: sandboxed by its own CSP (no allow-same-origin), private only with its pass, unknown a plain 404", async () => {
  const { bucket, env, priv, pub, privId } = await twoPages();
  const get = (link, q = "") => servePageContent(env, bucket, link, new URL("https://gofarther.dev/page/" + link + "/content" + q), T0);
  const pr = await get(pub);
  assert.equal(pr.status, 200);
  assert.match(await pr.text(), /Shared numbers/);
  const csp = pr.headers.get("content-security-policy");
  assert.match(csp, /^sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads;/);
  assert.doesNotMatch(csp, /allow-same-origin/);
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.equal(pr.headers.get("referrer-policy"), "no-referrer");
  assert.equal(pr.headers.get("x-content-type-options"), "nosniff");
  assert.equal(pr.headers.get("set-cookie"), null);
  // Private: nothing without its pass, a wrong one, or an old one.
  for (const q of ["", "?e=" + (T0 + 60_000) + "&t=wrong", "?e=" + (T0 - 1) + "&t=x"]) {
    const r = await get(priv, q);
    assert.equal(r.status, 404);
    assert.equal(await r.text(), NOT_THERE);
    assert.match(r.headers.get("content-security-policy"), /^sandbox /);
  }
  const info = await (await pageLinkInfo(env, bucket, priv, async () => ({ id: "u1" }), T0)).json();
  const ok = await get(priv, info.content.slice(info.content.indexOf("?")));
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /Secret plan/);
  assert.doesNotMatch(ok.headers.get("content-security-policy"), /allow-same-origin/);
  // The chat's own Open pass is not a pass here.
  const open = await (await artifactPages(new Request("https://x/api/coder/pages", { method: "POST", body: JSON.stringify({ open: privId }) }), env, bucket, "u1")).json();
  assert.equal((await get(priv, open.url.slice(open.url.indexOf("?")))).status, 404);
  assert.equal((await get(newLinkId())).status, 404);
  // Made private again: its link stops opening for anyone else.
  await artifactPages(new Request("https://x/api/coder/pages", { method: "POST", body: JSON.stringify({ share: (await artifactNow(env, bucket, "u1", {}, { op: "list" })).artifacts.find((a) => a.title === "Shared numbers").id, public: false }) }), env, bucket, "u1");
  assert.equal((await get(pub)).status, 404);
  assert.equal((await pageLinkInfo(env, bucket, pub, async () => null)).status, 404);
});

test("the wrapper: a title bar, Copy link, and a frame sandboxed without allow-same-origin; the worker routes /page/", () => {
  const html = pageWrapperHtml();
  assert.match(html, /id="pvCopy"[^>]*>Copy link</);
  // (Group B, 2026-11-30: the share box's script between them; Mate's live-page script since 2026-12-25.)
  assert.match(html, /<script src="\/auth\.js"><\/script><script src="\/page-share\.js"><\/script><script src="\/mate-live\.js"><\/script><script src="\/page-view\.js"><\/script>/);
  assert.doesNotMatch(html, /<script>(?!<)/, "no inline script (the app's CSP)");
  assert.equal(PAGE_FRAME_SANDBOX, "allow-scripts allow-forms allow-popups allow-modals allow-downloads");
  const js = readFileSync(new URL("../public/page-view.js", import.meta.url), "utf8");
  assert.match(js, /var SANDBOX = 'allow-scripts allow-forms allow-popups allow-modals allow-downloads';/);
  assert.doesNotMatch(js + html, /allow-same-origin/);
  assert.doesNotMatch(js + html, /Claude|Anthropic/);
  const w = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.ok(w.indexOf('url.pathname.startsWith("/page/")') > 0 && w.indexOf('url.pathname.startsWith("/page/")') < w.indexOf("res = await servePage(request, env);"));
});

// ── IN THE BROWSER (Playwright, stubbed sign-in; no model calls) ──────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PAGE_LINK_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "page-links-1130-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = (signed) => "window.Auth = { isSignedIn: () => " + signed + ", accessToken: async () => " + (signed ? "'t'" : "null") + ", proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";

/** gofarther.test served by the real handlers: the wrapper, the link's info and the content, over a real (fake) bucket. */
async function site(browser, { signed = true, pages } = {}) {
  const fx = await twoPages();
  const env = { ...fx.env, APP_ORIGIN: "https://gofarther.test" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://gofarther.test" });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH(signed) });
    if (PAGE_LINK_PATH.test(u.pathname)) return route.fulfill({ status: 200, contentType: "text/html", body: pageWrapperHtml() });
    const c = PAGE_CONTENT_PATH.exec(u.pathname);
    if (c) { const r = await servePageContent(env, fx.bucket, c[1], u); return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() }); }
    if (u.pathname.startsWith("/api/coder/page-link/")) {
      const r = await pageLinkInfo(env, fx.bucket, u.pathname.split("/").pop(), async () => (req.headers().authorization ? { id: "u1", email: "ana@test.dev" } : null));
      return route.fulfill({ status: r.status, contentType: "application/json", body: await r.text() });
    }
    if (u.pathname.startsWith("/api/")) {
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: [{ id: "c1", title: "Weekly report", repo: "ana/shop", at: Date.now() }] },
        "GET /api/coder/projects/c1": { project: { id: "c1", title: "Weekly report", repo: "ana/shop", at: Date.now() }, events: [{ type: "user", text: "Make a page with this week's numbers" }, { type: "page", id: "pweekly000001", title: "Shared numbers", version: 1, artifact: true, public: true, pageLink: "https://gofarther.test/page/" + fx.pub }, { type: "page", id: "pold0000001", title: "Secret plan", version: 2, artifact: true }, { type: "answer", text: "Done: two pages." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/pages": { ok: true, pages: pages ? pages(fx) : [] },
        "POST /api/coder/pages": { ok: true, link: "https://gofarther.test/page/" + fx.priv, title: "Secret plan" },
      };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => { if (!/sandboxed/.test(String(e))) errors.push(String(e)); }));
  return { ctx, fx, errors };
}
// A page whose script tries everything a page must not be able to do, and writes down what happened.
const PROBE = "<html><head></head><body><h1 id=h>Probe</h1><script>var out=[];try{out.push('cookie:'+document.cookie)}catch(e){out.push('cookie:blocked')}" +
  "try{out.push('parent:'+parent.document.title)}catch(e){out.push('parent:blocked')}try{localStorage.getItem('gf_session_v1');out.push('storage:open')}catch(e){out.push('storage:blocked')}" +
  "out.push('origin:'+origin);document.getElementById('h').textContent=out.join(' | ')</script></body></html>";

test("browser: the link opens the page full screen, sandboxed; Copy link copies it; private ones are not there for others", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, fx, errors } = await site(browser);
    fx.bucket.m.set("coder/u1/artifacts/pages/" + (await artifactNow(fx.env, fx.bucket, "u1", {}, { op: "list" })).artifacts.find((a) => a.title === "Shared numbers").id + ".html", PROBE);
    const page = await ctx.newPage();
    await page.goto("https://gofarther.test/page/" + fx.pub, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#pvFrame");
    assert.equal(await page.textContent("#pvTitle"), "Shared numbers");
    assert.equal(await page.textContent("#pvTag"), "Public");
    assert.equal(await page.getAttribute("#pvFrame", "sandbox"), "allow-scripts allow-forms allow-popups allow-modals allow-downloads");
    assert.equal(await page.$(".cd-chat, #cdLog, #gfApp"), null, "no chat around it");
    const frame = page.frameLocator("#pvFrame");
    const said = await frame.locator("#h").textContent();
    assert.match(said, /cookie:blocked/);
    assert.match(said, /parent:blocked/);
    assert.match(said, /storage:blocked/);
    assert.match(said, /origin:null/, "the page runs in an opaque origin, never gofarther.test");
    const box = await page.evaluate(([s_, a_]) => ((f) => { const r = f.getBoundingClientRect(); return [r.width, r.height]; })(document.querySelector(s_), a_), ["#pvFrame", null]);
    assert.ok(box[0] >= 1270 && box[1] > 700, "full screen: " + box);
    await page.click("#pvCopy");
    await page.waitForFunction(() => document.getElementById("pvCopy").textContent === "Copied");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "https://gofarther.test/page/" + fx.pub);
    // Opened on its own, the content is sandboxed by its own CSP.
    const direct = await ctx.newPage();
    await direct.goto("https://gofarther.test/page/" + fx.pub + "/content");
    assert.match(await direct.textContent("#h"), /cookie:blocked.*storage:blocked.*origin:null/);
    await direct.close();
    // The owner opens a private one.
    await page.goto("https://gofarther.test/page/" + fx.priv, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#pvFrame");
    assert.equal(await page.textContent("#pvTag"), "Private");
    assert.match(await page.frameLocator("#pvFrame").locator("h1").textContent(), /Secret plan/);
    await shot(page, "private");
    // Unknown.
    await page.goto("https://gofarther.test/page/" + newLinkId(), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#pvNone");
    assert.equal(await page.textContent("#pvNone"), NOT_THERE);
    assert.equal(await page.$("#pvFrame"), null);
    await shot(page, "not-there");
    assert.deepEqual(errors, []);
    await ctx.close();
    // Someone not signed in: the private one is not there; the public one opens.
    const anon = await site(browser, { signed: false });
    const p2 = await anon.ctx.newPage();
    await p2.goto("https://gofarther.test/page/" + anon.fx.priv, { waitUntil: "domcontentloaded" });
    await p2.waitForSelector("#pvNone");
    assert.equal(await p2.textContent("#pvNone"), NOT_THERE);
    await p2.goto("https://gofarther.test/page/" + anon.fx.pub, { waitUntil: "domcontentloaded" });
    await p2.waitForSelector("#pvFrame");
    assert.match(await p2.frameLocator("#pvFrame").locator("h1").textContent(), /Shared numbers/);
    await shot(p2, "public");
    await anon.ctx.close();
  } finally { await browser.close(); }
});

test("browser: the Pages list and the chat's page cards have Copy link, and Open in chat opens the page window", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, fx, errors } = await site(browser, { pages: (f) => [
      { id: "pweekly000001", title: "Shared numbers", version: 3, at: Date.now() - 5 * 86400e3, updated: Date.now() - 2 * 3600e3, public: true, link: "https://gofarther.test/page/" + f.pub },
      { id: "pcartflow01", title: "Secret plan", version: 1, at: Date.now() - 86400e3, updated: Date.now() - 86400e3, link: "https://gofarther.test/page/" + f.priv },
    ] });
    const page = await ctx.newPage();
    await page.goto("https://gofarther.test/pages", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-pages-box .cd-pgc [data-pg-copy]", { state: "attached", timeout: 15000 });
    const open = await page.$$eval(".cd-pages-box .cd-pgc a.cd-pgc-mi", (l) => l.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target")]));
    assert.deepEqual(open, [["Open in new tab", "https://gofarther.test/page/" + fx.pub, "_blank"], ["Open in new tab", "https://gofarther.test/page/" + fx.priv, "_blank"]]);
    await page.click(".cd-pgc:nth-child(2) [data-pg-more]");
    await page.click(".cd-pgc:nth-child(2) [data-pg-copy]");
    await page.waitForFunction(() => document.querySelector(".cd-pgc:nth-child(2) [data-pg-copy]").textContent === "Copied");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "https://gofarther.test/page/" + fx.priv);
    await shot(page, "pages-list");
    const [tab] = await Promise.all([ctx.waitForEvent("page"), page.click(".cd-pgc:first-child [data-pg-more]").then(() => page.click(".cd-pgc:first-child a.cd-pgc-mi"))]);
    await tab.waitForSelector("#pvFrame");
    assert.equal(new URL(tab.url()).pathname, "/page/" + fx.pub);
    await shot(tab, "full-screen");
    await tab.close();
    // The chat's cards: a new one carries its link; an older one asks for it.
    await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('.gf-item[data-chat="c1"]', { timeout: 15000 });
    await page.click('.gf-item[data-chat="c1"]');
    await page.waitForSelector(".cd-pagecard [data-page-copy]", { timeout: 15000 });
    // (2026-11-30: Open in chat opens the page window with the page's own link.)
    assert.equal(await page.getAttribute(".cd-pagecard [data-page-win]", "data-page-win"), "https://gofarther.test/page/" + fx.pub);
    assert.equal(await page.$$eval(".cd-pagecard", (l) => l.filter((c) => /Public link/.test(c.textContent)).length), 0, "one link, not two");
    await page.click(".cd-pagecard [data-page-copy]");
    await page.waitForFunction(() => document.querySelector(".cd-pagecard [data-page-copy]").textContent === "Copied");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "https://gofarther.test/page/" + fx.pub);
    await shot(page, "chat-card");
    await page.click(".cd-pagecard [data-page-winid]");
    await page.waitForSelector("#cdPageWin .cd-pwin-frame");
    assert.equal(await page.getAttribute("#cdPageWin .cd-pwin-frame", "src"), "https://gofarther.test/page/" + fx.priv);
    await page.keyboard.press("Escape");
    await page.click(".cd-pagecard [data-page-copyid]");
    await page.waitForFunction(() => document.querySelector(".cd-pagecard [data-page-copyid]").textContent === "Copied");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "https://gofarther.test/page/" + fx.priv);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
