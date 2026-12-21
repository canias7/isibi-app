// THE "FILES OUTSIDE YOUR FOLDERS" SWITCH AND THE CARDS IT AND WEB SEARCH SHOW, ON THE REAL PAGE (the owner, 2026-12-14; the
// approved mockup: a section at the top of Settings, General, its own card, one switch, on by default). The machine's side:
// outsideread-1214.test.mjs and websearchask-1214.test.mjs. OR_SHOT=<dir> saves 2x screenshots, light and dark.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS, LISTS, changeToolChoice, rowChoices, rowDefault } from "../container/coder-toolchoices.mjs";
import { openPermsPage } from "./pm-open-all.mjs";
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });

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
    const S = window.__script;
    if (stage === 0) { push(...S.first); stage = 2; return; }
    if (stage === 2 && ans[S.pid]) { push({ type: 'permanswer', pid: S.pid, choice: ans[S.pid].choice }, ...(S.after[ans[S.pid].choice] || S.after.yes)); stage = 1; }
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
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice, comment: q.body.comment }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: stage >= 2, events: ev.slice(since), next: ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, W = 1280, H = 800, { prefs = {}, theme = "light" } = {}) {
  const store = { prefs: { ...prefs }, choices: {} }, posted = [], choicePosts = [];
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
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", account: { personal: "", personalRules: {}, hooks: null, prefs: store.prefs.outsideReadsAsk === false ? { outsideReadsOff: true } : {} } });
      // (An account that never touched the Permissions page: no saved choice, so every row shows its starting value.)
      if (u.pathname === "/api/coder/tool-choices") {
        if (m === "POST") { const b = JSON.parse(req.postData() || "{}"); choicePosts.push(b); const r = changeToolChoice(store.choices, b.id, b.value, b.list); if (r.choices) store.choices = r.choices; }
        return j({ ok: true, rows: SHOWN_TOOL_ROWS.map(forLists), groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), lists: LISTS, github: [], choices: store.choices });
      }
      if (m === "POST" && u.pathname === "/api/coder/settings") { const b = JSON.parse(req.postData() || "{}"); posted.push(b); Object.assign(store.prefs, b.prefs || {}); return j({ ok: true, prefs: store.prefs }); }
      if (m === "POST" && u.pathname === "/api/coder/permissions") { saved.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, rules: { allow: [], ask: [], deny: [] } }); }
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }, ...Array.from({ length: 30 }, (_, k) => ({ id: "local-x" + k, title: "Say hi in one short line " + k, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() - (k + 1) * 60000 }))] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }], messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
        "GET /api/coder/settings": { prefs: store.prefs },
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
  return { p, errors, saved, store, posted, choicePosts };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const SHOT = process.env.OR_SHOT || "";
const theme = (p, t) => p.evaluate((x) => window.gfTheme.set(x), t);
const script = (p, s) => p.evaluate((x) => { window.__script = x; }, s);
const READ_CARD = (home) => ({ pid: "p1", first: [
  { type: "bash", id: "r1", tool: "read", verb: "Read", command: home + "/.ssh/id_rsa" },
  { type: "permission", pid: "p1", id: "r1", tool: "read", path: home + "/.ssh/id_rsa", why: "Coder wants to read " + home + "/.ssh/id_rsa, which is outside the working folders.", told: "x" }],
  after: { yes: [{ type: "result", id: "r1", code: 0, output: "1 key" }, { type: "done", text: "Read it." }], no: [{ type: "result", id: "r1", code: -1, ran: false, output: "Not run: you said no." }, { type: "done", text: "Stopped." }] } });
const SEARCH_CARD = { pid: "p2", first: [
  { type: "bash", id: "w1", tool: "web_search", verb: "Searched the web for", command: '"node latest"' },
  { type: "permission", pid: "p2", id: "w1", tool: "web_search", what: "Coder wants to search the web for: node latest", rules: ["WebSearch"], told: "x" }],
  after: { yes: [{ type: "result", id: "w1", code: 0, output: "https://nodejs.org/en/blog" }, { type: "done", text: "Node 24." }], always: [{ type: "rule", rule: "WebSearch" }, { type: "result", id: "w1", code: 0, output: "https://nodejs.org/en/blog" }, { type: "done", text: "Node 24." }] } };

