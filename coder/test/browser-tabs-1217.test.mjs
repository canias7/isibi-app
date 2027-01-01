// TABS IN THE BROWSER PANE (2026-12-17, the owner approved it). The reference app's desktop docs: "The Browser pane is a
// tabbed browser, so you can open documentation, issue trackers, or any other site next to your running app"; its Chrome
// docs: "Claude opens new tabs for browser tasks", "Claude works across tabs", and in plan mode "a permission prompt appears
// before Claude records a GIF or opens a new tab", and "A tabs_context_mcp call also prompts when it sets createIfEmpty".
// Tool side: tabs_create_mcp is offered in local chats, tabs_context_mcp lists the pane's tabs (the selected one marked),
// tabId goes through to the tab, no tabId means the selected tab, Plan mode asks, at most 10 tabs. Page side (Playwright,
// a stand-in desktop bridge): the strip draws, +, x, switching, the empty state. No model calls.
// TABS_SHOTS=<folder> saves the screenshots (docs/screens/browser-tabs-1217-*.png).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";
import * as CH from "../container/coder-chrome.mjs";
import { localTools, LOCAL_BROWSER_OFF, CODER_TOOLS } from "../container/coder-agent.mjs";
import { makePaneHub } from "../container/coder-local.mjs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

// ── TOOL SIDE ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A local chat's hub as the desktop app answers it: tabs [{ id, url, title }], the selected one, and each step's lane. */
function paneHub(tabs = [], sel = 0, { old = false } = {}) {
  const seen = [], T = { tabs: tabs.map((t) => ({ ...t })), sel };
  const tab = (lane) => T.tabs.find((t) => t.id === lane + 1) || T.tabs.find((t) => t.id === T.sel);
  return {
    seen, T,
    act: async (a, lane = 0) => { seen.push({ ...a, lane }); if (!T.tabs.length) { T.tabs.push({ id: 1, url: "", title: "" }); T.sel = 1; } const t = tab(lane); if (a.action === "open" && t) t.url = CH.navTarget(a.url); return { text: "Did: x\nPage: x\nAddress: " + (t ? t.url : "") }; },
    running: async () => T.tabs.some((t) => t.url),
    describe: async (_ref, lane = 0) => { const t = tab(lane); return { url: t ? t.url : "", title: t ? t.title : "" }; },
    stage: async () => ({ staged: "u000000000001" }),
    cc: async (op, a, lane) => { seen.push({ op, ...a, lane }); return { text: "Did: y\nPage: y", items: [], total: 0 }; },
    evaluate: async (code, lane) => { seen.push({ js: code, lane }); return { result: "ok" }; },
    tabs: async () => { if (old) throw new Error("not a browser step"); return { tabs: T.tabs.map((t) => ({ ...t })), sel: T.sel, max: 10 }; },
    newTab: async () => { if (T.tabs.length >= 10) throw new Error("the Browser pane already has 10 tabs in this chat, the most it can have"); let id = 1; while (T.tabs.some((t) => t.id === id)) id++; T.tabs.push({ id, url: "", title: "" }); T.sel = id; seen.push({ newTab: id }); return { tabId: id, tabs: T.tabs.map((t) => ({ ...t })), sel: T.sel, max: 10 }; },
  };
}
const run = async (hub, name, args, { answers = [], ctx = {} } = {}) => {
  const out = [], cards = [];
  await CH.chromeTool(name, { args, id: "c" + Math.random(), deps: { chrome: hub }, emit: () => {}, reply: (t) => out.push(t), canAsk: () => true,
    askOwner: async (card) => { cards.push(card); return answers.shift() || { choice: "no" }; },
    answerOutcome: (a) => (a.choice === "stop" ? "stop" : a.choice === "no" ? (a.comment ? "said" : "no") : "go"), siteRule: () => ({ verdict: "allow", rule: "Browser(domain:*)" }), auto: true, ...ctx });
  return { out: out[0] || "", cards };
};
/** The last page step (open, screenshot …) the hub was asked for, without the hidden-text scans that follow it. */
const lastAct = (h) => h.seen.filter((x) => x.action).at(-1);
const THREE = [{ id: 1, url: "http://localhost:3000/", title: "Shop" }, { id: 2, url: "https://developer.mozilla.org/", title: "MDN" }, { id: 3, url: "https://github.com/acme/shop/issues", title: "Issues" }];

