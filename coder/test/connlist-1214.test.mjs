// THE CONNECTORS TAB'S ONE LIST (owner-approved mockups, 2026-12-14): GitHub, the account's web connectors and this computer's
// connectors in one table (Type Web or Local); one + Add with a menu (Custom connector, Local connector, Import from another
// app); the two Add pop-ups (one field, Advanced, Escape and Cancel close them; each sends the right body to the right place);
// no local chat: no Local rows, and the menu says why. CONN_SHOT=<dir> saves the five states, light and dark.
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
  window.__stopTurn = () => { push({ type: 'note', text: 'Stopped.' }); stage = 1; };
  window.__wake = () => { push({ type: 'note', text: 'Background command "npm run dev" was stopped' }, { type: 'done', text: 'The web server is stopped.' }); };
  window.__finishLive = () => { push({ type: 'result', id: 'l2', code: 0, output: '3 a.txt' }, { type: 'done', text: 'Counted the lines.' }); stage = 1; };
  const step = () => {
    if (stage === 0 && /think/.test(last.text)) { stage = 2; return; }
    if (stage === 0 && /live/.test(last.text)) {
      push({ type: 'todo', items: [{ text: 'List files', status: 'done' }, { text: 'Count lines', status: 'active' }] },
        { type: 'bash', id: 'l1', command: 'ls -la', desc: 'Listing all files in folder' },
        { type: 'result', id: 'l1', code: 0, output: 'a.txt' },
        { type: 'bash', id: 'l2', command: 'wc -l *', desc: 'Counting lines in each file', at: Date.now() - 3000 });
      stage = 2; return; }
    if (stage === 0 && /words/.test(last.text)) {
      push({ type: 'bash', id: 'k1', command: 'git status', desc: 'Show git status' },
        { type: 'result', id: 'k1', code: 128, output: 'fatal: not a git repository' },
        { type: 'bash', id: 'k2', tool: 'write', verb: 'Wrote', command: 'summary.txt' },
        { type: 'result', id: 'k2', code: 0, change: { kind: 'create', add: 6, del: 0, lines: ['+a', '+b', '+c', '+d', '+e', '+f'] } },
        { type: 'bash', id: 'k3', tool: 'edit', verb: 'Edited', command: 'summary.txt' },
        { type: 'result', id: 'k3', code: 0, change: { kind: 'update', add: 2, del: 0, lines: ['@@ -1,1 +1,3 @@', '+# Folder Summary', '+', ' a'] } },
        { type: 'bash', id: 'k4', command: 'cat summary.txt', desc: 'Showed summary file' },
        { type: 'result', id: 'k4', code: 0, output: '# Folder Summary' },
        { type: 'text', text: 'Now the folders.' },
        { type: 'bash', id: 'k5', command: 'ls src' }, { type: 'result', id: 'k5', code: 0, output: 'x' },
        { type: 'bash', id: 'k6', command: 'ls docs' }, { type: 'result', id: 'k6', code: 0, output: 'y' },
        { type: 'bash', id: 'k7', tool: 'connector', verb: 'Used', readOnly: true, command: 'Linear: list issues' }, { type: 'result', id: 'k7', code: 0, output: '[]' },
        { type: 'bash', id: 'k8', tool: 'connector', verb: 'Used', readOnly: true, command: 'Linear: search' }, { type: 'result', id: 'k8', code: 0, output: '[]' },
        { type: 'done', text: 'Done.' });
      stage = 1; return; }
    if (stage === 0) {
      const long = Array.from({ length: 12 }, (_, k) => 'line ' + (k + 1)).join('\\n');
      push({ type: 'bash', id: 'w1', tool: 'write', verb: 'Wrote', command: 'hello.txt' },
        { type: 'result', id: 'w1', code: 0, output: 'Wrote 1 line', change: { kind: 'create', add: 1, del: 0, lines: ['+hello'] } },
        { type: 'text', text: 'Created hello.txt with the line hello.' },
        { type: 'bash', id: 'e1', tool: 'edit', verb: 'Edited', command: 'app.py' },
        { type: 'result', id: 'e1', code: 0, output: 'ok', change: { kind: 'update', add: 3, del: 2, lines: ['@@ -12,3 +12,4 @@', ' def save(items):', '-  TODOS.clear()', '-  TODOS.extend(items)', '+  STORE.write_text(', '+    json.dumps(items))', '+  return items'] } },
        { type: 'bash', id: 'b1', command: 'ls -la' },
        { type: 'result', id: 'b1', code: 0, output: 'app.py\\nhello.txt' },
        { type: 'bash', id: 'b2', command: 'seq 1 12' },
        { type: 'result', id: 'b2', code: 0, output: long },
        { type: 'done', text: 'Changed app.py to save todos in JSON.' });
      stage = 1; }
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
      if (path === '/mcp') { window.__mcps = window.__mcps || [{ name: 'postgres', scope: 'local', kind: 'computer', shown: 'npx -y pg-mcp', saved: 'This project, just you', status: 'connected', tools: 3, toolList: [], removable: true }, { name: 'files', scope: 'local', kind: 'computer', shown: 'npx -y files-mcp', saved: 'This project, just you', status: 'connected', tools: 2, toolList: [], removable: true }, { name: 'Linear', scope: 'account', type: 'connector', status: 'connected', tools: 4 }];
        if (/importable=1/.test(q.path)) return { status: 200, body: { ok: true, servers: [{ name: 'docs', kind: 'web', ok: true, shown: 'https://docs.dev/mcp' }] } };
        if (q.method === 'POST' && q.body && q.body.action === 'add') { window.__mcps = [...window.__mcps, { name: q.body.name, scope: q.body.scope, kind: q.body.kind, shown: q.body.url || q.body.command, saved: '', status: 'connected', tools: 1, toolList: [], removable: true }]; return { status: 200, body: { ok: true, added: q.body.name, servers: window.__mcps } }; }
        if (q.method === 'POST') return { status: 200, body: { ok: true, servers: window.__mcps } };
        return { status: 200, body: { ok: true, servers: window.__mcps } }; }
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage === 2, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, { W = 1400, H = 900, dark = false, noLocal = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.addInitScript(bridge());
  const posts = [];
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [{ id: "github:push_branch", name: "Push branch", tool: "push_branch", def: "ask", tip: "Pushes a branch." }], choices: {} });
      if (m === "POST" && u.pathname === "/api/coder/connectors") { const b = JSON.parse(req.postData() || "{}"); posts.push(b); return j({ connector: { id: "c9", name: b.name || "example", url: b.url, status: "ok", tools: [], prompts: [], resources: [] } }); }
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: noLocal ? [] : [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 30 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [{ id: "c1", name: "Linear", url: "https://mcp.linear.app/mcp", status: "ok", auth: "oauth", tools: [], prompts: [], resources: [] }], catalog: [], later: [], callback: "https://gofarther.test/api/coder/connectors/callback" },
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
  if (!noLocal) { await p.click('.gf-item[data-chat="local-hk1"]'); await p.waitForSelector("#cdPlanSw"); }
  return { p, errors, ctx, posts };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };



