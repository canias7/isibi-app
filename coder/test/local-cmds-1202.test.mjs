// LOCAL CHAT COMMANDS AND REWIND (2026-12-02): /clear, /compact, /context, /rewind (/checkpoint, /undo), /tasks, /workflows and
// /status in a local chat (they said "isn't available in a local chat yet"), and /rewind's checkpoints kept on the person's
// computer (container/local-checkpoints.mjs), as the reference app's checkpointing docs describe: only files the file tools
// changed, a later command's change to such a file undone too, links and hard links skipped, nothing committed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync, linkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { makeCheckpoints, trackPathOk, CHECKPOINTS_MAX } from "../container/local-checkpoints.mjs";
import { saveLocalTurn } from "../src/coder-local.mjs";

const require = createRequire(import.meta.url);
const { PATHS } = require("../desktop/local.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const tmp = (n) => mkdtempSync(join(tmpdir(), "lc1202-" + n + "-"));

test("LC1 checkpoints: a file tool's file goes back as it was, a new file is removed, a command-only file stays", () => {
  const root = tmp("root"), d = tmp("dir");
  try {
    writeFileSync(join(d, "a.txt"), "one\n");
    writeFileSync(join(d, "bash-only.txt"), "x\n");
    const cp = makeCheckpoints({ root, folder: d, chat: "local-a1" });
    const id1 = cp.begin({ text: "change a", msg: 0, users: 0 });
    cp.beforeEdit("a.txt"); writeFileSync(join(d, "a.txt"), "two\n");
    cp.beforeEdit("new/b.txt"); mkdirSync(join(d, "new")); writeFileSync(join(d, "new", "b.txt"), "b\n");
    writeFileSync(join(d, "bash-only.txt"), "y\n"); // (a command's change to a file no file tool touched)
    const id2 = cp.begin({ text: "again", msg: 2, users: 1 });
    writeFileSync(join(d, "a.txt"), "three\n"); // (a command's change to a tracked file: undone too)
    const l = cp.list();
    assert.deepEqual(l.map((x) => [x.id, x.text, x.changed, x.code]), [[id1, "change a", 2, true], [id2, "again", 1, true]]);
    const r2 = cp.restore(id2);
    assert.deepEqual(r2.restored, ["a.txt"]);
    assert.equal(readFileSync(join(d, "a.txt"), "utf8"), "two\n");
    const r1 = cp.restore(id1);
    assert.deepEqual(r1.restored.sort(), ["a.txt", "new/b.txt"]);
    assert.equal(readFileSync(join(d, "a.txt"), "utf8"), "one\n");
    assert.equal(existsSync(join(d, "new", "b.txt")), false, "made after the checkpoint: removed");
    assert.equal(readFileSync(join(d, "bash-only.txt"), "utf8"), "y\n", "not tracked: stays");
    assert.equal(cp.list()[0].code, false, "nothing left to restore");
    // Kept on disk: a new runner of the same chat reads them again ("saves checkpoints with the conversation").
    const again = makeCheckpoints({ root, folder: d, chat: "local-a1" });
    assert.equal(again.entries.length, 2);
    again.dropFrom(id2); assert.equal(again.entries.length, 1);
    again.compacted(); assert.equal(again.entries[0].msg, null);
    again.clear(); assert.equal(again.entries.length, 0);
  } finally { rmSync(root, { recursive: true, force: true }); rmSync(d, { recursive: true, force: true }); }
});

test("LC2 links and hard-linked files are skipped, as the reference app's; bad paths are never tracked", () => {
  const root = tmp("root"), d = tmp("dir");
  try {
    writeFileSync(join(d, "real.txt"), "r\n");
    writeFileSync(join(d, "h.txt"), "h1\n");
    const cp = makeCheckpoints({ root, folder: d, chat: "local-a2" });
    const id = cp.begin({ text: "x", msg: 0, users: 0 });
    cp.beforeEdit("h.txt"); writeFileSync(join(d, "h.txt"), "h2\n");
    cp.beforeEdit("l.txt"); symlinkSync(join(d, "real.txt"), join(d, "l.txt"));
    linkSync(join(d, "h.txt"), join(d, "h-twin.txt"));
    const r = cp.restore(id);
    assert.deepEqual(r.skipped.sort(), ["h.txt", "l.txt"]);
    assert.equal(readFileSync(join(d, "h.txt"), "utf8"), "h2\n", "kept as it is");
    // (Since 2026-12-22 a file outside the folder is followed by its full path, FC10: undo-memory-1222.test.mjs.)
    for (const bad of ["../x", "a/../../x", "a//b", "", "a\0b", "/a/../b"]) assert.equal(trackPathOk(bad), false, bad);
    for (const good of ["/etc/hosts", "C:/x/y", "a/b c"]) assert.equal(trackPathOk(good), true, good);
    assert.equal(cp.beforeEdit(""), false);
    assert.equal(CHECKPOINTS_MAX, 100, "the 100 most recent");
  } finally { rmSync(root, { recursive: true, force: true }); rmSync(d, { recursive: true, force: true }); }
});

test("LC3 a real local turn: the write tool's file is snapshotted before it changes, and /rewind restores it", async () => {
  const d = tmp("dir"), roots = [tmp("mem"), tmp("git"), tmp("bg")];
  const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  try {
    writeFileSync(join(d, "notes.txt"), "before\n");
    let n = 0;
    // (Read first: since 2026-12-14 write does not replace an existing file the chat never read.)
    const send = async () => (++n === 1 ? say("", [call("read", { path: "notes.txt" }, "r1")]) : n === 2 ? say("", [call("write", { path: "notes.txt", content: "after\n" }, "w1")]) : say("Done."));
    const r = await RUN.makeLocalRunner({ folder: d, send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], login: {}, env: { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
    const t = await r.call("POST", "/turn", { project: "local-lc3", text: "change notes", messages: [], mode: "bypassPermissions", allowBypass: false, cpUsers: 0, rules: { allow: ["Write", "Edit"] } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let i = 0; i < 300 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-lc3&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
    assert.ok(st && st.result, "the turn ended");
    assert.equal(readFileSync(join(d, "notes.txt"), "utf8"), "after\n", JSON.stringify(st.events.slice(-4)));
    const l = await r.call("GET", "/checkpoints?project=local-lc3");
    assert.equal(l.status, 200);
    assert.equal(l.body.checkpoints.length, 1);
    const c = l.body.checkpoints[0];
    assert.deepEqual([c.text, c.msg, c.users, c.changed, c.code], ["change notes", 0, 0, 1, true]);
    const back = await r.call("POST", "/rewind", { project: "local-lc3", id: c.id, code: true, chat: true });
    assert.equal(back.status, 200);
    assert.deepEqual(back.body.restored, ["notes.txt"]);
    assert.equal(readFileSync(join(d, "notes.txt"), "utf8"), "before\n");
    assert.equal((await r.call("GET", "/checkpoints?project=local-lc3")).body.checkpoints.length, 0, "Restore conversation drops it and later ones");
    // A /compact turn makes no checkpoint; a bad chat is refused.
    assert.equal((await r.call("POST", "/rewind", { project: "../x", clear: true })).status, 400);
    assert.equal((await r.call("POST", "/rewind", { project: "local-lc3", id: 99, code: true })).status, 404);
    r.close();
  } finally { for (const x of [d, ...roots]) rmSync(x, { recursive: true, force: true }); }
});

test("LC4 the paths: the desktop app and the runner allow /checkpoints and /rewind (still the same list)", () => {
  assert.ok(RUN.LOCAL_PATHS.has("/checkpoints") && RUN.LOCAL_PATHS.has("/rewind"));
  assert.ok(PATHS.has("/checkpoints") && PATHS.has("/rewind"));
  // (2026-12-05: the app's list still names the three removed pull request paths until its next build.)
  assert.equal(PATHS.size, RUN.LOCAL_PATHS.size + 2 - 5); // (/git/pr is the runner's again, 2026-12-10; /peerinfo and /peerin are the runner's only, asked by the app itself, never the page: 2026-12-11; so are /peerread, /peerrename and /peerstop, 2026-12-14)
  assert.match(AGENT, /if \(editsFile && checkpoints && typeof deps\.beforeEdit === "function"/, "snapshotted before the tool runs");
});

test("LC5 local-save: replace (Restore conversation) and the context for /context", async () => {
  const m = new Map();
  const b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); } };
  const meta = { id: "local-x1", title: "t", turn: 1 };
  m.set("coder/u/local-x1/events.json", JSON.stringify([{ type: "user", text: "a" }, { type: "user", text: "b" }]));
  let next = await saveLocalTurn(b, "u", meta, { events: [{ type: "note", text: "n" }], context: { window: 1000, used: 10 } });
  assert.equal(JSON.parse(m.get("coder/u/local-x1/events.json")).length, 3, "added");
  assert.deepEqual(next.context, { window: 1000, used: 10 });
  next = await saveLocalTurn(b, "u", next, { replace: true, events: [{ type: "user", text: "a" }], messages: [], context: null });
  assert.deepEqual(JSON.parse(m.get("coder/u/local-x1/events.json")), [{ type: "user", text: "a" }], "replaced");
  assert.equal(next.context, null);
  next = await saveLocalTurn(b, "u", next, { events: [] });
  assert.equal(next.context, null, "kept when not given");
});

test("LC6 the page: these commands run in a local chat; the rest still say so", () => {
  const cloud = /const LOCAL_CLOUD_CMDS = (\/.*\/i);/.exec(PAGE);
  const re = eval(cloud[1]);
  for (const c of ["/clear", "/reset", "/new", "/compact", "/compact keep the API", "/context", "/rewind", "/checkpoint", "/undo", "/tasks", "/bashes", "/workflows", "/status"]) assert.equal(re.test(c), false, c);
  for (const c of ["/btw hi", "/memory", "/add-dir x", "/goal x", "/loop 5m x", "/proactive"]) assert.equal(re.test(c), false, c);
  // (Merged 2026-12-04: both left the list the same day, so none is left in it.)
  assert.equal(re.test("/autocompact 200k"), false, "/autocompact works in a local chat (2026-12-04)");
  assert.equal(re.test("/effort ultra" + "code"), false, "removed 2026-12-04: Grok has no such effort");
  assert.equal(re.test("/scheduled"), false, "/scheduled opens the Schedule page (2026-12-04)");
  assert.equal(re.test("/autofix-pr"), false, "/autofix-pr is gone (2026-12-04)");
  const here = eval(/const LOCAL_HERE_CMDS = (\/.*\/i);/.exec(PAGE)[1]);
  for (const c of ["/clear", "/compact", "/context", "/rewind", "/undo", "/status", "/tasks"]) assert.ok(here.test(c), c);
  assert.match(PAGE, /return localSend\(t, \{ compact: t\.replace\(\/\^\\\/compact\\s\*\/i, ''\)\.trim\(\) \}\)/);
  // (2026-12-13: whether the chat was cleared is taken when the send begins, `cleared0`, as the conversation is.)
  assert.match(PAGE, /const convo0 = S\.localMsgs \|\| \[\], sum0 = S\.localSum, cleared0 = S\.localCleared === p\.id;/);
  assert.match(PAGE, /\.\.\.\(cmp !== null \? \{ compact: \{ focus: cmp \} \} : \{\}\), \.\.\.\(cleared0 \? \{ cleared: true \} : \{\}\)/);
  // The docs' rewind choices, by their names.
  for (const w of ["Restore code and conversation", "Restore conversation", "Restore code", "Summarize from here", "Summarize up to here"]) assert.ok(PAGE.includes("'" + w + "'"), w);
  // No product names in what a person sees.
  const added = PAGE.slice(PAGE.indexOf("const LOCAL_CLEARED_NOTE"), PAGE.indexOf("async function localSend("));
  assert.equal(/Claude|Anthropic/.test(added), false);
});

// ── In the browser, the desktop bridge stubbed (as local-fixes-1203's) ─────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LOCAL_CMDS_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, "local-cmds-1202-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const CTX = { model: "grok-4.7", window: 256000, used: 41000, free: 199000, buffer: 16000, parts: [{ name: "System prompt", tokens: 9000 }, { name: "System tools", tokens: 14000 }, { name: "Messages", tokens: 18000 }] };
const BRIDGE = `(() => { window.__calls = []; let ev = [], last = null;
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body]);
      if (o.path === '/turn') { last = o.body; ev = [{ type: 'user', text: o.body.shown || o.body.text, ...(o.body.compact ? { compact: true } : {}) }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { const c = last && last.compact; ev.push(c ? { type: 'note', text: 'Compacted: the conversation so far is now a summary for Coder.' } : { type: 'done', text: 'Done here.' });
        return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: c ? [{ role: 'user', content: 'SUMMARY' }] : [...(last.messages || []), { role: 'user', content: last.text }, { role: 'assistant', content: 'ok' }], context: ${JSON.stringify(CTX)}, ...(c ? { compact: { done: true, from: 0, to: 1 } } : {}) } } }; }
      if (o.path.startsWith('/checkpoints')) return { status: 200, body: { ok: true, checkpoints: [{ id: 1, text: 'Fix the cart', msg: 0, users: 0, changed: 2, code: true }, { id: 2, text: 'Add a test for the total', msg: 2, users: 1, changed: 0, code: false }] } };
      if (o.path === '/rewind') return { status: 200, body: { ok: true, restored: o.body.code ? ['cart.js', 'cart.test.js'] : [], skipped: [] } };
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
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); if ("context" in b) meta = { ...meta, context: b.context }; return j({ ok: true, project: meta }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] },
        "GET /api/coder/projects/local-shop1": { project: meta, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total in cart.js." }, { type: "user", text: "Add a test for the total" }, { type: "done", text: "Added cart.test.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }, { role: "user", content: "Add a test for the total" }, { role: "assistant", content: "Added." }], queue: [] },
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
const calls = (p) => p.evaluate(() => window.__calls);

test("LC8 in the browser: /context, /compact, /context again, /status and /clear in a local chat", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await send(p, "/context");
    await p.waitForFunction(() => document.body.textContent.includes("No context usage yet"));
    await send(p, "/compact keep the cart work");
    await p.waitForFunction(() => document.body.textContent.includes("Compacted: the conversation so far"));
    const turn = (await calls(p)).find((c) => c[2] === "/turn")[3];
    assert.deepEqual(turn.compact, { focus: "keep the cart work" });
    assert.equal(turn.cpUsers, 2);
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/rewind" && c[3] && c[3].compacted === true));
    await shot(p, "1-compact");
    // (/context shows the numbers of Coder's last answer, which the page has once that turn's save has been answered. Typed
    // before that, it rightly says "No context usage yet", which is what a slow machine got here; so it is asked again until
    // the numbers are there.)
    for (let i = 0; i < 20; i++) {
      await send(p, "/context");
      if (await p.waitForFunction(() => document.body.textContent.includes("Context Usage"), null, { timeout: 1500 }).then(() => true, () => false)) break;
    }
    await p.waitForFunction(() => document.body.textContent.includes("Context Usage"));
    await shot(p, "2-context");
    await send(p, "/status");
    await p.waitForFunction(() => document.body.textContent.includes("Folder: Ana’s MacBook: /Users/ana/projects/shop"));
    await send(p, "/clear");
    await p.waitForFunction(() => document.body.textContent.includes("Started a new conversation with empty context"));
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/rewind" && c[3] && c[3].clear === true));
    const save = JSON.parse(api.filter((x) => x[1].endsWith("/local-save")).pop()[2]);
    assert.deepEqual([save.messages, save.context], [[], null]);
    await shot(p, "3-clear");
    await send(p, "hello again");
    await p.waitForFunction(() => window.__calls.filter((c) => c[2] === "/turn").length === 2);
    const t2 = (await calls(p)).filter((c) => c[2] === "/turn")[1][3];
    assert.deepEqual([t2.cleared, t2.messages], [true, []], "the next turn starts empty and runs the clear hooks");
    assert.equal((await p.textContent(".cd-thread")).includes("isn’t available in a local chat"), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LC9 in the browser: /rewind lists the checkpoints, then Restore code and conversation", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await send(p, "/rewind");
    await p.waitForSelector(".cd-pick-col button");
    const rows = await p.$$eval(".cd-pick-col button", (b) => b.map((x) => x.textContent));
    assert.deepEqual(rows, ["Add a test for the totalNo code changes", "Fix the cart2 files changed", "Never mind"]);
    await shot(p, "4-rewind-list");
    await p.click(".cd-pick-col button:nth-child(2)");
    await p.waitForFunction(() => document.querySelector(".cd-sure-title") && document.querySelector(".cd-sure-title").textContent.includes("Rewind to this message"));
    const choices = await p.$$eval(".cd-pick-col button", (b) => b.map((x) => x.textContent));
    assert.deepEqual(choices, ["Restore code and conversation", "Restore conversation", "Restore code", "Summarize from here", "Never mind"]);
    await shot(p, "5-rewind-choices");
    await p.click(".cd-pick-col button:nth-child(1)");
    await p.waitForFunction(() => document.body.textContent.includes("Restored the code: 2 files"));
    const rw = (await calls(p)).find((c) => c[2] === "/rewind")[3];
    assert.deepEqual([rw.id, rw.code, rw.chat], [1, true, true]);
    assert.equal(await p.inputValue("#cdIn"), "Fix the cart", "the message comes back to the box");
    const save = JSON.parse(api.filter((x) => x[1].endsWith("/local-save")).pop()[2]);
    assert.deepEqual([save.replace, save.events.length, save.messages], [true, 0, []]);
    assert.equal((await p.textContent(".cd-thread")).includes("Added cart.test.js."), false);
    await shot(p, "6-rewound");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LC10 in the browser: Rewind's Summarize up to here summarizes only the part before, keeping the rest", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await send(p, "/undo");
    await p.waitForSelector(".cd-pick-col button");
    await p.click(".cd-pick-col button:nth-child(1)");
    await p.waitForFunction(() => document.querySelector(".cd-sure-title") && document.querySelector(".cd-sure-title").textContent.includes("Rewind to this message"));
    const choices = await p.$$eval(".cd-pick-col button", (b) => b.map((x) => x.textContent));
    assert.deepEqual(choices, ["Restore conversation", "Summarize from here", "Summarize up to here", "Never mind"], "no code choices: nothing to revert");
    await p.click(".cd-pick-col button:nth-child(3)");
    await p.waitForSelector(".cd-sure-in"); await p.fill(".cd-sure-in", "the cart fix"); await p.click(".cd-sure-yes");
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/turn"));
    const t = (await calls(p)).find((c) => c[2] === "/turn")[3];
    assert.deepEqual([t.compact, t.messages.length], [{ focus: "the cart fix" }, 2], "only the part before is summarized");
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/rewind" && c[3] && c[3].compacted === true));
    await p.waitForFunction(() => document.querySelector("#cdIn") && !document.querySelector(".cd-stop"));
    await new Promise((r) => setTimeout(r, 300));
    await send(p, "go on");
    await p.waitForFunction(() => window.__calls.filter((c) => c[2] === "/turn").length === 2);
    const t2 = (await calls(p)).filter((c) => c[2] === "/turn")[1][3];
    assert.deepEqual(t2.messages.map((m) => m.content), ["SUMMARY", "Add a test for the total", "Added."], "the summary, then the later messages as they were");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LC7 /compact in a local chat: a turn of its own on this computer that makes the summary, and no checkpoint", async () => {
  const d = tmp("dir"), roots = [tmp("mem"), tmp("git"), tmp("bg")];
  try {
    const send = async () => ({ message: { role: "assistant", content: "<summary>We changed notes.txt.</summary>" }, usage: { in: 1, out: 1 } });
    const r = await RUN.makeLocalRunner({ folder: d, send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], login: {}, env: { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
    const messages = [{ role: "user", content: "one" }, { role: "assistant", content: "ok" }, { role: "user", content: "two" }, { role: "assistant", content: "ok" }];
    const t = await r.call("POST", "/turn", { project: "local-lc7", text: "/compact keep notes", compact: { focus: "keep notes" }, messages, mode: "default", cpUsers: 2, rules: { allow: [] } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let i = 0; i < 300 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-lc7&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
    assert.ok(st && st.result);
    assert.equal(st.result.compact && st.result.compact.done, true, JSON.stringify(st.events.slice(-3)));
    assert.ok(st.result.messages.length < messages.length + 1, "the summary in place of the conversation");
    assert.equal((await r.call("GET", "/checkpoints?project=local-lc7")).body.checkpoints.length, 0);
    r.close();
  } finally { for (const x of [d, ...roots]) rmSync(x, { recursive: true, force: true }); }
});
