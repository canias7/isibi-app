// CHAT AVATARS (owner-approved look, 2026-12-12): your message on the right with your round picture beside it; Coder's round </_ logo beside each of its messages on the left (2026-12-30; none at the tool line), the rest of the turn lined up after it. AV_SHOT=<dir> saves pictures.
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

async function site(browser, W = 1280, H = 800, init = "") {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  if (init) await ctx.addInitScript(init);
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
        "DELETE /api/coder/profile/photo": { ok: true },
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



const shot = async (p, n) => { if (process.env.AV_SHOT) await p.screenshot({ path: join(process.env.AV_SHOT, n) }); };
const geo = (p) => p.evaluate(() => {
  const r = (n) => { const b = n.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width }; };
  const th = document.querySelector(".cd-thread.cd-av-on");
  return {
    th: r(th),
    users: [...th.querySelectorAll(":scope > .cd-user:not(.cd-queued)")].map((u) => ({ bub: r(u.querySelector(".cd-bubble")), av: u.querySelector(".cd-uav") ? r(u.querySelector(".cd-uav")) : null, avText: (u.querySelector(".cd-uav") || {}).textContent, meta: u.querySelector(".cd-meta-u") ? r(u.querySelector(".cd-meta-u")) : null })),
    logos: [...th.querySelectorAll(":scope > .cd-aav")].map((a) => ({ svg: r(a.querySelector("svg")), next: a.nextElementSibling ? r(a.nextElementSibling) : null, round: getComputedStyle(a.querySelector(".cl-tile")).rx })),
    ai: [...th.querySelectorAll(":scope > .cd-ai, :scope > .cd-sf, :scope > .cd-meta-a")].map(r),
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    logOver: (() => { const l = document.querySelector("#cdLog"); return l.scrollWidth - l.clientWidth; })(),
  };
});
async function twoTurns(browser, W, H, init) {
  const s = await site(browser, 1280, 800, init);
  if (W < 1280) { await s.p.setViewportSize({ width: W, height: H }); await s.p.waitForTimeout(300); }
  await s.p.locator(".cd-ai", { hasText: "Looked at cart.js" }).waitFor();
  await sendText(s.p, "Make hello.txt and save todos in JSON.");
  await s.p.locator(".cd-ai", { hasText: "Changed app.py" }).waitFor({ timeout: 15000 });
  await s.p.waitForTimeout(300);
  return s;
}

test("AV1 desktop: your bubble on the right with your round picture to its right; a round </_ logo beside each of Coder's messages on the left; the turn lined up after it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await twoTurns(browser, 1280, 800);
    const g = await geo(p);
    assert.equal(g.users.length, 2);
    for (const u of g.users) {
      assert.ok(u.av, "a picture by each message");
      assert.equal(u.avText, "A", "the sidebar's initial");
      assert.equal(Math.round(u.av.w), 30);
      assert.ok(u.av.l >= u.bub.r, "picture right of the bubble");
      assert.ok(Math.abs(u.av.r - g.th.r) < 2, "picture at the right edge");
      assert.ok(u.av.t >= u.bub.t - 1 && u.av.t - u.bub.t < 8, "top-aligned with the bubble");
      assert.ok(u.bub.l > g.th.l + g.th.w / 2, "bubble on the right half");
      assert.ok(Math.abs(u.meta.r - u.bub.r) < 2, "meta right-aligned under the bubble");
    }
    assert.equal(g.logos.length, 3, "one logo per message of its own");
    for (const a of g.logos) {
      assert.equal(Math.round(a.svg.w), 30);
      assert.ok(Math.abs(a.svg.l - g.th.l) < 2, "logo at the left edge");
      assert.ok(a.next.l - a.svg.r >= 10, "the turn starts after the logo");
      assert.equal(a.round, "50px");
    }
    await shot(p, "avatars-desktop.png");
    for (const x of g.ai) assert.ok(x.l - (g.th.l + 42) > -2 && x.l - (g.th.l + 42) < 16, "the turn's items line up after the logo, those with no bubble where its words start (2026-12-30)");
    assert.equal(g.over, 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AV2 while Coder works: no logo at the tool line, one at its words once they come, and none waves then", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, 1280, 800);
    await sendText(p, "Do the live steps.");
    await p.locator(".tl-live").first().waitFor({ timeout: 15000 });
    await p.waitForTimeout(400);
    assert.equal(await p.locator(".cd-av-on > .cd-aav").count(), 2);
    assert.equal(await p.locator(".cd-av-on > .cd-aav.is-live").count(), 1);
    assert.equal(await p.locator(".cd-av-on > .cd-aav").last().evaluate((n) => n.classList.contains("is-live")), true);
    await shot(p, "avatars-working.png");
    await p.evaluate(() => window.__finishLive());
    await p.locator(".cd-ai", { hasText: "Counted the lines" }).waitFor({ timeout: 15000 });
    await p.waitForFunction(() => !document.querySelector(".cd-aav.is-live"), null, { timeout: 15000 });
    assert.equal(await p.locator(".cd-av-on > .cd-aav").count(), 2, "still one per turn");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AV3 phone width: 24px avatars, no sideways scroll", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await twoTurns(browser, 390, 844);
    const g = await geo(p);
    for (const u of g.users) { assert.equal(Math.round(u.av.w), 24); assert.ok(u.av.l >= u.bub.r); }
    for (const a of g.logos) assert.equal(Math.round(a.svg.w), 24);
    assert.equal(g.over, 0); assert.ok(g.logOver <= 0, "chat has no sideways scroll");
    await shot(p, "avatars-phone.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AV4 your photo (window.gfProfile) shows beside your messages; removing it repaints them with your letter at once", skip, async () => {
  const browser = await chromium.launch();
  try {
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
    const init = "try { localStorage.setItem('gf_profile_v1', JSON.stringify({ email: 'ana@test.dev', name: 'ana', photo: '" + PNG + "', photoAt: 1 })); } catch (e) {}";
    const { p, errors } = await twoTurns(browser, 1280, 800, init);
    assert.equal(await p.locator(".cd-uav img.gf-pav-img").count(), 2, "your photo by each message");
    assert.equal(await p.locator(".cd-uav").first().evaluate((n) => n.classList.contains("gf-pav")), true);
    const sz = await p.locator(".cd-uav").first().evaluate((n) => [n.getBoundingClientRect().width, getComputedStyle(n).borderTopLeftRadius]);
    assert.equal(Math.round(sz[0]), 30); assert.equal(sz[1], "50%");
    await shot(p, "avatars-photo.png");
    await p.evaluate(() => window.gfProfile.removePhoto());
    await p.waitForFunction(() => document.querySelectorAll(".cd-uav img").length === 0 && [...document.querySelectorAll(".cd-uav")].every((n) => n.textContent === "A"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
