// THE TERMINAL BUTTON IN A LOCAL CHAT'S TOP BAR IS ITS ICON, NOT THE WORD (owner, 2026-12-04: "can we get rid of it and just
// have the logo there?"). The button between "Open in" and the three dots shows the page's own >_ icon; it keeps its name for
// screen readers, its tooltip, its pressed look while the terminal is open, and a click still opens and closes the terminal.
// The word Terminal stays in the Panes list and in the three-dots menu.
//
//  TI1 the page's code: the button is drawn with ICON.term, no word, with its name and tooltip; sized as the side-panel button.
//  TI2 in the browser: the icon is there, no word shows, the name and tooltip are right, it is as big as the side-panel
//      button, a click opens the terminal (pressed) and another closes it; the word stays in the menu and the Panes list.
//  TI3 in the dark: the icon shows light on the dark bar.
//
// TERMICON_SHOTS=<folder> TERMICON_TAG=before|after also saves the pictures (the whole window and the top bar).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

test("TI1 the page's code: the Terminal button is the >_ icon with its name and tooltip, no word", () => {
  const head = (ui.match(/function deskHeadHTML[\s\S]*?\n  }\n/) || [""])[0];
  assert.ok(head.length > 500);
  assert.match(head, /<button type="button" class="cd-hbtn cd-term-btn' \+ \(D\.term && D\.term\.open \? ' is-sel' : ''\) \+ '" data-desk="term" id="cdTermBtn" aria-label="Terminal" data-tip="Terminal \(Ctrl\+`\)" aria-pressed="' \+ !!\(D\.term && D\.term\.open\) \+ '">' \+ ICON\.term \+ '<\/button>'/);
  assert.doesNotMatch(head, />Terminal<\/button>/, "no word on the button");
  assert.match(head, />Open in ▾<\/button>/, "Open in is as it was");
  assert.doesNotMatch(head, />⋮<\/button>/, "no three dots since 2026-12-11");
  assert.match(ui, /\[\['term', 'Terminal', 'Ctrl\+`'/, "the word stays in the panes' list");
  assert.match(ui, /term: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"[^']*><path d="M4 17l6-5-6-5M12 19h8"\/><\/svg>'/, "the page's own >_ icon");
  assert.ok(css.includes("#gfApp .cd-head .cd-hbtn.cd-term-btn { width: 30px; height: 30px; padding: 0; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; }"));
  assert.ok(css.includes("#gfApp .cd-head .cd-hbtn.cd-term-btn svg { width: 16px; height: 16px; }"));
  // The bar is shorter now, so its three-dots menu opens further left, where a minimized terminal can float: the menu is on top
  // (in the browser: LD2 of local-desk-1202 clicks "Show side panel" there).
  assert.ok(css.includes("#gfApp .cd-head .cd-desk-menu { z-index: 45; }"));
  assert.match(css, /body:has\(#gfApp\) \.cd-tp \{ position: fixed; z-index: 40;/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const NEW = "/Users/ana/code/my-app";
const PATCH = "diff --git a/src/auth/login.js b/src/auth/login.js\\n--- a/src/auth/login.js\\n+++ b/src/auth/login.js\\n@@ -38,7 +38,15 @@ export async function signIn(form) {\\n   const user = await checkPassword(form);\\n   setSession(user);\\n-  location.href = '/';\\n+  const next = new URL(location.href).searchParams.get('next');\\n+  location.href = safeNext(next) || '/';\\n+}\\n+\\n+function safeNext(p) {\\n+  if (!p || !p.startsWith('/') || p.startsWith('//')) return null;\\n+  return p;\\n+}\\n+\\n }\\n";
const BRIDGE = `(() => { const F = [];
  window.__calls = []; window.__pr = null; window.__prResult = { ok: false, need: 'install' }; let ev = [];
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }, { id: 'files', label: 'Finder' }, { id: 'vscode', label: 'VS Code' }, { id: 'cursor', label: 'Cursor' }],
      open: async (o) => { window.__calls.push(['open', o]); return { ok: true }; }, focus: async () => true,
      termStart: async (o) => { window.__calls.push(['termStart', o]); window.__term = o.id; return { ok: true }; },
      termInput: async (o) => { window.__calls.push(['termInput', o]); setTimeout(() => window.__termFn && window.__termFn({ id: o.id, data: o.data.trim() === 'git status' ? 'On branch main\\nnothing to commit, working tree clean\\n' : '', exit: null }), 20); return { ok: true }; },
      termStop: async () => ({ ok: true }), onTerm: (fn) => { window.__termFn = fn; return () => {}; },
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async (o) => { window.__calls.push(['paneBounds', o]); return { ok: true }; }, paneNav: async (o) => { window.__calls.push(['paneNav', o]); return { ok: true }; },
      paneClear: async () => ({ ok: true }), paneFile: async (o) => { window.__calls.push(['paneFile', o]); return { ok: true }; }, onBrowser: () => () => {},
      previewList: async () => ({ found: true, autoVerify: true, errors: [], configurations: [{ name: 'web', port: 3000, url: 'http://localhost:' + (window.__pv ? 3001 : 3000), running: !!window.__pv, attach: false }, { name: 'api', port: 8080, url: 'http://localhost:8080', running: false, attach: false }] }),
      previewStart: async (o) => { window.__calls.push(['previewStart', o]); window.__pv = true; return { ok: true, url: 'http://localhost:3001/', port: 3001 }; },
      previewStop: async (o) => { window.__calls.push(['previewStop', o]); window.__pv = false; return { ok: true, stopped: 1 }; },
      onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => { const f = { path: '${NEW}', label: '${NEW}', name: 'my-app', trusted: false }; F.unshift(f); return { ...f }; },
    trust: async (p) => { const f = F.find((x) => x.path === p); if (f) f.trusted = true; return true; }, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push([p, o.body]);
      if (p === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (p === '/state') { ev.push({ type: 'text', text: 'Fixed. After signing in, the page now returns to the address in ?next=, and only when it is on your own site. I added a test for it.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (p === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', add: 12, del: 1, files: [{ path: 'src/auth/login.js', add: 9, del: 1 }, { path: 'test/login.test.js', add: 3, del: 0, untracked: true }] } };
      if (p === '/git/diff') return { status: 200, body: { ok: true, repo: true, files: [{ path: 'src/auth/login.js', add: 9, del: 1, patch: "${PATCH}" }, { path: 'test/login.test.js', add: 3, del: 0, untracked: true, patch: "@@ -0,0 +1,3 @@\\n+test('next', () => {\\n+  expect(safeNext('/a')).toBe('/a');\\n+});\\n" }] } };
      if (p === '/git/prstatus') return { status: 200, body: { ok: true, pr: window.__pr } };
      if (p === '/git/pr') { const r = window.__prResult; if (r.ok) window.__pr = { url: 'https://github.com/ana/my-app/pull/42', state: 'OPEN', number: 42, title: 'Fix login redirect', autoMerge: false, checks: { total: 3, passed: 2, failed: 1, pending: 0, failing: ['lint'] } }; return { status: 200, body: r }; }
      if (p === '/git/merge') { window.__pr = { ...window.__pr, autoMerge: true }; return { status: 200, body: { ok: true } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-new1", name: "my-app", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: NEW, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, colorScheme = "light") {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2, colorScheme, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
  if (colorScheme === "dark") await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch {} }); // (Dark is chosen on the device since 2026-12-11; the computer's own setting is no longer followed.)
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  const st = { made: false, title: "Fix login redirect", turn: 0, events: [] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); st.turn++; st.events.push(...(b.events || [])); return j({ ok: true, project: { ...LOCAL, title: st.title, turn: st.turn } }); }
      if (u.pathname === "/api/coder/projects/local-new1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-new1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: st.made ? [{ id: "local-new1", title: st.title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] : [] },
        "GET /api/coder/projects/local-new1": { project: { ...LOCAL, title: st.title, turn: st.turn }, events: st.events, messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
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
  await p.click("#cdSideNew");
  await p.waitForSelector("#cdNlForm");
  await p.click("#cdNlOpenFolder");
  await p.waitForSelector("#cdTrustWrap"); await p.click("#cdTrustYes");
  await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "my-app"));
  await p.fill("#cdNlIn", "The login page sends people back to / instead of where they were. Fix it.");
  await p.press("#cdNlIn", "Enter");
  return { p, errors };
}
const SHOTS = process.env.TERMICON_SHOTS || "", TAG = process.env.TERMICON_TAG || "after", BEFORE = TAG === "before";
const bar = async (p, name) => { if (!SHOTS) return; const b = await p.locator(".cd-head").boundingBox(); await p.screenshot({ path: path.join(SHOTS, name), clip: { x: b.x, y: b.y, width: b.width, height: b.height + 6 } }); };
const whole = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name) }); };
const settled = async (p) => { await p.waitForSelector("#cdTermBtn", { timeout: 10000 }); await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/state")); await p.waitForFunction(() => /Fixed\. After signing in/.test(document.body.textContent)); await p.mouse.move(700, 500); await p.waitForTimeout(400); };

test("TI2 in the browser: the icon, no word, its name and tooltip, the side-panel button's size; a click opens and closes the terminal", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await settled(p);
    await whole(p, TAG + ".png"); await bar(p, TAG + "-bar.png");
    if (!BEFORE) {
      assert.equal((await p.textContent("#cdTermBtn")).trim(), "", "no word");
      assert.equal(await p.locator("#cdTermBtn svg").count(), 1, "the icon");
      assert.equal(await p.getAttribute("#cdTermBtn svg", "aria-hidden"), "true");
      assert.equal(await p.getAttribute("#cdTermBtn", "aria-label"), "Terminal");
      assert.equal(await p.getAttribute("#cdTermBtn", "data-tip"), "Terminal (Ctrl+`)");
      assert.equal(await p.locator(".cd-head").getByRole("button", { name: "Terminal", exact: true }).count(), 1, "found by its name in the bar");
      const size = (s) => p.locator(s).boundingBox().then((b) => [Math.round(b.width), Math.round(b.height)]);
      assert.deepEqual(await size("#cdTermBtn"), [30, 30]);
      assert.deepEqual(await size("#cdTermBtn"), await size("#cdBrBtn"), "as big as the Browser button (no side-panel button since 2026-12-11)");
      assert.deepEqual(await size("#cdTermBtn svg"), [16, 16]);
      // After "Open in", on one line (no three dots since 2026-12-11).
      const x = (s) => p.locator(s).boundingBox().then((b) => b.x);
      assert.ok((await x("#cdTermBtn")) < (await x("#cdBrBtn")) && (await x("#cdBrBtn")) < (await x("#cdOpenIn")), "terminal, globe, then Open in (2026-12-11)");
      assert.equal(await p.$("#cdDeskMore"), null);
      assert.equal(await p.getAttribute("#cdTermBtn", "data-tip"), "Terminal (Ctrl+`)");
      assert.equal(await p.textContent("#cdOpenIn"), "Open in ▾");
    }
    // A click opens the terminal; the button is pressed.
    assert.equal(await p.getAttribute("#cdTermBtn", "aria-pressed"), "false");
    const rest = await p.evaluate(() => getComputedStyle(document.getElementById("cdTermBtn")).backgroundColor);
    await p.click("#cdTermBtn");
    await p.waitForSelector("#cdTerm:not([hidden]) .cd-tp-tab", { timeout: 15000 });
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "termStart"));
    assert.equal(await p.getAttribute("#cdTermBtn", "aria-pressed"), "true");
    await p.mouse.move(700, 500); await p.waitForTimeout(400);
    const on = await p.evaluate(() => getComputedStyle(document.getElementById("cdTermBtn")).backgroundColor);
    assert.notEqual(on, rest, "it looks pressed");
    assert.equal(on, "rgb(233, 233, 233)", "the selected grey (2026-12-11)");
    await whole(p, TAG + "-open.png"); await bar(p, TAG + "-bar-open.png");
    if (!BEFORE) {
      assert.equal(await p.locator("#cdTermBtn svg").count(), 1, "still the icon");
      // The word stays in the Panes list.
      if (await p.$(".cd-rp-panes")) assert.match(await p.textContent(".cd-rp-panes"), /Terminal/);
    }
    // Another click closes it.
    await p.click("#cdTermBtn");
    await p.waitForFunction(() => document.getElementById("cdTermBtn").getAttribute("aria-pressed") === "false");
    assert.ok(await p.evaluate(() => { const t = document.getElementById("cdTerm"); return !t || t.hidden; }), "the terminal is closed");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TI3 in the dark: the icon shows light on the dark bar, pressed too", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, "dark");
    await settled(p);
    await whole(p, TAG + "-dark.png"); await bar(p, TAG + "-bar-dark.png");
    const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000; };
    const look = () => p.evaluate(() => { const b = document.getElementById("cdTermBtn"), h = document.querySelector(".cd-head"); return { ink: getComputedStyle(b).color, bg: getComputedStyle(b).backgroundColor, page: getComputedStyle(document.body).backgroundColor, more: getComputedStyle(document.getElementById("cdOpenIn")).color }; });
    const a = await look();
    assert.ok(lum(a.page) < 80, "the page is dark: " + a.page);
    assert.ok(lum(a.ink) > 120, "the icon is light: " + a.ink);
    if (!BEFORE) {
      assert.equal(a.ink, a.more, "the same ink as Open in");
      assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("#cdTermBtn svg")).stroke), a.ink, "the icon takes the button's ink");
    }
    await p.click("#cdTermBtn");
    await p.waitForSelector("#cdTerm:not([hidden]) .cd-tp-tab", { timeout: 15000 });
    await p.mouse.move(700, 500); await p.waitForTimeout(400);
    const b = await look();
    assert.ok(lum(b.ink) - lum(b.bg) > 80, "pressed: light on dark, " + b.ink + " on " + b.bg);
    await bar(p, TAG + "-bar-dark-open.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
