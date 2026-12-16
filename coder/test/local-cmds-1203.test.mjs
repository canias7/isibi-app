// LOCAL CHAT COMMANDS, PART 2 (2026-12-03): /btw, /memory, /goal, /add-dir and /loop in a local chat; Esc twice opens Rewind;
// "/resume (previous session)" in Rewind after /clear; a message typed while Coder works is queued to the running turn and is
// marked "No code restore" in Rewind. The commands and checkpointing docs, as part 1 (local-cmds-1202).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { localLoop } from "../container/coder-loop.mjs";
import { slashTurn } from "../src/coder-routes.mjs";
import { saveLocalTurn, LOCAL_ALLOWED } from "../src/coder-local.mjs";

const require = createRequire(import.meta.url);
const { PATHS } = require("../desktop/local.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const tmp = (n) => mkdtempSync(join(tmpdir(), "lc1203-" + n + "-"));

test("LD1 /memory's files on this computer: listed with their text, written (new ones made), never through a link", () => {
  const home = tmp("home"), d = tmp("dir"), mem = tmp("mem");
  try {
    mkdirSync(join(home, ".coder")); writeFileSync(join(home, ".coder", "CODER.md"), "be brief\n");
    mkdirSync(join(mem, "memory")); writeFileSync(join(mem, "memory", "MEMORY.md"), "- [db](db.md)\n"); writeFileSync(join(mem, "memory", "db.md"), "postgres\n");
    const at = { home, folder: d, memRoot: mem };
    const l = RUN.memoryCall(at, "GET").body.files;
    assert.deepEqual(l.map((f) => [f.key, f.scope, f.exists]), [["user", "User", true], ["coder", "Project", false], ["coder-dot", "Project", false], ["local", "Local", false], ["auto:MEMORY.md", "Auto memory", true], ["auto:db.md", "Auto memory", true]]);
    assert.equal(l[0].text, "be brief\n");
    assert.equal(RUN.memoryCall(at, "POST", { key: "coder", text: "# Shop\n" }).status, 200);
    assert.equal(readFileSync(join(d, "CODER.md"), "utf8"), "# Shop\n", "made when saved");
    assert.equal(RUN.memoryCall(at, "POST", { key: "/etc/passwd", text: "x" }).status, 400, "only the listed files");
    symlinkSync(join(home, ".coder", "CODER.md"), join(d, "CODER.local.md"));
    assert.equal(RUN.memoryCall(at, "POST", { key: "local", text: "x" }).status, 409, "never through a link");
    assert.equal(readFileSync(join(home, ".coder", "CODER.md"), "utf8"), "be brief\n");
    assert.ok(RUN.LOCAL_PATHS.has("/memory") && PATHS.has("/memory") && PATHS.size === RUN.LOCAL_PATHS.size + 2 - 5, "the app's list still names the two removed pull request paths (/git/pr is back, 2026-12-10); the five peer paths are the runner's only (2026-12-14)");
  } finally { for (const x of [home, d, mem]) rmSync(x, { recursive: true, force: true }); }
});

test("LD2 /goal and /btw reach Coder's server for a local chat; a local turn's goal check updates the goal; /clear clears it", async () => {
  assert.ok(LOCAL_ALLOWED.has("btw") && LOCAL_ALLOWED.has("goal"));
  assert.match(PAGE, /local-save\|local-setup\|share\|archive\|title\|rename\|btw\|goal\|autocompact/);
  const m = new Map();
  const b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); } };
  const meta = { id: "local-g1", title: "t", turn: 1, goal: { condition: "tests pass", at: 1, turns: 0, tokens: 0, reason: "" } };
  let next = await saveLocalTurn(b, "u", meta, { events: [], goal: { state: "active", turns: 2, tokens: 10, reason: "two failing" } });
  assert.deepEqual([next.goal.turns, next.goal.reason], [2, "two failing"]);
  next = await saveLocalTurn(b, "u", next, { events: [], goal: { state: "met", turns: 1, tokens: 5, reason: "all green" } });
  assert.equal(next.goal, null); assert.equal(next.goalDone.state, "met");
  next = await saveLocalTurn(b, "u", { ...next, goal: { condition: "x", at: 1 } }, { events: [], cleared: true });
  assert.equal(next.goal, null);
});

