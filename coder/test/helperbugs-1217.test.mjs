// Live tests of the helper and other-chat tools in a local chat, 2026-12-17: three bugs.
//  1. A workflow agent's command showed in the main chat, under the turn, as "no result was recorded".
//  2. The finished notice read 'Background workflow “workflow “two-counts”” finished.'
//  3. rename_peer_chat answered ok, but the new name was then "no open chat on this computer".
// The model is stubbed: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "helperbugs-"));
process.env.HOME = home;
const G = await import("../container/coder-agents.mjs");
const C = await import("../container/coder-agent.mjs");
const S = await import("../container/server.mjs");
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

const doneRun = (text) => ({ status: "done", messages: [{ role: "assistant", content: text }], usage: [{ in: 10, out: 5 }] });
const SCRIPT = "export const meta = { name: 'two-counts', description: 'count files' }\n" +
  "const [md, txt] = await parallel([() => agent('count md', { label: 'md' }), () => agent('count txt', { label: 'txt' })]);\nreturn { md, txt };";
// Each workflow agent runs one command, as in the live test, and may ask a permission card.
const subOf = (o) => {
  o.emit({ type: "bash", id: "c1", command: "find . -maxdepth 1 -name '*.txt' -type f | wc -l", desc: "Count .txt files in this folder" });
  o.emit({ type: "result", id: "c1", code: 0, output: o.label === "md" ? "2" : "1" });
  o.emit({ type: "permission", id: "c2", pid: "p-" + o.label, what: "Run a command" });
  return doneRun(o.label === "md" ? "2" : "1");
};
const kOf = (extra = {}) => {
  const replies = [], events = [];
  return { replies, events, k: { reply: (t) => replies.push(t), emit: (e) => events.push(e), runs: new Map(), isSub: false, readText: async () => ({ error: "missing" }), writeText: async () => {}, step: G.workflowStep, startSub: async (o) => subOf(o), stopped: async () => false, env: {}, chat: { model: "grok-4.7" }, ...extra } };
};

test("1. a workflow agent's steps never reach the main chat as its own; its permission cards still do", async () => {
  const { k, events, replies } = kOf();
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: SCRIPT } }, k);
  assert.match(replies.at(-1), /"md": "2"/);
  const leaked = events.filter((e) => (e.type === "bash" || e.type === "result") && String(e.id).startsWith("wf_"));
  assert.deepEqual(leaked, [], "no command of a workflow agent is a step of the main chat");
  assert.ok(!events.some((e) => e.type === "bash" && /Count \.txt files/.test(String(e.desc || ""))));
  // The workflow's own step and result are still there, and the agents' cards are passed through, named.
  assert.ok(events.some((e) => e.type === "bash" && e.id === "w1"));
  assert.ok(events.some((e) => e.type === "result" && e.id === "w1"));
  const cards = events.filter((e) => e.type === "permission");
  assert.equal(cards.length, 2);
  assert.ok(cards.every((e) => /^wf_1-\d-c2$/.test(e.id) && /^Its agent “(md|txt)”/.test(e.why)));
});

test("1. the same in the background: nothing of its agents in the chat while it runs or after", async () => {
  const bg = new Map();
  const { k, events } = kOf({ bg });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: SCRIPT } }, k);
  const [[, b]] = [...bg];
  await b.promise;
  assert.ok(!events.some((e) => (e.type === "bash" || e.type === "result") && String(e.id).startsWith("wf_")));
});