test("TB1 tabs_create_mcp is offered in local chats; every browser tool's tabId is 1 to 10, the selected tab when left out; the inputs are the reference's", () => {
  // (browser_handoff, 2027-01-01: a cloud chat's; here the person uses the Browser pane itself.)
  assert.deepEqual([...LOCAL_BROWSER_OFF], ["resize_window", "browser_handoff"]);
  const local = localTools(CODER_TOOLS), by = (n) => local.find((t) => t.function.name === n);
  assert.ok(by("tabs_create_mcp"), "offered locally");
  assert.deepEqual(by("tabs_create_mcp").function.parameters.properties, {}, "no inputs, as the reference's");
  assert.deepEqual(Object.keys(by("tabs_context_mcp").function.parameters.properties), ["createIfEmpty"]);
  assert.match(by("tabs_create_mcp").function.description, /The new tab is selected \(shown in the pane\)\. At most 10 tabs in a chat; in Plan mode the owner is asked first\./);
  assert.match(by("tabs_context_mcp").function.description, /and which one is selected \(shown in the pane; the other browser tools act on it when tabId is left out\)/);
  assert.match(by("browser_batch").function.description, /tabs_context_mcp, tabs_create_mcp, tabs_close_mcp, navigate/);
  for (const n of ["navigate", "read_page", "computer", "form_input", "javascript_tool", "read_console_messages", "gif_creator", "upload_image"]) {
    const t = by(n).function.parameters.properties.tabId;
    assert.deepEqual(t, { type: "integer", minimum: 1, maximum: 10, description: "The tab (tabs_context_mcp lists them); the selected tab when omitted" }, n);
  }
  // The cloud's own tools are as they were.
  const cloud = CODER_TOOLS.find((t) => t.function.name === "navigate").function.parameters.properties.tabId;
  assert.equal(cloud.maximum, CH.TABS_MAX); assert.equal(CH.PANE_TABS_MAX, 10);
  // Coder is told the pane has tabs.
  assert.match(readFileSync(new URL("../container/coder-preview.mjs", import.meta.url), "utf8"), /The Browser pane has tabs \(tabs_context_mcp lists them, tabs_create_mcp opens one beside the others, tabs_close_mcp closes one you opened; the tools act on the selected tab when you leave tabId out\)/);
});

test("TB2 tabs_context_mcp lists the pane's tabs with ids, titles and addresses, the selected one marked; createIfEmpty opens one", async () => {
  let r = await run(paneHub(THREE, 2), "tabs_context_mcp", {});
  assert.deepEqual(JSON.parse(r.out), { tabs: [{ tabId: 1, url: "http://localhost:3000/", title: "Shop" }, { tabId: 2, url: "https://developer.mozilla.org/", title: "MDN", selected: true }, { tabId: 3, url: "https://github.com/acme/shop/issues", title: "Issues" }], selectedTabId: 2 });
  const empty = paneHub();
  r = await run(empty, "tabs_context_mcp", {});
  assert.equal(JSON.parse(r.out).tabs.length, 0); assert.match(r.out, /createIfEmpty: true/);
  assert.equal(empty.seen.length, 0, "nothing opened");
  r = await run(empty, "tabs_context_mcp", { createIfEmpty: true });
  assert.deepEqual(JSON.parse(r.out), { tabs: [{ tabId: 1, url: "", title: "", selected: true }], selectedTabId: 1 });
  assert.deepEqual(empty.seen, [{ newTab: 1 }]);
});

