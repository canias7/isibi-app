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
      assert.ok((await page.textContent(".cd-ctxc-n")).includes("45.3k of 500k pieces of text"));
      const g = await geometry(page);
      assert.deepEqual(g.map((x) => x.label), ["Coder’s instructions", "Tools (built-in)", "Tools loaded when needed", "Connectors", "Skills", "Memory files", "Messages", "Files read / tool results", "Free space", "Kept for the summary"]);
      const plain = g.filter((x) => !x.hasArrow), arrow = g.filter((x) => x.hasArrow);
      assert.ok(arrow.length >= 4, "System prompt, Tools (built-in), System tools (deferred) and Memory files open");
      for (const x of g) assert.ok(Math.abs(x.labelLeft - g[0].labelLeft) < 1, x.label + ": its label starts where the others do (" + x.labelLeft + " vs " + g[0].labelLeft + ")");
      for (const x of plain) assert.ok(x.textLeft - x.sqRight < 16, x.label + ": the text follows the square");
      for (const x of arrow) assert.ok(x.textLeft - x.sqRight < 34, x.label + ": the text follows the square and the arrow, not pushed right (" + (x.textLeft - x.sqRight) + "px)");
      for (const x of g) assert.ok(Math.abs(x.numRight - g[0].numRight) < 1, x.label + ": numbers in one right-aligned column");
      for (const x of g) assert.ok(Math.abs(x.pctRight - g[0].pctRight) < 1, x.label + ": percents in one right-aligned column");
      // The deferred tools: not counted, and the row says why.
      const def = await page.$eval('[data-ctx-part="def"]', (b) => { const li = b.closest("li"); return { pct: li.querySelector("em").textContent, title: li.getAttribute("data-tip") || "" }; });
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
    // At 1280 (the owner's window) and a narrower one the panel stays on the page, an arrow row open too.
    for (const [width, dark] of [[1280, false], [1280, true], [1024, false]]) {
      const { page } = await openChat(browser, { width, dark });
      await page.click('[data-ctx-part="tools"]');
      await page.waitForSelector(".cd-ctxc-sub .cd-ctxc-memf");
      const r = await page.$eval(".cd-ctxc", (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, sw: e.scrollWidth, cw: e.clientWidth }; });
      assert.ok(r.left >= 0 && r.right <= width && r.top >= 0 && r.bottom <= 900, width + (dark ? " dark" : "") + ": not clipped: " + JSON.stringify(r));
      assert.ok(r.sw <= r.cw, "nothing runs past its right edge");
      await page.context().close();
    }
  } finally { await browser.close(); }
});