test("1. the page never draws a workflow agent's step (one an earlier version kept) as the chat's own", () => {
  assert.match(page, /const wfAgentStep = \(e\) => !!e && \(e\.type === 'bash' \|\| e\.type === 'result'\) && \/\^wf_\\d\+-\\d\+-\/\.test/);
  // (Asked before the step is drawn: between the two there are only notes and other steps that are not drawn, however many lines.)
  assert.match(page, /if \(e\.type === 'bash'\) \{\n\s+if \(e\.id && lastStep\[e\.id\] !== i\) return;\n(?:\s+\/\/[^\n]*\n|\s+if \([^\n]*\) return;\n)*?\s+if \(!GLOOPY && wfAgentStep\(e\)\) return;/);
  const wfAgentStep = (e) => !!e && (e.type === "bash" || e.type === "result") && /^wf_\d+-\d+-/.test(String(e.id || ""));
  assert.equal(wfAgentStep({ type: "bash", id: "wf_1-2-c1" }), true);
  assert.equal(wfAgentStep({ type: "bash", id: "wf_12-10-h3-c4" }), true);
  assert.equal(wfAgentStep({ type: "bash", id: "c1" }), false);
  assert.equal(wfAgentStep({ type: "bash", id: "h1-c1" }), false);
});

test("2. the finished notice names the workflow once", async () => {
  assert.equal(C.bgDoneLine("workflow", "workflow “two-counts”", "ok"), "Background workflow “two-counts” finished.");
  assert.equal(C.bgDoneLine("workflow", "two-counts", "ok"), "Background workflow “two-counts” finished.");
  assert.equal(C.bgDoneLine("workflow", "workflow", "failed"), "A background workflow failed.");
  assert.equal(C.bgDoneLine("agent", "helper “Scan”", "killed"), "Background helper “Scan” was stopped.");
  assert.equal(C.bgDoneLine("agent", "Count the files", "ok"), "Background helper “Count the files” finished.");
  // In the turn (takeBgAgents) and after it (the machine's helpersAdd): the workflow's own name, never its description.
  const bg = new Map();
  const { k } = kOf({ bg });
  await G.agentToolCall({ id: "w1", name: "workflow", args: { script: SCRIPT } }, k);
  const [[id, b]] = [...bg];
  assert.equal(b.entry.wfName, "two-counts");
  await b.promise;
  const [n] = G.takeBgAgents(new Map([[id, { ...b, told: false }]]));
  assert.equal(n.name, "two-counts");
  assert.equal(C.bgDoneLine(n.kind, n.name, n.ok ? "ok" : "failed"), "Background workflow “two-counts” finished.");
  const [row] = S.helpersAdd("chat-hb1", [{ id, b: { ...b, told: false }, note: () => ({ id, kind: "workflow", ok: true, usage: [], text: "<task-notification>\n<status>completed</status>\n</task-notification>" }) }]);
  for (let i = 0; i < 50 && !row.note; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(row.note.name, "two-counts");
  assert.equal(C.bgDoneLine(row.note.kind, row.note.name, "ok"), "Background workflow “two-counts” finished.");
});

test("3. a renamed chat is found by its new name at once, and after a second rename, by every tool", async () => {
  const main = "chat-hb-main", peer = "chat-hb-peer";
  // The peer's runner had a turn, named by the page.
  S.CHAT_META.set(peer, { name: S.chatNameFrom("", { chatTitle: "Peer chat", text: "hi" }), log: [] });
  S.CHAT_META.set(main, { name: "Main", log: [] });
  const asked = [];
  S.setChatPeer(async (op, args) => {
    asked.push(op);
    if (op === "list") return [main, peer].map((c) => ({ chat: c, name: (S.CHAT_META.get(c) || {}).name || "", busy: false }));
    if (op === "rename") return S.chatRenamedBy(args.to, { title: args.title });
    if (op === "read") return S.chatReadOf(args.to, null);
    if (op === "stop") return { ok: true, status: "idle" };
    if (op === "deliver") return { ok: true, status: "delivered" };
    return null;
  });
  try {
    const tools = S.chatTools(main, {});
    const events = [], replies = [];
    const k = { reply: (t) => replies.push(t), emit: (e) => events.push(e), isSub: false, chats: tools, agents: new Map(), runs: new Map() };
    await G.agentToolCall({ id: "r1", name: "rename_peer_chat", args: { to: "Peer chat", title: "Peer test chat" } }, k);
    assert.match(replies.at(-1), /^ok: chat “Peer chat” is now named “Peer test chat”/);
    // A turn of the peer whose page still has the first title does not put it back.
    { const was = S.CHAT_META.get(peer); S.CHAT_META.set(peer, { ...was, name: S.chatNameFrom(was.name, { chatTitle: "Peer chat", wake: true }, was.peerTitle) }); }
    assert.equal(S.CHAT_META.get(peer).name, "Peer test chat");
    await G.agentToolCall({ id: "r2", name: "rename_peer_chat", args: { to: "Peer test chat", title: "Peer chat renamed" } }, k);
    assert.match(replies.at(-1), /now named “Peer chat renamed”/);
    // The page has only the first rename yet: neither older title comes back.
    for (const old of ["Peer test chat", "Peer chat"]) {
      const was = S.CHAT_META.get(peer);
      S.CHAT_META.set(peer, { ...was, name: S.chatNameFrom(was.name, { chatTitle: old, wake: true }, was.peerTitle) });
      assert.equal(S.CHAT_META.get(peer).name, "Peer chat renamed");
      assert.equal(S.peerTitleKept(was.peerTitle, { chatTitle: old }), true);
    }
    for (const [name, args] of [["read_chat", {}], ["stop_chat", {}], ["send_message", { message: "hello" }], ["rename_peer_chat", { title: "Peer chat renamed" }]]) {
      await G.agentToolCall({ id: "x-" + name, name, args: { to: "Peer chat renamed", ...args } }, k);
      assert.doesNotMatch(replies.at(-1), /no open chat on this computer|no agent and no open chat/, name + " finds the new name");
    }
    const list = await tools.list();
    assert.ok(list.some((p) => p.name === "Peer chat renamed"), "list_agents shows the new name");
    // Once the page has the new title, the hold is dropped; a name the owner gives it later is taken.
    assert.equal(S.peerTitleKept(S.CHAT_META.get(peer).peerTitle, { chatTitle: "Peer chat renamed" }), false);
    assert.equal(S.chatNameFrom("Peer chat renamed", { chatTitle: "Owner's own name" }, S.CHAT_META.get(peer).peerTitle), "Owner's own name");
  } finally { S.setChatPeer(null); }
});

test("3. a chat with no record yet in its runner keeps the name it is given", () => {
  const peer = "chat-hb-fresh";
  S.CHAT_META.delete(peer);
  assert.equal(S.chatRenamedBy(peer, { title: "Fresh name" }).status, "renamed");
  assert.equal(S.CHAT_META.get(peer).name, "Fresh name");
  // Its next turn, from a page that has not saved the name yet, keeps it (for a short while, since it had no name before).
  assert.equal(S.chatNameFrom("Fresh name", { chatTitle: "Its first message" }, S.CHAT_META.get(peer).peerTitle), "Fresh name");
  // A plan's title at a turn's end does not replace it.
  S.chatTurnEnded(peer, { queue: [] }, { planTitle: "Some plan" });
  assert.equal(S.CHAT_META.get(peer).name, "Fresh name");
});

test("3. the page saves a peer's new name at once, before the save comes back", () => {
  assert.match(page, /saveChatTitle\(e\.chat, String\(e\.text\), \{ now: true \}\)/);
  assert.match(page, /if \(o\.now\) \{ S\.projects = S\.projects\.map\(/);
});