test("TB3 tabId goes through to its tab; without it the selected tab; a tab that isn't there is refused; tabs_create_mcp opens and selects one", async () => {
  const h = paneHub(THREE, 3);
  await run(h, "navigate", { url: "https://example.com/", tabId: 2 });
  assert.deepEqual(lastAct(h), { action: "open", url: "https://example.com/", lane: 1 });
  await run(h, "navigate", { url: "https://example.org/" });
  assert.deepEqual(lastAct(h), { action: "open", url: "https://example.org/", lane: 2 }, "the selected tab (3)");
  await run(h, "read_console_messages", { tabId: 1 });
  assert.equal(h.seen.filter((x) => x.op === "console").at(-1).lane, 0);
  await run(h, "javascript_tool", { action: "javascript_exec", text: "1+1", tabId: 2 });
  assert.equal(h.seen.filter((x) => x.js).at(-1).lane, 1);
  await run(h, "computer", { action: "screenshot" });
  assert.deepEqual(lastAct(h), { action: "screenshot", lane: 2 });
  let r = await run(h, "read_page", { tabId: 7 });
  assert.match(r.out, /^error: there is no tab 7 \(tabs_context_mcp lists them\)/);
  r = await run(h, "read_page", { tabId: 11 });
  assert.match(r.out, /^error: tabId is 1 to 10/);
  r = await run(h, "tabs_create_mcp", {});
  assert.deepEqual(JSON.parse(r.out), { tabId: 4 });
  assert.equal(h.T.sel, 4);
  await run(h, "navigate", { url: "https://example.net/" });
  assert.equal(lastAct(h).lane, 3, "then the new tab is where steps go");
  // A browser_batch with a new tab, then a step on it.
  r = await run(h, "browser_batch", { actions: [{ tool: "tabs_create_mcp", input: {} }, { tool: "navigate", input: { url: "https://five.test/", tabId: 5 } }] });
  assert.match(r.out, /\[1\] tabs_create_mcp: \{"tabId":5\}/);
  assert.deepEqual(lastAct(h), { action: "open", url: "https://five.test/", lane: 4 });
  // No tab at all: the first step opens tab 1 (the desktop app does), as before.
  const e = paneHub();
  await run(e, "navigate", { url: "https://first.test/" });
  assert.deepEqual(e.seen[0], { action: "open", url: "https://first.test/", lane: 0 });
});

test("TB4 at most 10 tabs: the 11th is refused with a clear error; an app from before tabs says so", async () => {
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, url: "https://t" + i + ".test/", title: "T" + i }));
  let r = await run(paneHub(ten, 1), "tabs_create_mcp", {});
  assert.equal(r.out, "error: the Browser pane already has 10 tabs in this chat, the most it can have: use one of them (tabs_context_mcp lists them), close one you opened (tabs_close_mcp), or ask the owner to close one");
  r = await run(paneHub([], 0, { old: true }), "tabs_create_mcp", {});
  assert.match(r.out, /^error: this version of the desktop app's Browser pane has one tab: the owner can update the app to get tabs\. Leave tabId out\./);
  // (The old app's one tab still works with tabId left out.)
  const old = paneHub([{ id: 1, url: "https://a.test/", title: "A" }], 1, { old: true });
  await run(old, "navigate", { url: "https://b.test/" });
  assert.deepEqual(lastAct(old), { action: "open", url: "https://b.test/", lane: 0 });
});

test("TB5 Plan mode asks before a new tab, and before tabs_context_mcp with createIfEmpty; a plain listing never asks", async () => {
  const plan = { plan: true, auto: false };
  let h = paneHub(THREE, 1);
  let r = await run(h, "tabs_create_mcp", {}, { ctx: plan });
  assert.equal(r.cards.length, 1); assert.equal(r.cards[0].what, "Open a tab in Coder's browser");
  assert.ok(!h.seen.some((s) => s.newTab), "no tab opened when the owner said no");
  r = await run(h, "tabs_create_mcp", {}, { ctx: plan, answers: [{ choice: "yes" }] });
  assert.deepEqual(JSON.parse(r.out), { tabId: 4 });
  h = paneHub();
  r = await run(h, "tabs_context_mcp", { createIfEmpty: true }, { ctx: plan });
  assert.equal(r.cards.length, 1); assert.deepEqual(h.seen, []);
  r = await run(paneHub(THREE, 1), "tabs_context_mcp", {}, { ctx: plan });
  assert.equal(r.cards.length, 0);
  r = await run(paneHub(THREE, 1), "browser_batch", { actions: [{ tool: "read_page", input: {} }, { tool: "tabs_create_mcp", input: {} }] }, { ctx: plan });
  assert.equal(r.cards.length, 1);
});

test("TB6 the runner's hub asks the desktop app for the tabs and a new tab", async () => {
  const asked = [];
  const hub = makePaneHub(async (op, args, lane) => { asked.push([op, args, lane]); return op === "tabs" ? { tabs: [], sel: 0, max: 10 } : { tabId: 1 }; }, { gifTick: 0 });
  assert.deepEqual(await hub.tabs(), { tabs: [], sel: 0, max: 10 });
  assert.deepEqual(await hub.newTab(), { tabId: 1 });
  await hub.act({ action: "look" }, 3);
  assert.deepEqual(asked, [["tabs", {}, 0], ["newTab", {}, 0], ["act", { action: "look" }, 3]]);
});

