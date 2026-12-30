// A HELPER IN THE CHAT (owner-approved 2026-12-11, mockup 38): "◇ Helper <task> · N steps · Ns" with View transcript on the
// right; its steps and asks indented under it with a thin line; its ask in the file ask's three lines (">_ Run <short> Show
// command", "Let the helper search the code?", Yes and No-and-tell, "Waiting for your approval"), no "From helper" label and
// no Tools-page sentence; Show command opens the whole command and becomes Hide command; "Ran a command" opens "$ command"
// and its output.   HELPER_SHOT=<dir> saves collapsed.png and expanded.png (1280x800).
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
    if (stage === 0) { const t0 = Date.now() - 6000;
      push({ type: 'bash', id: 'a1', tool: 'agent', verb: 'Started an agent', command: 'Find calculator files' },
        { type: 'agent', id: 'a1', agentId: 'agent-1', name: 'calc', agentType: 'Explore', description: 'Find calculator files', status: 'running', toolUses: 2, startedAt: t0 },
        { type: 'bash', id: 'agent-1-c1', parent: 'a1', command: '\u201ccalc\u201d \u00b7 ls -la src/' },
        { type: 'result', id: 'agent-1-c1', parent: 'a1', code: 0, output: 'calculator.js  main.js  utils.js' },
        { type: 'permission', pid: 'p1', id: 'agent-1-c2', parent: 'a1', tool: 'bash', agent: 'calc', lines: ["rg -n -i 'calculat|math|add' --type js --glob '!node_modules' src/ lib/"], why: 'Its agent \u201ccalc\u201d: Your Tools page says to ask before Coder uses Bash.' });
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
        return { status: 200, body: { running: true, events: ev.slice(since), next: ev.length } }; }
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


async function helperChat(browser) {
  const s = await site(browser);
  await s.p.fill("#cdIn", "Plan how to add a subtract function to a calculator file.");
  await s.p.press("#cdIn", "Enter");
  // (2026-12-15, inlinecard-1215: the helper's ask waits in the chat just above the message box, as every ask does.)
  await s.p.locator('.cd-composewrap > .cd-permin .cd-pl.is-live[data-perm="p1"]').waitFor({ timeout: 15000 });
  return s;
}

