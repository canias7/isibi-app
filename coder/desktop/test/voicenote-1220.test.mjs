// VOICE MODE, THREE FIXES FROM A LIVE VOICE → CODER TEST (owner-approved, 2026-12-20).
//   1. The voice read our retell note out loud: "Coder's report on what was sent has come back now: it is finished, so this is
//      the moment to say how it went. The file was created …". A report now goes in two parts: what to do with it only in
//      response.create's `instructions` (marked "INSTRUCTION, never say any of this aloud"), and the report's facts alone as a
//      conversation item. The rules say never to say text in brackets or marked as a note; a cheap guard logs a defect when the
//      voice's own words carry one of our instruction phrases.
//   2. "It's working in a new scratch folder" when the last trusted folder was reused: start_chat's answer has `where`, and the
//      instructions say "a new scratch folder" only with scratch: true.
//   3. On New chat the voice called send_to_chat first and got an error: the instructions and tool descriptions say start_chat,
//      and send_to_chat on New chat now starts the chat the same way, with a note.
// No network, no paid call: the WebSocket, the page, the audio and the clock are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const T = require("../voice-tools.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

const ANSWER = { chat: "c1", kind: "answer", title: "Create a file", text: "Create a file finished", asked: "Create list.txt with buy milk", answer: "Created `list.txt` with exactly \"buy milk\"." };
const GUIDANCE = /Tell the person|in your own words|never say|Say what happened|INSTRUCTION|has come back now|this is the moment|material for you|not to read out|ask them|Say exactly that|offer to look again/i;

