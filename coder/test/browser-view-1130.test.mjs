// THE BROWSER PAGE (owner, 2026-11-30): "Browser" in the sidebar, right after Schedule, opens /browser: Coder's own browser
// in the open (or most recent) chat, live. Take over sends the owner's clicks, scrolling, typing and keys to it, and Coder's
// browser tools are refused meanwhile; Hand back gives it back and Coder's next browser result says the page may have changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import path, { join } from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import * as CH from "../container/coder-chrome.mjs";

function fakeBucket() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}

test("BV1 /browser serves the app's page", () => {
  assert.ok(isAppPath("/browser"));
  assert.ok(isAppPath("/browser/"));
  assert.equal(isAppPath("/browserx"), false);
});

test("BV2 take-over blocks Coder's browser tools; hand-back is told once in the next result", async () => {
  let taken = true, back = false;
  const acted = [];
  const hub = { act: async (a) => { acted.push(a); return { text: "Page: Shop" }; }, running: async () => true, describe: async () => ({ url: "https://shop.example/", title: "Shop" }) };
  const deps = { chrome: hub, chromeTaken: () => taken, chromeHandedBack: () => { const v = back; back = false; return v; } };
  const run = async (name, args) => { const out = []; await CH.chromeTool(name, { args, id: "t", deps, emit: () => {}, reply: (t) => out.push(t) }); return out[0]; };
  assert.equal(await run("navigate", { url: "https://x.example/" }), "The user has taken over the browser; wait until they hand it back.");
  assert.equal(await run("read_page", {}), CH.TAKEN_NOTE);
  assert.deepEqual(acted, [], "the browser is not touched");
  taken = false; back = true;
  const first = await run("read_page", {});
  assert.ok(first.startsWith(CH.HANDED_BACK_NOTE), first);
  assert.match(first, /Page: Shop/);
  assert.ok(!(await run("read_page", {})).includes("handed it back"), "said once");
  assert.ok(!/Claude|Anthropic/.test(CH.TAKEN_NOTE + CH.HANDED_BACK_NOTE));
});

test("BV3 the machine wires it: Coder's chats get the take-over checks", () => {
  const src = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(src, /chrome: coderBrowserHub\(\), chromeTaken: \(\) => !!coderControl, chromeHandedBack:/);
  assert.match(src, /if \(had\) coderHandedBack = true;/);
});

test("BV4 the machine's routes: none on the small image; a look never starts the browser; no take-over or input while it is closed", async () => {
  const { createApp } = await import("../container/server.mjs");
  const mk = async (p) => ({ root: await mkdtemp(join(tmpdir(), "coder-" + p + "w-")), gitRoot: await mkdtemp(join(tmpdir(), "coder-" + p + "g-")), memRoot: await mkdtemp(join(tmpdir(), "coder-" + p + "m-")), bgRoot: await mkdtemp(join(tmpdir(), "coder-" + p + "b-")) });
  const on = async (app) => { const srv = http.createServer(app); await new Promise((r) => srv.listen(0, r)); return { srv, base: "http://127.0.0.1:" + srv.address().port }; };
  const get = (base, p) => fetch(base + p).then(async (r) => [r.status, await r.json()]);
  const post = (base, p, body) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "shop-bv4", ...body }) }).then(async (r) => [r.status, await r.json()]);
  const small = await on(createApp({ ...(await mk("bvs")), send: async () => ({}) }));
  try {
    assert.deepEqual(await get(small.base, "/browser/screen?project=shop-bv4"), [200, { none: true }]);
    assert.deepEqual(await post(small.base, "/browser/control", { take: true }), [200, { none: true }]);
  } finally { small.srv.close(); }
  const browserRoot = join(await mkdtemp(join(tmpdir(), "coder-bvf-")), "browser");
  const full = await on(createApp({ ...(await mk("bvf")), env: { ...process.env, CODER_IMAGE: "full" }, browserRoot, send: async () => ({}) }));
  try {
    assert.deepEqual(await get(full.base, "/browser/screen?project=shop-bv4"), [200, { closed: true, control: false }], "a look does not start it");
    assert.deepEqual(await post(full.base, "/browser/control", { take: true }), [409, { error: "Coder hasn't opened a browser in this chat yet." }]);
    assert.deepEqual(await post(full.base, "/browser/input", { kind: "click", x: 1, y: 1 }), [409, { error: "Take over first." }]);
    assert.deepEqual(await post(full.base, "/browser/control", { take: false }), [200, { control: false, had: false }]);
  } finally { full.srv.close(); }
});

