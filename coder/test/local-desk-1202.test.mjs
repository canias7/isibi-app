// THE DESKTOP APP'S OWN TOOLS FOR A LOCAL CHAT (2026-12-02; the reference app's desktop docs): "Open in" (Terminal, Finder or
// Explorer, the editors found on the computer), the terminal pane (Ctrl+`), Preview (.claude/launch.json's dev servers) and the
// notification when a local chat finishes its turn while you aren't looking. The app's side: coder/desktop/test/desk.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

test("LD1 the page: the bridge, the head's buttons only in a local chat on this computer, notifications on by default", () => {
  assert.match(ui, /const DESKTOP_DESK = typeof window !== 'undefined' && window\.gofartherDesktop && window\.gofartherDesktop\.desk \?/);
  assert.match(ui, /const deskOk = \(p\) => !!\(DESKTOP_DESK && !GLOOPY && p && p\.where === 'local' && localHere\(p\) && p\.folder\);/);
  assert.match(ui, /localStorage\.getItem\('gf_local_notify'\) !== '0'/, "on unless turned off");
  assert.match(ui, /if \(justEnded && S\.project && S\.project\.where === 'local' && DESKTOP_APP && localNotifyOn\(\) && !\(document\.visibilityState === 'visible' && document\.hasFocus\(\)\)/);
  for (const c of ["#gfApp.has-term {", "#gfApp.has-browser {", "#gfApp .cd-desk-menu {", "body:has(#gfApp) .cd-brw .cd-desk-srv {", "#gfApp .cd-pvrow {"]) assert.ok(css.includes(c), c);
  const words = (ui.match(/function deskHeadHTML[\s\S]*?\n  function lprWire/) || [""])[0];
  assert.ok(words.length > 1000);
  assert.doesNotMatch(words, /Claude|Anthropic/);
});

// ── In Chromium, the desktop bridge stubbed (the runner's answers as local-git.mjs gives them) ────────────────────────────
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

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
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
  await p.waitForFunction(() => (document.querySelector("#cdNlOpenFolder.is-on") || {title: ""}).title.endsWith("/" + "my-app"));
  await p.fill("#cdNlIn", "The login page sends people back to / instead of where they were. Fix it.");
  await p.press("#cdNlIn", "Enter");
  return { p, errors };
}
const SHOTS = process.env.DESK_SHOTS || "";
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name) }); };

