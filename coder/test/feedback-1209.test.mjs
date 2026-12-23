// THE FEEDBACK REPORT FORM (2026-12-09; the drafts it also covered went on 2026-12-22): /feedback, /bug and /share open a form to
// write a report, empty or with the text typed after the command; the conversation goes only when added, from this chat, or this
// project's chats of the last 24 hours or 7 days; a report too big is sent without it; the conversation from before a compaction goes
// too. And nothing is left of drafted feedback on the page. Stubbed API (no model calls); the page in real Chromium.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as PL from "../src/coder-plugins.mjs";

const memBucket = () => {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
};
const put = (b, k, v) => b.put(k, JSON.stringify(v));
const req = (method, body) => new Request("https://x.test/", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
const inbox = (b) => [...b.m.keys()].filter((k) => k.startsWith("coder-feedback/")).map((k) => JSON.parse(b.m.get(k)));

test("F2 history scope: this chat, or this project's chats of the last 24 hours / 7 days; before-compaction messages kept", async () => {
  const b = memBucket(), now = Date.now(), H = 60 * 60 * 1000;
  const chat = (id, repo, at, words) => Promise.all([put(b, "coder/u1/" + id + "/meta.json", { id, repo, at }), put(b, "coder/u1/" + id + "/events.json", [{ type: "user", text: words }, { type: "note", text: "Conversation compacted" }, { type: "done", text: words + " after" }])]);
  await chat("ch1", "ana/shop", now, "here");
  await chat("ch2", "ana/shop", now - 5 * H, "five hours");
  await chat("ch3", "ana/shop", now - 3 * 24 * H, "three days");
  await chat("ch4", "ana/other", now, "other project");
  const ids = async (scope) => (await PL.chatsForScope(b, "u1", "ch1", scope, now)).map((c) => c.id).sort();
  assert.deepEqual(await ids("chat"), ["ch1"]);
  assert.deepEqual(await ids("day"), ["ch1", "ch2"]);
  assert.deepEqual(await ids("week"), ["ch1", "ch2", "ch3"]);
  const r = await (await PL.handlePluginRoutes(req("POST", { title: "T", details: "D", project: "ch1", transcript: true, scope: "day" }), b, "u1", ["feedback", "write"])).json();
  assert.equal(r.transcript, true);
  const rec = inbox(b)[0];
  assert.equal(rec.scope, "day");
  const texts = rec.transcript.map((t) => t.chat + ":" + t.text);
  for (const w of ["ch1:here", "ch1:here after", "ch2:five hours", "ch2:five hours after"]) assert.ok(texts.includes(w), w + " in " + texts);
  assert.ok(!texts.some((t) => /three days|other project|compacted/.test(t)));
});

test("F2b this project's chats (FO16): this folder on this computer only; a chat whose computer or folder isn't known stays out", async () => {
  const b = memBucket(), now = Date.now(), A = "a".repeat(32), B = "b".repeat(32), here = "/home/ana/shop";
  const chat = (id, more) => Promise.all([put(b, "coder/u1/" + id + "/meta.json", { id, repo: "", where: "local", at: now, ...more }), put(b, "coder/u1/" + id + "/events.json", [{ type: "user", text: id }])]);
  await chat("here", { folder: here, computerId: A });
  await chat("same", { folder: here + "/", computerId: A });
  await chat("elsewhere", { folder: "/home/ana/blog", computerId: A });
  await chat("other-computer", { folder: here, computerId: B, computer: "Work PC" });
  await chat("no-computer", { folder: here }); await chat("no-computer-2", { folder: here, computerId: "" });
  await chat("no-folder", { computerId: A, name: "shop" }); await chat("no-folder-2", { computerId: A, name: "shop" });
  await chat("cloud", { where: undefined, repo: "ana/shop", folder: undefined });
  const ids = async (pid, scope) => (await PL.chatsForScope(b, "u1", pid, scope, now)).map((c) => c.id).sort();
  for (const scope of ["day", "week"]) {
    assert.deepEqual(await ids("here", scope), ["here", "same"]);
    assert.deepEqual(await ids("other-computer", scope), ["other-computer"]);
    for (const alone of ["no-computer", "no-folder", "cloud"]) assert.deepEqual(await ids(alone, scope), [alone]);
  }
});

test("F2c over 200 chats: the open chat and the newest ones are still in the report, whatever their names", async () => {
  const b = memBucket(), now = Date.now(), MIN = 60 * 1000, list = b.list;
  // (Storage gives the time of each record's last write, and lists by name: the old chats come first.)
  b.list = async (o) => { const r = await list(o); r.objects = r.objects.sort((x, y) => (x.key < y.key ? -1 : 1)).map((x) => ({ ...x, uploaded: new Date((JSON.parse(b.m.get(x.key)) || {}).at || 0) })); return r; };
  const chat = (id, at) => Promise.all([put(b, "coder/u1/" + id + "/meta.json", { id, repo: "ana/shop", at }), put(b, "coder/u1/" + id + "/events.json", [{ type: "user", text: id }])]);
  for (let i = 0; i < 230; i++) await chat("a" + String(i).padStart(3, "0"), now - 30 * 24 * 60 * MIN - i);
  for (let i = 0; i < 25; i++) await chat("z" + String(i).padStart(2, "0"), now - (i + 1) * MIN);
  await chat("zz-open", now - 600 * MIN);
  const got = (await PL.chatsForScope(b, "u1", "zz-open", "week", now)).map((c) => c.id);
  assert.equal(got.length, 20);
  assert.ok(got.includes("zz-open"), "the open chat: " + got);
  for (let i = 0; i < 19; i++) assert.ok(got.includes("z" + String(i).padStart(2, "0")), "z" + i + ": " + got);
});

test("F3 a report too big goes without the conversation, not refused", async () => {
  const b = memBucket();
  const big = Array.from({ length: 50 }, (_, i) => ({ type: "user", text: "x".repeat(3000) + i }));
  const r = await PL.submitReport(b, "u1", { title: "T", details: "D" }, { transcript: true, events: big, maxBytes: 20_000 });
  assert.equal(r.ok, true); assert.equal(r.transcript, false); assert.equal(r.transcriptDropped, true);
  const rec = inbox(b)[0];
  assert.equal(rec.transcript, undefined); assert.equal(rec.transcriptDropped, true); assert.equal(rec.title, "T");
  assert.ok(PL.FEEDBACK_MAX_BYTES > 100_000);
});

test("F4 writing your own report: POST /feedback/write sends it (with this chat when asked); a missing title is refused", async () => {
  const b = memBucket();
  await put(b, "coder/u1/ch1/meta.json", { id: "ch1", repo: "ana/shop", at: Date.now() });
  await put(b, "coder/u1/ch1/events.json", [{ type: "user", text: "the box froze" }]);
  const r = await (await PL.handlePluginRoutes(req("POST", { title: "Box froze", area: "the page", details: "Typing stopped.", transcript: true, project: "ch1" }), b, "u1", ["feedback", "write"])).json();
  assert.equal(r.ok, true); assert.match(r.receipt, /^fbr_/);
  assert.deepEqual(inbox(b)[0].transcript.map((t) => t.text), ["the box froze"]);
  const bad = await PL.handlePluginRoutes(req("POST", { title: " ", details: "x" }), b, "u1", ["feedback", "write"]);
  assert.equal(bad.status, 400);
});

test("F6 the form's code: no maker names", () => {
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const mine = page.slice(page.indexOf("  // THE REPORT FORM'S FIELDS"), page.indexOf("  // /rename: the chat's new name"));
  assert.ok(mine.length > 500); assert.ok(!/Claude|Anthropic|\.claude/.test(mine));
});

// ── IN CHROMIUM (stubbed API) ──────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.FB_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function openApp(browser, { scheme = "light" } = {}) {
  const at = Date.now();
  const proj = { id: "a", title: "Chat a", repo: "ana/a", base: "main", branch: "coder/a", status: "idle", mode: "default", turn: 1, at };
  const events = [{ type: "user", text: "Grep was slow", at }, { type: "feedback", draftId: "fb0011223344", title: "Grep takes a minute on big repos", area: "grep", details: "grep over 40,000 files took 61 s.", at }, { type: "done", text: "Noted.", at }];
  const posts = [];
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {}, init: async () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 860 }, serviceWorkers: "block", colorScheme: scheme, deviceScaleFactor: 1 });
  if (scheme === "dark") await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      let body = {}, status = 200;
      const p = u.pathname.replace("/api/coder", "");
      if (m === "POST" && /^\/feedback\//.test(p)) posts.push({ path: p, body: JSON.parse(route.request().postData() || "{}") });
      if (p === "/feedback/write") body = { ok: true, receipt: "fbr_aaaabbbbccccdddd", sent: true };
      else if (p === "/github") body = { connected: true, login: "ana" };
      else if (p === "/projects") body = { projects: [proj] };
      else if (p === "/projects/a" && m === "GET") body = { project: proj, events, queue: [] };
      else if (p === "/settings") body = { prefs: {} };
      else body = { ok: true };
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdIn", { timeout: 15000 });
  await page.click('.gf-item[data-chat="a"]');
  await page.waitForSelector(".cd-ai", { timeout: 10000 });
  return { page, ctx, errors, posts };
}
const slash = async (page, text) => { await page.fill("#cdIn", text); await page.keyboard.press("Enter"); };