test("BV5 the Worker: signed in, in CODER_USERS, the chat's owner; a sleeping machine is not woken for a look; Wake, take over, input, hand back", async () => {
  const { handleCoder } = await import("../src/coder-routes.mjs");
  const bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket };
  bucket.m.set("coder/u1/shop-bv5/meta.json", JSON.stringify({ id: "shop-bv5", name: "ana/shop", repo: "ana/shop", title: "Fix", base: "main", branch: "coder/shop-bv5", turn: 1, saved: 1, status: "idle", at: 1 }));
  const machine = [];
  let who = { id: "u1", email: "me@x.y" }, awake = false, answer = {};
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => who, awake: async () => awake,
    container: (name) => ({ fetch: async (req) => {
      const u = new URL(req.url), body = req.method === "POST" ? await req.json() : null;
      machine.push({ name, path: u.pathname + u.search, body });
      const a = answer[u.pathname] || { ok: true };
      return Response.json(a, { status: a.status || 200 });
    } }) };
  const go = (p, init = {}) => handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps);
  const look = (q = "") => go("projects/shop-bv5/browser" + q);
  const act = (b) => go("projects/shop-bv5/browser", { method: "POST", body: JSON.stringify(b) });
  // Guarded: signed out, not in CODER_USERS, another person's chat.
  who = null;
  assert.equal((await look()).status, 401);
  who = { id: "u1", email: "other@x.y" };
  assert.equal((await look()).status, 403);
  who = { id: "u2", email: "me@x.y" };
  assert.equal((await look()).status, 404, "not this person's chat");
  who = { id: "u1", email: "me@x.y" };
  assert.deepEqual(machine, []);
  // Asleep: said, not woken; take over and input refused.
  assert.deepEqual(await (await look()).json(), { ok: true, asleep: true });
  assert.equal((await act({ take: true })).status, 409);
  assert.equal((await act({ input: { kind: "click", x: 1, y: 1 } })).status, 409);
  assert.deepEqual(machine, [], "the machine is not asked");
  // Wake: asked on purpose.
  answer = { "/browser/screen": { closed: true, control: false } };
  assert.deepEqual(await (await act({ wake: true })).json(), { ok: true, closed: true, control: false });
  assert.deepEqual(machine.at(-1), { name: "u1-shop-bv5", path: "/browser/screen", body: null });
  awake = true;
  answer = { "/browser/screen": { url: "https://shop.example/", title: "Shop", hash: "abc", shot: "AAAA", w: 1280, h: 800, control: false } };
  const r = await (await look("?since=ab%3Cx%3E")).json();
  assert.equal(r.url, "https://shop.example/");
  assert.equal(machine.at(-1).path, "/browser/screen?since=ab");
  answer = { "/browser/control": { control: true, shot: "BBBB", hash: "h1" } };
  assert.equal((await (await act({ take: true })).json()).control, true);
  assert.deepEqual(machine.at(-1).body, { take: true });
  answer = {};
  await act({ input: { kind: "click", x: 10, y: 20, extra: "no" } });
  assert.deepEqual(machine.at(-1).body, { kind: "click", x: 10, y: 20 }, "only the input's own fields");
  await act({ input: { kind: "open", url: "https://example.com/" } });
  assert.deepEqual(machine.at(-1).body, { kind: "open", url: "https://example.com/" });
  assert.equal((await act({ input: { kind: "file", name: "x", data: "AA" } })).status, 400);
  answer = { "/browser/control": { control: false, had: true } };
  assert.deepEqual(await (await act({ take: false })).json(), { ok: true, control: false, had: true });
  assert.deepEqual(machine.at(-1).body, { take: false });
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ──────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.BROWSER_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "browser-view-1130-" + name + ".png") }); };
// A small picture of a page (an SVG drawn to a JPEG in the page itself).
const PAGE_PIC = "PHN2Zz48L3N2Zz4=";

async function openApp(browser, start, data) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on("pageerror", (e) => { if (!/sandboxed/.test(String(e))) errors.push(String(e)); });
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname === "/api/coder/projects/c1/browser") {
      if (m === "POST") {
        const body = JSON.parse(route.request().postData() || "{}");
        posts.push(body);
        if (body.wake) { data.state = "on"; }
        if (typeof body.take === "boolean") data.control = body.take;
      }
      const d = data.state === "asleep" ? { asleep: true } : data.state === "closed" ? { closed: true, control: false } : { url: data.url, title: "Shop", hash: "h" + posts.length, shot: data.pic, w: 1280, h: 800, control: data.control };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, ...d }) });
    }
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + start, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSideBrowser:not([disabled])", { timeout: 15000 });
  return { page, errors, posts };
}

