// THE CONNECTORS TAB IN THE DESKTOP APP (2026-12-14; the page of 2026-12-27, public/coder-connectors.js): GitHub first, then from A to Z this computer's
// connectors (Type Local) and the account's in one list; one + Add with a menu (Custom connector, Local connector); the two Add windows
// (Advanced, Escape and Cancel close them; each sends the right body to the right place); a local connector's page; the secret keys' switch;
// no local chat: no Local rows, and the menu says why. CONN_SHOT=<dir> saves the states, light and dark.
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
        if (q.method === 'POST' && q.body && q.body.action === 'add') { window.__mcps = [...window.__mcps, { name: q.body.name, scope: q.body.scope, kind: q.body.kind, shown: q.body.url || q.body.command, saved: '', status: 'connected', tools: 1, toolList: [], removable: true }]; return { status: 200, body: { ok: true, added: q.body.name, servers: window.__mcps } }; }
        if (q.method === 'POST') return { status: 200, body: { ok: true, servers: window.__mcps } };
        return { status: 200, body: { ok: true, servers: window.__mcps } }; }
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage === 2, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, { W = 1400, H = 900, dark = false, noLocal = false, init = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.addInitScript(bridge() + init);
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
  await p.waitForSelector('.mcx .mcx-row[data-row="github"] button', { timeout: 15000 });
};
const rowsOf = (p) => p.$$eval(".mcx-row[data-row]", (rs) => rs.map((r) => [r.querySelector(".mcx-n > span:last-child"), r.querySelector(".mcx-ty"), r.querySelector(".mcx-st"), r.querySelector("button")].map((e) => e.textContent)));
const LOCAL = '.mcx-row[data-row^="local:"]';

