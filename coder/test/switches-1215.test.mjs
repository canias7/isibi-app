// SWITCHES, NEVER TICK BOXES (owner, 2026-12-15: "every on/off setting is a switch"). Every on/off checkbox on Coder's page
// carries the shared class cd-switch and role="switch" and is drawn as the sliding toggle; lists you pick from and one-off
// confirmations stay tick boxes, and are named here one by one so a new tick box has to be thought about.
// SWITCH_SHOT=<dir> saves the pages (light). The harness is the one in stepfold-1211.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS, LISTS, changeToolChoice, rowChoices, rowDefault } from "../container/coder-toolchoices.mjs";
import { openPermsPage } from "./pm-open-all.mjs";
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });
let pmChoices = {};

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
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: ['registry.npmjs.org'], deniedDomains: [], denyEnv: [], dirs: [],
    autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {}, sources: {}, ignored: [], problems: [], credPreset: 'standard', credHidden: ['/Users/ana/.ssh', '/Users/ana/.aws'], credOpen: [] };
  const SBX = { ok: true, status: { enabled: true, kind: 'seatbelt', why: '', cfg }, check: { ok: true, kind: 'seatbelt', why: '', deps: [] }, cfg, sources: {}, problems: [], protected: ['${FOLDER}/.coder/settings.json'] };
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
      if (path === '/sandbox' && q.method === 'GET') return { status: 200, body: SBX };
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage === 2, events: ev.slice(since), next: ev.length } }; }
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
      if (u.pathname === "/api/coder/tool-choices") { if (m === "POST") { const b = JSON.parse(req.postData() || "{}"); const r = changeToolChoice(pmChoices, b.id, b.value, b.list); if (r.choices) pmChoices = r.choices; } return j({ ok: true, rows: SHOWN_TOOL_ROWS.map(forLists), groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), lists: LISTS, github: [], choices: pmChoices }); }
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 30 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
        "GET /api/coder/settings": { prefs: { hookScriptCheck: true } },
        "POST /api/coder/settings": { prefs: (() => { try { return JSON.parse(req.postData() || "{}").prefs || {}; } catch { return {}; } })() },
        "GET /api/coder/connectors": { connectors: [{ id: "c1", name: "Linear", url: "https://mcp.linear.app/mcp", status: "ok", tools: [] }] },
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

const SHOT = process.env.SWITCH_SHOT || "";
const shot = async (p, n, el) => { if (!SHOT) return; mkdirSync(SHOT, { recursive: true }); await p.waitForTimeout(200); await (el || p).screenshot({ path: join(SHOT, n) }); };

