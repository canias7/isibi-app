// ASKS AS A WINDOW IN THE MIDDLE (owner-approved 2026-12-12), IN THE CHAT SINCE 2026-12-15 (inlinecard-1215): every permission
// ask shows as the same card, just above its chat's message box, with nothing over the rest of the app; Enter = Yes, Esc = No
// (or the No box on a file edit); once answered nothing of it stays in the chat and the step shows; a reload draws no card; a
// notification is sent.   PERMMODAL_SHOT=<dir> saves screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const NOTIF = `(() => { window.__notes = []; class N { constructor(t, o) { window.__notes.push({ title: t, body: (o && o.body) || '', tag: (o && o.tag) || '' }); this.onclick = null; window.__lastNote = this; } close() {} }
  N.permission = 'granted'; N.requestPermission = async () => 'granted'; window.Notification = N; })();`;
const SHOT = process.env.PERMMODAL_SHOT || "";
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
    if (stage === 0) {
      push(...window.__EV);
      stage = 2; return; }
    if (stage === 2 && ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1.choice, comment: ans.p1.comment }); if (window.__AFTER) push(...window.__AFTER(ans.p1)); stage = 3; }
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
        return { status: 200, body: { running: stage >= 2 && stage < (window.__END ? 3 : 9), events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, EVS, W = 1280, H = 800, extra = "") {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" });
  await ctx.addInitScript(NOTIF);
  if (extra) await ctx.addInitScript(extra);
  await ctx.addInitScript(bridge());
  await ctx.addInitScript('window.__EV = ' + JSON.stringify(EVS) + ';');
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
const W = "Your Tools page says to ask before Coder uses ";
const BASH = [{ type: "bash", id: "c1", tool: "bash", verb: "Run", command: "npm test" }, { type: "permission", pid: "p1", id: "c1", tool: "bash", lines: ["npm test"], desc: "Run the tests", why: W + "Bash." }];
const EDIT = [{ type: "bash", id: "c1", tool: "edit", verb: "Edit", command: "src/cart.js" }, { type: "permission", pid: "p1", id: "c1", tool: "edit", path: FOLDER + "/src/cart.js", change: { kind: "update", lines: ["-  return a + b;", "+  return Number(a) + Number(b);"], add: 1, del: 1 }, why: W + "Edit." }];
const AFTER_RAN = "window.__AFTER = (a) => a.choice === 'no' ? [{ type: 'result', id: 'c1', ran: false, code: 1, output: 'Not run: you said no' }, { type: 'done', text: 'OK, I did not run it.' }] : [{ type: 'result', id: 'c1', code: 0, output: '3 passing' }, { type: 'done', text: 'All 3 tests pass.' }]; window.__END = true;";

let chromium0 = chromium;
async function open(EVS, extra = AFTER_RAN, W = 1280, H = 800) {
  const browser = await chromium0.launch();
  const s = await site(browser, EVS, W, H, extra);
  await s.p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  return { ...s, browser };
}

// (2026-12-15, inlinecard-1215: the ask is no longer a window over the app. It waits in its chat, just above the message box,
// with nothing over the sidebar or the rest of the app: PM1, PM2 and PM6 hold that now. The rest is as before.)
test("PM1 the ask waits in its chat just above the message box: no window, no backdrop, no blur; the same card", skip, async () => {
  const { p, browser, errors } = await open(BASH);
  try {
    await sendText(p, "Run the tests");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
    await p.waitForTimeout(300);
    const g = await p.evaluate(() => {
      const m = document.querySelector(".cd-permin"), cs = getComputedStyle(m), form = document.querySelector("#cdForm");
      return { pos: cs.position, blur: cs.backdropFilter || cs.webkitBackdropFilter || "none", inWrap: !!m.closest(".cd-composewrap"), nextIsForm: m.nextElementSibling === form,
        above: m.getBoundingClientRect().bottom <= form.getBoundingClientRect().top + 1, inLog: !!document.querySelector("#cdLog .cd-perm"), txt: m.textContent, n: document.querySelectorAll(".cd-permin").length,
        dialog: !!m.querySelector("[aria-modal]") || m.getAttribute("role") === "dialog", w: m.getBoundingClientRect().width, W: innerWidth };
    });
    assert.notEqual(g.pos, "fixed"); assert.equal(g.blur, "none");
    assert.ok(g.inWrap && g.nextIsForm && g.above, JSON.stringify(g));
    assert.equal(g.inLog, false); assert.equal(g.n, 1); assert.equal(g.dialog, false); assert.ok(g.w < g.W - 200, "not the whole window's width");
    assert.match(g.txt, /npm test/); assert.match(g.txt, /Waiting for your approval/);
    assert.equal(await p.evaluate(() => document.documentElement.classList.contains("cd-has-permmodal")), false);
    if (SHOT) await p.screenshot({ path: SHOT + "/1-command-ask.png" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PM2 the rest of the app takes clicks and focus while the ask waits; Enter on the ask says Yes; nothing stays in the chat; the step shows", skip, async () => {
  const { p, browser } = await open(BASH);
  try {
    await sendText(p, "Run the tests");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
    const hit = await p.evaluate(() => { const i = document.querySelector("#cdIn").getBoundingClientRect(); const el = document.elementFromPoint(i.left + 10, i.top + 10); return !!(el && el.closest("#cdForm")); });
    assert.ok(hit, "the composer is not covered");
    const side = await p.evaluate(() => { const r = document.querySelector('.gf-item[data-chat="local-hk1"]').getBoundingClientRect(); const el = document.elementFromPoint(r.left + 20, r.top + r.height / 2); return !!(el && el.closest(".gf-item")); });
    assert.ok(side, "the sidebar is not covered");
    await p.evaluate(() => document.querySelector("#cdIn").focus());
    assert.ok(await p.evaluate(() => document.activeElement && document.activeElement.id === "cdIn"), "focus stays where it was put: no trap");
    await p.locator(".cd-permin .cd-perm.is-live").focus();
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    const a = await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2]);
    assert.equal(a.choice, "yes");
    await p.waitForSelector("text=All 3 tests pass.", { timeout: 10000 });
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => ({ modal: document.querySelectorAll(".cd-permin").length, cards: document.querySelectorAll(".cd-perm[data-perm]").length, txt: document.querySelector("#gfApp, body").innerText }));
    assert.equal(after.modal, 0); assert.equal(after.cards, 0);
    assert.doesNotMatch(after.txt, /Allowed once|Waiting for your approval/);
    assert.match(after.txt, /Ran/);
    if (SHOT) await p.screenshot({ path: SHOT + "/4-after-answer-steps.png" });
  } finally { await browser.close(); }
});

test("PM3 Esc opens the No box in the window and Esc again says No; on a file edit the No box opens in the window and Esc in it just says No", skip, async () => {
  {
    const { p, browser } = await open(BASH);
    try {
      await sendText(p, "Run the tests");
      await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
      await p.keyboard.press("Escape");
      // (Esc opens the No box, as on the card before; Esc in it just says No.)
      await p.waitForSelector(".cd-permin [data-perm-tell]", { timeout: 5000 });
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
      assert.equal(await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2].choice), "no");
      await p.waitForSelector("text=OK, I did not run it.", { timeout: 10000 });
      assert.equal(await p.evaluate(() => document.querySelectorAll(".cd-permin, .cd-perm[data-perm]").length), 0);
    } finally { await browser.close(); }
  }
  const { p, browser } = await open(EDIT);
  try {
    await sendText(p, "Fix the total");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
    await p.waitForTimeout(200);
    if (SHOT) { await p.click(".cd-permin [data-perm-open]").catch(() => {}); await p.waitForTimeout(200); await p.screenshot({ path: SHOT + "/2-edit-ask-diff.png" }); }
    await p.click('.cd-permin [data-perm-choice="no"]');
    await p.waitForSelector(".cd-permin [data-perm-tell]", { timeout: 5000 });
    assert.ok(await p.evaluate(() => document.activeElement && document.activeElement.matches("[data-perm-tell]")));
    await p.keyboard.type("Use parseFloat instead");
    if (SHOT) await p.screenshot({ path: SHOT + "/3-no-text-box.png" });
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    const a = await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2]);
    assert.equal(a.choice, "no"); assert.match(String(a.comment || ""), /parseFloat/);
    await p.waitForFunction(() => !document.querySelector(".cd-permin"), null, { timeout: 10000 });
  } finally { await browser.close(); }
});

test("PM4 a saved chat with answered asks draws no card after a reload", skip, async () => {
  const { p, browser } = await open([]);
  try {
    const n = await p.evaluate(() => document.querySelectorAll(".cd-perm[data-perm], .cd-permin").length);
    assert.equal(n, 0);
  } finally { await browser.close(); }
  const src = readFileSync(PUB + "coder.js", "utf8");
  assert.match(src, /if \(!\/\^<div class="cd-perm\[\^"\]\*\\bis-live\\b\/\.test\(h\)\) return '';/, "an answered card draws nothing");
});

test("PM5 a notification is sent when an ask comes and the window is not in front", skip, async () => {
  const { p, browser } = await open(BASH, AFTER_RAN + " document.hasFocus = () => false;");
  try {
    await sendText(p, "Run the tests");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
    await p.waitForFunction(() => window.__notes.length > 0, null, { timeout: 10000 });
    const notes = await p.evaluate(() => window.__notes);
    assert.match(notes[0].title, /^Coder needs your approval/);
    assert.equal(notes[0].body, "Run npm test");
    assert.equal(notes[0].tag, "local-hk1");
    if (SHOT) writeFileSync(SHOT + "/5-notification-log.json", JSON.stringify(notes, null, 2));
  } finally { await browser.close(); }
});

test("PM6 the page: Gloopy keeps its cards; the CSS has no backdrop, cover or blur; no focus trap is left", () => {
  const js = readFileSync(PUB + "coder.js", "utf8"), css = readFileSync(PUB + "coder.css", "utf8");
  assert.match(js, /if \(GLOOPY \|\| !h\) return h;/);
  assert.doesNotMatch(css, /cd-permmodal/);
  assert.doesNotMatch(css, /\.cd-permin[^{]*\{[^}]*(position: fixed|backdrop-filter|blur\()/);
  // (No box at all since 2026-12-16, floatcards-1216: the ask floats above the message box, in light and dark.)
  assert.doesNotMatch(css, /\.cd-permin > \.cd-perm \{ background: #30302e/);
  assert.doesNotMatch(js, /permTrap|permModalSettle|cd-has-permmodal|cd-permmodal/);
  assert.doesNotMatch(js.slice(js.indexOf("THE ASK WAITS IN ITS CHAT"), js.indexOf("function permCardHTML")), /Claude/);
});