test("CL1 one list: GitHub and Linear are Web, this computer's are Local, each with its status and Manage; no On this computer section", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx } = await site(b, { dark });
      await openConnectors(p);
      await p.waitForSelector(LOCAL, { timeout: 15000 });
      assert.deepEqual(await rowsOf(p), [["GitHub", "Web", "Connected", "Manage"], ["files", "Local", "Connected", "Manage"], ["Linear", "Web", "Connected", "Manage"], ["postgres", "Local", "Connected", "Manage"]]);
      const pane = await p.textContent(".mcx");
      assert.doesNotMatch(pane, /On this computer|Built in|Claude|Anthropic/);
      assert.equal(await p.$(".cx-lm-head"), null); assert.equal(await p.$('[data-act="ladd"]'), null); assert.equal(await p.$('[data-act="limport"]'), null);
      assert.equal(await p.locator(".cx-add").count(), 1, "one + Add");
      // The headers sit over their values: the Type and Status headers start where the values start.
      const al = await p.$$eval(".mcx-row", (l) => l.map((r) => [...r.children].slice(0, 3).map((c) => Math.round(c.getBoundingClientRect().left)).join()));
      assert.equal(new Set(al).size, 1, al.join(" | "));
      await shot(p, "1-list" + (dark ? "-dark" : "") + ".png");
      if (!dark) {
        // Manage on a local row opens its own page; on GitHub, GitHub's panel.
        await p.click('.mcx-row[data-row="local:postgres"] button');
        await p.waitForSelector('[data-cx="l-remove"]');
        assert.match(await txt(p.locator(".mcx")), /^P postgres Reconnect Turn off Remove This computer · npx -y pg-mcp Saved for: This project, just you · ✔ Connected No tools yet/);
        await p.click(".mks-page .cd-page-back"); await p.waitForSelector(LOCAL);
        await p.click('.mcx-row[data-row="github"] button');
        await p.waitForSelector(".mcx-m li"); assert.match(await txt(p.locator(".mcx")), /^GitHub On Disconnect .*Push branch/);
        await p.click(".mks-page .cd-page-back"); await p.waitForSelector(LOCAL);
        // Search finds local ones too.
        await p.fill(".mcx .cx-search input", "post");
        await p.waitForFunction(() => document.querySelectorAll(".mcx-row[data-row]").length === 1);
        assert.deepEqual((await rowsOf(p)).map((r) => r[0]), ["postgres"]);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL2 + Add opens a menu: Custom connector, Local connector; keys move, Escape and a click outside close it", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx } = await site(b, { dark });
      await openConnectors(p);
      await p.waitForSelector(LOCAL, { timeout: 15000 });
      await p.click(".cx-add");
      await p.waitForSelector(".cx-addmenu");
      assert.equal(await p.getAttribute(".cx-add", "aria-expanded"), "true");
      assert.deepEqual(await p.$$eval(".cx-addmenu [role=menuitem]", (xs) => xs.map((x) => x.innerText.replace(/\s+/g, " ").trim())), ["Custom connector A tool on the internet that isn’t in Discover", "Local connector A program or address on this computer"]);
      assert.equal(await p.locator(".cx-addmenu .cd-mdd-sep").count(), 0);
      assert.equal(await p.evaluate(() => document.activeElement.textContent), "Custom connectorA tool on the internet that isn’t in Discover");
      await shot(p, "2-add-menu" + (dark ? "-dark" : "") + ".png");
      if (!dark) {
        await p.keyboard.press("ArrowDown"); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Local connector/);
        await p.keyboard.press("ArrowDown"); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Custom connector/);
        await p.keyboard.press("ArrowUp"); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Local connector/);
        // Escape closes the menu only (the page stays), and + Add has the focus again.
        await p.keyboard.press("Escape");
        await p.waitForFunction(() => !document.querySelector(".cx-addmenu"));
        assert.ok(await p.$(LOCAL));
        assert.equal(await p.evaluate(() => document.activeElement.className), "cx-btn cx-add");
        // A click outside closes it.
        await p.click(".cx-add"); await p.waitForSelector(".cx-addmenu");
        await p.click(".mcx-head");
        await p.waitForFunction(() => !document.querySelector(".cx-addmenu"));
        // Enter opens the one the keys are on.
        await p.click(".cx-add"); await p.waitForSelector(".cx-addmenu");
        await p.keyboard.press("End"); await p.keyboard.press("Enter");
        await p.waitForSelector(".cx-lmadd"); await p.click(".cx-lmadd .cd-sure-no");
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL3 Add custom connector: name, web address, the trust line, Advanced closed; Escape and Cancel close it; Continue posts to /connectors", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx, posts } = await site(b, { dark });
      await openConnectors(p);
      await p.waitForSelector(LOCAL, { timeout: 15000 });
      const open = async () => { await p.click(".cx-add"); await p.click('.cx-addmenu [data-cx="custom"]'); await p.waitForSelector(".mcx-add"); };
      await open();
      assert.equal(await p.textContent(".mcx-add h2"), "Add custom connector");
      assert.equal(await p.evaluate(() => document.activeElement.id), "mcxName");
      assert.equal(await p.getAttribute("#mcxUrl", "placeholder"), "https://mcp.example.com/mcp");
      assert.match(await p.textContent(".mcx-add .mcx-tr"), /Only use connectors from developers you trust/);
      for (const x of ["input[name=mcxWhen]", "#mcxCid", "#mcxScopes"]) assert.equal(await p.locator(x).first().evaluate((e) => e.checkVisibility({ contentVisibilityAuto: true })), false, x);
      assert.equal(await p.textContent('.mcx-add [type=submit]'), "Continue");
      await shot(p, "3-custom" + (dark ? "-dark" : "") + ".png");
      // Escape closes it, and only it.
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !document.querySelector(".mcx-add"));
      assert.ok(await p.$(LOCAL), "the page stays");
      if (!dark) {
        await open(); await p.click(".mcx-add [data-no]"); await p.waitForFunction(() => !document.querySelector(".mcx-add"));
        await open();
        await p.fill("#mcxUrl", "https://mcp.acme.dev/mcp");
        await p.click(".mcx-add summary");
        assert.equal(await p.isChecked('input[name=mcxWhen][value=now]'), true, "Sign in now, as before");
        await p.click(".mcx-add [type=submit]");
        await p.waitForFunction(() => !document.querySelector(".mcx-add"));
        assert.deepEqual(posts, [{ name: "", url: "https://mcp.acme.dev/mcp", later: false, clientId: "", clientSecret: "" }]);
        await p.waitForSelector('.mcx-row[data-row="c9"]');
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
      await p.waitForSelector(LOCAL, { timeout: 15000 });
      const open = async () => { await p.click(".cx-add"); await p.click('.cx-addmenu [data-cx="local"]'); await p.waitForSelector(".cx-lmadd"); };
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
      assert.ok(await p.$(LOCAL), "the page stays");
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
        await p.waitForSelector(LOCAL + ':has-text("notion")');
        assert.equal(await p.textContent(LOCAL + ':has-text("notion") .mcx-ty'), "Local");
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL5 no local chat: no Local rows; Local connector is greyed with why; Custom connector still works", skip, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors, ctx } = await site(b, { noLocal: true });
    await openConnectors(p);
    await p.waitForSelector('.mcx-row[data-row="c1"]');
    assert.deepEqual((await rowsOf(p)).map((r) => r.slice(0, 2)), [["GitHub", "Web"], ["Linear", "Web"]]);
    assert.equal(await p.$(LOCAL), null);
    assert.doesNotMatch(await p.textContent('.mcx'), /On this computer/);
    await p.click(".cx-add"); await p.waitForSelector(".cx-addmenu");
    assert.equal(await p.getAttribute('.cx-addmenu [data-cx="local"]', "aria-disabled"), "true");
    assert.match(await p.textContent('.cx-addmenu [data-cx="local"]'), /Start a chat on this computer first/);
    assert.equal(await p.getAttribute('.cx-addmenu [data-cx="custom"]', "aria-disabled"), null);
    await p.keyboard.press("ArrowDown");
    assert.match(await p.evaluate(() => document.activeElement.textContent), /^Custom connector/, "the keys skip the greyed ones");
    await shot(p, "6-no-local-menu.png");
    await p.keyboard.press("Enter");
    await p.waitForSelector(".mcx-add");
    await p.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});

