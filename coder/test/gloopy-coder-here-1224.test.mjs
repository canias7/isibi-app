// WHAT A LOCAL GLOOPY HANDS TO CODER, ITS RULES (2026-12-24; public/gloopy-coder.js makeGloopyCoder), with made-up chats and no app.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const SRC = readFileSync(new URL("../public/gloopy-coder.js", import.meta.url), "utf8");
const G = "local-gloopy1", G2 = "local-gloopy2";
/** The page's part with Coder's side made up: `chats[id]` = its events; `turns` = what was started. */
function here({ store = new Map() } = {}) {
  const win = {}, h = { chats: {}, turns: [], asked: [], trustAnswer: false, refuse: false, n: 0, store, folders: [{ path: "/w/shop", trusted: false }, { path: "/w/blog", trusted: true }], needs: new Set() };
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  vm.runInNewContext(SRC, { window: win, document: { addEventListener() {} }, history: {}, location: {}, localStorage, setTimeout: () => 1, clearTimeout() {}, queueMicrotask, console, URL, encodeURIComponent, JSON, Date, Math, Object, Array, Set, Map, Promise, String, Number });
  const S = { projects: [G, G2].map((id) => ({ id, gloopy: { name: "Money" } })) }, LT = new Map();
  h.S = S; h.LT = LT;
  h.C = win.makeGloopyCoder({ S, LT, ENDING: new Set(), call: async (p) => { const id = decodeURIComponent(p.split("/")[2]); return h.chats[id] ? { status: 200, data: { project: { id, title: h.chats[id].title }, events: h.chats[id].events } } : { status: 404 }; },
    turn: async (id, o) => { if (h.refuse) return false; h.turns.push([id, o]); if (o.fromGloopy) { LT.set(id, {}); h.chats[id].events.push({ type: "chatmsg", text: o.text }); } return true; },
    scratch: async () => ({ path: "/scratch/" + ++h.n, trusted: true }), waiting: (id) => h.needs.has(id), title: (p) => p.title, told() {}, reattach: async () => {}, gone: async (id) => !h.chats[id], free: () => true,
    create: async (folder) => { const id = "local-c" + Object.keys(h.chats).length; h.chats[id] = { folder, events: [] }; return { project: { id } }; }, named: (p, t) => { h.chats[p.id].title = t; },
    folder: async (n) => h.folders.find((f) => f.path === n || f.path.endsWith("/" + n)) || null, askTrust: async (f) => { h.asked.push(f.path); return h.trustAnswer; } });
  h.end = (id, e = { type: "done", text: "Built." }) => { LT.delete(id); h.chats[id].events.push(e); };
  h.start = (title, more = {}, g = G) => h.C.ask(g, { op: "start", title, task: "Build " + title, ...more });
  h.state = async (id) => (await h.C.states([id]))[id];
  return h;
}

test("GX1 three open at once and five asks since the person's last word", async () => {
  const h = here(), a = await h.start("One"); await h.start("Two"); await h.start("Three", {}, G2);
  assert.match((await h.start("Four")).error, /3 of these open already/); assert.equal(Object.keys(h.chats).length, 3, "one cap for all the Gloopys");
  for (let i = 0; i < 3; i++) { h.end(a.chat); assert.ok((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).ok); }
  h.end(a.chat); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).error, /5 times/);
  await h.C._tick(); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).error, /5 times/, "its outcome doesn't start the count again");
  h.C.person(G); assert.ok((await h.C.ask(G, { op: "send", chat: a.chat, message: "more" })).ok);
});

test("GX2 the outcome is told once, to the Gloopy that asked; not while it can't be sent, and not lost then", async () => {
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
  assert.match((await h.C.ask(G2, { op: "send", chat: a.chat, message: "x" })).error, /no chat with that id/); assert.match((await h.C.ask(a.chat, { op: "state" })).error, /only a Gloopy/, "a Coder chat can't");
  h.S.projects = [{ id: "local-other", gloopy: { name: "Theirs" } }]; const n = h.turns.length; h.end(a.chat); await h.C._tick(); assert.equal(h.turns.length, n, "another account on this computer"); assert.deepEqual({ ...(await h.C.states([a.chat])) }, {});
  h.S.projects = [{ id: G, gloopy: { name: "Money" } }]; delete h.chats[a.chat]; assert.equal((await h.state(a.chat)).state, "deleted"); await h.C._tick(); assert.equal(h.turns.length, n, "nothing told of it"); assert.match((await h.C.ask(G, { op: "send", chat: a.chat, message: "x" })).error, /deleted that chat/);
});
