// Live test of the other-chat tools after the desktop app restarted, 2026-12-17: only chats whose runner was running existed.
// From the main chat, with "Peer retest" in the sidebar (history saved) but its runner not started since the restart:
//   list_agents   → other chats: "(none open now)"
//   read_chat     → "error: no open chat on this computer is called Peer retest"
//   send_message  → "error: no agent and no open chat on this computer is called Peer retest"
//   stop_chat     → the same error.
// Now the page's list adds the chats that are not running; read_chat reads the saved conversation from the page;
// send_message starts the chat through the page, then delivers (its turn runs there); stop_chat says it is not running.
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as G from "../container/coder-agents.mjs";
import * as M from "../container/coder-chatmsg.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const MAIN = "chat-pl-main", PEER = "chat-pl-peer", OTHER = "chat-pl-other";
const HISTORY = [
  { role: "user", content: "Write a.txt with hello" },
  { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "write", arguments: "{}" } }] },
  { role: "tool", tool_call_id: "c1", content: "ok" },
  { role: "assistant", content: "Done: a.txt says hello." },
];
// The page's list of this computer's chats (chatPeerList): this chat, the peer nobody opened since the restart, and one running.
const PAGE_CHATS = [{ id: PEER, title: "Peer retest", where: "2026-12-17-e75da2f9" }, { id: OTHER, title: "Running one", where: "proj" }];

/** The desktop app's side (desktop/local.js peer), for the runners in `running`: only those exist for it. */
function fakeDesktop(running) {
  return async (op, args) => {
    if (op === "list") return [...running.keys()].filter((c) => c !== MAIN).map((c) => ({ chat: c, name: (S.CHAT_META.get(c) || {}).name || "", busy: false, where: "proj" }));
    const to = String(args.to || "");
    if (!running.has(to)) return { ok: false, status: "refused", why: "Not done: that chat is not open on this computer." };
    if (op === "deliver") return S.chatArrived(to, null, { from: MAIN, fromName: "Main", text: args.text, notify: args.notify });
    if (op === "read") return S.chatReadOf(to, null);
    if (op === "stop") return S.chatStoppedBy(to, null, {});
    if (op === "rename") return S.chatRenamedBy(to, { title: args.title });
    return null;
  };
}
/** The page that follows the turn (public/coder.js chatPeerAnswer): answers each "chatpeer" step once. */
function fakePage(t, { running, chats = PAGE_CHATS, onStart = null } = {}) {
  const seen = new Set(), asked = [];
  const timer = setInterval(() => {
    for (const e of t.events) {
      if (!e || e.type !== "chatpeer" || seen.has(e.sid)) continue;
      seen.add(e.sid); asked.push(e.op + (e.chat ? ":" + e.chat : ""));
      let v = null;
      if (e.op === "list") v = { ok: true, chats };
      else if (e.op === "read") v = e.chat === PEER ? { ok: true, title: "Peer retest", messages: HISTORY } : { ok: false, why: "that chat is not one of your chats on this computer" };
      else if (e.op === "start") { running.set(e.chat, true); S.chatMetaFromPage(e.chat, { chatTitle: "Peer retest", messages: HISTORY }); if (onStart) onStart(e.chat); v = { ok: true, title: "Peer retest" }; }
      (t.chatAcks || (t.chatAcks = new Map())).set(e.sid, M.chatAskValue(v));
    }
  }, 10);
  return { asked, stop: () => clearInterval(timer) };
}
function setup() {
  for (const c of [MAIN, PEER, OTHER]) { S.CHAT_META.delete(c); S.CHAT_INBOXES.delete(c); }
  S.CHAT_META.set(MAIN, { name: "Main", log: [] });
  S.CHAT_META.set(OTHER, { name: "Running one", log: [] });
  const running = new Map([[MAIN, true], [OTHER, true]]);
  S.setChatPeer(fakeDesktop(running));
  const t = { running: true, events: [], queue: [] };
  const replies = [], events = [];
  const k = { reply: (x) => replies.push(x), emit: (e) => events.push(e), isSub: false, chats: S.chatTools(MAIN, t, { startWaitMs: 2000 }), agents: new Map(), runs: new Map(), budget: { used: 0, caps: { atOnce: 20 } }, env: {}, chat: { model: "grok-4.7" } };
  return { running, t, k, replies, events, done: () => { S.setChatPeer(null); for (const c of [MAIN, PEER, OTHER]) { S.CHAT_META.delete(c); S.CHAT_INBOXES.delete(c); } } };
}