test("BV6 browser: Browser is right after Schedule with a globe; the page shows asleep (Wake), no browser yet, the live page; Take over sends clicks, typing, keys, scroll, an address; Hand back", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    // A picture of a page, made once in Chromium.
    const maker = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await maker.setContent('<body style="margin:0;font:28px sans-serif;background:#fff"><div style="background:#1f6feb;color:#fff;padding:24px 40px;font-weight:700">Ana’s Shop</div><div style="padding:40px"><h1 style="margin:0 0 20px">Your cart</h1><p>2 items · Total $42.00</p><button style="font-size:24px;padding:12px 28px;background:#111;color:#fff;border:0;border-radius:8px">Check out</button></div></body>');
    const pic = (await maker.screenshot({ type: "jpeg", quality: 70 })).toString("base64");
    await maker.close();
    const data = { state: "asleep", control: false, url: "https://shop.example/cart", pic };
    const { page, errors, posts } = await openApp(browser, "/", data);
    const ids = await page.$$eval("#gfColTools .gf-nav:not(.gf-subnav)", (l) => l.map((b) => b.id));
    const s = ids.indexOf("cdSideSchedule");
    assert.equal(ids[s + 1], "cdSideBrowser");
    assert.equal(await page.$$eval("#cdSideBrowser svg circle", (l) => l.length), 1);
    await shot(page, "sidebar");
    await page.click("#cdSideBrowser");
    await page.waitForSelector(".cd-page .cd-browser-box .cd-web [data-br='wake']");
    assert.equal(new URL(page.url()).pathname, "/browser");
    assert.match(await page.textContent(".cd-web-empty"), /asleep/);
    await shot(page, "asleep");
    // No browser yet.
    data.state = "closed";
    await page.waitForFunction(() => /hasn’t opened a browser/.test(document.querySelector(".cd-web-empty").textContent), null, { timeout: 8000 });
    assert.equal(await page.isDisabled(".cd-br-take"), true);
    await shot(page, "none");
    // Live.
    data.state = "on";
    await page.waitForSelector(".cd-br-shot", { timeout: 8000 });
    assert.equal((await page.textContent(".cd-br-addr")).trim(), "https://shop.example/cart");
    assert.match(await page.textContent(".cd-web-st"), /Coder isn’t using it/);
    assert.equal(posts.length, 0, "watching sends nothing");
    await shot(page, "watch");
    // Take over.
    await page.click(".cd-br-take");
    await page.waitForFunction(() => document.querySelector(".cd-br-take").textContent === "Hand it back");
    assert.deepEqual(posts.at(-1), { take: true });
    const box = await page.locator(".cd-br-shot").boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 4);
    await page.waitForFunction((n) => true, null);
    const click = posts.at(-1).input;
    assert.equal(click.kind, "click");
    assert.ok(Math.abs(click.x - 640) <= 2 && Math.abs(click.y - 200) <= 2, JSON.stringify(click));
    await page.keyboard.type("hi");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => true);
    for (let i = 0; i < 40 && !posts.some((p) => p.input && p.input.kind === "key"); i++) await page.waitForTimeout(50);
    assert.ok(posts.some((p) => p.input && p.input.kind === "type" && p.input.text === "hi"));
    assert.deepEqual(posts.find((p) => p.input && p.input.kind === "key").input, { kind: "key", key: "Enter" });
    await page.mouse.move(box.x + 100, box.y + 100);
    await page.mouse.wheel(0, 400);
    const scrolled = () => posts.filter((p) => p.input && p.input.kind === "scroll").reduce((a, p) => a + p.input.dy, 0);
    for (let i = 0; i < 40 && scrolled() <= 0; i++) await page.waitForTimeout(50);
    await page.waitForTimeout(300);
    assert.ok(scrolled() > 0 && scrolled() <= 400, "the wheel scrolls down: " + scrolled());
    await page.click("[data-br='back']");
    assert.deepEqual(posts.at(-1), { input: { kind: "back" } });
    await page.fill(".cd-br-url", "example.com");
    await page.press(".cd-br-url", "Enter");
    assert.deepEqual(posts.at(-1), { input: { kind: "open", url: "https://example.com" } });
    await shot(page, "taken");
    // Hand back.
    await page.click(".cd-br-take");
    await page.waitForFunction(() => document.querySelector(".cd-br-take").textContent === "Take over");
    assert.deepEqual(posts.at(-1), { take: false });
    const n = posts.length;
    await page.mouse.click(box.x + 50, box.y + 50);
    await page.waitForTimeout(200);
    assert.equal(posts.length, n, "no input after hand-back");
    // Wake.
    data.state = "asleep";
    await page.waitForSelector("[data-br='wake']", { timeout: 8000 });
    await page.click("[data-br='wake']");
    assert.deepEqual(posts.at(-1), { wake: true });
    await page.waitForSelector(".cd-br-shot", { timeout: 8000 });
    const text = await page.textContent(".cd-page");
    assert.ok(!/Claude|Anthropic/.test(text));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
