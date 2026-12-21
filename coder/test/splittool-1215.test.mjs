// OPEN ANOTHER CHAT IN SPLIT VIEW FROM A CHAT (the owner, 2026-12-15, "match Claude Code"; the reference app's desktop docs, "Ask
// Claude to open another session": "type "Open auth-fix in split view."", "You see an approval card first, except for sessions
// started from this one or when this session is in certain permission modes"). The tool open_in_split_view asks the page that
// follows the chat's turn: "list" (which chats, can split view open) before the card, "open" after it. Grok is scripted (no paid
// call); the page is faked here (deps.splitAck) and real in the browser test at the end. Screenshots: SPLITTOOL_SHOTS=<dir>.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { applyToolChoices, TOOL_ROWS, rowDefault, rowChoices } from "../container/coder-toolchoices.mjs";

const A = await import("../container/coder-agent.mjs");
const SP = await import("../container/coder-splitview.mjs");
const TS = await import("../container/coder-toolsearch.mjs");
const ROOT = "/work/shop";
const LOCAL = { folder: ROOT, platform: "darwin", os: "Darwin 24.0", shell: "/bin/zsh", git: true };
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const LOAD = call("tool_search", { query: "select:open_in_split_view", max_results: 5 }, "ts");
const SELF = { id: "local-me", title: "Cart page" };
const CHATS = [{ id: "local-a", title: "Auth fix" }, { id: "local-b", title: "Docs page" }, { id: "local-c", title: "Docs review" }, { id: "local-k", title: "Kid chat", from: "local-me" }];

/** A page that answers: `list` with these chats, `open` as told. Records each question. */
function fakePage({ chats = CHATS, why = "", openWhy = "", silent = false } = {}) {
  const asked = [], waiting = new Map();
  return {
    asked,
    emit: (e) => { if (e && e.type === "splitview") { asked.push(e); waiting.set(e.sid, e); } },
    ack: async (sid) => {
      const e = waiting.get(sid);
      if (silent || !e) return null;
      if (e.op === "list") return SP.splitAckValue({ ok: !why, why, self: SELF, chats });
      return SP.splitAckValue(openWhy ? { ok: false, why: openWhy } : { ok: true, title: (chats.find((x) => x.id === e.chat) || {}).title });
    },
  };
}
async function job(args, { mode = "default", choices = {}, answer = { choice: "yes" }, page = fakePage(), local = LOCAL, rules = null } = {}) {
  const events = [];
  let n = 0;
  const steps = [say("", [LOAD]), say("", [call("open_in_split_view", args, "c1")]), say("Done.")];
  const r = await A.runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async () => ({ code: 0, output: "ok\n" }),
    emit: (e) => { events.push(e); page.emit(e); },
    here: () => ROOT, root: ROOT, chatId: "local-me", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => answer,
    splitAck: page.ack,
  }, { text: "Open auth-fix in split view.", mode, messages: [], rules: rules || applyToolChoices({}, choices, { starting: true }), ...(local ? { local } : {}) });
  const res = events.find((e) => e.type === "result" && e.id === "c1");
  return { r, events, page, card: events.find((e) => e.type === "permission" && e.tool === "open_in_split_view"), res, opened: page.asked.filter((e) => e.op === "open").map((e) => e.chat) };
}

