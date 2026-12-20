// VOICE MODE, TWO FIXES FROM A LIVE TEST (owner-approved, 2026-12-20).
//   1. The voice's app question is asked in Go Farther's name: opening an app not on the Limited list said "Coder wants
//      to use Calculator. Allow?". The voice is Go Farther's screen control, so it says "Go Farther wants to use Calculator.
//      Allow?"; a chat's own question keeps "Coder wants…".
//   2. The voice no longer hangs up while waiting on its own question: after a tool result with `ask` or `needs` (or a Coder
//      approval read out), the line stays up ANSWER_WAIT_MS of quiet instead of QUIET_MS, then closes saying nothing more.
// No network, no paid call: the computer, the WebSocket, the audio and the clock are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const C = require("../computer.js");
const TT = require("../computer-tools.js");
const { makeComputer } = require("../computer-run.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

const limited = { mode: "limited", apps: ["Notes"], blocked: [] };

test("VW-1 the ask is in Go Farther's name for the voice, Coder's for a chat", () => {
  for (const [who, name] of [["voice", "Go Farther"], ["c1", "Coder"], ["", "Coder"]]) {
    assert.equal(C.decide({ settings: limited, app: { name: "Calculator" }, who }).why, name + " wants to use Calculator. Allow?");
    assert.match(C.decide({ settings: limited, app: { name: "Terminal" }, step: "type", who }).why, new RegExp("^" + name + " wants to type into Terminal\\."));
    assert.match(C.decide({ settings: limited, app: { name: "Terminal" }, who }).why, new RegExp("^" + name + " wants to use Terminal\\."));
  }
  // (2026-12-20: the person's answer is answer_screen_task, screen-agent.js.)
  const allow = require("../screen-agent.js").SCREEN_TOOL_DEFS.find((t) => t.name === "answer_screen_task");
  assert.match(allow.description, /Go Farther wants to use Excel\. Allow\?/);
  assert.doesNotMatch(allow.description, /Coder wants/);
});

test("VW-2 opening an app for the voice (the screen Model's step, caller voice): the question says Go Farther wants to use the app", async () => {
  let front = { name: "Finder" };
  const native = {
    available: () => ({ ok: true }), frontApp: async () => front, appAt: async () => front,
    openApp: async (n) => { front = { name: n }; return { ok: true }; },
    screenshot: async () => ({ png: Buffer.alloc(0), width: 1280, height: 800, bounds: { x: 0, y: 0, width: 1280, height: 800 } }),
    click: async () => {}, type: async () => {}, key: async () => {}, move: async () => {}, scroll: async () => {}, drag: async () => {},
  };
  let comp;
  try { comp = makeComputer({ native, settings: () => limited, isSelf: () => false, sleep: async () => {}, overlay: { show() {}, hide() {} } }); }
  catch (e) { assert.fail("makeComputer: " + e.message); }
  // (2026-12-20: the voice has no open_app2; the screen Model opens apps as the caller "voice".)
  const r = await comp.act("voice", "open_app", { name: "Calculator" });
  const ask = typeof r.ask === "string" ? r.ask : r.ask && r.ask.question;
  assert.equal(ask, "Go Farther wants to use Calculator. Allow?", JSON.stringify(r));
  assert.ok(L.awaitsAnswer({ ask }), "the voice now waits on that question");
});

test("VW-3 the waiting rules: ask / needs / a waiting step wait ANSWER_WAIT_MS; anything else QUIET_MS", () => {
  assert.equal(L.ANSWER_WAIT_MS, 120_000);
  assert.ok(L.ANSWER_WAIT_MS > L.QUIET_MS);
  assert.equal(L.quietFor(true), L.ANSWER_WAIT_MS);
  assert.equal(L.quietFor(false), L.QUIET_MS);
  assert.equal(L.awaitsAnswer(JSON.stringify({ ok: false, ask: "Go Farther wants to use Calculator. Allow?" })), true);
  assert.equal(L.awaitsAnswer({ needs: "a folder" }), true);
  assert.equal(L.awaitsAnswer({ waitingOn: { pid: "p1" } }), true);
  assert.equal(L.awaitsAnswer(JSON.stringify({ ok: true })), false);
  assert.equal(L.awaitsAnswer("not json"), false);
  assert.equal(L.awaitsAnswer(null), false);
  assert.deepEqual(L.ANSWER_TOOLS, ["answer_screen_task", "answer_approval", "approve_plan"]);
  // The line itself, with a fake clock: the longer quiet keeps it up past QUIET_MS, then closes it.
  for (const [awaiting, closesAt] of [[true, L.ANSWER_WAIT_MS], [false, L.QUIET_MS]]) {
    const line = L.makeLine();
    assert.equal(line.step({ now: 0, aiBusy: true }), null);
    assert.equal(line.step({ now: 0, report: true }), "connect");
    line.step({ now: 1_000, aiBusy: true }); // (the voice says its question)
    assert.equal(line.step({ now: 1_000 + L.QUIET_MS + 1_000, quiet: L.quietFor(awaiting) }), awaiting ? null : "disconnect");
    if (awaiting) {
      assert.equal(line.step({ now: 1_000 + closesAt - 1, quiet: L.quietFor(true) }), null);
      assert.equal(line.step({ now: 1_000 + closesAt, quiet: L.quietFor(true) }), "disconnect");
    }
  }
});

// ── IN CHROMIUM: the overlay with a fake realtime socket and clock ──
async function until(p, fn, arg, tries = 400) { for (let i = 0; i < tries; i++) { if (await p.evaluate(fn, arg)) return; await p.clock.runFor(5); } throw new Error("waited too long: " + fn); }
function fakes() {
  const log = { sent: [], closed: 0, tools: [], sources: 0 };
  window.__log = log;
  window.__toolOut = { do_on_screen: JSON.stringify({ ok: false, ask: "Go Farther wants to use Calculator. Allow?", text: "Not done yet: Go Farther wants to use Calculator. Allow?" }) };
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: false }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Tabs test" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => ({ token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }),
    tool: async (name) => { log.tools.push(name); return window.__toolOut[name] || JSON.stringify({ ok: true }); }, tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: noop, onPick: noop, onReport: (f) => { window.__report = f; }, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor() { this.readyState = 0; window.__ws = this; log.opened = (log.opened || 0) + 1; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; log.closed++; }
  }
  window.WebSocket = FakeWS;
  class FakeCtx {
    constructor() { this.currentTime = 0; this.outputLatency = 0; this.destination = {}; this.audioWorklet = { addModule: async () => {} }; window.__ctx = this; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    createAnalyser() { return { fftSize: 0, connect() {}, getByteTimeDomainData(a) { a.fill(128); } }; }
    createBuffer(ch, n, rate) { return { duration: n / rate, copyToChannel() {} }; }
    createBufferSource() { log.sources++; const s = { connect() {}, start() {}, stop() { s.stopped = true; } }; return s; }
    createMediaStreamSource() { return { connect() {} }; }
    close() {}
  }
  window.AudioContext = FakeCtx;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic in tests"); };
  window.__ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
}
async function page(b) {
  const p = await b.newPage();
  await p.clock.install();
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await until(p, () => !!(window.VoiceOverlay && window.__open));
  await p.evaluate(() => { window.__open(); window.VoiceOverlay.S.still = true; });
  await until(p, () => window.VoiceOverlay.S.open);
  await p.evaluate(() => { if (!window.__ctx) new window.AudioContext(); });
  // (A finished report connects the line; the voice retells it.)
  await p.evaluate(() => window.__report({ chat: "c1", kind: "answer", title: "Tabs test", text: "Tabs test finished" }));
  await p.clock.runFor(500);
  await until(p, () => window.__log.sent.length > 0);
  await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r0" } }); window.__ev({ type: "response.done", response: { id: "r0" } }); });
  return p;
}
// The person asks; the voice calls `tool` and then says its answer (the question, when the tool asked one).
async function callTool(p, name) {
  await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.speech_started" }); window.__ev({ type: "input_audio_buffer.speech_stopped" }); window.__ev({ type: "response.created", response: { id: "rt" } }); });
  await p.evaluate((n) => window.__ev({ type: "response.function_call_arguments.done", name: n, call_id: "k-" + n, arguments: "{}" }), name);
  await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "rt" } }));
  await until(p, () => window.__log.sent.some((m) => m.type === "response.create" && !m.response));
  await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "rq" } }); window.__ev({ type: "response.output_audio_transcript.done", item_id: "iq", response_id: "rq", transcript: "Calculator wants to open. Allow?" }); window.__ev({ type: "response.done", response: { id: "rq" } }); });
}

