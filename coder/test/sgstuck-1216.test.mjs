// THE SUGGESTED CONNECTORS CARD NEVER LOADING (live, 2026-12-16, the desktop app, a local chat): Coder's suggest_connectors
// card said "Loading your connectors…" for good, and again after the chat was opened again. Two causes: a local chat's
// connectors were refused (by the page, and by the server), and a card with a query made the chat's record without its
// list and then skipped the list's own load, so a refused answer left the list unset. The card now always ends in a list,
// "No connector matches …", or a short error line.
//   SG1  the server answers a local chat's GET of its connectors (with the query's matches); a POST is still refused.
//   SG2  page, local chat: the card asks Coder's server, lists the matching connector, and says no more "Loading".
//   SG3  page, local chat: a query with no matches says so.
//   SG4  page: a failed answer (404, 500, a dropped request) ends in a short error line, never "Loading".
//   SG5  page: opening the chat again (another chat, then back; and a reload) shows the list again; a fresh turn's card too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import { listKey } from "../src/coder-mcp.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };

// ── SG1 THE SERVER ───────────────────────────────────────────────────────────────────────────────────────────────────
const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef";
const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket });
const coder = (env) => async (p, init = {}) => { const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: uid, email: "me@x.y" }), container: () => ({ fetch: async () => { throw new Error("no machine"); } }), cloudPaused: true }); return { status: r.status, data: await r.json().catch(() => null) }; };

test("SG1 the server: a local chat's GET of its connectors is answered, with the query's matches; a POST is still refused", async () => {
  const bucket = memBucket(), go = coder(mkEnv(bucket));
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL })));
  await bucket.put(listKey(uid), JSON.stringify([{ id: "c7", name: "Context7", url: "https://mcp.context7.com/mcp", status: "ok", tools: [{ name: "resolve-library-id" }] }]));
  const all = await go("projects/local-abc1/connectors");
  assert.equal(all.status, 200, JSON.stringify(all.data));
  assert.deepEqual(all.data.connectors.map((c) => [c.id, c.name, c.on]), [["c7", "Context7", true]]);
  const hit = await go("projects/local-abc1/connectors?q=" + encodeURIComponent("context7 docs"));
  assert.equal(hit.status, 200);
  assert.deepEqual(hit.data.suggest.owned, ["c7"]);
  const none = await go("projects/local-abc1/connectors?q=" + encodeURIComponent("zzqqxx"));
  assert.equal(none.status, 200);
  assert.deepEqual(none.data.suggest.owned, []);
  const post = await go("projects/local-abc1/connectors", { method: "POST", body: JSON.stringify({ off: ["c7"] }) });
  assert.equal(post.status, 409);
  assert.equal(post.data.local, true);
});

test("SG1 the page's code: a local chat's GET of its connectors goes to the server; the card's loads end on failure", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /const lget = lp && lp\[2\] === 'connectors' && \(!init \|\| !init\.method \|\| init\.method === 'GET'\);/);
  const sg = js.slice(js.indexOf("  function sgLoad(force, q) {"), js.indexOf("  const sgState = "));
  assert.equal((sg.match(/\.catch\(\(\) => null\)/g) || []).length, 2, "both loads end, even on a dropped request");
  assert.match(sg, /c\.err = fail\(r\)/);
});