test("list_agents lists a chat whose runner is not running, as not started; the running ones as before", async () => {
  const x = setup();
  const pg = fakePage(x.t, { running: x.running });
  try {
    const ps = await x.k.chats.list();
    assert.deepEqual(ps.map((p) => [p.name, !!p.notStarted]), [["Running one", false], ["Peer retest", true]]);
    const rows = M.chatRows(ps);
    assert.equal(rows[0], "- Running one · chat on this computer · idle · folder proj");
    assert.equal(rows[1], "- Peer retest · chat on this computer · not started (a message starts it) · folder 2026-12-17-e75da2f9");
    // Through the tool: not "(none open now)".
    await G.agentToolCall({ id: "l1", name: "list_agents", args: {} }, x.k);
    assert.doesNotMatch(x.replies.at(-1), /none open now/);
    assert.match(x.replies.at(-1), /other chats on this computer, running or not[^\n]*\n- Running one · chat on this computer · idle[^\n]*\n- Peer retest · chat on this computer · not started/);
    // Never this chat itself, even when the page lists it.
    const self = await S.chatTools(MAIN, x.t, { known: [{ id: MAIN, title: "Main" }, ...PAGE_CHATS] }).list();
    assert.ok(!self.some((p) => p.chat === MAIN));
    assert.equal(self.length, 2);
  } finally { pg.stop(); x.done(); }
});

test("read_chat reads a not-running chat's saved conversation from the page; nothing is started", async () => {
  const x = setup();
  const pg = fakePage(x.t, { running: x.running });
  try {
    await G.agentToolCall({ id: "r1", name: "read_chat", args: { to: "Peer retest" } }, x.k);
    const out = x.replies.at(-1);
    assert.doesNotMatch(out, /no open chat|no chat on this computer/);
    assert.match(out, /^Chat “Peer retest” \[ref [0-9a-f]{6}\] · not started: it is not running on this computer now \(its saved conversation\)/);
    assert.match(out, /Owner: Write a\.txt with hello\n\nCoder: Done: a\.txt says hello\./);
    assert.equal(x.running.has(PEER), false, "reading starts nothing");
    assert.ok(!pg.asked.some((a) => a.startsWith("start")));
  } finally { pg.stop(); x.done(); }
});

test("send_message to a not-running chat starts it through the page, then delivers: its turn reads the message", async () => {
  const x = setup();
  const started = [];
  const pg = fakePage(x.t, { running: x.running, onStart: (c) => started.push(c) });
  try {
    await G.agentToolCall({ id: "s1", name: "send_message", args: { to: "Peer retest", message: "Please add b.txt" } }, x.k);
    const out = x.replies.at(-1);
    assert.doesNotMatch(out, /no agent and no open chat|no agent and no chat/);
    assert.match(out, /^Delivered to chat “Peer retest”: it was not running, so it was started on this computer \(as opening it does\) and the message starts a turn there\./);
    assert.deepEqual(started, [PEER], "started once, by the page");
    assert.equal(S.chatInboxOf(PEER).count(), 1, "the message waits in its inbox for the turn its wake starts");
    // A second message finds it running: delivered as to any idle chat, not started again.
    await G.agentToolCall({ id: "s2", name: "send_message", args: { to: "Peer retest", message: "And c.txt" } }, x.k);
    assert.match(x.replies.at(-1), /^Delivered to chat “Peer retest”: it was idle, so the message starts a turn there\./);
    assert.deepEqual(started, [PEER]);
    // Only waiting for its idle, while it is not running: refused plainly, nothing started.
    x.running.delete(PEER);
    await G.agentToolCall({ id: "s3", name: "send_message", args: { to: "Peer retest", notify_when_idle: true } }, x.k);
    assert.match(x.replies.at(-1), /is not running on this computer, so no turn runs there to wait for/);
    assert.deepEqual(started, [PEER]);
  } finally { pg.stop(); x.done(); }
});