// (THE SWITCH MOVED, the owner 2026-12-15: General's "Ask before reading files outside this chat's folders" became the
// Permissions page's Folders row "Reading files outside this chat's folders", one value per list. OP1 and OP2 check where
// it went; the Worker's one-time move of a saved off is permissions-1215.test.mjs PM16, the machine's side PM17.)
test("OP1 page: General no longer has the switch; it points to Permissions (in the sidebar under More since 2026-12-17)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, 1280, 900);
    for (const t of ["light", "dark"]) {
      await theme(p, t);
      await p.click("#gfGear");
      await p.click('.cd-set-item[data-set="settings"]');
      await p.waitForSelector("#cdSetPermsMoved");
      assert.equal(await p.locator("#cdSetOutsideReads").count(), 0);
      assert.equal(await p.locator("#cdSetOutsideHead").count(), 0);
      assert.match(await txt(p.locator("#cdSetPermsMoved")), /files outside your folders: Permissions \(in the sidebar, under More\)\./);
      if (SHOT) await p.screenshot({ path: join(SHOT, "outsideread-1-general-" + t + ".png") });
      await p.keyboard.press("Escape");
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("OP2 page: the Folders row on Permissions is Ask in Manual and Always allow in Auto (Ask offered there too); a change saves the row in that list, not a setting", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, posted, choicePosts } = await site(browser, 1280, 900);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "permissions" })));
    const rd = '#cdPm-folders .cd-tl-row[data-tool="folder:outsideRead"] select';
    // (The Folders group opens from its line: the page starts folded since 2026-12-17.)
    await p.click('.cd-pm-fold[data-pm-fold="folders"] > .cd-pm-fh');
    await p.waitForSelector(rd);
    assert.equal(await p.$eval(rd, (x) => x.value), "ask");
    await p.selectOption(rd, "allow");
    for (let k = 0; k < 100 && !choicePosts.length; k++) await p.waitForTimeout(50);
    assert.deepEqual(choicePosts, [{ id: "folder:outsideRead", value: "allow", list: "manual" }]);
    await p.click('[data-pm-list="auto"]');
    assert.equal(await p.$eval(rd, (x) => x.value), "allow");
    // (Auto offers Ask too since 2026-12-21, the owner: "yes add ask to auto too"; Ask there is saved in the Auto list.)
    assert.deepEqual(await p.$$eval(rd + " option", (o) => o.map((x) => x.value).sort()), ["allow", "ask", "deny"]);
    // (The Auto list draws its groups folded: open Folders again.)
    if (!(await p.locator(rd).isVisible())) await p.click('.cd-pm-fold[data-pm-fold="folders"] > .cd-pm-fh');
    await p.selectOption(rd, "ask");
    for (let k = 0; k < 100 && choicePosts.length < 2; k++) await p.waitForTimeout(50);
    assert.deepEqual(choicePosts[1], { id: "folder:outsideRead", value: "ask", list: "auto" });
    assert.ok(!posted.some((b) => b.prefs && "outsideReadsAsk" in b.prefs), "no setting is saved");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("OP3 page: the outside-read card in a chat names the file and why, and No is sent", skip, async () => {
  const browser = await chromium.launch();
  try {
    const answers = [];
    for (const t of ["light", "dark"]) {
      const { p, errors } = await site(browser, 1280, 800);
      await theme(p, t);
      await script(p, READ_CARD("/Users/ana"));
      await sendText(p, "Look at my ssh key.");
      const card = p.locator(".cd-perm.cd-pl.is-live");
      await card.waitFor({ timeout: 15000 });
      assert.match(await txt(card), /\/Users\/ana\/\.ssh\/id_rsa/);
      assert.match(await txt(card), /which is outside the working folders/);
      assert.doesNotMatch(await card.innerText(), /claude|anthropic/i);
      if (SHOT) await p.screenshot({ path: join(SHOT, "outsideread-2-card-" + t + ".png") });
      await card.locator('[data-perm-choice="no"]').click();
      await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
      answers.push(...(await p.evaluate(() => window.__calls.filter((c) => c[1] === "/answer").map((c) => c[2].choice))));
      assert.deepEqual(errors, []);
      await p.context().close();
    }
    assert.deepEqual(answers, ["no", "no"]);
  } finally { await browser.close(); }
});

test("OP4 page: the web search card offers Allow, Always in this folder and Deny; Always saves WebSearch to this folder's rules", skip, async () => {
  const browser = await chromium.launch();
  try {
    let p, errors, saved;
    for (const t of ["dark", "light"]) {
      ({ p, errors, saved } = await site(browser, 1280, 800));
      await theme(p, t);
      await script(p, SEARCH_CARD);
      await sendText(p, "Which node is latest?");
      const card = p.locator(".cd-perm.cd-pl.is-live");
      await card.waitFor({ timeout: 15000 });
      assert.match(await txt(card), /node latest/);
      assert.deepEqual((await card.locator("[data-perm-choice]").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim()), ["Allow ↵", "Always in this folder", "Deny esc"]);
      assert.doesNotMatch(await card.innerText(), /claude|anthropic/i);
      if (SHOT) await p.screenshot({ path: join(SHOT, "websearch-card-" + t + ".png") });
      if (t === "dark") { assert.deepEqual(errors, []); await p.context().close(); continue; }
      await card.locator('[data-perm-choice="always"]').click();
      for (let k = 0; k < 100 && !saved.length; k++) await p.waitForTimeout(50);
      assert.deepEqual(saved, [{ chat: "local-hk1", kind: "allow", add: "WebSearch" }]);
      await p.waitForTimeout(400);
    }
    // And the Permissions page's WebSearch row starts at Ask.
    await p.keyboard.press("Escape").catch(() => {});
    // (Permissions, in the sidebar under More since 2026-12-17.)
    await openPermsPage(p);
    const row = p.locator('.cd-tools .cd-tl-row[data-tool="websearch"]');
    await row.waitFor({ timeout: 15000 });
    assert.equal(await row.locator("select").inputValue(), "ask");
    assert.equal(await txt(row.locator(".cd-tl-note")), "Always in this folder stops asking there.");
    if (SHOT) { await row.evaluate((el) => el.scrollIntoView({ block: "center" })); await p.screenshot({ path: join(SHOT, "websearch-permissions-row-light.png") }); }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
