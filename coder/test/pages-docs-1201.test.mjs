// PAGES, DOCS PASS (2026-12-01): pause replies (per page and all), the shared version ("Always share latest version"), asking
// the owner before each reply to a comment on a public page, and if_version pins on page data writes. Screenshots
// (docs/screens/pages-docs-1201-*.png) are written when PAGES_DOCS_SCREENS=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { artifactNow, artifactPages, pageLinkInfo, servePageContent } from "../src/coder-artifacts.mjs";
import { rememberPerson } from "../src/coder-artifact-share.mjs";
import { commentChange, sendToCoder } from "../src/coder-artifact-comments.mjs";
import { pageLiveRoute, commentsNow } from "../src/coder-artifact-live.mjs";
import { readPause, repliesPaused, setPagePause, setAllPause, resumeAllOnMessage } from "../src/coder-page-pause.mjs";
import { dbChange } from "../src/gloopy-pages.mjs";
import { artifactCommentsCall } from "../container/coder-artifact-comments.mjs";
import { ARTIFACT_DATA_TOOL, artifactDataCall } from "../container/coder-artifact-data.mjs";

const KEY = "k".repeat(40);
function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); const bytes = typeof v === "string" ? new TextEncoder().encode(v) : v; return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), body: null, httpMetadata: {} }; },
    async put(k, v) { m.set(k, v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const ANA = { id: "u1", email: "ana@test.dev" }, BO = { id: "u2", email: "bo@test.dev" };
const envOf = (bucket) => ({ CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: KEY, CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" });
const PAGE = (w) => "<!doctype html><html><head><title>Plan</title></head><body><p>" + w + "</p></body></html>";
async function fixture(caps) {
  const bucket = fakeBucket(), env = envOf(bucket);
  for (const u of [ANA, BO]) { await rememberPerson(bucket, u); await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); }
  const r = await artifactNow(env, bucket, "u1", {}, { html: PAGE("one"), title: "Plan", ...(caps ? { capabilities: caps } : {}) }, { chat: "chat-one" });
  assert.equal(r.ok, true, JSON.stringify(r));
  return { bucket, env, id: r.id, link: String(r.pageLink).split("/page/")[1] };
}
async function call(fx, user, pth, { method = "GET", body, coderAs, fetchFn } = {}) {
  const url = new URL("https://gofarther.dev/api/coder/" + pth);
  const req = new Request(url, { method, headers: body !== undefined ? { "content-type": "application/json" } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
  const parts = url.pathname.replace(/^\/api\/coder\/?/, "").split("/").filter(Boolean);
  const r = await pageLiveRoute(req, fx.env, fx.bucket, parts, url, { who: async () => user, coderAs: coderAs || (async () => ({ status: 200, data: {} })), fetchFn });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const pagesPost = async (fx, body) => { const r = await artifactPages(new Request("https://gofarther.dev/api/coder/pages", { method: "POST", body: JSON.stringify(body) }), fx.env, fx.bucket, "u1"); return { status: r.status, data: await r.json() }; };

test("PD1 pause one page: Send to Coder starts no turn, marks the thread sent, leaves 'Comments are waiting'; publishing again does not resume", async () => {
  const fx = await fixture();
  await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { who: "bo", role: "editor" } });
  const add = await commentChange(fx.bucket, "u1", fx.id, { uid: "u2", name: "bo" }, { op: "add", text: "Bigger title" }, { title: "Plan" });
  let r = await pagesPost(fx, { pauseReplies: fx.id });
  assert.equal(r.status, 200);
  assert.equal(r.data.pages.find((p) => p.id === fx.id).repliesPaused, true);
  assert.equal(r.data.pausedAll, false);
  let turns = 0;
  const sent = await call(fx, BO, "page-comments/" + fx.link, { method: "POST", body: { op: "send", thread: add.thread.id }, coderAs: async () => { turns++; return { status: 200, data: {} }; } });
  assert.equal(sent.status, 200); assert.equal(sent.data.waiting, true); assert.equal(turns, 0, "no turn while paused");
  assert.ok(sent.data.threads.find((t) => t.id === add.thread.id).sent, "the thread is marked sent");
  assert.match(fx.bucket.m.get("coder/u1/chat-one/page-notices.json"), /Comments are waiting on Page: “Plan”/);
  assert.ok(![...fx.bucket.m.keys()].some((k) => k.startsWith("coder/page-wakes/")), "no wake");
  await artifactNow(fx.env, fx.bucket, "u1", {}, { html: PAGE("two"), title: "Plan", id: fx.id, base: 1 }, { chat: "chat-one" });
  assert.equal(await repliesPaused(fx.bucket, "u1", fx.id), true, "publishing again does not start replies again");
  r = await pagesPost(fx, { pauseReplies: fx.id, on: false });
  assert.ok(!r.data.pages.find((p) => p.id === fx.id).repliesPaused);
  await call(fx, BO, "page-comments/" + fx.link, { method: "POST", body: { op: "send", thread: add.thread.id }, coderAs: async () => { turns++; return { status: 200, data: {} }; } });
  assert.equal(turns, 1, "resumed: the turn starts");
});

test("PD2 pause all: every page; the owner's next message resumes it; per-page pauses stay", async () => {
  const fx = await fixture();
  const r = await pagesPost(fx, { pauseAll: true });
  assert.equal(r.data.pausedAll, true);
  assert.equal(await repliesPaused(fx.bucket, "u1", fx.id), true);
  await setPagePause(fx.bucket, "u1", fx.id, true);
  assert.equal(await resumeAllOnMessage(fx.bucket, "u1"), true);
  assert.equal(await resumeAllOnMessage(fx.bucket, "u1"), false);
  const v = await readPause(fx.bucket, "u1");
  assert.equal(v.all, 0); assert.ok(v.pages[fx.id], "a page's own pause stays");
  await setAllPause(fx.bucket, "u1", false);
  const g = await artifactPages(new Request("https://gofarther.dev/api/coder/pages"), fx.env, fx.bucket, "u1");
  assert.equal((await g.json()).pausedAll, false);
  // The message route resumes it on the owner's own message, not on a page-comment turn.
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(routes, /resumeAllOnMessage\(bucket, uid\)/);
  assert.match(routes, /!fromNotice && body\.fromGithub !== true && !\/\^\\\[Page comment sent to Coder\\\]\/\.test\(said\)/);
});

test("PD3 the shared version: viewers and the public link see the version chosen; the owner and editors see the newest; 'latest' undoes it", async () => {
  const fx = await fixture();
  await artifactNow(fx.env, fx.bucket, "u1", {}, { html: PAGE("two"), title: "Plan", id: fx.id, base: 1 }, { chat: "chat-one" });
  await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { who: "bo", role: "viewer" } });
  let s = await call(fx, ANA, "page-share/" + fx.link);
  assert.equal(s.data.shareVersion, 0); assert.deepEqual(s.data.versions.map((v) => v.version), [2, 1]);
  s = await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { shareVersion: 1 } });
  assert.equal(s.data.shareVersion, 1);
  assert.equal((await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { shareVersion: 9 } })).status, 400);
  const open = async (u) => { const i = await (await pageLinkInfo(fx.env, fx.bucket, fx.link, async () => u)).json(); const c = await servePageContent(fx.env, fx.bucket, fx.link, new URL("https://gofarther.dev" + i.content)); return await c.text(); };
  assert.match(await open(BO), /<p>one<\/p>/, "the viewer sees version 1");
  assert.match(await open(ANA), /<p>two<\/p>/, "the owner sees the newest");
  // The latest pass cannot be forged by adding l=1.
  const i = await (await pageLinkInfo(fx.env, fx.bucket, fx.link, async () => BO)).json();
  assert.equal((await servePageContent(fx.env, fx.bucket, fx.link, new URL("https://gofarther.dev" + i.content + "&l=1"))).status, 404);
  await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { public: true } });
  assert.match(await (await servePageContent(fx.env, fx.bucket, fx.link, new URL("https://gofarther.dev/page/" + fx.link + "/content"))).text(), /<p>one<\/p>/, "public: version 1");
  s = await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { shareVersion: "latest" } });
  assert.equal(s.data.shareVersion, 0);
  assert.match(await open(BO), /<p>two<\/p>/);
  const js = readFileSync(new URL("../public/page-share.js", import.meta.url), "utf8");
  assert.match(js, /Always share latest version/); assert.match(js, /'Sharing version ' \+ v\.version/);
});
test("PD3 a question asked inside the page is answered from the version the asker sees", async () => {
  const fx = await fixture({ sample: {} }); fx.env.XAI_API_KEY = "x";
  await artifactNow(fx.env, fx.bucket, "u1", {}, { html: PAGE("two"), title: "Plan", id: fx.id, base: 1, capabilities: { sample: {} } }, { chat: "chat-one" });
  await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { who: "bo", role: "viewer" } });
  await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { shareVersion: 1 } });
  let sent = "";
  const fetchFn = async (url, init) => { sent = JSON.parse(init.body).input[0].content; return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] }); };
  const ask = async (u) => { sent = ""; assert.equal((await call(fx, u, "page-cap/" + fx.link, { method: "POST", body: { cap: "sample", op: "ask", args: { input: "What does it say?" } }, fetchFn })).status, 200); return (/<page>(.*)<\/page>/s.exec(sent) || [])[1]; };
  assert.match(await ask(BO), /one/); assert.doesNotMatch(await ask(BO), /two/);
  assert.match(await ask(ANA), /two/);
  await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { who: "bo", role: "editor" } }); assert.match(await ask(BO), /two/, "an editor sees the newest");
});

