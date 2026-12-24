// LOCAL MODE, PHASE 2 IN CHROMIUM (2026-11-30), the desktop bridge stubbed: Start makes a local chat on the server and opens
// it; a message goes to the runner through the bridge and its steps come back into the same chat; the turn is saved on the
// server; Stop ends the runner. In a plain browser a local chat is read-only and says where it lives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LOCAL_MODE_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "local-mode-1130b-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
// The bridge, stubbed like the app's: a trusted folder; a runner whose turn shows a command and an answer.
const BRIDGE = `(() => { const F = [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }];
  window.__calls = []; let ev = [], done = false, polls = 0;
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => (window.__choose ? { ...(F.find((x) => x.path === window.__choose) || {}) } : null), trust: async () => true, forget: async () => true,
    signin: async (o) => { window.__calls.push(['signin', !!o.token]); return { ok: true, computerId: '${CID}' }; },
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true, folder: o.folder, shell: 'bash' }; },
    stop: async (o) => { window.__calls.push(['stop', o.chat]); return { ok: true, stopped: true }; },
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body && o.body.mode]);
      if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.text }]; done = false; polls = 0; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { polls++;
        if (window.__hold) return { status: 200, body: { running: true, events: [], next: ev.length } };
        if (polls === 1) { ev.push({ type: 'bash', id: 'c1', command: 'npm test', timeoutS: 120 }, { type: 'result', id: 'c1', code: 0, output: '12 passing' }); return { status: 200, body: { running: true, events: ev.slice(0), next: ev.length } }; }
        ev.push({ type: 'done', text: 'All 12 tests pass in ~/projects/shop.' }); done = true;
        return { status: 200, body: { running: false, events: ev.slice(3), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: 'run the tests' }, { role: 'assistant', content: 'All 12 tests pass.' }] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;

const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/projects/shop", mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, { desktop, openLocal } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  if (desktop) await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  const made = { v: !!openLocal };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname, req.postData() || ""]);
      if (m === "POST" && u.pathname === "/api/coder/projects") { made.v = true; return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, project: LOCAL }) }); }
      if (m === "POST" && u.pathname === "/api/coder/projects/local-shop1/local-save") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, project: { ...LOCAL, title: "run the tests", turn: 1 } }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }] },
        "GET /api/coder/projects": { projects: made.v ? [{ id: "local-shop1", title: openLocal ? "Fix the cart" : "", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] : [] },
        "GET /api/coder/projects/local-shop1": { project: openLocal ? { ...LOCAL, title: "Fix the cart" } : LOCAL, events: openLocal ? [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }] : [], messages: [], queue: [] },
        "GET /api/coder/projects/local-shop1/local-setup": { ok: true, toolsPage: {}, rules: { allow: ["Bash(npm test)"] }, mode: "default" },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors, api };
}

test("browser: a local chat in the desktop app: Start, a message through the bridge, its steps in the chat, saved on the server", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, { desktop: true });
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlForm");
    await p.evaluate(() => { window.__choose = "/Users/ana/projects/shop"; });
    await p.click("#cdNlOpenFolder");
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").includes("shop"));
    // (2026-12-03: the first message, typed on the new-chat screen, starts the chat.)
    await p.fill("#cdNlIn", "run the tests");
    await p.press("#cdNlIn", "Enter");
    // (2026-12-03: no Cloud or Local chip any more; the chat's folder shows in its bar.)
    await p.waitForSelector("#cdDirChip");
    assert.match(await p.textContent("#cdDirChip"), /shop/);
    assert.equal(await p.$(".cd-head .cd-repo-bar"), null);
    const made = api.find((x) => x[0] === "POST" && x[1] === "/api/coder/projects");
    assert.deepEqual(JSON.parse(made[2]), { where: "local", folder: "/Users/ana/projects/shop", computer: "Ana’s MacBook", computerId: CID, kind: "folder" });
    await p.waitForFunction(() => document.body.textContent.includes("All 12 tests pass in ~/projects/shop."), null, { timeout: 15000 });
    // (The command is shown as a step, its words in the step row.)
    assert.ok(/npm test|Ran|command/i.test(await p.textContent(".cd-log, .cd-chat, main, body")));
    await shot(p, "1-local-chat");
    const calls = await p.evaluate(() => window.__calls);
    assert.deepEqual(calls.find((c) => c[0] === "start"), ["start", "local-shop1", "/Users/ana/projects/shop"]);
    assert.deepEqual(calls.find((c) => c[2] === "/turn"), ["call", "POST", "/turn", "auto"], "a new chat starts in Auto (the owner, 2026-12-15)");
    await p.waitForFunction(() => true);
    // (2026-12-13: the turn's first steps are saved at once, the rest and the conversation with its last save.)
    const saves = () => api.filter((x) => x[1].endsWith("/local-save")).map((x) => JSON.parse(x[2]));
    for (let i = 0; i < 50 && !saves().some((x) => !x.partial); i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(saves().flatMap((x) => x.events).map((e) => e.type), ["user", "bash", "result", "done"]);
    const save = saves().find((x) => !x.partial);
    assert.equal(save.messages.length, 2);
    // Nothing of a cloud chat's machine was asked for.
    assert.equal(api.some((x) => /\/(message|stream|state|warm)$/.test(x[1])), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: Stop on a running local chat ends its runner", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: true, openLocal: true });
    await p.evaluate(() => { window.__hold = true; });
    await p.click('.gf-item[data-chat="local-shop1"]');
    await p.waitForSelector("#cdIn");
    await p.fill("#cdIn", "run the tests");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/turn"));
    await shot(p, "2-running");
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "stop"), null, { timeout: 5000 }).catch(() => null);
    // (Clicked by its selector, found afresh at the click: the button held from an earlier look was drawn again before the
    // click on a slow machine, "Element is not attached to the DOM".)
    if (!(await p.evaluate(() => window.__calls.some((c) => c[0] === "stop")))) await p.locator("#cdStop, .cd-stop").first().click({ timeout: 10000 }).catch(() => null);
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "stop"), null, { timeout: 15000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: a plain browser does not list a local chat (2026-12-24); its link opens it read-only and says it lives on its computer", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: false, openLocal: true });
    assert.equal(await p.$('.gf-item[data-chat="local-shop1"]'), null, "not in its list");
    await p.evaluate(() => window.CoderView.split.open("local-shop1"));
    await p.waitForSelector("#cdLocalAway");
    assert.equal(await p.textContent("#cdLocalAway"), "This chat lives on Ana’s MacBook. Open it in the desktop app there to continue.");
    assert.equal(await p.$("#cdIn"), null, "no message box");
    assert.ok((await p.textContent("body")).includes("Fixed the cart total."), "its messages are shown");
    await shot(p, "3-browser-readonly");
    // (2026-12-03: no Cloud | Local switch any more: a browser's New chat points to the desktop app.)
    await p.click("#cdSideNew");
    await p.waitForSelector("#cdNeedDesktop, .cd-repos, .cd-title");
    assert.equal(await p.$("[data-where]"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// A FOLDER CHAT'S FOLDER UNDER THE BOX (owner, 2026-12-11: a chat is a GitHub repository OR a folder): no folder in the top bar;
// on the left under the box, the folder icon and its name as plain text, the full path on hover; its menu lists the added
// folders (each with ✕) and "Add another folder…".
test("browser: a folder chat shows its folder under the box on the left, not in the top bar; the added-folders menu works", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desktop: true, openLocal: true });
    await p.evaluate(() => localStorage.setItem("gf_localdirs:local-shop1", JSON.stringify(["/Users/ana/projects/lib"])));
    await p.click('.gf-item[data-chat="local-shop1"]');
    await p.waitForSelector("#cdIn");
    await p.waitForSelector("#cdDirChip");
    assert.equal(await p.$(".cd-head .cd-repo-bar"), null, "no folder in the top bar");
    assert.equal(await p.$("#cdGhLine"), null);
    assert.deepEqual(await p.evaluate(() => [...document.querySelector(".cd-picks").children].slice(0, 2).map((e) => e.className)), ["cd-pick cd-pick-ro cd-pick-place", "cd-dir-wrap"], "first on the left, after where it runs");
    assert.match(await p.textContent("#cdDirChip"), /shop \+1/);
    assert.equal(await p.getAttribute("#cdDirChip", "data-tip"), "/Users/ana/projects/shop");
    assert.ok(await p.$("#cdDirChip svg path[d^='M3 6.5']"), "the folder icon");
    const bg = await p.evaluate(() => getComputedStyle(document.querySelector("#cdDirChip")).backgroundColor);
    assert.match(bg, /rgba\(0, 0, 0, 0\)|transparent/, "plain text");
    if (process.env.FOLDERROW_SHOT) await p.screenshot({ path: process.env.FOLDERROW_SHOT });
    await p.click("#cdDirChip");
    await p.waitForSelector("#cdDirMenu");
    assert.match(await p.textContent("#cdDirMenu"), /\/Users\/ana\/projects\/lib/);
    assert.match(await p.textContent("#cdDirMenu"), /Add another folder/);
    await p.click("#cdDirMenu [data-rmdir]");
    await p.waitForFunction(() => !/\+1/.test(document.querySelector("#cdDirChip").textContent));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