test("send_message: no Coder window to start it, or a start that fails, is said plainly", async () => {
  const x = setup();
  // No page answers (t has no running turn to follow): said, nothing delivered.
  const tools = S.chatTools(MAIN, { running: false, events: [] });
  const r = await tools.send({ to: "Peer retest", message: "hi" });
  assert.equal(r.status, "missing", "with no page, only the running chats are known");
  const t2 = { running: true, events: [] };
  const timer = setInterval(() => { for (const e of t2.events) if (e.type === "chatpeer" && !(t2.chatAcks && t2.chatAcks.has(e.sid))) (t2.chatAcks || (t2.chatAcks = new Map())).set(e.sid, M.chatAskValue(e.op === "list" ? { ok: true, chats: PAGE_CHATS } : { ok: false, why: "Only a trusted folder can be used." })); }, 10);
  try {
    const got = await S.chatTools(MAIN, t2).send({ to: "Peer retest", message: "hi" });
    assert.equal(got.status, "refused");
    assert.equal(got.why, "Not delivered: chat “Peer retest” could not be started on this computer: Only a trusted folder can be used.");
    assert.equal(S.chatInboxOf(PEER).count(), 0);
  } finally { clearInterval(timer); x.done(); }
});

test("stop_chat on a not-running chat says it is not running; rename_peer_chat renames it through the page", async () => {
  const x = setup();
  const pg = fakePage(x.t, { running: x.running });
  try {
    await G.agentToolCall({ id: "x1", name: "stop_chat", args: { to: "Peer retest" } }, x.k);
    assert.equal(x.replies.at(-1), "chat “Peer retest” is not running on this computer: it has no turn running, so nothing was stopped.");
    await G.agentToolCall({ id: "x2", name: "rename_peer_chat", args: { to: "Peer retest", title: "Peer renamed" } }, x.k);
    assert.match(x.replies.at(-1), /^ok: chat “Peer retest” is now named “Peer renamed”/);
    // The page saves the title from this step (public/coder.js "chatrenamed").
    assert.ok(x.events.some((e) => e.type === "chatrenamed" && e.chat === PEER && e.text === "Peer renamed"));
    assert.equal(x.running.has(PEER), false, "neither starts it");
  } finally { pg.stop(); x.done(); }
});

test("only what the page gives, checked: ids, sizes, this chat left out", () => {
  const v = M.chatAskValue({ ok: true, chats: [{ id: "../etc", title: "x" }, { id: PEER, title: "A\u0007b".repeat(100), where: "w" }], messages: [{ role: "tool", content: "secret" }, { role: "user", content: [{ type: "text", text: "hi" }] }] });
  assert.deepEqual(v.chats.map((c) => c.id), [PEER]);
  assert.equal(v.chats[0].title.length, 240, "240 UTF-16 units since OC3 and OC7 (2026-12-21)");
  assert.deepEqual(v.messages, [{ role: "user", content: "hi" }]);
  assert.equal(M.chatAskValue(null).ok, false);
  assert.ok(M.CHAT_ASK_SID.test("qabc123"));
  assert.ok(!M.CHAT_ASK_SID.test("sabc123"));
  // A running chat with no name yet takes the page's title; it stays running.
  const merged = M.chatsWithPage([{ chat: PEER, name: "", busy: true, ref: M.chatRef(PEER) }], PAGE_CHATS, MAIN);
  assert.deepEqual(merged.map((p) => [p.name, !!p.notStarted, p.busy]), [["Peer retest", false, true], ["Running one", true, false]]);
});

