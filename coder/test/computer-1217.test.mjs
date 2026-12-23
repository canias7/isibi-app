// COMPUTER CONTROL AND THE CHATS (owner, 2026-12-17; desktop side: coder/desktop/test/computer-1217.test.mjs).
// (Changed 2026-12-19: only the voice uses the screen. The owner: "Computer use (the screen) belongs to the voice only … a
// Coder chat can't use the screen at all (its screen tools go)". CC1-CC4 tested a chat's screen tools, what it was told, its
// calls and its live feed; they are replaced by CC0, which checks those are gone. The voice's side: desktop/test/
// voiceonly-1219.test.mjs.) Held here:
//  CC0 a chat has no screen tools: none offered, held back or hinted, nothing about computer control in what it is told, no
//      channel to the desktop app's screen steps.
//  CC5 the account's setting on the Worker (Limited by default since 2026-12-19).
//  CC6-CC7 the page: Settings and Permissions have no computer control (moved to the voice view, 2026-12-20) and the
//      "Coder wants to use Excel. Allow?" card, kept only so older chats' cards still read right in their history.
//      COMPUTER_SHOTS=<folder> saves the screenshots.
// No model calls: Grok is never reached; the desktop app is a fake.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { DEFERRED_TOOLS, SEARCH_HINTS } from "../container/coder-toolsearch.mjs";
import { CODER_TOOLS, GITHUB_TOOLS } from "../container/coder-agent.mjs";
import * as LOCAL from "../container/coder-local.mjs";
import * as SERVER from "../container/server.mjs";
import { prefsOf, prefsChange } from "../src/coder-routes.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS } from "../container/coder-toolchoices.mjs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const STEPS = ["look", "list_elements", "click", "double_click", "right_click", "type", "key", "scroll", "drag", "open_app", "show_on_screen"];

