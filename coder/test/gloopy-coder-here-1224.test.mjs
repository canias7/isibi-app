// WHAT A LOCAL GLOOPY HANDS TO CODER, ITS RULES (2026-12-24; public/gloopy-coder.js makeGloopyCoder), with made-up chats and no app.
import test from "node:test";
import { MAY_HAVE_RUN } from "../container/coder-mcperr.mjs";
import { stoppedWords } from "../container/gloopy-coder.mjs";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const SRC = readFileSync(new URL("../public/gloopy-coder.js", import.meta.url), "utf8");
const G = "local-gloopy1", G2 = "local-gloopy2";
/** The page's part with Coder's side made up: `chats[id]` = its events; `turns` = what was started. */
function here({ store = new Map() } = {}) {
  const win = {}, h = { chats: {}, turns: [], asked: [], trustAnswer: false, refuse: false, n: 0, answers: [], stopped: [], card: { type: "permission", pid: "p1", lines: ["ls"] }, store, folders: [{ path: "/w/shop", trusted: false }, { path: "/w/blog", trusted: true }], needs: new Set() };
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  vm.runInNewContext(SRC, { window: win, document: { addEventListener() {} }, history: {}, location: {}, localStorage, setTimeout: () => 1, clearTimeout() {}, queueMicrotask, console, URL, encodeURIComponent, JSON, Date, Math, Object, Array, Set, Map, Promise, String, Number });
  const S = { projects: [G, G2].map((id) => ({ id, gloopy: { name: "Money" } })) }, LT = new Map();
  h.S = S; h.LT = LT;
  h.C = win.makeGloopyCoder({ S, LT, ENDING: new Set(), call: async (p) => { const id = decodeURIComponent(p.split("/")[2]); return h.chats[id] ? { status: 200, data: { project: { id, title: h.chats[id].title }, events: h.chats[id].events } } : { status: 404 }; },
    turn: async (id, o) => { if (h.refuse) return false; h.turns.push([id, o]); if (o.fromGloopy) { LT.set(id, {}); h.chats[id].events.push({ type: "chatmsg", text: o.text }); } return true; },
    scratch: async () => ({ path: "/scratch/" + ++h.n, trusted: true }), waiting: (id) => h.needs.has(id), evs: (id) => (h.chats[id] || { events: [] }).events, card: (id) => (h.needs.has(id) ? h.card : null), answer: async (id, a) => { h.answers.push([id, a]); return { ok: true }; }, stop: async (id) => { h.stopped.push(id); LT.delete(id); return true; }, title: (p) => p.title, told() {}, reattach: async () => {}, gone: async (id) => !h.chats[id], free: () => true,
    create: async (folder) => { const id = "local-c" + Object.keys(h.chats).length; h.chats[id] = { folder, events: [] }; return { project: { id } }; }, named: (p, t) => { h.chats[p.id].title = t; },
    folder: async (n) => h.folders.find((f) => f.path === n || f.path.endsWith("/" + n)) || null, askTrust: async (f) => { h.asked.push(f.path); return h.trustAnswer; } });
  h.end = (id, e = { type: "done", text: "Built." }) => { LT.delete(id); h.chats[id].events.push(e); };
  h.start = (title, more = {}, g = G) => h.C.ask(g, { op: "start", title, task: "Build " + title, ...more });
  h.state = async (id) => (await h.C.states([id]))[id];
  return h;
}

test("GX1 three open at once and five asks since the person's last word", async () => {
  const h = here(), a = await h.start("One"); await h.start("Two"); await h.start("Three", {}, G2);
  assert.match((await h.start("Four")).error, /3 of these open already/); assert.equal(Object.keys(h.chats).length, 3, "one cap for all the Mates");
  for (let i = 0; i < 3; i++) { h.end(a.chat); assert.ok((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).ok); }
  h.end(a.chat); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).error, /5 times/);
  await h.C._tick(); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).error, /5 times/, "its outcome doesn't start the count again");
  h.C.person(G); assert.ok((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).ok);
});

test("GX2 the outcome is told once, to the Mate that asked; not while it can't be sent, and not lost then", async () => {
  const h = here(), a = await h.start("One"), told = () => h.turns.filter(([, o]) => o.byCoder);
  await h.C._tick(); assert.equal(told().length, 0, "still working");
  h.end(a.chat); h.refuse = true; await h.C._tick(); assert.equal(told().length, 0); h.refuse = false; await h.C._tick(); await h.C._tick();
  assert.equal(told().length, 1); assert.equal(told()[0][0], G); assert.deepEqual({ ...told()[0][1].byCoder }, { chat: a.chat, title: "One", state: "done", text: "Built." }); assert.equal(told()[0][1].nobody, true, "no word of the person's");
  const b = await h.start("Two"); h.end(b.chat, { type: "stopped", text: "Stopped." }); await h.C._tick(); assert.equal(told().at(-1)[1].shown, "Coder stopped on “Two”");
  // (Kept on the computer: a page opened later tells it too.)
  const c = await h.start("Three"); h.end(c.chat); const again = here({ store: h.store }); again.chats = h.chats; await again.C._tick(); assert.equal(again.turns.length, 1); assert.equal(again.turns[0][1].byCoder.title, "Three");
});