// ── PAGE SIDE ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("TB7 source: the strip is drawn from the app's tabs, its steps go through paneTab with the chat, Cmd/Ctrl+T and W only in the pane", () => {
  assert.match(JS, /const BRW_TABS = !!\(DESKTOP_DESK && typeof DESKTOP_DESK\.paneTab === 'function'\);/);
  assert.match(JS, /DESKTOP_DESK\.paneTab\(\{ folder: B\.folder, chat: B\.chat \|\| '', action, id: id \|\| 0 \}\)/);
  assert.match(JS, /if \(!bp \|\| bp\.hidden \|\| !f \|\| !bp\.contains\(f\)\) return;[\s\S]{0,900}if \(e\.altKey \|\| e\.shiftKey \|\| !cmdKey\(e\)\) return;/);
  assert.match(JS, /e\.preventDefault\(\); e\.stopPropagation\(\);\n      const B0 = S\.desk && S\.desk\.br;/);
  assert.match(JS, /\}, true\); \}/, "in the capture phase, before Ctrl+T's task list and Cmd+W's close the chat");
  assert.match(JS, /DESKTOP_DESK\.paneBounds\(r \? \{ folder: B\.folder, chat: B\.chat \|\| '', x: r\.left/);
  // Nothing in the strip is a card: no border, no shadow.
  const strip = CSS.slice(CSS.indexOf("/* THE BROWSER'S TABS"), CSS.indexOf("/* ATTACHMENTS INSIDE THE BOX"));
  assert.ok(strip.length > 100);
  assert.doesNotMatch(strip, /box-shadow|border: 1px/);
  assert.doesNotMatch(JS.slice(JS.indexOf("THE PANE'S TABS (2026-12-17)"), JS.indexOf("const BRW_BIG")), /Claude|Anthropic/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.TABS_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "c".repeat(32);
const A = "/Users/ana/shop";

// The desktop bridge with tabs as the app keeps them, and a stand-in for the app's web view drawing the selected tab's page.
const bridge = () => `(() => { const ok = async () => ({ ok: true }); window.__tabCalls = []; window.__pb = [];
  const T = { tabs: [], sel: 0 };
  const PAGES = {
    'http://localhost:3000/': '<div style="height:52px;display:flex;align-items:center;justify-content:space-between;padding:0 28px;border-bottom:1px solid #eee"><b style="font-size:17px;letter-spacing:-.2px">Acme Shop</b><span style="color:#666;font-size:13px">Cart (2)</span></div><div style="padding:34px 28px"><div style="font-size:26px;font-weight:700;margin-bottom:8px">Summer collection</div><div style="color:#666;margin-bottom:26px">New arrivals, free shipping over $50.</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><div><div style="height:120px;border-radius:10px;background:#f4d9c6"></div><div style="margin-top:8px;font-size:14px">Linen shirt · $48</div></div><div><div style="height:120px;border-radius:10px;background:#cfe3dc"></div><div style="margin-top:8px;font-size:14px">Canvas tote · $24</div></div></div></div>',
    'https://developer.mozilla.org/en-US/docs/Web/API/fetch': '<div style="height:52px;display:flex;align-items:center;padding:0 28px;background:#1b1b1b;color:#fff;font-weight:700">mdn web docs</div><div style="padding:30px 28px"><div style="color:#666;font-size:13px;margin-bottom:6px">References › Web APIs</div><div style="font-size:28px;font-weight:700;margin-bottom:14px">Window: fetch() method</div><div style="line-height:1.6;color:#333">The <code>fetch()</code> method of the Window interface starts the process of fetching a resource from the network, returning a promise that is fulfilled once the response is available.</div></div>',
    'https://github.com/acme/shop/issues': '<div style="height:52px;display:flex;align-items:center;padding:0 28px;background:#f6f8fa;border-bottom:1px solid #d0d7de;font-weight:600">acme / shop</div><div style="padding:24px 28px"><div style="font-size:20px;font-weight:600;margin-bottom:14px">Issues</div>' + ['Checkout button does nothing on Safari', 'Cart total rounds the wrong way', 'Add a size guide to the shirt page'].map((t, i) => '<div style="padding:12px 0;border-top:1px solid #eee"><span style="color:#1a7f37">●</span> ' + t + '<div style="color:#666;font-size:12px;margin-top:3px">#' + (41 - i) + ' opened ' + (i + 2) + ' days ago</div></div>').join('') + '</div>',
  };
  const TITLES = { 'http://localhost:3000/': 'Acme Shop', 'https://developer.mozilla.org/en-US/docs/Web/API/fetch': 'Window: fetch() method - Web APIs | MDN', 'https://github.com/acme/shop/issues': 'Issues · acme/shop' };
  const snap = () => { const t = T.tabs.find((x) => x.id === T.sel); return { ok: true, folder: '${A}', chat: 'local-tb1', url: t ? t.url : '', title: t ? t.title : '', tabs: T.tabs.map((x) => ({ ...x })), sel: t ? t.id : 0 }; };
  let last = null, cb = null;
  const view = () => { let v = document.getElementById('fakeView'); if (!v && document.body) { v = document.createElement('div'); v.id = 'fakeView'; v.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;background:#fff;font:15px system-ui;color:#1a1a1a;box-sizing:border-box;overflow:hidden;display:none'; document.body.append(v); } return v; };
  const draw = () => { const v = view(); if (!v) return; const t = T.tabs.find((x) => x.id === T.sel); if (last && last.folder && last.width > 0 && t && t.url) { Object.assign(v.style, { display: 'block', left: last.x + 'px', top: last.y + 'px', width: last.width + 'px', height: last.height + 'px' }); v.innerHTML = PAGES[t.url] || ''; } else v.style.display = 'none'; };
  const told = () => { draw(); if (cb) cb(snap()); };
  window.__tabs = { T, open: (url) => { let id = 1; while (T.tabs.some((x) => x.id === id)) id++; T.tabs.push({ id, url, title: TITLES[url] || '' }); T.sel = id; told(); } };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: ok, filesList: async () => ({ files: [], cut: false }), changes: async () => ({ ok: true, git: false, files: [] }),
      previewList: async () => ({ found: true, configurations: [{ name: 'shop', url: 'http://localhost:3000', running: true }], errors: [] }), paneClear: ok, onPreview: () => {}, onBrowser: (f) => { cb = f; return () => {}; },
      paneNav: async (o) => { if (o.action === 'go') { let t = T.tabs.find((x) => x.id === T.sel); if (!t) { T.tabs.push(t = { id: 1, url: '', title: '' }); T.sel = 1; } t.url = /^https?:/.test(o.url) ? o.url : 'https://' + o.url; t.title = TITLES[t.url] || ''; told(); } return snap(); },
      paneTab: async (o) => { window.__tabCalls.push(o);
        if (o.action === 'new') { if (T.tabs.length >= 10) throw new Error('the Browser pane already has 10 tabs in this chat'); let id = 1; while (T.tabs.some((x) => x.id === id)) id++; T.tabs.push({ id, url: '', title: '' }); T.sel = id; }
        else if (o.action === 'close') { const k = T.tabs.findIndex((x) => x.id === o.id); if (k >= 0) { T.tabs.splice(k, 1); if (T.sel === o.id) T.sel = (T.tabs[k] || T.tabs[k - 1] || { id: 0 }).id; } }
        else if (o.action === 'select') T.sel = o.id;
        draw(); return snap(); },
      paneBounds: async (o) => { window.__pb.push(o); last = o; draw(); return o.folder ? snap() : { ok: true }; },
      onTerm: () => () => {}, onTermDock: () => () => {}, termResize: ok, termInput: ok, termStop: ok, termStart: ok, termBuffer: async () => ({ ok: true, buffer: '' }) },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${A}', name: 'shop', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => null, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }), start: ok, stop: ok,
      call: async (q) => { if (q.path.startsWith('/state')) return { status: 200, body: { running: false, events: [], next: 0 } };
        if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } };
        return { status: 200, body: { ok: true } }; } } }; })();`;

const CHAT = { id: "local-tb1", name: "shop", repo: "", title: "Check the shop's checkout", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: A, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const EVENTS = [{ type: "user", text: "Open the shop, the fetch docs and our issues side by side, then check the checkout bug.", at: Date.now() - 60000 }, { type: "done", text: "I opened the shop on localhost:3000, the MDN page for fetch() and the issues list in three tabs of the Browser pane. The checkout bug is #41: the button's click handler is attached before the cart loads.", at: Date.now() - 30000 }];

async function site(browser, { more = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });" + bridge() + more);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/" + CHAT.id;
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (m === "GET" && u.pathname === P) return j({ project: CHAT, events: EVENTS, messages: [], queue: [] });
      if (u.pathname.startsWith(P + "/")) return j({ ok: true, project: CHAT });
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [CHAT] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const path = u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname;
    const file = join(PUB, path);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors };
}
const tabsShown = (p) => p.$$eval("#cdBrwTabs .cd-brw-tab", (ts) => ts.map((t) => [t.querySelector("[data-btab]").textContent, t.classList.contains("on")]));

test("TB8 the strip: Coder's tabs show like any other, a click switches, x closes, + opens an empty one, the last closed leaves \"No page yet\"", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click('.gf-item[data-chat="local-tb1"]'); await p.waitForSelector("#cdBrBtn", { timeout: 15000 });
    await p.click("#cdBrBtn"); await p.waitForSelector("#cdBrowser:not([hidden])");
    // No tabs yet: the empty state, and the strip holds only +.
    assert.equal(await p.$$eval("#cdBrwTabs .cd-brw-tab", (x) => x.length), 0);
    assert.ok(await p.$("#cdBrwTabs [data-btabnew]"));
    assert.equal(await p.$eval("#cdBrwEmpty", (e) => e.hidden), false);
    // Coder opens three tabs (as its tools do: the app tells the page).
    for (const u of ["http://localhost:3000/", "https://developer.mozilla.org/en-US/docs/Web/API/fetch", "https://github.com/acme/shop/issues"]) await p.evaluate((x) => window.__tabs.open(x), u);
    await p.waitForFunction(() => document.querySelectorAll("#cdBrwTabs .cd-brw-tab").length === 3);
    assert.deepEqual(await tabsShown(p), [["Acme Shop", false], ["Window: fetch() method - We…", false], ["Issues · acme/shop", true]]);
    assert.equal(await p.$eval("#cdBrwUrl", (i) => i.value), "https://github.com/acme/shop/issues");
    // Switch to the shop.
    await p.click('#cdBrwTabs [data-btab="1"]');
    await p.waitForFunction(() => document.querySelector("#cdBrwUrl").value === "http://localhost:3000/");
    assert.deepEqual(await p.evaluate(() => window.__tabCalls.at(-1)), { folder: A, chat: "local-tb1", action: "select", id: 1 });
    assert.deepEqual((await tabsShown(p)).map((t) => t[1]), [true, false, false]);
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "browser-tabs-1217-three.png") });
    // Close the docs tab with its x.
    await p.hover('#cdBrwTabs [data-btab="2"]');
    await p.click('#cdBrwTabs [data-btabx="2"]');
    await p.waitForFunction(() => document.querySelectorAll("#cdBrwTabs .cd-brw-tab").length === 2);
    assert.deepEqual(await tabsShown(p), [["Acme Shop", true], ["Issues · acme/shop", false]]);
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "browser-tabs-1217-closed-one.png") });
    // + opens an empty tab and puts the keys in the address bar.
    await p.click("#cdBrwTabs [data-btabnew]");
    await p.waitForFunction(() => document.querySelectorAll("#cdBrwTabs .cd-brw-tab").length === 3);
    assert.deepEqual(await tabsShown(p), [["Acme Shop", false], ["Issues · acme/shop", false], ["New tab", true]]);
    assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), "cdBrwUrl");
    assert.equal(await p.$eval("#cdBrwEmpty", (e) => e.hidden), false, "an empty tab shows the empty state");
    // Cmd+W with the focus in the pane closes the tab on screen (not the chat); Cmd+T opens one.
    await p.keyboard.press("Meta+w");
    await p.waitForFunction(() => document.querySelectorAll("#cdBrwTabs .cd-brw-tab").length === 2);
    assert.ok(await p.$('.gf-item[data-chat="local-tb1"]'), "the chat is still open");
    await p.focus("#cdBrwUrl"); await p.keyboard.press("Meta+t");
    await p.waitForFunction(() => document.querySelectorAll("#cdBrwTabs .cd-brw-tab").length === 3);
    // Close them all: "No page yet".
    for (let i = 0; i < 3; i++) await p.click("#cdBrwTabs .cd-brw-tab.on [data-btabx]");
    await p.waitForFunction(() => document.querySelectorAll("#cdBrwTabs .cd-brw-tab").length === 0);
    assert.equal(await p.$eval("#cdBrwEmpty", (e) => e.hidden), false);
    assert.equal(await p.$eval("#cdBrwUrl", (i) => i.value), "");
    assert.equal(await p.$eval("#cdBrwUrl", (i) => i.placeholder), "No page yet");
    assert.equal(await p.$eval("#fakeView", (v) => v.style.display), "none");
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "browser-tabs-1217-empty.png") });
    // Every place sent names the chat.
    assert.ok(await p.evaluate(() => window.__pb.filter((o) => o.folder).every((o) => o.chat === "local-tb1")));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── BACK AND FORWARD (2026-12-22) ───────────────────────────────────────────────────────────────────────────────────────
