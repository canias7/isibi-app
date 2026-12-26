// ONCE A CHAT WAS OPENED, NOTHING MOVES THE PERSON OUT OF IT BUT THEIR OWN PRESS (2026-12-23). Found by the update test: seconds after
// signing in, the page went back to the chat opened just before. The voice had been told to show its chat before the page was ready, and
// that was done late, over the chat the person had opened meanwhile.
//   ST1  the voice's late "show" is refused, one asked for after the person's last press works; what was typed stays with its chat
//   ST2  the same with an app from before, which doesn't say when it asked
//   ST3  a chat (or New chat) pressed while a new chat is being made stays; the message waits in the new chat's box
//   ST4  a reload comes back to the chat (or the new-chat screen) with everything typed; not for someone else
//   ST5  the desktop app: the voice opening never sends the page anywhere, and a kept chat goes with when it was asked for
// The page in a real browser, the desktop app faked. No model call.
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
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', userId: () => (sessionStorage.getItem('as') || 'u-ana'), signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/notes";
const T0 = Date.now() - 60000;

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
  window.gofartherDesktop = { desk, voice: { onCmd: (cb) => { window.__voice = cb; return () => {}; }, event: async () => true, reply: async (id, v) => { (window.__replies = window.__replies || {})[id] = v; return true; }, settings: async () => ({}) },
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

async function site({ slowMake = 0 } = {}) {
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
      if (m === "POST" && u.pathname === "/api/coder/projects") { await wait(slowMake); st.made = true; return j({ ok: true, project: proj("local-n") }); }
      if (m === "GET" && u.pathname === "/api/coder/projects") {
        return j({ projects: ["local-a", "local-b", "local-r", "local-w", ...(st.made ? ["local-n"] : [])].map((id, k) => ({ id, title: TITLES[id], repo: "", where: "local", kind: "folder", folder: FOLDER, computer: "vm", computerId: CID, at: Date.now() - k * 1000 })) });
      }
      const one = /^\/api\/coder\/projects\/(local-[abrwn])(\/.*)?$/.exec(u.pathname);
      if (one) {
        const id = one[1];
        if (!one[2]) {
          st.opens[id] = (st.opens[id] || 0) + 1;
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


const at = (p, id) => p.waitForFunction((x) => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === x && !!document.querySelector("#cdIn"); }, id, { timeout: 15000 });
let n = 0;
/** The desktop app asks the page something, as the voice does → its answer. */
async function voice(p, op, args) { const id = "t" + ++n; await p.evaluate(([i, o, a]) => window.__voice({ id: i, op: o, args: a }), [id, op, args]); await p.waitForFunction((i) => window.__replies && i in window.__replies, id, { timeout: 10000 }); return p.evaluate((i) => window.__replies[i], id); }
const box = (p) => p.evaluate(() => document.querySelector("#cdIn").value);

test("ST1 a chat the voice asked for before the person opened another one is not shown over it; one asked for after is", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await at(p, "local-a"); const asked = Date.now(); await p.waitForTimeout(30);
    await p.click(row("local-b")); await at(p, "local-b"); await p.fill("#cdIn", "half a sentence");
    assert.equal((await voice(p, "show", { chat: "local-a", at: asked })).ok, true, "answered, so it isn't tried again");
    await p.waitForTimeout(700);
    assert.equal(await shows(p), "local-b"); assert.equal(await box(p), "half a sentence");
    await voice(p, "show", { chat: "local-a", at: Date.now() }); await at(p, "local-a");
    assert.equal(await box(p), "", "the words stay with their chat");
    // (The voice's own move is not the person's: its next one works however old.)
    await voice(p, "show", { chat: "local-b", at: Date.now() - 1 }); await at(p, "local-b"); assert.equal(await box(p), "half a sentence");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("ST2 an app from before, which doesn't say when it asked: a chat just opened stays, and later the voice still works", skip, async () => {
  const { browser, p } = await site();
  try {
    await at(p, "local-a"); await p.click(row("local-b")); await at(p, "local-b");
    await voice(p, "show", { chat: "local-a" }); await p.waitForTimeout(500); assert.equal(await shows(p), "local-b");
    await p.evaluate(() => { window.CoderView._state.navAt = Date.now() - 6000; });
    await voice(p, "show", { chat: "local-a" }); await at(p, "local-a");
  } finally { await browser.close(); }
});

for (const [what, press, there] of [["another chat", row("local-b"), "local-b"], ["New chat", "#cdSideNew", "pick"]]) test("ST3 " + what + " pressed while a new chat is being made stays, and the message runs in the new chat", skip, async () => {
  const { browser, p, errors } = await site({ slowMake: 1500 });
  try {
    await at(p, "local-a"); await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); await p.click("#cdNlOpenFolder"); await p.waitForSelector("#cdNlOpenFolder.is-on");
    await p.fill("#cdNlIn", "Build the thing"); await p.press("#cdNlIn", "Enter"); await p.waitForTimeout(500);
    await p.click(press); await p.waitForSelector(row("local-n"), { timeout: 10000 }); await p.waitForTimeout(1200);
    assert.equal(await shows(p), there); assert.deepEqual(await turns(p), ["local-n"]);
    if (there === "pick") assert.equal(await p.inputValue("#cdNlIn"), ""); else assert.equal(await box(p), "");
    await p.click(row("local-n")); await at(p, "local-n"); await p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Answer in local-n")); assert.equal(await p.locator("#cdLog .cd-user").count(), 1); assert.equal(await box(p), "");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("ST4 the page loaded again comes back to where the person was, with what they had typed in each chat; not for someone else", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await at(p, "local-a"); await p.fill("#cdIn", "for the newest"); await p.click(row("local-b")); await at(p, "local-b"); await p.fill("#cdIn", "for the docs");
    await p.reload({ waitUntil: "domcontentloaded" }); await at(p, "local-b"); assert.equal(await box(p), "for the docs");
    await p.click(row("local-a")); await at(p, "local-a"); assert.equal(await box(p), "for the newest");
    await p.fill("#cdIn", ""); await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); await p.fill("#cdNlIn", "a new idea");
    await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector("#cdNlForm", { timeout: 15000 }); await p.waitForTimeout(800);
    assert.equal(await shows(p), "pick"); assert.equal(await p.inputValue("#cdNlIn"), "a new idea");
    await p.click(row("local-b")); await at(p, "local-b"); await p.fill("#cdIn", "mine alone");
    await p.evaluate(() => sessionStorage.setItem("as", "u-ben")); await p.reload({ waitUntil: "domcontentloaded" });
    await at(p, "local-a"); assert.equal(await box(p), ""); await p.click(row("local-b")); await at(p, "local-b"); assert.equal(await box(p), "");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("ST5 the desktop app: the voice opening never sends the page to a chat, and a kept chat keeps the time it was asked for", async () => {
  const CW = require("../desktop/coder-window.js"), MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
  const said = []; let live = false; const f = CW.makeChatFollow({ live: () => live, show: async (chat, when) => { said.push([chat, when]); return { ok: true, moved: true }; } });
  await f.follow("chat-a", 1000); live = true; await f.ready(); await f.ready(); assert.deepEqual(said, [["chat-a", 1000]], "asked once, with its own time");
  // (voiceSetTarget itself, with stand-ins: what it asks the page to show.)
  const i = MAIN.indexOf("async function voiceSetTarget("), src = MAIN.slice(i, MAIN.indexOf("\n}\n", i) + 2), shown = [];
  const set = new Function("shown", "let voiceTarget = { chat: '' }, voiceChats = [{ chat: 'chat-a', title: 'A' }, { chat: 'chat-b', title: 'B' }], voiceOpen = true, voiceAlertNow = ''; const ok = async () => null, voiceRecent = ok, voicePage = { ask: ok }, voiceFollow = { follow: async (c, when) => { shown.push([c, when]); } }, VL = { cleanTitle: (t) => t, historyItems: () => [], switchUpdate: () => null, RECENT_MAX: 9 }, voiceReports = { setTarget() {}, take: () => [], size: () => 0 }, lastFolder = () => '', voicePickView = (x) => x, voicePickFor = ok, voiceAlert = () => null, voiceContext = () => '', voiceTerms = () => [], voicePlace = () => 'screen', toVoice = () => {}, voiceWithChats = () => false; " + src + "; return voiceSetTarget;")(shown);
  const show = MAIN.slice(MAIN.indexOf("function voiceShow() {")), opts = /voiceSetTarget\(voiceOpenChat[^\n]*?: ""(, (\{[^}]*\}))?\)\)\.catch/.exec(show);
  await set("chat-a", opts[2] ? new Function("return " + opts[2])() : {}); assert.deepEqual(shown, [], "the voice opening");
  await set("chat-b", { at: 5 }); assert.deepEqual(shown, [["chat-b", 5]], "the person asking the voice for another chat still works");
});
