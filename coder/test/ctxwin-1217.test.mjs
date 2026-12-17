// THE CONTEXT WINDOW PANEL, CHECKED 2026-12-17 (the owner's screenshot: the rows with a fold arrow, System prompt, Tools
// (built-in), System tools (deferred) and Memory files, had their label pushed far right next to the number). Each row lines
// up: square, the arrow if any, the label from the left, then the number and the percent in right-aligned columns; an arrow
// row opens to its items; the deferred tools are not counted and say why; the numbers add up to the window; the autocompact
// buffer and "summarises the chat at N%" agree with the threshold the agent compacts at; the chip and "N% used" agree.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const K = await import("../container/coder-compact.mjs");
const M = await import("../container/coder-model.mjs");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("CW1 the window is the model's, and the buffer and 'summarises at' agree with where the agent compacts", () => {
  const win = M.modelWindow("grok-4.7");
  assert.equal(win, 500_000, "Grok 4.7's window, from CODER_MODELS");
  // A local chat (no percentage set: server.mjs compactVarsLocal): effective = 500k - 20k output; threshold 13k below.
  const L = K.compactLimits({ contextWindow: win, enabled: true });
  assert.equal(L.threshold, 467_000);
  const u = K.contextUsage({ system: "s".repeat(400), messages: [{ role: "user", content: "hi" }], limits: L, window: win });
  assert.equal(u.buffer, 33_000, "the buffer is the room above the threshold: 20k output reserve + 13k");
  assert.equal(u.window - u.buffer, L.threshold, "buffer and threshold agree");
  assert.equal(u.autoPct, 93, "467k of 500k");
  // With a percentage set (a cloud chat's 92, or the owner's override), both follow it.
  const C = K.compactLimits({ contextWindow: win, pct: 92, enabled: true });
  const c = K.contextUsage({ messages: [], limits: C, window: win });
  assert.equal(c.window - c.buffer, C.threshold);
  assert.equal(c.autoPct, Math.round((C.threshold / win) * 100));
  // Auto-compact off: no buffer, the footer says so.
  const off = K.contextUsage({ messages: [], limits: K.compactLimits({ contextWindow: win, enabled: false }), window: win });
  assert.equal(off.buffer, 0);
  assert.equal(off.autoPct, 0);
});

test("CW2 the numbers add up: the parts make 'used', used + free + buffer = the window, deferred tools are not counted", () => {
  const L = K.compactLimits({ contextWindow: 500_000, enabled: true });
  const deferred = [{ function: { name: "web_fetch", description: "d".repeat(30_000) } }, { function: { name: "notebook_edit", description: "e".repeat(30_000) } }];
  const messages = [{ role: "user", content: "x".repeat(4000) }, { role: "assistant", content: "", tool_calls: [{ id: "1", function: { name: "read", arguments: "{}" } }] }, { role: "tool", tool_call_id: "1", content: "f".repeat(48_000) }, { role: "assistant", content: "ok", tokens: 45_200 }];
  const base = { system: "a".repeat(13_600), tools: [{ function: { name: "bash", description: "b".repeat(80_000) } }], memory: [{ name: "/w/CODER.md", text: "m".repeat(1500) }], messages, limits: L, window: 500_000, model: "grok-4.7" };
  const u = K.contextUsage({ ...base, deferred });
  const none = K.contextUsage(base);
  assert.ok(u.deferredTokens > 14_000, "the deferred tools are measured");
  assert.equal(u.used, none.used, "but not counted in used");
  assert.equal(u.used, u.parts.reduce((n, p) => n + p.tokens, 0), "the parts make used");
  assert.equal(u.used + u.free + u.buffer, 500_000, "used + free + buffer = the window");
});

