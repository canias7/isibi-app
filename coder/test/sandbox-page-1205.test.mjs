// THE SANDBOX ON THE PAGE (2026-12-05, piece D of the sandbox job; the sandboxing docs: "/sandbox … opens the sandbox panel
// with three tabs": Mode, Overrides ("Strict sandbox mode"), Config, and a Dependencies tab when something is missing, the
// only tab when the sandbox cannot start). What the page draws from the runner's contract: the `sandbox` event (the chat's
// "Sandboxed" mark, a note when it cannot start), a `bash` step's `outside` ("outside the sandbox" on its "Ran …" line),
// the two cards (`permission` with tool "sandbox_host": "Allow this site?"; a bash card with `outside`: "Run outside the
// sandbox?"), a result's `violations`, and the three runner routes (GET and POST /sandbox, POST /sandbox/test).
// The owner's decisions, 2026-12-05: the site card has Allow (for this chat) and Deny only, the lasting list is "Allowed
// sites" in /sandbox; "run without asking" is off until picked; Strict turns the retry off; the sandbox is off by default.
//
// In the browser, with the desktop bridge stubbed and a stub runner that speaks the contract. The page is read while it
// redraws: every check is an in-page waitForFunction on the live elements, never a kept handle.
//   SBX_SHOTS=<folder>  also writes the owner's screenshots there (light, then "14-dark-…").
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS, LISTS, rowChoices, rowDefault, changeToolChoice } from "../container/coder-toolchoices.mjs";
import { pmPick } from "./pm-open-all.mjs";
// (The Permissions page of 2026-12-15 gets each row with what it offers and starts on in each list, as the Worker sends it.)
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });
const toolStore = { choices: {}, posts: [] };

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");

