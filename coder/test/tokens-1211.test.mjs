// THE TURN'S OUTPUT TOKENS ON THE LINE OVER THE CHAT BOX (2026-12-11): "5s · ↓ 1.1k tokens", as Claude Code. A scripted model:
// no paid call. TOK_SHOT=<dir> saves a screenshot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { runCoder, tokensOut } from "../container/coder-agent.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const bridge = () => `(() => { window.__calls = [];
  let ev = [], last = null, stage = 0, ans = {}, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const step = () => {
    if (stage === 0 && /live/.test(last.text)) {
      push({ type: 'todo', items: [{ text: 'List files', status: 'done' }, { text: 'Count lines', status: 'active' }] },
        { type: 'bash', id: 'l1', command: 'ls -la', desc: 'Listing all files in folder' },
        { type: 'result', id: 'l1', code: 0, output: 'a.txt' },
        { type: 'bash', id: 'l2', command: 'wc -l *', desc: 'Counting lines in each file', at: Date.now() - 3000 });
      stage = 2; return; }
    if (stage === 2 && window.__tok) { push({ type: 'tokens', out: window.__tok }); window.__tok = 0; }
    if (stage === 0 && /words/.test(last.text)) {
      push({ type: 'bash', id: 'k1', command: 'git status', desc: 'Show git status' },
        { type: 'result', id: 'k1', code: 128, output: 'fatal: not a git repository' },
        { type: 'bash', id: 'k2', tool: 'write', verb: 'Wrote', command: 'summary.txt' },
        { type: 'result', id: 'k2', code: 0, change: { kind: 'create', add: 6, del: 0, lines: ['+a', '+b', '+c', '+d', '+e', '+f'] } },
        { type: 'bash', id: 'k3', tool: 'edit', verb: 'Edited', command: 'summary.txt' },
        { type: 'result', id: 'k3', code: 0, change: { kind: 'update', add: 2, del: 0, lines: ['@@ -1,1 +1,3 @@', '+# Folder Summary', '+', ' a'] } },
        { type: 'bash', id: 'k4', command: 'cat summary.txt', desc: 'Showed summary file' },
        { type: 'result', id: 'k4', code: 0, output: '# Folder Summary' },
        { type: 'text', text: 'Now the folders.' },
        { type: 'bash', id: 'k5', command: 'ls src' }, { type: 'result', id: 'k5', code: 0, output: 'x' },
        { type: 'bash', id: 'k6', command: 'ls docs' }, { type: 'result', id: 'k6', code: 0, output: 'y' },
        { type: 'bash', id: 'k7', tool: 'connector', verb: 'Used', readOnly: true, command: 'Linear: list issues' }, { type: 'result', id: 'k7', code: 0, output: '[]' },
        { type: 'bash', id: 'k8', tool: 'connector', verb: 'Used', readOnly: true, command: 'Linear: search' }, { type: 'result', id: 'k8', code: 0, output: '[]' },
        { type: 'done', text: 'Done.' });
      stage = 1; return; }
    if (stage === 0) {
      const long = Array.from({ length: 12 }, (_, k) => 'line ' + (k + 1)).join('\\n');
      push({ type: 'bash', id: 'w1', tool: 'write', verb: 'Wrote', command: 'hello.txt' },
        { type: 'result', id: 'w1', code: 0, output: 'Wrote 1 line', change: { kind: 'create', add: 1, del: 0, lines: ['+hello'] } },
        { type: 'text', text: 'Created hello.txt with the line hello.' },
        { type: 'bash', id: 'e1', tool: 'edit', verb: 'Edited', command: 'app.py' },
        { type: 'result', id: 'e1', code: 0, output: 'ok', change: { kind: 'update', add: 3, del: 2, lines: ['@@ -12,3 +12,4 @@', ' def save(items):', '-  TODOS.clear()', '-  TODOS.extend(items)', '+  STORE.write_text(', '+    json.dumps(items))', '+  return items'] } },
        { type: 'bash', id: 'b1', command: 'ls -la' },
        { type: 'result', id: 'b1', code: 0, output: 'app.py\\nhello.txt' },
        { type: 'bash', id: 'b2', command: 'seq 1 12' },
        { type: 'result', id: 'b2', code: 0, output: long },
        { type: 'done', text: 'Changed app.py to save todos in JSON.' });
      stage = 1; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => { window.__stopped = true; return { ok: true }; },
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; ev = []; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage === 2, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, W = 1280, H = 800) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 30 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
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
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-hk1"]');
  await p.waitForSelector("#cdPlanSw");
  return { p, errors };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };




const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const call = (name, args, id = "c1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = [], out = 1) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 5, out } });

test("TK1 the agent sends the turn's running output tokens after each Grok call", async () => {
  const replies = [say("", [call("bash", { command: "echo hi", description: "Say hi" })], 420), say("Done.", [], 730)];
  let i = 0;
  const ev = [];
  await runCoder({ send: async () => replies[Math.min(i++, replies.length - 1)], exec: async () => ({ code: 0, output: "hi" }), emit: (e) => ev.push(e) }, { text: "say hi" });
  const outs = ev.filter((e) => e.type === "tokens").map((e) => e.out);
  assert.ok(outs.length >= 2, JSON.stringify(outs));
  assert.equal(outs[0], 420);
  assert.equal(outs.at(-1), 1150);
  for (let k = 1; k < outs.length; k++) assert.ok(outs[k] >= outs[k - 1], "only grows");
  assert.equal(tokensOut({ out: 3 }), 3); assert.equal(tokensOut({ output_tokens: 4 }), 4); assert.equal(tokensOut({ completion_tokens: 5 }), 5); assert.equal(tokensOut(null), 0);
});

test("TK2 the page: just the time until the first count, then \"5s · ↓ N tokens\", \"1.1k tokens\" past 1000; nothing in the chat itself", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "Do the live steps.");
    await p.waitForSelector(".cd-turnline", { timeout: 15000 });
    assert.match(await txt(p.locator(".cd-turnline")), /^\d+s$/, "no token part before the first count");
    await p.evaluate(() => { window.__tok = 640; });
    await p.waitForSelector(".cd-turntok", { timeout: 10000 });
    assert.match(await txt(p.locator(".cd-turnline")), /^\d+s · ↓ 640 tokens$/);
    await p.evaluate(() => { window.__tok = 1149; });
    await p.waitForFunction(() => /1\.1k tokens/.test(document.querySelector(".cd-turnline").innerText), null, { timeout: 10000 });
    assert.match(await txt(p.locator(".cd-turnline")), /^\d+s · ↓ 1\.1k tokens$/);
    assert.equal(await p.locator(".cd-wait-dots, .cd-wait, .cd-thinking").count(), 0, "no spinner, no dots");
    assert.ok(!/esc/i.test(await txt(p.locator(".cd-turnline"))), "no esc hint");
    assert.ok(!/tokens/.test(await p.locator(".cd-log").innerText()), "the count is not drawn in the chat");
    if (process.env.TOK_SHOT) await p.screenshot({ path: join(process.env.TOK_SHOT, "tokens-1211.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TK3 the page has the token part and its formatter", () => {
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(page.includes("cd-turntok") && page.includes("function tokensText("));
});