// ── In the browser, the desktop bridge stubbed ─────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LOCAL_CMDS_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, "local-cmds-1203-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const BRIDGE = `(() => { window.__calls = []; let ev = [], last = null, q = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body]);
      if (o.path === '/turn') { last = o.body; ev = [{ type: 'user', text: o.body.shown || o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path === '/queue') { q.push(o.body); return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { const since = Number((/since=([0-9]+)/.exec(o.path) || [])[1]) || 0;
        if (window.__hold) { for (const x of q.splice(0)) ev.push({ type: 'user', text: x.text, queued: true, qid: x.qid }); return { status: 200, body: { running: true, events: ev.slice(since), next: ev.length } }; }
        for (const x of q.splice(0)) ev.push({ type: 'user', text: x.text, queued: true, qid: x.qid });
        ev.push({ type: 'done', text: 'Done here.' });
        return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length, result: { status: 'done', messages: [...(last.messages || []), { role: 'user', content: last.text }, ...ev.filter((x) => x.queued).map((x) => ({ role: 'user', content: x.text })), { role: 'assistant', content: 'ok' }], ...(last.goal ? { goal: { state: 'active', turns: 1, tokens: 9, reason: 'not yet' } } : {}) } } }; }
      if (o.path.startsWith('/checkpoints')) return { status: 200, body: { ok: true, checkpoints: window.__cps || [] } };
      if (o.path === '/memory' && o.method === 'GET') return { status: 200, body: { ok: true, files: [{ key: 'user', scope: 'User', label: '~/.coder/CODER.md', path: '/Users/ana/.coder/CODER.md', exists: true, text: 'Be brief.' }, { key: 'project', scope: 'Project', label: 'CODER.md', path: '/Users/ana/projects/shop/CODER.md', exists: false, text: '' }, { key: 'auto:MEMORY.md', scope: 'Auto memory', label: 'MEMORY.md', path: '/Users/ana/.coder/projects/-Users-ana-projects-shop/memory/MEMORY.md', exists: true, text: '- uses pnpm' }] } };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/projects/shop", mode: "default", turn: 2, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  let meta = { ...LOCALP };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop1";
      if (m === "POST" && u.pathname === P + "/local-save") { const b = JSON.parse(req.postData() || "{}"); if (b.cleared) meta = { ...meta, goal: null }; return j({ ok: true, project: meta }); }
      if (u.pathname === P + "/local-setup") { const tn = u.searchParams.get("slash") ? slashTurn(u.searchParams.get("slash"), { local: true }) : null; return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", ...(u.searchParams.has("loop") ? { loop: localLoop(u.searchParams.get("loop")) } : {}), ...(tn ? { turn: { label: tn.label, text: tn.text } } : {}) }); }
      if (u.pathname === P + "/btw" && m === "POST") return j({ ok: true, answer: "It was cart.js.", thread: [{ q: JSON.parse(req.postData()).question, a: "It was cart.js." }] });
      if (u.pathname === P + "/goal" && m === "POST") { const b = JSON.parse(req.postData() || "{}"); meta = { ...meta, goal: b.clear ? null : { condition: b.condition, at: Date.now(), turns: 0 } }; return j({ ok: true, project: meta, ...(b.clear ? { cleared: "x" } : {}) }); }
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] },
        [ "GET " + P ]: { project: meta, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total in cart.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }], queue: [] },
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
  await p.click('.gf-item[data-chat="local-shop1"]');
  await p.waitForSelector("#cdIn");
  return { p, errors, api };
}
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const turns = (p) => p.evaluate(() => window.__calls.filter((c) => c[2] === "/turn").map((c) => c[3]));
const idle = (p) => p.waitForFunction(() => !document.querySelector(".cd-stop"));

