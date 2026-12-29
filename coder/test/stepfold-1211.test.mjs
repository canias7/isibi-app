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
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-sum").all()).map(txt)), ["Created 1 file +1 ›", "Edited 1 file, ran 2 commands +3 −2 ›"]);
    const order = await p.evaluate(() => [...document.querySelectorAll(".cd-sf-sum, .cd-ai")].map((n) => n.className.split(" ")[0]));
    assert.deepEqual(order.slice(-4), ["cd-sf-sum", "cd-ai", "cd-sf-sum", "cd-ai"], "steps line, words, steps line, words");
    assert.equal(await p.locator(".cd-sf-box").count(), 0);
    assert.equal(await p.locator(".cd-log .cd-cmd").count(), 0, "no old step rows");
    assert.equal(await p.locator(".cd-fbox").count(), 0, "no Created-files card under the answer");
    assert.equal(await p.locator(".cd-sf-sum").first().evaluate((el) => getComputedStyle(el).color), "rgb(108, 108, 108)");
    await shot(p, "stepfold-1-closed.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF2 a new file: the line opens its steps (floating, no box since 2026-12-16), the row opens to green numbered lines", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.locator(".cd-sf-sum").first().click();
    const box = p.locator(".cd-sf-box");
    await box.waitFor();
    const st = await box.evaluate((el) => { const c = getComputedStyle(el); return [c.borderTopWidth, c.borderTopColor, c.borderTopLeftRadius, c.backgroundColor]; });
    assert.deepEqual(st.filter((x, k) => k !== 1), ["0px", "0px", "rgba(0, 0, 0, 0)"], "floating, no box (floatcards-1216)");
    assert.equal(await txt(p.locator(".cd-sf-rh").first()), "Wrote hello.txt +1 ›");
    assert.equal(await p.locator(".cd-sf-rh .cd-add").first().evaluate((el) => getComputedStyle(el).color), "rgb(24, 122, 65)");
    await shot(p, "stepfold-2-new-open.png");
    await p.locator(".cd-sf-rh").first().click();
    await p.locator(".cd-sf-diff").waitFor();
    assert.equal(await txt(p.locator(".cd-sf-row.is-open .cd-sf-rh")), "Wrote hello.txt +1 ⌄");
    assert.equal(await p.locator(".cd-sf-dl.is-add").count(), 1);
    assert.equal(await txt(p.locator(".cd-sf-dl")), "1 + hello");
    const d = await p.locator(".cd-sf-diff").evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.borderTopStyle, c.borderTopLeftRadius, c.fontSize, c.fontFamily]; });
    assert.equal(d[0], "rgb(242, 242, 242)"); assert.equal(d[1], "none"); assert.equal(d[2], "6px"); assert.equal(d[3], "12px"); assert.match(d[4], /^"?Geist Mono/);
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

async function chatWith(browser, text, sel, H) {
  const s = await site(browser, 1280, H || 800);
  await sendText(s.p, text);
  // (".cd-sf-live" is a step line, not "Thinking", which shares its look since 2026-12-12.)
  if (sel === ".cd-sf-live") sel = ".cd-sf-live:not(.cd-thinkline)";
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
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-sum").all()).map(txt)), ["Ran 2 commands, created 1 file, edited 1 file · 1 failed +8 ›", "Ran 2 commands, queried 2 connectors ›"]);
    assert.equal(await p.locator(".cd-sf-sum .cd-add").first().evaluate((el) => getComputedStyle(el).color), "rgb(24, 122, 65)");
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

test("SF7 no line over the chat box while Coder works (owner, 2026-12-12), nor room kept for one; the steps line has the time; Esc stops the turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chatWith(browser, "Do the live steps.", ".cd-sf-live [data-work-from]");
    assert.equal(await p.locator(".cd-turnline, .cd-turnhold").count(), 0, "no line or room over the box");
    assert.match(await txt(p.locator(".cd-sf-live [data-work-from]").first()), /^\d+s$/);
    assert.equal(await p.locator(".cd-wait-dots, .cd-wait, .cd-thinking").count(), 0);
    await shot(p, "stepfold-8-turnline.png");
    await p.focus("#cdIn");
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => window.__calls.some((c) => /stop/.test(c[1])) || window.__stopped === true, null, { timeout: 5000 }).catch(() => {});
    const stopped = await p.evaluate(() => window.__calls.some((c) => /stop/.test(c[1])) || window.__stopped === true);
    assert.ok(stopped, "Esc asked to stop: " + JSON.stringify(await p.evaluate(() => window.__calls.map((c) => c[1]))));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF12 the live steps line opens while it works (owner, 2026-12-12): the steps so far and the running one marked Running; it stays open as the line finishes, a click closes it; Run in background stays", skip, async () => {
  const browser = await chromium.launch();
  try {
    // (A taller window since 2026-12-15: the "0 running tasks" link above the box is always there now (bgwin-1215) and takes
    // a line, so at 800px the opened box no longer fit and the chat, at its bottom, followed it. With the same room as
    // before, the line stays where it is as it opens.)
    const { p, errors } = await chatWith(browser, "Do the live steps.", ".cd-sf-live .cd-sf-livetog", 840);
    // (Closed, the line is only its words since 2026-12-29; the button is there unseen, for Ctrl+B.)
    assert.deepEqual([await p.locator(".cd-sf-live .cd-bgmove").count(), await p.locator(".cd-bgmove:visible").count()], [1, 0]);
    const top0 = await p.locator(".cd-sf-live").evaluate((el) => el.getBoundingClientRect().top);
    await p.click(".cd-sf-livetog");
    await p.waitForSelector(".cd-sf-livebox [data-sf-running]");
    assert.equal(await p.getAttribute(".cd-sf-livetog", "aria-expanded"), "true");
    const rows = await Promise.all((await p.locator(".cd-sf-livebox .cd-sf-rh").all()).map(txt));
    assert.equal(rows.length, 2, JSON.stringify(rows));
    assert.match(rows[0], /^Listed all files in folder|ls -la|Listing all files/i);
    assert.match(rows[1], /^Counting lines in each file$/);
    assert.match(await txt(p.locator(".cd-sf-livebox .cd-sf-foot")), /^Running\s*Run in background$/); assert.equal(await p.locator(".cd-bgmove").count(), 1, "once, at the foot of the opened step");
    const [foot, cmd, btn] = await Promise.all([".cd-sf-foot", "[data-sf-running] .cd-sf-out", ".cd-sf-foot .cd-bgmove"].map((s) => p.locator(s).boundingBox())); assert.ok(btn.y >= cmd.y + cmd.height && Math.abs(btn.x + btn.width - foot.x - foot.width) < 2, "under the command, on the right");
    assert.match(await txt(p.locator(".cd-sf-livebox [data-sf-running] .cd-sf-c")), /^\$ wc -l \*$/);
    assert.equal(await p.locator(".cd-sf-live").evaluate((el) => el.getBoundingClientRect().top), top0, "the line did not move");
    // It stays open while the timer ticks (redraws) and when the line finishes.
    await p.waitForTimeout(1300);
    assert.equal(await p.locator(".cd-sf-livebox [data-sf-running]").count(), 1, "still open");
    if (process.env.SF_LIVE_SHOT) await p.screenshot({ path: process.env.SF_LIVE_SHOT });
    await p.evaluate(() => window.__finishLive());
    await p.waitForSelector(".cd-sf.is-open .cd-sf-box", { timeout: 10000 });
    assert.equal(await p.locator(".cd-sf-live, [data-sf-running]").count(), 0);
    assert.equal(await p.locator(".cd-sf.is-open .cd-sf-box .cd-sf-rh").count(), 2, "the finished list, still open");
    await p.click(".cd-sf.is-open .cd-sf-sum");
    await p.waitForFunction(() => !document.querySelector(".cd-sf-box"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF13 no blank gap after a turn (owner bug, 2026-12-12): the steps keep no kept height once the turn ends, after the live list was opened, and after the finished list is opened and closed; your message does not move while the turn runs", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chatWith(browser, "Do the live steps.", ".cd-sf-live .cd-sf-livetog");
    const gap = () => p.evaluate(() => {
      const th = [...document.querySelectorAll("#cdLog .cd-thread")].pop(), kids = [...th.children].filter((k) => k.getBoundingClientRect().height > 0);
      const last = kids.pop(); return { min: th.style.minHeight, gap: Math.round(th.getBoundingClientRect().bottom - (last ? last.getBoundingClientRect().bottom : th.getBoundingClientRect().top)) };
    });
    const userTop = () => p.evaluate(() => Math.round([...document.querySelectorAll(".cd-log .cd-user")].pop().getBoundingClientRect().top));
    await p.click(".cd-sf-livetog");
    await p.waitForSelector(".cd-sf-livebox [data-sf-running]");
    const u0 = await userTop();
    await p.waitForTimeout(1200);
    assert.equal(await userTop(), u0, "your message stays put while the turn runs");
    if (process.env.GAP_SHOT) { await p.evaluate(() => window.__finishLive()); await p.waitForSelector(".cd-sf.is-open"); await p.click(".cd-sf.is-open .cd-sf-sum"); await p.waitForTimeout(400); await p.screenshot({ path: process.env.GAP_SHOT }); }
    else {
      await p.evaluate(() => window.__finishLive());
      await p.waitForSelector(".cd-sf.is-open .cd-sf-box", { timeout: 10000 });
      await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 10000 });
      let g = await gap(); assert.equal(g.min, "", "no kept height after the turn"); assert.ok(g.gap < 40, "gap after the turn: " + g.gap);
      await p.click(".cd-sf.is-open .cd-sf-sum");
      await p.waitForFunction(() => !document.querySelector(".cd-sf-box"));
      g = await gap(); assert.ok(g.gap < 40, "gap after closing the list: " + g.gap);
      await p.click(".cd-sf-sum"); await p.waitForSelector(".cd-sf-box"); await p.click(".cd-sf-sum"); await p.waitForFunction(() => !document.querySelector(".cd-sf-box"));
      g = await gap(); assert.ok(g.gap < 40, "gap after opening and closing again: " + g.gap);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF14 every browser step has the globe (owner, 2026-12-12), the same globe as the title bar's Browser button, never the old window", async () => {
  const js = (await import("node:fs")).readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const m = /\n    browser: '([^']+)'/.exec(js.slice(js.indexOf("const STEP_ICON = {")));
  assert.ok(m, "STEP_ICON.browser");
  assert.equal(m[1], "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18");
  assert.ok(js.includes('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'), "the title bar's globe draws the same lines");
  // (One icon for the tool: every browser step kind, live or finished, after a reload too, is drawn by stepIcon from e.tool.)
  assert.match(js, /e\.tool && STEP_ICON\[e\.tool\] \? e\.tool : 'bash'/);
});