// ── The rule in the code: every checkbox written into the page is a switch, or one of the named tick boxes. ──
// The tick boxes kept on purpose (2026-12-15): paused Gloopy's Vault confirmations, and the question cards. A connector's
// parts, imports and the feedback report's "Add the conversation" became switches the same day (owner: "on and off switch
// better"). The question cards went back to checkboxes the same day (owner: "the questions dont need switches lol, it was for
// the settings"): the answers you pick in a question are choices, not settings. Since the same afternoon they are drawn as
// round markers like the single-answer card (owner: "bro like this"), still checkboxes underneath (SW1b).
const TICK_BOXES = [
  [/id="cdSignSave"/, "Mate's sign-in card: save this sign-in to the Vault, a one-off confirmation (paused)"],
  [/id="cdPaySave"/, "Mate's payment card: save this card to the Vault, a one-off confirmation (paused)"],
  [/name = 'cdq' \+ i/, "Coder's question card with several answers: choices you pick in an answer, not a setting"],
  [/name="rcq' \+ k/, "Remote Control's copy of the question card with several answers: choices, not a setting"],
  [/class="cd-el-pick"><input type="checkbox"/, "a connector's question with several answers: choices, not a setting"],
];
const SRC = ["coder.js", "coder-plugins.js", "page-share.js", "app.js", "auth.js", "coder-perm.js"].filter((f) => existsSync(PUB + f)).map((f) => [f, readFileSync(PUB + f, "utf8")]);

test("SW1 code: every checkbox on the page is a switch (class cd-switch or a switch's own look, and role=switch) unless it is one of the named tick boxes", () => {
  const bad = [];
  let switches = 0;
  for (const [f, js] of SRC) {
    const lines = js.split("\n");
    lines.forEach((l, i) => {
      // A checkbox written as markup, or made with createElement and given its type.
      const re = /<input type="checkbox"[^>]*|<input type="' \+ type \+ '"[^>]*|\.type = 'checkbox';[^\n]*|'checkbox' : 'radio'/g;
      for (const m of l.matchAll(re)) {
        const at = m[0], near = l.slice(Math.max(0, m.index - 160), m.index + 400);
        if (TICK_BOXES.some(([r]) => r.test(near))) continue;
        if (/role="switch"|setAttribute\('role', 'switch'\)|\? 'class="cd-switch" role="switch" '/.test(at)) { switches++; continue; }
        bad.push(f + ":" + (i + 1) + ": " + at.slice(0, 120));
      }
    });
  }
  assert.deepEqual(bad, [], "an on/off setting is a switch (class=\"cd-switch\" role=\"switch\"), never a tick box; if it really picks from a list, name it in TICK_BOXES");
  assert.ok(switches >= 30, "the switches are found (" + switches + ")");
});

test("SW1b code: the question cards keep checkboxes for several answers, drawn as round markers like the single-answer card (owner, 2026-12-15: \"the questions dont need switches\", \"bro like this\")", () => {
  const js = readFileSync(PUB + "coder.js", "utf8");
  // Coder's own card: radios for one answer, checkboxes for several (a multi-select for screen readers).
  assert.match(js, /const kind = q\.multi \? 'checkbox' : 'radio', name = 'cdq' \+ i \+ '-' \+ k;/);
  assert.match(js, /'<label class="cd-ask-row"><input type="' \+ kind \+ '" name="' \+ name \+ '"/);
  assert.match(js, /'<label class="cd-ask-row cd-ask-other"><input type="' \+ kind \+ '" name="' \+ name \+ '"/);
  // Remote Control's copy of the card.
  assert.match(js, /'<label class="cd-rcv-opt"><input type="' \+ \(q\.multi \? 'checkbox' : 'radio'\) \+ '" name="rcq' \+ k \+ '"/);
  // A connector's question with several answers.
  assert.match(js, /'<label class="cd-el-pick"><input type="checkbox" value="' \+ esc\(v\) \+ '"/);
  // None of them is a switch, and the switch's spacing rules for them are gone.
  assert.doesNotMatch(js, /sw = q\.multi \? ' class="cd-switch"/);
  assert.doesNotMatch(js, /\(q\.multi \? ' class="cd-switch" role="switch"' : ''\)/);
  assert.doesNotMatch(js, /cd-el-pick"><input type="checkbox" class="cd-switch"/);
  const css = readFileSync(PUB + "coder.css", "utf8");
  assert.doesNotMatch(css, /\.cd-ask-row > input\.cd-switch|\.cd-rcv-opt > input\.cd-switch/);
  // Drawn as the radio's round marker, not a square tick box: on all three cards, in light and dark.
  assert.match(css, /#gfApp \.cd-ask-row > input\[type="checkbox"\], :is\(#gfApp, body\) \.cd-rcv-opt > input\[type="checkbox"\], #gfApp \.cd-el-pick > input\[type="checkbox"\] \{ -webkit-appearance: none; appearance: none; box-sizing: border-box; border-radius: 50%; border: 1px solid #767676; background: #fff;/);
  assert.match(css, /#gfApp \.cd-ask-row > input\[type="checkbox"\] \{ width: 17px; height: 17px;/, "the single-answer card's size");
  assert.match(css, /:checked \{ border-color: #1e1e1e; background: #1e1e1e; box-shadow: inset 0 0 0 2\.5px #fff; \}/, "picked: a dark ring and a dark dot");
  assert.match(css, /@media \(--gf-dark\) \{\n  #gfApp \.cd-ask-row > input\[type="checkbox"\][^\n]*\{ border-color: #818181; background: #3b3b3b; \}/, "dark: like the browser's dark radio");
  assert.match(readFileSync(PUB + "coder-dark.css", "utf8"), /\.cd-ask-row > input\[type="checkbox"\]:checked[^\n]*\{ border-color: #f0f0f0; background: #f0f0f0; box-shadow: inset 0 0 0 2\.5px #3b3b3b; \}/);
});

test("SW2 code: the settings' on/off rows use the shared switch: the Permissions page's Check every Always allow command, the Sandbox page, Settings General, voice, Remote Control, connectors, plugins and the share box", () => {
  const js = readFileSync(PUB + "coder.js", "utf8"), pl = readFileSync(PUB + "from-github.js", "utf8"), sh = readFileSync(PUB + "page-share.js", "utf8");
  // (The Permissions page's switch since 2026-12-15: Check every Always allow command. Its Auto check of hook scripts became
  // a special permission, Ask or Never, that day.)
  assert.match(js, /<label class="cd-tl-sw"><input type="checkbox" class="cd-switch" role="switch" id="cdPmGuardAll"/);
  assert.doesNotMatch(js, /cdTlHookCheck/);
  assert.match(js, /const sw = \(type, attrs, on, off, title, text\) => '<label class="cd-notify-sw"><input type="' \+ type \+ '" ' \+ \(type === 'checkbox' \? 'class="cd-switch" role="switch" ' : ''\)/);
  for (const id of ["cdSetPlugSync", "cdSetSbxStrict", "cdSetStop", "cdSetPlanClear", "cdSetSuggest", "cdSetCodeMode", "cdSetEditDiff", "cdSetBrowser", "gsCardDefault", "gsCardForget", "cdLscDone", "cdLscWt", "cdSetAwake"])
    assert.match(js, new RegExp('<input type="checkbox" class="cd-switch" role="switch" id="' + id + '"'), id);
  for (const f of ["mate-connectors.js", "coder-connectors.js"]) assert.match(readFileSync(PUB + f, "utf8"), /<input type="checkbox" class="cd-switch" role="switch" data-cx-/, f);
  for (const k of ["enabled", "autoSubmit", "live"]) assert.match(js, new RegExp('<input type="checkbox" class="cd-switch" role="switch" data-voice-set="' + k + '"'));
  assert.match(js, /const row = \(id, on, title, text\) => '<label class="cd-notify-sw"><input type="checkbox" class="cd-switch" role="switch" id="'/);
  // (The plugins' own settings, and "Use it on this computer": From GitHub's page since 2026-12-27.)
  assert.match(pl, /<input type="checkbox" class="cd-switch" role="switch" id="' \+ id/);
  assert.match(pl, /<input type="checkbox" class="cd-switch" role="switch" id="fgHere"/);
  assert.equal((pl.match(/type="checkbox"/g) || []).length, 2);
  assert.equal((sh.match(/el\('input', 'cd-switch'\); \w+\.type = 'checkbox'; \w+\.setAttribute\('role', 'switch'\);/g) || []).length, 3);
  // One look, light and dark: the shared rules draw any input.cd-switch, inside #gfApp or not (the plugin panels sit on the body).
  const css = readFileSync(PUB + "coder.css", "utf8"), dark = readFileSync(PUB + "coder-dark.css", "utf8");
  assert.match(css, /, input\.cd-switch\[type="checkbox"\] \{ -webkit-appearance: none; appearance: none;[^}]*width: 36px; height: 20px;/);
  assert.match(css, /input\.cd-switch\[type="checkbox"\]:checked::after \{ left: 18px; \}/);
  assert.match(css, /input\.cd-switch\[type="checkbox"\]:focus-visible \{ outline: 2px solid #1680f3;/);
  assert.match(dark, /input\.cd-switch\[type="checkbox"\], \.cx-switch span \{ background: #6c6c6c; \}/);
  // The page served on its own (a shared page's Share box) draws it too, in its own colours.
  const page = readFileSync(new URL("../src/coder-page.mjs", import.meta.url), "utf8");
  assert.match(page, /input\.cd-switch\{-webkit-appearance:none;appearance:none;[^}]*background:var\(--sw\)/);
});

// ── On the page: each settings page's checkboxes are switches, drawn as switches. ──
const looks = (p, scope) => p.evaluate((sc) => [...document.querySelectorAll(sc + ' input[type="checkbox"]')].filter((x) => x.offsetParent || x.getClientRects().length).map((x) => {
  const st = getComputedStyle(x), lab = x.closest("label");
  return { name: ((lab && lab.querySelector("b")) || lab || x).textContent.trim().slice(0, 60) || x.getAttribute("aria-label") || x.id, role: x.getAttribute("role"), aria: x.getAttribute("aria-checked"), app: st.appearance, w: st.width, h: st.height };
}), scope);
const allSwitches = (rows, where) => {
  assert.ok(rows.length > 0, where + ": the switches are there");
  for (const r of rows) { assert.equal(r.role, "switch", where + ": " + r.name); assert.equal(r.app, "none", where + ": " + r.name + " is drawn, not a tick box"); assert.equal(r.w, "36px", where + ": " + r.name); assert.equal(r.h, "20px", where + ": " + r.name); }
};

test("SW3 page: Permissions (Special permissions), the Sandbox page (Overrides, Config), Settings General and Connectors show switches only, they turn on and off by click and by Space, and nothing else changed", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, 1280, 900);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    // Permissions: Special permissions' Check every Always allow command (the page's only switch since 2026-12-15).
    // (Permissions, in the sidebar under More since 2026-12-17.)
    await openPermsPage(p);
    const guard = p.locator("#cdPmGuardAll");
    await guard.waitFor({ timeout: 15000 });
    allSwitches(await looks(p, ".cd-pm"), "Permissions");
    assert.equal(await guard.isChecked(), true);
    await guard.evaluate((el) => el.closest(".cd-pm-fold").scrollIntoView({ block: "center" }));
    await shot(p, "01-permissions-special.png");
    await guard.focus(); await p.keyboard.press("Space");
    await p.waitForFunction(() => !document.querySelector("#cdPmGuardAll").checked && !document.querySelector("#cdPmGuardAll").disabled);
    await shot(p, "01b-permissions-special-off.png");
    // Settings, General.
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await p.waitForSelector("#cdSetStop");
    allSwitches(await looks(p, ".cd-settings"), "Settings, General");
    await p.locator("#cdSetStop").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(p, "02-settings-general.png");
    await p.keyboard.press("Escape");
    // The Sandbox page.
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click('.gf-item[data-chat="local-hk1"]');
    await p.waitForSelector("#cdIn");
    await sendText(p, "/sandbox");
    await p.waitForFunction(() => !!document.querySelector(".cd-sbx [data-sbx-pane]"), null, { timeout: 15000 });
    for (const k of ["over", "config"]) {
      await p.click('.cd-sbx [data-sbx-tab="' + k + '"]');
      await p.waitForSelector('.cd-sbx [data-sbx-pane="' + k + '"]');
      allSwitches(await looks(p, ".cd-sbx"), "Sandbox, " + k);
    }
    assert.equal(await p.isChecked("#cdSbxCred"), true);
    await p.locator("#cdSbxCred").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(p, "03-sandbox-config.png");
    await p.click('.cd-sbx [data-sbx-tab="over"]');
    await shot(p, "04-sandbox-overrides.png");
    // The Mode tab keeps its round choices (one of three, not on/off).
    await p.click('.cd-sbx [data-sbx-tab="mode"]');
    assert.equal(await p.locator('.cd-sbx input[name="cdSbxMode"][type="radio"]').count(), 3);
    await p.keyboard.press("Escape");
    // Connectors: Turn off all connectors.
    await p.click("#cdSidePlugins");
    await p.click('[data-mks-top="connectors"]');
    await p.waitForSelector("[data-cx-all]", { timeout: 15000 });
    allSwitches(await looks(p, ".cx-alloff"), "Connectors");
    await p.click(".cx-alloff b");
    assert.equal(await p.isChecked("[data-cx-all]"), true);
    await p.locator("[data-cx-all]").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(p, "05-connectors-all-off.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
