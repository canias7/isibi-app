// /help (the owner, 2026-12-06): typing /help in a local chat or on the new-chat screen opens a window, in /mcp's style,
// with the commands you can type (the / list's own pool, in one A-to-Z list like the reference, no groups; the folder's skills apart as "Skills"), the keyboard
// shortcuts the page really has, and the way to Settings, the Tools page and the Skills page. A search box filters the
// commands. Esc closes it. No turn, no model call.
//
//   HELP_SHOTS=<folder> node --test test/help-1206.test.mjs   saves the 2x screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const SLASH = new Function("return " + /const SLASH = (\[[^\n]+\]);\n/.exec(PAGE)[1])();

test("H1 /help is in the / list with one plain line, and is handled on the page in a chat and on the new-chat screen", () => {
  const row = SLASH.find((r) => r[0] === "/help");
  assert.ok(row);
  assert.match(row[1], /commands/);
  assert.ok(PAGE.includes("const m = /^\\/(config|settings|skills|hooks|help)(?:\\s|$)/i.exec("));
  assert.ok(PAGE.includes("if (/^\\/(config|settings|skills|hooks|help)(?:\\s|$)/i.test(text)) { nlEmpty(); pageCmd(text); return; }"));
  assert.ok(PAGE.includes("if (c === 'help') showHelp();"));
});

test("H2 the window's commands come from the / list's own pool (slashPool), in one A-to-Z list with no groups", () => {
  assert.ok(PAGE.includes("return slashPool().filter("));
  const body = PAGE.slice(PAGE.indexOf("  function helpSections() {"), PAGE.indexOf("  function helpKeys() {"));
  assert.ok(body.includes("slashPool().map(slashLocal)"));
  assert.ok(body.includes("[['Commands', helpAZ("));
  assert.ok(body.includes("['Skills', helpAZ("));
  assert.equal(PAGE.includes("HELP_GROUPS"), false, "the groups are gone");
  for (const g of ["'Background work'", "'Code and review'", "'Settings and pages'", "'Pages Coder makes'"]) assert.equal(body.includes(g), false, g);
  assert.ok(PAGE.includes("const helpAZ = (r) => [...r].sort((x, y) => x[0].localeCompare(y[0]));"));
});

test("H3 every shortcut listed is one the page handles", () => {
  const keys = PAGE.slice(PAGE.indexOf("  function helpKeys() {"), PAGE.indexOf("  function showHelp(opt) {"));
  const has = [
    ["Shift+M", "KEY(e) === 'm') { e.preventDefault(); setChatMode("],
    ["Ctrl+B", "KEY(e) !== 'b') return;"],
    ["Ctrl+X Ctrl+K", "if (k !== 'k' || !chordXAt || Date.now() - chordXAt > CHORD_MS) { chordXAt = 0; return; }"],
    ["Esc Esc", "if (twice) {"],
    ["send the waiting message right away", "sendTyped(input, e.ctrlKey || e.metaKey ? { now: true } : undefined)"],
    ["Tab completes a path", "shellTab(input)"],
    ["Take the suggested message", "(e.key === 'Tab' || e.key === 'ArrowRight')"],
    ["Add the comment and send the comments", "if (e.metaKey || e.ctrlKey) return lprSendComments();"],
    ["Show or hide the terminal", "return deskTerm(); }"],
    ["Show or hide the browser", "return deskBrowser(); }"],
    ["pick that option", "const nth = k >= 1 && !e.ctrlKey"],
  ];
  for (const [said, code] of has) { assert.ok(keys.includes(said), said); assert.ok(PAGE.includes(code), code); }
  const win = keys + PAGE.slice(PAGE.indexOf("  function showHelp(opt) {"), PAGE.indexOf("  // ── THE SANDBOX (2026-12-05;"));
  assert.equal(/Claude|Anthropic|\.coder/.test(win), false);
  assert.ok(CSS.includes("#gfApp .cd-help-list {"));
});