test("CC0 a chat has no screen tools (changed 2026-12-19: only the voice uses the screen)", () => {
  assert.equal(existsSync(new URL("../container/coder-computer.mjs", import.meta.url)), false, "the chat's computer module is gone");
  for (const n of STEPS) {
    assert.ok(!CODER_TOOLS.some((t) => t.function && t.function.name === n), n + " is not one of Coder's tools");
    assert.ok(!GITHUB_TOOLS.some((t) => t.function && t.function.name === n), n);
    assert.ok(!DEFERRED_TOOLS.includes(n), n + " not held back either");
    assert.equal(SEARCH_HINTS[n], undefined, n);
  }
  for (const h of Object.values(SEARCH_HINTS)) assert.doesNotMatch(String(h), /^computer control/);
  assert.equal(LOCAL.computerAsker, undefined, "no channel to the desktop app's screen steps");
  assert.equal(SERVER.setComputer, undefined);
  const agent = read("container/coder-agent.mjs"), server = read("container/server.mjs"), local = read("container/coder-local.mjs");
  assert.doesNotMatch(agent, /coder-computer\.mjs"|computer_app|computerCall|COMPUTER_TOOL/);
  assert.doesNotMatch(server, /s:COMPUTER CONTROL|computerNote|COMPUTER\.act|coder-computer\.mjs"/);
  assert.doesNotMatch(local, /type: "computer"|computerReply|computerFrame|S\.setComputer/);
  // (What Coder is told: nothing about using the screen, the guide's text included.)
  assert.doesNotMatch(read("container/coder-docs.txt"), /Coder's chats and the voice can see your screen/);
  assert.match(read("container/coder-docs.txt"), /only Screen control's voice can see your screen/);
});

// (Changed 2026-12-19: Limited by default.)
test("CC5 the account keeps the setting: Limited by default, the starting blocked apps, checked changes", () => {
  const c = prefsOf({}).computer;
  assert.equal(c.mode, "limited"); assert.deepEqual(c.apps, []); assert.ok(c.blocked.includes("1Password") && c.blocked.includes("Keychain Access"));
  assert.deepEqual(prefsChange({}, { computer: { mode: "limited", apps: ["Excel"] } }).prefs.computer.apps, ["Excel"]);
  assert.match(prefsChange({}, { computer: { mode: "x" } }).error, /none, limited or full/);
  assert.match(prefsChange({}, { computer: { mode: "full", apps: "Excel" } }).error, /none, limited or full/);
});

// ── THE PAGE ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
const PUB = fileURLToPath(new URL("../public/", import.meta.url)); // (a path on Windows too: its screenshots are taken there, 2026-12-18)
const SHOTS = process.env.COMPUTER_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "c".repeat(32);
const A = "/Users/ana/budget";
const CHAT = { id: "local-cu1", name: "budget", repo: "", title: "Fill in the March budget", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: A, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const ASK_EVS = [
  { type: "user", text: "Put this month's totals into the budget spreadsheet in Excel." },
  { type: "text", text: "I'll open the spreadsheet in Excel and fill in the totals." },
  { type: "bash", id: "c1", tool: "computer", verb: "Opened", command: "Microsoft Excel" },
  { type: "permission", pid: "p1", id: "c1", tool: "computer_app", app: "Microsoft Excel", what: "Coder wants to use Microsoft Excel. Allow?", why: "Computer control is on Limited and Microsoft Excel isn't on your list." },
];
const bridge = () => `(() => { window.__calls = []; window.__cu = []; const ok = async () => ({ ok: true });
  let ev = [], asked = false;
  window.gofartherDesktop = {
    computer: { settings: async () => ({ platform: 'darwin', supported: true, access: false, screen: 'denied' }), save: async (c) => { window.__cu.push(['save', c]); return { platform: 'darwin', supported: true, access: false, screen: 'denied' }; },
      askAccess: async () => { window.__cu.push(['askAccess']); return { platform: 'darwin', supported: true, access: true, screen: 'denied' }; }, openSettings: async (w) => { window.__cu.push(['open', w]); return true; } },
    desk: { apps: async () => [], open: ok, focus: async () => true, termStart: ok, termInput: ok, termStop: ok, onTerm: () => () => {}, termResize: ok, termBuffer: async () => ({ ok: true, data: '' }), termPop: ok, termDock: ok, onTermDock: () => () => {},
      paneBounds: ok, paneNav: ok, paneClear: ok, paneFile: ok, onBrowser: () => () => {}, previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: ok, onPreview: () => () => {} },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => [{ path: '${A}', name: 'budget', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => null, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: ok, stop: ok,
      call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
        if (path === '/turn') { ev = window.__ASK.map((x, i) => ({ at: Date.now() + i, ...x })); return { status: 200, body: { ok: true } }; }
        if (path === '/answer') { asked = q.body; return { status: 200, body: { ok: true } }; }
        if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; return { status: 200, body: { running: ev.length > 0 && !asked, started: 1, events: ev.slice(since), next: ev.length, ...(ev.length && !asked ? { asking: 'p1' } : {}) } }; }
        return { status: 200, body: { ok: true } }; } } }; })();`;

async function site(browser, { prefs = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", userAgent: "Mozilla/5.0 (Macintosh) Chrome/130 GoFartherDesktop/1.0" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }); window.__ASK = " + JSON.stringify(ASK_EVS) + ";" + bridge());
  const errors = [], posts = [];
  let saved = prefsOf(prefs);
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/" + CHAT.id;
      if (u.pathname === "/api/coder/settings" && m === "POST") {
        const body = JSON.parse(req.postData() || "{}"); posts.push(body.prefs);
        const r = prefsChange(saved, body.prefs); if (r.error) return j({ error: r.error }, 400);
        saved = { ...saved, ...r.prefs }; return j({ ok: true, prefs: saved });
      }
      if (u.pathname === "/api/coder/settings") return j({ prefs: saved });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (m === "GET" && u.pathname === P) return j({ project: CHAT, events: [], messages: [], queue: [] });
      if (u.pathname.startsWith(P + "/")) return j({ ok: true, project: CHAT });
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [CHAT] }, "GET /api/coder/connectors": { connectors: [] } };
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
  return { p, errors, posts };
}
const shot = async (el, name) => { if (SHOTS) await el.screenshot({ path: join(SHOTS, name) }); };

// (Changed 2026-12-20, owner: screen control lives only in the voice view's Screen control panel, desktop/voice-panels.js.
//  CC6 tested Settings, General, Computer control (None, Limited with its apps, Full, the blocked apps, the Mac's
//  permissions); it now checks that section is gone from Coder's Settings and Permissions, on the desktop and the website,
//  while the account's setting is still handed to the app at load, as the voice view reads it through main.js.)
const settingsText = (p) => p.evaluate(() => (document.querySelector("#cdSetTop") && (document.querySelector("#cdSetTop").closest(".cd-set") || document.body) || document.body).innerText);
test("CC6 Coder's Settings has no Computer control section (moved to the voice view), and the account's setting still reaches the app", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, posts } = await site(browser, { prefs: { computer: { mode: "full", apps: [], blocked: ["1Password"] } } });
    await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSetTop", { timeout: 15000 });
    await p.waitForSelector(".cd-set-genpart .cd-set-head", { timeout: 15000 });
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    assert.equal(await p.locator("#cdSetCu, #cdSetCuMode, #cdSetCuApps, #cdSetCuBlocked, [data-cu-mode], [data-cu-unblock], .cd-cu-perm").count(), 0);
    assert.doesNotMatch(await settingsText(p), /Computer control|Blocked apps|Screen control|Lets voice mode see your screen/);
    // The settings menu has no such page either.
    assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /Computer control|Blocked apps/);
    // (The account's setting still goes to the desktop app at load; the voice view reads and changes it there.)
    await p.waitForFunction(() => window.__cu.some((x) => x[0] === "save" && x[1].mode === "full"));
    assert.ok(!posts.some((x) => x && x.computer), "the page changes nothing");
    if (SHOTS) {
      await p.evaluate(() => { for (const e of document.querySelectorAll("*")) if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; });
      await p.waitForTimeout(200); await shot(p, "settings-no-computer-control.png");
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CC6b Permissions has no computer-control rows: none in what the Worker sends, none drawn by the page", () => {
  const all = [...SHOWN_TOOL_ROWS, ...CMD_ROWS, ...FOLDER_ROWS, ...SPECIAL_ROWS];
  for (const r of all) {
    const words = [r.id, r.name, r.line, r.tip, r.group].map((x) => String(x || "")).join(" ");
    assert.doesNotMatch(words, /computer control|screen control|blocked apps|computer_app|open_app|show_on_screen/i, String(r.id));
  }
  assert.ok(!SHOWN_TOOL_GROUPS.some((g) => /computer|screen/i.test(g)));
  const page = JS.slice(JS.indexOf("async function showTools("), JS.indexOf("async function showTools(") + 30000);
  assert.doesNotMatch(page, /Computer control|Screen control|Blocked apps|cdSetCu|data-cu-/);
});

// (Changed 2026-12-19: no chat asks this any more; the card is kept so an older chat's card still reads right.)
test("CC7 the card: \"Coder wants to use Microsoft Excel. Allow?\" with Allow once, Always in this chat and Deny; Always sends always", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { prefs: { computer: { mode: "limited", apps: ["Notes"] } } });
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await p.click('.gf-item[data-chat="local-cu1"]');
    await p.waitForSelector("#cdIn");
    await p.fill("#cdIn", "Put this month's totals into the budget spreadsheet in Excel."); await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 15000 });
    const card = await p.textContent(".cd-permin");
    assert.match(card, /Coder wants to use Microsoft Excel\. Allow\?/);
    assert.deepEqual(await p.$$eval('.cd-permin [data-perm-choice]', (bs) => bs.map((b) => b.dataset.permChoice)), ["yes", "always", "no"]);
    assert.match(card, /Allow once[\s\S]*Always in this chat[\s\S]*Deny/);
    await shot(p, "excel-card.png");
    await p.click('.cd-permin [data-perm-choice="always"]');
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    assert.equal(await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2].choice), "always");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CC8 the page's code: no Settings section for computer control any more (the voice view's); the old card stays; no assistant names", () => {
  const a = JS.indexOf("// ── COMPUTER CONTROL (owner, 2026-12-17"), b = JS.indexOf("function rcCards(");
  assert.ok(a > 0 && b > a);
  const sec = JS.slice(a, b);
  assert.doesNotMatch(sec, /compSetHTML|compSetWire|cd-cu-|Blocked apps|data-cu-/);
  assert.doesNotMatch(sec, /Claude|Anthropic|\p{Extended_Pictographic}/u);
  assert.ok(!/compSetHTML|compSetWire/.test(JS));
  assert.match(JS, /deskAppSetHTML\(\) \+ vmodeSetHTML\(\) \+ rcSettingsHTML\(\) \+ '<\/div>'/);
  assert.match(JS, /cuPush\(r\.data\.prefs\.computer\)/, "the account's setting handed to the desktop app at the start");
  assert.match(sec, /DESKTOP_COMPUTER\.onChanged\(/, "the voice view's changes kept with the account");
  for (const f of ["coder.css", "coder-dark.css"]) assert.doesNotMatch(readFileSync(new URL("../public/" + f, import.meta.url), "utf8"), /\.cd-cu-/, f);
});
