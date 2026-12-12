// FINISHED STEPS FOLD INTO ONE LINE IN CODER'S CHAT (2026-12-11, mockup 40c): closed, box open, a row open. STEP_SHOT=<dir> saves the states.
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
  const step = () => {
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



async function chat(browser) {
  const s = await site(browser);
  await sendText(s.p, "Make hello.txt and save todos in JSON.");
  try { await s.p.locator(".cd-ai", { hasText: "Changed app.py" }).waitFor({ timeout: 15000 }); await s.p.locator(".cd-sf-sum").first().waitFor({ timeout: 15000 }); } catch (er) { console.log("LOG:", await s.p.locator(".cd-log").innerText().catch(() => "?"), s.errors); throw er; }
  return s;
}
const shot = async (p, n) => { if (process.env.STEP_SHOT) await p.screenshot({ path: join(process.env.STEP_SHOT, n) }); };
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();

test("SF1 closed: the steps line rule (owner 2026-12-12): Coder's words close a steps line, the steps after them make a new one, each a grey summary; no step rows, no files card", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-sum").all()).map(txt)), ["Created 1 file +1 ›", "Edited 1 file, listed 1 directory, ran 1 command +3 −2 ›"]);
    const order = await p.evaluate(() => [...document.querySelectorAll(".cd-sf-sum, .cd-ai")].map((n) => n.className.split(" ")[0]));
    assert.deepEqual(order.slice(-4), ["cd-sf-sum", "cd-ai", "cd-sf-sum", "cd-ai"], "steps line, words, steps line, words");
    assert.equal(await p.locator(".cd-sf-box").count(), 0);
    assert.equal(await p.locator(".cd-log .cd-cmd").count(), 0, "no old step rows");
    assert.equal(await p.locator(".cd-fbox").count(), 0, "no Created-files card under the answer");
    assert.equal(await p.locator(".cd-sf-sum").first().evaluate((el) => getComputedStyle(el).color), "rgb(138, 136, 132)");
    await shot(p, "stepfold-1-closed.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF2 a new file: the line opens a rounded box, the row opens to green numbered lines", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.locator(".cd-sf-sum").first().click();
    const box = p.locator(".cd-sf-box");
    await box.waitFor();
    const st = await box.evaluate((el) => { const c = getComputedStyle(el); return [c.borderTopWidth, c.borderTopColor, c.borderTopLeftRadius, c.backgroundColor]; });
    assert.deepEqual(st, ["1px", "rgb(235, 232, 227)", "10px", "rgba(0, 0, 0, 0)"]);
    assert.equal(await txt(p.locator(".cd-sf-rh").first()), "Wrote hello.txt +1 ›");
    assert.equal(await p.locator(".cd-sf-rh .cd-add").first().evaluate((el) => getComputedStyle(el).color), "rgb(31, 138, 76)");
    await shot(p, "stepfold-2-new-open.png");
    await p.locator(".cd-sf-rh").first().click();
    await p.locator(".cd-sf-diff").waitFor();
    assert.equal(await txt(p.locator(".cd-sf-row.is-open .cd-sf-rh")), "Wrote hello.txt +1 ⌄");
    assert.equal(await p.locator(".cd-sf-dl.is-add").count(), 1);
    assert.equal(await txt(p.locator(".cd-sf-dl")), "1 + hello");
    const d = await p.locator(".cd-sf-diff").evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.borderTopStyle, c.borderTopLeftRadius, c.fontSize, c.fontFamily]; });
    assert.equal(d[0], "rgb(241, 239, 235)"); assert.equal(d[1], "none"); assert.equal(d[2], "6px"); assert.equal(d[3], "12px"); assert.match(d[4], /^"?Geist Mono/);
    assert.equal(await p.locator(".cd-sf-dl.is-add").evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(230, 244, 234)");
    await shot(p, "stepfold-3-new-file.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF3 an edit: +3 −2 on its row; opened, red lines then green, a grey context line, numbered; a command shows $ and output, long cut", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.locator(".cd-sf-sum").first().click();
    await p.locator(".cd-sf-sum").nth(1).click();
    await p.waitForFunction(() => document.querySelectorAll(".cd-sf-box").length === 2);
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-rh").all()).map(txt)), ["Wrote hello.txt +1 ›", "Edited app.py +3 −2 ›", "Ran ls -la ›", "Ran seq 1 12 ›"]);
    assert.equal(await p.locator(".cd-sf-rh .cd-del").evaluate((el) => getComputedStyle(el).color), "rgb(196, 60, 60)");
    await shot(p, "stepfold-4-edit-open.png");
    await p.locator(".cd-sf-rh").nth(1).click();
    await p.locator(".cd-sf-diff").waitFor();
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-dl").all()).map(txt)), ["12 def save(items):", "13 − TODOS.clear()", "14 − TODOS.extend(items)", "13 + STORE.write_text(", "14 + json.dumps(items))", "15 + return items"]);
    assert.equal(await p.locator(".cd-sf-dl.is-del").first().evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(251, 233, 233)");
    assert.equal(await p.locator(".cd-sf-dl.is-same").evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
    await shot(p, "stepfold-5-edit-diff.png");
    await p.locator(".cd-sf-rh").nth(2).click();
    await p.waitForFunction(() => document.querySelectorAll(".cd-sf-row.is-open").length === 2);
    assert.equal((await p.locator(".cd-sf-row.is-open").nth(1).locator(".cd-sf-out").innerText()).trim(), "$ ls -la\napp.py\nhello.txt");
    await p.locator(".cd-sf-rh").nth(3).click();
    const all = p.locator(".cd-sf-all");
    await all.waitFor();
    assert.equal(await all.innerText(), "Show all 12 lines");
    await all.click();
    await p.waitForFunction(() => !document.querySelector(".cd-sf-all"));
    assert.match(await p.locator(".cd-sf-row.is-open").nth(2).innerText(), /line 12/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF4 the page: the fold is there, no files card call, no Claude", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(js.includes("function stepFoldHTML("));
  assert.ok(!/return filesBoxHTML\(i\)/.test(js));
  assert.ok(!/Claude|Anthropic/.test(js));
});

async function chatWith(browser, text, sel) {
  const s = await site(browser);
  await sendText(s.p, text);
  try { await s.p.locator(sel).first().waitFor({ timeout: 15000 }); } catch (er) { console.log("LOG:", await s.p.locator(".cd-log").innerText().catch(() => "?"), s.errors); throw er; }
  return s;
}

test("SF5 while working: one live line in plain words, shimmering, with a timer and no output; no summary above it (one line); Tasks right under your message", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chatWith(browser, "Do the live steps.", ".cd-sf-live");
    assert.equal(await p.locator(".cd-sf-live").count(), 1);
    assert.equal(await p.locator(".cd-boot-step").count(), 0, "one live line only");
    assert.match(await txt(p.locator(".cd-sf-live")), /^Counting lines in each file \d+s ›/);
    // (Read from the element that is there now: the line is redrawn each second, and a replaced one reads as "". Flaky in the full run.)
    assert.match(await p.waitForFunction(() => { const el = document.querySelector(".cd-sf-sh"); const a = el && el.isConnected ? getComputedStyle(el).animationName : ""; return /cd-sf-sh/.test(a) ? a : false; }, null, { timeout: 5000 }).then((h) => h.jsonValue(), () => ""), /cd-sf-sh/);
    assert.equal(await p.locator(".cd-sf-sh").evaluate((el) => getComputedStyle(el).backgroundClip || getComputedStyle(el).webkitBackgroundClip), "text");
    assert.equal(await p.locator(".cd-progress, .cd-cmd.is-run, .cd-spin").count(), 0, "no output, no dots");
    // (One line only while the run goes, video 42-workflow-line3: no summary of the done steps above it.)
    assert.equal(await p.locator(".cd-log .cd-sf-sum").count(), 0, "no summary line while running");
    const order = await p.evaluate(() => [...document.querySelectorAll(".cd-user, .cd-todo, .cd-sf-sum, .cd-sf-live")].map((n) => n.className.split(" ")[0]));
    assert.deepEqual(order.slice(-3), ["cd-user", "cd-todo", "cd-sf-live"]);
    await shot(p, "stepfold-6-live.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF6 the line's words as the reference app's: short counts, no names (owner 2026-12-11), failures counted, lines added; Listed N directories; Queried N connectors; red Failed on a row; tasks gone; file row under the answer", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chatWith(browser, "Show the words.", ".cd-sf-files");
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-sum").all()).map(txt)), ["Ran 2 commands, created 1 file, edited 1 file · 1 failed +8 ›", "Listed 2 directories, queried 2 connectors ›"]);
    assert.equal(await p.locator(".cd-sf-sum .cd-add").first().evaluate((el) => getComputedStyle(el).color), "rgb(31, 138, 76)");
    await p.locator(".cd-sf-sum").first().click();
    await p.locator(".cd-sf-sum").nth(1).click();
    await p.waitForFunction(() => document.querySelectorAll(".cd-sf-box").length === 2);
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-rh").all()).map(txt)), ["Showed git status Failed ›" /* (a description in the past once run: the flow video, 2026-12-12) */, "Wrote summary.txt +6 ›", "Edited summary.txt +2 ›", "Showed summary file ›", "Ran ls src ›", "Ran ls docs ›", "Used Linear: list issues ›", "Used Linear: search ›"]);
    assert.equal(await p.locator(".cd-sf-fail").evaluate((el) => getComputedStyle(el).color), "rgb(196, 60, 60)");
    assert.equal(await p.locator(".cd-todo").count(), 0, "no tasks once the turn ended");
    assert.match(await txt(p.locator(".cd-sf-file")), /^summary\.txt \+8/);
    assert.equal(await p.locator(".cd-turnline").count(), 0, "the turn's line goes when it ends");
    await shot(p, "stepfold-7-words.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF7 the turn's line over the chat box: just the time, no spinner, no words, no esc hint; Esc stops the turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chatWith(browser, "Do the live steps.", ".cd-turnline");
    assert.match(await txt(p.locator(".cd-turnline")), /^\d+s$/);
    assert.equal(await p.locator(".cd-wait-dots, .cd-wait, .cd-thinking").count(), 0);
    const [tl, form] = await Promise.all([p.locator(".cd-turnline").boundingBox(), p.locator("#cdForm").boundingBox()]);
    assert.ok(tl.y + tl.height <= form.y + 1 && form.y - tl.y < 40, "just above the chat box");
    await shot(p, "stepfold-8-turnline.png");
    await p.focus("#cdIn");
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => window.__calls.some((c) => /stop/.test(c[1])) || window.__stopped === true, null, { timeout: 5000 }).catch(() => {});
    const stopped = await p.evaluate(() => window.__calls.some((c) => /stop/.test(c[1])) || window.__stopped === true);
    assert.ok(stopped, "Esc asked to stop: " + JSON.stringify(await p.evaluate(() => window.__calls.map((c) => c[1]))));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