const tool = (n, readOnly, perm = "ask") => ({ tool: n, readOnly, perm, description: "What " + n + " does." });
const row = (name, status, x = {}) => ({ name, scope: "local", kind: "computer", shown: "npx -y " + name, saved: "This project, just you", status, toolList: [], removable: true, ...x });
const MANY = [row("ready", "connected", { toolList: [tool("list_rows", true, "allow"), tool("drop_table", false)] }), row("nolist", "connected", { toolsFailed: "timed out" }), row("locked", "needs authentication", { kind: "web", shown: "https://x.example.com/mcp" }), row("asks", "pending", { scope: "project" }), row("off", "disabled"), row("no", "rejected"), row("bad", "failed", { why: "spawn ENOENT" }),
  row("same", "connected", { kind: "web", shown: "https://mcp.linear.app/mcp/" }), row("plugin:db-tools:query", "connected", { scope: "plugin", removable: false }), row("W".repeat(48), "connecting")];

test("CL7 each state of a connector on this computer has its words and its button; its page sends what is pressed to the runner; one at a web connector's address hides that one", skip, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors, ctx } = await site(b, { init: "window.__mcps = " + JSON.stringify(MANY) + ";" }), sent = () => p.evaluate(() => window.__calls.filter((c) => c[0] === "POST" && c[1] === "/mcp").map((c) => { const { project, ...x } = c[2]; return x; }));
    await openConnectors(p); await p.waitForSelector(LOCAL);
    const by = (l) => l.sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: "base" })); // (from A to Z)
    assert.deepEqual((await rowsOf(p)).slice(1), by([["ready", "Local", "Connected", "Manage"], ["nolist", "Local", "Tools didn’t load", "Reconnect"], ["locked", "Local", "Needs sign-in", "Sign in"], ["asks", "Local", "Waiting for approval", "Manage"], ["off", "Local", "Off", "Manage"], ["no", "Local", "Not used", "Manage"], ["bad", "Local", "Not working", "Reconnect"],
      ["same", "Local", "Connected", "Manage"], ["query", "From GitHub", "Connected", "Manage"], ["W".repeat(48), "Local", "Connecting…", "Manage"], ["Linear", "Web", "Hidden", "Manage"]]));
    assert.ok(await p.$eval('[data-row="local:off"]', (e) => e.classList.contains("is-off")));
    await p.click('.mcx-row[data-row="local:ready"] button'); await p.waitForSelector(".mcx-local .cx-tool"); assert.equal(await p.locator(".mcx-local .cx-tool").count(), 2);
    await shot(p, "7-local-page.png");
    await p.click('[data-cx="l-tool"][data-g="drop_table"][data-v="block"]'); await p.selectOption('[data-lgroup="all"]', "allow"); await p.click('[data-cx="l-disable"]'); await p.waitForSelector(".mcx .cx-note:has-text('ready is off.')");
    assert.deepEqual(await sent(), [{ action: "tool", server: "ready", tool: "drop_table", perm: "block" }, { action: "tool", server: "ready", tool: "*", perm: "allow" }, { action: "disable", server: "ready" }]);
    await p.click('[data-cx="l-remove"]'); await p.waitForSelector('[role="alertdialog"]'); assert.match(await p.innerText('[role="alertdialog"]'), /^Remove ready\?/); await p.keyboard.press("Escape"); assert.equal((await sent()).length, 3);
    await p.click('[data-cx="l-remove"]'); await p.click('[role="alertdialog"] [data-yes]'); await p.waitForSelector(".mcx-row[data-row]"); assert.equal((await sent()).at(-1).action, "remove");
    await p.click('.mcx-row[data-row="local:bad"] button'); await p.waitForSelector(".mcx .cx-note:has-text('bad: failed to connect.')"); assert.equal((await sent()).at(-1).action, "reconnect"); // (it read "Reconnected bad.")
    await p.click('.mcx-row[data-row="local:nolist"] button'); await p.waitForSelector(".mcx .cx-note:has-text('Reconnected nolist.')");
    const PLUG = '.mcx-row[data-row="local:plugin:db-tools:query"] button'; assert.equal(await p.getAttribute(PLUG, "aria-label"), "Manage query"); await p.click(PLUG); await p.click('[data-cx="l-disable"]'); await p.waitForFunction(() => document.querySelector(".mcx .cx-note").textContent === "query is off."); assert.deepEqual((await sent()).at(-1), { action: "disable", server: "plugin:db-tools:query" }); await p.click(".mks-page .cd-page-back"); // (its name as in its row)
    await p.click('.mcx-row[data-row="local:asks"] button'); await p.click('[data-cx="l-approve"]'); await p.waitForSelector(".mcx .cx-note:has-text('use asks')"); assert.equal((await sent()).at(-1).action, "approve"); await p.click(".mks-page .cd-page-back");
    await p.click('.mcx-row[data-row="c1"] button'); assert.match(await p.innerText(".mcx-m"), /Hidden: using the one on this computer\./); await p.click('[data-cx="l-unhide"]'); await p.waitForSelector(".mcx .cx-note:has-text('same on this computer is off.')"); assert.deepEqual((await sent()).at(-1), { action: "disable", server: "same" });
    assert.deepEqual(errors, []); await ctx.close();
  } finally { await b.close(); }
});

