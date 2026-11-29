// EMPTY CHATS STAY OUT OF RECENTS (owner, 2026-11-29, Claude Code's way: a session shows in the list only once its first
// message is sent). Worker: the list marks them `empty`; abandoned ones (over an hour, no messages) are cleaned up with their
// machine. Page: Recents leaves them out until the first message is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isEmptyChat, listChats, sweepEmptyChats, EMPTY_CHAT_TTL } from "../src/coder-routes.mjs";

function bucket(objs) {
  const m = new Map(Object.entries(objs).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    m,
    async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}

test("isEmptyChat: only a chat with no message sent, no title and no job", () => {
  assert.equal(isEmptyChat({ id: "a", turn: 0, title: "", status: "idle" }), true);
  assert.equal(isEmptyChat({ id: "a", turn: 1, title: "", status: "idle" }), false);
  assert.equal(isEmptyChat({ id: "a", turn: 0, title: "Fix it", status: "idle" }), false);
  assert.equal(isEmptyChat({ id: "a", turn: 0, title: "", status: "running" }), false);
  assert.equal(isEmptyChat(null), false);
});

test("the list marks empty chats; old empty ones go with their machine, chats with messages are kept", async () => {
  const now = Date.now(), old = now - EMPTY_CHAT_TTL - 1000;
  const b = bucket({
    "coder/u/fresh/meta.json": { id: "fresh", repo: "a/b", turn: 0, title: "", status: "idle", at: now },
    "coder/u/stale/meta.json": { id: "stale", repo: "a/b", turn: 0, title: "", status: "idle", at: old },
    "coder/u/kept/meta.json": { id: "kept", repo: "a/b", turn: 0, title: "", status: "idle", at: old },
    "coder/u/kept/messages.json": [{ role: "user", content: "hi" }],
    "coder/u/used/meta.json": { id: "used", repo: "a/b", turn: 2, title: "Done", status: "idle", at: old },
  });
  const list = await listChats(b, "u");
  const by = Object.fromEntries(list.map((x) => [x.id, x]));
  assert.equal(by.fresh.empty, true);
  assert.equal(by.stale.empty, true);
  assert.equal(by.used.empty, undefined);
  const dropped = [];
  const after = await sweepEmptyChats(b, "u", list, { dropMachine: async (n) => dropped.push(n) }, now);
  assert.deepEqual(after.map((x) => x.id).sort(), ["fresh", "kept", "used"]);
  assert.deepEqual(dropped, ["u-stale"]);
  assert.equal(b.m.has("coder/u/stale/meta.json"), false);
  assert.equal(b.m.has("coder/u/kept/meta.json"), true);
});

test("the projects route cleans up when the list is read", () => {
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(src, /index = await sweepEmptyChats\(bucket, uid, index, deps\)/);
});

const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("page: an empty chat is not in Recents until its first message is sent", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const proj = (id, x) => ({ id, title: "", repo: "ana/" + id, base: "main", branch: "coder/" + id, status: "idle", mode: "default", turn: 0, at, ...x });
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" })).newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    let sent = false;
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        if (m === "POST" && /\/projects\/new\/message$/.test(u.pathname)) { sent = true; return route.fulfill({ contentType: "application/json", body: JSON.stringify({ project: proj("new", { status: "running", turn: 1, title: "Hello there" }) }) }); }
        const one = u.pathname.match(/^\/api\/coder\/projects\/(\w+)$/);
        let body = {};
        if (u.pathname === "/api/coder/github") body = { connected: true, login: "ana" };
        else if (u.pathname === "/api/coder/projects") body = { projects: [{ ...proj("new"), empty: !sent }, { id: "old", repo: "ana/old", title: "Old work", status: "idle", at: at - 5000 }] };
        else if (one && m === "GET") body = { project: one[1] === "old" ? proj("old", { title: "Old work", turn: 3 }) : proj(one[1]), events: [], queue: [] };
        else if (u.pathname === "/api/coder/settings") body = { prefs: {} };
        else if (/\/state$/.test(u.pathname)) body = { running: false, events: [], next: 0, project: proj(u.pathname.split("/")[4]) };
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
      }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/?chat=new", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdIn", { timeout: 15000 });
    await page.waitForSelector('.gf-item[data-chat="old"]', { timeout: 10000 });
    assert.equal(await page.locator('.gf-item[data-chat="new"]').count(), 0);
    await page.fill("#cdIn", "Hello there");
    await page.press("#cdIn", "Enter");
    await page.waitForSelector('.gf-item[data-chat="new"]', { timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
