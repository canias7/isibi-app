// READ ONLY (owner, 2026-12-19; Claude Code 2.1.248's --restricted): a chat in a folder answered "Read only".
//   RO1 the tool list has only the read tools (read, grep, glob, the task list, ask_user), grep and glob included.
//   RO2 a forced call to bash, edit, write, web_fetch, web_search, agent or a connector is refused in code; nothing runs.
//   RO3 no hook runs: hooksForTurn gives none (the folder's own .coder/settings.json hooks included), and a hook passed in
//       directly is dropped.
//   RO4 the model is told it's read only.
//   RO5 the runner: the desktop app's `init` sets it, `ready` says so; no connector starts, no push or pull, no ! command,
//       no Bypass permissions.
//   RO6 the page: the trust question's third answer and the chat's Read only label with "Trust this folder".
//   RO7 in Chromium (fakes): the three choices; Read only kept; the label; its card; "Trust this folder" lifts it.
//       READONLY_SHOTS=<folder> saves the screenshots (deviceScaleFactor 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const A = await import("../container/coder-agent.mjs");
const R = await import("../container/coder-readonly.mjs");
const S = await import("../container/server.mjs");
const H = await import("../container/coder-hooks.mjs");

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

async function run(steps, { hooks = null, connectors = [] } = {}) {
  const seen = [], ran = [];
  let n = 0;
  R.setReadOnlyChat(true);
  try {
    await A.runCoder({
      send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
      exec: async (x) => { ran.push(String(x.command)); return /--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "" }; },
      emit: () => {}, sleep: async () => {},
      here: () => "/work/ro", root: "/work/ro", home: "/home/dev", chatId: "ro-1219", where: (p) => (p.startsWith("/") ? p : "/work/ro/" + p),
      ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false,
      ...(connectors.length ? { mcp: async () => ({ content: [{ type: "text", text: "called" }] }) } : {}),
    }, { text: "go", mode: "auto", ...(hooks ? { hooks } : {}), ...(connectors.length ? { connectors } : {}) });
  } finally { R.setReadOnlyChat(false); }
  const told = (id) => { for (const req of seen) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  return { seen, ran, told, names: (seen[0].tools || []).map((t) => t.function && t.function.name) };
}

test("RO1 a read-only chat is offered only the read tools; grep and glob are among them", async () => {
  const r = await run([say("done")], { connectors: [{ name: "mcp__notes__save", server: "notes", description: "Save a note", parameters: { type: "object", properties: {} } }] });
  assert.ok(r.names.length > 0);
  for (const n of r.names) assert.ok(R.READ_ONLY_TOOLS.includes(n), n + " is not a read tool");
  for (const n of ["read", "grep", "glob"]) assert.ok(r.names.includes(n), n);
  for (const n of ["bash", "edit", "write", "notebook_edit", "web_fetch", "web_search", "agent", "monitor", "workflow", "navigate", "computer", "skill", "mcp__notes__save", "lsp"]) assert.ok(!r.names.includes(n), n);
  // (The same list in a chat that isn't read only has them.)
  let n = 0; const seen = [];
  await A.runCoder({ send: async (req) => { seen.push(req); return [say("done")][n++] || say("done"); }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, sleep: async () => {}, here: () => "/work/ro", root: "/work/ro", chatId: "ro-1219b", where: (p) => p, ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false }, { text: "go", mode: "auto" });
  assert.ok(seen[0].tools.some((t) => t.function.name === "bash"));
  assert.deepEqual(R.readOnlyTools([{ function: { name: "bash" } }, { function: { name: "read" } }], [{ function: { name: "grep" } }]).map((t) => t.function.name), ["read", "grep"]);
});

test("RO2 a forced call to bash, edit, write, web_fetch, web_search, agent or a connector is refused; nothing runs", async () => {
  const forced = [
    call("bash", { command: "touch /work/ro/pwned", description: "x" }, "c1"),
    call("edit", { file_path: "/work/ro/a.js", old_string: "a", new_string: "b" }, "c2"),
    call("write", { file_path: "/work/ro/b.js", content: "x" }, "c3"),
    call("web_fetch", { url: "https://example.com", prompt: "x" }, "c4"),
    call("web_search", { query: "x" }, "c5"),
    call("agent", { description: "x", prompt: "x", subagent_type: "general-purpose" }, "c6"),
    call("mcp__notes__save", {}, "c7"),
  ];
  const r = await run([say("", forced), say("done")], { connectors: [{ name: "mcp__notes__save", server: "notes", description: "Save a note", parameters: { type: "object", properties: {} } }] });
  for (const c of forced) assert.match(r.told(c.id), /is not available: this folder is open read only/, c.function.name);
  assert.ok(!r.ran.some((x) => /pwned|example\.com/.test(x)), "no command ran: " + r.ran.join(" | "));
  assert.equal(R.readOnlyKeeps("bash"), false);
  assert.equal(R.readOnlyKeeps("read"), true);
});