test("VW-ov1 a pending ask keeps the line open past QUIET_MS, then closes after ANSWER_WAIT_MS with no response.create", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await page(b);
    await callTool(p, "do_on_screen");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.awaiting), true, "the voice waits on its question");
    const n = await p.evaluate(() => window.__log.sent.length);
    await p.clock.runFor(L.QUIET_MS + 5_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 0, "still open past QUIET_MS");
    await p.clock.runFor(L.ANSWER_WAIT_MS - L.QUIET_MS - 10_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 0, "still open just before ANSWER_WAIT_MS");
    await p.clock.runFor(6_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 1, "closed after the longer wait");
    const after = await p.evaluate((k) => window.__log.sent.slice(k), n);
    assert.ok(!after.some((m) => m.type === "response.create"), "nothing extra said while waiting: " + JSON.stringify(after.map((m) => m.type)));
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.awaiting), false, "the wait is over once closed");
    assert.ok((await p.evaluate(() => window.VoiceOverlay.S.history.map((h) => h.text))).some((t) => /Allow\?/.test(t)), "the question stays in the history for the next connection");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.open), true, "the bubble stays");
  } finally { await b.close(); }
});

test("VW-ov2 no pending ask: the line closes at QUIET_MS as before; the person speaking or the answer tool ends the wait", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; }
  try {
    const p = await page(b);
    await callTool(p, "read_chat2");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.awaiting), false);
    await p.clock.runFor(L.QUIET_MS - 1_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 0);
    await p.clock.runFor(2_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 1, "closed at QUIET_MS");
    // A Coder approval read out waits too; the person answering (speech) ends the wait.
    await p.evaluate(() => window.__report({ chat: "c1", kind: "needs", title: "Tabs test", text: "Tabs test needs you", card: { pid: "p1" } }));
    await p.clock.runFor(500);
    await until(p, () => window.__log.opened >= 2 && window.__log.sent.some((m) => m.type === "response.create" && m.response));
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.awaiting), true, "a Coder question read out is waited on");
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.awaiting), false, "the person spoke");
    // An ask, then the answer tool: the wait ends.
    await callTool(p, "do_on_screen");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.awaiting), true);
    await callTool(p, "allow_app");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.awaiting), false, "allow_app answered it");
  } finally { await b.close(); }
});
