// FOUR SMALL FAULTS OF THE PAGE, SEEN IN A LIVE CHECK OF A LOCAL CHAT (2026-12-05).
//
// 1. `/memory` + Enter left the "/" list's `/memory` row above the emptied message box: boxEmpty() cleared the box's text
//    from code, which fires no "input", and only a redraw of the chat took the list away. /memory opens a box over the chat
//    and redraws nothing. Now boxEmpty() takes the lists out with the text, for every command.
// 2. The Changes card kept old counts after a file was changed outside Coder: it was asked for again only when a chat
//    opened, after a turn or command, and when the window went from hidden to shown. Now also when the window gets the
//    keyboard back, when the diff opens or closes, and every 5 seconds while the chat is on screen; the same answer touches
//    nothing, a new one replaces the card alone (the message box is not redrawn and keeps its focus).
// 3. The round Browser button sat on the open diff's top right corner. While the diff is open it stays left of the diff.
// 4. An unsent line comment had no Cancel and nothing said Escape drops it (it did, and left the keyboard on nothing). Now
//    the box says "Esc to cancel", has a small Cancel, and the diff keeps the keyboard, so Escape again closes the diff.
//
// In the browser, with the desktop bridge stubbed and a stub runner whose git answers the test changes (window.__git). Every
// check is an in-page waitForFunction on the live elements, never a fixed sleep or a kept handle.
//   PF_SHOTS=<folder>  also writes the owner's screenshots (2x).
//   PF_PUB=<an older public/ folder>  runs against that page instead (each browser test fails on the page before the fix).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const require = createRequire(import.meta.url);
const PUB = process.env.PF_PUB ? process.env.PF_PUB.replace(/\/?$/, "/") : new URL("../public/", import.meta.url).pathname;
const PAGE = readFileSync(join(PUB, "coder.js"), "utf8");
const CSS = readFileSync(join(PUB, "coder.css"), "utf8");
const DARK = readFileSync(join(PUB, "coder-dark.css"), "utf8");
const SHOTS = process.env.PF_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