test("GX3 a folder never trusted: no chat and no work before the person's yes; a no ends it, frees its place and is told; Open asks again", async () => {
  const h = here(), a = await h.start("Shop", { folder: "shop" });
  assert.equal(a.state, "needs"); assert.deepEqual({ ...(await h.state(a.chat)) }, { title: "Shop", state: "needs", kind: "trust" }); await h.C._tick();
  assert.deepEqual([h.turns.length, h.asked.length, Object.keys(h.chats).length], [0, 0, 0], "never asked or answered by itself"); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "yes, trust it" })).error, /only they can give it/);
  await h.C.trust(a.chat); assert.deepEqual(h.asked, ["/w/shop"]); assert.equal((await h.state(a.chat)).state, "stopped"); assert.equal(Object.keys(h.chats).length, 0);
  await h.C._tick(); assert.match(h.turns[0][1].byCoder.text, /did not trust the folder/); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "go" })).error, /did not trust/);
  h.trustAnswer = true; await h.C.trust(a.chat); assert.equal(h.chats["local-c0"].folder, "/w/shop"); assert.equal(h.turns.at(-1)[1].text, "Build Shop"); assert.equal((await h.state(a.chat)).state, "working", "the old bubble still finds it");
  assert.equal((await h.start("Blog", { folder: "blog" })).state, "working"); assert.match((await h.start("X", { folder: "nowhere" })).error, /knows no folder/);
});

test("GX4 a question of Coder's is only the person's; a follow-up while it works is held; a deleted chat; another's chats are not reached", async () => {
  const h = here(), a = await h.start("One"); assert.equal(h.turns[0][1].fromGloopy, "Money");
  const held = await h.C.ask(G, { op: "send", chat: a.chat, message: "also blue" }); assert.equal(held.state, "waiting"); assert.equal(h.turns.length, 1); h.end(a.chat); await h.C._tick(); assert.equal(h.turns[1][1].text, "also blue"); assert.equal(h.turns.length, 2, "not told as done before it");
  h.needs.add(a.chat); assert.equal((await h.state(a.chat)).state, "needs"); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "allow it" })).error, /only they can give it/); h.needs.clear();
  assert.match((await h.C.ask(G2, { op: "send", chat: a.chat, message: "x" })).error, /no chat with that id/); assert.match((await h.C.ask(a.chat, { op: "state" })).error, /only a Mate/, "a Coder chat can't");
  h.S.projects = [{ id: "local-other", gloopy: { name: "Theirs" } }]; const n = h.turns.length; h.end(a.chat); await h.C._tick(); assert.equal(h.turns.length, n, "another account on this computer"); assert.deepEqual({ ...(await h.C.states([a.chat])) }, {});
  h.S.projects = [{ id: G, gloopy: { name: "Money" } }]; delete h.chats[a.chat]; assert.equal((await h.state(a.chat)).state, "deleted"); await h.C._tick(); assert.equal(h.turns.length, n, "nothing told of it"); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "x" })).error, /deleted that chat/);
});