test("HK1 the header: Helper, the task, N steps, the time, View transcript on the right", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await helperChat(browser);
    const t = (await p.locator(".cd-hl").innerText()).replace(/\s+/g, " ").trim();
    assert.match(t, /^◇ ?Helper ?Find calculator files ?· 2 steps · \d+s ?View transcript$/);
    assert.doesNotMatch(t, /tool use|running/);
    const [row, v] = await Promise.all([p.locator(".cd-hl").boundingBox(), p.locator(".cd-hl-v").boundingBox()]);
    assert.ok(Math.abs(row.x + row.width - (v.x + v.width)) <= 2, "View transcript sits on the right");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HK2 the steps sit under the header (the ask waits above the message box, 2026-12-15), indented, with a thin line on the left", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await helperChat(browser);
    const box = p.locator(".cd-hl-kids");
    assert.equal(await box.count(), 1, "one box for the helper's steps and ask");
    assert.equal(await box.locator(".cd-fold1").count(), 1);
    // (2026-12-15, inlinecard-1215: the ask waits above the message box, not among the helper's steps.)
    assert.equal(await box.locator(".cd-pl").count(), 0);
    assert.equal(await p.locator(".cd-composewrap > .cd-permin .cd-pl").count(), 1);
    const [h, k] = await Promise.all([p.locator(".cd-hl").boundingBox(), box.boundingBox()]);
    assert.ok(k.x >= h.x + 4 && k.x <= h.x + 24, "indented: " + h.x + " " + k.x);
    const bl = await box.evaluate((el) => [getComputedStyle(el).borderLeftWidth, getComputedStyle(el).borderLeftStyle]);
    assert.deepEqual(bl, ["1px", "solid"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HK3 the ask: three lines, a short question, Yes and No-and-tell, no From helper, no Tools page sentence", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await helperChat(browser);
    const d = p.locator('.cd-pl[data-perm="p1"]');
    assert.match((await d.locator(".cd-pl-t").innerText()).replace(/\s+/g, " ").trim(), /^Run rg -n -i .{0,40}…\s*Show command$/);
    assert.equal(await d.locator(".cd-pl-q").innerText(), "Let the helper search the code?");
    assert.deepEqual((await d.locator("[data-perm-choice]").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim()), ["Yes ↵", "No, and tell Coder what to do differently esc"]);
    assert.equal(await d.locator(".cd-pl-wait").innerText(), "Waiting for your approval");
    assert.equal(await p.locator(".cd-perm-from").count(), 0);
    // No "Started an agent …" row under the helper's box: its header says it runs.
    assert.equal(await p.locator(".cd-boot-step").count(), 0);
    assert.doesNotMatch(await p.locator(".cd-log").innerText(), /Started an agent/);
    assert.doesNotMatch(await d.innerText(), /Tools page|From helper|Its agent/);
    // No asks for words: the box opens for them.
    await d.locator('[data-perm-choice="no"]').click();
    await p.locator('[data-perm-tell="p1"]').waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HK4 Show command opens the whole command in a grey mono box and becomes Hide command; Ran a command opens $ command and its output", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await helperChat(browser);
    if (process.env.HELPER_SHOT) await p.screenshot({ path: join(process.env.HELPER_SHOT, "collapsed.png") });
    const d = p.locator('.cd-pl[data-perm="p1"]');
    await d.locator(".cd-pl-tog").click();
    await p.locator('.cd-pl[data-perm="p1"] .cd-pl-more pre').waitFor();
    assert.equal(await p.locator('.cd-pl[data-perm="p1"] .cd-pl-tog').innerText(), "Hide command");
    const pre = p.locator('.cd-pl[data-perm="p1"] .cd-pl-more pre');
    assert.match(await pre.innerText(), /--glob '!node_modules' src\/ lib\//);
    // On a busy machine the style sheet can land a moment after the box (the deploy of 2026-12-11): wait for it.
    await p.waitForFunction(() => { const el = document.querySelector('.cd-pl[data-perm="p1"] .cd-pl-more pre'); return el && getComputedStyle(el).fontFamily !== ""; }, null, { timeout: 10000 }).catch(() => {});
    const st = await pre.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).fontFamily]);
    assert.notEqual(st[0], "rgba(0, 0, 0, 0)"); assert.match(st[1], /Mono|monospace/);
    // The grey box first, then the question, then the buttons.
    const ys = await p.evaluate(() => [".cd-pl-more pre", ".cd-pl-q", ".cd-pl-opts"].map((q) => document.querySelector('.cd-pl[data-perm="p1"] ' + q).getBoundingClientRect().top));
    assert.ok(ys[0] < ys[1] && ys[1] < ys[2], "box, question, buttons: " + ys);
    const tog = await p.locator('.cd-pl[data-perm="p1"] .cd-pl-tog').evaluate((el) => getComputedStyle(el).textDecorationLine);
    assert.equal(tog, "underline");
    // (2026-12-12, permmodal-1212: the app behind the ask's window takes no click; the step is opened by its own handler.)
    // (Verbose has it open.)
    const ran = p.locator(".cd-hl-kids .cd-hl-ran");
    await ran.waitFor();
    assert.match(await ran.innerText(), /^\$ ls -la src\/\s+calculator\.js {2}main\.js {2}utils\.js$/);
    assert.notEqual(await ran.evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
    if (process.env.HELPER_SHOT) await p.screenshot({ path: join(process.env.HELPER_SHOT, "expanded.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("HK5 the page and the runner: a helper's card carries its line's id; no Claude in the page", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const ag = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.ok(js.includes("function isHelperAsk(e)"));
  assert.ok(!js.includes('cd-perm-from">From helper'));
  assert.match(ag, /e\.type === "permission"\) emit\(\{ \.\.\.e, id: tag \+ e\.id, \.\.\.par\(e\)/);
  assert.ok(!/Claude|Anthropic/.test(js));
});
