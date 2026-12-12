// A SKILL STEP FOLDS ("Loaded the <name> skill") AND THE WORKFLOW ASK HAS THE THREE-LINE LAYOUT (2026-12-11, mockup 42b).
// WF_SHOT=<dir> saves the closed and Show script states.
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
    if (stage === 0) {
      push({ type: 'bash', id: 's1', tool: 'skill', verb: 'Skill', command: 'workflow-authoring', skillBg: 'workflow-authoring' },
        { type: 'result', id: 's1', code: 0, output: 'Loaded workflow-authoring' },
        { type: 'bash', id: 'w1', tool: 'workflow', verb: 'Workflow', command: 'Count files, then summarize' },
        { type: 'permission', pid: 'p1', id: 'w1', tool: 'workflow', what: 'Run workflow: Count files, then summarize', script: 'export default async function run(ctx) {\\n  const n = await ctx.agent(\\'Count the files in this repo\\');\\n  return ctx.agent(\\'Summarize in one line: \\' + n);\\n}', why: 'Your Tools page says to ask before Coder uses Workflow.' });
      stage = 2; return; }
    if (stage === 2 && ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1.choice, comment: ans.p1.comment }); stage = 3; }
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
        return { status: 200, body: { running: stage >= 2, events: ev.slice(since), next: ev.length } }; }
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
const shot = async (p, n) => { if (process.env.WF_SHOT) await p.screenshot({ path: join(process.env.WF_SHOT, n) }); };
const JS = readFileSync(join(PUB, "coder.js"), "utf8"), CSS = readFileSync(join(PUB, "coder.css"), "utf8");

test("WF1 source: a skill step's words; no Run in background on a skill step; the workflow ask is a three-line Yes / No-and-tell ask", () => {
  assert.match(JS, /if \(e\.tool === 'skill'\) return 'Loaded the ' \+ first \+ ' skill';/);
  assert.match(JS, /if \(it\.e\.tool === 'skill' && !it\.failed\) \{ count\('skill'\); continue; \}/);
  assert.doesNotMatch(JS, /data-skill-bg="' \+ esc\(e\.skillBg\)/);
  assert.match(JS, /verb: 'Workflow', obj: k > 0 \? w\.slice\(k \+ 2\) : w, file: true, wf: true, ask: 'Let Coder run this workflow\?'/);
  assert.match(JS, /e\.tool === 'workflow' && typeof e\.script === 'string' && e\.script\) \|\| e\.tool === 'browser_site'\) && typeof GLOOPY/);
  assert.doesNotMatch(JS, /more: 'raw script'/);
  assert.match(CSS, /\.cd-pl-wf \.cd-wf-raw \{[^}]*background: #f1efeb;[^}]*Geist Mono[^}]*white-space: pre-wrap/);
});

test("WF2 page: the skill folds to one grey line; the workflow ask's lines, Show script / Hide script, Yes sends the same answer", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await sendText(p, "Use your workflow tool to run a tiny 2-step workflow.");
    const card = p.locator(".cd-pl-wf.is-live");
    try { await card.waitFor({ timeout: 15000 }); } catch (er) { console.log("LOG:", await p.locator(".cd-log").innerText().catch(() => "?"), errors); throw er; }
    // (While the ask waits the steps line stays live, naming the waiting step: the owner's approved flow video, 2026-12-12.)
    assert.equal(await p.locator(".cd-sf-sum").count(), 0, "no grey summary while the ask waits");
    assert.match(await txt(p.locator(".cd-sf-live").first()), /^Running workflow /);
    assert.equal(await p.locator(".cd-log .cd-bgmove").count(), 0, "no Run in background");
    assert.equal(await txt(card.locator(".cd-pl-t")), "Workflow Count files, then summarize Show script");
    assert.equal(await card.locator(".cd-pl-t").evaluate((el) => getComputedStyle(el).fontWeight), "600");
    assert.equal(await txt(card.locator(".cd-pl-q")), "Let Coder run this workflow?");
    assert.deepEqual((await card.locator("[data-perm-choice]").allInnerTexts()).map((t) => t.replace(/\s+/g, "")), ["Yes↵", "No,andtellCoderwhattododifferentlyesc"]); // (spaces ignored: the gap before the key depends on when the style sheet applies, flaky in the full run)
    assert.equal(await txt(card.locator(".cd-pl-wait")), "Waiting for your approval");
    assert.equal(await card.locator(".cd-wf-raw").count(), 0);
    assert.equal(await p.locator("text=View raw script").count(), 0);
    await shot(p, "wfask-1-closed.png");
    await card.locator(".cd-pl-tog").click();
    const pre = card.locator(".cd-wf-raw");
    await pre.waitFor();
    assert.match(await pre.innerText(), /ctx\.agent\('Count the files in this repo'\)/);
    assert.equal(await pre.evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(241, 239, 235)");
    assert.equal(await pre.evaluate((el) => getComputedStyle(el).whiteSpace), "pre-wrap");
    assert.match(await pre.evaluate((el) => getComputedStyle(el).fontFamily), /Geist Mono/);
    assert.equal(await txt(card.locator(".cd-pl-tog")), "Hide script");
    await shot(p, "wfask-2-script.png");
    await card.locator('[data-perm-choice="yes"]').click();
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    const a = await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2]);
    assert.equal(a.pid, "p1"); assert.equal(a.choice, "yes");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
