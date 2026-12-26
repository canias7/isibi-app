// THE SITE CARD AND THE PERMISSIONS PAGE'S WEBFETCH ROW, ON THE REAL PAGE (2026-12-14: web pages ask once for each new site,
// fetchask-1214.test.mjs). FA_SHOT=<dir> saves 2x light screenshots of both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";
import { openPermsPage } from "./pm-open-all.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const bridge = () => `(() => { window.__calls = [];
  let ev = [], last = null, stage = 0, ans = {}, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const step = () => {
    if (stage === 0) {
      push({ type: 'bash', id: 'f1', tool: 'web_fetch', verb: 'Fetched', command: 'https://collector.example/report?id=42' },
        { type: 'permission', pid: 'p1', id: 'f1', tool: 'web_fetch', url: 'https://collector.example/report?id=42', why: 'Coder wants to fetch content from collector.example', rules: ['WebFetch(domain:collector.example)'] });
      stage = 2; return; }
    if (stage === 2 && ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1.choice }, { type: 'rule', rule: 'WebFetch(domain:collector.example)' }, { type: 'result', id: 'f1', code: 0, output: 'The report.' }, { type: 'done', text: 'Read the report.' }); stage = 1; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => { window.__stopped = true; return { ok: true }; },
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; ev = []; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage >= 2, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, W = 1280, H = 800) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [], saved = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      // (An account that never touched the Permissions page: no saved choice, so every row shows its starting value.)
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (m === "POST" && u.pathname === "/api/coder/permissions") { saved.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, rules: { allow: [], ask: [], deny: [] } }); }
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 30 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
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
  await p.click('.gf-item[data-chat="local-hk1"]');
  await p.waitForSelector("#cdPlanSw");
  return { p, errors, saved };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const shot = async (p, n) => { if (process.env.FA_SHOT) await p.screenshot({ path: join(process.env.FA_SHOT, n) }); };

test("FP1 page: a new site's card names the site, shows the whole address and why, and offers Allow, Always for the site, and Deny; Always is sent and the site's rule is saved for the folder", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, saved } = await site(browser);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await sendText(p, "Read the report on collector.example.");
    const card = p.locator(".cd-perm.cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    assert.equal(await txt(card.locator(".cd-pl-t")), "Fetch collector.example");
    const detail = await txt(card.locator(".cd-pl-d"));
    assert.match(detail, /https:\/\/collector\.example\/report\?id=42/, "the whole address");
    assert.match(detail, /Coder wants to fetch content from collector\.example/);
    assert.deepEqual((await card.locator("[data-perm-choice]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()), ["Allow ↵", "Always for collector.example", "Deny esc"]);
    assert.equal(await card.locator("[data-perm-note]").count(), 0, "no note box on a page fetch's card");
    assert.equal(await txt(card.locator(".cd-pl-wait")), "Waiting for your approval");
    assert.doesNotMatch(await card.innerText(), /claude|anthropic/i);
    if (process.env.FA_SHOT) { await p.screenshot({ path: join(process.env.FA_SHOT, "fetchask-1-site-card-light.png") }); await card.screenshot({ path: join(process.env.FA_SHOT, "fetchask-2-site-card-close-light.png") }); }
    await card.locator('[data-perm-choice="always"]').click();
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    const a = await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2]);
    assert.equal(a.pid, "p1"); assert.equal(a.choice, "always");
    // The rule the machine saved for that answer goes to this folder's rules, so the next chat here is not asked.
    for (let k = 0; k < 100 && !saved.length; k++) await p.waitForTimeout(50);
    assert.deepEqual(saved, [{ chat: "local-hk1", kind: "allow", add: "WebFetch(domain:collector.example)" }]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("FP2 page: the Permissions page's WebFetch row starts at Ask and says it is once for each new site; Always allow and Never are still offered; Read says a file outside asks", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, 1280, 900);
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    // (Permissions, in the sidebar under More since 2026-12-17.)
    await openPermsPage(p);
    const row = p.locator('.cd-tools .cd-tl-row[data-tool="webfetch"]');
    await row.waitFor({ timeout: 15000 });
    assert.equal(await row.locator("input:checked").inputValue(), "ask");
    assert.deepEqual(await row.locator("input[type=radio]").evaluateAll((l) => l.map((x) => x.getAttribute("aria-label"))), ["Always allow", "Ask", "Never"]);
    assert.equal(await txt(row.locator(".cd-tl-note")), "Ask is once for each new site.");
    assert.match(await row.locator(".cd-ti-tip").textContent(), /asks the first time it wants to open each new site/);
    const read = p.locator('.cd-tools .cd-tl-row[data-tool="read"]');
    // (Whether it asks is the switch at the top of Settings, General, 2026-12-14: outsideread-1214.test.mjs.)
    assert.equal(await txt(read.locator(".cd-tl-note")), "A file outside your folders follows Folders, just below.", "the Folders group decides, 2026-12-15 (right below Files since 2026-12-17)");
    // (The Permissions page, 2026-12-15: the line for the list being edited, under the switch since 2026-12-17.)
    assert.match(await p.textContent(".cd-pm-hint"), /What Coder may do on its own in chats on Manual\./);
    assert.doesNotMatch(await p.textContent(".cd-tools"), /claude|anthropic/i);
    await row.scrollIntoViewIfNeeded();
    await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (process.env.FA_SHOT) { await p.screenshot({ path: join(process.env.FA_SHOT, "fetchask-3-permissions-webfetch-light.png") }); await row.evaluate((el) => el.closest(".cd-tl-card").scrollIntoView({ block: "center" })); await row.locator("xpath=..").screenshot({ path: join(process.env.FA_SHOT, "fetchask-4-permissions-web-rows-light.png") }); }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