test("F8 in Chromium: /feedback, /bug, /share and /feedback <text> open the form; no draft card, list or Settings switch", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const scheme of ["light", "dark"]) {
      const a = await openApp(browser, { scheme });
      assert.equal(await a.page.locator('[class*="cd-fbcard"]').count(), 0, "the old draft card is not drawn");
      await slash(a.page, "/feedback");
      await a.page.waitForSelector("[data-fbw-send]");
      assert.deepEqual([await a.page.inputValue('[data-fb-f="w:title"]'), await a.page.inputValue('[data-fb-f="w:details"]')], ["", ""]);
      await a.page.click("[data-fbw-cancel]");
      // /bug opens the form; so do /share and /feedback <text>.
      await slash(a.page, "/bug The box froze");
      await a.page.waitForSelector('[data-fb-f="w:title"]');
      assert.equal(await a.page.inputValue('[data-fb-f="w:title"]'), "The box froze");
      await a.page.fill('[data-fb-f="w:details"]', "Typing stopped after a paste.");
      await a.page.check('[data-fb-tr="w"]');
      await a.page.selectOption('[data-fb-scope="w"]', "day");
      if (SHOTS) await a.page.locator(".cd-fbq").screenshot({ path: path.join(SHOTS, "feedback-1209-write-" + scheme + ".png") });
      await a.page.click("[data-fbw-send]");
      await a.page.waitForFunction(() => !document.querySelector("[data-fbw-send]"));
      const w = a.posts.find((x) => x.path === "/feedback/write").body;
      assert.deepEqual([w.title, w.details, w.transcript, w.scope, w.project], ["The box froze", "Typing stopped after a paste.", true, "day", "a"]);
      await slash(a.page, "/share");
      await a.page.waitForSelector("[data-fbw-cancel]"); await a.page.click("[data-fbw-cancel]");
      await slash(a.page, "/feedback the menu flickers");
      await a.page.waitForSelector('[data-fb-f="w:title"]');
      assert.equal(await a.page.inputValue('[data-fb-f="w:details"]'), "the menu flickers");
      await a.page.click("[data-fbw-cancel]");
      assert.deepEqual(a.errors, []);
      await a.ctx.close();
    }
    // The / menu lists /feedback and /bug (alias share).
    let a = await openApp(browser);
    await a.page.fill("#cdIn", "/bu");
    await a.page.waitForFunction(() => /\/bug/.test(document.body.innerText));
    await a.page.fill("#cdIn", "/feedb");
    await a.page.waitForFunction(() => /Write a feedback report/.test(document.body.innerText));
    await a.page.fill("#cdIn", "");
    // Settings: no switch for it.
    await a.page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await a.page.waitForSelector("#cdSetStop", { state: "attached" });
    assert.equal(await a.page.locator("#cdSetFbDraft").count(), 0);
    assert.ok(!/drafted feedback/i.test(await a.page.locator("body").innerText()));
    assert.deepEqual(a.errors, []);
    await a.ctx.close();
  } finally { await browser.close(); }
});
