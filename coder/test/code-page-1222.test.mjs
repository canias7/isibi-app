// WHAT THE CHAT SHOWS FOR LSP, STOP_JOB, MEMORY AND UNDO (2026-12-22; tool group 10 of the test program): the steps, the row of problems a
// language server found, "Saved 2 memories", and /undo's picker with Restore code. CODE_SHOT=<dir> saves the pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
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
  window.__stopTurn = () => { push({ type: 'note', text: 'Stopped.' }); stage = 1; };
  window.__wake = () => { push({ type: 'note', text: 'Background command "npm run dev" was stopped' }, { type: 'done', text: 'The web server is stopped.' }); };
  window.__finishLive = () => { push({ type: 'result', id: 'l2', code: 0, output: '3 a.txt' }, { type: 'done', text: 'Counted the lines.' }); stage = 1; };
  const step = () => {
    if (stage !== 0) return;
    push({ type: 'bash', id: 'a1', tool: 'lsp', verb: 'Looked up', command: 'goToDefinition src/app.ts:2:16' },
      { type: 'result', id: 'a1', code: 0, output: 'Defined in src/math.ts:1:17' },
      { type: 'bash', id: 'a2', tool: 'lsp', verb: 'Looked up', command: 'hover main.rs:1:4' },
      { type: 'result', id: 'a2', code: 0, output: 'No LSP server available for file type: .rs' },
      { type: 'bash', id: 'a3', tool: 'write', verb: 'Wrote', command: 'src/bad.ts' },
      { type: 'result', id: 'a3', code: 0, change: { kind: 'create', add: 1, del: 0, lines: ['+const n: number = "text";'] } },
      { type: 'diagnostics', files: [{ path: 'src/bad.ts', problems: [{ severity: 'error', line: 1, column: 7, message: "Type 'string' is not assignable to type 'number'.", code: '2322', source: 'typescript' }] }] },
      { type: 'bash', id: 'a4', tool: 'stop_job', verb: 'Stopped', command: 'job1 (npm run dev)' },
      { type: 'result', id: 'a4', code: 0, output: 'Successfully stopped task: job1 (Start the dev server)', stoppedJob: 'job1' },
      { type: 'note', memory: 'saved', text: 'Saved 2 memories' },
      { type: 'done', text: 'The dev server is stopped and one type error is left.' });
    stage = 1;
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
      if (path === '/checkpoints') return { status: 200, body: { ok: true, checkpoints: [{ id: 1, at: 1, text: 'Fix the types', msg: 0, users: 0, changed: 2, code: true }, { id: 2, at: 2, text: 'Now only look', msg: 2, users: 1, changed: 0, code: false }] } };
      if (path === '/rewind') return { status: 200, body: { ok: true, restored: ['src/bad.ts'], skipped: ['link.txt', '/Users/ana/notes/plan.md'], why: { 'link.txt': 'it is a link', '/Users/ana/notes/plan.md': 'it could not be written: no permission, or another program has it open' }, kept: ['src/new.ts'] } };
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage === 2, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, W = 1280, H = 800, dark = false) {
  const ctx = await browser.newContext({ colorScheme: dark ? "dark" : "light", viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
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
const shot = async (p, n) => { if (process.env.CODE_SHOT) await p.screenshot({ path: join(process.env.CODE_SHOT, n) }); };
const DONE = "The dev server is stopped";

test("CP1 the steps of lsp, stop_job and memory, and the problems row that opens", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "Fix the types and stop the server.");
    await p.locator(".cd-ai", { hasText: DONE }).waitFor({ timeout: 15000 });
    for (const s of await p.locator(".cd-sf-sum").all()) await s.click();
    const log = await p.locator(".cd-log").innerText();
    await shot(p, "code-1222-steps.png");
    assert.match(log, /Found 1 new diagnostic issue in 1 file/);
    assert.match(log, /Saved 2 memories/);
    assert.match(log, /Stopped/);
    assert.match(log, /goToDefinition|Looked up/);
    await p.locator(".cd-probs-row").first().click();
    assert.match(await p.locator(".cd-log").innerText(), /not assignable to type 'number'/);
    await shot(p, "code-1222-problems.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CP3 the problems row floats like the other rows, in light and in dark (O-FC4, 2026-12-22): no border, no background, lined up with Coder's words", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors } = await site(browser, 1280, 800, dark);
      await sendText(p, "Fix the types and stop the server.");
      await p.locator(".cd-ai", { hasText: DONE }).waitFor({ timeout: 15000 });
      await p.locator(".cd-probs-row").first().click();
      const seen = await p.evaluate(() => {
        const of = (q) => { const e = document.querySelector(q), c = getComputedStyle(e); return { border: c.borderTopWidth, background: c.backgroundColor, image: c.backgroundImage, shadow: c.boxShadow, x: Math.round(e.getBoundingClientRect().left) }; };
        return { box: of(".cd-probs"), row: of(".cd-probs-row"), list: of(".cd-probs-list"), words: of(".cd-sf-sum").x, page: getComputedStyle(document.body).backgroundColor };
      });
      assert.equal(Number(/\d+/.exec(seen.page)[0]) < 100, dark, "the page is " + (dark ? "dark" : "light") + ": " + seen.page);
      for (const k of ["box", "row", "list"]) assert.deepEqual(seen[k], { border: "0px", background: "rgba(0, 0, 0, 0)", image: "none", shadow: "none", x: seen.words }, k + (dark ? " (dark)" : " (light)"));
      await shot(p, "code-1222-problems-float-" + (dark ? "dark" : "light") + ".png");
      assert.deepEqual(errors, []);
    }
  } finally { await browser.close(); }
});

test("CP2 /undo opens the rewind picker: each message with its file count; Restore code asks the runner and says what was skipped", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await sendText(p, "Fix the types and stop the server.");
    await p.locator(".cd-ai", { hasText: DONE }).waitFor({ timeout: 15000 });
    await sendText(p, "/undo");
    const box = p.locator(".cd-sure-box").last();
    await box.waitFor({ timeout: 8000 });
    const t = await box.innerText();
    assert.match(t, /Now only look[\s\S]*No code changes[\s\S]*Fix the types[\s\S]*2 files changed/);
    await shot(p, "code-1222-rewind.png");
    await box.getByText("Fix the types").click();
    const b2 = p.locator(".cd-sure-box").last();
    await b2.getByText("Restore code", { exact: true }).waitFor({ timeout: 8000 });
    await shot(p, "code-1222-rewind-2.png");
    await b2.getByText("Restore code", { exact: true }).click();
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/rewind"), null, { timeout: 8000 });
    const call = await p.evaluate(() => window.__calls.find((c) => c[1] === "/rewind")[2]);
    assert.deepEqual([call.id, call.code, call.chat], [1, true, false]);
    await p.waitForTimeout(400);
    await shot(p, "code-1222-restored.png");
    assert.match(await p.locator("body").innerText(), /Restored the code: 1 file put back as it was, but skipped 2 files: link\.txt \(it is a link\); \/Users\/ana\/notes\/plan\.md \(it could not be written[^)]*\)\. Because of that, the 1 file made since then was kept: src\/new\.ts\./);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
