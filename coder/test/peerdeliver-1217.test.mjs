// Live test of the other-chat tools after the desktop app restarted, 2026-12-17: two bugs.
//  A. list_agents showed the peer as "(unnamed chat)" and read_chat said "Recent messages: (none yet)" for a chat with a title
//     and a long history: its runner had no record of it until its first turn.
//  B. send_message to that idle chat, not on screen, said "it was idle, so the message starts a turn there", but no turn
//     ever started: the runner's wake looked only at the chats it had started a turn for.
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const ENV = { PATH: process.env.PATH, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" };
const PEER = "chat-pd-peer", MAIN = "chat-pd-main";

function place() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pd1217-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(proj, { recursive: true });
  return { home, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}
// A fresh runner for the peer chat, as after the app restarted: no turn has run in it.
async function freshRunner(c, { send = async () => say("ok"), wake = null } = {}) {
  S.CHAT_META.delete(PEER); S.CHAT_INBOXES.delete(PEER); S.WAKES.delete(PEER);
  return RUN.makeLocalRunner({ folder: c.proj, chat: PEER, send, home: c.home, login: {}, env: ENV, platform: "linux", wake, wakeMs: 50 });
}
// The history the page holds for the peer chat (saved on Coder's server), as the page's messages are shaped.
const HISTORY = [
  { role: "user", content: "Write a.txt with hello" },
  { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "write", arguments: "{}" } }] },
  { role: "tool", tool_call_id: "c1", content: "ok" },
  { role: "assistant", content: "Done: a.txt says hello." },
  { role: "user", content: [{ type: "text", text: "Now list the folder" }] },
  { role: "assistant", content: "a.txt" },
];