test("LD2 in the browser: Open in lists the apps and opens the folder; the terminal pane (tabs) shows its output; the Browser pane starts and stops a dev server", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("#cdOpenIn", { timeout: 10000 });
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/state"));
    await p.click("#cdOpenIn");
    await p.waitForSelector("[data-desk=open][data-desk-app=vscode]");
    assert.deepEqual(await p.$$eval("[data-desk=open]", (b) => b.map((x) => x.textContent)), ["1Terminal", "2Finder", "3VS Code", "4Cursor"]);
    await shot(p, "1-open-in-menu.png");
    await p.click("[data-desk-app=vscode]");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "open"));
    assert.deepEqual(await p.evaluate(() => window.__calls.find((c) => c[0] === "open")[1]), { folder: "/Users/ana/code/my-app", app: "vscode" });
    assert.equal(await p.$(".cd-desk-menu"), null, "the menu closed");
    // The terminal pane: Ctrl+` opens a real terminal (a tab) in the chat's folder, beside the chat, never over the message box.
    await p.click("body");
    await p.keyboard.press("Control+Backquote");
    await p.waitForSelector("#cdTerm:not([hidden]) .cd-tp-tab", { timeout: 15000 });
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "termStart"));
    assert.equal(await p.evaluate(() => window.__calls.find((c) => c[0] === "termStart")[1].folder), "/Users/ana/code/my-app");
    assert.equal(await p.getAttribute("#cdTermBtn", "aria-pressed"), "true");
    await p.evaluate(() => window.__termFn({ id: window.__term, data: "On branch main\r\nnothing to commit, working tree clean\r\n" }));
    await p.waitForFunction(() => /working tree clean/.test(document.querySelector("#cdTermBody").textContent));
    assert.ok(await p.evaluate(() => document.getElementById("gfApp").classList.contains("has-term")), "the chat gives the pane its room");
    // FULL TERMINAL (owner, 2026-12-03: beyond the docs): find, the right-click menu, copy, paste, clear, links.
    await p.evaluate(() => window.__termFn({ id: window.__term, data: "docs at https://example.com/guide\r\nfoo bar foo\r\n", exit: null }));
    await p.waitForFunction(() => /foo bar foo/.test(document.querySelector("#cdTermBody").textContent));
    await p.click("#cdTermBody .xterm-screen");
    await p.keyboard.press("Control+Shift+F");
    await p.waitForSelector(".cd-tp-find input:focus");
    await p.keyboard.type("foo");
    await p.waitForFunction(() => /1 of 2|2 of 2/.test(document.getElementById("cdTermFindN").textContent));
    await shot(p, "2d-terminal-find.png");
    await p.keyboard.press("Escape");
    assert.equal(await p.$(".cd-tp-find"), null, "Esc closes find");
    await p.click("#cdTermBody .xterm-screen");
    await p.click("#cdTermBody .xterm-screen", { button: "right" });
    await p.waitForSelector(".cd-tp-ctx");
    assert.deepEqual(await p.$$eval(".cd-tp-ctx [data-tact] span", (b) => b.map((x) => x.textContent)), ["Copy", "Paste", "Select all", "Find", "Clear"]);
    assert.equal(await p.$eval(".cd-tp-ctx [data-tact=copy]", (b) => b.disabled), true, "nothing selected: Copy is off");
    await p.click(".cd-tp-ctx [data-tact=all]");
    await p.click("#cdTermBody .xterm-screen", { button: "right" });
    assert.equal(await p.$eval(".cd-tp-ctx [data-tact=copy]", (b) => b.disabled), false);
    await shot(p, "2e-terminal-menu.png");
    await p.click(".cd-tp-ctx [data-tact=copy]");
    await p.waitForFunction(async () => /foo bar foo/.test(await navigator.clipboard.readText()));
    await p.evaluate(() => navigator.clipboard.writeText("echo pasted"));
    {
      const before = await p.evaluate(() => window.__calls.filter((c) => c[0] === "termInput").length);
      await p.keyboard.press("Control+Shift+V");
      await p.waitForFunction((n) => window.__calls.filter((c) => c[0] === "termInput").length > n, before);
      assert.match(await p.evaluate(() => window.__calls.filter((c) => c[0] === "termInput").map((c) => c[1].data).join("")), /echo pasted/);
    }
    await p.keyboard.press("Control+Shift+K");
    await p.waitForFunction(() => !/docs at/.test(document.querySelector("#cdTermBody .xterm-rows").textContent));
    // A link: Ctrl-click opens it (in the app, in your own browser).
    await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; window.__termFn({ id: window.__term, data: "see https://example.com/guide\r\n", exit: null }); });
    await p.waitForFunction(() => /example\.com\/guide/.test(document.querySelector("#cdTermBody .xterm-rows").textContent));
    const lk = await p.evaluate(() => { const rows = [...document.querySelectorAll("#cdTermBody .xterm-rows > div")]; const i = rows.findIndex((r) => /example\.com/.test(r.textContent)); const r = rows[i].getBoundingClientRect(); const cw = r.width / rows[i].textContent.length; return { x: r.left + cw * 10, y: r.top + r.height / 2 }; });
    await p.mouse.move(lk.x, lk.y); await p.waitForTimeout(150);
    await p.keyboard.down("Control"); await p.mouse.click(lk.x, lk.y); await p.keyboard.up("Control");
    await p.waitForFunction(() => window.__opened.length === 1);
    assert.equal(await p.evaluate(() => window.__opened[0]), "https://example.com/guide");
    await p.click("#cdTermAdd");
    await p.waitForFunction(() => document.querySelectorAll(".cd-tp-tab").length === 2);
    await shot(p, "2-terminal-pane.png");
    // The docs' pane controls (2026-12-03): drag the edge to resize; Minimize floats it in a chat corner (the chat gets its
    // room back), its header drags it to another corner, Expand brings it back; Ctrl+\\ closes the focused pane.
    const w0 = await p.evaluate(([s_, a_]) => ((e) => e.getBoundingClientRect().width)(document.querySelector(s_), a_), ["#cdTerm", null]);
    const eb = await p.evaluate(([s_, a_]) => ((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 200 }; })(document.querySelector(s_), a_), ["#cdTermEdge", null]);
    await p.mouse.move(eb.x, eb.y); await p.mouse.down(); await p.mouse.move(eb.x - 120, eb.y, { steps: 4 }); await p.mouse.up();
    const w1 = await p.evaluate(([s_, a_]) => ((e) => e.getBoundingClientRect().width)(document.querySelector(s_), a_), ["#cdTerm", null]);
    assert.ok(Math.abs(w1 - w0 - 120) < 4, "dragged 120px wider: " + w0 + " → " + w1);
    assert.equal(await p.$(".cd-rpanel"), null, "no side panel (owner, 2026-12-11): a minimized terminal floats in a corner");
    await p.click("#cdTermMin");
    await p.waitForSelector("#cdTerm.is-min[data-corner=br]");
    assert.equal(await p.evaluate(() => document.getElementById("gfApp").classList.contains("has-term")), false, "the chat has its room back");
    await p.hover("#cdTerm");
    await shot(p, "2c-terminal-minimized.png");
    const hb = await p.evaluate(([s_, a_]) => ((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })(document.querySelector(s_), a_), ["#cdTerm .cd-tp-sp", null]);
    await p.mouse.move(hb.x, hb.y); await p.mouse.down(); await p.mouse.move(80, 120, { steps: 6 }); await p.mouse.up();
    await p.waitForSelector("#cdTerm.is-min[data-corner=tl]");
    await p.hover("#cdTerm"); await p.click("#cdTermExp");
    await p.waitForFunction(() => !document.getElementById("cdTerm").classList.contains("is-min") && document.getElementById("gfApp").classList.contains("has-term"));
    await p.click("#cdTermMin"); await p.keyboard.press("Control+Backquote");
    await p.waitForFunction(() => !document.getElementById("cdTerm").classList.contains("is-min"), null, { timeout: 3000 });
    assert.equal(await p.$eval("#cdTerm", (e) => e.hidden), false, "Ctrl+` brings a minimized terminal back");
    await p.focus("#cdTermAdd"); await p.keyboard.press("Control+Backslash");
    assert.equal(await p.$eval("#cdTerm", (e) => e.hidden), true, "Ctrl+\\ closed the focused pane");
    await p.keyboard.press("Control+Backquote");
    await p.waitForSelector("#cdTerm:not([hidden])");
    // MOVE IT (the docs: drag a pane by its tab or the handle at its top): left, bottom, then back right by its tab.
    const dragTo = async (from, fx, fy) => { const b = await p.evaluate(([s_, a_]) => ((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })(document.querySelector(s_), a_), [from, null]); const a = await p.evaluate(([s_, a_]) => ((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: Math.max(0, r.y), w: r.width, h: Math.min(r.bottom, innerHeight) - Math.max(0, r.y) }; })(document.querySelector(s_), a_), ["#gfApp", null]); await p.mouse.move(b.x, b.y); await p.mouse.down(); await p.mouse.move(a.x + a.w * fx, a.y + a.h * fy, { steps: 8 }); await p.mouse.up(); };
    await dragTo("#cdTerm .cd-tp-sp", 0.15, 0.4);
    await p.waitForSelector("#cdTerm[data-side=left]");
    assert.ok(await p.evaluate(() => document.getElementById("gfApp").classList.contains("term-left")), "the chat makes room on the left");
    await shot(p, "2f-terminal-left.png");
    await dragTo("#cdTerm .cd-tp-sp", 0.5, 0.85);
    await p.waitForSelector("#cdTerm[data-side=bottom]");
    const bt = await p.evaluate(([s_, a_]) => ((e) => { const r = e.getBoundingClientRect(); return { top: r.top, h: r.height, w: r.width }; })(document.querySelector(s_), a_), ["#cdTerm", null]);
    assert.ok(Math.abs(bt.top + bt.h - 800) < 2 && bt.w > 800, "full width along the bottom");
    await shot(p, "2g-terminal-bottom.png");
    await dragTo("#cdTerm [data-tt]", 0.9, 0.4);
    await p.waitForSelector("#cdTerm[data-side=right]");
    assert.equal(await p.$eval("#cdTerm", (e) => e.hidden), false, "dragging the tab moved it, it didn't close or switch anything");
    // (No side panel, no ⋮ menu since 2026-12-11: the >_ and globe buttons in the bar, their shortcuts in their titles.)
    assert.equal(await p.$("#cdDeskMore"), null); assert.equal(await p.$("#cdRpToggle"), null); assert.equal(await p.$(".cd-rp-panes"), null);
    assert.equal(await p.getAttribute("#cdTermBtn", "title"), "Terminal (Ctrl+`)");
    assert.match(await p.getAttribute("#cdBrBtn", "title"), /^Browser \((Ctrl|Cmd)\+Shift\+B\)$/);
    await p.click("#cdTermMin");
    await p.waitForSelector("#cdTerm.is-min");
    await p.click("#cdTermBtn");
    await p.waitForFunction(() => { const t = document.getElementById("cdTerm"); return !t || t.hidden || !t.classList.contains("is-min"); });
    if (await p.$eval("#cdTerm", (e) => !e.hidden)) await p.keyboard.press("Control+Backquote");
    assert.equal(await p.$eval("#cdTerm", (e) => e.hidden), true);
    // The Browser (2026-12-03, owner: the cloud browser's window): opened from the 🌐 bubble, its title bar as the cloud
    // window's; Dev servers behind its Live pill (launch.json; on its empty page too, 2026-12-12), Start, the server's card in the chat, then Stop.
    await p.click("#cdBrBtn");
    await p.waitForSelector("#cdBrowser.cd-bw:not([hidden])");
    // (Its header since 2026-12-12, mock 44f: globe, one address bar with the Live/Closed pill inside, ↻, ×; no ‹ › ⋮ ⤢.)
    assert.equal(await p.textContent("#cdBrowser .cd-bw-title"), "Closed↻✕");
    for (const gone of ["[data-bn=back]", "[data-bn=forward]", "#cdBrwSize", ".cd-bw-name"]) assert.equal(await p.$("#cdBrowser " + gone), null, gone);
    await shot(p, "2b-browser-window.png");
    // EXPAND (owner, 2026-12-12): the button next to reload makes it take the chat area; the same button, or Esc, puts it back.
    const pr = () => p.$eval("#cdBrowser", (e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
    const small = await pr();
    if (process.env.BRW_SHOT) await p.screenshot({ path: process.env.BRW_SHOT + "/9-browser-normal.png" });
    await p.click("#cdBrwBig");
    await p.waitForSelector("#cdBrowser.is-big");
    const big = await pr();
    assert.ok(big.w > small.w + 200, JSON.stringify([small, big]));
    assert.equal(await p.getAttribute("#cdBrwBig", "aria-pressed"), "true");
    for (const k of ["#cdBrwUrl", "#cdBrwMore", "[data-bn=reload]", "#cdBrwClose"]) assert.ok(await p.isVisible("#cdBrowser " + k), k);
    assert.ok(await p.evaluate(() => window.__calls.filter((c) => c[0] === "paneBounds").length > 0));
    if (process.env.BRW_SHOT) await p.screenshot({ path: process.env.BRW_SHOT + "/9b-browser-expanded.png" });
    await p.keyboard.press("Escape");
    await p.waitForSelector("#cdBrowser:not(.is-big)");
    assert.deepEqual(await pr(), small);
    await p.click("#cdBrwBig"); await p.waitForSelector("#cdBrowser.is-big");
    await p.click("#cdBrwBig"); await p.waitForSelector("#cdBrowser:not(.is-big)");
    await p.click("#cdBrwMore");
    await p.waitForSelector("[data-desk=pv-start][data-desk-name=web]");
    await shot(p, "3-browser-servers.png");
    await p.click("[data-desk=pv-start][data-desk-name=web]");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "previewStart"));
    await p.click("#cdBrwMore");
    await p.waitForSelector("[data-desk=pv-stop][data-desk-name=web]");
    assert.match(await p.textContent("#cdBrwMenu"), /web · localhost:3001/);
    await p.waitForSelector(".cd-desk-card");
    await shot(p, "4-browser-running.png");
    // THE PREVIEW ROW (owner-approved 2026-12-12): globe in a soft square, "web is running" over its address, "Open ›"; the
    // whole row is one button that opens the browser at that address.
    const row = p.locator(".cd-composewrap .cd-pvrow");
    assert.equal(await row.evaluate((e) => e.tagName + "|" + e.dataset.desk + "|" + e.dataset.deskName), "BUTTON|pv-open|web");
    assert.equal(await row.locator(".cd-pvrow-t b").innerText(), "web is running");
    assert.equal(await row.locator(".cd-pvrow-t .cd-ell").innerText(), "localhost:3001");
    assert.equal(await row.locator(".cd-pvrow-go").innerText(), "Open ›");
    assert.equal(await row.locator(".cd-pvrow-ic svg circle").count(), 1, "the globe");
    const st = await row.evaluate((e) => { const c = getComputedStyle(e), i = getComputedStyle(e.querySelector(".cd-pvrow-ic")); return [c.width, c.borderTopColor, c.borderTopLeftRadius, c.backgroundColor, c.paddingTop, c.paddingLeft, i.width, i.backgroundColor, i.borderTopLeftRadius, getComputedStyle(e.querySelector(".cd-pvrow-go")).color]; });
    assert.deepEqual(st, ["360px", "rgb(233, 230, 224)", "12px", "rgba(0, 0, 0, 0)", "10px", "12px", "30px", "rgb(240, 237, 232)", "8px", "rgb(95, 90, 82)"]);
    if (process.env.PVROW_SHOT) await p.screenshot({ path: process.env.PVROW_SHOT });
    const before = await p.evaluate(() => window.__calls.length);
    await row.click();
    await p.waitForFunction((n) => window.__calls.slice(n).some((c) => /preview|paneNav/.test(c[0])), before);
    await p.click("#cdBrwMenu [data-desk=pv-stop][data-desk-name=web]");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "previewStop"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
