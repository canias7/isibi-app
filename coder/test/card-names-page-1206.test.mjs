// The page's Ask card names each Tools page row tool by its row's name, never a snake_case internal name (live check,
// 2026-12-06: "Coder asks Use rename_chat"). Cards are built with the agent's own helpers, then drawn by the real page.
// CARD_NAMES_SHOT=<file> also saves a 2x picture of the Rename chat card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { TOOL_ROWS } from "../container/coder-toolchoices.mjs";
import { shownTool, toolChoiceAskWhy, askedWhy } from "../container/coder-perms.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOT = process.env.CARD_NAMES_SHOT || "";
const SNAKE = /\b[a-z]+(?:_[a-z]+)+\b/;
const BROWSER_ROWS = new Set(["Browser", "Browser reading", "Browser plan", "Browser recording"]);
const at = Date.now();

const tools = [];
for (const r of TOOL_ROWS) for (const t of r.rules) if (/^[A-Za-z_]\w*$/.test(t)) tools.push(BROWSER_ROWS.has(r.name) ? "mcp__claude-in-chrome__" + t : t);
const cards = tools.map((t, i) => ({ type: "permission", pid: "p" + i, tool: t, what: "Use " + shownTool(t), why: toolChoiceAskWhy(t), told: askedWhy(t), at }));
const rename = cards.find((c) => c.tool === "rename_chat");

async function openPage(browser, evs) {
  const ORIGIN = "https://gofarther.test";
  const project = () => ({ id: "c1", title: "Card names", repo: "isibi/app", base: "main", branch: "work", status: "running", mode: "default", turn: 1, at });
  const api = (method, p) => {
    if (p === "/api/coder/projects/c1/state") return [200, { running: true, events: [], next: 1, project: { ...project(), now: Date.now() } }];
    return [200, {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Rename this chat to Card names.", at }, ...evs], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
    }[method + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, j] = api(route.request().method(), u.pathname); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  return { page, errors, ctx };
}

test("Rename chat's card says Rename chat", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openPage(browser, [rename]);
    const card = page.locator('.cd-pl[data-perm="' + rename.pid + '"]');
    await card.waitFor({ timeout: 15000 });
    const text = await card.innerText();
    assert.match(text, /Rename chat/);
    assert.ok(!/rename_chat/.test(text), text);
    if (SHOT) await card.screenshot({ path: SHOT });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("no Ask card shows a snake_case internal name for any Tools page row tool", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const c of cards) {
      const { page, errors, ctx } = await openPage(browser, [c]);
      const card = page.locator('.cd-pl[data-perm="' + c.pid + '"]');
      await card.waitFor({ timeout: 15000 });
      const text = await card.innerText();
      assert.ok(!SNAKE.test(text), c.tool + ": " + text);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});