test("PD4 a public page: the owner is asked on the permission card before each reply to a comment", async () => {
  const fx = await fixture();
  const add = await commentChange(fx.bucket, "u1", fx.id, { uid: "u1", name: "ana" }, { op: "add", text: "Hi" }, { title: "Plan" });
  await sendToCoder(fx.bucket, "u1", { ...(JSON.parse(fx.bucket.m.get("coder/u1/artifacts/pages.json") || "[]")[0] || {}), id: fx.id, title: "Plan", chat: "chat-one" }, "x", add.thread.id, "ana", async () => ({ status: 200, data: {} }));
  await call(fx, ANA, "page-share/" + fx.link, { method: "POST", body: { public: true } });
  let r = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "reply", id: fx.id, thread: add.thread.id, text: "Done" }, { chat: "chat-one" });
  assert.equal(r.ask, true); assert.match(r.error, /is public, so the owner is asked before each reply/);
  r = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "reply", id: fx.id, thread: add.thread.id, text: "Done", approved: true }, { chat: "chat-one" });
  assert.equal(r.ok, true);
  // The job's side: asks, then sends again with approved: true; a no posts nothing.
  for (const answer of ["go", "no"]) {
    const calls = [], out = [];
    let asked = null;
    const h = { emit: (e) => out.push(e), reply: () => {}, deps: { envApi: async (b) => { calls.push(b); return b.approved ? { ok: true, text: "Replied" } : { ask: true, title: "Plan", error: "error: public" }; } }, askOwner: async (cd) => { asked = cd; return {}; }, answerOutcome: () => answer };
    await artifactCommentsCall({ id: "c1", args: { action: "reply", url: fx.id, thread: add.thread.id, text: "Ok" } }, h);
    assert.match(asked.why, /asked before each reply to a comment/);
    assert.equal(calls.length, answer === "go" ? 2 : 1);
    if (answer === "go") assert.equal(calls[1].approved, true);
    assert.equal(out.at(-1).code, answer === "go" ? 0 : -1);
  }
});

