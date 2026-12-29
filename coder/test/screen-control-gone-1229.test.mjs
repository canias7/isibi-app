// SCREEN CONTROL IS GONE (2026-12-29): Go Farther no longer works the person's own computer screen. Held here:
//  SG1 a chat has no screen tools: none offered, held back or hinted, nothing about them in what it is told.
//  SG2 the account's old setting (prefs.computer) is ignored on the Worker: never sent back, and an older app that still saves
//      it gets no error.
//  SG3 an older app, which still hands the page its computer bridge: the page works, never calls it, and says nothing of it.
//  SG4 an older chat's screen card still reads and can be answered.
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

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const STEPS = ["look", "list_elements", "click", "double_click", "right_click", "type", "key", "scroll", "drag", "open_app", "show_on_screen"];

test("SG1 a chat has no screen tools, and is told nothing of any", () => {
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
  for (const x of ["container/coder-docs.txt", "public/docs.html"]) assert.doesNotMatch(read(x), /screen control|computer control|App access/i, x);
});

test("SG2 the account's old setting is never sent back, and an older app that saves it gets no error and changes nothing", () => {
  const old = { computer: { mode: "full", apps: ["Excel"], blocked: ["1Password"], v: 2 }, bgHours: 4 };
  assert.equal("computer" in prefsOf(old), false); assert.equal(prefsOf(old).bgHours, 4);
  for (const c of [{ mode: "limited", apps: [] }, { mode: "x" }, null, "full"]) assert.deepEqual(prefsChange(old, { computer: c }), { prefs: prefsOf(old) });
});

// ── THE PAGE ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
const PUB = fileURLToPath(new URL("../public/", import.meta.url)); // (a path on Windows too: its screenshots are taken there, 2026-12-18)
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

const settingsText = (p) => p.evaluate(() => (document.querySelector("#cdSetTop") && (document.querySelector("#cdSetTop").closest(".cd-set") || document.body) || document.body).innerText);
test("SG3 an older app that still has its computer bridge: Settings opens as always, says nothing of screen control, and the bridge is never called", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, posts } = await site(browser, { prefs: { computer: { mode: "full", apps: [], blocked: ["1Password"] } } });
    await p.goto("https://gofarther.test/settings/coder", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSetTop", { timeout: 15000 });
    await p.waitForSelector(".cd-set-genpart .cd-set-head", { timeout: 15000 });
    assert.doesNotMatch(await settingsText(p), /Computer control|Blocked apps|Screen control|App access/);
    assert.deepEqual(await p.evaluate(() => window.__cu), []); assert.ok(!posts.some((x) => x && x.computer));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SG4 an older chat's screen card still says what was asked and can be answered", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click('.gf-item[data-chat="local-cu1"]');
    await p.waitForSelector("#cdIn");
    await p.fill("#cdIn", "Put this month's totals into the budget spreadsheet in Excel."); await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 15000 });
    assert.match(await p.textContent(".cd-permin"), /Coder wants to use Microsoft Excel\. Allow\?/);
    await p.click('.cd-permin [data-perm-choice="no"]');
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
