// WHERE THE PERSON GOES WINS OVER THE CHAT REOPENED AT LOAD, AND RUNNING CHATS SHOW THEIR DOT AFTER A RELOAD (2026-12-16).
//  1. Live in the desktop app: for about 3 seconds after the app opened no chat was shown, then the page reopened the last
//     chat by itself. New chat clicked in those seconds showed the new-chat screen, but the reopen landed 1.5 seconds later
//     and replaced it, and the message typed next went into that old chat (twice in the live test). Now any navigation the
//     person makes (New chat, a chat in the sidebar) cancels the automatic reopen, whether it is still loading the list or
//     already opening the chat; a message typed then starts a new chat.
//  2. After a reload, a local chat whose turn still ran, or waited on a permission card, showed no sidebar dot until it was
//     opened. Now the runner of each local chat of this computer is asked at load, and a running turn is followed again in
//     the background: the working dot, or the blue "Waiting for you" one, without opening it; the chat on screen stays;
//     opened later, its steps show once.
//   NR1      the page's source
//   NR2-NR5  the page in a real browser, the desktop app's runners faked
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const JS = readFileSync(PUB + "coder.js", "utf8");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/notes";
const T0 = Date.now() - 60000;

test("NR1 the page: navigations are counted and the load's own reopen yields to them; New chat drops a chat still opening; running chats are followed again at load", () => {
  assert.match(JS, /function navMark\(own\) \{ if \(!GLOOPY && S\.nlPending && !S\.nlPending\.own\) nlLeave\(\); S\.navSeq = \(S\.navSeq \|\| 0\) \+ 1; if \(own !== true\) S\.navAt = Date\.now\(\); \}/);
  assert.match(JS, /const nav0 = S\.navSeq \|\| 0, back = placeBack\(\);\n(?:\s*\/\/[^\n]*\n)?\s*S\.phase = 'loading'; S\.projectsWait = true; draw\(\);/);
  assert.match(JS, /if \(\(S\.navSeq \|\| 0\) !== nav0\) \{ drawSide\(\); return draw\(\); \}\n[^]{0,1700}if \(first\) return openProject\(first\.id, true\);/);
  assert.match(JS, /async function showPicker\(mode, own\) \{\n\s*navMark\(own\);\n[^\n]*\n[^\n]*\n\s*S\.openSeq = \(S\.openSeq \|\| 0\) \+ 1; S\.opening = ''; mateBack\(\); S\.sendAfterOpen = null;/);
  assert.match(JS, /async function openProject\(id, own, known\) \{\n\s*navMark\(own\);/);
  assert.match(JS, /function sideRowOpen\(e, id\) \{\n\s*navMark\(\);/);
  assert.match(JS, /if \(DESKTOP_LOCAL && !PANE\) ltReattachAll\(\)\.catch\(\(\) => \{\}\)\.then\(schedSettleOnce\);\n\s*\/\/ A NOTIFICATION'S CHAT/);
  assert.match(JS, /ltStart\(p, '', \{ keys, msgs: Array\.isArray\(g\.data\.messages\) \? g\.data\.messages : \[\] \}\);\n\s*run\.quietBefore = Date\.now\(\); run\.asking = !!st\.asking;/);
  assert.match(JS, /!\(run\.quietBefore && e && Number\(e\.at\) > 0 && Number\(e\.at\) < run\.quietBefore\)\) stepNotify/);
  assert.doesNotMatch(JS, /Claude|Anthropic/);
});

// ── THE PAGE, WITH THE DESKTOP APP'S RUNNERS FAKED ─────────────────────────────────────────────────────────────────────
// local-a: the newest chat (the one the page reopens), no runner. local-b: idle, no runner. local-r: a turn running (a step
// in it). local-w: a turn waiting on a permission card. A new chat made from the new-chat screen is local-n.
const RUN_R = [{ at: T0, type: "user", text: "Fix the cart total" }, { at: T0 + 1, type: "bash", id: "r1", command: "npm test", desc: "Running step in r" }];
const RUN_W = [{ at: T0, type: "user", text: "Make notes.txt" }, { at: T0 + 1, type: "permission", pid: "pw9", id: "w9", tool: "write", path: FOLDER + "/notes.txt", change: { kind: "create", lines: ["+x"], add: 1, del: 0 }, why: "Do you want to create notes.txt?" }];
const BRIDGE = `(() => { if (window.top !== window) return; window.__calls = []; window.__notes = [];
  try { window.Notification = function (t, o) { window.__notes.push(t); this.close = () => {}; }; window.Notification.permission = 'granted'; window.Notification.requestPermission = async () => 'granted'; } catch (e) {}
  const R = { 'local-r': { ev: ${JSON.stringify(RUN_R)}, asking: '', done: false, started: ${T0} }, 'local-w': { ev: ${JSON.stringify(RUN_W)}, asking: 'pw9', done: false, started: ${T0} } };
  const desk = { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
    termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
    paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
    previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} };
  window.gofartherDesktop = { desk,
    scheduled: { list: async () => [], onRun: () => () => {}, ready: async () => true, onChanged: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'notes', trusted: true }],
    choose: async () => ({ path: '${FOLDER}', label: '${FOLDER}', name: 'notes', trusted: true }), trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { R[o.chat] = R[o.chat] || { ev: [], asking: '', done: true, started: 0 }; return { ok: true }; }, stop: async () => ({ ok: true }), onWake: () => () => {},
    call: async (q) => { const path = q.path.split('?')[0], c = q.chat, x = R[c]; window.__calls.push([q.method, path, c, q.body]);
      if (!x) return { status: 404, body: { error: 'not running', notRunning: true } };
      if (path === '/turn') { x.started = Date.now(); x.done = true; x.ev.push({ at: Date.now(), type: 'user', text: q.body.text }, { at: Date.now() + 1, type: 'done', text: 'Answer in ' + c }); return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        return { status: 200, body: { running: !x.done, started: x.started, events: x.ev.slice(since), next: x.ev.length, ...(x.asking ? { asking: x.asking } : {}), ...(x.done && x.started ? { result: { ok: true, messages: [] } } : {}) } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;

const TITLES = { "local-a": "Newest chat", "local-b": "Docs page", "local-r": "Cart bug", "local-w": "Notes file", "local-n": "Brand new" };
const proj = (id) => ({ id, name: "notes", repo: "", title: TITLES[id], base: "", branch: "", where: "local", kind: "folder", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
// What Coder's server has saved: each chat's earlier turn; local-r's and local-w's messages of the running turn (the first
// steps are saved at once), and whatever the page saves since (local-save `partial`).
const savedOf = (id) => [{ type: "user", text: "Earlier question in " + TITLES[id], at: T0 - 120000 }, { type: "done", text: "Earlier answer in " + TITLES[id], at: T0 - 110000 },
  ...(id === "local-r" ? [RUN_R[0]] : id === "local-w" ? [RUN_W[0]] : [])];

async function site({ slowList = 0, slowA = 0 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: 1, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" });
  await ctx.addInitScript(BRIDGE);
  const errors = [], st = { made: false, saved: {}, opens: {} };
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) }).catch(() => {});
      let body = {}; try { body = JSON.parse(req.postData() || "{}"); } catch { body = {}; }
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: proj("local-n") }); }
      if (m === "GET" && u.pathname === "/api/coder/projects") {
        if (slowList) await wait(slowList);
        return j({ projects: ["local-a", "local-b", "local-r", "local-w", ...(st.made ? ["local-n"] : [])].map((id, k) => ({ id, title: TITLES[id], repo: "", where: "local", kind: "folder", folder: FOLDER, computer: "vm", computerId: CID, at: Date.now() - k * 1000 })) });
      }
      const one = /^\/api\/coder\/projects\/(local-[abrwn])(\/.*)?$/.exec(u.pathname);
      if (one) {
        const id = one[1];
        if (!one[2]) {
          st.opens[id] = (st.opens[id] || 0) + 1;
          if (id === "local-a" && slowA && st.opens[id] === 1) await wait(slowA);
          return j({ project: proj(id), events: id === "local-n" ? [] : [...savedOf(id), ...(st.saved[id] || [])], messages: [], queue: [] });
        }
        if (one[2] === "/local-save") { if (Array.isArray(body.events)) st.saved[id] = [...(st.saved[id] || []), ...body.events]; return j({ ok: true, project: proj(id) }); }
        if (one[2] === "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        return j({ error: "lives on", local: true }, 409);
      }
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/push": { decides: true, actions: true },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/permissions": { rules: { allow: [], ask: [], deny: [], dirs: [] } },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (pg) => pg.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { browser, p, errors, st };
}
const row = (id) => '#gfRecents .gf-item[data-chat="' + id + '"]';
const shows = (p) => p.evaluate(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project ? S.project.id : S.phase; });
const onRows = (p) => p.evaluate(() => [...document.querySelectorAll("#gfRecents .gf-item.on")].map((x) => x.dataset.chat));
const turns = (p) => p.evaluate(() => window.__calls.filter((c) => c[1] === "/turn").map((c) => c[2]));
async function sendNew(p, text) {
  await p.waitForSelector("#cdNlForm");
  await p.click("#cdNlOpenFolder");
  await p.waitForSelector("#cdNlOpenFolder.is-on");
  await p.fill("#cdNlIn", text);
  await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => document.body.textContent.includes("Answer in local-n"), null, { timeout: 15000 });
}

test("NR2 New chat clicked while the chat reopened at load is still being opened: the new-chat screen stays, and the message starts a new chat", skip, async () => {
  const { browser, p, errors, st } = await site({ slowA: 2500 });
  try {
    await p.waitForFunction(() => window.CoderView._state.opening === "local-a", null, { timeout: 15000 });
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlForm");
    // (The reopen's answer comes 2.5 seconds after it was asked: it is dropped.)
    await p.waitForTimeout(3200);
    assert.equal(await shows(p), "pick");
    assert.deepEqual(await onRows(p), []);
    assert.equal(st.opens["local-a"], 1);
    // (Not taken in under the new-chat screen either: no chat is held, nothing waits to be sent to it.)
    assert.deepEqual(await p.evaluate(() => { const S = window.CoderView._state; return [S.project ? S.project.id : "", S.opening || "", !!S.sendAfterOpen]; }), ["", "", false]);
    await sendNew(p, "Start something new");
    assert.equal(await shows(p), "local-n");
    assert.deepEqual(await turns(p), ["local-n"], "the message went to the new chat, never to local-a");
    assert.deepEqual(await onRows(p), ["local-n"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NR3 New chat clicked while the chat list itself is still loading: nothing is reopened over it", skip, async () => {
  const { browser, p, errors, st } = await site({ slowList: 1500 });
  try {
    assert.equal(await p.evaluate(() => window.CoderView._state.phase), "loading");
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlForm");
    await p.waitForFunction(() => document.querySelector('#gfRecents .gf-item[data-chat="local-a"]'), null, { timeout: 15000 });
    await p.waitForTimeout(1500);
    assert.equal(await shows(p), "pick");
    assert.equal(st.opens["local-a"] || 0, 0, "the last chat was not even asked for");
    await sendNew(p, "Another new one");
    assert.deepEqual(await turns(p), ["local-n"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NR4 a chat clicked in the sidebar while the reopen is on its way: that chat stays", skip, async () => {
  const { browser, p, errors } = await site({ slowA: 2500 });
  try {
    await p.waitForFunction(() => window.CoderView._state.opening === "local-a", null, { timeout: 15000 });
    await p.click(row("local-b"));
    await p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === "local-b"; }, null, { timeout: 10000 });
    await p.waitForTimeout(3200);
    assert.equal(await shows(p), "local-b");
    assert.deepEqual(await onRows(p), ["local-b"]);
    assert.ok((await p.textContent("#cdLog")).includes("Earlier answer in Docs page"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NR5 after a reload, a running chat shows the working dot and a waiting one the blue dot without being opened; the chat on screen stays; opened later, its steps show once", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === "local-a"; }, null, { timeout: 15000 });
    await p.waitForSelector(row("local-r") + " .gf-dot:not(.is-wait)[data-tip='Coder is working']", { timeout: 10000 });
    await p.waitForSelector(row("local-w") + " .gf-dot.is-wait[data-tip='Waiting for you']", { timeout: 10000 });
    assert.equal(await p.$(row("local-b") + " .gf-dot"), null, "an idle chat has no dot");
    assert.equal(await p.$(row("local-a") + " .gf-dot"), null);
    await p.waitForTimeout(1500);
    assert.equal(await shows(p), "local-a", "the chat on screen did not change");
    assert.deepEqual(await onRows(p), ["local-a"]);
    // (Its steps from before the reload were told before it: no notification again.)
    assert.deepEqual(await p.evaluate(() => window.__notes), []);
    // Opened now: the running turn shows, each step once, and it is still working.
    await p.click(row("local-r"));
    await p.waitForFunction(() => document.querySelector("#cdLog") && document.querySelector("#cdLog").textContent.includes("Fix the cart total"), null, { timeout: 10000 });
    await p.waitForTimeout(1200);
    const log = await p.textContent("#cdLog");
    assert.equal(log.split("Fix the cart total").length - 1, 1, "the turn's message once");
    assert.equal(log.split("Running npm test").length - 1, 1, "the turn's step once");
    assert.equal(await p.evaluate(() => window.CoderView._state.running), true);
    // The waiting chat opened: its card waits inline, once.
    await p.click(row("local-w"));
    await p.waitForSelector('.gf-askc.is-live[data-perm="pw9"]', { timeout: 10000 });
    await p.waitForTimeout(800);
    assert.equal(await p.locator('.gf-askc[data-perm="pw9"]').count(), 1);
    assert.equal((await p.textContent("#cdLog")).split("Make notes.txt").length - 1, 1);
    // (Each running turn is followed by one record only.)
    assert.deepEqual((await p.evaluate(() => window.CoderView.split.held())).sort(), ["local-r", "local-w"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