test("PD5 if_version: reads show versions; a pinned write fails on a stale version naming the current one; an unpinned write to an existing doc is refused for Coder; the page's own db is not pinned", async () => {
  const fx = await fixture({ db: {} });
  const db = (b) => artifactNow(fx.env, fx.bucket, "u1", {}, { op: "db", id: fx.id, ...b });
  let r = await db({ dbOp: "set", collection: "tasks", doc: "a", data: { t: "x" } });
  assert.equal(JSON.parse(r.text).version, 1, "created without a pin");
  r = await db({ dbOp: "get", collection: "tasks", doc: "a" });
  assert.equal(JSON.parse(r.text).version, 1);
  r = await db({ dbOp: "update", collection: "tasks", doc: "a", data: { t: "y" } });
  assert.match(r.error, /already exists \(version 1\): pass the version you last read as if_version/);
  r = await db({ dbOp: "update", collection: "tasks", doc: "a", data: { t: "y" }, if_version: 1 });
  assert.equal(JSON.parse(r.text).version, 2);
  r = await db({ dbOp: "str_replace", collection: "tasks", doc: "a", field: "t", old_str: "y", new_str: "z", if_version: 1 });
  assert.match(r.error, /is now at version 2 \(you pinned version 1\).*Nothing was written/);
  r = await db({ dbOp: "list", collection: "tasks", query: { limit: 10 } });
  assert.equal(JSON.parse(r.text).docs[0].version, 2);
  r = await db({ dbOp: "batch", writes: [{ op: "set", collection: "tasks", doc: "b", data: {} }, { op: "delete", collection: "tasks", doc: "a", if_version: 1 }] });
  assert.match(r.error, /write 2: .*version 2.*[Nn]othing was written(?!.*nothing was written)/);
  assert.equal((await db({ dbOp: "get", collection: "tasks", doc: "b" })).text, JSON.stringify({ doc: null }), "all or nothing");
  r = await db({ dbOp: "delete", collection: "tasks", doc: "a", if_version: 2 });
  assert.equal(r.ok, true);
  // The page's own window.claude.db (no pin) still overwrites, and bumps the version.
  const s = await dbChange(fx.bucket, "u1", fx.id, { op: "set", collection: "notes", doc: "n", data: { a: 1 } });
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "set", collection: "notes", doc: "n", data: { a: 2 } })).version, s.version + 1);
  // The tool: the field, its words, and a batch entry's pin passed through.
  const p = ARTIFACT_DATA_TOOL.function.parameters.properties;
  assert.equal(p.if_version.type, "integer");
  assert.match(ARTIFACT_DATA_TOOL.function.description, /pinned write fails, writes nothing and names the current version/);
  const calls = [];
  await artifactDataCall({ id: "d", args: { action: "batch", url: fx.id, writes: [{ op: "delete", collection: "c", doc_id: "d", if_version: 3 }] } }, { emit: () => {}, reply: () => {}, deps: { envApi: async (b) => { calls.push(b); return { ok: true, text: "{}" }; } } });
  assert.equal(calls[0].writes[0].if_version, 3);
  await artifactDataCall({ id: "e", args: { action: "update", url: fx.id, collection: "c", doc_id: "d", data: {}, if_version: 4 } }, { emit: () => {}, reply: () => {}, deps: { envApi: async (b) => { calls.push(b); return { ok: true, text: "{}" }; } } });
  assert.equal(calls[1].if_version, 4);
});

