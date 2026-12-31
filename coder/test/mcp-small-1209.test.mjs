// SMALL CONNECTOR MATCHES (owner, 2026-12-09; Claude Code's MCP docs, mcp.md):
//  MS1 "Reset choices" (`claude mcp reset-project-choices`): the project's approvals and rejections of .mcp.json servers are
//      forgotten, so they wait for approval again; settings-file approvals stay
//  (MS2 and MS5 were Import from another app, taken out by the owner's decision, 2026-12-26: MS7)
//  MS3 the 25,000-token output cap (MAX_MCP_OUTPUT_TOKENS as CODER_MAX_MCP_OUTPUT_TOKENS) and the 10,000-token warning
//  MS4 local-mcp.mjs's header comment names ~/.coder.json, not the reference app's file
//  MS6 real Chromium: /mcp's Reset choices and `/mcp reset-project-choices`. Screenshots (deviceScaleFactor 2) to docs/screens/ with MS_SHOTS=1.
// No paid calls: no model is asked, no MCP server is started for real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import * as M from "../container/local-mcp-manage.mjs";
import * as L from "../container/local-mcp.mjs";
import * as R from "../container/coder-resources.mjs";
import { CONNECTOR_WARN_CHARS } from "../container/coder-agent.mjs";
import { isAppPath } from "../src/coder-page.mjs";
import { prefsOf, prefsChange, machinePrefs } from "../src/coder-routes.mjs";
import { prefsIn, usePrefs } from "../container/server.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const PUB = join(here, "..", "public") + "/";
const SHOTS = join(here, "..", "..", "docs", "screens");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const OTHER = ["Library", "Application Support", "Claude", "claude_desktop_config.json"];

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ms1209-")));
  const home = join(top, "home"), folder = join(top, "shop");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(folder);
  return { top, home, folder, choicesFile: join(top, "mem", "mcp-choices.json"), done: () => rmSync(top, { recursive: true, force: true }) };
}
const noSpawn = () => { throw new Error("not on this test computer"); };

test("MS1 reset-project-choices forgets approvals and rejections; settings approvals stay", async () => {
  const c = computer();
  writeFileSync(join(c.folder, ".mcp.json"), JSON.stringify({ mcpServers: { a: { command: "/nowhere/a" }, b: { command: "/nowhere/b" }, s: { command: "/nowhere/s" } } }));
  mkdirSync(join(c.folder, ".coder")); writeFileSync(join(c.folder, ".coder", "settings.json"), JSON.stringify({ enabledMcpjsonServers: ["s"] }));
  mkdirSync(dirname(c.choicesFile), { recursive: true });
  writeFileSync(c.choicesFile, JSON.stringify({ approved: ["a"], rejected: ["b"], disabled: ["x"], tools: { a: { t: "block" } } }));
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, spawn: noSpawn, platform: "darwin", trusted: true });
  try {
    let st = await mcp.sync();
    assert.equal(st.find((x) => x.name === "b").status, "rejected");
    const r = await mcp.act({ action: "reset-project-choices" });
    assert.equal(r.ok, true);
    const ch = JSON.parse(readFileSync(c.choicesFile, "utf8"));
    assert.deepEqual(ch.approved, []); assert.deepEqual(ch.rejected, []);
    assert.deepEqual(ch.disabled, ["x"], "turned-off servers are not approvals"); assert.deepEqual(ch.tools.a, { t: "block" });
    st = mcp.status();
    assert.equal(st.find((x) => x.name === "a").status, "pending"); assert.equal(st.find((x) => x.name === "b").status, "pending");
    assert.notEqual(st.find((x) => x.name === "s").status, "pending", "an approval in the settings files stays");
  } finally { await mcp.close(); c.done(); }
});

test("MS3 the connector output cap: 25,000 tokens, CODER_MAX_MCP_OUTPUT_TOKENS, a warning at 10,000", () => {
  assert.equal(R.MCP_TOKENS_DEFAULT, 25_000);
  assert.equal(R.mcpTokens({}), 25_000);
  assert.equal(R.mcpTokens({ CODER_MAX_MCP_OUTPUT_TOKENS: "5000" }), 5000);
  assert.equal(R.mcpTokens({ CODER_MAX_MCP_OUTPUT_TOKENS: "nope" }), 25_000);
  assert.equal(R.mcpInlineMax({}), 50_000);
  assert.equal(R.mcpInlineMax({ CODER_MAX_MCP_OUTPUT_TOKENS: "2000" }), 8000);
  assert.equal(CONNECTOR_WARN_CHARS / 4, 10_000);
});

