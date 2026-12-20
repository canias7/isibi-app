// THE DESKTOP'S NEW CHAT (2026-12-03, the owner's approved mockups; the desktop docs' "Start a session"): the message box
// first; under it the environment selector ("This computer"), then the project folder control, then model, effort and mode.
// The environment menu: a search field, Local "This computer ✓", Cloud greyed and "Paused", New environment greyed, no SSH.
// What to work on (2026-12-10, the owner's option E): in the middle, "Select folder to work in…" and "No folder"; in an app
// that can clone, the GitHub repositories above them (gh-flow-1210). The folder chip only shows the choice. No folder is a real choice, but the runner works only in a trusted folder, so sending says so.
// The first message starts the chat. In a plain browser, today's new chat (Cloud | Local switch) stays.
//
//   NEWCHAT_SHOTS=<folder> node --test test/newchat-local-1203.test.mjs   saves the 2x screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");

test("NC1 the new-chat screen's parts are in the page: box first, the chips, both menus, the no-folder message", () => {
  assert.match(PAGE, /placeholder="Describe a task or ask a question"/);
  assert.doesNotMatch(PAGE, /Choose a folder to work in/, "the card is gone (owner, 2026-12-10)");
  assert.match(PAGE, /What do you want to work on\?/);
  assert.match(PAGE, /placeholder="Search environments"/);
  assert.doesNotMatch(PAGE, /cd-nl-paused/); // (2026-12-03: the Cloud group was deleted)
  assert.match(PAGE, /id="cdNlNewEnv"><b aria-hidden="true">\+<\/b><span>New environment<\/span>/);
  assert.doesNotMatch(PAGE, /id="cdNlNoFolder"/);
  assert.match(PAGE, /id="cdNlOpenFolder" data-tip="' \+ esc\(folderOn \? L\.pick : 'Open a folder on this computer'\) \+ '" aria-label="Open a folder on this computer"/); // (the + folder box beside GitHub repository: picker 2026-12-11)
  assert.equal(/cd-nl[^\n]*SSH/.test(PAGE), false, "no SSH entry");
  assert.equal(/cd-nl-foldmenu[^\n]*Recent/.test(PAGE), false, "no Recent in the folder menu");
  assert.match(PAGE, /if \(DESKTOP_LOCAL && !GLOOPY\) \{ if \(!S\.local\) setTimeout\(loadLocal, 0\); return newLocalHTML\(\) \+ trustHTML\(\); \}/);
  assert.match(PAGE, /if \(!S\.local\.pick\) \{ S\.local\.error = NO_FOLDER_TEXT;/);
  for (const s of [".cd-nl-menu", ".cd-nl-chip", ".cd-nl-item"]) { assert.ok(CSS.includes("#gfApp " + s), s); assert.ok(DARK.includes("#gfApp " + s), "dark " + s); }
});

// ── IN CHROMIUM, the desktop bridge stubbed ──────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.NEWCHAT_SHOTS || "";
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
      if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { ev.push({ type: 'done', text: 'Done here.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, { desktop = true, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch {} }); // (Dark is chosen on the device since 2026-12-11; the computer's own setting is no longer followed.)
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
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

test("NC2 the empty new chat: the box, then This computer, Choose folder, and model, effort and mode on the right", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("#cdNlForm");
    await p.waitForSelector(".cd-local-conn:has-text('Connected')");
    assert.equal(await p.$("[data-where]"), null, "no Cloud | Local switch");
    assert.equal(await p.$(".cd-folder"), null, "no folder list");
    assert.equal(await p.getAttribute("#cdNlIn", "placeholder"), "Describe a task or ask a question");
    assert.equal(await p.$("#cdNlCard"), null, "no folder card (owner, 2026-12-10)");
    assert.deepEqual(await p.$$eval(".cd-nl-left .cd-nl-chip span", (l) => l.map((x) => x.textContent)), ["This computer"]); // (no Worktree chip, 2026-12-05; no folder chip under the box while picking, owner 2026-12-11)
    assert.ok(await p.$(".cd-nl-right #cdModelEff") && await p.$(".cd-nl-right #cdNlPlan"));
    assert.equal(await p.textContent("#cdNlPlan span"), "Auto");
    // The order: box, row.
    const ys = await p.evaluate(([s_, a_]) => ((l) => l.map((x) => x.getBoundingClientRect().top))([...document.querySelectorAll(s_)], a_), ["#cdNlForm, .cd-nl-row", null]);
    assert.ok(ys[0] < ys[1], JSON.stringify(ys));
    await shot(p, "01-empty-new-chat");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NC3 the environment menu: search, This computer ✓, no Cloud group, New environment, no SSH", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("#cdNlForm");
    await p.click("#cdNlEnv");
    await p.waitForSelector("#cdNlEnvMenu");
    assert.equal(await p.getAttribute("#cdNlEnvQ", "placeholder"), "Search environments");
    assert.match(await p.textContent("#cdNlLocal"), /This computer✓/);
    assert.equal(await p.getAttribute("#cdNlLocal", "aria-checked"), "true");
    // (2026-12-03: the Cloud group is gone from the menu with the rest of the cloud.)
    assert.equal(/Cloud/.test(await p.textContent("#cdNlEnvMenu")), false);
    assert.equal(await p.$eval("#cdNlNewEnv", (b) => b.disabled), false, "saved local environments (2026-12-02)");
    assert.equal((await p.textContent("#cdNlEnvMenu")).includes("SSH"), false);
    await shot(p, "02-environment-menu");
    // The search narrows the list.
    await p.fill("#cdNlEnvQ", "zzz");
    assert.equal(await p.$("#cdNlLocal"), null);
    await p.fill("#cdNlEnvQ", "this");
    assert.ok(await p.$("#cdNlLocal"));
    assert.equal(await p.$("[data-nl-cloud]"), null);
    // A click outside closes it.
    await p.mouse.click(1200, 60);
    await p.waitForSelector("#cdNlEnvMenu", { state: "detached" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NC4 what to work on: one folder box (+ and a folder) beside GitHub repository (2026-12-11); a folder asks to trust, then shows as chosen", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("#cdNlPick");
    assert.equal(await p.textContent(".cd-nl-ptitle"), "What do you want to work on?");
    assert.equal(await p.$("#cdNlRepoList"), null, "no repositories in an app that can't clone");
    assert.equal(await p.getAttribute("#cdNlOpenFolder", "aria-label"), "Open a folder on this computer"); // (the picker of 2026-12-11)
    assert.equal(await p.$("#cdNlNoFolder"), null);
    assert.equal((await p.textContent("#cdNlPick")).includes("Recent"), false);
    await shot(p, "03-folder-menu");
    await p.evaluate((d) => { window.__choose = d; }, NEW);
    await p.click("#cdNlOpenFolder");
    await p.waitForSelector("#cdTrustWrap");
    assert.equal(await p.textContent(".cd-trust-path"), NEW);
    await p.click("#cdTrustYes");
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "my-project"));
    assert.deepEqual((await calls(p)).filter((c) => c[0] !== "call").map((c) => c.join(" ")), ["choose", "trust " + NEW]);
    assert.equal(await p.getAttribute("#cdNlOpenFolder", "aria-pressed"), "true");
    assert.match(await p.getAttribute("#cdNlOpenFolder", "data-tip"), /\/my-project$/); // (the box shows it chosen; its tooltip names the folder)
    await shot(p, "04-folder-chosen");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NC5 an app with no scratch folder (before 2026-12-10): sending with No folder says so, keeps the message, starts nothing", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await p.waitForSelector("#cdNlForm");
    // (Nothing picked is a no-folder chat.)
    assert.equal(await p.$("#cdNlOpenFolder.is-on"), null);
    await p.fill("#cdNlIn", "say hi");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector("#cdNlErr");
    assert.match(await p.textContent("#cdNlErr"), /Coder can only work in a folder on this computer\. Choose a folder with Open folder… to start this chat\./);
    assert.equal(await p.inputValue("#cdNlIn"), "say hi");
    assert.equal(api.some((x) => x[0] === "POST" && x[1] === "/api/coder/projects"), false);
    assert.equal((await calls(p)).some((c) => c[0] === "start"), false);
    await shot(p, "05-no-folder");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NC6 the first message starts the local chat (its record, the runner in the folder, the turn in Auto, the default mode since 2026-12-15) and lists it in Recents", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await p.waitForSelector("#cdNlForm");
    await p.evaluate((d) => { window.__choose = d; }, SHOP);
    await p.click("#cdNlOpenFolder");
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "shop"));
    await p.fill("#cdNlIn", "list the files");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("Done here."));
    const made = api.find((x) => x[0] === "POST" && x[1] === "/api/coder/projects");
    assert.deepEqual(JSON.parse(made[2]), { where: "local", folder: SHOP, computer: "Ana’s MacBook", computerId: CID, kind: "folder" });
    const c = await calls(p);
    assert.deepEqual(c.find((x) => x[0] === "start"), ["start", "local-shop1", SHOP]);
    assert.deepEqual(c.find((x) => x[2] === "/turn").slice(0, 5), ["call", "POST", "/turn", "auto", "list the files"]);
    await p.waitForSelector('.gf-item[data-chat="local-shop1"]', { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NC7 Plan picked on the new chat: the first turn goes in Plan", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("#cdNlForm");
    await p.evaluate(() => { const b = document.querySelector('#cdNlPlan'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdNlPlan"][data-sw="' + w + '"]'); if (r) r.click(); });
    assert.match(await p.textContent("#cdNlPlan span"), /Plan/);
    await p.evaluate((d) => { window.__choose = d; }, SHOP);
    await p.click("#cdNlOpenFolder");
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "shop"));
    await p.fill("#cdNlIn", "plan it");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("Done here."));
    assert.equal((await calls(p)).find((x) => x[2] === "/turn")[3], "plan");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NC8 dark mode: the menus are dark", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { dark: true });
    await p.waitForSelector(".cd-nl-ptab");
    // (Read in the page, from the element that is there now: the page redraws while it loads, and a handle taken a moment
    // earlier is of an element already replaced, whose colour reads as "". The deploy's runner, 2026-12-04.)
    const bg = (sel) => p.waitForFunction((q) => { const e = document.querySelector(q); const c = e && e.isConnected ? getComputedStyle(e).backgroundColor : ""; return c === "rgb(38, 38, 36)" ? c : false; }, sel, { timeout: 15000 }).then((h) => h.jsonValue(), () => p.evaluate((q) => { const e = document.querySelector(q); return e ? getComputedStyle(e).backgroundColor : "(none)"; }, sel));
    assert.equal(await p.$eval(".cd-nl-ptab", (e) => getComputedStyle(e).backgroundColor), "rgb(37, 37, 37)"); // (the GitHub repository tab: picker of 2026-12-11)
    await p.click("#cdNlEnv");
    assert.equal(await bg("#cdNlEnvMenu"), "rgb(38, 38, 36)");
    await shot(p, "06-dark-environment-menu");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NC9 in a plain browser (no desktop bridge): today's new chat, no Cloud | Local switch, no chips", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: false });
    // (2026-12-03: no Cloud | Local switch any more.)
    await p.waitForSelector(".cd-repo, #cdNeedDesktop");
    assert.equal(await p.$("[data-where]"), null);
    assert.equal(await p.$("#cdNlForm"), null);
    assert.equal(await p.$("#cdNlEnv"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