// Each tab's own history over the stand-in app above; `told: false`, an app from before the buttons.
const HISTORY = (told = true) => `(() => { const d = window.gofartherDesktop.desk, T = window.__tabs.T, H = new Map(); window.__went = [];
  const cur = () => T.tabs.find((x) => x.id === T.sel), of = (t) => { let h = H.get(t); if (!h) H.set(t, h = { list: t.url ? [t.url] : [], at: 0 }); return h; };
  const more = (r) => { const t = cur(), h = t && of(t); return ${told} && r && Array.isArray(r.tabs) ? { ...r, back: !!h && h.at > 0, forward: !!h && h.at < h.list.length - 1 } : r; };
  let cb = null; const on = d.onBrowser; d.onBrowser = (f) => { cb = f; return on((m) => f(more(m))); };
  for (const k of ['paneTab', 'paneBounds']) { const f = d[k]; d[k] = async (o) => more(await f(o)); }
  const nav = d.paneNav; d.paneNav = async (o) => { window.__went.push(o.action);
    if (o.action === 'back' || o.action === 'forward') { const t = cur(), h = of(t); h.at += o.action === 'back' ? -1 : 1; t.url = h.list[h.at]; cb(more(await d.paneBounds({ folder: '' }).then(() => ({ folder: '${A}', chat: 'local-tb1', url: t.url, title: '', tabs: T.tabs.map((x) => ({ ...x })), sel: T.sel })))); return { ok: true }; }
    if (o.action !== 'go') return { ok: true };
    const t0 = cur(); if (t0) of(t0); const r = await nav(o), t = cur(), h = of(t); if (h.list[h.at] !== t.url) { h.list = [...h.list.slice(0, h.at + 1), t.url]; h.at = h.list.length - 1; } cb(more(r)); return more(r); };
})();`;
const waysOf = (p) => p.$$eval("[data-bway]", (bs) => bs.map((b) => (b.hidden ? "hidden" : b.disabled ? "grey" : "on")).join(" "));
const openPane = async (p) => { await p.click('.gf-item[data-chat="local-tb1"]'); await p.waitForSelector("#cdBrBtn", { timeout: 15000 }); if (!(await p.$("#cdBrowser:not([hidden])"))) await p.click("#cdBrBtn"); await p.waitForSelector("#cdBrowser:not([hidden])"); };
const goTo = async (p, u) => { await p.fill("#cdBrwUrl", u); await p.press("#cdBrwUrl", "Enter"); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, u); };