test("CL7b a web connector is Hidden only while the one on this computer at its address works or is connecting; while that one doesn't, chats use the web one and the page says how it stands", skip, async () => {
  const b = await chromium.launch(), at = (status) => [row("same", status, { kind: "web", shown: "https://mcp.linear.app/mcp/" })];
  try {
    const { p, errors, ctx } = await site(b, { init: "window.__mcps = " + JSON.stringify(at("connected")) + ";" }), said = {};
    for (const s of ["connected", "connecting", "failed", "needs authentication", "pending", "rejected", "disabled", "skipped"]) {
      await p.evaluate((l) => { window.__mcps = l; }, at(s)); await openConnectors(p); await p.waitForSelector(LOCAL);
      said[s] = (await rowsOf(p)).find((r) => r[0] === "Linear")[2]; await p.click('.mcx-row[data-row="c1"] button'); await p.waitForSelector(".mcx-m"); assert.equal(/Hidden: using the one on this computer/.test(await p.innerText(".mcx-m")), said[s] === "Hidden", s);
      // (Connecting when the page was opened: it follows it to its end by itself.)
      if (s === "connecting") { await p.click(".mks-page .cd-page-back"); await p.waitForSelector(LOCAL); await p.evaluate((l) => { window.__mcps = l; }, at("connected")); await p.waitForFunction((q) => [...document.querySelectorAll(q)].some((e) => /same/.test(e.textContent) && /Connected/.test(e.textContent)), LOCAL, { timeout: 15000 }); }
      await p.reload(); await p.waitForSelector('.gf-item[data-chat]');
    }
    const own = said.disabled; assert.notEqual(own, "Hidden"); assert.deepEqual(said, { connected: "Hidden", connecting: "Hidden", failed: own, "needs authentication": own, pending: own, rejected: own, disabled: own, skipped: own });
    assert.deepEqual(errors, []); await ctx.close();
  } finally { await b.close(); }
});

