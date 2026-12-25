// Three leftovers taken off the page (owner, 2026-12-05):
//  1. Settings' "Allow bypass permissions mode" switch: a local chat is Manual or Plan, and what Coder asks before using is
//     set per tool on the Tools page. The page keeps no bypass switch, mode or flag; the runner's own check stays.
//  2. The "Connect your GitHub" screen, its button and the page's way to start GitHub's sign-in: local work never asks for
//     GitHub. Disconnect stays on the GitHub card of the Connectors page (the only way to disconnect); the server is untouched.
//  3. The Memory page's Edit button: the page is view only.
// LEFTOVERS_SHOT=<folder> saves 2x screenshots of each place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const RUNNER = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const MEMFN = PAGE.slice(PAGE.indexOf("  // /memory, THE MEMORY PAGE"), PAGE.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));

test("LO1 the page's code: no bypass switch, mode, confirmation or flag; the runner still checks allowBypass itself", () => {
  for (const bad of ["cdSetBypass", "Allow bypass permissions mode", "allowBypass", "coder.allowBypass", "localBypassOn", "setLocalBypass", "BYPASS_MODE", "'bypassPermissions'", "Use Bypass permissions"]) assert.equal(PAGE.includes(bad), false, bad);
  // No words a person reads name it (comments may say it left).
  assert.doesNotMatch(PAGE, /<b>[^<]*[Bb]ypass|only in Bypass permissions/);
  // (Manual is back, the owner 2026-12-15: 'default' is Manual again and 'auto' is Auto.)
  assert.match(PAGE, /const LSC_MODES = \[\['default', 'Manual'\], \['acceptEdits', 'Accept edits'\], \['plan', 'Plan'\], \['auto', 'Auto'\]\];/);
  assert.match(PAGE, /On, the files a command changed show under its step, in Auto and in Plan\. Off, they are not shown\./);
  // Left alone on purpose: the runner refuses the mode unless a turn carries the flag, and the page never sends it now.
  assert.match(RUNNER, /info\.bypass = bypassAllowed\(body\.allowBypass, now\);/);
});

test("LO2 the page's code: no Connect GitHub screen, button or sign-in start; Disconnect and the server's routes stay", () => {
  // (2026-12-10, the live test: Connect GitHub came back, in Settings and the local repository picker only, gh-connect-1210.
  // The old wall, its buttons and its words stay gone.)
  for (const bad of ["cdConnect", "cdReconnectGh", "S.phase === 'connect'", "until you connect again"]) assert.equal(PAGE.includes(bad), false, bad);
  assert.doesNotMatch(PAGE, /async function connect\(\)/);
  // (the new-chat page's Connect GitHub card, owner 2026-12-13, is the one place it is offered)
  assert.equal(PAGE.split('Connect your GitHub').length - 1, 1);
  assert.match(PAGE, /data-act="ghoff">Disconnect<\/button>/);
  assert.match(PAGE, /call\('\/github\/disconnect', \{ method: 'POST' \}\)/);
  assert.match(ROUTES, /\/api\/coder\/github\/start/); assert.match(ROUTES, /\/api\/coder\/github\/disconnect/);
});

