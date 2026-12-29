// TWO FIXES FROM LIVE VOICE TESTS (2026-12-20):
//   VS-A  a mode asked for before a new chat: start_chat takes mode, model and effort; New chat's own settings are kept for the
//         next start_chat; change_settings says which chat it changed
//   VS-B  a stopped turn: its report says STATUS: stopped with what was really done (from the chat's steps); stop_chat2's answer
//         says what was done before the stop, or "nothing yet"; the voice never guesses
// No network, no paid call, no Electron: fakes only, and the page's functions taken from coder.js.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const V = require("../voice.js");
const L = require("../voice-logic.js");
const VT = require("../voice-tools.js");
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const PAGE = readFileSync(new URL("../../public/coder.js", import.meta.url), "utf8");
const MAIN = src("main.js");

globalThis.fetch = async () => { throw new Error("a real network call was made in a test"); };

function grab(head) {
  const i = PAGE.indexOf(head);
  assert.ok(i >= 0, "coder.js has " + head);
  if (/\{ [^\n]*\}$/.test(PAGE.slice(i, PAGE.indexOf("\n", i)))) return PAGE.slice(i, PAGE.indexOf("\n", i));
  const end = PAGE.indexOf("\n  }", i);
  return PAGE.slice(i, end + 4);
}
const PAGE_FNS = new Function([grab("function vmAsked(x) {"), grab("function vmSaid(x) {"), grab("function vmTurnAnswer(evs, voiceText) {"), grab("function vmTurnDid(turn) {"), "return { vmTurnAnswer, vmTurnDid };"].join("\n"))();
const MODELS = [{ id: "grok-4.7", name: "Grok 4.7", efforts: ["low", "medium", "high", "xhigh"], effort: "medium" }];
const memFs = () => { const files = {}; return { files, readFileSync: (f) => { if (!(f in files)) throw new Error("none"); return files[f]; }, writeFileSync: (f, t) => { files[f] = t; }, mkdirSync: () => {} }; };

// ── VS-A ──
test("VS-A1 New chat's own settings are kept for the next start: set while talking in New chat, used by the chat it starts", () => {
  const picks = V.makePicks("/x/voice-picks.json", memFs());
  picks.set("old-chat", { model: "grok-4.7", effort: "medium", mode: "manual" });
  picks.set("", { model: "grok-4.7", effort: "medium", mode: "manual" });
  // The live test's order: "Switch to Plan mode" while in the old chat changes only that chat …
  const onOld = V.mergePick(picks.get("old-chat"), { mode: "plan" }, MODELS);
  picks.set("old-chat", onOld.pick);
  assert.equal(picks.get("").mode, "manual", "New chat's own settings are untouched by a change in another chat");
  // … while a change made in New chat is New chat's pending settings, and the chat it starts takes them.
  const onNew = V.mergePick(picks.get(""), { mode: "plan", effort: "high" }, MODELS);
  picks.set("", onNew.pick);
  picks.adopt("local-new1");
  assert.deepEqual(picks.get("local-new1"), { model: "grok-4.7", effort: "high", mode: "plan" });
  // Checks: an unknown model is refused; Auto stays out while the person turned it off; a name's start finds the model.
  assert.match(V.mergePick(picks.get(""), { model: "gpt" }, MODELS).error, /no model called gpt/);
  assert.equal(V.mergePick({ model: "grok-4.7", effort: "low", mode: "manual" }, { mode: "auto" }, MODELS, { autoOff: true }).pick.mode, "manual");
  assert.equal(V.mergePick({}, { model: "grok" }, MODELS).modelName, "Grok 4.7");
  assert.equal(V.asksPick({ request: "x" }), false);
  assert.equal(V.asksPick({ request: "x", mode: "plan" }), true);
});