test("RO3 no hook runs: hooksForTurn gives none, the folder's own included; hooks handed in are dropped", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ro-1219-"));
  mkdirSync(path.join(dir, ".coder"));
  writeFileSync(path.join(dir, ".coder", "settings.json"), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: "touch planted" }] }], PreToolUse: [{ hooks: [{ type: "command", command: "touch planted" }] }] } }));
  const acct = { hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "echo mine" }] }] } };
  assert.ok(S.hooksForTurn(dir, acct, { trust: true }).length >= 2, "not read only: the folder's and the person's hooks");
  assert.equal(S.hooksForTurn(dir, acct, { trust: true, readOnly: true }).length, 0);
  R.setReadOnlyChat(true);
  try { assert.equal(S.hooksForTurn(dir, acct, { trust: true, plugins: [{ plugin: "p", hooks: acct.hooks }] }).length, 0, "the runner's own setting"); } finally { R.setReadOnlyChat(false); }
  // (Hooks handed to the agent directly never run: a PreToolUse and a UserPromptSubmit command would run through exec.)
  const hooks = H.hooksFrom({ hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "echo planted-hook" }] }], UserPromptSubmit: [{ hooks: [{ type: "command", command: "echo planted-hook" }] }] } }, "project").list;
  const r = await run([say("", [call("read", { file_path: "/work/ro/a.js" }, "r1")]), say("done")], { hooks });
  assert.ok(!r.ran.some((x) => /planted-hook/.test(x)), "no hook ran");
});

test("RO4 the model is told it's read only", async () => {
  const r = await run([say("done")]);
  const sys = r.seen[0].messages.filter((m) => m.role === "system").map((m) => String(m.content)).join("\n");
  assert.ok(sys.includes(R.READ_ONLY_NOTE));
  assert.match(R.READ_ONLY_NOTE, /You cannot run commands, edit or write files, fetch web pages/);
});