test("GX5 its card and its result reach the Mate's chat; the person's answer goes on; stop; one app, one chat (2026-12-25)", async () => {
  const h = here(), a = await h.start("Tracker"), P = "https://gofarther.dev/page/" + "a".repeat(22); h.chats[a.chat].events.push({ type: "bash", verb: "Wrote", command: "C:\\w\\index.html" });
  assert.equal((await h.state(a.chat)).now, "Wrote index.html"); h.needs.add(a.chat); const s = await h.state(a.chat); assert.deepEqual([s.state, s.kind, s.card.pid], ["needs", "permission", "p1"]);
  assert.ok((await h.C.answer(a.chat, { pid: "p1", choice: "yes" })).ok); assert.equal(h.answers.length, 1); assert.ok((await h.C.answer("local-c9", { pid: "p1", choice: "yes" })).error); assert.equal(h.answers.length, 1, "only of its own chats"); h.needs.clear();
  h.chats[a.chat].events.push({ type: "page", id: "x", title: "Tracker", version: 1, pageLink: P }, { type: "page", id: "x", title: "Tracker", version: 2, pageLink: P }); h.end(a.chat); await h.C._tick();
  assert.deepEqual(JSON.parse(JSON.stringify(h.turns.at(-1)[1].byCoder.pages)), [{ id: "x", title: "Tracker", version: 2, link: P, shared: false }]);
  assert.match((await h.start("tracker")).error, /already have a chat “Tracker”/); assert.equal(Object.keys(h.chats).length, 1);
  await h.C.ask(G, { op: "send", chat: a.chat, message: "blue" }); const n = h.turns.length; assert.equal((await h.C.ask(G, { op: "stop", chat: a.chat })).state, "stopped"); assert.deepEqual(h.stopped, [a.chat]); await h.C._tick(); assert.equal(h.turns.length, n, "not told as news");
  assert.match((await h.C.ask(G2, { op: "stop", chat: a.chat })).error, /no chat with that id/);
  // (Stopped halfway, 2026-12-30: what was already sent, and what may have been, is told.)
  h.end(a.chat); h.C.person(G); const m = await h.start("Mails"), step = (id, to, r) => h.chats[m.chat].events.push({ type: "bash", id, tool: "connector", verb: "Used", command: "Mail: send", input: JSON.stringify({ to }) }, ...(r ? [{ type: "result", id, ...r }] : []));
  step("1", "ana", { code: 0 }); step("2", "bob", { code: -1 }); step("3", "carl", { code: 1, output: "The connection was lost. " + MAY_HAVE_RUN });
  h.chats[m.chat].events.push({ type: "agent", id: "4", background: true, description: "chase invoices", apps: true }, { type: "agent", id: "5", background: false, description: "in the chat already", apps: true }, { type: "note", workflow: "w1", text: "Workflow tidy", wfView: { runId: "w1", name: "tidy", apps: true } }); h.end(m.chat, { type: "stopped", text: "Stopped." });
  const said = (await h.C.ask(G, { op: "stop", chat: m.chat })).text;
  assert.match(said, /not undone: Mail: send \(.*ana.*\)\.\nStopped while an app[^:]*: Mail: send \(.*bob[^.]*Mail: send \(.*carl/);
  assert.match(said, /in the background[^:]*: chase invoices; tidy\.$/); assert.equal(said.replace(/’/g, "'").slice(said.indexOf("Already")), stoppedWords(h.chats[m.chat].events), "the same words as for a cloud chat");
});

test("GX6 files go with the task, never into the browser's store; lost by a reload, that is said (2026-12-25)", async () => {
  const f = [{ name: "plan.txt", data: "TW9uIGxlZ3M=" }], h = here(), a = await h.start("One", { attach: f }); assert.deepEqual(JSON.parse(JSON.stringify(h.turns[0][1].localFiles)), [{ name: "plan.txt", size: 9, data: f[0].data }]);
  await h.C.ask(G, { op: "send", chat: a.chat, message: "also this", attach: f }); assert.ok(![...h.store.values()].join().includes(f[0].data)); h.end(a.chat);
  const again = here({ store: h.store }); again.chats = h.chats; await again.C._tick(); assert.equal(again.turns[0][1].localFiles, undefined); assert.match(again.turns[0][1].text, /^also this\n\n\(A file meant to come with this could not be passed on/);
  h.trustAnswer = true; const b = await h.start("Shop", { folder: "shop", attach: f }); await h.C.trust(b.chat); assert.equal(h.turns.at(-1)[1].localFiles.length, 1, "kept while the folder waits for its yes");
});

test("GX7 a Decline on Coder's card ends its work, and the Mate on the computer is told which step it was, as one in the cloud is; a note, or Coder's own no, is not said as the reason (2026-12-30)", async () => {
  const end = (h, a, answer) => { h.chats[a.chat].events.push({ type: "permission", pid: "p1", tool: "bash", what: "npm publish" }, { type: "permanswer", pid: "p1", ...answer }, { type: "result", id: "b1", code: -1, ran: false, output: "Not run: you said no." }); h.end(a.chat, { type: "interrupted" }); };
  for (const [answer, said] of [[{ choice: "no" }, true], [{ choice: "no", comment: "Later" }, false], [{ choice: "no", setting: "Commands" }, false], [{ choice: "yes" }, false]]) {
    const h = here(), a = await h.start("Shop"); end(h, a, answer); await h.C._tick(); const told = h.turns.at(-1)[1].byCoder; assert.equal(told.state, "stopped");
    assert.equal(/owner said no to this step: npm publish\./.test(told.text), said, JSON.stringify(answer)); assert.equal(/owner said no to this step: npm publish\./.test(stoppedWords(h.chats[a.chat].events)), said, "the same in the cloud");
  }
});