test("PD6 the Pages list: 'Pause all' in the header and 'Pause replies' on a page's ⋯ menu; CSS under #gfApp and in the dark sheet", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /id="cdPgPauseAll"/); assert.match(js, /'Pause all'/); assert.match(js, /'Pause replies'/); assert.match(js, /'Resume replies'/);
  assert.match(js, /They start again after you send your next message\./);
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  for (const c of [".cd-pg-acts", ".cd-pg-paused"]) assert.match(css, new RegExp("#gfApp \\" + c));
  assert.match(readFileSync(new URL("../public/page-share.css", import.meta.url), "utf8"), /\.gfs-ver \{[^}]*var\(--mks-l2\)/, "the share box's rows take the app's own colours, light and dark");
});

// ── SCREENSHOTS (PAGES_DOCS_SCREENS=1) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
test("PD7 screenshots", { skip: process.env.PAGES_DOCS_SCREENS !== "1" || !chromium }, async () => {
  const dir = new URL("../../docs/screens/", import.meta.url).pathname; mkdirSync(dir, { recursive: true });
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8"), shareJs = readFileSync(new URL("../public/page-share.js", import.meta.url), "utf8");
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 900, height: 640 }, deviceScaleFactor: 2 });
  await pg.setContent("<style>" + css + "</style><div id=gfApp></div>");
  await pg.addScriptTag({ content: shareJs });
  await pg.evaluate(() => { const d = { ok: true, title: "Plan", link: "https://gofarther.dev/page/x", public: false, version: 3, shareVersion: 2, versions: [{ version: 3 }, { version: 2, label: "Before review" }, { version: 1 }], people: [{ name: "bo", email: "bo@test.dev", role: "viewer" }] }; window.GFShare.open({ link: "x", focus: false, api: async () => ({ status: 200, data: d }) }); });
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: dir + "pages-docs-1201-share-version.png" });
  await b.close();
});