test("CW4 the style sheet: only a row's own label grows, not the arrow inside a fold button", () => {
  assert.ok(!/#gfApp \.cd-ctxc-list span \{[^}]*flex: 1/.test(CSS), "the old rule grew every span, the arrow too");
  assert.match(CSS, /#gfApp \.cd-ctxc-list li > span \{[^}]*flex: 1/);
  assert.match(CSS, /#gfApp \.cd-ctxc-car \{[^}]*flex: none/);
  assert.match(JS, /Loaded only when needed, so not counted here/);
});

// "COMPACT NOW" AND THE NUMBERS AFTER IT (2026-12-17). The owner's /compact (Compact now sends it) ended the agent's job before
// the job's limits were made, so its result carried no numbers and the panel kept those from before the summary.
test("CW5 the owner's /compact (Compact now) ends with the numbers counted again, the summary's, and so do other early ends", async () => {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const big = "x".repeat(40_000);
  const history = [{ role: "user", content: "fix the totals " + big }, { role: "assistant", content: "Fixed. " + big }, { role: "user", content: "thanks" }, { role: "assistant", content: "Done." }];
  const run = (opts) => runCoder({
    send: async (req) => ({ message: { role: "assistant", content: K.isCompactRequest(req) ? "<summary>The totals were fixed.</summary>" : "ok" }, usage: { in: 5, out: 3 } }),
    exec: async () => ({ code: 0, output: "ok\n" }), emit: () => {},
    here: () => "/work/shop", root: "/work/shop", chatId: "c1", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
  }, { text: "", messages: history, ...opts });
  const before = await run({ text: "hi" });
  assert.ok(before.context && before.context.used > 20_000, "a normal turn has its numbers");
  const after = await run({ compact: { focus: "" } });
  assert.equal(after.compact.done, true);
  assert.ok(after.context, "the /compact job carries the numbers");
  assert.equal(after.context.window, 500_000);
  assert.equal(after.context.buffer, 33_000);
  assert.ok(after.context.used < before.context.used - 15_000, "counted after the summary: " + after.context.used + " < " + before.context.used);
  assert.equal(after.context.used + after.context.free + after.context.buffer, 500_000);
  // One too short to summarize ends early too, with its numbers.
  const short = await runCoder({ send: async () => ({ message: { role: "assistant", content: "ok" } }), exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => "/w", root: "/w", chatId: "c2", where: (p) => p }, { text: "", messages: [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }], compact: { focus: "" } });
  assert.equal(short.compact.done, false);
  assert.ok(short.context && short.context.window === 500_000, "a /compact that made no summary still carries the numbers");
});

test("CW6 in the page: Compact now closes the panel, sends /compact, and the panel shows the new numbers once it is done", { skip: !chromium && "playwright not installed" }, async () => {
  const CID = "0123456789abcdef0123456789abcdef";
  const AFTER = { ...ctx, used: 26000, free: 500000 - 33000 - 26000, parts: ctx.parts.map((x) => (x.name === "Messages" ? { ...x, tokens: 1800 } : x.name === "Tool results" ? { ...x, tokens: 0 } : x)) };
  const BRIDGE = `(() => { window.__calls = []; let ev = [], last = null;
    window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '/Users/ana/shop', label: '~/shop', name: 'shop', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body]);
        if (o.path === '/turn') { last = o.body; ev = [{ type: 'user', text: o.body.shown || o.body.text, ...(o.body.compact ? { compact: true } : {}) }]; return { status: 200, body: { ok: true } }; }
        if (o.path.startsWith('/state')) { ev.push({ type: 'note', text: 'Conversation compacted', compacted: { trigger: 'manual' } });
          return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: 'SUMMARY' }], context: ${JSON.stringify(AFTER)}, compact: { done: true, from: 0, to: 1 } } } }; }
        return { status: 200, body: { ok: true } }; } } }; })();`;
  const LOCALP = { id: "local-shop1", name: "shop", repo: "", title: "Shop fixes", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/shop", mode: "default", turn: 2, at, status: "idle", context: ctx };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, serviceWorkers: "block" });
    await c.addInitScript(BRIDGE);
    let meta = { ...LOCALP };
    const errors = [];
    await c.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url()), m = req.method();
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); if ("context" in b) meta = { ...meta, context: b.context }; return j({ ok: true, project: meta }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      if (u.pathname.startsWith("/api/")) return j({
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Shop fixes", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at }] },
        "GET /api/coder/projects/local-shop1": { project: meta, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed." }, { type: "user", text: "Add a test" }, { type: "done", text: "Added." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }, { role: "user", content: "Add a test" }, { role: "assistant", content: "Added." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
      }[m + " " + u.pathname] || {});
      const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await c.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click('.gf-item[data-chat="local-shop1"]');
    await p.waitForSelector("#cdCtxChip");
    assert.equal((await p.textContent("#cdCtxChip")).trim(), "9%");
    await p.click("#cdCtxChip");
    await p.waitForSelector("#cdCtxCompact");
    await p.click("#cdCtxCompact");
    assert.equal(await p.$(".cd-ctxc"), null, "the panel closes");
    await p.waitForFunction(() => window.__calls.some((x) => x[2] === "/turn" && x[3] && x[3].compact));
    // Once the summary is in, the chip and the panel show the numbers counted after it.
    await p.waitForFunction(() => { const b = document.querySelector("#cdCtxChip"); return b && b.textContent.trim() === "5%"; }, null, { timeout: 15000 });
    await p.click("#cdCtxChip");
    await p.waitForSelector(".cd-ctxc-list");
    assert.equal((await p.textContent(".cd-ctxc-h span")).trim(), "5% used");
    assert.ok((await p.textContent(".cd-ctxc-n")).includes("26k of 500k pieces of text"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
