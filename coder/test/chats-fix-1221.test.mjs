// THE OTHER-CHAT TOOLS' FINDINGS FIXED (2026-12-21; the owner asked for every problem the "Other chats" tests found to be
// fixed): OC1 a private chat listed and read by the owner's other chats; OC2 an archived chat whose runner still runs listed and
// read; OC3 a title over 80 characters not reachable by name; OC4 a name a running and a not-running chat share picking the
// running one; OC6 Interrupt hooks never running in a local chat; OC7 rename_peer_chat counting UTF-16 units. The end-to-end
// checks are chats-limits-1221.test.mjs (chats-ai-live.mjs with its scripted model, the desktop app's real runners); these are
// the parts one by one, and the page's own answers in a real browser (OC1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import * as M from "../container/coder-chatmsg.mjs";
import * as A from "../container/coder-agents.mjs";
import * as SV from "../container/server.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
// (Playwright finds its browser under the real home's cache: kept before HOME moves, as in speed-1214.test.mjs.)
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.HOME && existsSync(join(process.env.HOME, ".cache", "ms-playwright"))) process.env.PLAYWRIGHT_BROWSERS_PATH = join(process.env.HOME, ".cache", "ms-playwright");
process.env.HOME = mkdtempSync(join(tmpdir(), "chatsfix-"));
const kit = (chats, extra = {}) => {
  const said = [], emitted = [];
  return { said, emitted, k: { emit: (e) => emitted.push(e), reply: (t) => said.push(t), budget: A.subagentBudget({ atOnce: 2, total: 9 }), agents: new Map(), runs: new Map(), customAgents: async () => [], chats, ...extra } };
};
const peerOf = (from, turns = new Map()) => async (op, args) => {
  if (op === "list") return [...SV.CHAT_META.keys()].filter((c) => c !== from).map((c) => ({ chat: c, name: SV.CHAT_META.get(c).name, busy: !!(turns.get(c) && turns.get(c).running) }));
  if (op === "read") return SV.chatReadOf(args.to, turns.get(args.to) || null);
  if (op === "rename") return SV.chatRenamedBy(args.to, args);
  if (op === "stop") return SV.chatStoppedBy(args.to, turns.get(args.to) || null, { ...args, from });
  if (op === "deliver") return SV.chatArrived(args.to, turns.get(args.to) || null, { ...args, from });
  return null;
};
const run = async (chats, name, args) => { const x = kit(chats); await A.agentToolCall({ id: "o", name, args }, x.k); return x; };
const LONG = "Long title " + "x".repeat(89); // 100 characters

test("OC3 a chat whose title is over 80 characters is reached by its whole title (read, rename, stop, send_message), running or not", async () => {
  SV.CHAT_META.clear(); SV.CHAT_INBOXES.clear();
  SV.CHAT_META.set("chat-alpha", { name: "Alpha" }); SV.CHAT_META.set("chat-longone", { name: LONG });
  SV.setChatPeer(peerOf("chat-alpha"));
  try {
    const page = [{ id: "local-longidle", title: "Idle " + "y".repeat(110) }]; // 115 characters, not running
    const chats = SV.chatTools("chat-alpha", null, { known: page });
    let x = await run(chats, "read_chat", { to: LONG });
    assert.match(x.said[0], /^Chat “Long title x{89}” \[ref [0-9a-f]{6}\] · idle/);
    x = await run(chats, "stop_chat", { to: LONG });
    assert.match(x.said[0], /is idle: it has no turn running/);
    x = await run(chats, "rename_peer_chat", { to: page[0].title, title: "Short" });
    assert.match(x.said[0], /^ok: chat “Idle y{110}” is now named “Short”/);
    x = await run(chats, "send_message", { to: LONG + " [ref " + M.chatRef("chat-longone") + "]", message: "hi" });
    assert.match(x.said[0], /^Delivered to chat “Long title x{89}”/);
    assert.equal(M.TO_UNITS >= 120 * 2 + 13, true, "room for 120 two-unit characters and \" [ref abcdef]\"");
  } finally { SV.setChatPeer(null); }
});