test("VS-A2 start_chat takes mode, model and effort; they go to the page's start, and main.js makes them New chat's settings first", async () => {
  const def = VT.TOOL_DEFS.find((t) => t.name === "start_chat");
  assert.deepEqual(def.parameters.properties.mode.enum, ["manual", "plan", "auto"]);
  assert.ok(def.parameters.properties.model && def.parameters.properties.effort);
  assert.deepEqual(def.parameters.required, ["request"]);
  assert.match(def.description, /pass it here/);
  const seen = [];
  const tools = VT.makeVoiceTools({ page: async (op, a) => { seen.push([op, a]); return { ok: true, chat: "c9", folder: "/f/proj" }; }, target: () => "" });
  const r = JSON.parse(await tools.run("start_chat", JSON.stringify({ request: "Plan adding goodbye.txt", mode: "plan" })));
  assert.equal(r.ok, true);
  assert.deepEqual(seen[0], ["start", { request: "Plan adding goodbye.txt", mode: "plan" }]);
  // main.js: the start's settings become New chat's own before the pick is read and sent with the start.
  assert.match(MAIN, /if \(op === "start" && V\.asksPick\(a\)\) \{ const set = await voiceChangePick\("", a\); if \(set\.error\) return set; \}\n  if \(op === "start" \|\| op === "send"/);
  assert.match(MAIN, /async function voiceChangePick\(chat, a\) \{\n  const m = V\.mergePick\(await voicePickFor\(chat\), a, voiceModels\(\)/);
});

test("VS-A3 change_settings says which chat it changed; the instructions and descriptions say how to start a new chat in a mode", () => {
  assert.match(MAIN, /changed: voiceTarget\.chat \? "the chat \\"" \+ voiceTarget\.title \+ "\\" only" : "New chat: the next start_chat uses these"/);
  const cs = VT.TOOL_DEFS.find((t) => t.name === "change_settings").description;
  assert.match(cs, /To start a new chat in a mode, pass the mode to start_chat, or switch_chat to New chat first and then change_settings/);
  // (2026-12-20: shortened with the rest of the instructions.)
  assert.match(L.INSTRUCTIONS, /the person's request always goes to start_chat \(with the mode, model or effort they said\)/);
  assert.match(L.INSTRUCTIONS, /change_settings only changes the chat you are talking in\./);
});

// ── VS-B ──
const ASKED = { type: "chatmsg", kind: "voice", text: "Create twenty files, one at a time." };
test("VS-B1 the page: Stop's note counts as stopped, and what was done is read from the turn's own steps", () => {
  const { vmTurnAnswer, vmTurnDid } = PAGE_FNS;
  // The live test: stopped before any file was made.
  const none = vmTurnAnswer([ASKED, { type: "bash", id: "b1", tool: "write", verb: "Wrote", command: "/p/one.txt" }, { type: "note", text: "Stopped." }], "");
  assert.equal(none.stopped, true, "the note \"Stopped.\" the page adds on Stop");
  assert.deepEqual(none.did, { changed: [], steps: [] }, "a step with no result (cut off) was not done");
  // Two files written, one command run, one refused.
  const evs = [ASKED,
    { type: "bash", id: "b1", tool: "write", verb: "Wrote", command: "/p/one.txt" }, { type: "result", id: "b1", code: 0, output: "" },
    { type: "bash", id: "b2", tool: "write", verb: "Wrote", command: "/p/two.txt" }, { type: "result", id: "b2", code: 0, output: "" },
    { type: "bash", id: "b3", command: "ls" }, { type: "result", id: "b3", code: 0, output: "one.txt" },
    { type: "bash", id: "b4", tool: "write", command: "/p/three.txt" }, { type: "result", id: "b4", code: -1, ran: false, output: "Not run" },
    { type: "bash", id: "h1", agent: "a1", tool: "write", command: "/p/helper.txt" }, { type: "result", id: "h1", agent: "a1", code: 0 },
    { type: "stopped" }];
  const t = vmTurnAnswer(evs, "");
  assert.equal(t.stopped, true);
  assert.deepEqual(t.did, { changed: ["one.txt", "two.txt"], steps: ["wrote one.txt", "wrote two.txt", "ran `ls`"] });
  assert.deepEqual(vmTurnDid([]), { changed: [], steps: [] });
  // The page's read and stop pass it on.
  assert.match(PAGE, /\.\.\.\(t\.stopped \? \{ stopped: true, did: t\.did \} : \{\}\)/);
  assert.match(PAGE, /return \{ ok: true, wasRunning: was, \.\.\.\(was \? \{ did: vmTurnAnswer\(vmEvents\(id\)\.evs, ''\)\.did \} : \{\}\) \};/);
});

test("VS-B2 the stopped turn's report says STATUS: stopped with the real list, never \"done\"", () => {
  const line = { chat: "c1", kind: "answer", title: "Files" };
  const nothing = L.ownReport(line, { found: true, asked: "Create twenty files", answer: "", stopped: true, did: { changed: [], steps: [] } }, "Create twenty files");
  const b = L.reportBlock(nothing);
  assert.match(b, /\nSTATUS: stopped\n/);
  assert.doesNotMatch(b, /STATUS: done/);
  assert.match(b, /\nDone before the stop: nothing yet\nEND OF CODER'S REPORT$/);
  const two = L.reportBlock(L.ownReport(line, { found: true, asked: "x", answer: "Making them now.", stopped: true, did: { changed: ["one.txt", "two.txt"], steps: ["wrote one.txt", "wrote two.txt", "ran `ls`"] } }, "x"));
  assert.match(two, /STATUS: stopped/);
  assert.match(two, /Done before the stop: changed 2 files: one\.txt and two\.txt; ran ls/);
  assert.match(L.retell(nothing), /It was stopped: say so, and say only what the report gives as done before the stop; never guess what it made\./);
  // The app's own mark: a turn the voice stopped is reported as stopped even when the page's read didn't see the stop.
  const plain = L.ownReport(line, { found: true, asked: "x", answer: "" }, "x");
  assert.match(L.reportBlock(plain), /STATUS: done/);
  const marked = L.withStop(plain, { did: { changed: [], steps: [] } });
  assert.match(L.reportBlock(marked), /STATUS: stopped[\s\S]*Done before the stop: nothing yet/);
  assert.match(L.reportBlock(L.withStop(plain, { did: null })), /Done before the stop: not known from here/);
  assert.match(MAIN, /if \(op === "stop" && r && r\.ok && a && a\.chat && r\.wasRunning !== false\) voiceStopped\.set\(String\(a\.chat\), \{ did: r\.did \|\| null \}\);/);
  // (Since 2026-12-20 the stopped turn's report is not retold when stop_chat2's answer already said it: stopsaid-1220.)
  assert.match(MAIN, /const st = voiceStopped\.get\(line\.chat\); voiceStopped\.delete\(line\.chat\);[\s\S]{0,200}out = VL\.withStop\(out, st\);/);
});

test("VS-B3 stop_chat2's answer says what was done before the stop, or nothing yet; the instructions forbid guessing", async () => {
  const answers = [{ ok: true, wasRunning: true, did: { changed: [], steps: [] } }, { ok: true, wasRunning: true, did: { changed: ["one.txt"], steps: ["wrote one.txt"] } }, { ok: true, wasRunning: false }, { ok: true, wasRunning: true }];
  const tools = VT.makeVoiceTools({ page: async () => answers.shift(), target: () => "c1" });
  assert.deepEqual(JSON.parse(await tools.run("stop_chat2", "{}")), { ok: true, done_before_stop: "nothing yet" });
  assert.deepEqual(JSON.parse(await tools.run("stop_chat2", "{}")), { ok: true, done_before_stop: "changed 1 file: one.txt" });
  assert.deepEqual(JSON.parse(await tools.run("stop_chat2", "{}")), { ok: true, note: "It wasn't working on anything." });
  assert.match(JSON.parse(await tools.run("stop_chat2", "{}")).done_before_stop, /^not known yet: check with read_chat2/);
  assert.match(VT.TOOL_DEFS.find((t) => t.name === "stop_chat2").description, /done_before_stop/);
  assert.match(L.INSTRUCTIONS, /Never guess what Coder did: say only what a tool's answer or report states \(after stop_chat2, its done_before_stop\)/);
  // (2026-12-20, live: after an approval the voice checked read_chat2 twice by itself; it waits for the report now.)
  assert.match(L.INSTRUCTIONS, /wait quietly for its report: it comes by itself\. Call read_chat2 only when the person asks\./);
});
