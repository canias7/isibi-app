// THE PLUGINS PAGE WITH TABS (owner-approved mockups, 2026-12-12): the sidebar's Plugins opens one page titled "Plugins" with
// an underlined tab row Plugins N · Skills N · Connectors N; each tab its own address; Connectors is no longer in Settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = (() => { try { return require("playwright"); } catch { return require("/opt/node-tools/node_modules/playwright"); } })().chromium; } catch { chromium = null; }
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
const CONN = { connectors: [
  { id: "c1", name: "Linear", url: "https://mcp.linear.app/mcp", status: "ok", tools: [] },
  { id: "c2", name: "Notion", url: "https://mcp.notion.com/mcp", status: "auth", tools: [] },
  { id: "c3", name: "Sentry", url: "https://mcp.sentry.dev/mcp", status: "ok", tools: [] },
  { id: "c4", name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", status: "disabled", tools: [], custom: true } ],
  catalog: [ { name: "Slack", url: "https://mcp.slack.com/mcp", about: "Read and send messages", group: "Work" }, { name: "Figma", url: "https://mcp.figma.com/mcp", about: "Read designs", group: "Design" } ], later: [] };
const SKILLS = { saved: [ { name: "release-notes", description: "Write release notes from the merged pull requests." } ],
  plugin: [ { name: "pdf:fill-form", description: "Fill in a PDF form from data.", source: "plugin pdf" }, { name: "frontend-design:review", description: "Review a page against the design rules.", source: "plugin frontend-design" } ],
  catalog: [ { name: "changelog", description: "Keep CHANGELOG.md up to date." } ] };
const PLUGS = { installed: [
  { id: "frontend-design@go-farther", name: "frontend-design", displayName: "Frontend design", description: "Design rules and a page reviewer.", skills: ["review"], commands: [], connectors: ["figma"], enabled: true, version: "1.2.0" },
  { id: "pdf@go-farther", name: "pdf", displayName: "PDF tools", description: "Read, fill and sign PDFs.", skills: ["fill-form", "sign"], commands: [], connectors: [], enabled: true, version: "0.4.1" },
  { id: "typescript-lsp@go-farther", name: "typescript-lsp", description: "TypeScript language server.", skills: [], commands: [], connectors: [], lspServers: ["typescript"], enabled: false, version: "1.0.0" } ],
  catalog: [], marketplaces: [ { name: "go-farther", source: { repo: "gofarther/plugins" }, plugins: [] } ] };
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, EVS, W = 1280, H = 800) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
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
        "GET /api/coder/connectors": CONN,
        "GET /api/coder/owner-skills": SKILLS,
        "GET /api/coder/plugins": PLUGS,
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


const go = (p, path) => p.evaluate((u) => { history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); }, path);
const tabs = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.pgx-tab')).map((b) => (b.classList.contains('on') ? '*' : '') + b.textContent));