// ── IN CHROMIUM, the desktop bridge stubbed ─────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.HELP_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop", NEW = "/Users/ana/projects/my-project";
const BRIDGE = `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }];
  window.__calls = []; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => { window.__calls.push(['choose']); if (!window.__choose) return null; let f = F.find((x) => x.path === window.__choose); if (!f) { f = { path: window.__choose, label: window.__choose, name: 'x', trusted: false }; F.unshift(f); } return { ...f }; },
    trust: async (p) => { window.__calls.push(['trust', p]); const f = F.find((x) => x.path === p); if (f) f.trusted = true; return true; }, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body && o.body.mode, o.body && o.body.text]);
      if (o.path === '/turn') { window.__n = (window.__n || 0) + 1; ev = [{ type: 'user', text: o.body.text }, { type: 'skills', list: [{ name: 'deploy-app', description: 'Build and ship the app', source: 'folder' }] }]; if (/fb/.test(o.body.text)) ev.push({ type: 'feedback', draftId: 'd1', title: 'Slow tests', area: 'tests', details: 'The tests are slow.' }); ev.push({ type: 'done', text: 'Answer ' + window.__n + '.' }); return { status: 200, body: { ok: true } }; }
      if (o.path === '/git/changes') return { status: 200, body: window.__changes ? { ok: true, repo: true, add: 2, del: 1, files: [{ path: 'src/app.js', add: 2, del: 1 }] } : { ok: true, repo: true, add: 0, del: 0, files: [] } };
      if (o.path === '/git/diff') return { status: 200, body: { ok: true, files: window.__changes ? [{ path: 'src/app.js', add: 2, del: 1, patch: '@@ -1,1 +1,2 @@\\n-old\\n+new\\n+more' }] : [] } };
      if (o.path.startsWith('/state')) { return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, { desktop = true, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://gofarther.test" });
  if (desktop) await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  const st = { made: false, title: "", turn: 0 };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); st.title = st.title || b.title; st.turn++; return j({ ok: true, project: { ...LOCAL, title: st.title, turn: st.turn } }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }] },
        "GET /api/coder/projects": { projects: [{ id: "c1", title: "Say hi in one short line.", repo: "ana/shop", at: Date.now() }, ...(st.made ? [{ id: "local-shop1", title: st.title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now(), ...(st.turn ? {} : { empty: true }) }] : [])] },
        "GET /api/coder/projects/local-shop1": { project: { ...LOCAL, title: st.title, turn: st.turn }, events: [], messages: [], queue: [] },
        "GET /api/coder/projects/c1": { project: { id: "c1", title: "Say hi in one short line.", repo: "ana/shop", branch: "coder/hi", at: Date.now() }, events: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e) + (process.env.NC_DEBUG ? e.stack : ""))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  return { ctx, p, errors, api, st };
}
const calls = (p) => p.evaluate(() => window.__calls);
const turns = async (p) => (await calls(p)).filter((x) => x[2] === "/turn");
const type = async (p, sel, text) => { await p.fill(sel, ""); await p.type(sel, text); };

/** A local chat in shop with one answer (and a feedback draft), opened from the new-chat screen. */
async function chat(browser) {
  const s = await site(browser);
  const { p } = s;
  await p.waitForSelector("#cdNlForm");
  await p.evaluate((d) => { window.__choose = d; }, SHOP);
  await p.click("#cdNlOpenFolder");
  await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "shop"));
  await p.fill("#cdNlIn", "hi fb");
  await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => document.body.textContent.includes("Answer 1."));
  await p.waitForSelector("#cdIn");
  return s;
}
/** Types a command in the chat's box and presses Enter. */
async function cmd(p, text) { await type(p, "#cdIn", text); await p.press("#cdIn", "Enter"); }
const noUnknown = async (p) => assert.equal((await p.textContent("#cdLog")).includes("Unknown command"), false);

const helpRows = (p) => p.$$eval(".cd-help [data-help-cmd]", (l) => l.map((x) => [x.dataset.helpCmd, x.querySelector("span").textContent]));
const slashRows = async (p, box) => { await type(p, box, "/"); await p.waitForSelector(".cd-slash[role=listbox]"); return p.$$eval(".cd-slash [data-slash]", (l) => l.map((b) => [b.dataset.slash, b.querySelector("span").textContent])); };
/** One A-to-Z list of Coder's commands with no heading of its own, then (in a chat) Skills, also A to Z; no group headings. */
async function azOnly(p, inChat) {
  const secs = await p.$$eval(".cd-help-cmds > section", (l) => l.map((x) => [x.dataset.helpSec, x.querySelector("h3") ? x.querySelector("h3").textContent : "", [...x.querySelectorAll("[data-help-cmd]")].map((li) => li.dataset.helpCmd)]));
  assert.deepEqual(secs.map(([t]) => t), inChat ? ["Commands", "Skills"] : ["Commands"]);
  assert.equal(secs[0][1], "", "no heading over Coder's own list");
  for (const [, , cmds] of secs) assert.deepEqual(cmds, [...cmds].sort((a, b) => a.localeCompare(b)), "A to Z");
  assert.ok(secs[0][2].length > 30);
  const heads = await p.$$eval(".cd-help-cmds h3", (l) => l.map((x) => x.textContent));
  assert.deepEqual(heads, inChat ? ["Skills"] : []);
}
const sorted = (r) => [...r].sort((a, b) => a[0].localeCompare(b[0]));

test("H4 in a local chat: /help opens the window with exactly the / list's commands, the skills apart, the shortcuts; search filters; Esc closes; no turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    const menu = await slashRows(p, "#cdIn");
    assert.ok(menu.some(([c]) => c === "/help"));
    assert.ok(menu.some(([c]) => c === "/deploy-app"), "the folder's skill is in the / list");
    await cmd(p, "/help");
    await p.waitForSelector(".cd-help[role=dialog]");
    await p.waitForFunction(() => document.activeElement && document.activeElement.id === "cdHelpQ", null, { timeout: 2000 }).catch(() => {});
    assert.equal(await p.evaluate(() => document.activeElement.id), "cdHelpQ", "the search box has the keyboard");
    // (A redraw takes the window off the page and it is put back: the keyboard stays in it.)
    await p.evaluate(() => new Promise((ok) => { const w = document.querySelector(".cd-help").parentElement; w.remove(); setTimeout(ok, 100); }));
    assert.equal(await p.evaluate(() => document.activeElement.id), "cdHelpQ", "still, after a redraw");
    assert.deepEqual(sorted(await helpRows(p)), sorted(menu), "the same list as the / menu");
    await azOnly(p, true);
    const skills = await p.$$eval(".cd-help [data-help-sec=Skills] [data-help-cmd]", (l) => l.map((x) => x.dataset.helpCmd));
    assert.ok(skills.includes("/deploy-app"));
    assert.equal(skills.includes("/help"), false);
    const text = await p.textContent(".cd-help");
    for (const k of ["Shift+Enter", "Ctrl+Shift+M", "Ctrl+B", "Esc Esc", "Permissions page", "Skills page", "Settings"]) assert.ok(text.includes(k), k);
    assert.equal(/Claude|Anthropic/.test(text), false);
    assert.equal(await p.evaluate(() => document.querySelector(".cd-help").getBoundingClientRect().width), 640);
    await shot(p, "05-help-az");
    await p.type("#cdHelpQ", "diff");
    await p.waitForFunction(() => document.querySelectorAll(".cd-help [data-help-cmd]").length === 1);
    assert.deepEqual((await helpRows(p)).map(([c]) => c), ["/diff"]);
    await shot(p, "02-help-searched");
    await p.fill("#cdHelpQ", "zzzz");
    await p.waitForSelector(".cd-help-none");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".cd-help-wrap", { state: "detached" });
    assert.equal(await p.evaluate(() => document.activeElement.id), "cdIn", "the keyboard goes back to the box");
    // From the / list too, and the Settings link.
    await type(p, "#cdIn", "/hel");
    await p.waitForSelector(".cd-slash [data-slash='/help']");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-help[role=dialog]");
    await p.click("[data-help-go=settings]");
    await p.waitForSelector(".cd-set-page[data-page=general]");
    assert.equal(await p.$(".cd-help-wrap"), null);
    assert.equal((await turns(p)).length, 1, "no turn");
    await noUnknown(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

for (const dark of [false, true]) test("H5 the new-chat screen" + (dark ? ", dark" : "") + ": /help lists exactly its / list, with no Skills section; nothing starts", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, { dark });
    await p.waitForSelector("#cdNlForm");
    await p.waitForSelector(".cd-local-conn:has-text('Connected')");
    const menu = await slashRows(p, "#cdNlIn");
    await type(p, "#cdNlIn", "/help"); await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-help[role=dialog]");
    assert.deepEqual(sorted(await helpRows(p)), sorted(menu));
    assert.equal(await p.$(".cd-help [data-help-sec=Skills]"), null);
    await azOnly(p, false);
    if (dark) assert.notEqual(await p.evaluate(() => getComputedStyle(document.querySelector(".cd-help")).backgroundColor), "rgb(255, 255, 255)");
    await shot(p, dark ? "06-help-az-dark" : "03-help-newchat");
    await p.keyboard.press("Tab");
    assert.notEqual(await p.evaluate(() => document.activeElement.id), "cdHelpQ", "Tab moves on inside the window");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".cd-help-wrap", { state: "detached" });
    assert.equal(api.some((x) => x[0] === "POST" && x[1] === "/api/coder/projects"), false, "no chat started");
    assert.equal((await calls(p)).some((c) => c[0] === "start" || c[2] === "/turn"), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
