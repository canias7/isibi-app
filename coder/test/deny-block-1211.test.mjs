// THE FILE ASK AS A BLOCK (owner-approved 2026-12-11, mockup 33b option 6b): line 1 "Create notes.txt · +1 line Show changes",
// line 2 a short plain question in place of the long path, line 3 the buttons (pending) or "Denied. “<words>”" with a red ✕ in
// the icon column. A denied file step leaves no "not run" row of its own. And the sidebar's Recents fill down to the profile row.
//   DENY_SHOT=<file> saves a 1280x800 screenshot of a chat with a denied ask and a pending one.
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
const FOLDER = "/Users/ana/work/shop-front";
// (The stand-in runner: the first turn asks to create notes.txt; the owner says No with words; the step comes back not run;
// then Coder asks to create hello.txt, which waits.)
const bridge = () => `(() => { window.__calls = [];
  let ev = [], last = null, stage = 0, ans = {}, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const card = (pid, id, name) => ({ type: 'permission', pid, id, tool: 'write', path: '${FOLDER}/' + name, change: { kind: 'create', lines: ['+hello'], add: 1, del: 0 }, why: '' });
  const step = () => {
    if (stage === 0) { push({ type: 'text', text: 'I will create notes.txt with that line.' }, { type: 'bash', id: 'w1', tool: 'write', verb: 'Write', command: 'notes.txt' }, card('p1', 'w1', 'notes.txt')); stage = 1; }
    else if (stage === 1 && ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1.choice, comment: ans.p1.comment || '' }, { type: 'result', id: 'w1', code: -1, ran: false, output: 'Not run: you said no.' }, { type: 'bash', id: 'w2', tool: 'write', verb: 'Write', command: 'hello.txt' }, card('p2', 'w2', 'hello.txt')); stage = 2; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop-front', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; ev = []; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: true, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-ed1", name: "shop-front", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, W = 1280, H = 800) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-ed1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-ed1", title: "Fix the cart", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 30 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Looked." }], queue: [] },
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
  await p.click('.gf-item[data-chat="local-ed1"]');
  await p.waitForSelector("#cdPlanSw");
  return { p, errors };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };

async function deniedChat(browser, W, H) {
  const s = await site(browser, W, H);
  await sendText(s.p, "Create notes.txt with the line hello.");
  await s.p.locator('.cd-pl.is-live[data-perm="p1"]').waitFor({ timeout: 15000 });
  await s.p.click('.cd-pl.is-live [data-perm-choice="no"]');
  await s.p.locator("[data-perm-tell]").fill("Name it hello.txt instead");
  await s.p.keyboard.press("Enter");
  await s.p.locator('.cd-pl.is-live[data-perm="p2"]').waitFor({ timeout: 15000 });
  await s.p.waitForSelector('.cd-pl.is-done[data-perm="p1"] .cd-pl-denied');
  return s;
}

test("DB1 a denied file ask: three lines, Show changes on line 1, the question stays, “Denied.” with the words; no not-run row", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await deniedChat(browser);
    const d = p.locator('.cd-pl[data-perm="p1"]');
    assert.match(await d.locator(".cd-pl-t").innerText(), /^Create notes\.txt\s*·\s*\+1 line\s*Show changes$/);
    assert.equal(await d.locator(".cd-pl-t b").getAttribute("title"), FOLDER + "/notes.txt");
    assert.equal(await d.locator(".cd-pl-q").innerText(), "Make this file in this chat's folder?");
    assert.equal((await d.locator(".cd-pl-denied").innerText()).replace(/\s+/g, " ").trim(), "✕ Denied. “Name it hello.txt instead”");
    assert.equal(await d.locator(".cd-pl-denied b").innerText(), "Denied.");
    assert.equal(await d.locator("[data-deny-more]").isVisible(), false, "short words: no Show more");
    // The ✕ stands in the icon column, under the pencil.
    const [ic, x] = await Promise.all([d.locator(".cd-pl-ic").boundingBox(), d.locator(".cd-pl-x").boundingBox()]);
    assert.ok(Math.abs(ic.x + ic.width / 2 - (x.x + x.width / 2)) <= 1.5, "the ✕ is centred in the icon column");
    // Rows 8px apart; blocks 26px apart; borders dark while waiting, light once answered.
    const g = await d.evaluate((el) => getComputedStyle(el.querySelector(".cd-pl-main")).rowGap);
    assert.equal(g, "8px");
    const [b1, b2] = await Promise.all([d.boundingBox(), p.locator('.cd-pl[data-perm="p2"]').boundingBox()]);
    assert.ok(Math.abs(b2.y - (b1.y + b1.height) - 26) <= 1, "26px between the blocks: " + (b2.y - b1.y - b1.height) + " " + await p.evaluate(() => [...document.querySelector('.cd-pl[data-perm="p1"]').parentElement.children].map((c) => c.className + ":" + Math.round(c.getBoundingClientRect().height)).join(" | ")));
    assert.equal(await d.evaluate((el) => getComputedStyle(el).borderLeftColor), "rgb(221, 221, 221)");
    assert.equal(await p.locator('.cd-pl[data-perm="p2"]').evaluate((el) => getComputedStyle(el).borderLeftColor), "rgb(34, 34, 34)");
    // No separate "Write notes.txt ✕ not run" row after the denial.
    assert.equal(await p.locator(".cd-st-notrun").count(), 0);
    assert.doesNotMatch(await p.locator("#cdLog, .cd-log, main").first().innerText(), /not run|you said no/i);
    // The pending one: question, Yes, No-and-tell, waiting.
    const w = p.locator('.cd-pl.is-live[data-perm="p2"]');
    assert.equal(await w.locator(".cd-pl-q").innerText(), "Make this file in this chat's folder?");
    assert.match(await w.locator(".cd-pl-wait").innerText(), /^Waiting for your approval$/);
    if (process.env.DENY_SHOT) await p.screenshot({ path: process.env.DENY_SHOT });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DB2 the sidebar: Recents scrolls down to the profile row at 1280x800 and 960x600", skip, async () => {
  for (const [W, H] of [[1280, 800], [960, 600]]) {
    const browser = await chromium.launch();
    try {
      const { p } = await site(browser, W, H);
      const gap = await p.evaluate(() => {
        const item = document.querySelector('.gf-item[data-chat="local-ed1"]');
        let list = item; while (list && !(list.scrollHeight > list.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(list).overflowY))) list = list.parentElement;
        const prof = document.querySelector(".gf-me");
        if (!list || !prof) return { list: !!list, prof: !!prof };
        return { gap: Math.round(prof.getBoundingClientRect().top - list.getBoundingClientRect().bottom) };
      });
      assert.ok(typeof gap.gap === "number", "found the list and the profile row at " + W + "x" + H + ": " + JSON.stringify(gap));
      assert.ok(gap.gap >= 0 && gap.gap <= 24, "Recents ends just above the profile row at " + W + "x" + H + " (gap " + gap.gap + "px)");
    } finally { await browser.close(); }
  }
});

test("DB3 the page: the file ask's question replaces the path; a denied step's not-run row is skipped", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(js.includes("function deniedByYou(e, r)"));
  assert.ok(js.includes("Make this file in this chat\\'s folder?"));
  assert.ok(!/Claude|Anthropic/.test(js));
});