test("MS4 local-mcp.mjs's header names ~/.coder.json", () => {
  const head = readFileSync(join(here, "..", "container", "local-mcp.mjs"), "utf8").split("\n").slice(0, 30).join("\n");
  assert.doesNotMatch(head, /~\/\.claude\.json/);
  assert.match(head, /local \(~\/\.coder\.json/); assert.match(head, /reset-project-choices/);
});

test("MS7 the page's words name no other product", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  const block = js.slice(js.indexOf("const MCP_RESET_SAID"), js.indexOf("/** One call to a chat's /mcp"));
  assert.ok(block.length > 100);
  assert.doesNotMatch(js, /item\('limport|importable=1|mcpImportForm/, "Import is gone");
  for (const f of ["local-mcp.mjs", "local-mcp-manage.mjs", "coder-local.mjs"]) assert.doesNotMatch(readFileSync(join(here, "..", "container", f), "utf8"), /importable|claude_desktop_config/, f + ": no other app's settings are read");
  assert.match(js, /reset-project-choices\)'\]/);
  assert.doesNotMatch(block, /Claude|Anthropic|\.claude/);
});

// ── THE PAGE IN REAL CHROMIUM ──────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const CID = "11111111-2222-4333-8444-555555555555", FOLDER = "/Users/ana/shop";
const authJs = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, start: async () => {}, init: async () => true, onChange: () => {} };";
const chatOf = (id) => ({ id, name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
const BRIDGE = `(() => {
  window.open = () => null;
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }], choose: async () => null, trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => window.__runner({ op: 'start', chat: o.chat }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }), onWake: () => {},
      call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) },
    scheduled: { list: async () => [], ready: async () => true, onRun: () => () => {} } };
})();`;

function runnerFor(mcp) {
  const calls = [];
  const handler = async (o) => {
    if (o.op !== "call") return { ok: true };
    const [p, qs] = String(o.path || "").split("?");
    calls.push([o.method, o.path, o.body]);
    if (p === "/mcp") {
      if (/pending=1/.test(qs || "")) return { status: 200, body: { pending: [] } };
      if (o.method === "POST") { const r = await mcp.act(o.body || {}); return { status: r.ok ? 200 : 400, body: { ...r, servers: mcp.status() } }; }
      return { status: 200, body: { servers: await mcp.sync() } };
    }
    if (p === "/state") return { status: 200, body: { running: false, events: [], next: 0, background: [] } };
    if (p === "/git/changes") return { status: 200, body: { ok: true, repo: false } };
    if (p === "/bgstate") return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
    return { status: 200, body: { ok: true } };
  };
  return { handler, calls };
}
async function site(browser, runner, { dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light", userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.exposeBinding("__runner", (_s, o) => runner(o));
  const chat = { meta: chatOf("local-shop1"), events: [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const j = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs });
    if (u.pathname.startsWith("/api/")) {
      if (u.pathname === "/api/coder/projects/local-shop1") return j({ ok: true, project: chat.meta, events: chat.events, messages: [], queue: [] });
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { cloudPaused: true, projects: [{ ...chat.meta }] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [], later: [] }, "GET /api/coder/schedules": { ok: true, triggers: [], trigger_max: 10 } };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors };
}
const withBrowser = async (f) => { const b = await chromium.launch(); try { await f(b); } finally { await b.close(); } };
const shot = async (p, name, sel) => { if (!process.env.MS_SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const el = sel ? await p.$(sel) : null; await (el || p).screenshot({ path: join(SHOTS, name) }); };
const openChat = async (p) => { await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); await sleep(250); };

function pageComputer() {
  const c = computer();
  writeFileSync(join(c.folder, ".mcp.json"), JSON.stringify({ mcpServers: { "team-db": { command: "/nowhere/team-db" } } }));
  mkdirSync(dirname(c.choicesFile), { recursive: true });
  writeFileSync(c.choicesFile, JSON.stringify({ rejected: ["team-db"] }));
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, spawn: noSpawn, platform: "darwin", fetchFn: async () => new Response("no", { status: 404 }) });
  return { c, mcp };
}

test("MS6 /mcp: Reset choices and /mcp reset-project-choices", skip, async () => {
  const { c, mcp } = pageComputer();
  const run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      for (const dark of [false, true]) {
        writeFileSync(c.choicesFile, JSON.stringify({ rejected: ["team-db"] }));
        const { ctx, p, errors } = await site(browser, run.handler, { dark });
        await openChat(p);
        await p.fill("#cdIn", "/mcp"); await p.press("#cdIn", "Enter");
        await p.waitForSelector(".cd-mcp [data-mcpreset]", { timeout: 15000 });
        assert.match(await p.textContent(".cd-mcp"), /Not used/);
        await shot(p, "mcp-reset-1209-" + (dark ? "dark" : "light") + ".png", ".cd-mcp");
        if (!dark) {
          await p.click(".cd-mcp [data-mcpreset]");
          await p.click(".cd-sure button:has-text('Reset')");
          await p.waitForSelector('.cd-mcp-row:has-text("Waiting for approval")');
          assert.deepEqual(JSON.parse(readFileSync(c.choicesFile, "utf8")).rejected, []);
          await p.click(".cd-mcp [data-x]");
          writeFileSync(c.choicesFile, JSON.stringify({ approved: ["team-db"] }));
          await p.fill("#cdIn", "/mcp reset-project-choices"); await p.press("#cdIn", "Enter");
          await p.waitForSelector("text=Choices reset");
          assert.deepEqual(JSON.parse(readFileSync(c.choicesFile, "utf8")).approved, []);
        }
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    });
  } finally { await mcp.close(); c.done(); }
});