test("A. after a restart, the page's title and saved history reach the runner: the name and the recent messages are known", async () => {
  const c = place();
  const r = await freshRunner(c);
  try {
    // The bug as seen: no name, no messages.
    let info = (await r.call("GET", "/peerinfo?project=" + PEER)).body;
    assert.equal(info.name, "");
    assert.match((await r.call("GET", "/peerread?project=" + PEER)).body.text, /Recent messages \(oldest first\):\n\(none yet\)/);
    // The page opens or starts the chat: its title and conversation, through /state (which every installed desktop app passes on).
    const got = await r.call("POST", "/state?peermeta=1", { project: PEER, chatTitle: "Peer chat renamed", messages: HISTORY });
    assert.equal(got.status, 200);
    assert.equal(got.body.name, "Peer chat renamed");
    info = (await r.call("GET", "/peerinfo?project=" + PEER)).body;
    assert.equal(info.name, "Peer chat renamed");
    assert.ok(info.where, "its folder is named too");
    const text = (await r.call("GET", "/peerread?project=" + PEER)).body.text;
    assert.match(text, /^Chat “Peer chat renamed” \[ref [a-z0-9]+\] · idle/);
    assert.match(text, /Owner: Write a\.txt with hello\n\nCoder: Done: a\.txt says hello\.\n\nOwner: Now list the folder\n\nCoder: a\.txt\n\nThis is that chat's own/, "newest last; tool calls and results left out");
    assert.doesNotMatch(text, /\(none yet\)/);
    // Only POST, and only for a real chat id.
    assert.equal((await r.call("GET", "/state?peermeta=1&project=" + PEER)).status, 400);
    assert.equal((await r.call("POST", "/state?peermeta=1", { project: "../x", chatTitle: "x" })).status, 400);
  } finally { await r.close(); c.done(); }
});

test("A. what the runner already knows wins: a name another chat gave it, and the log of a turn it ran", async () => {
  S.CHAT_META.delete(PEER);
  // Renamed by another chat (rename_peer_chat) before the page has the new title: the page's older title doesn't put it back.
  S.chatMetaFromPage(PEER, { chatTitle: "Peer chat renamed", messages: HISTORY });
  S.chatRenamedBy(PEER, { title: "Peer retest" });
  S.chatMetaFromPage(PEER, { chatTitle: "Peer chat renamed", messages: [] });
  assert.equal(S.CHAT_META.get(PEER).name, "Peer retest");
  // The page has the new title: the hold is dropped; the owner's own later name is taken.
  S.chatMetaFromPage(PEER, { chatTitle: "Peer retest" });
  assert.equal(S.CHAT_META.get(PEER).peerTitle, undefined);
  S.chatMetaFromPage(PEER, { chatTitle: "Owner's name" });
  assert.equal(S.CHAT_META.get(PEER).name, "Owner's name");
  // A log already kept is not replaced by an older or shorter one.
  const before = S.CHAT_META.get(PEER).log;
  assert.equal(before.length, 4);
  S.chatMetaFromPage(PEER, { chatTitle: "Owner's name", messages: [{ role: "user", content: "only this" }] });
  assert.deepEqual(S.CHAT_META.get(PEER).log, before);
  // No title from the page keeps the name it has.
  S.chatMetaFromPage(PEER, {});
  assert.equal(S.CHAT_META.get(PEER).name, "Owner's name");
  S.CHAT_META.delete(PEER);
});

test("B. a message to an idle chat with no turn since the runner started wakes it, its turn reads the message, and stop_chat stops that turn", async () => {
  const c = place();
  const woken = [], told = [];
  let release = null;
  const send = async (req) => {
    told.push(JSON.stringify(req.messages || []));
    await new Promise((ok) => { release = ok; });
    return say("Done.");
  };
  const r = await freshRunner(c, { send, wake: (chat) => { woken.push(chat); return true; } });
  try {
    const got = await r.call("POST", "/peerin", { project: PEER, from: MAIN, text: "Use your write tool ten separate times, then list them.", fromName: "Main" });
    assert.equal(got.body.status, "delivered");
    assert.equal(got.body.busy, false);
    // The runner asks the desktop app to wake the chat (the page then starts its turn, ltBgTurn, on screen or not).
    for (let i = 0; i < 40 && !woken.length; i++) await sleep(50);
    assert.deepEqual([...new Set(woken)], [PEER], "the chat is woken");
    // The wake turn the page starts (no text, the saved conversation) reads the message.
    const t = await r.call("POST", "/turn", { project: PEER, wake: true, text: "", messages: HISTORY, rules: { allow: [] }, mode: "default" });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    for (let i = 0; i < 100 && !release; i++) await sleep(20);
    assert.ok(release, "the model was asked");
    assert.match(told[0], /Use your write tool ten separate times/);
    assert.equal(S.chatInboxOf(PEER).count(), 0, "nothing left waiting");
    // Busy now: list and read say so, and stop_chat stops it.
    assert.equal((await r.call("GET", "/peerinfo?project=" + PEER)).body.busy, true);
    const st = await r.call("POST", "/peerstop", { project: PEER, from: MAIN, fromName: "Main" });
    assert.equal(st.body.status, "stopped");
    release();
    let s = null;
    for (let i = 0; i < 200 && !(s && s.result); i++) { s = (await r.call("GET", "/state?project=" + PEER + "&since=0")).body; await sleep(20); }
    assert.ok(s && s.result, "the turn ended");
    assert.ok(s.events.some((e) => e && e.type === "note" && /Stopped by another chat: Main/.test(String(e.text || ""))));
  } finally { if (release) release(); await r.close(); c.done(); }
});

test("B. without a wake function (a Coder machine) nothing is noted; a chat already watched is left as it is", async () => {
  const c = place();
  const r = await freshRunner(c);
  try {
    await r.call("POST", "/peerin", { project: PEER, from: MAIN, text: "hi", fromName: "Main" });
    assert.equal(S.WAKES.has(PEER), false);
  } finally { await r.close(); c.done(); }
  const c2 = place();
  const r2 = await freshRunner(c2, { wake: () => true });
  try {
    S.noteWake(PEER, { url: RUN.LOCAL_WAKE_URL, chat: PEER, turn: "", pass: "local" });
    S.WAKES.get(PEER).sig = "kept";
    await r2.call("POST", "/peerin", { project: PEER, from: MAIN, text: "hi", fromName: "Main" });
    assert.equal(S.WAKES.get(PEER).sig, "kept");
  } finally { await r2.close(); c2.done(); }
});

test("A. the page gives the runner the chat's title and saved conversation when it starts it or opens the chat, never starting one for it", () => {
  assert.match(page, /if \(!\(st && st\.again\)\) peerMetaGive\(p, S\.project && S\.project\.id === p\.id \? S\.localMsgs : null\);/);
  assert.match(page, /if \(localHere\(S\.project\)\) peerMetaGive\(S\.project, S\.localMsgs\);/);
  assert.match(page, /ltCall\(p\.id, 'POST', '\/state\?peermeta=1', \{ chatTitle: String\(p\.title \|\| ''\)\.slice\(0, 240\)/);
  // The messages it sends: the owner's and Coder's words only, each cut, the last 40.
  const m = /const peerMetaMsgs = (\(msgs\) => [^\n]+);\n/.exec(page);
  assert.ok(m);
  const peerMetaMsgs = (0, eval)(m[1]);
  const out = peerMetaMsgs([...HISTORY, { role: "user", content: "x".repeat(5000) }, { role: "user", appNote: true, content: "note" }]);
  assert.deepEqual(out.map((x) => x.role + ":" + x.content.slice(0, 40)), ["user:Write a.txt with hello", "assistant:Done: a.txt says hello.", "user:Now list the folder", "assistant:a.txt", "user:" + "x".repeat(40)]);
  assert.equal(out.at(-1).content.length, 2000);
  assert.equal(peerMetaMsgs(Array.from({ length: 100 }, (_, i) => ({ role: "user", content: "m" + i }))).length, 40);
  // No new desktop path: /state is already passed on by every installed app.
  const desk = readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8");
  assert.match(desk, /const PATHS = new Set\(\["\/turn", "\/state",/);
});

test("B. notify_when_idle with a message to an idle chat waits for the turn that message starts; with no message it says no turn runs", async () => {
  S.CHAT_META.set(PEER, { name: "Peer retest", log: [] });
  S.CHAT_META.set(MAIN, { name: "Main", log: [] });
  S.CHAT_INBOXES.delete(PEER); S.CHAT_INBOXES.delete(MAIN);
  const notices = [];
  S.setChatPeer(async (op, args) => { if (op === "deliver") notices.push(args.text); return { ok: true, status: "delivered" }; });
  try {
    // The live test: the notice came at once, "it finished its turn", before any turn had read the message.
    const got = S.chatArrived(PEER, null, { from: MAIN, fromName: "Main", text: "Do the thing", notify: true });
    assert.equal(got.status, "delivered");
    await sleep(20);
    assert.deepEqual(notices, [], "no idle notice before the message's turn");
    // The turn the message starts reads it and ends: now the notice, with its last words, and read_chat agrees.
    const t = { running: true, queue: [], mode: "default" };
    S.chatInboxOf(PEER).take();
    S.CHAT_META.get(PEER).log = [{ who: "peer", text: "Do the thing" }];
    t.running = false; t.result = { text: "Did the thing." };
    S.chatTurnEnded(PEER, t);
    await sleep(20);
    assert.equal(notices.length, 1);
    assert.match(notices[0], /“Peer retest” \(chat:[a-z0-9]+\) is idle now: it finished its turn at .+\. Its last words: Did the thing\.$/);
    assert.match(S.chatReadOf(PEER, null).text, /From another chat: Do the thing\n\nCoder: Did the thing\./);
    // Only a subscription, to an idle chat: the notice at once, and it does not claim a turn finished.
    S.chatArrived(PEER, null, { from: MAIN, fromName: "Main", notify: true });
    await sleep(20);
    assert.equal(notices.length, 2);
    assert.match(notices[1], /is idle now: no turn is running there \(as of .+\)\.$/);
    assert.doesNotMatch(notices[1], /finished its turn/);
  } finally { S.setChatPeer(null); S.CHAT_META.delete(PEER); S.CHAT_META.delete(MAIN); }
});

test("fork: connector tools it inherits and its own connectors go to Grok once each", async () => {
  const M = await import("../container/coder-model.mjs");
  const A = await import("../container/coder-agent.mjs");
  const fn = (n) => ({ type: "function", function: { name: n, description: n, parameters: { type: "object", properties: {} } } });
  const MCP = "mcp__context7__resolve-library-id";
  // The shared place every request to Grok goes through.
  assert.deepEqual(M.toResponsesTools([fn("read"), fn(MCP), fn(MCP), fn("read")]).map((t) => t.name), ["read", MCP]);
  assert.deepEqual(M.uniqToolsByName([fn("a"), fn("b"), fn("a")]).map((t) => t.function.name), ["a", "b"]);
  // A fork's loop: the parent's tools (its connector's tool among them) and the same connector again.
  const reqs = [];
  const ROOT = "/data/coder/projects/pd-fork";
  const deps = { send: async (req) => { reqs.push(req); return say("forked"); }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "pd-fork", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", mcp: async () => ({ ok: true, text: "" }) };
  await A.runCoder(deps, { text: "go", mode: "auto", rules: { allow: [], ask: [], deny: [] }, tools: [fn("read"), fn(MCP), fn("agent")], connectors: [{ name: MCP, description: "Resolve a library id", alwaysLoad: true }], subagent: { id: "agent-1", type: "fork", depth: 1, fork: true } });
  assert.ok(reqs.length >= 1);
  const names = (reqs[0].tools || []).map((t) => t.function && t.function.name);
  assert.ok(names.includes(MCP), "the connector tool is there");
  assert.equal(names.length, new Set(names).size, "no name twice: " + names.join(", "));
});
