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

test("BV1 the browser is a window in the chat, not a page of its own: no /browser address", () => {
  assert.equal(isAppPath("/browser"), false);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(!js.includes("function openBrowserWin(") && !js.includes("function closeBrowserWin(") && js.includes("function drawBubble("));
  assert.ok(!js.includes("cdSideBrowser") && !js.includes("id=\"cdBrowser\""));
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
  // (By behaviour, with a real browser: cloud-browser-0101.test.mjs.)
  assert.match(src, /chrome: coderBrowserHub\(\), chromeTaken: \(\) => \{ coderChats\.add\(project\); return coderTaken\(\); \}, chromeHandedBack: \(\) => coderBack\.delete\(project\), chromeGiven:/);
  assert.match(src, /if \(had\) for \(const p of coderChats\) if \(p !== but\) coderBack\.add\(p\);/);
});

test("BV4 the machine's routes: none on the small image; a look never starts the browser; no input before Take control", async () => {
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
    assert.deepEqual(await get(full.base, "/browser/screen?project=shop-bv4&stream=1&lane=2"), [200, { closed: true, control: false }], "nor a stream of it");
    // (Take control starts it since 2027-01-01, as a Mate's: cloud-browser-0101.test.mjs, with a real one.)
    assert.deepEqual(await post(full.base, "/browser/input", { kind: "click", x: 1, y: 1 }), [409, { error: "Take control first." }]);
    assert.deepEqual(await post(full.base, "/browser/control", { take: false }), [200, { control: false, had: false }]);
  } finally { full.srv.close(); }
});

test("BV5 the Worker: signed in, in CODER_USERS, the chat's owner; a sleeping machine is not woken for a look; take control, input, hand back", async () => {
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
  // Asleep: said, not woken; input refused, and there is nothing to hand back.
  assert.deepEqual(await (await look()).json(), { ok: true, asleep: true });
  assert.deepEqual(await (await look("?stream=1&lane=1")).json(), { ok: true, asleep: true });
  assert.equal((await act({ input: { kind: "click", x: 1, y: 1 } })).status, 409);
  assert.deepEqual(await (await act({ take: false })).json(), { ok: true, control: false, asleep: true });
  assert.deepEqual(machine, [], "the machine is not asked");
  // Take control wakes it (since 2027-01-01, as a Mate's; there is no Wake of its own any more).
  answer = { "/browser/control": { control: true, shot: "AAAA", hash: "h0" } };
  assert.equal((await act({ wake: true })).status, 409); assert.deepEqual(machine, []);
  assert.equal((await (await act({ take: true })).json()).control, true);
  assert.deepEqual(machine.at(-1), { name: "u1-shop-bv5", path: "/browser/control", body: { take: true, project: "shop-bv5" } });
  awake = true;
  assert.equal((await act({ wake: true })).status, 400);
  answer = { "/browser/screen": { url: "https://shop.example/", title: "Shop", hash: "abc", shot: "AAAA", w: 1280, h: 800, control: false } };
  const r = await (await look("?since=ab%3Cx%3E")).json();
  assert.equal(r.url, "https://shop.example/");
  assert.equal(machine.at(-1).path, "/browser/screen?since=ab&project=shop-bv5");
  answer = { "/browser/control": { control: true, shot: "BBBB", hash: "h1" } };
  assert.equal((await (await act({ take: true })).json()).control, true);
  assert.deepEqual(machine.at(-1).body, { take: true, project: "shop-bv5" });
  answer = {};
  await act({ input: { kind: "click", x: 10, y: 20, extra: "no" } });
  assert.deepEqual(machine.at(-1).body, { kind: "click", x: 10, y: 20, project: "shop-bv5" }, "only the input's own fields");
  await act({ input: { kind: "open", url: "https://example.com/" } });
  assert.deepEqual(machine.at(-1).body, { kind: "open", url: "https://example.com/", project: "shop-bv5" });
  await act({ input: { kind: "drag", x: 1, y: 2, x2: 30, y2: 40, lane: 2 } });
  assert.deepEqual(machine.at(-1).body, { kind: "drag", x: 1, y: 2, x2: 30, y2: 40, lane: 2, project: "shop-bv5" });
  await act({ input: { kind: "file", name: "x", data: "AA", url: 5 } });
  assert.deepEqual(machine.at(-1).body, { kind: "file", name: "x", data: "AA", project: "shop-bv5" });
  await act({ input: { kind: "tab", id: 3 } });
  assert.deepEqual(machine.at(-1).body, { kind: "tab", id: 3, project: "shop-bv5" });
  const asked = machine.length;
  for (const kind of ["newtab", "describe", "eval", ""]) assert.equal((await act({ input: { kind } })).status, 400, kind);
  assert.equal(machine.length, asked, "what is not on the list never reaches the machine");
  await act({ take: true, lane: 9, url: "javascript:alert(1)" });
  assert.deepEqual(machine.at(-1).body, { take: true, lane: 4, project: "shop-bv5" }, "only a web address");
  answer = { "/browser/control": { control: false, had: true } };
  assert.deepEqual(await (await act({ take: false })).json(), { ok: true, control: false, had: true });
  assert.deepEqual(machine.at(-1).body, { take: false, project: "shop-bv5" });
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ──────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
// A small picture of a page (an SVG drawn to a JPEG in the page itself).
const PAGE_PIC = "PHN2Zz48L3N2Zz4=";

async function openApp(browser, start, data, viewport = { width: 1280, height: 820 }) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on("pageerror", (e) => { if (!/sandboxed/.test(String(e))) errors.push(String(e)); });
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname === "/api/coder/projects/c1") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ project: projects[0], queue: [], events: [{ type: "user", text: "Fix the cart total" }, ...(data.events ? [{ type: "bash", id: "b1", tool: "browser", verb: "Open", command: "https://shop.example/cart" }, { type: "result", id: "b1", code: 0, output: "Page: Shop" }] : []), { type: "answer", text: "Done." }] }) });
    if (u.pathname === "/api/coder/projects/c1/browser") {
      if (m === "GET") data.looks = (data.looks || 0) + 1;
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
  await page.waitForSelector("#cdSidePages:not([disabled])", { timeout: 15000, state: "attached" });
  return { page, errors, posts };
}