test("PF1 the page's wiring: the emptied box takes its lists along; the card looks again on focus, on a gentle timer and with the diff; Cancel and Escape; no vendor names", () => {
  assert.match(PAGE, /function boxEmpty\(\) \{ S\.draft = ''; S\.pastes = \[\]; const box = document\.getElementById\('cdIn'\); if \(box\) box\.value = ''; listsGone\(box\); bangHintGone\(\); \}/);
  assert.match(PAGE, /for \(const m of wrap\.querySelectorAll\(':scope > \.cd-mention'\)\) m\.remove\(\);/);
  assert.match(PAGE, /const LPR_EVERY = 5000;/);
  assert.match(PAGE, /window\.addEventListener\('focus', lprLook\);\n    setInterval\(lprLook, LPR_EVERY\);/);
  assert.match(PAGE, /function lprLook\(\) \{ if \(lprOnScreen\(\) && !S\.running\) lprRefresh\(\{ look: true \}\); \}/);
  assert.match(PAGE, /if \(look \|\| !S\.project \|\| S\.project\.id !== p\.id \|\| S\.running\) return;/, "a look never starts a runner");
  assert.match(PAGE, /if \(same\) return;/, "the same answer draws nothing");
  assert.match(PAGE, /data-lpr="cancel">Cancel<\/button>/);
  assert.match(PAGE, /Enter to send all · Esc to cancel/);
  assert.match(CSS, /#gfApp \.cd-lpr-cancel \{/); assert.match(CSS, /#gfApp \.cd-bb\[hidden\] \{ display: none; \}/);
  assert.match(DARK, /\.cd-lpr-cancel/, "the dark sheet was made again");
  for (const [name, text] of [["coder.js", PAGE], ["coder.css", CSS], ["coder-dark.css", DARK]]) assert.equal(/Claude|Anthropic/.test(text), false, "no vendor names in " + name);
});

// ── In the browser ───────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/shop4";
const FILES = ["README.md", "auto.txt", "bang1.txt", "inside.txt", "nopr-new.txt"];
const PATCH = "@@ -1,2 +1,3 @@\\n # shop4\\n-Test folder.\\n+Test folder, edited.\\n+nopr live check line\\n";

/** THE STUB RUNNER: git answers what window.__git holds now (the test changes it, as a terminal changes the files). */
const bridge = () => `(() => { window.__calls = []; window.__ticks = [];
  const si = window.setInterval; window.setInterval = function (fn, ms) { const id = si.apply(window, arguments); window.__ticks.push({ id, ms }); return id; };
  const files = (n) => ${JSON.stringify(FILES)}.map((path, i) => ({ path, add: i === 0 ? n : 1, del: 0 }));
  window.__set = (n, del) => { const f = files(n); f[0].del = del || 0; window.__git = { ok: true, repo: true, branch: 'master', add: n + 4, del: del || 0, files: f }; };
  window.__set(2, 0);
  const cfg = { enabled: false, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {}, sources: {}, ignored: [], problems: [] };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop4', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => { window.__calls.push(['START', 'runner']); return { ok: true }; }, stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/sandbox' && q.method === 'GET') return { status: 200, body: { ok: true, status: { enabled: false, kind: 'bwrap', why: '', cfg }, check: { ok: true, kind: 'bwrap', why: '', deps: [] }, cfg, sources: {}, problems: [], protected: [] } };
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: JSON.parse(JSON.stringify(window.__git)) };
      if (path === '/git/diff') return { status: 200, body: { ok: true, repo: true, files: window.__git.files.map((f, i) => Object.assign({}, f, { patch: i === 0 ? "${PATCH}" : "@@ -0,0 +1 @@\\n+hi\\n", untracked: i > 0 })) } };
      if (path === '/memory') return { status: 200, body: { ok: true, files: [] } };
      if (path === '/mcp') return { status: 200, body: { ok: true, servers: [] } };
      if (path === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-shop4", name: "shop4", repo: "", title: "Create a file credit.txt", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 2, at: Date.now(), status: "idle" };

async function site(browser, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop4";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-shop4", title: "Create a file credit.txt", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Create a file credit.txt" }, { type: "done", text: "Committed credit.txt." }], messages: [{ role: "user", content: "Create a file credit.txt" }, { role: "assistant", content: "Committed." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/memory": { files: {}, repos: [] },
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
  await p.click('.gf-item[data-chat="local-shop4"]');
  await p.waitForSelector("#cdIn");
  // The Changes card is up with the folder's first numbers (+6: README.md +2 and four files of one line).
  await p.waitForFunction(() => { const c = document.querySelector("#cdLpr .cd-lpr-counts"); return !!c && c.textContent.trim() === "+6"; }, null, { timeout: 15000 });
  return { p, errors };
}
const T = { timeout: 15000 };
const counts = (p, want) => p.waitForFunction((w) => { const c = document.querySelector("#cdLpr .cd-lpr-counts"); return !!c && c.textContent.replace(/\s+/g, " ").trim() === w; }, want, T);
const asked = (p) => p.evaluate(() => window.__calls.filter((c) => c[1] === "/git/changes").length);
const askedMore = (p, n) => p.waitForFunction((k) => window.__calls.filter((c) => c[1] === "/git/changes").length > k, n, T);
const listGone = (p) => p.waitForFunction(() => !document.querySelector(".cd-composewrap .cd-mention") && document.querySelector("#cdIn").value === "", null, { timeout: 5000 });

test("PF2 /memory + Enter: its row of the / list goes with the text, behind the Memory box, and stays gone after the Memory page and back", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.fill("#cdIn", "/memory");
    await p.waitForFunction(() => { const r = document.querySelectorAll(".cd-composewrap .cd-slash [data-slash]"); return r.length === 1 && r[0].dataset.slash === "/memory" && r[0].getBoundingClientRect().height > 0; }, null, T);
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => { const b = document.querySelector(".cd-sure-box"); return !!b && b.querySelector(".cd-sure-title").textContent === "Memory"; }, null, T);
    await listGone(p);
    assert.equal(await p.evaluate(() => document.querySelector("#cdForm").classList.contains("has-text")), false, "the Send button is back to its empty look");
    // The Memory page and back: still no list.
    await p.locator(".cd-sure-box .cd-pick-col button", { hasText: "Open the Memory page" }).click();
    await p.locator(".cd-set-back").click(); // (Memory is a settings section since 2026-12-11)
    await p.waitForFunction(() => !document.querySelector(".cd-set-back") && !!document.querySelector("#cdIn") && document.querySelector("#cdIn").getBoundingClientRect().height > 0, null, T);
    await listGone(p);
    // The list still comes when a "/" is typed again.
    await p.fill("#cdIn", "/mem");
    await p.waitForFunction(() => document.querySelectorAll(".cd-composewrap .cd-slash [data-slash]").length === 1, null, T);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PF3 the other commands that send nothing to the AI leave no list either: /sandbox, /mcp, /tasks, /status, /context, /permissions, /agents, /scheduled", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const cmd of ["/sandbox", "/mcp", "/tasks", "/status", "/context", "/permissions", "/agents", "/scheduled"]) {
      const { p, errors } = await site(browser);
      await p.fill("#cdIn", cmd);
      await p.waitForFunction((c) => [...document.querySelectorAll(".cd-composewrap .cd-slash [data-slash]")].some((r) => r.dataset.slash === c), cmd, T);
      await p.press("#cdIn", "Enter");
      await p.waitForFunction(() => !document.querySelector(".cd-composewrap .cd-mention") && (!document.querySelector("#cdIn") || document.querySelector("#cdIn").value === ""), null, { timeout: 5000 }).catch(() => assert.fail(cmd + " left its list on screen"));
      assert.deepEqual(errors, [], cmd);
      await p.context().close();
    }
  } finally { await browser.close(); }
});

test("PF4 the Changes card follows files changed outside Coder: on the window's focus, on its timer, and when the diff opens and closes; the same answer touches nothing; the message box is never redrawn and keeps the keyboard", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    // A message half typed, the cursor in the middle of it.
    // Let the page finish its own first loads before watching it (on a busy test machine a late
    // first-load addition was counted as a redraw: the deploy of 2026-12-11).
    await p.waitForLoadState("networkidle");
    await p.fill("#cdIn", "half a message");
    await p.evaluate(() => {
      const i = document.querySelector("#cdIn"); i.focus(); i.setSelectionRange(4, 4); i.__kept = true;
      const root = document.querySelector(".cd").parentElement;
      window.__mut = { root: 0, panel: 0 }; window.__mutWhat = [];
      new MutationObserver((r) => { window.__mut.root += r.length; for (const m of r) for (const n of [...m.addedNodes, ...m.removedNodes]) window.__mutWhat.push((n.id || n.className || n.nodeName) + ""); }).observe(root, { childList: true });
      new MutationObserver((r) => { window.__mut.panel += r.length; }).observe(document.querySelector(".cd-thread"), { childList: true, subtree: true, characterData: true });
    });
    const box = () => p.evaluate(() => { const i = document.querySelector("#cdIn"); return { kept: i.__kept === true, focus: document.activeElement === i, value: i.value, at: i.selectionStart, mut: window.__mut.root }; });
    const KEPT = { kept: true, focus: true, value: "half a message", at: 4, mut: 0 };

    // 1. The window gets the keyboard back and nothing changed: asked, and nothing on the page is touched.
    let n = await asked(p);
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await askedMore(p, n);
    assert.deepEqual(await p.evaluate(() => window.__mut), { root: 0, panel: 0 }, "the same answer redraws nothing: " + (await p.evaluate(() => window.__mutWhat.join(", "))));
    assert.deepEqual(await box(), KEPT);

    // 2. A file edited from a terminal, then the window gets the keyboard back: the card alone is put in again.
    await p.evaluate(() => window.__set(3, 1));
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await counts(p, "+7 −1");
    assert.equal(await p.evaluate(() => document.querySelector("#cdLpr .cd-lpr-files li span").textContent.replace(/\s+/g, " ").trim()), "+3 −1", "README.md's own numbers");
    assert.deepEqual(await box(), KEPT, "the chat was not drawn again; the box, its text, cursor and focus are as they were");
    assert.ok((await p.evaluate(() => window.__mut.panel)) > 0);

    // 3. Nothing pressed at all: the timer finds the next change while the chat is on screen.
    assert.deepEqual(await p.evaluate(() => window.__ticks.filter((t) => t.ms === 5000).length), 1, "one gentle timer");
    await p.evaluate(() => window.__set(5, 1));
    await counts(p, "+9 −1");
    assert.deepEqual(await box(), KEPT);

    // 4. No runner is ever started by a look, and never two looks at once.
    assert.equal(await p.evaluate(() => window.__calls.filter((c) => c[0] === "START").length), 0);

    // 5. The diff opened, then closed: each looks again. (The timer is stopped here, so only they can.)
    await p.evaluate(() => { for (const t of window.__ticks) if (t.ms === 5000) clearInterval(t.id); });
    await p.evaluate(() => window.__set(7, 2));
    await p.click("#cdLpr .cd-lpr-counts");
    await p.waitForFunction(() => { const h = document.querySelector("#cdLprDiff .cd-lpr-fhead"); return !!h && h.textContent.replace(/\s+/g, " ").includes("+7 −2"); }, null, T);
    await counts(p, "+11 −2");
    await p.evaluate(() => window.__set(8, 2));
    await p.click("#cdLprDiff .cd-lpr-x");
    await p.waitForFunction(() => !document.querySelector("#cdLprDiff"), null, T);
    await counts(p, "+12 −2");
    assert.equal(await p.evaluate(() => document.querySelector("#cdIn").value), "half a message", "the half typed message is still there");

    // 6. A page over the chat (Settings and the like), or a hidden window: no look.
    await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); });
    n = await asked(p);
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.equal(await asked(p), n, "not asked while the window is hidden");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

const overlap = (p) => p.evaluate(() => { const b = document.querySelector(".cd-bb"), d = document.querySelector("#cdLprDiff"); if (!b || !d) return null; const a = b.getBoundingClientRect(), c = d.getBoundingClientRect(); return { hidden: b.hidden || a.width === 0, over: a.width > 0 && a.right > c.left && a.left < c.right && a.bottom > c.top && a.top < c.bottom, left: a.left, right: a.right, diffLeft: c.left }; });

test("PF5 the round Browser button never sits on the open diff: it stays to the diff's left, also when dragged at it, goes back when the diff closes, and waits out of sight when the diff takes the whole window", { skip: "a local chat has no round Browser button or side panel since 2026-12-11 (the globe in the top bar opens the Browser)" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForFunction(() => { const b = document.querySelector(".cd-bb"); return !!b && b.getBoundingClientRect().width > 0; }, null, T);
    const home = await p.evaluate(() => { const r = document.querySelector(".cd-bb").getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await p.click('#cdLpr [data-lpr-file="README.md"]');
    await p.waitForFunction(() => !!document.querySelector("#cdLprDiff .cd-lpr-x") && !!document.querySelector("#cdLprDiff .cd-lpr-body"), null, T);
    // (Where it was is inside the diff: the test would mean nothing otherwise.)
    assert.ok(home.x + 52 > (await overlap(p)).diffLeft, "the button's own place is where the diff opens");
    await p.waitForFunction(() => { const a = document.querySelector(".cd-bb").getBoundingClientRect(), c = document.querySelector("#cdLprDiff").getBoundingClientRect(); return a.width > 0 && a.right <= c.left - 8; }, null, T);
    let o = await overlap(p);
    assert.equal(o.over, false); assert.equal(o.hidden, false, "still there to press");
    // "File 1 of 5" and × have the corner to themselves.
    const corner = await p.evaluate(() => { const x = document.querySelector("#cdLprDiff .cd-lpr-x").getBoundingClientRect(); const top = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { of: document.querySelector("#cdLprDiff .cd-lpr-of").textContent, top: top && top.className }; });
    assert.deepEqual(corner, { of: "File 1 of 5", top: "cd-lpr-x" });
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "3-browser-button-off-the-diff.png") });
    // A line comment opened (a redraw): still clear.
    await p.click('#cdLprDiff .cd-lpr-dl.a');
    await p.waitForSelector("#cdLprIn");
    assert.equal((await overlap(p)).over, false);
    // Dragged at the diff: it stops at the diff's edge.
    const b = await p.evaluate(() => { const r = document.querySelector(".cd-bb").getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await p.mouse.move(b.x + 26, b.y + 26); await p.mouse.down(); await p.mouse.move(b.x + 500, b.y + 200, { steps: 6 }); await p.mouse.up();
    await p.waitForFunction((y) => Math.abs(document.querySelector(".cd-bb").getBoundingClientRect().top - y) > 100, b.y, T);
    o = await overlap(p);
    assert.equal(o.over, false, JSON.stringify(o)); assert.ok(o.right <= o.diffLeft - 8);
    // Closed: the button is where it was dragged to, inside what the diff covered.
    await p.click("#cdLprDiff .cd-lpr-x");
    await p.waitForFunction(([x]) => !document.querySelector("#cdLprDiff") && document.querySelector(".cd-bb").getBoundingClientRect().left > x + 100, [o.left], T);
    assert.deepEqual(errors, []);
    await p.context().close();

    // A narrow window: the diff takes all of it, so the button waits out of sight and comes back after.
    const n = await site(browser);
    await n.p.click("#cdLpr .cd-lpr-counts");
    await n.p.waitForFunction(() => { const a = document.querySelector(".cd-bb").getBoundingClientRect(), d = document.querySelector("#cdLprDiff"); return !!d && a.width > 0 && a.right <= d.getBoundingClientRect().left - 8; }, null, T);
    await n.p.setViewportSize({ width: 680, height: 860 });
    await n.p.waitForFunction(() => document.querySelector("#cdLprDiff").getBoundingClientRect().left === 0 && document.querySelector(".cd-bb").getBoundingClientRect().width === 0, null, T);
    await n.p.setViewportSize({ width: 1280, height: 860 });
    await n.p.waitForFunction(() => { const a = document.querySelector(".cd-bb").getBoundingClientRect(); return a.width > 0 && a.right <= document.querySelector("#cdLprDiff").getBoundingClientRect().left - 8; }, null, T);
    assert.deepEqual(n.errors, []);
  } finally { await browser.close(); }
});

test("PF6 an unsent line comment can be dropped: Escape in its box, or Cancel; the diff stays open with the keyboard, nothing is saved, and Escape with no box open still closes the diff", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click('#cdLpr [data-lpr-file="README.md"]');
    await p.waitForSelector("#cdLprDiff .cd-lpr-dl.a");
    const state = () => p.evaluate(() => ({ box: !!document.querySelector("#cdLprIn"), diff: !!document.querySelector("#cdLprDiff"), saved: document.querySelectorAll(".cd-lpr-cbox.done").length, send: !!document.querySelector(".cd-lpr-send"), focus: document.activeElement && document.activeElement.id }));
    // Escape while typing.
    await p.click('#cdLprDiff .cd-lpr-dl.a');
    await p.waitForFunction(() => document.activeElement && document.activeElement.id === "cdLprIn", null, T);
    await p.keyboard.type("draft comment, not sent");
    assert.equal(await p.evaluate(() => document.querySelector(".cd-lpr-cbox .hint").textContent.includes("Esc to cancel")), true, "the box says so");
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "4-comment-box-with-cancel.png") });
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector("#cdLprIn"), null, { timeout: 5000 });
    assert.deepEqual(await state(), { box: false, diff: true, saved: 0, send: false, focus: "cdLprDiff" });
    // The same line again: an empty box, the old words are gone.
    await p.click('#cdLprDiff .cd-lpr-dl.a');
    await p.waitForFunction(() => document.activeElement && document.activeElement.id === "cdLprIn", null, T);
    assert.equal(await p.inputValue("#cdLprIn"), "");
    // Cancel, with one comment already added.
    await p.keyboard.type("keep this one"); await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.querySelectorAll(".cd-lpr-cbox.done").length === 1 && !document.querySelector("#cdLprIn"), null, T);
    await p.click('#cdLprDiff .cd-lpr-dl.d');
    await p.waitForFunction(() => document.activeElement && document.activeElement.id === "cdLprIn", null, T);
    await p.keyboard.type("second thoughts");
    const cancel = await p.evaluate(() => { const b = document.querySelector(".cd-lpr-cbox .cd-lpr-cancel"), r = b.getBoundingClientRect(), c = b.closest(".cd-lpr-cbox").getBoundingClientRect(); return { text: b.textContent, inside: r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom, shown: r.width > 0 && r.height > 0 }; });
    assert.deepEqual(cancel, { text: "Cancel", inside: true, shown: true });
    await p.click(".cd-lpr-cbox .cd-lpr-cancel");
    await p.waitForFunction(() => !document.querySelector("#cdLprIn"), null, T);
    assert.deepEqual(await state(), { box: false, diff: true, saved: 1, send: true, focus: "cdLprDiff" }, "the added comment stays; only the unsent one went");
    // Escape with no box open keeps its meaning: the diff closes. The added comment is kept for when it opens again.
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector("#cdLprDiff"), null, T);
    assert.equal(await p.evaluate(() => window.__calls.filter((c) => c[1] === "/turn").length), 0, "nothing was sent");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