test("VNO-1 the retell's guidance is only in the instructions, marked; the item carries only the result", () => {
  for (const r of [ANSWER, { ...ANSWER, answer: "" }, { ...ANSWER, answer: "", unread: true }, { chat: "c1", kind: "needs", card: { kind: "permission", tool: "write", what: "to do.txt", pid: "p1" } }, { chat: "c1", kind: "needs", card: { kind: "plan", plan: "1. Write it" } }, { chat: "c1", kind: "failed", why: "disk full" }, { kind: "screen", screen: "done", text: "Exported." }, { kind: "screen", screen: "needs", need: "allow", text: "Go Farther wants to use Figma. Allow?" }]) {
    const ins = L.retell(r), it = L.retellItem(r);
    assert.ok(ins.startsWith("INSTRUCTION, never say any of this aloud. "), ins);
    assert.match(ins, /say only the result, in the person's terms/);
    assert.equal(it.type, "conversation.item.create");
    assert.equal(it.item.type, "message");
    assert.equal(it.item.role, "user");
    assert.equal(it.item.content.length, 1);
    const text = it.item.content[0].text;
    assert.doesNotMatch(text, GUIDANCE, "no guidance in the content: " + text);
    assert.match(text, /^(CODER'S|SCREEN HELPER'S) REPORT\nSTATUS: /);
  }
  // The live test's words are gone from what is sent; the facts are in the item, not the instructions.
  const ins = L.retell(ANSWER), text = L.retellItem(ANSWER).item.content[0].text;
  assert.doesNotMatch(ins, /has come back now|this is the moment to say how it went/);
  assert.doesNotMatch(ins, /buy milk|list\.txt/);
  assert.match(text, /Coder's answer:\nCreated `list\.txt` with exactly "buy milk"\./);
  // The resume question is an instruction too, marked the same way.
  assert.ok(L.resumeAsk("count to ten").startsWith("INSTRUCTION, never say any of this aloud. "));
});

test("VNO-2 the rules: never say bracketed or marked text aloud; only the result in the person's terms", () => {
  assert.match(L.INSTRUCTIONS, /Never say aloud any text in brackets, or anything marked as a note, instruction, report or status \(INSTRUCTION, CODER'S REPORT, STATUS, END OF \.\.\.\): those are for you only\. Say only the result, in the person's terms, like "Done, to do\.txt has call mom\."/);
  assert.match(L.instructionsFor({}), /Never say aloud any text in brackets/);
});

test("VNO-3 the guard: our instruction phrases in the voice's own words are found; plain results are not", () => {
  assert.equal(L.noteSaid("Coder's report on what was sent has come back now: it is finished, so this is the moment to say how it went. The file was created."), "has come back now");
  assert.equal(L.noteSaid("CODER'S REPORT. STATUS: done."), "CODER'S REPORT");
  assert.equal(L.noteSaid("Tell the person now, in your own words: done."), "Tell the person now");
  for (const ok of ["Done, to do.txt has call mom.", "It wants to create the file to do.txt. Okay?", "It couldn't push: the branch is protected.", "The status bar is fixed.", "", null]) assert.equal(L.noteSaid(ok), "", String(ok));
});

test("VNO-4 start_chat's answer has where; the rules tie \"a new scratch folder\" to scratch: true", async () => {
  let reply = { ok: true, chat: "c9", title: "Create a file", folder: "2026-12-20-4e7a28f8", model: "Grok 4.7", effort: "Medium", mode: "manual" };
  const tools = T.makeVoiceTools({ page: async () => reply, looks: {}, target: () => "" });
  // (The live test's case: the last trusted folder reused, no scratch flag.)
  let r = JSON.parse(await tools.run("start_chat", { request: "Create to do.txt" }));
  assert.equal(r.where, "the folder 2026-12-20-4e7a28f8");
  assert.equal(r.scratch, undefined);
  reply = { ...reply, folder: "/Users/me/.coder/chats/2026-12-20-aaaa1111", scratch: true };
  r = JSON.parse(await tools.run("start_chat", { request: "Create to do.txt" }));
  assert.equal(r.where, "a new scratch folder");
  // The page's own where is kept as it is.
  reply = { ok: true, chat: "c9", folder: "x", where: "the folder app" };
  assert.equal(JSON.parse(await tools.run("start_chat", { request: "go" })).where, "the folder app");
  assert.equal(T.whereWords({ folder: "C:\\Users\\me\\proj\\" }), "the folder proj");
  assert.equal(T.whereWords({}), "");
  // The rules and the tool's description.
  assert.match(L.INSTRUCTIONS, /Say "a new scratch folder" only when the answer has scratch: true; otherwise it is an existing folder: name it by where or its last part \("in the folder 2026-12-20"\), never call it new or scratch\./);
  assert.doesNotMatch(L.INSTRUCTIONS, /When start_chat's answer has scratch: true, no folder was picked/, "the old unconditional line is gone");
  const start = T.TOOL_DEFS.find((d) => d.name === "start_chat");
  assert.match(start.description, /The answer's where says where it works; it is a new scratch folder only when the answer has scratch: true\./);
  // The page: where in vmStart's answer, "a new scratch folder" only when it made one.
  const page = readFileSync(join(here, "..", "..", "public", "coder.js"), "utf8");
  const i = page.indexOf("async function vmStart(a)"), body = page.slice(i, page.indexOf("\n  }\n", i));
  assert.match(body, /const where = scratch \? 'a new scratch folder' : 'the folder ' \+ String\(f\.name \|\| f\.path \|\| ''\)\.split\(\/\[\\\\\/\]\/\)\.filter\(Boolean\)\.pop\(\);/);
  assert.match(body, /return \{ ok: true, chat, title, folder: f\.name \|\| f\.path, where, \.\.\.\(scratch \? \{ scratch: true \} : \{\}\)/);
});

test("VNO-5 New chat: the rules and descriptions say start_chat; send_to_chat there starts the chat, same answer with a note", async () => {
  assert.match(L.INSTRUCTIONS, /While you are talking in New chat, the person's request always goes to start_chat, never send_to_chat; from then on you are talking in that chat\. send_to_chat is only for a chat that already exists/);
  const send = T.TOOL_DEFS.find((d) => d.name === "send_to_chat"), start = T.TOOL_DEFS.find((d) => d.name === "start_chat");
  assert.match(send.description, /^Only for a chat that already exists \(never while you are talking in New chat: use start_chat there\)\./);
  assert.match(start.description, /^While you are talking in New chat, ALWAYS use this for the person's request \(never send_to_chat\)/);
  const asked = [];
  const tools = T.makeVoiceTools({ page: async (op, a) => { asked.push([op, a]); return op === "start" ? { ok: true, chat: "c9", title: "To do", folder: "2026-12-20-4e7a28f8" } : { ok: true }; }, looks: {}, target: () => "" });
  const r = JSON.parse(await tools.run("send_to_chat", { text: "Create to do.txt with call mom" }, { words: "make a to do file that says call mom" }));
  assert.equal(asked.length, 1);
  assert.equal(asked[0][0], "start", "started, as start_chat does");
  assert.match(asked[0][1].request, /^Create to do\.txt with call mom/);
  assert.match(asked[0][1].request, /make a to do file that says call mom/, "the person's own words go with it, as with start_chat");
  assert.equal(asked[0][1].text, undefined);
  assert.equal(r.ok, true); assert.equal(r.chat, "c9"); assert.equal(r.where, "the folder 2026-12-20-4e7a28f8");
  assert.match(r.note, /You were talking in New chat, so this started the chat \(as start_chat does\); you are talking in it now\./);
  assert.equal(r.error, undefined);
  // start_chat itself has no note; in a chat, send_to_chat sends as before.
  assert.equal(JSON.parse(await tools.run("start_chat", { request: "x" })).note, undefined);
  const t2 = T.makeVoiceTools({ page: async (op, a) => { asked.push([op, a]); return { ok: true }; }, looks: {}, target: () => "c1" });
  assert.deepEqual(JSON.parse(await t2.run("send_to_chat", { text: "go" })), { ok: true });
  assert.deepEqual(asked.at(-1), ["send", { text: "go", chat: "c1" }]);
});

// ── IN CHROMIUM: the overlay with a fake realtime socket, a fake page and clock ──
async function until(p, fn, arg, tries = 400) { for (let i = 0; i < tries; i++) { if (await p.evaluate(fn, arg)) return; await p.clock.runFor(5); } throw new Error("waited too long: " + fn); }
function fakes() {
  const log = { sent: [], closed: 0, tools: [], warn: [] };
  window.__log = log;
  const w = console.warn.bind(console); console.warn = (...a) => { log.warn.push(a.join(" ")); w(...a); };
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: false }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Create a file" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => ({ token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }),
    tool: async (name) => { log.tools.push(name); return JSON.stringify({ ok: true }); }, tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: noop, onPick: noop, onReport: (f) => { window.__report = f; }, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor() { this.readyState = 0; window.__ws = this; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; log.closed++; }
  }
  window.WebSocket = FakeWS;
  class FakeCtx {
    constructor() { this.currentTime = 0; this.outputLatency = 0; this.destination = {}; this.audioWorklet = { addModule: async () => {} }; window.__ctx = this; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    createAnalyser() { return { fftSize: 0, connect() {}, getByteTimeDomainData(a) { a.fill(128); } }; }
    createBuffer(ch, n, rate) { return { duration: n / rate, copyToChannel() {} }; }
    createBufferSource() { const s = { connect() {}, start() {}, stop() {} }; return s; }
    createMediaStreamSource() { return { connect() {} }; }
    close() {}
  }
  window.AudioContext = FakeCtx;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic in tests"); };
  window.__ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
}

test("VNO-ov the overlay sends the report as a plain item, then response.create with the marked instructions; a note said aloud is logged as a defect, nothing on screen", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await b.newPage();
    await p.clock.install();
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await until(p, () => !!(window.VoiceOverlay && window.__open));
    await p.evaluate(() => { window.__open(); window.VoiceOverlay.S.still = true; });
    await until(p, () => window.VoiceOverlay.S.open);
    await p.evaluate(() => { if (!window.__ctx) new window.AudioContext(); });
    await p.evaluate((r) => window.__report(r), ANSWER);
    await p.clock.runFor(500);
    await until(p, () => window.__log.sent.some((m) => m.type === "response.create" && m.response));
    const sent = await p.evaluate(() => window.__log.sent);
    const k = sent.findIndex((m) => m.type === "response.create" && m.response);
    const item = sent[k - 1];
    assert.equal(item.type, "conversation.item.create", "the report's item comes right before the response.create");
    assert.equal(item.item.role, "user");
    assert.deepEqual(item.item.content, [{ type: "input_text", text: L.reportBlock(ANSWER) }]);
    assert.doesNotMatch(item.item.content[0].text, GUIDANCE);
    assert.equal(sent[k].response.instructions, L.retell(ANSWER));
    assert.ok(sent[k].response.instructions.startsWith("INSTRUCTION, never say any of this aloud."));
    assert.doesNotMatch(sent[k].response.instructions, /buy milk/, "the facts are not in the instructions");
    // The voice reads our note out: a defect, logged; the Transcript is untouched by it (no UI).
    const before = await p.evaluate(() => document.body.innerText);
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r1" } }); window.__ev({ type: "response.output_audio_transcript.done", item_id: "i1", response_id: "r1", transcript: "Coder's report on what was sent has come back now: it is finished, so this is the moment to say how it went. The file was created with exactly the text call mom." }); window.__ev({ type: "response.done", response: { id: "r1" } }); });
    const d = await p.evaluate(() => window.VoiceOverlay.S.defects);
    assert.equal(d.length, 1);
    assert.equal(d[0].phrase, "has come back now");
    assert.ok((await p.evaluate(() => window.__log.warn)).some((w) => /\[voice defect\] read an instruction aloud/.test(w)));
    assert.equal(await p.evaluate(() => document.body.innerText), before, "nothing shown");
    // A plain answer is no defect.
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r2" } }); window.__ev({ type: "response.output_audio_transcript.done", item_id: "i2", response_id: "r2", transcript: "Done, to do.txt has call mom." }); window.__ev({ type: "response.done", response: { id: "r2" } }); });
    assert.equal((await p.evaluate(() => window.VoiceOverlay.S.defects)).length, 1);
  } finally { await b.close(); }
});