test("CL8 Hide my secret keys: under Turn off all connectors, on, its long words behind the (i); off and on are saved on this computer; a file that can't be written is said and the switch stays; not on the website", skip, async () => {
  const b = await chromium.launch(), hide = "window.__sec = []; Object.assign(window.gofartherDesktop.local, { connectorSecrets: async () => ({ hide: true }), setConnectorSecrets: async (x) => { if (window.__no) throw new Error(\"Error invoking remote method 'x': Error: The settings file can't be read.\"); window.__sec.push(x.hide); return { hide: x.hide }; } });";
  try {
    for (const dark of [false, true]) {
      const { p, errors, ctx } = await site(b, { init: hide, dark, W: 1280, H: 800 }); await openConnectors(p); await p.waitForSelector(LOCAL); await p.waitForSelector("[data-cx-sec]");
      const all = await p.locator("[data-cx-all]").boundingBox(), one = await p.locator("[data-cx-sec]").boundingBox(); assert.ok(one.y > all.y && Math.abs(one.x - all.x) < 1 && one.width === all.width, JSON.stringify([all, one]));
      assert.equal(await txt(p.locator(".mcx-sec")), "Hide my secret keys from connectors i"); assert.match(await p.getAttribute(".mcx-sec .cx-info", "data-tip"), /start without the keys, tokens and passwords/); assert.equal(await p.isChecked("[data-cx-sec]"), true);
      await shot(p, "8-hide" + (dark ? "-dark" : "") + ".png");
      await p.click(".mcx-sec .cx-info"); assert.equal(await p.isChecked("[data-cx-sec]"), true, "the (i) is no switch");
      await p.click("[data-cx-sec]"); await p.waitForSelector(".mcx .cx-note:has-text('your whole environment again')"); assert.equal(await p.isChecked("[data-cx-sec]"), false); await p.focus("[data-cx-sec]"); await p.keyboard.press("Space"); await p.waitForSelector(".mcx .cx-note:has-text('Secret keys are hidden')");
      assert.deepEqual(await p.evaluate(() => window.__sec), [false, true]);
      await p.evaluate(() => { window.__no = true; }); await p.click("[data-cx-sec]"); await p.waitForSelector(".mcx .cx-note:has-text(\"The settings file can't be read.\")"); assert.equal(await p.isChecked("[data-cx-sec]"), true);
      assert.deepEqual(errors, []); await ctx.close();
    }
  } finally { await b.close(); }
});

test("CL6 the page's code: no Claude, Anthropic or the old section's names; every new CSS rule starts with #gfApp; the dark sheet made again", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  const page = readFileSync(join(PUB, "coder-connectors.js"), "utf8") + readFileSync(join(PUB, "mate-connectors.js"), "utf8");
  const form = js.slice(js.indexOf("const CX_TRUST"), js.indexOf("// A FOLDER'S SHARED CONNECTORS ARE ASKED ABOUT ONCE"));
  for (const b of [page, form]) assert.doesNotMatch(b.replace(/\/\/.*$/gm, ""), /Claude|Anthropic|cx-lm-head|data-act="ladd"|Built in|Import/);
  const css = readFileSync(join(PUB, "coder.css"), "utf8");
  const block = css.slice(css.indexOf("/* THE CONNECTORS PAGE'S ONE LIST"), css.indexOf("/* /usage and folded"));
  for (const line of block.split("\n").filter((l) => l && !l.startsWith("/*") && !/^\s/.test(l) && !l.endsWith("*/"))) assert.match(line, /^(#gfApp |:is\(#gfApp, #gfGloopyApp\) |@media)/, line);
  assert.match(readFileSync(join(PUB, "coder-dark.css"), "utf8"), /cx-addmenu/);
});
