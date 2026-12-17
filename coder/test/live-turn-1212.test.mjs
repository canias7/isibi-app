// A REAL LOCAL CHAT'S EVENTS THROUGH THE PAGE (live test 2026-12-12, the desktop app's Local mode with Grok): Coder's words
// before and between its steps, an ask card and its answer, a write, tokens, then done; and a browser turn (coder-chrome.mjs's
// shapes: tool "browser", chrome "navigate" / "get_page_text"). The steps line rule (owner 2026-12-12): a steps line holds
// the steps that run back to back; Coder's words close it and later steps start a new one below them, each live with its own
// timer while it runs and its own grey summary after; the browser's summary is "Used the browser 2 times" with Watch; the
// Browser pane opens by itself when Coder starts using the browser (2026-12-16), not when closed by you in that turn; no
// second Changes card under the answer. LIVE_SHOT=<dir> saves pictures.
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
// The turn comes in chunks, as the runner's /state hands them out; window.__next() lets the next chunk in.
const bridge = () => `(() => { window.__calls = []; window.__onBrowser = null;
  let ev = [], last = null, chunks = [], at = 0;
  const T0 = Date.now();
  const mk = (xs) => xs.map((x) => Object.assign({ at: Date.now() }, x));
  const CSV = [
    [{ type: 'text', text: "I'll read the CSV and write one summary line per row." },
     { type: 'bash', id: 'c1', command: 'cat tour-data.csv', desc: 'Read the CSV', at: T0 },
     { type: 'permission', pid: 'p1', id: 'c1', tool: 'bash', lines: ['cat tour-data.csv'], desc: 'Read the CSV' }],
    [{ type: 'permanswer', pid: 'p1', choice: 'yes' }, { type: 'result', id: 'c1', code: 0, output: 'city,date,venue\\nLisbon,2026-03-01,Coliseu' }, { type: 'tokens', out: 40 },
     { type: 'text', text: 'Three data rows. Writing summary.md with one line each.' },
     { type: 'bash', id: 'w1', tool: 'write', verb: 'Wrote', command: 'summary.md', path: 'summary.md' }],
    [{ type: 'result', id: 'w1', code: 0, output: 'Wrote 3 lines', change: { kind: 'create', add: 3, del: 0, lines: ['+Lisbon', '+Madrid', '+Paris'] } }, { type: 'tokens', out: 80 },
     { type: 'done', text: 'summary.md has one line per data row.' }]];
  const WEB = [
    [{ type: 'bash', id: 'b1', tool: 'browser', chrome: 'navigate', verb: 'Open', command: 'https://example.com' }],
    [{ type: 'result', id: 'b1', code: 0, output: 'Opened' }, { type: 'bash', id: 'b2', tool: 'browser', chrome: 'get_page_text', verb: 'Look', command: 'get_page_text' }],
    [{ type: 'result', id: 'b2', code: 0, output: 'Example Domain' }, { type: 'done', text: 'The heading is Example Domain.' }]];
  window.__next = () => { if (at < chunks.length) ev.push(...mk(chunks[at++])); };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async (q) => { window.__calls.push(['nav', q.action, q.url]); return { ok: true }; }, paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: (f) => { window.__onBrowser = f; return () => {}; },
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path]);
      if (path === '/turn') { last = q.body; at = 0; chunks = /browser/.test(q.body.text) ? WEB : CSV; ev = ev.concat(mk([{ type: 'user', text: q.body.text }])); window.__next(); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') return { status: 200, body: { ok: true } };
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', files: chunks === WEB ? [] : [{ path: 'summary.md', add: 3, del: 0 }], add: chunks === WEB ? 0 : 3, del: 0 } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        return { status: 200, body: { running: !!last && at < chunks.length, events: ev.slice(since), next: ev.length } }; }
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
const shot = async (p, n) => { if (process.env.LIVE_SHOT) await p.screenshot({ path: join(process.env.LIVE_SHOT, n) }); };
const secs = async (p) => Number((/(\d+)s/.exec(await txt(p.locator(".cd-sf-live:not(.cd-thinkline)"))) || [])[1]);

test("LS1 a real-shaped local turn: words, steps line 1, words, steps line 2 (live, its own timer), words; each line its own summary; no second Changes card", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await sendText(p, "Read tour-data.csv and create summary.md with one line per row.");
    // The ask card waits: the step is not drawn on its own row, and nothing else is in its place.
    await p.locator(".cd-perm.is-live").waitFor({ timeout: 15000 });
    assert.equal(await p.locator(".cd-sf-sum").count(), 0);
    await p.evaluate(() => window.__next());
    await p.locator(".cd-sf-live:not(.cd-thinkline)").waitFor({ timeout: 15000 });
    assert.equal(await p.locator(".cd-sf-live:not(.cd-thinkline)").count(), 1, "one live line");
    // Coder's words closed steps line 1 (its summary); the write runs on steps line 2, below the words.
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-sum").all()).map(txt)), ["Ran 1 command ›"]);
    assert.match(await txt(p.locator(".cd-sf-live:not(.cd-thinkline)")), /^Writing summary\.md \d+s ›/);
    const t1 = await secs(p);
    assert.ok(t1 < 1, "steps line 2 has its own timer, from its own first step: " + t1);
    const order = await p.evaluate(() => [...document.querySelectorAll(".cd-log .cd-ai, .cd-sf-sum, .cd-sf-live:not(.cd-thinkline)")].map((n) => n.className.split(" ")[0]));
    assert.deepEqual(order.slice(-4), ["cd-ai", "cd-sf-sum", "cd-ai", "cd-sf-live"]);
    await shot(p, "live-1-running.png");
    await p.evaluate(() => window.__next());
    await p.locator(".cd-ai", { hasText: "one line per data row" }).waitFor({ timeout: 15000 });
    await p.waitForFunction(() => !document.querySelector(".cd-sf-live:not(.cd-thinkline)"), null, { timeout: 15000 });
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-sum").all()).map(txt)), ["Ran 1 command ›", "Created 1 file +3 ›"]);
    const done = await p.evaluate(() => [...document.querySelectorAll(".cd-log .cd-ai, .cd-sf-sum")].map((n) => n.className.split(" ")[0]));
    assert.deepEqual(done.slice(-5), ["cd-ai", "cd-sf-sum", "cd-ai", "cd-sf-sum", "cd-ai"]);
    assert.equal(await p.locator(".cd-perm").count(), 0, "the answered card folded into the line");
    // One files card under the answer; the folder's Changes card is not drawn again under it.
    await p.waitForFunction(() => window.__calls.filter((c) => c[1] === "/git/changes").length >= 1, null, { timeout: 15000 });
    await p.waitForTimeout(400);
    assert.equal(await p.locator(".cd-thread #cdLpr").count(), 0, "no CHANGES card repeating the files card");
    await p.locator(".cd-sf-sum").first().click();
    await p.locator(".cd-sf-sum").nth(1).click();
    await p.waitForFunction(() => document.querySelectorAll(".cd-sf-box").length === 2);
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-rh").all()).map(txt)), ["Read the CSV ›", "Wrote summary.md +3 ›"]);
    await shot(p, "live-2-done.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LS2 a browser turn: one live line, then \"Used the browser 2 times\"; rows \"Opened <url>\" with Watch and \"Read the page text\"; the pane opens by itself while Coder works, keeps the message box's focus, and stays closed once you close it in that turn; Watch opens it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await sendText(p, "Open https://example.com in your browser tool and tell me the heading.");
    await p.locator(".cd-sf-live:not(.cd-thinkline)").waitFor({ timeout: 15000 });
    assert.match(await txt(p.locator(".cd-sf-live:not(.cd-thinkline)")), /^Opening https:\/\/example\.com \d+s ›/);
    const paneShown = () => p.evaluate(() => { const b = document.getElementById("cdBrowser"); return !!b && !b.hidden && b.getClientRects().length > 0; });
    assert.equal(await paneShown(), false);
    // The desktop app says Coder's browser is in use: the pane opens at once, while the step still runs, beside the chat.
    await p.focus("#cdIn");
    await p.evaluate(() => window.__onBrowser && window.__onBrowser({ folder: "/Users/ana/work/calc", url: "https://example.com/", title: "Example Domain", open: true }));
    await p.waitForFunction(() => { const b = document.getElementById("cdBrowser"); return !!b && !b.hidden && b.getClientRects().length > 0; }, null, { timeout: 3000 });
    assert.equal(await p.locator(".cd-sf-live:not(.cd-thinkline)").count(), 1, "open while Coder works, not when it ends");
    assert.equal(await p.inputValue("#cdBrwUrl"), "https://example.com/");
    assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), "cdIn", "the message box keeps its focus");
    await shot(p, "live-3a-pane-opened.png");
    // You close it: Coder's next step in this turn leaves it closed.
    await p.click("#cdBrwClose");
    assert.equal(await paneShown(), false);
    await p.evaluate(() => window.__next());
    await p.waitForFunction(() => /^Reading the page text/.test((document.querySelector(".cd-sf-live:not(.cd-thinkline)") || {}).textContent || ""), null, { timeout: 15000 });
    assert.equal(await p.locator(".cd-sf-live:not(.cd-thinkline)").count(), 1);
    await p.evaluate(() => window.__onBrowser && window.__onBrowser({ folder: "/Users/ana/work/calc", url: "https://example.com/", title: "Example Domain", open: true }));
    // (Another folder's chat using its browser never opens this chat's pane.)
    await p.evaluate(() => window.__onBrowser && window.__onBrowser({ folder: "/Users/ana/work/other", url: "https://other.test/", title: "Other", open: true }));
    await p.waitForTimeout(200);
    assert.equal(await paneShown(), false, "closed by you in this turn: stays closed");
    await p.evaluate(() => window.__next());
    await p.locator(".cd-ai", { hasText: "Example Domain" }).waitFor({ timeout: 15000 });
    await p.waitForFunction(() => !document.querySelector(".cd-sf-live:not(.cd-thinkline)"), null, { timeout: 15000 });
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-sum").all()).map(txt)), ["Used the browser 2 times ›"]);
    await p.locator(".cd-sf-sum").click();
    assert.deepEqual(await Promise.all((await p.locator(".cd-sf-rh").all()).map(txt)), ["Opened https://example.com", "Read the page text ›"]);
    assert.equal(await txt(p.locator(".cd-sf-watch")), "Watch");
    await shot(p, "live-3-browser-done.png");
    assert.equal(await p.locator(".cd-thread #cdLpr").count(), 0);
    await p.locator(".cd-sf-watch").click();
    await p.waitForFunction(() => { const b = document.getElementById("cdBrowser"); return !!b && !b.hidden; }, null, { timeout: 5000 });
    // A new turn: Coder using the browser opens it again (closed first, by you, in the last turn).
    await p.click("#cdBrwClose");
    await sendText(p, "Open https://example.com in your browser tool again.");
    await p.locator(".cd-msg-u, .cd-user, .cd-log *", { hasText: "in your browser tool again." }).first().waitFor({ timeout: 15000 });
    await p.evaluate(() => window.__onBrowser && window.__onBrowser({ folder: "/Users/ana/work/calc", url: "https://example.com/", title: "Example Domain", open: true }));
    await p.waitForFunction(() => { const b = document.getElementById("cdBrowser"); return !!b && !b.hidden && b.getClientRects().length > 0; }, null, { timeout: 3000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LS3 the source: steps go into the open steps line, Coder's words close it; the pane opens by itself unless closed by you in this turn; Coder's browser steps name their tool; no Claude", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  assert.match(js, /if \(!GLOOPY\) return turnAdd\(\[e, i\]\);/);
  assert.match(js, /if \(!GLOOPY && \(e\.type === 'user' \|\| e\.type === 'text' \|\| e\.type === 'done'\)\) closeTurn\(\);/);
  assert.match(js, /if \(m\.open && !S\.desk\.br\.open && S\.desk\.br\.shut !== brTurnKey\(\) && S\.root && S\.root\.isConnected\) \{/);
  assert.match(js, /if \(was && !B\.open\) B\.shut = brTurnKey\(\);/);
  assert.match(readFileSync(new URL("../container/coder-chrome.mjs", import.meta.url), "utf8"), /tool: "browser", chrome: name,/);
  assert.ok(!/Claude|Anthropic/.test(js));
});