// ── THE PAGE ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const FOLDER = "/Users/ana/work/calc";
// (The desktop app's bridge: a turn's steps come from its runner's /state; the fresh turn shows a card for "context7 docs".)
const bridge = () => `(() => { window.__calls = [];
  let ev = [], last = null, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${INSTALL}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INSTALL}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; ev = []; push({ type: 'user', text: q.body.text }, { type: 'connectors_suggest', id: 'f1', query: 'context7 docs' }, { type: 'done', text: 'Here they are.' }); return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/mcp') return { status: 200, body: { ok: true, servers: [] } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const chat = (id, title) => ({ id, name: "calc", repo: "", title, base: "", branch: "", where: "local", computer: "vm", computerId: INSTALL, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
// (Waiting for its sign-in: what is connected is left out of the card since 2026-12-22, PS17.)
const CONNS = [{ id: "c7", name: "Context7", status: "auth", on: true, tools: [] }];
const CARD = (query) => [{ type: "user", text: "find me a docs connector" }, { type: "connectors_suggest", id: "s1", query }, { type: "done", text: "Here are your connectors." }];

// how: "ok" (a list, and the query's matches), or a failure: "404", "500", "drop" (the request never reaches the server).
async function site(browser, { how = "ok", query = "context7 docs" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, serviceWorkers: "block" });
  await ctx.addInitScript(bridge());
  const errors = [], asked = [];
  const state = { how };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      for (const id of ["local-hk1", "local-two"]) {
        const P = "/api/coder/projects/" + id;
        if (u.pathname === P + "/connectors" && m === "GET") {
          asked.push(id + (u.search || ""));
          if (state.how === "404") return j({ error: "not found" }, 404);
          if (state.how === "500") return j({}, 500);
          if (state.how === "drop") return route.abort();
          const q = u.searchParams.get("q") || "";
          const owned = /context7/i.test(q) ? ["c7"] : [];
          return j({ ok: true, connectors: CONNS, ...(q ? { suggest: { owned, catalog: [], generic: false } } : {}) });
        }
        if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: chat(id, "x") });
        if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (u.pathname === P && m === "GET") return j(id === "local-hk1" ? { project: chat(id, "Docs"), events: CARD(query), messages: [], queue: [] } : { project: chat(id, "Other"), events: [{ type: "user", text: "hi" }, { type: "done", text: "Hello." }], messages: [], queue: [] });
        if (u.pathname.startsWith(P + "/")) return j({ error: "lives on", local: true }, 409);
      }
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Docs", repo: "", where: "local", computer: "vm", computerId: INSTALL, at: Date.now() }, { id: "local-two", title: "Other", repo: "", where: "local", computer: "vm", computerId: INSTALL, at: Date.now() - 60000 }] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [], catalog: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  const open = async (id = "local-hk1") => {
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click('.gf-item[data-chat="' + id + '"]');
    await p.waitForSelector("#cdPlanSw");
  };
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await open();
  return { p, ctx, errors, asked, state, open };
}
// (What the card shows once it is settled: its rows' names, or its one line.)
const settled = async (p, timeout = 8000) => {
  await p.waitForFunction(() => { const c = document.querySelector("#gfApp .cd-sg"); return c && !/Loading your connectors/.test(c.textContent) && (c.querySelector(".cd-sg-row") || c.querySelector(".cd-sg-wait")); }, null, { timeout });
  return p.evaluate(() => { const c = document.querySelector("#gfApp .cd-sg"); return { rows: [...c.querySelectorAll(".cd-sg-row b")].map((b) => b.textContent), line: (c.querySelector(".cd-sg-wait") || {}).textContent || "", more: !!c.querySelector(".cd-sg-more") }; });
};

test("SG2 page, local chat: the card asks Coder's server and lists the matching connector", skip, async () => {
  const browser = await chromium.launch();
  try {
    const s = await site(browser);
    const got = await settled(s.p);
    assert.deepEqual(got.rows, ["Context7"]);
    assert.equal(got.line, "");
    assert.ok(got.more, "Browse more connectors stays under it");
    assert.ok(s.asked.some((x) => x.startsWith("local-hk1?q=")), "the query's matches were asked of the server: " + JSON.stringify(s.asked));
    assert.ok(s.asked.includes("local-hk1"), "and the chat's list");
    assert.deepEqual(s.errors, []);
  } finally { await browser.close(); }
});

test("SG3 page, local chat: a query with no matches says so", skip, async () => {
  const browser = await chromium.launch();
  try {
    const s = await site(browser, { query: "zzqqxx" });
    const got = await settled(s.p);
    assert.deepEqual(got.rows, []);
    assert.equal(got.line, "No connector matches “zzqqxx”.");
    assert.deepEqual(s.errors, []);
  } finally { await browser.close(); }
});

test("SG4 page: a failed answer (404, 500, a dropped request) ends in a short error line, never Loading", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const how of ["404", "500", "drop"]) {
      const s = await site(browser, { how });
      const got = await settled(s.p);
      assert.deepEqual(got.rows, [], how);
      assert.equal(got.line, how === "404" ? "not found" : how === "drop" ? "Coder could not be reached. Check your connection." : "Your connectors could not be loaded.", how);
      assert.ok(got.more, how);
      assert.deepEqual(s.errors, [], how);
      await s.ctx.close();
    }
  } finally { await browser.close(); }
});

test("SG5 page: opening the chat again shows the list again (another chat and back; a reload), and a fresh turn's card loads", skip, async () => {
  const browser = await chromium.launch();
  try {
    const s = await site(browser);
    assert.deepEqual((await settled(s.p)).rows, ["Context7"]);
    // Another chat, then back.
    await s.open("local-two");
    await s.p.waitForFunction(() => !document.querySelector("#gfApp .cd-sg"));
    await s.open("local-hk1");
    assert.deepEqual((await settled(s.p)).rows, ["Context7"]);
    // A reload, the way the app opens it again.
    await s.p.reload({ waitUntil: "domcontentloaded" });
    await s.open("local-hk1");
    assert.deepEqual((await settled(s.p)).rows, ["Context7"]);
    // A reload after a failure that has since cleared: the list, not the old error.
    s.state.how = "500";
    await s.p.reload({ waitUntil: "domcontentloaded" });
    await s.open("local-hk1");
    assert.equal((await settled(s.p)).line, "Your connectors could not be loaded.");
    s.state.how = "ok";
    await s.p.reload({ waitUntil: "domcontentloaded" });
    await s.open("local-hk1");
    assert.deepEqual((await settled(s.p)).rows, ["Context7"]);
    // A fresh turn in a new local chat's place: the card from the runner's steps loads too.
    await s.open("local-two");
    await s.p.fill("#cdIn", "which connectors do I have for docs");
    await s.p.press("#cdIn", "Enter");
    await s.p.waitForSelector("#gfApp .cd-sg", { timeout: 15000 });
    assert.deepEqual((await settled(s.p)).rows, ["Context7"]);
    assert.ok(s.asked.some((x) => x.startsWith("local-two?q=")), JSON.stringify(s.asked));
    assert.deepEqual(s.errors, []);
  } finally { await browser.close(); }
});