test("LD3 in the browser: /btw, /add-dir, /goal and /loop in a local chat", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await send(p, "/btw which file was it?");
    await p.waitForFunction(() => document.body.textContent.includes("It was cart.js."));
    assert.ok(api.some((x) => x[1] === "/api/coder/projects/local-shop1/btw"));
    await shot(p, "1-btw");
    await p.click("[data-btw-close]").catch(() => {});
    await send(p, "/add-dir /Users/ana/shared");
    // (2026-12-09, the owner: a folder not trusted yet asks "Trust this folder?" first.)
    await p.waitForSelector(".cd-sure-box .cd-sure-yes");
    assert.equal(await p.textContent(".cd-sure-box .cd-sure-title"), "Trust this folder?");
    await p.click(".cd-sure-box .cd-sure-yes");
    await p.waitForFunction(() => document.body.textContent.includes("Added /Users/ana/shared as a working directory"));
    await send(p, "/goal the cart tests pass");
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/turn"));
    const t1 = (await turns(p))[0];
    assert.equal(t1.text, "the cart tests pass");
    assert.deepEqual(t1.goal, { condition: "the cart tests pass" });
    assert.deepEqual(t1.rules.dirs, ["/Users/ana/shared"], "the working folder goes with the turn");
    await p.waitForSelector(".cd-goalbar");
    await shot(p, "2-goal");
    await idle(p);
    await send(p, "/goal clear");
    await p.waitForFunction(() => document.body.textContent.includes("Goal cleared"));
    await send(p, "/loop 1m check the build");
    await p.waitForFunction(() => window.__calls.filter((c) => c[2] === "/turn").length === 2);
    // (2026-12-07, local-cron-1207: the loop's turn comes from Coder's server and goes through cron_create, as the reference's.)
    assert.match((await turns(p))[1].text, /check the build/);
    assert.match((await turns(p))[1].text, /Call cron_create once with cron "\* \* \* \* \*"/);
    assert.equal((await turns(p))[1].shown, "/loop 1m check the build");
    await shot(p, "3-loop");
    await send(p, "/loop off");
    await p.waitForFunction(() => document.body.textContent.includes("No loop is running in this chat."));
    assert.equal((await p.textContent(".cd-thread")).includes("isn’t available in a local chat"), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LD4 in the browser: /memory is view only (2026-12-05): the auto memory switch and the Memory page, no file to edit; auto memory off goes with the turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await send(p, "/memory");
    await p.waitForSelector(".cd-pick-col button");
    const rows = await p.$$eval(".cd-pick-col button", (b) => b.map((x) => x.textContent));
    // (Before 2026-12-05 this listed the computer's files, "CLAUDE.md · new: made when you save", and opened one to edit.)
    assert.deepEqual(rows, ["Auto memory: onTurn it off", "Open the Memory pageYour instructions and this folder's memories, view only", "Never mind"]);
    assert.match(await p.textContent(".cd-sure-box"), /What Coder remembers is view only here\. To add, change or remove a memory, ask Coder in a chat\./);
    await shot(p, "4-memory");
    // The Memory page opens, on this folder's memories: plain text, nothing to press or type in, nothing saved.
    await p.click(".cd-pick-col button:nth-child(2)");
    await p.waitForSelector(".cd-memory [data-tab=auto]");
    assert.equal(await p.$(".cd-sure"), null, "the box closed");
    await p.click(".cd-memory [data-tab=auto]");
    await p.waitForSelector(".cd-memory [data-mem='mem:MEMORY.md']");
    await p.click(".cd-memory [data-mem='mem:MEMORY.md']");
    await p.waitForFunction(() => /Memory index/.test((document.querySelector(".cd-mem-pane h2") || {}).textContent || ""));
    // (This fake app has no writer, memedit-1216: the page's Edit is disabled; nothing to press or type in.)
    assert.equal(await p.$$eval(".cd-mem-pane button:not([disabled]), .cd-mem-pane textarea, .cd-mem-pane input, .cd-mem-pane select, .cd-mem-pane [contenteditable]", (xs) => xs.length), 0);
    assert.equal(await p.$$eval(".cd-memory textarea, .cd-sure textarea, .cd-memedit, .cd-memedit-in, #cdMemEdit", (xs) => xs.length), 0, "no box to edit a file in");
    assert.doesNotMatch(await p.textContent(".cd-memory"), /\bSave\b|made when you save/);
    await shot(p, "5-memory-page");
    assert.deepEqual(await p.evaluate(() => window.__calls.filter((c) => c[2] === "/memory" && c[1] !== "GET")), [], "nothing written through the runner");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#cdIn");
    await send(p, "/memory");
    await p.waitForSelector(".cd-pick-col button");
    await p.click(".cd-pick-col button:nth-child(1)");
    await p.waitForFunction(() => document.body.textContent.includes("Auto memory is now off"));
    await send(p, "hi");
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/turn"));
    assert.deepEqual((await turns(p))[0].prefs, { autoMemoryOff: true });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LD5 in the browser: a message typed while Coder works is queued to the turn; Rewind marks it No code restore; Esc twice opens Rewind; /resume after /clear", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => { window.__hold = true; window.__cps = [{ id: 1, text: "start the checkout", msg: 2, users: 1, changed: 1, code: true }]; });
    await send(p, "start the checkout");
    await p.waitForSelector(".cd-stop");
    await send(p, "also add tax");
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/queue"));
    await p.waitForFunction(() => document.querySelector(".cd-thread").textContent.includes("also add tax"));
    await p.evaluate(() => { window.__hold = false; });
    await idle(p);
    assert.equal((await turns(p)).length, 1, "read by the turn: not sent again");
    await p.focus("#cdIn"); await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
    
    await p.waitForSelector(".cd-pick-col button");
    const rows = await p.$$eval(".cd-pick-col button", (b) => b.map((x) => x.textContent));
    assert.deepEqual(rows, ["also add taxNo code restore", "start the checkout1 file changed", "Never mind"]);
    await shot(p, "6-rewind-queued");
    await p.click(".cd-pick-col button:nth-child(1)");
    await p.waitForFunction(() => document.querySelector(".cd-sure-title") && document.querySelector(".cd-sure-title").textContent.includes("Rewind to this message"));
    const choices = await p.$$eval(".cd-pick-col button", (b) => b.map((x) => x.textContent));
    assert.deepEqual(choices, ["Restore conversation", "Summarize from here", "Summarize up to here", "Never mind"], "no code choices");
    await p.click(".cd-sure-no");
    // Esc twice with text in the box clears it.
    await p.fill("#cdIn", "draft"); await p.focus("#cdIn"); await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
    assert.equal(await p.inputValue("#cdIn"), "");
    await send(p, "/clear");
    await p.waitForFunction(() => document.body.textContent.includes("Started a new conversation"));
    await p.evaluate(() => { window.__cps = []; });
    await send(p, "/rewind");
    await p.waitForSelector(".cd-pick-col button");
    const r2 = await p.$$eval(".cd-pick-col button", (b) => b.map((x) => x.textContent));
    assert.equal(r2[0], "/resume (previous session)The conversation from before /clear");
    await shot(p, "7-resume");
    await p.click(".cd-pick-col button:nth-child(1)");
    await p.waitForFunction(() => document.body.textContent.includes("Back to the conversation from before /clear"));
    await send(p, "go on");
    await p.waitForFunction(() => window.__calls.filter((c) => c[2] === "/turn").length === 2);
    const t2 = (await turns(p))[1];
    assert.ok(t2.messages.length >= 4, "the previous conversation is back");
    assert.equal(t2.cleared, undefined);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