const SHOT = process.env.CONN_SHOT || "";
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: join(SHOT, n) }); };
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const openConnectors = async (p) => {
  await p.evaluate(() => { history.pushState(null, "", "/plugins/connectors"); dispatchEvent(new PopStateEvent("popstate")); });
  await p.waitForSelector('.pgx-pane[data-hub-pane="connectors"] .cx-one #cxGhRow', { timeout: 15000 });
};
const rowsOf = (p) => p.$$eval(".cx-one .cx-row:not(.cx-head)", (rs) => rs.map((r) => { const n = r.querySelector(".cx-name > span:last-child"); return [(n.firstElementChild || n).textContent.trim(), r.querySelector(".cx-tcol")?.textContent.trim(), r.querySelector(".cx-scol")?.innerText.replace(/\s+/g, " ").trim()]; }));

test("CL1 one list: GitHub and Linear are Web, this computer's are Local, each with its status and Manage; no On this computer section", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx } = await site(b, { dark });
      await openConnectors(p);
      await p.waitForSelector('.cx-one .cx-row[data-lrow]', { timeout: 15000 });
      assert.deepEqual(await rowsOf(p), [["GitHub", "Web", "Connected as ana Manage"], ["Linear", "Web", "Connected Manage"], ["postgres", "Local", "Running Manage"], ["files", "Local", "Running Manage"]]);
      assert.match(await txt(p.locator(".cx-one .cx-row[data-lrow]").first()), /For chats in calc/);
      const pane = await p.textContent('.pgx-pane[data-hub-pane="connectors"]');
      assert.doesNotMatch(pane, /On this computer|Built in|Claude|Anthropic/);
      assert.equal(await p.$(".cx-lm-head"), null); assert.equal(await p.$('[data-act="ladd"]'), null); assert.equal(await p.$('[data-act="limport"]'), null);
      assert.equal(await p.locator(".cx-add").count(), 1, "one + Add");
      assert.equal(await p.textContent('[data-hub-tab="connectors"] i'), "4");
      // The headers sit over their values: the Type and Status headers start where the values start.
      const al = await p.evaluate(() => { const h = document.querySelector(".cx-one .cx-head"), r = document.querySelector(".cx-one .cx-row[data-row=c1]"); const x = (el, s) => el.querySelector(s).getBoundingClientRect().left; return [x(h, ".cx-tcol") - x(r, ".cx-tcol"), x(h, ".cx-scol") - x(r, ".cx-scol"), x(r, ".cx-scol .cx-btn") - x(document.querySelector(".cx-one .cx-row[data-lrow]"), ".cx-scol .cx-btn")]; });
      assert.deepEqual(al.map((v) => Math.round(v)), [0, 0, 0]);
      await shot(p, "1-list" + (dark ? "-dark" : "") + ".png");
      if (!dark) {
        // Manage on a local row opens its own page; on GitHub, GitHub's panel.
        await p.click('.cx-one .cx-row[data-lrow="0"] [data-act="lopen"]');
        await p.waitForSelector('[data-act="lremove"]');
        assert.match(await p.textContent(".cx-in"), /postgres/);
        await p.click('[data-act="back"]');
        await p.click('#cxGhRow [data-act="ghopen"]');
        await p.waitForSelector(".cx-ghtools");
        await p.click('[data-act="back"]');
        // Search finds local ones too.
        await p.fill("#cxQ", "post");
        await p.waitForFunction(() => document.querySelectorAll(".cx-one .cx-row:not(.cx-head)").length === 1);
        assert.deepEqual((await rowsOf(p)).map((r) => r[0]), ["postgres"]);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL2 + Add opens a menu: Custom connector, Local connector, Import from another app; keys move, Escape and a click outside close it", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx } = await site(b, { dark });
      await openConnectors(p);
      await p.waitForSelector('.cx-one .cx-row[data-lrow]', { timeout: 15000 });
      await p.click(".cx-add");
      await p.waitForSelector(".cx-addmenu");
      assert.equal(await p.getAttribute(".cx-add", "aria-expanded"), "true");
      assert.deepEqual(await p.$$eval(".cx-addmenu [role=menuitem]", (xs) => xs.map((x) => x.innerText.replace(/\s+/g, " ").trim())), ["Custom connector A tool on the internet that isn’t in Discover", "Local connector A program or address on this computer", "Import from another app Copy connectors from another app’s settings"]);
      assert.equal(await p.locator(".cx-addmenu .cd-mdd-sep").count(), 1);
      assert.equal(await p.evaluate(() => document.activeElement.textContent), "Custom connectorA tool on the internet that isn’t in Discover");
      await shot(p, "2-add-menu" + (dark ? "-dark" : "") + ".png");
      if (!dark) {
        await p.keyboard.press("ArrowDown"); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Local connector/);
        await p.keyboard.press("ArrowDown"); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Import from another app/);
        await p.keyboard.press("ArrowDown"); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Custom connector/);
        await p.keyboard.press("ArrowUp"); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Import/);
        // Escape closes the menu only (the page stays), and + Add has the focus again.
        await p.keyboard.press("Escape");
        await p.waitForFunction(() => !document.querySelector(".cx-addmenu"));
        assert.ok(await p.$('.pgx-pane[data-hub-pane="connectors"] .cx-one'));
        assert.equal(await p.evaluate(() => document.activeElement.className), "cx-btn cx-add");
        // A click outside closes it.
        await p.click(".cx-add"); await p.waitForSelector(".cx-addmenu");
        await p.click(".pgx .cx-h");
        await p.waitForFunction(() => !document.querySelector(".cx-addmenu"));
        // Enter on Import opens the old import flow, from the runner's list.
        await p.click(".cx-add"); await p.waitForSelector(".cx-addmenu");
        await p.keyboard.press("End"); await p.keyboard.press("Enter");
        await p.waitForSelector(".cx-lmimp [data-imp]");
        assert.match(await p.textContent(".cx-lmimp"), /docs/);
        await p.click(".cx-lmimp .cd-sure-no");
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL3 Add custom connector: one Server URL, a grey trust line, Advanced; Escape and Cancel close it; Continue posts to /connectors", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx, posts } = await site(b, { dark });
      await openConnectors(p);
      await p.waitForSelector('.cx-one .cx-row[data-lrow]', { timeout: 15000 });
      const open = async () => { await p.click(".cx-add"); await p.click('.cx-addmenu [data-act="addweb"]'); await p.waitForSelector(".cx-addweb"); };
      await open();
      assert.equal(await p.textContent(".cx-addweb .cd-sure-title"), "Add custom connector");
      assert.equal(await p.evaluate(() => document.activeElement.id), "cxUrl");
      assert.equal(await p.getAttribute("#cxUrl", "placeholder"), "https://mcp.example.com/mcp");
      assert.equal(await p.locator(".cx-addweb .cx-warnbox").count(), 0, "no yellow box");
      assert.match(await p.textContent(".cx-addweb .cx-trust"), /Only use connectors from developers you trust/);
      assert.equal(await p.isVisible("#cxName"), false, "the name is under Advanced");
      assert.equal(await p.isVisible('input[name=cxWhen]'), false);
      assert.equal(await p.textContent('.cx-addweb [type=submit]'), "Continue");
      await shot(p, "3-custom" + (dark ? "-dark" : "") + ".png");
      // Escape closes it, and only it.
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !document.querySelector(".cx-addweb"));
      assert.ok(await p.$('.pgx-pane[data-hub-pane="connectors"] .cx-one'), "the page stays");
      if (!dark) {
        await open(); await p.click(".cx-addweb .cd-sure-no"); await p.waitForFunction(() => !document.querySelector(".cx-addweb"));
        await open();
        await p.fill("#cxUrl", "https://mcp.acme.dev/mcp");
        await p.click(".cx-addweb .cx-adv2 summary");
        assert.equal(await p.isChecked('input[name=cxWhen][value=now]'), true, "Sign in now, as before");
        await p.click(".cx-addweb [type=submit]");
        await p.waitForFunction(() => !document.querySelector(".cx-addweb"));
        assert.deepEqual(posts, [{ name: "", url: "https://mcp.acme.dev/mcp", later: false, clientId: "", clientSecret: "" }]);
        await p.waitForSelector('.cx-one .cx-row[data-row="c9"]');
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL4 Add local connector: Web address or Command, one field, Advanced; the name from the host or the package; sent to the runner", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx } = await site(b, { dark });
      await openConnectors(p);
      await p.waitForSelector('.cx-one .cx-row[data-lrow]', { timeout: 15000 });
      const open = async () => { await p.click(".cx-add"); await p.click('.cx-addmenu [data-act="addlocal"]'); await p.waitForSelector(".cx-lmadd"); };
      await open();
      assert.equal(await p.textContent(".cx-lmadd .cd-sure-title"), "Add local connector");
      assert.equal(await txt(p.locator(".cx-lmadd .cd-sure-text")), "Runs on this computer, for chats in calc.");
      assert.deepEqual(await p.$$eval(".cx-lmadd [data-kind]", (xs) => xs.map((x) => x.textContent)), ["Web address", "Command"]);
      assert.equal(await p.getAttribute("#lmUrl", "placeholder"), "http://localhost:3000/mcp");
      assert.equal(await p.evaluate(() => document.activeElement.id), "lmUrl");
      assert.equal(await p.isVisible("#lmName"), false); assert.equal(await p.isVisible("#lmScope"), false); assert.equal(await p.isVisible("#lmKeys"), false);
      assert.match(await p.textContent(".cx-lmadd .cx-trust"), /developers you trust/);
      await shot(p, "4-local-web" + (dark ? "-dark" : "") + ".png");
      await p.click('.cx-lmadd [data-kind="computer"]');
      assert.equal(await p.evaluate(() => document.activeElement.id), "lmCmd");
      assert.equal(await p.getAttribute("#lmCmd", "placeholder"), "npx -y @modelcontextprotocol/server-filesystem .");
      await shot(p, "5-local-command" + (dark ? "-dark" : "") + ".png");
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !document.querySelector(".cx-lmadd"));
      assert.ok(await p.$('.pgx-pane[data-hub-pane="connectors"] .cx-one'), "the page stays");
      if (!dark) {
        await open(); await p.click(".cx-lmadd .cd-sure-no"); await p.waitForFunction(() => !document.querySelector(".cx-lmadd"));
        const adds = () => p.evaluate(() => window.__calls.filter((c) => c[0] === "POST" && c[1] === "/mcp").map((c) => c[2]));
        // A command, no name: the package's name.
        await open(); await p.click('.cx-lmadd [data-kind="computer"]');
        await p.fill("#lmCmd", 'npx -y @modelcontextprotocol/server-filesystem "/my dir"');
        await p.click(".cx-lmadd [type=submit]");
        await p.waitForFunction(() => !document.querySelector(".cx-lmadd"));
        await p.waitForSelector("text=filesystem was added");
        // A web address with a name, keys and save for, from Advanced.
        await open();
        await p.fill("#lmUrl", "http://localhost:3000/mcp");
        await p.click(".cx-lmadd .cx-adv2 summary");
        await p.fill("#lmName", "dev"); await p.fill("#lmKeys", "Authorization: Bearer x"); await p.selectOption("#lmScope", "user");
        await p.click(".cx-lmadd [type=submit]");
        await p.waitForFunction(() => !document.querySelector(".cx-lmadd"));
        // A web address, no name: its host.
        await open(); await p.fill("#lmUrl", "https://mcp.notion.dev/mcp"); await p.click(".cx-lmadd [type=submit]");
        await p.waitForFunction(() => !document.querySelector(".cx-lmadd"));
        const sent = (await adds()).map(({ project, ...x }) => x);
        assert.deepEqual(sent, [
          { action: "add", name: "filesystem", kind: "computer", scope: "local", keys: {}, command: "npx", argsLine: '-y @modelcontextprotocol/server-filesystem "/my dir"' },
          { action: "add", name: "dev", kind: "web", scope: "user", keys: { Authorization: "Bearer x" }, url: "http://localhost:3000/mcp" },
          { action: "add", name: "notion", kind: "web", scope: "local", keys: {}, url: "https://mcp.notion.dev/mcp" },
        ]);
        await p.waitForSelector('.cx-one .cx-row[data-lrow]:has-text("notion")');
        assert.equal(await p.textContent('.cx-one .cx-row[data-lrow]:has-text("notion") .cx-tcol'), "Local");
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL5 no local chat: no Local rows; Local connector and Import are greyed with why; Custom connector still works", skip, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors, ctx } = await site(b, { noLocal: true });
    await openConnectors(p);
    await p.waitForSelector('.cx-one .cx-row[data-row="c1"]');
    assert.deepEqual((await rowsOf(p)).map((r) => r.slice(0, 2)), [["GitHub", "Web"], ["Linear", "Web"]]);
    assert.equal(await p.$(".cx-one .cx-row[data-lrow]"), null);
    assert.doesNotMatch(await p.textContent('.pgx-pane[data-hub-pane="connectors"]'), /On this computer/);
    await p.click(".cx-add"); await p.waitForSelector(".cx-addmenu");
    assert.equal(await p.getAttribute('.cx-addmenu [data-act="addlocal"]', "aria-disabled"), "true");
    assert.equal(await p.getAttribute('.cx-addmenu [data-act="limport"]', "aria-disabled"), "true");
    assert.match(await p.textContent('.cx-addmenu [data-act="addlocal"]'), /Start a chat on this computer first/);
    assert.equal(await p.getAttribute('.cx-addmenu [data-act="addweb"]', "aria-disabled"), null);
    await p.keyboard.press("ArrowDown");
    assert.match(await p.evaluate(() => document.activeElement.textContent), /^Custom connector/, "the keys skip the greyed ones");
    await shot(p, "6-no-local-menu.png");
    await p.keyboard.press("Enter");
    await p.waitForSelector(".cx-addweb");
    await p.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("CL6 the page's code: no Claude, Anthropic or the old section's names; every new CSS rule starts with #gfApp; the dark sheet made again", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  const page = js.slice(js.indexOf("async function showConnectors"), js.indexOf("// THIS CHAT'S CONNECTORS"));
  const form = js.slice(js.indexOf("const CX_TRUST"), js.indexOf("// A FOLDER'S SHARED CONNECTORS ARE ASKED ABOUT ONCE"));
  for (const b of [page, form]) assert.doesNotMatch(b.replace(/\/\/.*$/gm, ""), /Claude|Anthropic|cx-lm-head|data-act="ladd"|Built in|Add a custom connector/);
  const css = readFileSync(join(PUB, "coder.css"), "utf8");
  const block = css.slice(css.indexOf("/* THE CONNECTORS PAGE'S ONE LIST"), css.indexOf("/* /usage and folded"));
  for (const line of block.split("\n").filter((l) => l && !l.startsWith("/*") && !/^\s/.test(l) && !l.endsWith("*/"))) assert.match(line, /^(#gfApp |:is\(#gfApp, #gfGloopyApp\) |@media)/, line);
  assert.match(readFileSync(join(PUB, "coder-dark.css"), "utf8"), /cx-addmenu/);
});