// ── THE SETTING (owner, 2026-12-09): "Largest connector answer before saving to a file", 25,000 unless set; the variable wins.
test("MS8 the Settings page's largest connector answer: saved, checked, sent, and the variable wins", () => {
  assert.equal(prefsOf({}).mcpOutputTokens, 25000);
  assert.equal(machinePrefs({}).mcpOutputTokens, undefined, "the default is not sent");
  const ch = prefsChange({}, { mcpOutputTokens: 40000 });
  assert.equal(ch.prefs.mcpOutputTokens, 40000);
  assert.equal(machinePrefs(ch.prefs).mcpOutputTokens, 40000);
  assert.match(prefsChange({}, { mcpOutputTokens: 5 }).error, /1,000 to 1,000,000/);
  assert.equal(prefsIn({ mcpOutputTokens: 40000 }).mcpOutputTokens, 40000);
  try {
    usePrefs({ mcpOutputTokens: 40000 });
    assert.equal(R.mcpTokens({}), 40000);
    assert.equal(R.mcpInlineMax({}), 50000, "still at most 50,000 characters inline");
    usePrefs({ mcpOutputTokens: 2000 });
    assert.equal(R.mcpInlineMax({}), 8000);
    assert.equal(R.mcpTokens({ CODER_MAX_MCP_OUTPUT_TOKENS: "3000" }), 3000, "the variable wins");
  } finally { usePrefs({}); }
  assert.equal(R.mcpTokens({}), 25000);
});

test("MS9 Settings shows the largest connector answer and saves it", skip, async () => {
  await withBrowser(async (browser) => {
    for (const dark of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
      if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
      const saved = [];
      await ctx.route("https://gofarther.test/**", async (route) => {
        const req = route.request(), u = new URL(req.url());
        const j = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
        if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs });
        if (u.pathname === "/api/coder/settings") { if (req.method() === "POST") { const b = JSON.parse(req.postData() || "{}"); saved.push(b); return j({ ok: true, prefs: b.prefs || {} }); } return j({ prefs: {} }); }
        if (u.pathname === "/api/coder/projects") return j({ cloudPaused: true, projects: [] });
        if (u.pathname.startsWith("/api/")) return j({});
        const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
        if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
      });
      await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
      const p = await ctx.newPage();
      const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
      await p.goto("https://gofarther.test/settings/coder", { waitUntil: "domcontentloaded" });
      await p.waitForSelector("#cdSetMcpTokens", { timeout: 15000 });
      assert.equal(await p.inputValue("#cdSetMcpTokens"), "25000");
      const row = await p.$(".cd-set-row:has(#cdSetMcpTokens)");
      assert.match(await row.textContent(), /Largest connector answer before saving to a file/);
      await row.scrollIntoViewIfNeeded();
      if (process.env.MS_SHOTS) { mkdirSync(SHOTS, { recursive: true }); await row.screenshot({ path: join(SHOTS, "mcp-output-setting-1209-" + (dark ? "dark" : "light") + ".png") }); }
      if (!dark) {
        await p.fill("#cdSetMcpTokens", "40000"); await p.press("#cdSetMcpTokens", "Tab");
        for (let i = 0; i < 50 && !saved.length; i++) await sleep(50);
        assert.deepEqual(saved.at(-1), { prefs: { mcpOutputTokens: 40000 } });
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  });
});