test("OC4 a name a running chat and a chat not running share is two chats: refused with their refs; by ref each is reached", async () => {
  SV.CHAT_META.clear(); SV.CHAT_INBOXES.clear();
  SV.CHAT_META.set("chat-alpha", { name: "Alpha" }); SV.CHAT_META.set("chat-beta", { name: "Notes" });
  SV.setChatPeer(peerOf("chat-alpha"));
  try {
    const chats = SV.chatTools("chat-alpha", null, { known: [{ id: "local-oldnotes", title: "Notes" }] });
    for (const name of ["read_chat", "stop_chat", "rename_peer_chat", "send_message"]) {
      const x = await run(chats, name, { to: "notes", title: "Z", message: "hi" });
      assert.match(x.said[0], /2 chats are named notes; use one's ref from list_agents as to \(chat:<ref>\)/, name);
    }
    let x = await run(chats, "read_chat", { to: "chat:" + M.chatRef("chat-beta") });
    assert.match(x.said[0], /^Chat “Notes” \[ref [0-9a-f]{6}\] · idle/);
    x = await run(chats, "stop_chat", { to: "chat:" + M.chatRef("local-oldnotes") });
    assert.match(x.said[0], /is not running on this computer/);
    // (A name only a running chat has: still found, as before.)
    x = await run(chats, "read_chat", { to: "Alpha" });
    assert.match(x.said[0], /no chat on this computer is called Alpha/, "this chat itself is never one of them");
    // (No page follows the turn: asked once, then not again in that turn, so each call by name doesn't wait 5 s.)
    const t = { running: true, events: [] };
    const quiet = SV.chatTools("chat-alpha", t);
    const t0 = Date.now();
    for (let i = 0; i < 3; i++) assert.match((await run(quiet, "read_chat", { to: "Notes" })).said[0], /^Chat “Notes”/);
    assert.equal(t.events.filter((e) => e.type === "chatpeer" && e.op === "list").length, 1, "the page asked once");
    assert.ok(Date.now() - t0 < 9000, "about one wait, not three: " + (Date.now() - t0) + " ms");
    const u = M.resolveChat([{ chat: "a", ref: "aaaaaa", name: "X" }], "chat:aaaaaa");
    assert.equal(u.byRef, true);
    assert.equal(M.resolveChat([{ chat: "a", ref: "aaaaaa", name: "X" }], "x").byRef, undefined);
  } finally { SV.setChatPeer(null); }
});

test("OC7 rename_peer_chat counts characters, not UTF-16 units: 41 emoji taken, 81 characters of any kind refused; the runner, the page and the Worker agree", async () => {
  assert.equal(M.titleChars("🚀".repeat(41)), 41);
  assert.equal(M.titleChars("é"), 1);
  assert.equal(M.TITLE_MAX, 80);
  SV.CHAT_META.clear(); SV.CHAT_INBOXES.clear();
  SV.CHAT_META.set("chat-alpha", { name: "Alpha" }); SV.CHAT_META.set("chat-beta", { name: "Beta" });
  SV.setChatPeer(peerOf("chat-alpha"));
  try {
    const chats = SV.chatTools("chat-alpha", null, { known: [] });
    let x = await run(chats, "rename_peer_chat", { to: "Beta", title: "🚀".repeat(41) });
    assert.match(x.said[0], /is now named “(🚀){41}”/);
    assert.equal(SV.CHAT_META.get("chat-beta").name, "🚀".repeat(41));
    x = await run(chats, "rename_peer_chat", { to: "🚀".repeat(41), title: "🚀".repeat(80) });
    assert.match(x.said[0], /is now named “(🚀){80}”/, "80 emoji: 80 characters");
    x = await run(chats, "read_chat", { to: "🚀".repeat(80) });
    assert.match(x.said[0], /^Chat “(🚀){80}”/, "and reached by that name");
    x = await run(chats, "rename_peer_chat", { to: "🚀".repeat(80), title: "🚀".repeat(81) });
    assert.match(x.said[0], /title of 1 to 80 characters/);
    x = await run(chats, "rename_peer_chat", { to: "🚀".repeat(80), title: "x".repeat(81) });
    assert.match(x.said[0], /title of 1 to 80 characters/);
  } finally { SV.setChatPeer(null); }
  assert.equal(SV.chatRenamedBy("chat-gamma", { title: "😀".repeat(80) }).ok, true);
  assert.equal(SV.chatRenamedBy("chat-gamma", { title: "😀".repeat(81) }).ok, false);
  assert.equal(SV.chatNameFrom("", { chatTitle: "😀".repeat(80) }), "😀".repeat(80), "a name of 80 emoji kept whole");
  assert.equal(M.chatAskValue({ ok: true, chats: [{ id: "local-e", title: "😀".repeat(80) }] }).chats[0].title, "😀".repeat(80));
  // The Worker's rename and the page's save of a title, both by characters.
  assert.match(read("src/coder-routes.mjs"), /if \(!title \|\| \[\.\.\.title\]\.length > 80\) return json\(\{ error: "a chat's name is 1 to 80 characters" \}, 400\);/);
  const page = read("public/coder.js");
  assert.match(page, /const t = \[\.\.\.String\(v \|\| ''\)\.replace\(\/\\s\+\/g, ' '\)\.trim\(\)\]\.slice\(0, 80\)\.join\(''\);/);
  assert.match(read("desktop/local.js"), /name: String\(x\.name \|\| ""\)\.slice\(0, 240\)/);
});

test("OC6 an Interrupt hook is started as one that runs after the stop; Coder's machine neither ends it nor empties its request away", async () => {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const H = await import("../container/coder-hooks.mjs");
  const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  let stop = false, n = 0;
  const execs = [];
  const steps = [say("", [call("bash", { command: "npm test", description: "Test" }, "b1")]), say("never")];
  const waits = [];
  const r = await runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async (x) => { execs.push(x); const mark = /<<coder-hook-stderr-[a-z0-9]+>>/.exec(String(x.command)); if (mark && x.hook) return { code: 0, output: "\n" + mark[0] + "\n" }; if (/coder-tools\.mjs/.test(String(x.command)) || x.envReset) return { code: 0, output: "" }; stop = true; return { code: 0, output: "ok\n" }; },
    emit: () => {}, here: () => "/work/shop", root: "/work/shop", chatId: "shop-i1", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async () => ({ choice: "yes" }), stopped: () => stop, stopInfo: () => ({ source: "session", reason: "stop", via: "client" }),
    interrupting: (p, ms) => waits.push({ p, ms }),
  }, { text: "go", mode: "auto", messages: [], hooks: H.hooksFrom({ hooks: { Interrupt: [{ hooks: [{ type: "command", command: "log.sh" }] }], UserPromptSubmit: [{ hooks: [{ type: "command", command: "ups.sh" }] }] } }, "settings").list });
  await Promise.all(waits.map((w) => w.p));
  assert.equal(r.status, "stopped");
  const hooks = execs.filter((x) => x.hook === true);
  const intr = hooks.find((x) => JSON.parse(x.payload).hook_event_name === "Interrupt");
  assert.ok(intr, "the Interrupt hook ran");
  assert.equal(intr.afterStop, true);
  const input = JSON.parse(intr.payload);
  assert.deepEqual([input.hook_event_name, input.source, input.reason, input.via, input.session_id], ["Interrupt", "session", "stop", "client", "shop-i1"]);
  assert.deepEqual([typeof input.cwd, input.permission_mode], ["string", "auto"], "Claude Code's common fields");
  assert.equal(hooks.filter((x) => JSON.parse(x.payload).hook_event_name !== "Interrupt").every((x) => !x.afterStop), true, "no other hook is");
  const server = read("container/server.mjs");
  assert.match(server, /const onStart = \(pid\) => \{ if \(afterStop && hook\) return; leader = pid; if \(!fgStarted\(t, pid, \{ mark \}\) && cutW\) cutW\.started\(pid\); \};/, "the Stop that came does not end it");
  assert.match(server, /const reqDir = afterStop && hook \? bgDir \+ "-interrupt" : bgDir;/, "its request is kept apart from the folder the turn's end empties");
});

