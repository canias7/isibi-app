// THE ✕ ON THE PICKED REPOSITORY (owner, 2026-12-14, as the reference app): on the new-chat screen a picked repository (or
// folder) has a small ✕ that clears the pick without opening the picker; the chat then starts in a fresh scratch folder.
// The page harness is stepfold-1211's. REPOX_SHOT=<dir> saves the light-theme screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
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
const bridge = () => `(() => { window.__calls = []; window.__branches = []; window.__clones = []; window.__scratch = []; window.__chooses = [];
  let ev = [], last = null, stage = 0, ans = {}, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  window.__stopTurn = () => { push({ type: 'note', text: 'Stopped.' }); stage = 1; };
  window.__wake = () => { push({ type: 'note', text: 'Background command "npm run dev" was stopped' }, { type: 'done', text: 'The web server is stopped.' }); };
  window.__finishLive = () => { push({ type: 'result', id: 'l2', code: 0, output: '3 a.txt' }, { type: 'done', text: 'Counted the lines.' }); stage = 1; };
  const step = () => {
    if (stage === 0 && /think/.test(last.text)) { stage = 2; return; }
    if (stage === 0 && /live/.test(last.text)) {
      push({ type: 'todo', items: [{ text: 'List files', status: 'done' }, { text: 'Count lines', status: 'active' }] },
        { type: 'bash', id: 'l1', command: 'ls -la', desc: 'Listing all files in folder' },
        { type: 'result', id: 'l1', code: 0, output: 'a.txt' },
        { type: 'bash', id: 'l2', command: 'wc -l *', desc: 'Counting lines in each file', at: Date.now() - 3000 });
      stage = 2; return; }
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
    branches: async (r) => { window.__branches.push(r); return { branches: ['main', 'dev'], defaultBranch: 'main' }; },
    clone: async (r, br) => { window.__clones.push([r, br]); return { path: '/home/ana/.coder/worktrees/ana__shop/x', repo: r, branch: br || 'main', worktree: true, trusted: true }; },
    scratch: async () => { window.__scratch.push(1); return { path: '/home/ana/.coder/chats/new-1' }; },
    choose: async () => { window.__chooses.push(1); return { path: '${FOLDER}' }; }, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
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

async function site(browser, W = 1280, H = 800, open = true) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: "light" });
  const posts = [];
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (m === "POST" && u.pathname === "/api/coder/projects") { const b = JSON.parse(req.postData() || "{}"); posts.push(b); return j({ project: { ...LOCALP, kind: b.kind, folder: b.folder, title: "" } }); }
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }, { repo: "ana/blog" }] },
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
  if (!open) return { p, errors, posts };
  await p.click('.gf-item[data-chat="local-hk1"]');
  await p.waitForSelector("#cdPlanSw");
  return { p, errors, posts };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };



async function chat(browser) {
  const s = await site(browser);
  await sendText(s.p, "Make hello.txt and save todos in JSON.");
  try { await s.p.locator(".cd-ai", { hasText: "Changed app.py" }).waitFor({ timeout: 15000 }); await s.p.locator(".cd-sf-sum").first().waitFor({ timeout: 15000 }); } catch (er) { console.log("LOG:", await s.p.locator(".cd-log").innerText().catch(() => "?"), s.errors); throw er; }
  return s;
}
const shot = async (p, n) => { if (process.env.REPOX_SHOT) { mkdirSync(process.env.REPOX_SHOT, { recursive: true }); await p.screenshot({ path: join(process.env.REPOX_SHOT, n) }); } };
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();


const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

// The new-chat screen with ana/shop · dev picked.
async function picked(browser) {
  const s = await site(browser, 1280, 800, false);
  const { p } = s;
  await p.click("#cdSideNew");
  await p.waitForSelector('#cdNlRepoList [data-clone="ana/shop"]', { timeout: 15000 });
  assert.equal(await p.locator("#cdNlGhX").count(), 0, "no ✕ while nothing is picked");
  await p.click('[data-clone="ana/shop"]');
  await p.click('.cd-nl-br-row[data-nl-br="dev"]');
  await p.waitForSelector("#cdNlGhPicked");
  return s;
}

test("RX1 source: the ✕ is a labelled button, clears every part of the pick, and its CSS is scoped", () => {
  assert.match(JS, /nlXHTML\('cdNlGhX', 'Remove repository'\)/);
  assert.match(JS, /nlXHTML\('cdNlFolderX', 'Remove folder'\)/);
  const i = JS.indexOf("function nlClearPick("), f = JS.slice(i, JS.indexOf("\n  }\n", i));
  assert.match(f, /pickGh = null; S\.local\.pick = ''; S\.local\.pickRepo = ''; S\.local\.pickBranch = ''/);
  assert.match(JS, /on\(x, 'click', \(e\) => \{ e\.preventDefault\(\); e\.stopPropagation\(\); nlClearPick\(\); \}\)/);
  for (const l of CSS.split("\n").filter((x) => /cd-nl-x|cd-nl-fwrap/.test(x) && /\{/.test(x))) assert.match(l.trim(), /^#gfApp /, l);
  assert.doesNotMatch(JS.slice(JS.indexOf("const NL_X_IC"), JS.indexOf("const NL_X_IC") + 600), /Claude|Anthropic/);
});

test("RX2 browser: the ✕ shows only when a repository is picked; a click clears it without opening the picker", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await picked(browser);
    const x = p.locator("#cdNlGhX");
    assert.equal(await x.getAttribute("aria-label"), "Remove repository");
    assert.equal(await x.evaluate((el) => el.tagName + ":" + el.tabIndex), "BUTTON:0");
    const st = await x.evaluate((el) => { const c = getComputedStyle(el); return [c.width, c.color]; });
    assert.deepEqual(st, ["20px", "rgb(112, 108, 101)"], "small and muted");
    await shot(p, "repox-1-picked.png");
    await x.hover();
    assert.equal(await x.evaluate((el) => getComputedStyle(el).color), "rgb(61, 58, 53)", "darker on hover");
    await shot(p, "repox-1b-hover.png");
    const br0 = (await p.evaluate(() => window.__branches)).length;
    await x.click();
    await p.waitForFunction(() => !document.querySelector("#cdNlGhPicked"));
    assert.equal(await p.locator("#cdNlGhX").count(), 0);
    assert.equal(await p.locator("#cdNlBr").count(), 0, "the branch step did not open");
    assert.equal((await p.evaluate(() => window.__branches)).length, br0, "no branches asked for");
    assert.match(await txt(p.locator("#cdNlGhTab")), /GitHub repository/);
    assert.equal(await p.locator('#cdNlRepoList .cd-nl-prow.is-on').count(), 0, "no repository ticked");
    await p.mouse.move(0, 0);
    await shot(p, "repox-2-cleared.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RX3 browser: the keyboard reaches the ✕, Enter clears the pick, and a reload keeps it cleared", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await picked(browser);
    await p.focus("#cdNlGhX");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => !document.querySelector("#cdNlGhPicked"));
    assert.equal(await p.locator("#cdNlBr").count(), 0);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlGhTab");
    assert.equal(await p.locator("#cdNlGhPicked").count(), 0, "the cleared pick is not brought back");
    assert.equal(await p.locator("#cdNlGhX").count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RX4 browser: a chat started after the ✕ gets no repository; it starts in a scratch folder", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, posts } = await picked(browser);
    await p.click("#cdNlGhX");
    await p.waitForFunction(() => !document.querySelector("#cdNlGhPicked"));
    await p.fill("#cdNlIn", "Say hi");
    await p.click("#cdNlForm .cd-send");
    await p.waitForFunction(() => window.__scratch.length === 1, null, { timeout: 10000 });
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn"), null, { timeout: 10000 }).catch(() => {});
    assert.deepEqual(await p.evaluate(() => window.__clones), [], "nothing cloned");
    assert.equal(posts.length, 1);
    assert.equal(posts[0].kind, "folder");
    assert.equal(posts[0].folder, "/home/ana/.coder/chats/new-1");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RX5 browser: a picked folder's chip has the ✕ too; it clears the folder without opening the folder picker", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, 1280, 800, false);
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlOpenFolder");
    await p.click("#cdNlOpenFolder");
    await p.waitForSelector("#cdNlPickFolder");
    const x = p.locator("#cdNlFolderX");
    assert.equal(await x.getAttribute("aria-label"), "Remove folder");
    await shot(p, "repox-3-folder-picked.png");
    const ch0 = (await p.evaluate(() => window.__chooses)).length;
    await x.click();
    await p.waitForFunction(() => !document.querySelector("#cdNlPickFolder"));
    assert.equal((await p.evaluate(() => window.__chooses)).length, ch0, "the folder picker did not open");
    assert.equal(await p.locator("#cdNlOpenFolder.is-on").count(), 0);
    assert.equal(await p.locator("#cdNlFolderX").count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
