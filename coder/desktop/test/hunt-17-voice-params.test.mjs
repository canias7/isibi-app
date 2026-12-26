// EVERY PARAMETER OF THE DESKTOP VOICE'S TOOLS AND SETTINGS (bug hunt, 2026-12-26): missing, empty, wrong type, at its limit and over.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), VT = require("../voice-tools.js"), VB = require("../voice-board.js"), V = require("../voice.js"), L = require("../voice-logic.js");
const MODELS = [{ id: "grok-4.7", name: "Grok 4.7", efforts: ["low", "medium", "high", "xhigh"], effort: "medium" }], CUR = { model: "grok-4.7", effort: "medium", mode: "manual" };
const CHATS = [{ chat: "a", title: "Отчёт за май" }, { chat: "b", title: "Café menu" }, { chat: "c", title: "買い物メモ" }, { chat: "d", title: "Fix the login" }, { chat: "e", title: "Fix the footer" }];

test("H17-P1 a chat is found by its name in any language, with or without its accents", () => {
  for (const [q, want] of [["отчёт за май", "a"], ["Отчёт", "a"], ["café menu", "b"], ["cafe menu", "b"], ["買い物メモ", "c"], ["the login chat", "d"], ["d", "d"], ["Fix the login", "d"]]) assert.equal(VB.matchChat(CHATS, q).chat, want, q);
  assert.equal(VB.matchChat(CHATS, "fix").ambiguous.length, 2); for (const q of ["", null, undefined, {}, "nothing like it", "!!!", "x".repeat(5000)]) assert.equal(VB.matchChat(CHATS, q).none, true, String(q).slice(0, 20));
  assert.equal(VB.matchChat(null, "x").none, true); assert.equal(VB.matchChat(CHATS, "this chat").noOpen, true); assert.equal(VB.matchChat(CHATS, "this chat", "b").chat, "b");
});
test("H17-P2 a setting the voice asks for that there is none of is refused in words, never answered with ok and nothing changed", () => {
  for (const a of [{ effort: "max" }, { mode: "bypass" }, { model: "nobody" }, { effort: 5 }]) { const r = V.mergePick(CUR, a, MODELS); assert.ok(r.error, JSON.stringify(a)); assert.ok(r.error.length < 200); }
  { const r = V.mergePick(CUR, { mode: "auto" }, MODELS, { autoOff: true }); assert.equal(r.pick.mode, "manual"); assert.match(r.note, /Auto is turned off/); }
  for (const [a, k, v] of [[{ effort: "xhigh" }, "effort", "xhigh"], [{ mode: "plan" }, "mode", "plan"], [{ model: "grok" }, "model", "grok-4.7"], [{ effort: "" }, "effort", "medium"], [{}, "mode", "manual"], [null, "mode", "manual"]]) assert.equal(V.mergePick(CUR, a, MODELS).pick[k], v, JSON.stringify(a));
  // (A kept effort another model has not: that model's own, as when the person picks the model.)
  assert.equal(V.mergePick({ ...CUR, effort: "xhigh" }, { model: "small" }, [...MODELS, { id: "small", name: "Small", efforts: ["low"], effort: "low" }]).pick.effort, "low");
});
test("H17-P3 the voice's sound: speed 0.7 to 1.5, volume 0 to 100, a voice there is; anything else becomes one", () => {
  for (const [v, w] of [[0.7, 0.7], [0.69, 0.7], [1.5, 1.5], [1.51, 1.5], [99, 1.5], [-1, 0.7], ["fast", 1], [NaN, 1], [undefined, 1], [null, 1]]) assert.equal(V.cleanSettings({ speed: v }).speed, w, "speed " + v);
  for (const [v, w] of [[0, 0], [-1, 0], [100, 100], [101, 100], [49.6, 50], ["loud", 80], [undefined, 80], [null, 80]]) assert.equal(V.cleanSettings({ volume: v }).volume, w, "volume " + v);
  for (const v of ["", "Eve", 5, "nobody", null]) assert.equal(V.cleanSettings({ voice: v }).voice, "eve"); assert.equal(V.cleanSettings({ alwaysConnected: "yes" }).alwaysConnected, false);
});
test("H17-P4 every tool with nothing, the wrong kind of thing and far too much: an answer in JSON each time, never a crash", async () => {
  const seen = [], t = VT.makeVoiceTools({ page: async (op, a) => { seen.push([op, a]); return { ok: true }; }, match: async (q) => VB.matchChat(CHATS, q), screen: async () => JSON.stringify({ ok: true }), target: () => "d", app: async () => ({ ok: true }) });
  for (const n of [...VT.toolNames(), "do_on_screen", "answer_screen_task", "stop_screen_task", "nothing", "", null, "__proto__"]) for (const a of ["", "{", "[]", "null", "5", "{}", undefined, { chat: 5, text: 5, request: [], choice: {}, accept: "yes" }, JSON.stringify({ text: "x".repeat(200_000), chat: "x".repeat(200_000) })]) { const out = await t.run(n, a); assert.equal(typeof JSON.parse(out), "object", n + " " + String(a).slice(0, 20)); assert.ok(out.length <= 12_000); }
});
test("H17-P5 a long answer read out: what is too long is cut at a word's place, says so, and is still an answer the voice can read", async () => {
  const make = (r) => VT.makeVoiceTools({ page: async () => r, target: () => "d" });
  const long = JSON.parse(await make({ status: "idle", answer: 'line "quoted"\n'.repeat(900), waitingOn: { pid: "p1", what: "Run it" } }).run("read_chat2", "{}")); assert.match(long.answer, /…$/); assert.equal(long.cut, true); assert.equal(long.waitingOn.pid, "p1"); assert.equal(L.awaitsAnswer(JSON.stringify(long)), true);
  const rows = JSON.parse(await make({ chats: Array.from({ length: 300 }, (_, i) => ({ chat: "c" + i, title: "A chat about a thing " + i, status: "idle" })) }).run("list_chats", "{}")); assert.ok(rows.chats.length > 50 && rows.chats.length < 300); assert.equal(rows.cut, true);
  const exact = JSON.parse(await make({ answer: "short" }).run("read_chat2", "{}")); assert.deepEqual(exact, { answer: "short" });
});
test("H17-P6 the line's times, to the moment: ten quiet seconds, two minutes for an answer, five with Always connected, half an hour at the longest", () => {
  const up = (o) => { const l = L.makeLine(o); assert.equal(l.step({ now: 0, talking: true }), "connect"); return l; };
  let l = up({}); assert.equal(l.step({ now: L.QUIET_MS - 1 }), null); assert.equal(l.step({ now: L.QUIET_MS }), "disconnect");
  l = up({}); assert.equal(l.step({ now: L.ANSWER_WAIT_MS - 1, quiet: L.quietFor(true) }), null); assert.equal(l.step({ now: L.ANSWER_WAIT_MS, quiet: L.quietFor(true) }), "disconnect");
  l = up({ alwaysConnected: true }); assert.equal(l.step({ now: L.ALWAYS_IDLE_MS - 1 }), null); assert.equal(l.step({ now: L.ALWAYS_IDLE_MS }), "disconnect"); assert.equal(l.step({ now: L.ALWAYS_IDLE_MS + 1 }), null, "not again by itself");
  l = up({}); assert.equal(l.step({ now: L.LINE_MAX_MS - 1, talking: true }), null); assert.equal(l.step({ now: L.LINE_MAX_MS, talking: true }), "disconnect");
});