test("TB9 navigate back and forward ask about the site they lead to before going there, as its address would", async () => {
  const from = (to) => { const h = paneHub([{ id: 1, url: "http://localhost:3000/", title: "Shop" }], 1), cc = h.cc; h.cc = async (op, a, lane) => (op === "historyUrl" ? { url: to } : cc(op, a, lane)); return h; };
  const manual = { auto: false, siteRule: () => ({}) };
  for (const way of ["back", "forward"]) {
    const h = from("https://news.test/x");
    let r = await run(h, "navigate", { url: way }, { ctx: manual });
    assert.deepEqual(r.cards.map((c) => c.site), ["news.test"], way);
    assert.equal(h.seen.filter((x) => x.action === "back" || x.op === "forward").length, 0, "nothing opened after a No");
    r = await run(h, "navigate", { url: way }, { ctx: { ...manual, siteRule: () => ({ verdict: "deny", rule: "Browser(domain:news.test)" }) } });
    assert.match(r.out, /blocks news\.test/); assert.equal(h.seen.filter((x) => x.action === "back" || x.op === "forward").length, 0, "nor one a rule denies");
    r = await run(h, "navigate", { url: way }, { ctx: manual, answers: [{ choice: "yes" }] });
    assert.equal(h.seen.filter((x) => x.action === "back" || x.op === "forward").length, 1, "one card, then it goes");
  }
});