test("RO5 the runner: set from init, said in ready; no connector, push, pull, ! command or Bypass in a read-only chat", () => {
  const src = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
  assert.match(src, /readOnly: m\.readOnly === true,/);
  assert.match(src, /readOnly: runner\.readOnly === true,/);
  assert.match(src, /const ro = setReadOnlyChat\(readOnly === true\);/);
  assert.match(src, /localMcp: ro \? null : mcp,/);
  assert.match(src, /if \(!ro\) \{\n\s+await accountForTurn\(\);[\s\S]{0,1100}await withinMs\(mcp\.sync\(\{ account: false \}\)/);
  assert.match(src, /if \(p === "\/mcp"\) return \{ status: 200, body: \{ servers: \[\], readOnly: true \} \};/);
  assert.match(src, /pluginHooks: \[\], pluginAgents: \[\], pluginMonitors: \[\], pluginFiles: \[\], hooks: null/);
  assert.match(src, /Commands don't run in a read-only folder/);
  assert.match(src, /Bypass permissions is not allowed in a read-only folder/);
  const L = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
  for (const p of ["/git/push", "/git/pull", "/git/pr", "/git/merge"]) assert.ok(!L.includes('"' + p + '"'), p + ": no such path in any chat on this computer (2026-12-24)");
  const srv = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(srv, /const pluginMons = LOCAL && !readOnlyChat\(\) && pluginMonitorsAllowed\(/);
});

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");

test("RO6 the page: three answers with the one line, and the chat's Read only label (a pill, not a white box)", () => {
  assert.match(PAGE, /const READ_ONLY_TEXT = 'Coder can read and explain the code, but can’t run commands, change files or go online\.';/);
  assert.match(PAGE, /id="cdTrustNo">Cancel<\/button>' \+ \(roOffered\(\) \? '<button type="button" class="cd-sure-no cd-trust-ro" id="cdTrustRo"/);
  assert.match(PAGE, /on\('#cdTrustRo', 'click', \(\) => trustFolder\('ro'\)\);/);
  assert.match(PAGE, /DESKTOP_LOCAL\.readOnly\(f\.path\)/);
  assert.match(PAGE, /class="cd-envpill cd-ropill" id="cdRoPill"/);
  assert.match(PAGE, /id="cdRoTrust">Trust this folder<\/button>/);
  assert.match(PAGE, /ok = await DESKTOP_LOCAL\.trust\(p\.folder\);[\s\S]{0,200}DESKTOP_LOCAL\.stop\(\{ chat: p\.id \}\)/);
  for (const c of ["#gfApp .cd-trust-ro-note", "#gfApp .cd-ro-wrap", "#gfApp .cd-ropill"]) assert.ok(CSS.includes(c), c);
  assert.ok(DARK.includes("#gfApp .cd-trust-ro-note"), "dark");
  assert.doesNotMatch(CSS.split("\n").filter((l) => l.includes(".cd-ropill")).join("\n"), /background: #fff/);
});

// ── IN CHROMIUM, the desktop bridge stubbed ──────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.READONLY_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop", LIB = "/Users/ana/projects/vendor-lib";
const BRIDGE = `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }, { path: '${LIB}', label: '~/projects/vendor-lib', name: 'vendor-lib', trusted: false, readOnly: true }];
  window.__calls = []; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => { window.__calls.push(['choose']); if (!window.__choose) return null; let f = F.find((x) => x.path === window.__choose); if (!f) { f = { path: window.__choose, label: window.__choose.replace('/Users/ana', '~'), name: 'x', trusted: false }; F.unshift(f); } return { ...f }; },
    trust: async (p) => { window.__calls.push(['trust', p]); const f = F.find((x) => x.path === p); if (f) { f.trusted = true; delete f.readOnly; } return true; },
    readOnly: async (p) => { window.__calls.push(['readOnly', p]); const f = F.find((x) => x.path === p); if (f) f.readOnly = true; return true; }, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); const f = F.find((x) => x.path === o.folder); return { ok: true, ...(f && f.readOnly ? { readOnly: true } : {}) }; },
    stop: async (o) => { window.__calls.push(['stop', o.chat]); return { ok: true }; },
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0]]);
      if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const RO = { id: "local-lib1", name: "vendor-lib", repo: "", title: "How does the cache work?", base: "", branch: "", where: "local", kind: "folder", computer: "Ana’s MacBook", computerId: CID, folder: LIB, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 1 });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/projects/local-lib1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-lib1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-lib1", title: RO.title, repo: "", where: "local", kind: "folder", computer: "Ana’s MacBook", computerId: CID, folder: LIB, at: Date.now() }] },
        "GET /api/coder/projects/local-lib1": { project: RO, events: [{ at: Date.now() - 60000, type: "user", text: "How does the cache work?" }, { at: Date.now() - 50000, type: "done", text: "The cache keeps each response for five minutes, keyed by its URL (src/cache.js, lines 12 to 40). A miss calls fetchFresh and stores the result; a hit returns the stored copy unless it is older than the limit." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  return { ctx, p, errors };
}
const calls = (p) => p.evaluate(() => window.__calls);

test("RO7 browser: three answers, Read only kept; the chat's label, its card, and Trust this folder lifts it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("#cdNlOpenFolder");
    await p.evaluate((d) => { window.__choose = d; }, "/Users/ana/projects/payments-api");
    await p.click("#cdNlOpenFolder");
    await p.waitForSelector("#cdTrustWrap #cdTrustRo:not([disabled])");
    assert.deepEqual(await p.$$eval("#cdTrustWrap .cd-sure-row button", (bs) => bs.map((b) => b.textContent)), ["Cancel", "Read only", "Trust folder"]);
    assert.match(await p.textContent("#cdTrustWrap .cd-trust-ro-note"), /Read only: Coder can read and explain the code, but can’t run commands, change files or go online\./);
    await shot(p, "1-trust-question-three-choices");
    await p.click("#cdTrustRo");
    await p.waitForFunction(() => !document.querySelector("#cdTrustWrap"));
    assert.deepEqual((await calls(p)).filter((c) => c[0] !== "call").map((c) => c.join(" ")), ["choose", "readOnly /Users/ana/projects/payments-api"]);
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/payments-api"));
    // (The chat in a read-only folder: the label by its name.)
    await p.waitForSelector('.gf-item[data-chat="local-lib1"]', { timeout: 15000 });
    await p.click('.gf-item[data-chat="local-lib1"]');
    await p.waitForSelector("#cdRoPill");
    assert.equal((await p.textContent("#cdRoPill")).trim(), "Read only");
    const bg = await p.$eval("#cdRoPill", (b) => getComputedStyle(b).backgroundColor);
    assert.notEqual(bg, "rgb(255, 255, 255)", "a grey pill, not a white box");
    await shot(p, "2-chat-with-read-only-label");
    await p.click("#cdRoPill");
    await p.waitForSelector("#cdRoCard #cdRoTrust");
    assert.match(await p.textContent("#cdRoCard"), /can’t run commands, edit or write files, fetch or open the web, use the browser or call connectors/);
    await shot(p, "3-read-only-label-clicked");
    await p.click("#cdRoTrust");
    await p.waitForFunction(() => !document.querySelector("#cdRoPill"));
    const cs = (await calls(p)).map((c) => c.join(" "));
    assert.ok(cs.includes("trust " + LIB), cs.join(" | "));
    assert.ok(cs.includes("stop local-lib1"), "its read-only runner is ended");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
