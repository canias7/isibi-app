// TYPED NAMES FOR WHAT IS A BUTTON OR A PAGE, AND /plan (the owner, 2026-12-06: "ok start on that"). In a local chat:
// /plan switches to Plan (with a task, sends it in Plan); /diff opens the Changes card's diff or says "No changes";
// /config (and /settings) opens Settings; /skills the Skills page; /hooks the hooks box in Settings; /copy [N] copies an
// answer; /artifacts the Pages page; /fork is /subtask; /feedback opens the newest feedback draft. Each is in the / list,
// none says "Unknown command", and none starts a turn except /plan with a task. The new-chat screen has the / list too.
// The /permissions line says Manual or Plan.
//
//   TYPED_SHOTS=<folder> node --test test/typed-cmds-1206.test.mjs   saves the 2x screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SLASH = new Function("return " + /const SLASH = (\[[^\n]+\]);\n/.exec(PAGE)[1])();
const NEW_CMDS = ["/plan", "/diff", "/config", "/skills", "/hooks", "/copy", "/fork", "/feedback"];

test("TC1 the new commands are in the / list with one plain line each; /settings is /config's other name; /permissions says Plan or Auto", () => {
  for (const c of NEW_CMDS) {
    const row = SLASH.find((r) => r[0] === c);
    assert.ok(row, c + " is in the list");
    assert.ok(row[1] && !/\n/.test(row[1]) && row[1].length < 110, c);
    assert.equal(/Claude|Anthropic|\.coder/.test(row[1]), false, c);
  }
  assert.deepEqual(SLASH.find((r) => r[0] === "/config")[2], ["settings"]);
  assert.match(SLASH.find((r) => r[0] === "/permissions")[1], /the mode is Plan or Auto/ /* (Manual is gone, 2026-12-11) */);
  assert.equal(PAGE.includes("Auto or Plan"), false);
});

test("TC2 a local chat handles each one on the page before anything goes to the runner; only /plan with a task sends", () => {
  const body = PAGE.slice(PAGE.indexOf("  async function localSlash(text, o) {"), PAGE.indexOf("  const LOCAL_CLEARED_NOTE"));
  const first = body.indexOf("if (LOCAL_HERE_CMDS.test(t))");
  assert.ok(first > 0);
  for (const s of ["if (pageCmd(t)) return;", "{ boxEmpty(); diffCmd(); return; }", "copyCmd(t.replace(", "t = t.replace(/^\\/fork/i, '/subtask');", "if (chatMode() !== 'plan') await setChatMode('plan');"]) {
    const i = body.indexOf(s);
    assert.ok(i > 0 && i < first, s);
  }
  assert.ok(PAGE.includes("const m = /^\\/(config|settings|skills|hooks|help)(?:\\s|$)/i.exec("));
  assert.ok(PAGE.includes("if (!GLOOPY && pageCmd(text)) return;"));
  // The new-chat screen: the / list above the box, and its commands.
  assert.match(PAGE, /slashHTML\(\) \+\n      (?:\(cvOn\(\) \? window\.gfOne\.voice\.line\(\) : ''\) \+ )?'<form class="cd-compose cd-nl-form'/);
  assert.ok(PAGE.includes("if (S.phase === 'pick' && DESKTOP_LOCAL && !GLOOPY) { S.draft = ''; return nlSend(c); }"));
});

// ── IN CHROMIUM, the desktop bridge stubbed ─────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.TYPED_SHOTS || "";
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
      if (o.path === '/turn') { window.__n = (window.__n || 0) + 1; ev = [{ type: 'user', text: o.body.text }]; if (/fb/.test(o.body.text)) ev.push({ type: 'feedback', draftId: 'd1', title: 'Slow tests', area: 'tests', details: 'The tests are slow.' }); ev.push({ type: 'done', text: 'Answer ' + window.__n + '.' }); return { status: 200, body: { ok: true } }; }
      if (o.path === '/git/changes') return { status: 200, body: window.__changes ? { ok: true, repo: true, add: 2, del: 1, files: [{ path: 'src/app.js', add: 2, del: 1 }] } : { ok: true, repo: true, add: 0, del: 0, files: [] } };
      if (o.path === '/git/diff') return { status: 200, body: { ok: true, files: window.__changes ? [{ path: 'src/app.js', add: 2, del: 1, patch: '@@ -1,1 +1,2 @@\\n-old\\n+new\\n+more' }] : [] } };
      if (o.path.startsWith('/state')) { return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, { desktop = true, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://gofarther.test" });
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
const turns = async (p) => (await calls(p)).filter((x) => x[2] === "/turn");
const type = async (p, sel, text) => { await p.fill(sel, ""); await p.type(sel, text); };

/** A local chat in shop with one answer (and a feedback draft), opened from the new-chat screen. */
async function chat(browser) {
  const s = await site(browser);
  const { p } = s;
  await p.waitForSelector("#cdNlForm");
  await p.evaluate((d) => { window.__choose = d; }, SHOP);
  await p.click("#cdNlOpenFolder");
  await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "shop"));
  await p.fill("#cdNlIn", "hi fb");
  await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => document.body.textContent.includes("Answer 1."));
  await p.waitForSelector("#cdIn");
  return s;
}
/** Types a command in the chat's box and presses Enter. */
async function cmd(p, text) { await type(p, "#cdIn", text); await p.press("#cdIn", "Enter"); }
const noUnknown = async (p) => assert.equal((await p.textContent("#cdLog")).includes("Unknown command"), false);