test("TB10 Back and Forward: grey with nowhere to go, each tab on its own, by click, keys and the mouse's side buttons, only in the pane", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { more: HISTORY() });
    await openPane(p);
    const [one, two] = ["http://localhost:3000/", "https://github.com/acme/shop/issues"];
    await goTo(p, one); assert.equal(await waysOf(p), "grey grey");
    await goTo(p, two); assert.equal(await waysOf(p), "on grey");
    // Left of the address box, named, with their keys.
    assert.deepEqual(await p.$$eval("[data-bway]", (bs) => bs.map((b) => [b.getAttribute("aria-label"), b.dataset.tip, b.getBoundingClientRect().right < document.querySelector("#cdBrwForm").getBoundingClientRect().left])), [["Back", "Back (⌘[)", true], ["Forward", "Forward (⌘])", true]]);
    await p.click('[data-bway="back"]'); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, one);
    assert.equal(await waysOf(p), "grey on");
    assert.equal(await p.evaluate(() => document.activeElement.dataset.bway), "forward", "the greyed button hands the keys to the other");
    await p.keyboard.press("Enter"); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, two);
    assert.equal(await waysOf(p), "on grey");
    // The keys, in the pane's own bar.
    await p.focus("#cdBrwUrl"); await p.keyboard.press("Meta+BracketLeft"); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, one);
    await p.keyboard.press("Meta+BracketLeft"); assert.equal(await waysOf(p), "grey on", "nowhere to go: nothing happens");
    await p.keyboard.press("Meta+BracketRight"); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, two);
    // The side buttons over the bar.
    const side = (n) => p.evaluate((b) => { const f = document.querySelector("#cdBrwForm"), e = new MouseEvent("mouseup", { button: b, bubbles: true, cancelable: true }); f.dispatchEvent(e); return e.defaultPrevented; }, n);
    assert.equal(await side(3), true); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, one);
    assert.equal(await side(4), true); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, two);
    // With the keys in the message box they are the app's, not the pane's.
    const n = await p.evaluate(() => window.__went.length);
    await p.focus("#cdIn"); await p.keyboard.press("Meta+BracketLeft"); await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => window.__went.length), n);
    // A new tab has nowhere to go; the first keeps its own.
    await p.click("[data-btabnew]"); await p.waitForFunction(() => document.querySelector("#cdBrwUrl").value === ""); assert.equal(await waysOf(p), "grey grey");
    await p.click('[data-btab="1"]'); await p.waitForFunction((x) => document.querySelector("#cdBrwUrl").value === x, two); assert.equal(await waysOf(p), "on grey");
    if (SHOTS) { const pic = async (n) => { const b = await p.locator("#cdBrowser").boundingBox(); await p.screenshot({ path: join(SHOTS, n), clip: { ...b, height: 330 } }); }; await pic("browser-back-forward.png"); await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; document.getElementById("gfDarkCss").media = "all"; }); await p.waitForTimeout(300); await pic("browser-back-forward-dark.png"); }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TB11 a narrow pane keeps the buttons and the address; an app from before them shows none", skip, async () => {
  const browser = await chromium.launch();
  try {
    let s = await site(browser, { more: HISTORY() });
    await openPane(s.p); await goTo(s.p, "http://localhost:3000/"); await goTo(s.p, "https://github.com/acme/shop/issues");
    await s.p.setViewportSize({ width: 820, height: 800 }); await s.p.waitForTimeout(400);
    const w = await s.p.$eval("#cdBrowser", (e) => { const r = e.getBoundingClientRect(); return { pane: Math.round(r.width), over: [...e.querySelectorAll(".cd-brw-head > *")].filter((x) => x.getBoundingClientRect().right > r.right + 1 || x.getBoundingClientRect().left < r.left - 1).length, url: e.querySelector("#cdBrwUrl").clientWidth }; });
    assert.equal(w.over, 0, JSON.stringify(w)); assert.ok(w.url >= 60, JSON.stringify(w));
    if (SHOTS) await s.p.locator("#cdBrowser").screenshot({ path: join(SHOTS, "browser-back-forward-narrow.png") });
    s = await site(browser, { more: HISTORY(false) });
    await openPane(s.p); await goTo(s.p, "http://localhost:3000/"); assert.equal(await waysOf(s.p), "hidden hidden");
  } finally { await browser.close(); }
});
