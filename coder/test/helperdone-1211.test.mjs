// A FINISHED HELPER IN THE CHAT (2026-12-11, mockup 39): closed, summary open, one step open. HELPER_SHOT=<dir> saves the three states.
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
    if (stage === 0) { const t0 = Date.now() - 13000;
      const long = Array.from({ length: 12 }, (_, k) => 'line ' + (k + 1)).join('\\n');
      push({ type: 'bash', id: 'a1', tool: 'agent', verb: 'Started an agent', command: 'Find calculator files' },
        { type: 'agent', id: 'a1', agentId: 'agent-1', name: 'calc', agentType: 'Explore', description: 'Find calculator files', status: 'running', toolUses: 0, startedAt: t0 },
        { type: 'bash', id: 'agent-1-c1', parent: 'a1', desc: 'Listed the files', command: '“calc” · ls -la' },
        { type: 'result', id: 'agent-1-c1', parent: 'a1', code: 0, output: 'README.md\\nnotes.md' },
        { type: 'bash', id: 'agent-1-c2', parent: 'a1', desc: 'Searched for calculator', command: '“calc” · grep -rn calculator .' },
        { type: 'result', id: 'agent-1-c2', parent: 'a1', code: 0, output: long },
        { type: 'bash', id: 'agent-1-c3', parent: 'a1', desc: 'Printed the date', command: '“calc” · date' },
        { type: 'result', id: 'agent-1-c3', parent: 'a1', code: 0, output: 'Fri Dec 11' },
        { type: 'bash', id: 'agent-1-c4', parent: 'a1', tool: 'read', verb: 'Read', file: 'README.md', command: '“calc” · README.md' },
        { type: 'result', id: 'agent-1-c4', parent: 'a1', code: 0, output: '# Calc' },
        { type: 'agent', id: 'a1', agentId: 'agent-1', status: 'done', toolUses: 4, ms: 13000 },
        { type: 'result', id: 'a1', code: 0, output: 'Found README.md.' },
        { type: 'done', text: 'The helper found README.md.' });
      stage = 1; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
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
        return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, W = 1280, H = 800) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  // (Verbose since 2026-12-30: in the Normal view a helper is a step of the tool line, tool-line-page.test.mjs; this box is what Verbose shows.)
  await ctx.addInitScript('try { localStorage.setItem("cd.tview", "verbose"); } catch (e) { /* none */ }');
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



async function doneChat(browser) {
  const s = await site(browser);
  await sendText(s.p, "Find the calculator files with a helper.");
  try { await s.p.locator(".cd-hd .cd-hd-sum").waitFor({ timeout: 15000 }); } catch (er) { console.log("LOG:", await s.p.locator(".cd-log").innerText().catch(() => "?"), s.errors); throw er; }
  await s.p.click(".cd-hd-sum"); await s.p.locator(".cd-hd-box").waitFor({ state: "detached" }); // (Verbose has it open)
  return s;
}
const openSum = async (p) => { await p.click(".cd-hd-sum"); for (let k = await p.locator(".cd-hd-row.is-open").count(); k > 0; k--) await p.locator(".cd-hd-row.is-open .cd-hd-rh").first().click(); };
const shot = async (p, n) => { if (process.env.HELPER_SHOT) await p.screenshot({ path: join(process.env.HELPER_SHOT, n) }); };

test("HD1 closed: Helper, the task, the time, View transcript; the summary counts by kind; no steps, no green, no check", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await doneChat(browser);
    const t = (await p.locator(".cd-hd .cd-hl").innerText()).replace(/\s+/g, " ").trim();
    assert.match(t, /^◇ ?Helper ?Find calculator files ?· 13s ?View transcript$/);
    assert.doesNotMatch(t, /✓|step|running/);
    assert.equal(await p.locator(".cd-hl-ok").count(), 0);
    assert.equal((await p.locator(".cd-hd .cd-hd-sum").innerText()).replace(/\s+/g, " ").trim(), "Ran 3 commands, read 1 file ›");
    assert.equal(await p.locator(".cd-hd-box").count(), 0);
    assert.equal(await p.locator(".cd-hl-kids").count(), 0, "no step rows under a finished helper");
    assert.equal(await p.locator(".cd-hd .cd-hl-v").evaluate((el) => getComputedStyle(el).textDecorationLine), "none");
    const [h, sm] = await Promise.all([p.locator(".cd-hd .cd-hl").boundingBox(), p.locator(".cd-hd-sum").boundingBox()]);
    assert.ok(sm.x - h.x >= 18 && sm.x - h.x <= 26, "summary indented ~22px: " + (sm.x - h.x));
    const greens = await p.evaluate(() => [...document.querySelectorAll(".cd-hd *")].filter((n) => /rgb\(22, 163, 74\)/.test(getComputedStyle(n).color)).length);
    assert.equal(greens, 0);
    await shot(p, "helperdone-1-closed.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HD2 the summary opens its steps, floating (no box, no lines between since 2026-12-16), each a grey label with a chevron", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await doneChat(browser);
    await openSum(p);
    await p.locator(".cd-hd-box").waitFor();
    assert.match(await p.locator(".cd-hd-sum").innerText(), /⌄$/);
    const st = await p.locator(".cd-hd-box").evaluate((el) => { const c = getComputedStyle(el); return [c.borderTopWidth, c.borderTopColor, c.borderTopLeftRadius, c.backgroundColor]; });
    assert.deepEqual(st.filter((x, k) => k !== 1), ["0px", "0px", "rgba(0, 0, 0, 0)"], "floating (floatcards-1216)");
    assert.deepEqual((await p.locator(".cd-hd-rh").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim()), ["Listed the files ›", "Searched for calculator ›", "Printed the date ›", "Read README.md ›"]);
    assert.equal(await p.locator(".cd-hd-row").nth(1).evaluate((el) => getComputedStyle(el).borderTopWidth), "0px");
    await shot(p, "helperdone-2-summary.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HD3 a row opens: dark label with ⌄, $ command and output in a soft grey box, no border; long output whole", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await doneChat(browser);
    await openSum(p);
    await p.locator(".cd-hd-rh").first().click();
    const out = p.locator(".cd-hd-row.is-open .cd-hd-out");
    await out.waitFor();
    assert.match((await p.locator(".cd-hd-row.is-open .cd-hd-rh").innerText()).trim(), /^Listed the files ⌄$/);
    assert.equal((await out.innerText()).trim(), "$ ls -la\nREADME.md\nnotes.md");
    const st = await out.evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.borderTopStyle, c.borderTopLeftRadius, c.fontSize, c.fontFamily]; });
    assert.equal(st[0], "rgb(242, 242, 242)"); assert.equal(st[1], "none"); assert.equal(st[2], "6px"); assert.equal(st[3], "12px"); assert.match(st[4], /Mono|monospace/);
    const [lr, dr] = await Promise.all([p.locator(".cd-hd-row.is-open .cd-hd-rh").evaluate((el) => getComputedStyle(el).color), p.locator(".cd-hd-row:not(.is-open) .cd-hd-rh").first().evaluate((el) => getComputedStyle(el).color)]);
    assert.notEqual(lr, dr, "open label is darker");
    await shot(p, "helperdone-3-step.png");
    await p.locator(".cd-hd-rh").nth(1).click();
    // (Verbose shows a long output whole.)
    assert.match(await p.locator(".cd-hd-row.is-open").nth(1).innerText(), /line 12/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HD4 the page: no Claude in it", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.ok(js.includes("function helperDoneHTML("));
  assert.ok(!/Claude|Anthropic/.test(js));
});