test("TC3 in a local chat: typing / lists the new commands, and /permissions says Plan or Auto", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await type(p, "#cdIn", "/");
    await p.waitForSelector(".cd-slash[role=listbox]");
    const rows = await p.$$eval(".cd-slash [data-slash]", (l) => l.map((b) => [b.dataset.slash, b.querySelector("span").textContent]));
    for (const c of NEW_CMDS) assert.ok(rows.some((r) => r[0] === c), c);
    assert.match(rows.find((r) => r[0] === "/permissions")[1], /the mode is Plan or Auto/ /* (Manual is gone, 2026-12-11) */);
    await shot(p, "01-chat-slash-list");
    await type(p, "#cdIn", "/co");
    await p.waitForSelector(".cd-slash [data-slash='/config']");
    await shot(p, "02-chat-slash-co");
    await type(p, "#cdIn", "/p");
    await p.waitForSelector(".cd-slash [data-slash='/plan']");
    await shot(p, "03-chat-slash-p");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TC4 /plan alone switches the chat to Plan and starts nothing; /plan with a task sends the task in Plan", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    assert.equal(await p.getAttribute("#cdPlanSw", "data-cur").then((v) => String(v === "plan")), "false");
    await cmd(p, "/plan");
    await p.waitForSelector("#cdPlanSw[data-cur=plan]");
    assert.equal((await turns(p)).length, 1, "no turn");
    assert.equal(await p.inputValue("#cdIn"), "");
    await noUnknown(p);
    // Back to Manual, then /plan with a task.
    await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
    await p.waitForSelector("#cdPlanSw[data-cur=default]");
    await cmd(p, "/plan fix the login bug");
    await p.waitForFunction(() => document.body.textContent.includes("Answer 2."));
    const t = (await turns(p))[1];
    assert.equal(t[3], "plan");
    assert.equal(t[4], "fix the login bug");
    assert.equal(await p.getAttribute("#cdPlanSw", "data-cur").then((v) => String(v === "plan")), "true");
    await noUnknown(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TC5 /config, /settings, /hooks and /skills open their page; no turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    const close = async (sel) => { await p.keyboard.press("Escape"); await p.waitForSelector(sel, { state: "detached" }); };
    await cmd(p, "/config");
    await p.waitForSelector(".cd-settings[aria-label=Settings]");
    await close(".cd-settings");
    await cmd(p, "/settings");
    await p.waitForSelector(".cd-settings[aria-label=Settings]");
    await close(".cd-settings");
    await cmd(p, "/hooks");
    await p.waitForSelector("#cdSetAdv[open] #cdSetHooks");
    await p.waitForFunction(() => { const r = document.getElementById("cdSetHooks").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    await shot(p, "05-hooks");
    await close(".cd-settings");
    await cmd(p, "/skills");
    await p.waitForSelector(".pgx [data-hub-tab=skills].on");
    await close(".pgx");
    assert.equal((await turns(p)).length, 1, "no turn");
    await noUnknown(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TC6 /diff says No changes, or opens the Changes card's diff view; no turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await cmd(p, "/diff");
    await p.waitForFunction(() => [...document.querySelectorAll("#cdLog *")].some((e) => !e.children.length && e.textContent.trim() === "No changes"));
    assert.equal(await p.$("#cdLprDiff"), null);
    await p.evaluate(() => { window.__changes = true; });
    await cmd(p, "/diff");
    await p.waitForSelector("#cdLprDiff .cd-lpr-fhead code:has-text('src/app.js')");
    assert.equal((await turns(p)).length, 1, "no turn");
    await noUnknown(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TC7 /copy copies the last answer, /copy 2 the one before; no turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await cmd(p, "again");
    await p.waitForFunction(() => document.body.textContent.includes("Answer 2."));
    await p.waitForFunction(() => window.__calls.filter((x) => x[2] === "/turn").length === 2);
    await cmd(p, "/copy");
    await p.waitForFunction(() => document.body.textContent.includes("Copied the last answer to the clipboard."));
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "Answer 2.");
    await cmd(p, "/copy 2");
    await p.waitForFunction(() => document.body.textContent.includes("Copied answer 2 from the end to the clipboard."));
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "Answer 1.");
    await cmd(p, "/copy 9");
    await p.waitForFunction(() => document.body.textContent.includes("there is no answer 9 from the end"));
    assert.equal((await turns(p)).length, 2, "no turn for /copy");
    await noUnknown(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TC8 /feedback opens the feedback drafts list; /fork goes to the runner as /subtask", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.waitForSelector("[data-fb-card]");
    assert.equal(await p.$(".cd-fbcard-d"), null);
    await cmd(p, "/feedback");
    // (2026-12-09: /feedback now opens the list of every draft, from all chats, with Send and Discard: feedback-1209.test.mjs.)
    await p.waitForSelector(".cd-fbq");
    assert.equal((await turns(p)).length, 1, "no turn for /feedback");
    await cmd(p, "/fork check the docs");
    await p.waitForFunction(() => window.__calls.filter((x) => x[2] === "/turn").length === 2);
    assert.equal((await turns(p))[1][4], "/subtask check the docs");
    await noUnknown(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TC9 the new-chat screen: / shows the list; /plan turns Plan on; /config, /skills, /hooks open their page; nothing starts", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await p.waitForSelector("#cdNlForm");
    await p.waitForSelector(".cd-local-conn:has-text('Connected')");
    await p.type("#cdNlIn", "/");
    await p.waitForSelector(".cd-nl > .cd-slash[role=listbox]");
    const rows = await p.$$eval(".cd-nl .cd-slash [data-slash]", (l) => l.map((b) => b.dataset.slash));
    for (const c of NEW_CMDS) assert.ok(rows.includes(c), c);
    assert.equal(await p.evaluate(() => document.activeElement.id), "cdNlIn", "the box keeps the keyboard");
    await shot(p, "06-newchat-slash-list");
    await p.type("#cdNlIn", "pl");
    await p.waitForFunction(() => document.querySelector(".cd-nl .cd-slash [data-slash]").dataset.slash === "/plan");
    await shot(p, "07-newchat-slash-pl");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector("#cdNlPlan[data-cur=plan]");
    assert.equal(await p.inputValue("#cdNlIn"), "");
    assert.equal(await p.$(".cd-nl > .cd-slash"), null);
    const close = async (sel) => { await p.keyboard.press("Escape"); await p.waitForSelector(sel, { state: "detached" }); };
    await type(p, "#cdNlIn", "/config"); await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-settings[aria-label=Settings]"); await close(".cd-settings");
    await type(p, "#cdNlIn", "/hooks"); await p.press("#cdNlIn", "Enter");
    await p.waitForSelector("#cdSetAdv[open] #cdSetHooks"); await close(".cd-settings");
    await type(p, "#cdNlIn", "/skills"); await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".pgx [data-hub-tab=skills].on"); await close(".pgx");
    assert.equal(api.some((x) => x[0] === "POST" && x[1] === "/api/coder/projects"), false, "no chat started");
    assert.equal((await calls(p)).some((c) => c[0] === "start" || c[2] === "/turn"), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("TC10 the new-chat screen: /plan with a task starts the chat in Plan with the task as its first message", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector("#cdNlForm");
    await p.evaluate((d) => { window.__choose = d; }, SHOP);
    await p.click("#cdNlOpenFolder");
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "shop"));
    await p.fill("#cdNlIn", "/plan add a README");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("Answer 1."));
    const t = await turns(p);
    assert.equal(t.length, 1);
    assert.equal(t[0][3], "plan");
    assert.equal(t[0][4], "add a README");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (2026-12-07, owner: "No , i dont want this one , delete it": the typed /artifacts is gone; the Pages button stays.)
test("TC10 /artifacts is no longer a typed command", () => {
  assert.ok(!PAGE.includes("['/artifacts',"), "not in the / list");
  assert.ok(!/skills\|hooks\|artifacts/.test(PAGE), "not opened by pageCmd");
});