test("ST1 matching: by id, by title ignoring case and dashes, by part of it; several or none: nothing opens, the titles to choose from", () => {
  const m = (q) => SP.matchSplitChat(CHATS, q, SELF);
  assert.equal(m("auth-fix").chat.id, "local-a");
  assert.equal(m("AUTH FIX").chat.id, "local-a");
  assert.equal(m("auth").chat.id, "local-a");
  assert.equal(m("local-b").chat.id, "local-b");
  assert.equal(m("@\"Docs page (chat)\"").chat.id, "local-b", "an @ mention's form");
  assert.equal(m("docs page").chat.id, "local-b", "an exact title wins over a longer one that contains it");
  assert.equal(m("fix auth").chat.id, "local-a", "every word, in any order");
  let e = m("docs").error;
  assert.match(e, /^error: 2 chats match “docs”: “Docs page”, “Docs review”\. Nothing was opened\. Call again with the exact title/);
  e = m("billing").error;
  assert.match(e, /^error: no chat matches “billing”\. Nothing was opened\. The owner's other chats on this computer: “Auth fix”, “Docs page”, “Docs review”, “Kid chat”\./);
  assert.match(SP.matchSplitChat([], "x", SELF).error, /The owner has no other chats on this computer\./);
  assert.match(m("Cart page").error, /^error: “Cart page” is this chat\. Name another chat/);
  assert.match(m("local-me").error, /is this chat/);
  assert.match(m("  ").error, /^error: give chat/);
  assert.equal(m("kid").fromThis, true, "a chat started from this one");
  assert.equal(m("auth").fromThis, false);
});

test("ST2 Manual: the card asks \"Open <title> in split view?\" with the chat's own title; Yes opens it; No opens nothing", async () => {
  let j = await job({ chat: "auth-fix" });
  assert.equal(j.card.what, "Open Auth fix in split view?");
  assert.equal(j.card.why, "Your Permissions page says to ask before Coder uses Open in split view.", "the card as the browser test draws it");
  assert.deepEqual(j.page.asked.map((e) => e.op), ["list", "open"], "the page names the chat before the card, opens after");
  assert.deepEqual(j.opened, ["local-a"]);
  assert.match(j.res.output, /^ok: chat “Auth fix” is open in split view, beside this chat, and has the focus\. Nothing was sent to it\.$/);
  assert.equal(j.res.label, "Opened in split view: Auth fix");
  assert.ok(j.events.some((e) => e.type === "bash" && e.id === "c1" && e.tool === "splitview" && e.verb === "Opened in split view" && e.command === "Auth fix"));
  j = await job({ chat: "auth-fix" }, { answer: { choice: "no" } });
  assert.ok(j.card);
  assert.deepEqual(j.opened, [], "No: nothing opens");
});

test("ST3 Auto: no card (the Auto list's Always allow); Never on either list refuses before asking the page", async () => {
  let j = await job({ chat: "Docs page" }, { mode: "auto" });
  assert.equal(j.card, undefined);
  assert.deepEqual(j.opened, ["local-b"]);
  j = await job({ chat: "Docs page" }, { mode: "auto", choices: { "auto:opensplitview": "deny" } });
  assert.deepEqual(j.page.asked, [], "Never: the page is not even asked");
  assert.equal(j.card, undefined);
  j = await job({ chat: "Docs page" }, { choices: { opensplitview: "deny" } });
  assert.deepEqual(j.page.asked, []);
  j = await job({ chat: "Docs page" }, { choices: { opensplitview: "allow" } });
  assert.equal(j.card, undefined, "Manual's Always allow: no card");
  assert.deepEqual(j.opened, ["local-b"]);
});

test("ST4 a chat started from this one: no card in Manual or Auto, the card in Plan; Never still refuses", async () => {
  let j = await job({ chat: "kid" });
  assert.equal(j.card, undefined);
  assert.deepEqual(j.opened, ["local-k"]);
  j = await job({ chat: "kid" }, { mode: "plan" });
  assert.equal(j.card && j.card.what, "Open Kid chat in split view?");
  assert.equal(SP.splitSkipsCard({ mode: "plan", fromThis: true }), false);
  assert.equal(SP.splitSkipsCard({ mode: "default", fromThis: true }), true);
  assert.equal(SP.splitSkipsCard({ mode: "default", fromThis: false }), false);
  // (Never on the row still refuses it, as the reference app's deny rule does.)
  j = await job({ chat: "kid" }, { choices: { opensplitview: "deny" } });
  assert.deepEqual(j.page.asked, []);
  // Plan, another chat: the card too.
  j = await job({ chat: "auth" }, { mode: "plan" });
  assert.ok(j.card);
});

test("ST5 errors before any card: no match, several, narrow window, not the desktop app, no page; a refusal after the card", async () => {
  let j = await job({ chat: "docs" });
  assert.equal(j.card, undefined);
  assert.match(j.res.output, /^error: 2 chats match “docs”/);
  assert.deepEqual(j.opened, []);
  j = await job({ chat: "billing" });
  assert.match(j.res.output, /^error: no chat matches “billing”/);
  j = await job({ chat: "auth" }, { page: fakePage({ why: "narrow" }) });
  assert.equal(j.card, undefined);
  assert.match(j.res.output, /^Not opened: split view needs the desktop app's window to be at least 1000 pixels wide/);
  j = await job({ chat: "auth" }, { page: fakePage({ why: "noapp" }) });
  assert.match(j.res.output, /^Not opened: split view works only in Coder's desktop app on a computer/);
  j = await job({ chat: "auth" }, { page: fakePage({ silent: true }) });
  assert.match(j.res.output, /^Not opened: no Coder window answered/);
  j = await job({ chat: "auth" }, { page: fakePage({ openWhy: "narrow" }) });
  assert.ok(j.card);
  assert.match(j.res.output, /^Not opened: split view needs/, "the window was narrowed while the card waited");
  assert.equal(j.res.code, 1);
});

test("ST6 local chats only: not offered to a cloud chat, a helper is refused, and no card text says the reference app's names", async () => {
  const j = await job({ chat: "auth" }, { local: null });
  assert.deepEqual(j.page.asked, []);
  assert.equal(j.card, undefined);
  assert.equal(j.events.some((e) => e.type === "bash" && e.tool === "splitview"), false, "a cloud chat has no such tool (\"No such tool available\")");
  assert.equal(A.cloudGhOff("open_in_split_view", false), true);
  assert.equal(A.cloudGhOff("open_in_split_view", true), false);
  assert.equal(SP.splitAsker({ emit: () => {}, ack: async () => ({}), local: false }), null, "a helper or a cloud chat gets no asker");
  assert.match((await SP.splitFind(null, { chat: "x" })).error, /works only in a local chat's main conversation/);
  for (const t of [SP.OPEN_IN_SPLIT_VIEW_TOOL.function.description, ...Object.values(SP.SPLIT_WHY), SP.splitAskWhat("x")]) assert.doesNotMatch(t, /claude|anthropic/i);
});

test("ST7 the Permissions row: Ask in Manual, Always allow in Auto; held back until tool_search; the page's answer is cut to size", () => {
  const row = TOOL_ROWS.find((r) => r.id === "opensplitview");
  assert.ok(row);
  assert.deepEqual(row.rules, ["open_in_split_view"]);
  assert.equal(row.name, "Open in split view"); assert.equal(row.group, "Helpers");
  assert.equal(rowDefault(row, "manual"), "ask"); assert.equal(rowDefault(row, "auto"), "allow");
  assert.deepEqual(rowChoices(row, "manual"), ["allow", "ask", "deny"]); assert.deepEqual(rowChoices(row, "auto"), ["allow", "deny"]);
  const ap = applyToolChoices({}, {}, { starting: true });
  assert.ok(ap.toolChoices.ask.includes("open_in_split_view"));
  assert.ok(ap.forAuto.toolChoices.allow.includes("open_in_split_view"));
  assert.ok(TS.DEFERRED_TOOLS.includes("open_in_split_view"));
  assert.match(TS.SEARCH_HINTS.open_in_split_view, /split view/);
  assert.equal(A.RULE_ASK_WHAT.open_in_split_view({ chat: "auth-fix" }), "Open auth-fix in split view?");
  const v = SP.splitAckValue({ ok: true, why: "bogus", chats: Array.from({ length: 300 }, (_, i) => ({ id: "c" + i, title: "t\u0000" + "x".repeat(300) })), self: { id: "me", title: "Me" } });
  assert.equal(v.why, ""); assert.equal(v.chats.length, 200); assert.equal(v.chats[0].title.length, 240, "240 UTF-16 units: a title of 80 emoji whole (OC3, OC7)"); assert.doesNotMatch(v.chats[0].title, /\u0000/);
  assert.equal(SP.splitAckValue(null).ok, false);
  const src = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(choice === "splitview"\) \{/);
  assert.match(src, /splitAck: async \(sid, \{ ms = 5000 \} = \{\}\) => \{/);
  assert.match(readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8"), / coder-splitview\.mjs /);
});

// THE PAGE (the split view harness of splitview-1215.test.mjs): the runner's "splitview" step reaches the page that follows
// the chat's turn; it answers "list" with the chats on this computer, and "open" by opening that chat in the second pane.
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/app";
const SHOTS = process.env.SPLITTOOL_SHOTS || "";
// The desktop app faked in the window's own frame: one runner per chat; `window.__script[chat]` is the next turn's chunks, and
// a chunk with `wait` is held until the page answered that question (its /answer is recorded in window.__answers).
const BRIDGE = `(() => { if (window.top !== window) return; window.__calls = []; window.__answers = []; window.__script = {};
  const R = {}; const r = (c) => (R[c] = R[c] || { ev: [], chunks: [], at: 0, last: null, started: 0 });
  const mk = (xs) => xs.map((x) => Object.assign({ at: Date.now() }, x));
  const TURN = (c) => [[{ type: 'bash', id: c + '1', command: 'ls ' + c, desc: 'List' }], [{ type: 'result', id: c + '1', code: 0, output: 'a.js' }], [{ type: 'done', text: 'Answer in ' + c }]];
  const step = (c) => { const x = r(c); const ch = x.chunks[x.at]; if (!ch) return; if (ch.wait && !window.__answers.some((a) => a.pid === ch.wait)) return; if (ch.pid && !window.__answers.some((a) => a.pid === ch.pid)) return; x.at++; x.ev.push(...mk(ch.events || ch)); };
  window.__runner = (c) => { const x = r(c); return { running: !!x.last && x.at < x.chunks.length, events: x.ev.length }; };
  const desk = { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
    termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
    paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
    previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} };
  window.gofartherDesktop = { desk,
    scheduled: { list: async () => [], onRun: () => () => {}, ready: async () => true, onChanged: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'app', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => () => {},
    call: async (q) => { const path = q.path.split('?')[0], c = q.chat; window.__calls.push([q.method, path, c]); const x = r(c);
      if (path === '/answer') { window.__answers.push(q.body); return { status: 200, body: { ok: true } }; }
      if (path === '/turn') { x.last = q.body; x.at = 0; x.chunks = window.__script[c] || TURN(c); delete window.__script[c]; x.started = Date.now(); x.ev = x.ev.concat(mk([{ type: 'user', text: q.body.text }])); step(c); return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', files: [], add: 0, del: 0 } };
      if (path === '/state') { step(c); const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; const running = !!x.last && x.at < x.chunks.length;
        return { status: 200, body: { running, started: x.started, events: x.ev.slice(since), next: x.ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const PCHATS = [["local-a", "Cart page"], ["local-b", "Auth fix"], ["local-c", "Docs page"], ["local-o", "Other computer"]];
const proj = (id, title) => ({ id, name: "app", repo: "", title, base: "", branch: "", where: "local", kind: "folder", computer: "vm", computerId: id === "local-o" ? "f".repeat(32) : CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
async function site({ W = 1400, H = 820 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  await ctx.addInitScript(() => { try { localStorage.removeItem("gf_theme"); } catch (e) { /* none */ } });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      const one = /^\/api\/coder\/projects\/(local-[abco])(\/.*)?$/.exec(u.pathname);
      if (one) {
        const p = proj(one[1], PCHATS.find(([i]) => i === one[1])[1]);
        if (!one[2]) return j({ project: p, events: [{ type: "user", text: "Earlier question in " + p.title, at: Date.now() - 120000 }, { type: "done", text: "Earlier answer in " + p.title, at: Date.now() - 110000 }], messages: [], queue: [] });
        if (one[2] === "/local-save") return j({ ok: true, project: p });
        if (one[2] === "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        return j({ error: "lives on", local: true }, 409);
      }
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: PCHATS.map(([id, title], k) => ({ ...proj(id, title), at: Date.now() - k * 1000 })) },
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
  ctx.on("page", (pg) => pg.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === "local-a"; }, null, { timeout: 15000 });
  await p.waitForSelector("#cdIn");
  return { browser, p, errors };
}
const pane = (p) => p.frames().find((f) => /\/pane/.test(f.url()));
const paneShows = async (p) => { const f = pane(p); return f ? f.evaluate(() => { const S = window.CoderView && window.CoderView._state; return S && S.phase === "chat" && S.project ? S.project.id : ""; }).catch(() => "") : ""; };
async function shot(p, name) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, name) }); }
async function send(p, text) { await p.fill("#cdIn", text); await p.keyboard.press("Enter"); }
const answerOf = (p, sid) => p.waitForFunction((s) => window.__answers.find((a) => a.pid === s), sid, { timeout: 15000 }).then((h) => h.jsonValue());
const TURN = (opt = {}) => [
  [{ type: "splitview", sid: "s1list", op: "list" }],
  { wait: "s1list", events: [{ type: "permission", pid: "p1", id: "c1", tool: "open_in_split_view", what: "Open Auth fix in split view?", why: "Your Permissions page says to ask before Coder uses Open in split view." }] },
  { pid: "p1", events: [{ type: "bash", id: "c1", tool: "splitview", verb: "Opened in split view", command: "Auth fix" }, { type: "splitview", sid: "s2open", op: "open", chat: opt.chat || "local-b", title: "Auth fix" }] },
  { wait: "s2open", events: [{ type: "result", id: "c1", code: 0, output: "ok: chat “Auth fix” is open in split view, beside this chat, and has the focus. Nothing was sent to it.", label: "Opened in split view: Auth fix" }] },
  [{ type: "done", text: "Auth fix is open on the right." }],
];

test("ST-P1 page: \"list\" answers this computer's chats (not this one, not another computer's); the card; \"open\" opens the chat in split view", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await p.evaluate((t) => { window.__script["local-a"] = t; }, TURN());
    await send(p, "Open auth-fix in split view.");
    const list = await answerOf(p, "s1list");
    assert.equal(list.choice, "splitview");
    assert.equal(list.value.ok, true);
    assert.deepEqual(list.value.self, { id: "local-a", title: "Cart page" });
    assert.deepEqual(list.value.chats.map((x) => [x.id, x.title]), [["local-b", "Auth fix"], ["local-c", "Docs page"]]);
    assert.equal(await paneShows(p), "", "nothing on screen changes for list");
    const card = p.locator(".cd-perm.cd-pl.is-live");
    await card.waitFor({ timeout: 15000 });
    assert.match(await card.innerText(), /Open Auth fix in split view\?/);
    assert.doesNotMatch(await card.innerText(), /claude|anthropic/i);
    await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(p, "1-approval-card.png");
    await card.locator('[data-perm-choice="yes"]').click();
    const open = await answerOf(p, "s2open");
    assert.deepEqual(open.value, { ok: true, title: "Auth fix" });
    for (let i = 0; i < 150 && (await paneShows(p)) !== "local-b"; i++) await p.waitForTimeout(100);
    assert.equal(await paneShows(p), "local-b", "the second pane shows Auth fix");
    assert.equal(await p.evaluate(() => window.CoderView._state.project.id), "local-a", "this chat stays on the left");
    await p.locator(".cd-ai", { hasText: "Auth fix is open on the right." }).waitFor({ timeout: 15000 });
    await p.waitForTimeout(600);
    await shot(p, "2-result-split-view.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("ST-P2 page: a window narrower than 1000 pixels answers \"narrow\" and opens nothing; an old question is not answered", skip, async () => {
  const { browser, p, errors } = await site({ W: 900 });
  try {
    await p.evaluate(() => { window.__script["local-a"] = [[{ type: "splitview", sid: "s9list", op: "list" }], { wait: "s9list", events: [{ type: "splitview", sid: "s9open", op: "open", chat: "local-b" }] }, { wait: "s9open", events: [{ type: "splitview", sid: "s9old", op: "open", chat: "local-c", at: Date.now() - 60000 }] }, [{ type: "done", text: "Could not." }]]; });
    await send(p, "Open auth-fix in split view.");
    const list = await answerOf(p, "s9list");
    assert.deepEqual([list.value.ok, list.value.why], [false, "narrow"]);
    const open = await answerOf(p, "s9open");
    assert.deepEqual([open.value.ok, open.value.why], [false, "narrow"]);
    await p.locator(".cd-ai", { hasText: "Could not." }).waitFor({ timeout: 15000 });
    assert.equal(await p.evaluate(() => window.__answers.some((a) => a.pid === "s9old")), false, "a question older than 30 seconds is left alone");
    assert.equal(await paneShows(p), "");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