// The real runner: its turn asks the page through a "chatpeer" step, and the page's answer comes through /answer.
const ENV = { PATH: process.env.PATH, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" };
const toolCall = (id, name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
test("a real turn: list_agents asks the page that follows it, and /answer brings the chats that are not running", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pl1217-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  for (const c of [MAIN, PEER]) { S.CHAT_META.delete(c); S.CHAT_INBOXES.delete(c); }
  const seen = [];
  let n = 0;
  const send = async (req) => {
    n++;
    if (n === 1) return toolCall("la1", "list_agents", {});
    seen.push(JSON.stringify(req.messages || req.input || []));
    return { message: { role: "assistant", content: "Listed." }, usage: { in: 1, out: 1 } };
  };
  const r = await RUN.makeLocalRunner({ folder: proj, chat: MAIN, send, home, login: {}, env: ENV, platform: "linux", peer: async (op) => (op === "list" ? [] : null) });
  try {
    const st = await r.call("POST", "/turn", { project: MAIN, text: "list my chats", messages: [], rules: { allow: [] }, mode: "default" });
    assert.equal(st.status, 200, JSON.stringify(st.body));
    let s = null, answered = false;
    for (let i = 0; i < 300 && !(s && s.result); i++) {
      s = (await r.call("GET", "/state?project=" + MAIN + "&since=0")).body;
      const q = (s.events || []).find((e) => e && e.type === "chatpeer" && e.op === "list");
      if (q && !answered) {
        answered = true;
        const a = await r.call("POST", "/answer", { project: MAIN, pid: q.sid, choice: "chatpeer", value: { ok: true, chats: [{ id: PEER, title: "Peer retest", where: "2026-12-17-e75da2f9" }] } });
        assert.deepEqual(a.body, { ok: true });
      }
      await sleep(20);
    }
    assert.ok(answered, "the turn asked the page");
    assert.ok(s && s.result, "the turn ended");
    assert.match(seen.join("\n"), /Peer retest · chat on this computer · not started/);
    assert.doesNotMatch(seen.join("\n"), /none open now/);
    // A bad id is refused; an answer after the turn is over is not kept.
    assert.equal((await r.call("POST", "/answer", { project: MAIN, pid: "../x", choice: "chatpeer", value: {} })).status, 400);
    assert.equal((await r.call("POST", "/answer", { project: MAIN, pid: "qabcdef1", choice: "chatpeer", value: {} })).body.ok, false);
    // /list-agents (/peers): the page's own list comes with the request.
    const ag = (await r.call("POST", "/state?agents=1&project=" + MAIN, { project: MAIN, chats: [{ id: PEER, title: "Peer retest", where: "w" }] })).body;
    assert.deepEqual(ag.chats, ["- Peer retest · chat on this computer · not started (a message starts it) · folder w"]);
  } finally { S.setChatPeer(null); await r.close(); rmSync(top, { recursive: true, force: true }); for (const c of [MAIN, PEER]) { S.CHAT_META.delete(c); S.CHAT_INBOXES.delete(c); } }
});

test("the page answers the runner's questions only for the same person's local chats on this computer", () => {
  assert.match(page, /for \(const e of fresh\) if \(e && e\.type === 'chatpeer' && e\.sid\) chatPeerAnswer\(run, e\);/);
  assert.match(page, /const chatPeerList = \(self\) => \(S\.projects \|\| \[\]\)\.filter\(\(x\) => x && x\.id && x\.id !== self && x\.where === 'local' && !x\.archived && !isPrivateId\(x\.id\) && localHere\(x\)\)\.slice\(0, 200\)/, "never a private chat (OC1, 2026-12-21)");
  assert.match(page, /if \(!p \|\| p\.id !== id \|\| p\.where !== 'local' \|\| p\.archived \|\| !localHere\(p\)\) return null;/);
  // Started as opening it does, then its title and saved conversation; no turn (the delivered message wakes it).
  assert.match(page, /await DESKTOP_LOCAL\.start\(\{ chat: id, folder: one\.p\.folder, \.\.\.\(await authPair\(\)\) \}\);[\s\S]{0,200}peerMetaGive\(one\.p, one\.msgs\);/);
  assert.match(page, /ltCall\(run\.id, 'POST', '\/answer', \{ pid: sid, choice: 'chatpeer', value \}\)/);
  assert.match(page, /localCall\('POST', '\/state\?agents=1&project=' \+ encodeURIComponent\(p\.id\), \{ chats: chatPeerList\(p\.id\) \}, p\.id\)/);
  // No change to the desktop app: /state and /answer are already passed on by every installed app.
  const desk = readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8");
  assert.match(desk, /const PATHS = new Set\(\["\/turn", "\/state", "\/stop", "\/answer",/);
});