test("sidebar Plugins opens the Plugins tab; tabs carry counts and addresses; no unwanted words", skip, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await site(b, []);
    await p.click('#cdSidePlugins');
    await p.waitForSelector('.pgx-prow');
    await p.waitForFunction(() => document.querySelectorAll('.pgx-tab i').length === 3);
    assert.equal(new URL(p.url()).pathname, '/plugins');
    assert.deepEqual(await tabs(p), ['*Plugins3', 'Skills' + (await p.evaluate(() => document.querySelectorAll('.pgx-tab i')[1].textContent)), 'Connectors5']);
    assert.equal(await p.textContent('.pgx .cx-h'), 'Plugins');
    const rows = await p.$$eval('.pgx-prow', (r) => r.map((x) => x.textContent));
    assert.equal(rows.length, 3);
    assert.match(rows[0], /Frontend design.*1 skill · 1 connector.*1\.2\.0.*Manage/);
    assert.equal(await p.$$eval('.pgx-prow input[data-pp-on]', (x) => x.map((i) => i.checked).join()), 'true,true,false');
    const segs = await p.$$eval('.pgx-pane .cx-seg button', (x) => x.map((y) => y.textContent));
    assert.deepEqual(segs, ['Installed', 'Discover', 'Marketplaces']);
    const txt = await p.textContent('.pgx');
    assert.doesNotMatch(txt, /Also in plugins|Claude|Anthropic/);
    // Manage opens the plugin's full row.
    await p.click('[data-pp="manage"]');
    await p.waitForSelector('.pgx-manage .cpx-prow');
    // Skills tab: the Skills page, at /plugins/skills.
    await p.click('[data-hub-tab="skills"]');
    await p.waitForSelector('.pgx-pane[data-hub-pane="skills"] .sk-row');
    assert.equal(new URL(p.url()).pathname, '/plugins/skills');
    // The saved skills arrive after the built-in list is drawn; wait for them.
    await p.waitForFunction(() => /\/release-notes/.test(document.querySelector('.pgx-pane[data-hub-pane="skills"]')?.textContent || ''), null, { timeout: 10000 });
    assert.match(await p.textContent('.pgx-pane[data-hub-pane="skills"]'), /\/release-notes/);
    // Connectors tab: status words and buttons.
    await p.click('[data-hub-tab="connectors"]');
    await p.waitForSelector('.pgx-pane[data-hub-pane="connectors"] .cx-row[data-row="c2"]');
    assert.equal(new URL(p.url()).pathname, '/plugins/connectors');
    const st = (id) => p.textContent('.cx-row[data-row="' + id + '"] .cx-scol');
    assert.equal(await st('c1'), 'ConnectedManage');
    assert.equal(await st('c2'), 'Needs sign-inSign in');
    assert.equal(await st('c4'), 'OffManage');
    assert.match(await p.textContent('#cxGhRow'), /Connected\s*as ana/);
    assert.ok(await p.$('#cxAllOff'));
    assert.match(await p.textContent('.pgx-pane'), /On this computer/);
    await p.click('.cx-row[data-row="c1"] [data-act="open"]');
    await p.waitForSelector('[data-act="back"]');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test("addresses: /plugins/skills, /connectors, /settings/connectors and /plugins/plugins open their tabs; Settings has no Connectors", skip, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await site(b, []);
    await go(p, '/plugins/skills'); await p.waitForSelector('.pgx-pane[data-hub-pane="skills"]');
    assert.match((await tabs(p)).find((x) => x[0] === '*'), /^\*Skills/);
    await go(p, '/connectors'); await p.waitForSelector('.pgx-pane[data-hub-pane="connectors"] .cx-row');
    assert.equal(new URL(p.url()).pathname, '/plugins/connectors');
    await go(p, '/plugins/plugins'); await p.waitForSelector('.pgx-pane[data-hub-pane="plugins"]');
    assert.equal(new URL(p.url()).pathname, '/plugins');
    // (Connectors left Settings, owner 2026-12-12: its old address opens the Plugins page's tab, and the menu has no item.)
    await go(p, '/settings/profile'); await p.waitForSelector('.cd-set-page');
    assert.equal(await p.$('.cd-set-item[data-set="connectors"]'), null);
    await go(p, '/settings/connectors'); await p.waitForSelector('.pgx-pane[data-hub-pane="connectors"] .cx-row');
    assert.equal(new URL(p.url()).pathname, '/plugins/connectors');
    // (Anything that opened the Connectors page now opens this tab.)
    await go(p, '/plugins'); await p.waitForSelector('.pgx-prow');
    await p.evaluate(() => window.dispatchEvent(new Event('gf:connectors')));
    await p.waitForFunction(() => location.pathname === '/plugins/connectors' && document.querySelector('.pgx-pane[data-hub-pane="connectors"] .cx-row'));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test("phone width: the tab row fits without a sideways page scroll", skip, async () => {
  const b = await chromium.launch();
  try {
    const { p } = await site(b, []);
    await p.setViewportSize({ width: 390, height: 800 });
    await go(p, '/plugins'); await p.waitForSelector('.pgx-prow');
    const w = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, tabs: document.querySelector('.pgx-tabs').getBoundingClientRect().right }));
    assert.ok(w.doc <= 390 && w.tabs <= 390, JSON.stringify(w));
  } finally { await b.close(); }
});