test("SP1 the page's own words and wiring: /sandbox in the / list and both command paths, the runner's three routes, the two fixed sentences, no vendor names", () => {
  assert.match(PAGE, /\['\/sandbox', 'Open the sandbox panel: [^']+'\]/, "in the / list");
  const names = [...PAGE.matchAll(/\['(\/[a-z-]+)', '/g)].map((m) => m[1]);
  assert.ok(names.indexOf("/sandbox") > names.indexOf("/rewind") && names.indexOf("/sandbox") < names.indexOf("/scheduled"), "in its place in the alphabet");
  assert.equal((PAGE.match(/sandboxCmd\((?:text|t)\.replace\(/g) || []).length, 2, "typed in a local chat and anywhere else");
  assert.match(PAGE, /LOCAL_HERE_CMDS = [^\n]*\|sandbox\|/);
  assert.match(PAGE, /ltCall\(p\.id, 'GET', '\/sandbox'\)/); assert.match(PAGE, /localCall\('POST', '\/sandbox', body\)/); assert.match(PAGE, /localCall\('POST', '\/sandbox\/test', \{\}\)/);
  assert.match(PAGE, /Sandbox settings can’t be changed here\. Higher-priority settings override them\./);
  assert.match(PAGE, /'Sandbox settings not changed: '/);
  assert.match(PAGE, /The sandbox is not available on Windows\. Commands run without it\./);
  // The site card and the retry card: Allow and Deny only.
  assert.match(PAGE, /if \(e\.tool === 'sandbox_host'\) return \[\['yes', '[^']+'\], \['no', 'Deny'\]\];/);
  assert.match(PAGE, /e\.outside === 'retry'\) return \[\['yes', '[^']+'\], \['no', 'Deny'\]\];/);
  for (const [name, text] of [["coder.js", PAGE], ["coder.css", CSS], ["coder-dark.css", DARK]]) assert.equal(/Claude|Anthropic/.test(text), false, "no vendor names in " + name);
  assert.match(DARK, /\.cd-sbx-out \{/, "the dark sheet was made again");
});

// ── In the browser ───────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.SBX_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const PROTECTED = ["/Users/ana/projects/shop/.coder/settings.json", "/Users/ana/projects/shop/.coder/settings.local.json", "/Users/ana/projects/shop/.coder/skills", "/Users/ana/projects/shop/.coder/hooks", "/Users/ana/projects/shop/.mcp.json", "/Users/ana/projects/shop/.git/hooks", "/Users/ana/projects/shop/.git/config", "/Users/ana/projects/shop/.zshrc", "/Users/ana/projects/shop/.bashrc", "/Users/ana/.coder"];
const TEST_LINES = ["Sandbox self-test · macOS 15.1 · Seatbelt · 2026-12-05 14:02", "PASS 01 the sandbox starts", "PASS 02 write inside the folder", "PASS 03 write to your home folder is refused (Operation not permitted)", "PASS 04 write to /etc is refused", "PASS 05 settings file in the folder is locked", "PASS 06 new .zshrc in the folder is refused", "PASS 07 .git/hooks is locked", "PASS 08 a private folder cannot be read", "PASS 09 temp folder works ($TMPDIR)", "PASS 10 a blocked variable is gone", "PASS 11 no way out around the gatekeeper (curl --noproxy)", "PASS 12 an allowed site is reached (https://example.com)", "PASS 13 a site not on the list is stopped", "PASS 14 git over https works (git ls-remote)", "PASS 15 a local server on this Mac is not reachable", "FAIL 16 opening an app is refused (open -a Calculator): the app opened", "PASS 17 a long zsh command with a background job runs clean", "PASS 18 a command typed with ! runs outside", "RESULT 17 of 18 passed"];

/**
 * THE STUB RUNNER, speaking the contract. `o`: platform; cfg (over the defaults, the sandbox off); check (the engine's
 * check, default ok on Seatbelt); userStrict (the person's own allowUnsandboxedCommands false: a folder's file cannot
 * undo it); fixedSites (allowed sites from another settings file: the local file cannot remove them); saveFail (POST
 * answers { ok: false, said }); testAsNotes (the self-test puts its lines in the chat as notes, no `lines` in the answer).
 * A turn's steps follow its message: "site" (a sandboxed npm install meets a new site: the card), "retry" (a command
 * fails inside, with a violation, and asks to run outside), "outside" (one sandboxed command, one the settings exclude).
 */
const bridge = (o) => `(() => { window.__calls = []; const O = ${JSON.stringify(o)};
  const cfg = Object.assign({ enabled: false, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: ['/Users/ana/.ssh', '/Users/ana/.aws'], allowRead: [], allowedDomains: ['registry.npmjs.org', 'github.com'], deniedDomains: [], denyEnv: ['GITHUB_TOKEN'], dirs: [],
    autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {}, sources: {}, ignored: [], problems: [] }, O.cfg || {});
  if (O.userStrict) { cfg.allowUnsandboxed = false; cfg.sources = Object.assign({}, cfg.sources, { allowUnsandboxed: 'user' }); }
  const check = O.check || { ok: true, kind: 'seatbelt', why: '', deps: [] };
  const sandbox = () => ({ ok: true, status: { enabled: cfg.enabled, kind: check.kind || null, why: check.why || '', cfg }, check, cfg, sources: cfg.sources, problems: cfg.problems, protected: ${JSON.stringify(PROTECTED)} });
  let ev = [], last = null, script = '', stage = 0, ans = {}, done = false, n = 0, turn = 0, runs = {}, sfx = '';
  const B = (k) => 't' + turn + k, P = (k) => k + sfx;
  const at = () => Date.now() + (n++);
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: at() }, x)); };
  const sbxEv = () => ({ type: 'sandbox', on: cfg.enabled, kind: check.kind || '', mode: cfg.autoAllow ? 'auto' : 'regular', strict: cfg.allowUnsandboxed === false, available: check.ok !== false, why: check.why || '', problems: cfg.problems });
  const step = () => {
    if (done) return;
    if (script === 'site') {
      if (stage === 0) { push({ type: 'bash', id: B('b1'), command: 'npm install', desc: 'Install the packages', sandboxed: true, outside: '' }, { type: 'permission', pid: P('p1'), tool: 'sandbox_host', host: 'registry.yarnpkg.com', port: 443, what: 'npm install' }); stage = 1; }
      else if (ans[P('p1')]) { ans.p1 = ans[P('p1')]; push({ type: 'permanswer', pid: P('p1'), choice: ans.p1 }, { type: 'result', id: B('b1'), code: ans.p1 === 'yes' ? 0 : 1, output: ans.p1 === 'yes' ? 'added 212 packages in 9s' : 'npm ERR! request to https://registry.yarnpkg.com/left-pad failed' }, { type: 'done', text: ans.p1 === 'yes' ? 'The packages are installed.' : 'The install could not reach registry.yarnpkg.com.' }); done = true; }
    } else if (script === 'retry') {
      if (stage === 0) { push({ type: 'bash', id: B('b1'), command: 'npm install -g pnpm', desc: 'Install pnpm', sandboxed: true, outside: '' }, { type: 'result', id: B('b1'), code: 1, output: 'npm ERR! EPERM: operation not permitted, mkdir /usr/local/lib/node_modules/pnpm', violations: ['file-write-create /usr/local/lib/node_modules/pnpm (Operation not permitted)'] },
        { type: 'permission', pid: P('p2'), id: B('b2'), tool: 'bash', outside: 'retry', desc: 'Install pnpm for this Mac', lines: ['npm install -g pnpm'], rules: ['Bash(npm install *)'] }); stage = 1; }
      else if (ans[P('p2')]) { ans.p2 = ans[P('p2')]; push({ type: 'permanswer', pid: P('p2'), choice: ans.p2 }); if (ans.p2 === 'yes') push({ type: 'bash', id: B('b2'), command: 'npm install -g pnpm', desc: 'Install pnpm for this Mac', sandboxed: false, outside: 'retry' }, { type: 'result', id: B('b2'), code: 0, output: 'added 1 package in 2s' }); push({ type: 'done', text: ans.p2 === 'yes' ? 'pnpm is installed.' : 'pnpm was not installed.' }); done = true; }
    } else if (script === 'strict' || script === 'strictold') {
      const told = 'dangerouslyDisableSandbox was ignored: the owner turned off running commands outside the sandbox (strict sandbox mode), so this command ran inside it. Do not ask again; the owner can change what the sandbox allows with /sandbox.';
      push({ type: 'bash', id: B('b1'), command: 'touch ~/strict-outside-test.txt', desc: 'Create test file in home directory', sandboxed: true, outside: '' }, { type: 'result', id: B('b1'), code: 1, output: 'Exit code 1\\ntouch: cannot touch /Users/ana/strict-outside-test.txt: Read-only file system' },
        { type: 'bash', id: B('b2'), command: 'touch ~/strict-outside-test.txt', desc: 'Retry touch outside the sandbox', sandboxed: true, outside: '' }, Object.assign({ type: 'result', id: B('b2'), code: 1, output: 'Exit code 1\\ntouch: cannot touch /Users/ana/strict-outside-test.txt: Read-only file system' }, script === 'strict' ? { sandboxNote: 'Strict sandbox mode is on, so this ran inside the sandbox.' } : { violations: [told, 'file-write-create /Users/ana/strict-outside-test.txt'] }),
        { type: 'done', text: 'The touch failed both times.' }); done = true;
    } else if (script === 'outside') {
      push({ type: 'bash', id: B('b1'), command: 'npm test', desc: 'Run the tests', sandboxed: true, outside: '' }, { type: 'result', id: B('b1'), code: 0, output: '12 passing' }, { type: 'text', text: 'The tests pass. Checking the containers.' },
        { type: 'bash', id: B('b2'), command: 'docker ps', sandboxed: false, outside: 'excluded' }, { type: 'result', id: B('b2'), code: 0, output: 'CONTAINER ID   IMAGE' }, { type: 'done', text: 'Both ran.' }); done = true;
    } else { push({ type: 'done', text: 'Done here.' }); done = true; }
  };
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: O.platform || 'darwin' }), recent: async () => [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/sandbox' && q.method === 'GET') return { status: 200, body: sandbox() };
      if (path === '/sandbox' && q.method === 'POST') { const b = q.body || {};
        if (O.saveFail) return { status: 200, body: { ok: false, said: O.saveFail } };
        if (typeof b.enabled === 'boolean') cfg.enabled = b.enabled;
        if (typeof b.autoAllow === 'boolean') cfg.autoAllow = b.autoAllow;
        if (typeof b.allowUnsandboxed === 'boolean' && !O.userStrict) cfg.allowUnsandboxed = b.allowUnsandboxed;
        if (b.credPreset === 'none' || b.credPreset === 'standard') { cfg.credPreset = b.credPreset; cfg.credHidden = b.credPreset === 'none' ? [] : ((O.cfg && O.cfg.credHidden) || []); cfg.credOpen = b.credPreset === 'none' ? [] : ((O.cfg && O.cfg.credOpen) || []); }
        if (Array.isArray(b.allowedDomains)) cfg.allowedDomains = [...new Set([...(O.fixedSites || []), ...b.allowedDomains])];
        return { status: 200, body: { ok: true } }; }
      if (path === '/sandbox/test') { if (O.testAsNotes) { for (const l of ${JSON.stringify(TEST_LINES)}) push({ type: 'note', text: l }); return { status: 200, body: { ok: true } }; } return { status: 200, body: { ok: true, lines: ${JSON.stringify(TEST_LINES)} } }; }
      if (path === '/turn') { last = q.body; script = String(q.body.text || '').trim(); stage = 0; ans = {}; done = false; ev = []; turn++; runs[script] = (runs[script] || 0) + 1; sfx = runs[script] > 1 ? '-' + runs[script] : ''; push({ type: 'user', text: q.body.shown || q.body.text }, sbxEv()); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = q.body.choice; return { status: 200, body: { ok: true } }; }
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: Object.assign({ running: !done, events: ev.slice(since), next: ev.length }, done ? { result: { status: 'done', messages: [...(last.messages || []), { role: 'user', content: last.text }, { role: 'assistant', content: 'ok' }] } } : {}) }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/projects/shop", mode: "default", turn: 2, at: Date.now(), status: "idle" };

/** The page with a local chat open (`web`: a plain browser, no desktop bridge, an older chat on a repository open). */
async function site(browser, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: o.dark ? "dark" : "light" });
  if (o.dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch {} }); // (Dark is chosen on the device since 2026-12-11; the computer's own setting is no longer followed.)
  if (!o.web) await ctx.addInitScript(bridge(o));
  const errors = [];
  const meta = { ...LOCALP };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: meta });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") {
        if (m === "POST") { const b = JSON.parse(req.postData() || "{}"); const r = changeToolChoice(toolStore.choices, b.id, b.value, b.list || "manual"); if (!r.error) { toolStore.choices = r.choices; toolStore.posts.push(b); } }
        return j({ ok: true, rows: SHOWN_TOOL_ROWS.map(forLists), groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), github: [], lists: LISTS, choices: toolStore.choices });
      }
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }, ...(o.web ? [{ id: "cloud1", title: "An older chat", repo: "ana/shop", at: Date.now() - 5000 }] : [])] },
        "GET /api/coder/projects/cloud1": { project: { id: "cloud1", name: "shop", repo: "ana/shop", title: "An older chat", base: "main", branch: "coder/older", mode: "default", turn: 1, at: Date.now(), status: "idle" }, events: [{ type: "user", text: "Hello" }, { type: "done", text: "Hi." }], messages: [], queue: [] },
        ["GET " + P]: { project: meta, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total in cart.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }], queue: [] },
        "GET /api/coder/settings": { prefs: o.prefs || {} },
        // (A save answers with what was saved, as the Worker does: the Permissions page's Auto switch, 2026-12-15.)
        "POST /api/coder/settings": { prefs: { ...(o.prefs || {}), ...((() => { try { return JSON.parse(req.postData() || "{}").prefs; } catch { return {}; } })() || {}) } },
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
  await p.click('.gf-item[data-chat="' + (o.web ? "cloud1" : "local-shop1") + '"]');
  await p.waitForSelector("#cdIn");
  const shot = async (name) => { if (SHOTS) { await p.waitForTimeout(150); await p.screenshot({ path: join(SHOTS, (o.dark ? "14-dark-" : "") + name + ".png") }); } };
  return { p, errors, shot, close: () => ctx.close() };
}
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
/** Waits until the live page says so; the text of what it then shows comes back. Never a handle. */
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 }).then((h) => h.jsonValue());
const panelText = (p) => p.evaluate(() => { const x = document.querySelector(".cd-sbx"); return x ? x.textContent : ""; });
const calls = (p, method, path) => p.evaluate(([m, pa]) => window.__calls.filter((c) => c[0] === m && c[1] === pa).map((c) => c[2]), [method, path]);
const openPanel = async (p) => { await send(p, "/sandbox"); await p.waitForFunction(() => !!document.querySelector(".cd-sbx [data-sbx-pane]")); };
const tab = async (p, k) => { await p.click('.cd-sbx [data-sbx-tab="' + k + '"]'); await p.waitForFunction((x) => { const b = document.querySelector('.cd-sbx [data-sbx-tab="' + x + '"]'); return !!b && b.getAttribute("aria-selected") === "true" && !!document.querySelector('.cd-sbx [data-sbx-pane="' + x + '"]'); }, k); };
const modeNow = (p) => p.evaluate(() => { const r = document.querySelector('.cd-sbx input[name="cdSbxMode"]:checked'); return r ? r.value : ""; });

test("SP2 /sandbox opens the panel: off by default, three tabs; picking a mode saves it for the folder and the chat gets its Sandboxed mark; Strict; Config's lists and the Allowed sites list", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, shot } = await site(browser);
    // The / list offers it.
    await p.fill("#cdIn", "/sand");
    assert.match(await until(p, () => { const x = document.querySelector('.cd-slash [data-slash="/sandbox"]'); return x ? x.textContent : false; }), /\/sandboxOpen the sandbox panel/);
    await p.fill("#cdIn", "");
    await openPanel(p);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".cd-sbx [data-sbx-tab]")].map((b) => b.textContent)), ["Mode", "Overrides", "Config"]);
    assert.equal(await modeNow(p), "off", "off until turned on");
    let t = await panelText(p);
    assert.match(t, /○ Off/); assert.match(t, /Off.*On, ask as usual.*On, run sandboxed commands without asking/s);
    assert.match(t, /Saved for this folder in \.coder\/settings\.local\.json/);
    assert.equal(await p.evaluate(() => !!document.querySelector("#cdSbxChip")), false, "no mark while it is off");
    assert.equal((await calls(p, "POST", "/sandbox")).length, 0, "opening saves nothing");
    await shot("01-panel-mode-off");
    // Run without asking: one click, saved, read back, said; the chat is marked.
    await p.click('.cd-sbx input[name="cdSbxMode"][value="auto"]');
    await p.waitForFunction(() => /Saved: on, sandboxed commands run without asking/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
    assert.deepEqual((await calls(p, "POST", "/sandbox")).map((b) => [b.enabled, b.autoAllow, b.project]), [[true, true, "local-shop1"]]);
    assert.equal(await modeNow(p), "auto");
    assert.match(await panelText(p), /✔ On · built into macOS/);
    assert.match(await until(p, () => { const c = document.querySelector("#cdSbxChip"); return c ? c.textContent + "|" + c.dataset.tip : false; }), /^Sandboxed\|Commands in this chat run inside the sandbox, without asking\./);
    await shot("02-panel-mode-run-without-asking");
    // Ask as usual.
    await p.click('.cd-sbx input[name="cdSbxMode"][value="regular"]');
    await p.waitForFunction(() => /Saved: on, Coder asks as usual/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
    assert.deepEqual((await calls(p, "POST", "/sandbox")).slice(-1).map((b) => [b.enabled, b.autoAllow]), [[true, false]]);
    // Overrides: Strict sandbox mode is allowUnsandboxed false.
    await tab(p, "over");
    assert.equal(await p.evaluate(() => document.querySelector("#cdSbxStrict").checked), false);
    assert.match(await panelText(p), /may ask to run it again outside it.*Strict sandbox mode.*No retry outside the sandbox.*A command you type yourself with ! runs outside the sandbox/s);
    await p.click("#cdSbxStrict");
    await p.waitForFunction(() => /Saved: strict, no retry outside the sandbox/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || "") && document.querySelector("#cdSbxStrict").checked);
    assert.deepEqual((await calls(p, "POST", "/sandbox")).slice(-1).map((b) => b.allowUnsandboxed), [false]);
    assert.match(await until(p, () => { const c = document.querySelector("#cdSbxChip"); return c && /strict/.test(c.dataset.tip) ? c.dataset.tip : false; }), /strict: no retry outside it/);
    await shot("03-panel-overrides-strict");
    // Config: what is allowed, read from the runner; the Allowed sites list is the one thing changed here.
    await tab(p, "config");
    const lists = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll(".cd-sbx [data-sbx-list]")].map((k) => [k.dataset.sbxList, [...k.querySelectorAll("li code")].map((c) => c.textContent)])));
    assert.deepEqual(lists["allowed-sites"], ["registry.npmjs.org", "github.com"]);
    assert.deepEqual(lists["commands-can-change-files-in"], ["/Users/ana/projects/shop (this folder)", "A temp folder ($TMPDIR)"]);
    // (Locked is said shortly since 2026-12-05: each name once, the few other places by their full path; test/bang-local-1205.test.mjs.)
    assert.equal(lists.locked.length, PROTECTED.length); assert.ok(lists.locked.includes(".git/hooks")); assert.ok(lists.locked.includes("/Users/ana/.coder"));
    assert.deepEqual(lists["hidden-from-commands"], ["/Users/ana/.ssh", "/Users/ana/.aws"]);
    assert.deepEqual(lists["variables-removed"], ["GITHUB_TOKEN"]);
    assert.equal(await p.evaluate(() => document.querySelectorAll('.cd-sbx [data-sbx-list="locked"] [data-sbx-del]').length), 0, "only the sites can be removed");
    assert.match(await panelText(p), /any other site asks you first/);
    await shot("04-panel-config");
    // A site added (a pasted address is cut to its name), one that is not a name refused, one removed.
    await p.fill(".cd-sbx-add input", "https://API.Stripe.com/v1/charges"); await p.press(".cd-sbx-add input", "Enter");
    await p.waitForFunction(() => /Saved: api\.stripe\.com added to Allowed sites/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
    assert.deepEqual((await calls(p, "POST", "/sandbox")).slice(-1).map((b) => b.allowedDomains), [["registry.npmjs.org", "github.com", "api.stripe.com"]]);
    await p.fill(".cd-sbx-add input", "not a site"); await p.press(".cd-sbx-add input", "Enter");
    await p.waitForFunction(() => /That is not a site name/.test((document.querySelector(".cd-sbx-err") || {}).textContent || ""));
    assert.equal((await calls(p, "POST", "/sandbox")).length, 4, "nothing sent for it");
    await p.fill(".cd-sbx-add input", "*.example.com"); await p.press(".cd-sbx-add input", "Enter");
    await p.waitForFunction(() => /\*\.example\.com added/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
    await p.click('.cd-sbx [data-sbx-del="github.com"]');
    await p.waitForFunction(() => /github\.com removed from Allowed sites/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.cd-sbx [data-sbx-list="allowed-sites"] li code')].map((c) => c.textContent)), ["registry.npmjs.org", "api.stripe.com", "*.example.com"]);
    // The window stays through the chat's redraws, and closes with Esc.
    await p.evaluate(() => window.dispatchEvent(new Event("resize")));
    assert.equal(await p.evaluate(() => !!document.querySelector(".cd-sbx")), true);
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector(".cd-sbx"));
    // A word after /sandbox that is not "test".
    await send(p, "/sandbox on");
    await until(p, () => /Use \/sandbox to open the sandbox panel, or \/sandbox test/.test(document.body.textContent));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SP3 what cannot be changed: a save the runner refuses (\"not changed: …\"), the person's own Strict a folder cannot undo and a site from another file (\"can't be changed here\")", skip, async () => {
  const browser = await chromium.launch();
  try {
    let s = await site(browser, { saveFail: "the file .coder/settings.local.json could not be written (it is read-only)" });
    await openPanel(s.p);
    await s.p.click('.cd-sbx input[name="cdSbxMode"][value="regular"]');
    assert.equal(await until(s.p, () => (document.querySelector(".cd-sbx-err") || {}).textContent || false), "Sandbox settings not changed: the file .coder/settings.local.json could not be written (it is read-only).");
    assert.equal(await modeNow(s.p), "off", "the switch shows what is really set");
    assert.equal(await s.p.evaluate(() => !!document.querySelector("#cdSbxChip")), false);
    assert.deepEqual(s.errors, []); await s.close();

    s = await site(browser, { cfg: { enabled: true }, userStrict: true, fixedSites: ["github.com"] });
    await openPanel(s.p); await tab(s.p, "over");
    assert.deepEqual(await s.p.evaluate(() => { const x = document.querySelector("#cdSbxStrict"); return [x.checked, x.disabled, document.querySelector(".cd-sbx [data-sbx-locked]").textContent]; }), [true, true, "Sandbox settings can’t be changed here. Higher-priority settings override them."]);
    await tab(s.p, "config");
    await s.p.click('.cd-sbx [data-sbx-del="github.com"]');
    assert.equal(await until(s.p, () => (document.querySelector(".cd-sbx-err") || {}).textContent || false), "Sandbox settings can’t be changed here. Higher-priority settings override them.");
    assert.ok(await s.p.evaluate(() => [...document.querySelectorAll('.cd-sbx [data-sbx-list="allowed-sites"] li code')].some((c) => c.textContent === "github.com")), "still listed");
    assert.deepEqual(s.errors, []);
  } finally { await browser.close(); }
});

test("SP4 where there is no sandbox: Windows (said, switches shown and off), a plain browser, and a computer where it cannot start (only \"What is missing\")", skip, async () => {
  const browser = await chromium.launch();
  try {
    // Windows: the plan's words; nothing is asked of the runner; nothing can be turned on.
    let s = await site(browser, { platform: "win32" });
    await openPanel(s.p);
    assert.equal(await s.p.evaluate(() => document.querySelector(".cd-sbx-cant").textContent), "The sandbox is not available on Windows. Commands run without it.");
    assert.deepEqual(await s.p.evaluate(() => [...document.querySelectorAll('.cd-sbx input[name="cdSbxMode"]')].map((r) => [r.value, r.checked, r.disabled])), [["off", true, true], ["regular", false, true], ["auto", false, true]]);
    assert.equal((await calls(s.p, "GET", "/sandbox")).length, 0);
    await s.shot("05-panel-windows");
    await tab(s.p, "over"); assert.equal(await s.p.evaluate(() => document.querySelector("#cdSbxStrict").disabled), true);
    await tab(s.p, "config"); assert.equal(await s.p.evaluate(() => document.querySelector(".cd-sbx-add input").disabled && document.querySelector(".cd-sbx-add button").disabled), true);
    await s.p.keyboard.press("Escape");
    await send(s.p, "/sandbox test");
    await until(s.p, () => /The sandbox is not available on Windows\. Commands run without it\./.test((document.querySelector("#cdLog, .cd-log, main") || document.body).textContent));
    assert.equal((await calls(s.p, "POST", "/sandbox/test")).length, 0);
    // Settings on Windows: the same sentence, the switches shown and off.
    await s.p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    assert.deepEqual(await until(s.p, () => { const m = document.querySelector("#cdSetSbxMode"), x = document.querySelector("#cdSetSbxStrict"), f = document.querySelector("#cdSetSbxFact"); return m && x && f ? [m.disabled, m.value, x.disabled, f.textContent] : false; }), [true, "off", true, "The sandbox is not available on Windows. Commands run without it."]);
    assert.deepEqual(s.errors, []); await s.close();

    // A plain browser: no desktop app, so no sandbox; Settings has no sandbox rows.
    s = await site(browser, { web: true });
    await send(s.p, "/sandbox");
    assert.match(await until(s.p, () => (document.querySelector(".cd-sbx-cant") || {}).textContent || false), /^The sandbox works in the desktop app, for chats on your computer\. It is not available in a browser\.$/);
    assert.equal(await s.p.evaluate(() => [...document.querySelectorAll('.cd-sbx input[name="cdSbxMode"]')].every((r) => r.disabled)), true);
    await s.p.keyboard.press("Escape");
    await s.p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await s.p.waitForSelector("#cdSetAdv");
    assert.equal(await s.p.evaluate(() => !!document.querySelector("#cdSetSbxMode")), false);
    assert.deepEqual(s.errors, []); await s.close();

    // The engine cannot start: the one tab, what is missing, and what happens to commands.
    s = await site(browser, { platform: "linux", cfg: { enabled: true }, check: { ok: false, kind: null, why: "bubblewrap (bwrap) is not installed", deps: [{ name: "bubblewrap", found: false, needed: true }, { name: "socat", found: true, needed: true }, { name: "seccomp filter", found: false, needed: false }] } });
    await openPanel(s.p);
    assert.deepEqual(await s.p.evaluate(() => [...document.querySelectorAll(".cd-sbx [data-sbx-tab]")].map((b) => b.textContent)), ["What is missing"]);
    assert.equal(await s.p.evaluate(() => document.querySelector(".cd-sbx-cant").textContent), "The sandbox cannot start on this computer: bubblewrap (bwrap) is not installed. Commands run without it.");
    assert.deepEqual(await s.p.evaluate(() => [...document.querySelectorAll(".cd-sbx .cd-mcp-list .cd-mcp-top")].map((r) => r.textContent)), ["bubblewrapNeeded✘ Missing", "socatNeeded✔ Found", "seccomp filterOptional✘ Missing"]);
    assert.match(await panelText(s.p), /✘ Cannot start/);
    assert.equal(await s.p.evaluate(() => !!document.querySelector("#cdSbxChip")), false, "not marked: its commands are not inside");
    await s.shot("06-panel-cannot-start");
    await s.p.keyboard.press("Escape");
    // And the chat says so when a turn starts (the `sandbox` event: switched on, not available).
    await send(s.p, "outside");
    assert.equal(await until(s.p, () => (document.querySelector(".cd-sbx-note") || {}).textContent || false), "The sandbox could not start: bubblewrap (bwrap) is not installed. Commands in this chat run without it.");
    assert.deepEqual(s.errors, []); await s.close();

    // Something optional is missing: the three tabs, and a fourth.
    s = await site(browser, { check: { ok: true, kind: "seatbelt", why: "", deps: [{ name: "seccomp filter", found: false, needed: false }] } });
    await openPanel(s.p);
    assert.deepEqual(await s.p.evaluate(() => [...document.querySelectorAll(".cd-sbx [data-sbx-tab]")].map((b) => b.textContent)), ["Mode", "Overrides", "Config", "What is missing"]);
    assert.deepEqual(s.errors, []);
  } finally { await browser.close(); }
});

test("SP5 in the chat: the Sandboxed mark from the runner's event, \"outside the sandbox\" on a step, what the sandbox blocked under a step, and the two cards with Allow and Deny only", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, shot } = await site(browser, { cfg: { enabled: true, excludedCommands: ["docker *"] } });
    // (The chat's runner is asked as the chat opens, 2026-12-05: the mark is there before any message, from how the folder
    // is set now; sandbox-polish-1205.test.mjs.)
    assert.equal(await until(p, () => (document.querySelector("#cdSbxChip") || {}).textContent || false), "Sandboxed");
    // A turn: the runner's `sandbox` event marks the chat; one command ran inside, one outside (the settings exclude it).
    await send(p, "outside");
    await until(p, () => /Both ran\./.test(document.body.textContent) && !!document.querySelector("#cdSbxChip"));
    assert.equal(await p.evaluate(() => document.querySelector("#cdSbxChip").textContent), "Sandboxed");
    await shot("07-chat-sandboxed-mark");
    const marks = await until(p, () => { const m = [...document.querySelectorAll(".cd-sbx-out")]; return m.length ? m.map((x) => [x.textContent, x.dataset.tip, (x.closest(".cd-cmd, .cd-group") || {}).textContent || ""]) : false; });
    assert.equal(marks.length, 1, "only the command that ran outside");
    assert.equal(marks[0][0], "outside the sandbox"); assert.match(marks[0][1], /Your settings list this command to run outside the sandbox/);
    await shot("08-ran-line-outside-the-sandbox");
    // The mark opens the panel.
    await p.click("#cdSbxChip");
    await p.waitForFunction(() => !!document.querySelector(".cd-sbx [data-sbx-pane]"));
    assert.equal(await modeNow(p), "regular");
    await tab(p, "config");
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.cd-sbx [data-sbx-list="run-outside-the-sandbox"] li code')].map((c) => c.textContent)), ["docker *"]);
    await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".cd-sbx"));

    // A NEW SITE: the card. Allow (for this chat) and Deny, nothing else.
    await send(p, "site");
    const card = await until(p, () => { const c = document.querySelector('.cd-pl.is-live[data-perm="p1"]'); return c ? { t: c.querySelector(".cd-pl-t").textContent, d: c.querySelector(".cd-pl-d").textContent, pills: [...c.querySelectorAll(".cd-pl-btn")].map((b) => [b.dataset.permChoice, b.querySelector("span").textContent, b.dataset.tip]) } : false; });
    assert.equal(card.t, "Allow this site? registry.yarnpkg.com");
    // (The reason once, on two plain lines with no dots between: 2026-12-05.)
    assert.equal(card.d, "A sandboxed command wants to reach it: npm installIt is not on your allowed sites. Allow is for this chat.");
    assert.deepEqual(card.pills, [["yes", "Allow", "Allow this site for this chat"], ["no", "Deny", "Deny"]]);
    await shot("09-card-allow-this-site");
    await p.click('.cd-pl.is-live[data-perm="p1"] [data-perm-choice="yes"]');
    await until(p, () => /The packages are installed\./.test(document.body.textContent));
    assert.deepEqual(await calls(p, "POST", "/answer"), [{ project: "local-shop1", pid: "p1", choice: "yes", comment: "" }]);
    assert.equal(await p.evaluate(() => !!document.querySelector('.cd-pl[data-perm="p1"]')), false, "allowed: the card goes, the step shows what ran");

    // Deny: said so in one line.
    await send(p, "site");
    await p.waitForFunction(() => !!document.querySelector('.cd-pl.is-live[data-perm="p1-2"]'));
    await p.click('.cd-pl.is-live[data-perm="p1-2"] [data-perm-choice="no"]');
    // (An answered ask leaves nothing in the chat since it became a window, owner-approved 2026-12-12: the step says it.)
    await until(p, () => /could not reach/.test(document.body.textContent));
    assert.equal(await p.locator('.cd-pl[data-perm="p1-2"], .cd-permin').count(), 0, "denied: the window goes and nothing of it stays");

    // A RETRY OUTSIDE THE SANDBOX: the failed step says what the sandbox blocked; the card has Allow and Deny only, even
    // though the runner offered a rule to keep.
    await send(p, "retry");
    const retry = await until(p, () => { const c = document.querySelector('.cd-pl.is-live[data-perm="p2"]'); return c ? { t: c.querySelector(".cd-pl-t").textContent, d: c.querySelector(".cd-pl-d").textContent, pills: [...c.querySelectorAll(".cd-pl-btn")].map((b) => [b.dataset.permChoice, b.querySelector("span").textContent, b.dataset.tip]) } : false; });
    assert.equal(retry.t, "Run outside the sandbox? npm install -g pnpm");
    assert.match(retry.d, /Install pnpm for this Mac·It failed inside the sandbox·Outside, it has your full access to this computer/);
    assert.deepEqual(retry.pills, [["yes", "Allow", "Run it once outside the sandbox"], ["no", "Deny", "Deny"]]);
    assert.equal(await until(p, () => (document.querySelector(".cd-sbx-viol") || {}).textContent || false), "The sandbox blocked: file-write-create /usr/local/lib/node_modules/pnpm (Operation not permitted)");
    await shot("10-card-run-outside-the-sandbox");
    await p.click('.cd-pl.is-live[data-perm="p2"] [data-perm-choice="yes"]');
    await until(p, () => /pnpm is installed\./.test(document.body.textContent));
    const after = await until(p, () => { const m = [...document.querySelectorAll(".cd-sbx-out")]; const last = m[m.length - 1]; return last && /failed inside the sandbox/.test(last.dataset.tip) ? [last.textContent, last.dataset.tip] : false; });
    assert.deepEqual(after, ["outside the sandbox", "It failed inside the sandbox and ran again outside it"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SP5b Strict: a command the AI asked to run outside shows the person a plain grey note, not the AI's line and not under \"The sandbox blocked:\"; a result saved before the note shows the same", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, shot } = await site(browser, { cfg: { enabled: true, allowUnsandboxed: false } });
    const NOTE = "Strict sandbox mode is on, so this ran inside the sandbox.";
    /** The open step rows of the newest turn: each row's note, what it lists as blocked, and its tag. */
    const rows = (want) => until(p, (n) => {
      const all = [...document.querySelectorAll(".cd-cmd, .cd-step")].filter((x) => /strict-outside-test/.test(x.textContent));
      const notes = [...document.querySelectorAll(".cd-sbx-note")];
      return notes.length >= n ? { notes: notes.map((x) => x.textContent), viol: [...document.querySelectorAll(".cd-sbx-viol > div")].map((x) => x.textContent), out: document.querySelectorAll(".cd-sbx-out").length, rows: all.length, text: document.querySelector("#cdLog, .cd-log, main").textContent } : false;
    }, want);
    await send(p, "strict");
    await until(p, () => /The touch failed both times\./.test(document.body.textContent));
    let r = await rows(1);
    assert.deepEqual(r.notes, [NOTE], "once, under the command that was kept inside");
    assert.deepEqual(r.viol, [], "nothing was blocked, so nothing is listed as blocked");
    assert.equal(r.out, 0, "and no \"outside the sandbox\" tag: it ran inside");
    assert.doesNotMatch(r.text, /dangerouslyDisableSandbox|the owner|Do not ask again|The sandbox blocked/);
    // A note, not a fault: the grey of the step's other small lines, not the amber of what the sandbox blocked.
    const look = await p.evaluate(() => { const n = document.querySelector(".cd-sbx-note"), probe = document.createElement("div"); probe.className = "cd-notrun cd-sbx-viol"; n.parentNode.appendChild(probe); const amber = getComputedStyle(probe).color; probe.className = "cd-notrun"; const grey = getComputedStyle(probe).color; probe.remove(); return { is: getComputedStyle(n).color, amber, grey, shown: n.getBoundingClientRect().height > 0 }; });
    assert.equal(look.shown, true); assert.equal(look.is, look.grey); assert.notEqual(look.is, look.amber);
    await p.$eval(".cd-sbx-note", (x) => x.scrollIntoView({ block: "center" }));
    await shot("15-strict-note-under-the-step");
    // A result saved before the runner sent the note still holds the AI's line among `violations`: the page shows the
    // plain note in its place, and what the sandbox really blocked stays listed.
    await send(p, "strictold");
    r = await rows(2);
    assert.deepEqual(r.notes, [NOTE, NOTE]);
    assert.deepEqual(r.viol, ["The sandbox blocked: file-write-create /Users/ana/strict-outside-test.txt"]);
    assert.doesNotMatch(r.text, /dangerouslyDisableSandbox|the owner|Do not ask again/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SP6 the same switches in Settings, and the Tools page's Bash row says when sandboxed commands run without asking", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, shot } = await site(browser, { cfg: { enabled: true, autoAllow: false } });
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    assert.deepEqual(await until(p, () => { const m = document.querySelector("#cdSetSbxMode"), x = document.querySelector("#cdSetSbxStrict"); return m && x && !m.disabled ? [m.value, [...m.options].map((o) => o.textContent), x.checked, x.disabled, document.querySelector("#cdSetSbxFact").textContent] : false; }),
      ["regular", ["Off (default)", "On, ask as usual", "On, run sandboxed commands without asking"], false, false, "For shop, the folder of the open chat. Allowed sites and what is locked: type /sandbox in the chat."]);
    // THE PAGE DOES NOT CONTRADICT ITSELF (the live test, 2026-12-05): the top line said "For all your chats" over a section
    // that is one folder's. The top line names the exception and the section's heading says whose it is.
    assert.deepEqual(await p.evaluate(() => [document.querySelector("#cdSetTop").textContent, document.querySelector("#cdSetSbxHead").textContent]),
      ["For all your chats, except the Sandbox section, which is for this chat’s folder only. Changes save on their own.", "Sandbox, for this chat’s folder only"]);
    assert.equal(await p.evaluate(() => { const top = document.querySelector("#cdSetTop"), head = document.querySelector("#cdSetSbxHead"), fact = document.querySelector("#cdSetSbxFact"); return head.nextElementSibling.firstElementChild === fact && !!(top.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING); }), true, "the heading sits right over the section's own first line");
    // The select shows the whole name of the third choice, not cut off.
    assert.equal(await p.evaluate(() => { const m = document.querySelector("#cdSetSbxMode"), was = m.value; m.value = "auto"; const fits = m.scrollWidth <= m.clientWidth + 1 && m.getBoundingClientRect().right <= m.closest(".cd-settings, .cd-sure, body").getBoundingClientRect().right; m.value = was; return fits; }), true);
    await p.selectOption("#cdSetSbxMode", "auto");
    await p.waitForFunction(() => { const m = document.querySelector("#cdSetSbxMode"); return !!m && !m.disabled && m.value === "auto" && /Saved\. The next command uses it\./.test(document.querySelector(".cd-settings").textContent); });
    assert.deepEqual((await calls(p, "POST", "/sandbox")).map((b) => [b.enabled, b.autoAllow]), [[true, true]]);
    await p.click("#cdSetSbxStrict");
    await p.waitForFunction(() => { const x = document.querySelector("#cdSetSbxStrict"); return !!x && !x.disabled && x.checked; });
    assert.deepEqual((await calls(p, "POST", "/sandbox")).slice(-1).map((b) => b.allowUnsandboxed), [false]);
    await p.$eval("#cdSetSbxMode", (x) => x.closest("label").scrollIntoView({ block: "center" }));
    await shot("11-settings-rows");
    await p.evaluate(() => { for (let x = document.querySelector("#cdSetTop"); x; x = x.parentElement) x.scrollTop = 0; });
    await p.waitForFunction(() => { const r = document.querySelector("#cdSetTop").getBoundingClientRect(), at = document.elementFromPoint(r.left + 4, r.top + r.height / 2); return !!at && !!at.closest("#cdSetTop"); }); // (the settings screen's own title stands for the page's, 2026-12-11)
    await shot("11b-settings-top-line");
    await p.click(".cd-set-back");
    await p.waitForFunction(() => !document.querySelector(".cd-settings"));
    assert.equal(await until(p, () => (document.querySelector("#cdSbxChip") || {}).textContent || false), "Sandboxed", "the chat is marked from the Settings change too");
    // The Tools page: the Bash row's extra line, and only that row's.
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
    assert.deepEqual(await until(p, () => { const n = [...document.querySelectorAll(".cd-tools .cd-tl-sbx")]; return n.length ? n.map((x) => [x.closest(".cd-tl-row").dataset.tool, x.textContent]) : false; }), [["cmd:bash:other", "Sandboxed commands run without asking, except in Auto and Plan"]]); // (on "Any other command" since 2026-12-15)
    await shot("12-tools-bash-row");
    await p.click(".cd-page-back"); // (Permissions is its own page since 2026-12-17)
    // Turned back to "ask as usual": the line goes.
    await openPanel(p);
    await p.click('.cd-sbx input[name="cdSbxMode"][value="regular"]');
    await p.waitForFunction(() => /Saved: on, Coder asks as usual/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
    await p.keyboard.press("Escape");
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
    await p.waitForFunction(() => !!document.querySelector('.cd-tools .cd-tl-row[data-tool="cmd:bash:other"]'));
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => document.querySelectorAll(".cd-tools .cd-tl-sbx").length), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SP7 /sandbox test: the self-test's 18 PASS / FAIL lines in one plain block, each on its own line, from the runner's answer or from its notes; no AI call", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const testAsNotes of [false, true]) {
      const { p, errors, shot, close } = await site(browser, { cfg: { enabled: true }, testAsNotes });
      await send(p, "/sandbox test");
      const lines = await until(p, () => { const b = document.querySelector(".cd-sbx-test"); return b ? [...b.querySelectorAll(".cd-sbx-tl")].map((l) => [l.textContent, l.className.replace("cd-sbx-tl", "").trim()]) : false; });
      assert.deepEqual(lines.map((l) => l[0]), TEST_LINES, "every line, in order");
      assert.equal(lines.filter((l) => /^(PASS|FAIL) \d\d /.test(l[0])).length, 18);
      assert.deepEqual(lines.filter((l) => l[1] === "is-fail").map((l) => l[0].slice(0, 7)), ["FAIL 16"]);
      const look = await p.evaluate(() => { const b = document.querySelector(".cd-sbx-test"), cs = getComputedStyle(b), r = b.getBoundingClientRect(); return { ws: cs.whiteSpace, mono: /mono|Menlo|Consolas/i.test(cs.fontFamily), rows: Math.round(r.height / parseFloat(cs.lineHeight)), inView: r.width > 300 && r.right <= window.innerWidth }; });
      assert.equal(look.ws, "pre"); assert.equal(look.mono, true); assert.ok(look.rows >= 20, "one row per line"); assert.equal(look.inView, true);
      assert.equal((await calls(p, "POST", "/sandbox/test")).length, 1);
      assert.equal((await calls(p, "POST", "/turn")).length, 0, "no turn, so no AI call");
      if (!testAsNotes) { await p.$eval(".cd-sbx-test", (x) => x.scrollIntoView({ block: "center" })); await shot("13-self-test"); if (SHOTS) await p.locator(".cd-sbx-test").screenshot({ path: join(SHOTS, "13b-self-test-close-up.png") }); }
      assert.deepEqual(errors, []);
      await close();
    }
  } finally { await browser.close(); }
});

test("SP8 dark mode: the panel, the mark, the cards, the step's marks and the self-test are themed", skip, async () => {
  const browser = await chromium.launch();
  const lum = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c) || [0, 255, 255, 255]; return (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3; };
  try {
    let s = await site(browser, { dark: true });
    await openPanel(s.p);
    await s.shot("01-panel-mode-off");
    await s.p.click('.cd-sbx input[name="cdSbxMode"][value="auto"]');
    await s.p.waitForFunction(() => /Saved: on, sandboxed commands run without asking/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || "") && !!document.querySelector("#cdSbxChip"));
    const panel = await s.p.evaluate(() => { const g = (q) => getComputedStyle(document.querySelector(q)); return { bg: g(".cd-sbx").backgroundColor, text: g(".cd-sbx .cd-notify-sw b").color, tab: g('.cd-sbx [data-sbx-tab][aria-selected="true"]').backgroundColor, chip: g("#cdSbxChip").color }; });
    assert.ok(lum(panel.bg) < 70, "a dark panel: " + panel.bg); assert.ok(lum(panel.text) > 180, "light words: " + panel.text); assert.ok(lum(panel.tab) < 70); assert.ok(lum(panel.chip) > 110);
    await s.shot("02-panel-mode-run-without-asking");
    await tab(s.p, "over"); await s.p.click("#cdSbxStrict");
    await s.p.waitForFunction(() => /Saved: strict/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
    await s.shot("03-panel-overrides-strict");
    await tab(s.p, "config");
    assert.ok(lum(await s.p.evaluate(() => getComputedStyle(document.querySelector(".cd-sbx .cd-rules-k li code")).color)) > 150);
    await s.shot("04-panel-config");
    await s.p.keyboard.press("Escape");
    await send(s.p, "outside");
    await until(s.p, () => /Both ran\./.test(document.body.textContent) && !!document.querySelector(".cd-sbx-out"));
    const out = await s.p.evaluate(() => { const cs = getComputedStyle(document.querySelector(".cd-sbx-out")); return [cs.backgroundColor, cs.color]; });
    assert.ok(lum(out[0]) < 80 && lum(out[1]) > 130, "the step's mark: " + out.join(" / "));
    await s.shot("08-ran-line-outside-the-sandbox");
    await send(s.p, "site");
    await s.p.waitForFunction(() => !!document.querySelector('.cd-pl.is-live[data-perm="p1"]'));
    await s.shot("09-card-allow-this-site");
    await s.p.click('.cd-pl.is-live[data-perm="p1"] [data-perm-choice="yes"]');
    await until(s.p, () => /The packages are installed\./.test(document.body.textContent));
    await send(s.p, "retry");
    await s.p.waitForFunction(() => !!document.querySelector('.cd-pl.is-live[data-perm="p2"]') && !!document.querySelector(".cd-sbx-viol"));
    assert.ok(lum(await s.p.evaluate(() => getComputedStyle(document.querySelector(".cd-sbx-viol")).color)) > 130);
    await s.shot("10-card-run-outside-the-sandbox");
    await s.p.click('.cd-pl.is-live[data-perm="p2"] [data-perm-choice="no"]');
    await until(s.p, () => /pnpm was not installed\./.test(document.body.textContent));
    await send(s.p, "/sandbox test");
    await s.p.waitForFunction(() => !!document.querySelector(".cd-sbx-test .is-fail"));
    const t = await s.p.evaluate(() => { const cs = getComputedStyle(document.querySelector(".cd-sbx-test")); return [cs.backgroundColor, cs.color]; });
    assert.ok(lum(t[0]) < 70 && lum(t[1]) > 150, "the self-test's block: " + t.join(" / "));
    await s.p.$eval(".cd-sbx-test", (x) => x.scrollIntoView({ block: "center" }));
    await s.shot("13-self-test");
    await s.p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await s.p.waitForFunction(() => { const m = document.querySelector("#cdSetSbxMode"); return !!m && !m.disabled; });
    await s.p.$eval("#cdSetSbxMode", (x) => x.closest("label").scrollIntoView({ block: "center" }));
    await s.shot("11-settings-rows");
    await s.p.click(".cd-set-back");
    await s.p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
    await s.p.waitForFunction(() => !!document.querySelector(".cd-tools .cd-tl-sbx"));
    await s.shot("12-tools-bash-row");
    assert.deepEqual(s.errors, []); await s.close();
    if (SHOTS) {
      s = await site(browser, { dark: true, platform: "win32" }); await openPanel(s.p); await s.shot("05-panel-windows"); await s.close();
      s = await site(browser, { dark: true, platform: "linux", cfg: { enabled: true }, check: { ok: false, kind: null, why: "bubblewrap (bwrap) is not installed", deps: [{ name: "bubblewrap", found: false, needed: true }, { name: "socat", found: true, needed: true }] } }); await openPanel(s.p); await s.shot("06-panel-cannot-start"); await s.close();
    }
  } finally { await browser.close(); }
});

// ── THE SAFETY FOLLOW-UPS (the owner, 2026-12-15) ───────────────────────────────────────────────────────────────────────
const CRED = ["/Users/ana/.ssh", "/Users/ana/.aws", "/Users/ana/.config/gcloud", "/Users/ana/.azure", "/Users/ana/.okta", "/Users/ana/.vault-token", "/Users/ana/.terraform.d/credentials.tfrc.json", "/Users/ana/.terraformrc", "/Users/ana/.gnupg"];
test("SP-cred the Config tab lists the credential locations hidden by default, each marked default; the switch saves the preset", skip, async () => {
  const browser = await chromium.launch();
  try {
    const cfg = { enabled: true, denyRead: ["/Users/ana/secrets"], credPreset: "standard", credHidden: CRED, credOpen: ["/Users/ana/.ssh/known_hosts", "/Users/ana/.ssh/allowed_signers", "/Users/ana/.ssh/id_ed25519.pub"] };
    for (const dark of [false, true]) {
      const { p, errors, shot, close } = await site(browser, { cfg, dark });
      await openPanel(p);
      await tab(p, "config");
      const rows = await until(p, () => { const l = document.querySelector('.cd-sbx [data-sbx-list="hidden-from-commands"]'); return l ? [...l.querySelectorAll("li")].map((x) => x.textContent.trim()) : false; });
      assert.deepEqual(rows, ["/Users/ana/secrets", ...CRED.map((x) => x + " default")]);
      assert.match(await panelText(p), /Still readable in ~\/\.ssh: public keys/);
      assert.equal(await p.evaluate(() => document.querySelector("#cdSbxCred").checked), true);
      await p.$eval(".cd-sbx [data-sbx-list=\"hidden-from-commands\"] li:nth-child(4)", (x) => x.scrollIntoView({ block: "start" }));
      await shot("15-hidden-credentials");
      if (dark) { assert.deepEqual(errors, []); await close(); continue; }
      await p.click("#cdSbxCred");
      await p.waitForFunction(() => /Saved: common credential folders readable by commands/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
      assert.equal((await calls(p, "POST", "/sandbox")).at(-1).credPreset, "none");
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.cd-sbx [data-sbx-list="hidden-from-commands"] li')].map((x) => x.textContent.trim())), ["/Users/ana/secrets"]);
      assert.equal(await p.evaluate(() => document.querySelector("#cdSbxCred").checked), false);
      await shot("16-hidden-credentials-off");
      await p.click("#cdSbxCred");
      await p.waitForFunction(() => /Saved: common credential folders hidden from commands/.test((document.querySelector(".cd-sbx-saved") || {}).textContent || ""));
      assert.equal((await calls(p, "POST", "/sandbox")).at(-1).credPreset, "standard");
      assert.deepEqual(errors, []);
      await close();
    }
  } finally { await browser.close(); }
});

test("SP-hookcheck the Permissions page's Editing safety hook scripts row (2026-12-15, it took the old Auto switch's place): Ask to start, Ask or Never only, a pick is saved", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      toolStore.choices = {}; toolStore.posts = [];
      const { p, errors, shot, close } = await site(browser, { dark });
      await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
      const sel = '.cd-tl-row[data-tool="special:hookScripts"]';
      assert.equal(await until(p, (q) => { const x = document.querySelector(q); return x ? x.value : false; }, sel + " input:checked"), "ask");
      assert.deepEqual(await p.$$eval(sel + " input[type=radio]", (o) => o.map((x) => x.value)), ["ask", "deny"]);
      assert.equal(await p.$("#cdTlHookCheck"), null, "the old switch is gone");
      // (Special permissions fold since 2026-12-17: opened to show and pick the row.)
      await p.evaluate(() => { const f = document.querySelector('.cd-pm-fold[data-pm-fold="special"]'); if (f && !f.classList.contains("is-open")) f.querySelector(".gfp-more").click(); });
      await p.$eval(sel, (x) => x.closest(".cd-tl-row").scrollIntoView({ block: "center" }));
      await shot("17-permissions-hook-scripts");
      if (!dark) {
        await pmPick(p, sel, "deny");
        await p.waitForFunction(() => /Editing safety hook scripts/.test((document.querySelector(".cd-tl-saved") || {}).textContent || ""));
        assert.deepEqual(toolStore.posts.map((b) => [b.id, b.value]), [["special:hookScripts", "deny"]]);
        await shot("18-permissions-hook-scripts-never");
      }
      assert.deepEqual(errors, []);
      await close();
    }
  } finally { await browser.close(); }
});