test("OC2 the desktop app keeps archived chats out of the other chats' reach; the page tells it, when archiving and when starting one", () => {
  const { makeLocal } = createRequire(import.meta.url)("../desktop/local.js");
  const local = makeLocal({ server: "http://127.0.0.1:9", script: "/nope.mjs", folders: { isTrusted: () => true }, installFile: join(process.env.HOME, "install.json"), fetchFn: async () => new Response("{}") });
  assert.equal(typeof local.archived, "function");
  assert.equal(local.archived("local-abc", true), true);
  assert.equal(local.archived("../x", true), false, "only a chat's id");
  const src = read("desktop/local.js");
  assert.match(src, /const reachable = \(chat\) => !isPrivate\(chat\) && !archivedChats\.has\(chat\);/);
  assert.equal((src.match(/!reachable\(to\)/g) || []).length, 2, "deliver, and read, rename and stop");
  assert.match(src, /\.filter\(\(c\) => c !== from && reachable\(c\)\)/, "list");
  assert.match(read("desktop/main.js"), /ipcMain\.handle\("local:archived", allowed\(\(o\) => \{ const chat = String\(\(o && o\.chat\) \|\| ""\), yes = !!\(o && o\.archived\); try \{ loc\(\)\.archived\(chat, yes\); \}/);
  assert.match(read("desktop/preload.js"), /\.\.\.\(o && typeof o\.archived === "boolean" \? \{ archived: o\.archived \} : \{\}\)/);
  const page = read("public/coder.js");
  assert.match(page, /DESKTOP_LOCAL\.start\(\{ chat: p\.id, folder: p\.folder, \.\.\.a, archived: !!p\.archived,/);
  assert.match(page, /DESKTOP_LOCAL\.archived\(\{ chat: id, archived: !!archived \}\)/, "archiving tells the app (as before)");
});

test("O4 open_in_split_view from Auto to a chat in Bypass asks with a card, as Claude Code; Auto to any other chat, and Manual's own rules, as before", async () => {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const SP = await import("../container/coder-splitview.mjs");
  const { applyToolChoices } = await import("../container/coder-toolchoices.mjs");
  assert.equal(SP.splitBypassAsks({ mode: "auto", other: "bypassPermissions" }), true);
  assert.equal(SP.splitBypassAsks({ mode: "auto", other: "" }), false);
  assert.equal(SP.splitBypassAsks({ mode: "default", other: "bypassPermissions" }), false, "Manual asks by its row anyway");
  assert.equal(SP.splitBypassAsks({ mode: "bypassPermissions", other: "bypassPermissions" }), false);
  assert.deepEqual(SP.splitAckValue({ ok: true, chats: [{ id: "local-b", title: "B", mode: "bypassPermissions" }, { id: "local-c", title: "C", mode: "auto" }] }).chats, [{ id: "local-b", title: "B", mode: "bypassPermissions" }, { id: "local-c", title: "C" }]);
  const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  const chats = [{ id: "local-b", title: "Bypass chat", mode: "bypassPermissions" }, { id: "local-c", title: "Plain chat" }, { id: "local-k", title: "Kid chat", from: "local-me", mode: "bypassPermissions" }];
  const job = async (chat, mode, answer = "no") => {
    const events = [], asked = []; let n = 0;
    const steps = [say("", [call("tool_search", { query: "select:open_in_split_view", max_results: 5 }, "ts")]), say("", [call("open_in_split_view", { chat }, "c1")]), say("Done.")];
    const waiting = new Map();
    await runCoder({
      send: async () => steps[Math.min(n++, steps.length - 1)], exec: async () => ({ code: 0, output: "ok\n" }),
      emit: (e) => { events.push(e); if (e.type === "splitview") waiting.set(e.sid, e); },
      here: () => "/work/shop", root: "/work/shop", chatId: "local-me", where: (q) => (q.startsWith("/") ? q : "/work/shop/" + q),
      ask: async (card) => { asked.push(card); return { choice: answer }; },
      splitAck: async (sid) => { const e = waiting.get(sid); return !e ? null : SP.splitAckValue(e.op === "list" ? { ok: true, self: { id: "local-me", title: "Me" }, chats } : { ok: true, title: chat }); },
    }, { text: "open it", mode, messages: [], rules: applyToolChoices({}, {}, { starting: true }), local: { folder: "/work/shop", platform: "darwin", os: "Darwin 24.0", shell: "/bin/zsh", git: true } });
    return { events, cards: events.filter((e) => e.type === "permission" && e.tool === "open_in_split_view"), opened: [...waiting.values()].filter((e) => e.op === "open").map((e) => e.chat) };
  };
  let r = await job("Bypass chat", "auto");
  assert.equal(r.cards.length, 1, "Auto, the other chat in Bypass: a card");
  assert.equal(r.cards[0].what, "Open Bypass chat in split view?");
  assert.equal(r.cards[0].why, SP.SPLIT_BYPASS_WHY);
  assert.deepEqual(r.opened, [], "No: not opened");
  r = await job("Bypass chat", "auto", "yes");
  assert.deepEqual(r.opened, ["local-b"], "Yes: opened");
  r = await job("Kid chat", "auto");
  assert.equal(r.cards.length, 1, "even a chat started from this one, when it is in Bypass");
  r = await job("Plain chat", "auto");
  assert.deepEqual([r.cards.length, r.opened], [0, ["local-c"]], "Auto to a chat not in Bypass: no card (O1 kept)");
  r = await job("Plain chat", "default", "yes");
  assert.equal(r.cards.length, 1, "Manual asks as before");
  assert.match(read("public/coder.js"), /\.\.\.\(x\.mode \? \{ mode: String\(x\.mode\)\.slice\(0, 40\) \} : \{\}\) \}\)\);/, "the page gives each chat's mode; the runner keeps only Bypass");
});

test("O3 read_chat, stop_chat, rename_peer_chat and open_in_split_view refuse an unknown parameter, a missing one and a wrong type in grep's words, before any card; their own checks are unchanged", async () => {
  const I = await import("../container/coder-inputs.mjs");
  const S = await import("../container/coder-search.mjs");
  const chk = (n, a) => I.inputCheckFor(n)(a);
  assert.equal(chk("read_chat", { to: "Docs", limit: 3 }).error, "error: InputValidationError: read_chat failed due to the following issue:\nAn unexpected parameter `limit` was provided");
  assert.equal(chk("open_in_split_view", { chat: "Docs", side: "left" }).error, "error: InputValidationError: open_in_split_view failed due to the following issue:\nAn unexpected parameter `side` was provided");
  assert.equal(chk("stop_chat", {}).error, "error: InputValidationError: stop_chat failed due to the following issue:\nThe required parameter `to` is missing");
  assert.equal(chk("rename_peer_chat", { to: "Docs" }).error, "error: InputValidationError: rename_peer_chat failed due to the following issue:\nThe required parameter `title` is missing");
  assert.match(chk("read_chat", { to: 12345 }).error, /^error: InputValidationError: read_chat failed due to the following issue:\nThe parameter `to` type is expected as `string` but provided as `number`$/);
  // (Grep's own words for the same thing: the same shape.)
  assert.equal(S.checkGrepInput({ pattern: "x", limit: 3 }).error, "error: InputValidationError: Grep failed due to the following issue:\nAn unexpected parameter `limit` was provided");
  // What passes goes on to the tools' own checks as before.
  assert.deepEqual(chk("read_chat", { to: "Docs" }), { args: { to: "Docs" } });
  assert.deepEqual(chk("stop_chat", { to: "" }), { args: { to: "" } }, "an empty to: the tool's own \"give to\"");
  assert.deepEqual(chk("rename_peer_chat", { to: "Docs", title: "x".repeat(81) }).args.title.length, 81, "the length: the tool's own check");
  assert.deepEqual(chk("open_in_split_view", { chat: "Docs" }), { args: { chat: "Docs" } });
});

// THE PAGE (OC1): a private chat in the page's list (S.projects) is not handed to the other chats' tools, nor to split view,
// and its record is not read from the page's memory. (The split view harness of splittool-1215.test.mjs.)
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/app";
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
    start: async (o) => { (window.__starts = window.__starts || []).push(o); return { ok: true }; }, stop: async () => ({ ok: true }), onWake: () => () => {},
    call: async (q) => { const path = q.path.split('?')[0], c = q.chat; window.__calls.push([q.method, path, c]); const x = r(c);
      if (path === '/answer') { window.__answers.push(q.body); return { status: 200, body: { ok: true } }; }
      if (path === '/turn') { x.last = q.body; x.at = 0; x.chunks = window.__script[c] || TURN(c); delete window.__script[c]; x.started = Date.now(); x.ev = x.ev.concat(mk([{ type: 'user', text: q.body.text }])); step(c); return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', files: [], add: 0, del: 0 } };
      if (path === '/state') { step(c); const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; const running = !!x.last && x.at < x.chunks.length;
        return { status: 200, body: { running, started: x.started, events: x.ev.slice(since), next: x.ev.length } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const PCHATS = [["local-a", "Cart page"], ["local-b", "Auth fix"], ["local-c", "Docs page"], ["local-o", "Other computer"], ["local-z", "Old archived"]];
const proj = (id, title) => ({ id, name: "app", repo: "", title, base: "", branch: "", where: "local", kind: "folder", computer: "vm", computerId: id === "local-o" ? "f".repeat(32) : CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle", ...(id === "local-z" ? { archived: Date.now() - 1000 } : {}) });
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
      const one = /^\/api\/coder\/projects\/(local-[abcoz])(\/.*)?$/.exec(u.pathname);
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
async function send(p, text) { await p.fill("#cdIn", text); await p.keyboard.press("Enter"); }
const answerOf = (p, sid) => p.waitForFunction((s) => window.__answers.find((a) => a.pid === s), sid, { timeout: 15000 }).then((h) => h.jsonValue());
const PRIV_ID = "priv-abcdefgh01234567";
test("OC1 page: \"list\" leaves out a private chat (and an archived one); \"read\" of a private chat answers that it is not one of the chats; split view lists it neither", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    const addPriv = () => p.evaluate(([id, cid, folder]) => { const S = window.CoderView._state; if (!S.projects.some((x) => x.id === id)) S.projects.push({ id, name: "app", title: "Secret", where: "local", kind: "folder", computer: "vm", computerId: cid, folder, mode: "default", turn: 1, at: Date.now(), status: "idle" }); }, [PRIV_ID, CID, FOLDER]);
    await addPriv();
    assert.ok(await p.evaluate((id) => window.CoderView._state.projects.some((x) => x.id === id), PRIV_ID), "the private chat is in the page's list");
    await p.evaluate((id) => { window.__script["local-a"] = [[{ type: "chatpeer", sid: "qlist01", op: "list" }, { type: "chatpeer", sid: "qread01", op: "read", chat: id }, { type: "chatpeer", sid: "qread02", op: "read", chat: "local-b" }, { type: "splitview", sid: "slist01", op: "list" }, { type: "splitview", sid: "sopen01", op: "open", chat: id }], { wait: "qread01", events: [{ type: "done", text: "Listed." }] }]; }, PRIV_ID);
    await addPriv();
    // (O4: a chat whose record is in Bypass is marked so in split view's list.)
    await p.evaluate(() => { const S = window.CoderView._state; S.projects = S.projects.map((x) => (x.id === "local-c" ? { ...x, mode: "bypassPermissions" } : x)); });
    await send(p, "List my chats.");
    const list = await answerOf(p, "qlist01");
    assert.equal(list.choice, "chatpeer");
    assert.deepEqual(list.value.chats.map((x) => x.id), ["local-b", "local-c"], "not this one, not another computer's, not the archived one, not the private one");
    const priv = await answerOf(p, "qread01");
    assert.deepEqual(priv.value, { ok: false, why: "that chat is not one of your chats on this computer" });
    assert.doesNotMatch(JSON.stringify(priv), /Secret/);
    const other = await answerOf(p, "qread02");
    assert.equal(other.value.ok, true); assert.equal(other.value.title, "Auth fix");
    const sl = await answerOf(p, "slist01");
    assert.deepEqual(sl.value.chats.map((x) => [x.id, x.mode]), [["local-b", "default"], ["local-c", "bypassPermissions"]]);
    const so = await answerOf(p, "sopen01");
    assert.deepEqual(so.value, { ok: false, why: "gone" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