test("SF15 owner bugs 2026-12-12: \"Thinking…\" with its timer until the first step; Stop keeps the steps done so far and says Stopped as a muted line, not a bar; a turn with no message of yours (a background job ended) lists no files of the turn before; notices are lines", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chatWith(browser, "Just think a bit.", ".cd-thinkline");
    assert.match(await txt(p.locator(".cd-thinkline")), /^Thinking… \d+s$/);
    assert.equal(await p.locator(".cd-turnline").count(), 0);
    const tl = await p.evaluate(() => { const u = [...document.querySelectorAll(".cd-log .cd-user")].pop(), t = document.querySelector(".cd-thinkline"); return t.getBoundingClientRect().top > u.getBoundingClientRect().top; });
    assert.ok(tl, "under your message");
    if (process.env.THINK_SHOT) await p.screenshot({ path: process.env.THINK_SHOT });
    // (The runner is stopped only once it has the turn: the Thinking line shows as soon as you send, before the message reaches
    // the runner, and a stop before that was undone by the turn arriving after it. The cause of this test's flakes, 2026-12-12.)
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn" && /think/.test((c[2] || {}).text || "")), null, { timeout: 15000 });
    await p.evaluate(() => window.__stopTurn());
    await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 25000 });
    assert.equal(await p.locator(".cd-thinkline").count(), 0, "gone when the turn ends");
    // Stop after a step: the step stays; "Stopped." is a muted line.
    await sendText(p, "Do the live steps.");
    await p.waitForSelector(".cd-sf-live .cd-sf-livetog");
    await p.evaluate(() => window.__stopTurn());
    await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 10000 });
    await p.waitForTimeout(300);
    assert.ok(await p.locator(".cd-sf-sum, .cd-sf-rh, .cd-sf-live").count() > 0, "the steps done before Stop stay: ");
    const note = p.locator(".cd-localnote", { hasText: "Stopped." }).last();
    const st = await note.evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.paddingLeft, c.color]; });
    assert.deepEqual(st, ["rgba(0, 0, 0, 0)", "0px", "rgb(108, 108, 108)"], "a muted line, not a bar");
    if (process.env.STOP_SHOT) await p.screenshot({ path: process.env.STOP_SHOT });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF16 a turn's files card lists only that turn's files: a later turn with no message of yours (a background job ended) shows none", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const src = js.slice(js.indexOf("  function turnFiles(events, doneIdx) {"), js.indexOf("  // THE FILES A TURN CHANGED, one outlined card"));
  const turnFiles = new Function("const GLOOPY = false, forThem = (e) => e;\n" + src + "; return turnFiles;")();
  const ev = [
    { type: "user", text: "Add the launch file" },
    { type: "bash", id: "w1", tool: "write", command: ".coder/launch.json" }, { type: "result", id: "w1", code: 0, change: { kind: "create", add: 17, del: 0 } },
    { type: "done", text: "Added it." },
    { type: "note", text: 'Background command "npm run dev" was stopped' },
    { type: "done", text: "The web server is stopped." },
  ];
  assert.deepEqual(turnFiles(ev, 3).map((f) => f.path + " +" + f.add), [".coder/launch.json +17"]);
  assert.deepEqual(turnFiles(ev, 5), [], "the woken turn changed nothing");
});
