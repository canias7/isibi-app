// SAID ONCE AFTER A STOP (owner 2026-12-20: "after a stop it says the result twice"). Live: the voice said "Stopped. Before
// stopping, it had changed game.html once." from stop_chat2's answer (done_before_stop), then retold the stopped turn's
// CODER'S REPORT ("Stopped part-way ... changed game.html"). Now that report is marked seen and not retold, unless it saw more
// done than the stop's answer said; other turns' and other chats' reports are kept.
// No network, no paid call, no Electron: main.js's own voiceOwn, run with fakes.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const L = require("../voice-logic.js");
const VT = require("../voice-tools.js");
const MAIN = readFileSync(new URL("../main.js", import.meta.url), "utf8");

// main.js's voiceOwn, as written there, with fakes for what it reads.
const SRC = (() => { const a = MAIN.indexOf("async function voiceOwn(line) {"); const b = MAIN.indexOf("\nasync function voiceTake()", a); assert.ok(a > 0 && b > a); return MAIN.slice(a, b); })();
function harness(reads) {
  const seen = [];
  const voiceStopped = new Map(), voiceSent = new Map();
  const voicePage = { ask: async (op, o) => { const r = reads[o.chat]; return typeof r === "function" ? r(o) : r; } };
  const voiceReports = { seen: (c) => seen.push(c) };
  const voiceOwn = new Function("VL", "voicePage", "voiceSent", "voiceStopped", "voiceReports", SRC + "\nreturn voiceOwn;")(L, voicePage, voiceSent, voiceStopped, voiceReports);
  return { voiceOwn, voiceStopped, voiceSent, seen };
}
const line = (chat = "c1") => ({ chat, kind: "answer", title: "Game night" });
const GAME = { changed: ["game.html"], steps: ["edited game.html"] };

test("SS-1 the stopped turn's report is not retold when stop_chat2's answer already said what was done", async () => {
  const h = harness({ c1: { found: true, asked: "Add a scoreboard", answer: "Adding the scoreboard to game.html now.", stopped: true, did: GAME } });
  h.voiceStopped.set("c1", { did: GAME });
  assert.equal(await h.voiceOwn(line()), null);
  assert.deepEqual(h.seen, ["c1"], "marked seen, so it never comes back");
  assert.equal(h.voiceStopped.has("c1"), false);
  // The same with the voice's own message waiting for that turn.
  const h2 = harness({ c1: { found: true, asked: "Add a scoreboard", answer: "", did: GAME } });
  h2.voiceStopped.set("c1", { did: GAME }); h2.voiceSent.set("c1", ["Add a scoreboard"]);
  assert.equal(await h2.voiceOwn(line()), null);
  assert.deepEqual(h2.seen, ["c1"]);
  // Nothing done, said as "nothing yet" by the stop's answer, and nothing in the report either.
  const h3 = harness({ c1: { found: true, asked: "x", answer: "" } });
  h3.voiceStopped.set("c1", { did: { changed: [], steps: [] } });
  assert.equal(await h3.voiceOwn(line()), null);
});

test("SS-2 told when the report saw more done than the stop's answer said", async () => {
  const h = harness({ c1: { found: true, asked: "Add a scoreboard", answer: "", did: { changed: ["game.html", "style.css"], steps: [] } } });
  h.voiceStopped.set("c1", { did: GAME });
  const r = await h.voiceOwn(line());
  assert.ok(r && r.stopped === true);
  assert.match(L.reportBlock(r), /Done before the stop: changed 2 files: game\.html and style\.css/);
  assert.deepEqual(h.seen, ["c1"]);
  // The stop's answer didn't know (no did): the report's facts are new.
  const h2 = harness({ c1: { found: true, asked: "x", answer: "", did: GAME } });
  h2.voiceStopped.set("c1", { did: null });
  const r2 = await h2.voiceOwn(line());
  assert.ok(r2 && r2.stopped === true);
  assert.match(L.reportBlock(r2), /Done before the stop: changed 1 file: game\.html/);
});

test("SS-3 other turns and other chats are never lost", async () => {
  // Two of the voice's messages ended together, one stopped: the merged report is still told.
  const h = harness({ c1: (o) => (o.voiceText === "first" ? { found: true, asked: "first", answer: "Done: made game.html." } : { found: true, asked: "second", answer: "", stopped: true, did: GAME }) });
  h.voiceStopped.set("c1", { did: GAME }); h.voiceSent.set("c1", ["first", "second"]);
  const r = await h.voiceOwn(line());
  assert.ok(r, "kept");
  assert.match(r.answer, /Done: made game\.html\./);
  // Another chat's report, with no stop of its own: told as before, the stop on c1 untouched.
  const h2 = harness({ c2: { found: true, asked: "y", answer: "All set." } });
  h2.voiceStopped.set("c1", { did: GAME });
  const r2 = await h2.voiceOwn(line("c2"));
  assert.equal(r2.answer, "All set.");
  assert.equal(r2.stopped, undefined);
  assert.equal(h2.voiceStopped.has("c1"), true);
  // A turn that wasn't stopped: told.
  const h3 = harness({ c1: { found: true, asked: "z", answer: "Renamed it.", did: GAME } });
  assert.equal((await h3.voiceOwn(line())).answer, "Renamed it.");
  // An unreadable report is never dropped.
  const h4 = harness({ c1: null });
  h4.voiceStopped.set("c1", { did: GAME });
  const r4 = await h4.voiceOwn(line());
  assert.ok(r4 && r4.unread === true && r4.stopped === true);
});

test("SS-4 stopAlreadyTold, and stop_chat2's answer still says done_before_stop", async () => {
  assert.equal(L.stopAlreadyTold({ kind: "answer", did: GAME }, { did: GAME }), true);
  assert.equal(L.stopAlreadyTold({ kind: "answer" }, { did: GAME }), true);
  assert.equal(L.stopAlreadyTold({ kind: "answer", did: { changed: ["a.txt"] } }, { did: GAME }), false);
  assert.equal(L.stopAlreadyTold({ kind: "answer", unread: true }, { did: GAME }), false);
  assert.equal(L.stopAlreadyTold({ kind: "needs", did: GAME }, { did: GAME }), false);
  assert.equal(L.stopAlreadyTold(null, { did: GAME }), false);
  const tools = VT.makeVoiceTools({ page: async () => ({ ok: true, wasRunning: true, did: GAME }), target: () => "c1" });
  const out = JSON.parse(await tools.run("stop_chat2", "{}"));
  assert.equal(out.done_before_stop, "changed 1 file: game.html");
});
