// ONE STEPS LINE (2026-12-11, video 42-workflow-line3): while a run goes, one line whose words are replaced step by step, a timer
// from the run start; then the grey summary on the same line, and the answer below it. OL_SHOT=<dir> saves mid-run and finished.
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
  const t0 = () => window.__t0;
  const step = () => {
    const el = Date.now() - window.__t0;
    if (stage === 0) { push({ type: 'bash', id: 's1', tool: 'skill', verb: 'Skill', command: 'workflow-authoring' }); stage = 1; return; }
    if (stage === 1 && el > 1500) { push({ type: 'result', id: 's1', code: 0, output: 'ok' }, { type: 'bash', id: 'w1', tool: 'workflow', verb: 'Workflow', command: 'count-repo-files' },
      { type: 'note', text: 'Workflow count-repo-files', workflow: 'r1', wfView: { runId: 'r1', name: 'count-repo-files', status: 'running', phases: [{ title: 'Count' }, { title: 'Write' }], agents: [{ n: 1, label: 'counting files in the repo', status: 'running', at: Date.now() }] } }); stage = 2; return; }
    if (stage === 2 && el > 3000) { push({ type: 'note', text: 'Workflow count-repo-files', workflow: 'r1', wfView: { runId: 'r1', name: 'count-repo-files', status: 'running', phases: [{ title: 'Count' }, { title: 'Write' }], agents: [{ n: 1, label: 'counting files in the repo', status: 'done', ms: 1000 }, { n: 2, label: 'writing the summary', status: 'running', at: Date.now() }] } }); stage = 3; return; }
    if (stage === 3 && el > 4500) { push({ type: 'note', text: 'Workflow count-repo-files', workflow: 'r1', wfView: { runId: 'r1', name: 'count-repo-files', status: 'done', phases: [{ title: 'Count' }, { title: 'Write' }], agents: [{ n: 1, label: 'counting files in the repo', status: 'done', ms: 1000 }, { n: 2, label: 'writing the summary', status: 'done', ms: 1000 }] } },
      { type: 'result', id: 'w1', code: 0, output: 'done' }, { type: 'done', text: 'The repo has 42 files.' }); stage = 9; }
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
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; ev = []; window.__t0 = Date.now(); push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage < 9, events: ev.slice(since), next: ev.length } }; }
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
const shot = async (p, n) => { if (process.env.OL_SHOT) await p.screenshot({ path: join(process.env.OL_SHOT, n) }); };
const JS = readFileSync(join(PUB, "coder.js"), "utf8");

test("OL1 source: one live line from the run start; a workflow's words; its progress is not a card in a local chat", () => {
  // (A step held under its waiting card is named instead of the step before: the flow video, 2026-12-12.)
  assert.match(JS, /stepLiveHTML\(cur \? cur\[0\] : held \|\| group\[group\.length - 1\]\[0\], Number\(group\[0\]\[0\]\.at\) \|\| 0,/);
  assert.match(JS, /'Running workflow ' \+ wfNameOf\(e\) \+ \(cur \? ' · step '/);
  assert.match(JS, /const VERB = \{ skill: 'loaded', workflow: 'ran', connector: 'queried' \};/);
  assert.match(JS, /wfLinked\.has\(String\(e\.wfView\.runId \|\| ''\)\)\) return;/);
  assert.doesNotMatch(JS, />View progress<\/button>/);
});

test("OL2 page: words replaced on one line across 3 steps, timer never resets, summary at the end, answer below", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await sendText(p, "Run count-repo-files.");
    const seen = [], secs = [];
    const t = Date.now();
    while (Date.now() - t < 12000) {
      // One read of the page at one moment: the live line can end between two separate reads (a busy machine, the deploy of 2026-12-11).
      const now = await p.evaluate(() => { const L = document.querySelectorAll(".cd-log .cd-sf-live:not(.cd-thinkline)"), l = L[0];
        const sh = l && l.querySelector(".cd-sf-sh"), bs = l && l.querySelector(".cd-boot-s");
        return { n: L.length, sums: document.querySelectorAll(".cd-log .cd-sf-sum").length, w: sh ? sh.innerText.trim() : null, s: bs ? bs.innerText : null }; });
      const n = now.n, sums = now.sums;
      if (n && now.w !== null && now.s !== null) { assert.equal(n, 1, "one live line"); assert.equal(sums, 0, "no summary while running");
        const w = now.w; if (seen[seen.length - 1] !== w) seen.push(w);
        secs.push(Number(now.s.replace("s", "")));
        if (/step 2 of 2/.test(w)) await shot(p, "oneline-1-midrun.png"); }
      if (await p.locator(".cd-log .cd-sf-sum").count()) break;
      await p.waitForTimeout(150);
    }
    assert.deepEqual(seen.filter((w, i) => seen.indexOf(w) === i), ["Loading the workflow-authoring skill", "Running workflow count-repo-files · step 1 of 2 · counting files in the repo", "Running workflow count-repo-files · step 2 of 2 · writing the summary"]);
    for (let i = 1; i < secs.length; i++) assert.ok(secs[i] >= secs[i - 1], "timer monotonic " + secs.join(","));
    assert.ok(secs[secs.length - 1] >= 3, "timer counts across steps " + secs.join(","));
    await p.locator(".cd-ai", { hasText: "42 files" }).waitFor();
    assert.equal(await p.locator(".cd-log .cd-sf-live:not(.cd-thinkline)").count(), 0);
    assert.equal(await p.locator(".cd-log .cd-wfc").count(), 0, "no workflow card");
    const sum = p.locator(".cd-log .cd-sf-sum");
    assert.equal(await sum.count(), 1);
    assert.equal(await txt(sum), "Loaded 1 skill, ran 1 workflow ›");
    const order = await p.evaluate(() => { const a = document.querySelector(".cd-log .cd-sf-sum"), b = [...document.querySelectorAll(".cd-log .cd-ai")].pop(); return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING; });
    assert.ok(order, "answer below the summary");
    await shot(p, "oneline-2-finished.png");
    await sum.click();
    await p.locator(".cd-sf-box .cd-sf-rh", { hasText: "Ran workflow" }).waitFor();
    assert.match(await txt(p.locator(".cd-sf-box")), /Ran workflow count-repo-files · 2 steps · \d+s ›/);
    assert.equal(await p.locator(".cd-sf-wfv").count(), 0);
    await p.locator(".cd-sf-box .cd-sf-rh", { hasText: "Ran workflow" }).click();
    await shot(p, "oneline-3-open.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