test("LO3 the Memory page's code: nothing here saves through the server; /memory in a chat edits nothing either (2026-12-05)", () => {
  assert.ok(MEMFN.length > 2000);
  // (The page edits again since 2026-12-16, owner: "SURE LET IT EDIT TOO", through the desktop app's writer only:
  // memedit-1216.test.mjs. The old ways stay gone: the memorySave call, the Worker, the chat's runner, askArea.)
  // (2026-12-25: a cloud chat's memory is kept on the server and has its own page, showCloudMemory, with Edit too: these are all it
  // sends, each to the cloud's own addresses. This computer's page still sends the server nothing.)
  const from = MEMFN.indexOf("  async function showCloudMemory() {"), to = MEMFN.indexOf("  async function showMemory() {");
  assert.ok(from > 0 && to > from);
  const CLOUD = MEMFN.slice(from, to), HERE = MEMFN.slice(0, from) + MEMFN.slice(to);
  for (const bad of ["memorySave", "saveFolderFile", "askArea(", "method: 'POST'", "'POST'", "call('/"]) assert.equal(HERE.includes(bad), false, bad);
  for (const bad of ["memorySave", "saveFolderFile", "askArea(", "localCall(", "memWrite(", "memDelete("]) assert.equal(CLOUD.includes(bad), false, bad);
  assert.deepEqual([...CLOUD.matchAll(/call\(('[^\n]{1,80}?), \{ method: 'POST', body: JSON\.stringify\(\{ (op: '\w+'|\w+)/g)].map((m) => m[1].replace(/' \+ encodeURIComponent\(c\.id\) \+ '/, "ID") + " " + m[2]),
    ["'/projects/ID/memfile' op: 'list'", "'/settings' prefs", "'/projects/ID/memfile' op: 'write'", "'/memory' item"]);
  assert.equal(CLOUD.split("'POST'").length - 1, 4);
  // (And the cloud's page is never a chat's on this computer: only where there is no desktop app, or by its own button there.)
  assert.match(HERE, /if \(!DESKTOP_LOCAL && S\.cloudOn && !GLOOPY\) return showCloudMemory\(\);/);
  // /memory in a local chat (owner, 2026-12-05): the auto memory switch and the way to the view-only Memory page. The box
  // with a file's text and Save is gone from the page, with its call that wrote the file.
  const LM = PAGE.slice(PAGE.indexOf("  async function localMemory() {"), PAGE.indexOf("  // /add-dir <path> IN A LOCAL CHAT"));
  assert.ok(LM.length > 300 && LM.length < 1500, String(LM.length));
  assert.match(LM, /showMemory\(\);\n  \}\n$/);
  for (const bad of ["askArea", "localCall(", "'/memory'", "textarea", "Save", "made when you save"]) assert.equal(LM.includes(bad), false, bad);
  for (const bad of ["function askArea", "askArea(", "cd-memedit", "localCall('POST', '/memory'", "DESKTOP_LOCAL.memorySave", ".memorySave(", "made when you save", "Edit memory files"]) assert.equal(PAGE.includes(bad), false, bad);
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8") + readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
  assert.equal(css.includes("cd-memedit"), false);
  assert.match(PAGE, /\['\/memory', 'See what Coder remembers and turn auto memory on or off'\]/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.LEFTOVERS_SHOT || "";
const shot = async (target, name) => { if (!SHOT) return; mkdirSync(SHOT, { recursive: true }); await target.screenshot({ path: path.join(SHOT, name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef", FOLDER = "/Users/ana/shop";
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const MEM = { "MEMORY.md": "- [How to run the tests](tests.md): npm test from the shop folder\n", "tests.md": "---\nname: How to run the tests\ndescription: npm test from the shop folder\ntype: project\n---\nThe cart tests need the fake payment key.\n" };
// (The desktop app's bridge; { memory: false } an app built before the Memory page's reader, which reads through the chat's runner.)
const bridge = ({ memory = true } = {}) => `window.__memSaved = []; window.__turns = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }],
  choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
  ${memory ? `memory: async (o) => ({ ok: true, folder: o.folder, dir: '', files: o.folder === '${FOLDER}' ? ${JSON.stringify(MEM)} : {} }), memorySave: async (o) => { window.__memSaved.push(o); return { ok: true }; },` : ""}
  signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
  call: async (o) => { const p = String((o && o.path) || ''), m = String((o && o.method) || 'GET');
    if (p === '/memory' && m === 'POST') { window.__memSaved.push(o.body); return { status: 200, body: { ok: true } }; }
    if (p === '/memory') return { status: 200, body: { ok: true, files: [{ key: 'auto:MEMORY.md', label: 'MEMORY.md', scope: 'Auto memory', path: 'MEMORY.md', exists: true, text: ${JSON.stringify(MEM["MEMORY.md"])} }, { key: 'auto:tests.md', label: 'tests.md', scope: 'Auto memory', path: 'tests.md', exists: true, text: ${JSON.stringify(MEM["tests.md"])} }] } };
    if (p === '/turn') { window.__turns.push(o.body); return { status: 200, body: { ok: true } }; }
    return { status: 200, body: { ok: true } }; } } };`;

async function site(browser, { github = false, memory = true, storage = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge({ memory }));
  await ctx.addInitScript((kv) => { try { for (const k of Object.keys(kv)) localStorage.setItem(k, kv[k]); } catch (e) { /* no storage */ } }, storage);
  const st = { connected: github, hits: [], errors: [] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      st.hits.push(m + " " + u.pathname);
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/github/disconnect") { st.connected = false; return j({ ok: true }); }
      if (u.pathname === "/api/coder/github") return j(st.connected ? { connected: true, login: "ana" } : { connected: false });
      if (u.pathname.startsWith("/api/coder/github/")) return st.connected ? j({ repos: [] }) : j({ error: "connect GitHub first", connect: true }, 409);
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return j({ error: "lives on", local: true }, 409);
      const API = {
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, at: Date.now() }] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [], catalog: [], later: [] },
        "GET /api/coder/tool-choices": { github: [{ id: "pull_request", name: "Create pull request", tip: "Opens a pull request.", tool: "create_pull_request", def: "ask" }], choices: {} },
        "GET /api/coder/memory": { personal: "Use pnpm, not npm.", personalRules: {}, memoryFiles: {} },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => st.errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 });
  return { p, st };
}
const withBrowser = async (fn) => { const browser = await chromium.launch(); try { await fn(browser); } finally { await browser.close(); } };
const WALL = /Connect your GitHub|Connect GitHub|connect GitHub/;

test("LO4 browser: Settings in the desktop app has no bypass switch, even on a computer that had turned it on", skip, () => withBrowser(async (browser) => {
  // (This computer had the old switch on: its saved choice is read by nothing now.)
  const { p, st } = await site(browser, { storage: { "coder.allowBypass": "1" } });
  await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
  // (2026-12-15: "Refuse instead of asking" is gone, the owner: the Permissions page decides what asks. Settings keeps a
  // line pointing there, and the switches follow straight on.)
  await p.waitForSelector(".cd-settings #cdSetPermsMoved", { timeout: 10000 });
  await p.$eval("#cdSetPermsMoved", (el) => el.scrollIntoView({ block: "center" }));
  await shot(p, "1-settings-permissions");
  const labels = await p.$$eval(".cd-settings .cd-notify-sw", (ls) => ls.map((l) => (l.querySelector("b") || l).textContent.trim()));
  assert.equal(labels.includes("Refuse instead of asking"), false, labels.join(" | "));
  assert.equal(await p.$("#cdSetDeny"), null);
  assert.equal(await p.$("#cdSetBypass"), null);
  const text = await p.textContent(".cd-settings");
  assert.doesNotMatch(text, /bypass/i);
  assert.match(text, /Show files commands change[\s\S]*in Auto and in Plan\. Off, they are not shown\./);
  // No empty row: the next switch follows the Permissions line straight on.
  assert.equal(await p.$eval("#cdSetPermsMoved", (el) => el.nextElementSibling.querySelector("input, select").id), "cdSetPlanClear");
  // The chat under it has its mode dropdown, Auto (the default of Manual, Plan and Auto, the owner 2026-12-15).
  await p.keyboard.press("Escape");
  await p.waitForSelector(".cd-settings", { state: "detached" });
  assert.match(await p.textContent("#cdPlanSw"), /Auto/);
  assert.equal(await p.$("#cdMode"), null);
  assert.deepEqual(st.errors, []);
}));

test("LO5 browser: a message from a local chat carries no bypass flag, whatever the computer had saved", skip, () => withBrowser(async (browser) => {
  const { p, st } = await site(browser, { storage: { "coder.allowBypass": "1" } });
  await p.waitForSelector("#cdIn");
  await p.fill("#cdIn", "hello"); await p.press("#cdIn", "Enter");
  await p.waitForFunction(() => window.__turns.length === 1, null, { timeout: 15000 });
  const t = await p.evaluate(() => window.__turns[0]);
  assert.equal(t.mode, "auto"); // (a new chat starts in Auto, the owner 2026-12-15; never bypassPermissions)
  assert.equal("allowBypass" in t, false);
  assert.deepEqual(st.errors, []);
}));

test("LO6 browser: after Disconnect GitHub nothing on the page asks to connect it again, and nothing starts GitHub's sign-in", skip, () => withBrowser(async (browser) => {
  const { p, st } = await site(browser, { github: true });
  const OFF = '.cx-ghpanel [data-act="ghoff"]';
  await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "connectors" })));
  await p.waitForSelector('[data-row="github"]', { timeout: 10000 });
  await p.click('[data-row="github"]');
  await p.waitForSelector(OFF, { timeout: 10000 });
  // The card: Disconnect is its one button (the only way to disconnect, so it stays), and it promises no way back.
  assert.deepEqual(await p.$$eval(".cx-ghpanel .cx-dacts button", (bs) => bs.map((b) => b.textContent.trim())), ["Disconnect"]);
  const card = await p.textContent(".cx-ghpanel");
  await shot(p, "2-github-card");
  await p.click(OFF);
  await p.waitForSelector(".cd-sure:not(.cd-in-page) .cd-sure-box", { timeout: 5000 });
  const ask = await p.textContent(".cd-sure:not(.cd-in-page) .cd-sure-box");
  await shot(p, "2-github-disconnect-ask");
  await p.click(".cd-sure-yes");
  await p.waitForSelector(".cx-ghpanel", { state: "detached", timeout: 10000 });
  await p.waitForFunction(() => /GitHub was disconnected\./.test((document.querySelector(".cx") || document.body).textContent), null, { timeout: 10000 });
  // The Connectors page (2026-12-11): GitHub's row stays, with Connect, the only place to connect it again.
  assert.equal(await p.$('[data-row="github"]'), null);
  assert.ok(await p.$("#cxGhRow #cxGhConnect"));
  await shot(p, "2-github-after-disconnect-connectors");
  await p.click(".cd-page-back"); // (Connectors is the Plugins page's tab since 2026-12-12)
  await p.waitForSelector(".cx", { state: "detached" });
  // The app itself: the chat, then New chat, with the sidebar live and no Connect GitHub anywhere.
  await p.waitForSelector("#cdSideNew:not([disabled])");
  for (const sel of ["#cdConnect", "#cdReconnectGh"]) assert.equal(await p.$(sel), null, sel);
  assert.doesNotMatch(await p.textContent("body"), WALL);
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm", { timeout: 10000 });
  assert.doesNotMatch(await p.textContent("body"), WALL);
  assert.equal(await p.$$eval("button, a", (xs) => xs.filter((x) => /connect\s+(your\s+)?github/i.test(x.textContent)).length), 0);
  await shot(p, "2-github-after-disconnect-new-chat");
  // The words on the way there promise no way back: there is none on the page.
  assert.match(card, /Used in cloud chats that work on a repository\./);
  assert.match(ask, /Disconnect GitHub\?/);
  assert.doesNotMatch(ask, /until you connect again/);
  assert.match(ask, /You can connect it again on the Connectors page\./);
  assert.match(ask, /stays valid on GitHub: to cancel it there, remove Coder under GitHub's Settings > Applications > Authorized GitHub Apps/);
  assert.deepEqual(st.hits.filter((h) => /github\/disconnect/.test(h)), ["POST /api/coder/github/disconnect"]);
  assert.deepEqual(st.hits.filter((h) => /github\/(start|finish)/.test(h)), []);
  assert.deepEqual(st.errors, []);
}));

for (const [name, memory] of [["the app's own reader", true], ["an app built before the reader (through the chat's runner)", false]]) {
  test("LO7 browser: the Memory page is view only: a folder's memory opens with no Edit button; " + name, skip, () => withBrowser(async (browser) => {
    const { p, st } = await site(browser, { memory });
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "memory" })));
    await p.waitForSelector(".cd-memory [data-tab=auto]");
    // Instructions / Rules: this fake app has no writer (memedit-1216): nothing to press or type in.
    const live = ".cd-mem-pane button:not([disabled]), .cd-mem-pane textarea, .cd-mem-pane input, .cd-mem-pane select";
    assert.equal(await p.$$eval(live, (xs) => xs.length), 0);
    await p.click(".cd-memory [data-tab=auto]");
    await p.waitForSelector(".cd-memory [data-mem='mem:tests.md']");
    await p.click(".cd-memory [data-mem='mem:tests.md']");
    await p.waitForFunction(() => /The cart tests need the fake payment key\./.test((document.querySelector(".cd-mem-pane") || {}).textContent || ""));
    if (memory) await shot(p, "3-memory-folder");
    assert.match(await p.textContent(".cd-mem-pane"), /How to run the tests[\s\S]*Saved in tests\.md on this computer[\s\S]*The cart tests need the fake payment key\./);
    assert.equal(await p.$("#cdMemEdit"), null);
    // Nothing in the open memory can be pressed or typed in; the disabled Edit says why.
    assert.equal(await p.$$eval(live + ", .cd-mem-pane [contenteditable]", (xs) => xs.length), 0);
    assert.match(await p.textContent(".cd-mem-acts"), /Update the desktop app to change this\./);
    // The index opens the same way.
    await p.click(".cd-memory [data-mem='mem:MEMORY.md']");
    await p.waitForFunction(() => /Memory index/.test((document.querySelector(".cd-mem-pane h2") || {}).textContent || ""));
    assert.equal(await p.$$eval(live, (xs) => xs.length), 0);
    assert.equal(await p.$(".cd-memedit"), null);
    assert.deepEqual(await p.evaluate(() => window.__memSaved), []);
    assert.deepEqual(st.hits.filter((h) => !/^GET /.test(h) && /memory/.test(h)), []);
    assert.deepEqual(st.errors, []);
  }));
}