test("BV6 browser (2026-12-04, cloud removed): an old cloud chat has no browser bubble, no window and no Watch", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const data = { state: "on", control: false, url: "https://shop.example/cart", pic: "", looks: 0, events: true };
    const { page, errors } = await openApp(browser, "/", data);
    await page.click("#gfRecents [data-chat='c1']");
    await page.waitForSelector("#gfApp .cd-cmd, #gfApp .tl-done", { timeout: 8000 });
    await page.waitForTimeout(500);
    assert.equal(await page.$("#gfApp .cd-bb"), null, "no bubble");
    assert.equal(await page.$("[data-bw-watch]"), null, "no Watch");
    assert.equal(await page.$(".cd-bw"), null, "no window");
    assert.equal(data.looks, 0, "nothing asks a cloud machine's browser");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("BV8 every browser call names the chat (live fix: the machine refused with \"bad project\")", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(src, /callP = \(path, init\) => call\(path \+ \(path\.includes\("\?"\) \? "&" : "\?"\) \+ "project=" \+ encodeURIComponent\(id\)/);
  assert.match(src, /postP = \(path, b, more\) => post\(path, \{ \.\.\.\(b \|\| \{\}\), project: id \}, more\)/);
  assert.match(src, /coderBrowser\(\{ request, url, call: callP, post: postP, awake \}\)/);
});

test("BV9 the browser's tools are shown by a plain name, never their internal one", async () => {
  const { shownTool, toolChoiceAskWhy, askedWhy } = await import("../container/coder-perms.mjs");
  assert.equal(shownTool("mcp__claude-in-chrome__tabs_context_mcp"), "Browser: tabs context");
  assert.equal(shownTool("mcp__claude-in-chrome__navigate"), "Browser: navigate");
  assert.equal(shownTool("Artifact"), "Pages");
  assert.equal(shownTool("Bash"), "Bash");
  assert.doesNotMatch(toolChoiceAskWhy("mcp__claude-in-chrome__navigate") + askedWhy("mcp__claude-in-chrome__computer"), /claude/i);
});