test("PD8 browser: 'Pause all' in the Pages header and 'Pause replies' on a page's ⋯ menu", { skip: !chromium && "playwright not installed" }, async () => {
  const { existsSync, statSync } = await import("node:fs");
  const path = (await import("node:path")).default;
  const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const L = (c) => "https://gofarther.test/page/" + c.repeat(22);
  const data = { pages: [
    { id: "pq4dash00001", title: "Q4 dashboard", version: 4, at: Date.now() - 86400e3, updated: Date.now() - 2 * 3600e3, link: L("b"), comments: 2 },
    { id: "pcanias00001", title: "Canias", version: 2, at: Date.now() - 6 * 86400e3, updated: Date.now() - 5 * 86400e3, link: L("a") },
  ], pausedAll: false };
  const posts = [];
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await ctx.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      const j = (o) => route.fulfill({ contentType: "application/json", body: JSON.stringify(o) });
      if (u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<body style='margin:0;background:#f3f0ea'><h1 style='font:48px Georgia;padding:40px'>Page</h1></body>" });
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/coder/pages" && m === "POST") {
          const body = JSON.parse(route.request().postData() || "{}"); posts.push(body);
          if (typeof body.pauseAll === "boolean") data.pausedAll = body.pauseAll;
          if (body.pauseReplies) { const p = data.pages.find((x) => x.id === body.pauseReplies); if (body.on !== false) p.repliesPaused = true; else delete p.repliesPaused; }
          return j({ ok: true, pages: data.pages, pausedAll: data.pausedAll });
        }
        if (u.pathname === "/api/coder/pages") return j({ ok: true, pages: data.pages, types: [], shared: [], pausedAll: data.pausedAll });
        if (u.pathname === "/api/coder/github") return j({ connected: true, login: "ana" });
        if (u.pathname === "/api/coder/projects") return j({ projects: [] });
        return j({});
      }
      const file = path.join(PUB, ["/", "/pages"].includes(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/pages", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-pages-box .cd-pgc", { timeout: 15000 });
    await page.click('[data-pg-more="pcanias00001"]');
    const items = await page.$$eval(".cd-pgc[data-pg='pcanias00001'] .cd-pgc-menu:not([hidden]) .cd-pgc-mi", (l) => l.map((b) => b.textContent));
    assert.ok(items.includes("Pause replies"));
    await page.waitForTimeout(500);
    if (process.env.PAGES_DOCS_SCREENS === "1") await page.screenshot({ path: path.join(SHOTS, "pages-docs-1201-pause-menu.png") });
    await page.click('[data-pg-pause="pcanias00001"]');
    await page.waitForFunction(() => /Replies paused/.test(document.querySelector(".cd-pgc[data-pg='pcanias00001'] .cd-pgc-meta").textContent));
    assert.deepEqual(posts.at(-1), { pauseReplies: "pcanias00001", on: true });
    await page.click("#cdPgPauseAll");
    await page.waitForSelector(".cd-pg-paused");
    assert.equal(await page.textContent("#cdPgPauseAll"), "Resume all");
    assert.deepEqual(posts.at(-1), { pauseAll: true });
    await page.waitForTimeout(300);
    if (process.env.PAGES_DOCS_SCREENS === "1") await page.screenshot({ path: path.join(SHOTS, "pages-docs-1201-pause-all.png") });
  } finally { await browser.close(); }
});