// THE PAGE
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CTXWIN_SHOTS || "";
const at = Date.now();
// The owner's screenshot of 2026-12-17, as the agent sends it.
const ctx = {
  model: "grok-4.7", window: 500000, used: 45267, buffer: 33000, free: 500000 - 33000 - 45267, autoPct: 93,
  parts: [{ name: "System prompt", tokens: 3400 }, { name: "System tools", tokens: 20500 }, { name: "MCP tools", tokens: 0 }, { name: "Memory files", tokens: 375 }, { name: "Skills", tokens: 592 }, { name: "Messages", tokens: 8300 }, { name: "Tool results", tokens: 12100 }],
  systemSections: [{ name: "Who Coder is", tokens: 1200 }, { name: "Doing tasks", tokens: 1300 }, { name: "Tone and style", tokens: 900 }],
  systemTools: [{ name: "bash", tokens: 4100 }, { name: "edit", tokens: 2600 }, { name: "read", tokens: 2200 }, { name: "write", tokens: 1500 }],
  deferredTools: [{ name: "web_fetch", tokens: 6000 }, { name: "notebook_edit", tokens: 5000 }, { name: "monitor", tokens: 4000 }], deferredTokens: 15000,
  memory: [{ name: "/Users/ana/shop/CODER.md", tokens: 375, bytes: 1500 }], connectors: [], skillsListed: { listed: 11, described: 11 }, level: "ok", warning: "",
};
const project = { id: "c1", title: "Shop fixes", status: "idle", mode: "auto", local: true, turn: 1, at, context: ctx };
const events = [{ type: "user", text: "Add rate limiting to the upload route", at }, { type: "text", text: "Added a limiter and four tests.", at }, { type: "done", at }];
async function openChat(browser, { dark = false, width = 1280 } = {}) {
  const ORIGIN = "https://gofarther.test";
  const api = (m, p) => ({
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    ["GET /api/coder/projects/" + project.id]: { project, events, queue: [] },
    "GET /api/coder/settings": { prefs: {} },
  }[m + " " + p] || {});
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const c = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" });
  if (dark) await c.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await c.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname)) });
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdCtxChip", { timeout: 15000 });
  await page.click("#cdCtxChip");
  await page.waitForSelector(".cd-ctxc");
  return { page, errors };
}
const shot = async (page, name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const box = await page.$eval(".cd-ctxc", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await page.screenshot({ path: path.join(SHOTS, name + "-panel.png"), clip: { x: Math.max(0, box.x - 24), y: Math.max(0, box.y - 24), width: box.width + 48, height: box.height + 90 } });
  await page.screenshot({ path: path.join(SHOTS, name + "-full.png") });
};
// Where each top-level row's parts sit: the label's text start, and the number's and percent's right edges.
const geometry = (page) => page.$$eval(".cd-ctxc-list > li:not(.cd-ctxc-sub)", (lis) => lis.map((li) => {
  const sq = li.querySelector(".cd-ctxc-sq").getBoundingClientRect();
  const lab = li.querySelector(":scope > span, :scope > button");
  const textNode = [...lab.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  const r = document.createRange(); r.selectNodeContents(textNode);
  return { label: textNode.textContent.trim(), sqRight: sq.right, labelLeft: lab.getBoundingClientRect().left, textLeft: r.getBoundingClientRect().left, hasArrow: !!li.querySelector(".cd-ctxc-car"), numRight: li.querySelector(":scope > b").getBoundingClientRect().right, pctRight: li.querySelector(":scope > em").getBoundingClientRect().right };
}));

test("CW3 the panel: every row lines up, arrow rows open to their items, deferred says why, the chip and the header agree", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { page, errors } = await openChat(browser, { dark });
      const tag = (dark ? "dark" : "light") + (process.env.CTXWIN_TAG ? "-" + process.env.CTXWIN_TAG : "");
      await shot(page, tag);
      // The chip's share and the header's are the same number.
      const chip = (await page.textContent("#cdCtxChip")).trim();
      assert.equal(chip, "9%");
      assert.ok((await page.textContent(".cd-ctxc-h span")).trim() === chip + " used");
      assert.ok((await page.textContent(".cd-ctxc-n")).includes("45.3k of 500k tokens"));
      const g = await geometry(page);
      assert.deepEqual(g.map((x) => x.label), ["System prompt", "Tools (built-in)", "System tools (deferred)", "Connector / MCP tools", "Skills", "Memory files", "Messages", "Files read / tool results", "Free space", "Autocompact buffer"]);
      const plain = g.filter((x) => !x.hasArrow), arrow = g.filter((x) => x.hasArrow);
      assert.ok(arrow.length >= 4, "System prompt, Tools (built-in), System tools (deferred) and Memory files open");
      for (const x of g) assert.ok(Math.abs(x.labelLeft - g[0].labelLeft) < 1, x.label + ": its label starts where the others do (" + x.labelLeft + " vs " + g[0].labelLeft + ")");
      for (const x of plain) assert.ok(x.textLeft - x.sqRight < 16, x.label + ": the text follows the square");
      for (const x of arrow) assert.ok(x.textLeft - x.sqRight < 34, x.label + ": the text follows the square and the arrow, not pushed right (" + (x.textLeft - x.sqRight) + "px)");
      for (const x of g) assert.ok(Math.abs(x.numRight - g[0].numRight) < 1, x.label + ": numbers in one right-aligned column");
      for (const x of g) assert.ok(Math.abs(x.pctRight - g[0].pctRight) < 1, x.label + ": percents in one right-aligned column");
      // The deferred tools: not counted, and the row says why.
      const def = await page.$eval('[data-ctx-part="def"]', (b) => { const li = b.closest("li"); return { pct: li.querySelector("em").textContent, title: li.getAttribute("title") || "" }; });
      assert.equal(def.pct, "\u2014");
      assert.match(def.title, /only when needed/i);
      assert.match(def.title, /not counted/i);
      // An arrow row opens to its items, under the label, the sizes in the number column.
      await page.click('[data-ctx-part="tools"]');
      await page.waitForSelector(".cd-ctxc-sub .cd-ctxc-memf");
      assert.equal(await page.getAttribute('[data-ctx-part="tools"]', "aria-expanded"), "true");
      assert.deepEqual(await page.$$eval(".cd-ctxc-sub .cd-ctxc-memf span", (l) => l.map((x) => x.textContent)), ["bash", "edit", "read", "write"]);
      const sub = await page.$$eval(".cd-ctxc-sub .cd-ctxc-memf", (l) => l.map((li) => ({ left: li.querySelector("span").getBoundingClientRect().left, right: li.querySelector("b").getBoundingClientRect().right })));
      const g2 = await geometry(page);
      const toolsRow = g2.find((x) => x.label === "Tools (built-in)");
      for (const s of sub) { assert.ok(Math.abs(s.left - toolsRow.textLeft) < 2, "an item starts under its row's label"); assert.ok(Math.abs(s.right - toolsRow.numRight) < 1, "an item's size sits in the number column"); }
      await shot(page, tag + "-expanded");
      await page.click('[data-ctx-part="tools"]');
      assert.equal(await page.$(".cd-ctxc-sub"), null, "and folds again");
      assert.deepEqual(errors, []);
      await page.context().close();
    }
    // At a narrower window the panel stays on the page.
    const { page } = await openChat(browser, { width: 1024 });
    const r = await page.$eval(".cd-ctxc", (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top }; });
    assert.ok(r.left >= 0 && r.right <= 1024 && r.top >= 0, "not clipped: " + JSON.stringify(r));
    await page.context().close();
  } finally { await browser.close(); }
});

test("CW4 the style sheet: only a row's own label grows, not the arrow inside a fold button", () => {
  assert.ok(!/#gfApp \.cd-ctxc-list span \{[^}]*flex: 1/.test(CSS), "the old rule grew every span, the arrow too");
  assert.match(CSS, /#gfApp \.cd-ctxc-list li > span \{[^}]*flex: 1/);
  assert.match(CSS, /#gfApp \.cd-ctxc-car \{[^}]*flex: none/);
  assert.match(JS, /Loaded only when needed, so not counted in the window/);
});
