// VOICE MODE, NO NUDGES AND A CLEAN INTERRUPT (owner-approved, 2026-12-20, from a live test's realtime frames).
//   1. No nudges: after short silences the voice spoke up by itself ("Sounds like you might've gone quiet. Need anything?",
//      "Still waiting on that folder. Take your time.", "Didn't catch a word there. You still with me?"). Each came right after
//      xAI's input_audio_buffer.timeout_triggered: the session had asked for it with turn_detection.idle_timeout_ms (the
//      "one check-in" of 2026-12-18). Now the timer is always off, the instructions say never to fill a silence, and an answer
//      nobody asked for and no speech started is cancelled and never played. Our own code sends response.create only for a
//      tool's output after the person's turn and for a report to retell; the dead-line probe is a session.update.
//   2. A clean interrupt: talked over, the app sent response.cancel and xAI said "Cancellation failed: no active response
//      found" (its server VAD had cancelled the answer itself, 40 ms before). Now the playback stops and the truncate (with the
//      ms played) goes at once; response.cancel follows only if that answer is still in progress CANCEL_WAIT_MS later.
// No network, no paid call: the WebSocket, the audio, the microphone and the clock are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const OV = readFileSync(join(here, "..", "voice-overlay.js"), "utf8");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

test("VQ-1 the session: xAI's idle timer (its proactive check-in) is off on every connection; the check-in machinery is gone", () => {
  assert.deepEqual(L.sessionUpdate({}).session.turn_detection, { type: "server_vad", idle_timeout_ms: null });
  assert.deepEqual(L.sessionUpdate({ idleMs: 10_000 }).session.turn_detection, { type: "server_vad", idle_timeout_ms: null }, "an old caller can't turn it on");
  assert.deepEqual(L.idleOff(), { type: "session.update", session: { turn_detection: { type: "server_vad", idle_timeout_ms: null } } });
  for (const k of ["IDLE_MS", "AFTER_CHECKIN_MS", "IDLE_GRACE_MS", "idleUpdate", "makeIdle"]) assert.equal(L[k], undefined, k + " is gone");
  assert.doesNotMatch(OV, /W\.idle|mayCheckIn|expectIdle|rearmOff|idle_timeout_ms:\s*\d/);
});

test("VQ-2 the instructions: never speak first or fill a silence; after answering, wait quietly; no check-in line left", () => {
  assert.match(L.INSTRUCTIONS, /Never speak first and never fill a silence\./);
  assert.match(L.INSTRUCTIONS, /Talk only when the person has just spoken to you, or when you are given Coder's report, the screen Model's report or a question to ask them\./);
  assert.match(L.INSTRUCTIONS, /Then wait quietly for as long as the silence lasts: don't check in or ask if they are still there\./);
  assert.doesNotMatch(L.INSTRUCTIONS, /prompted to check in|Anything else\?|Still there\?/);
  assert.doesNotMatch(L.INSTRUCTIONS, /Claude|Anthropic/);
});

test("VQ-3 our own code: response.create only through W.ask, for a tool's output, a report or the lost question after a drop; the dead-line probe is a session.update", () => {
  const creates = OV.split("\n").filter((l) => /type: "response\.create"/.test(l) && !/^\s*\/\//.test(l));
  assert.equal(creates.length, 4, creates.join("\n"));
  assert.equal(creates.filter((l) => /instructions: L\.resumeAsk\(/.test(l)).length, 1, "the lost question after a dropped line (askResume, 2026-12-20)");
  for (const l of creates) assert.match(l, /W\.ask\(\{ type: "response\.create"/);
  assert.equal(creates.filter((l) => /S\.callsInResponse = false; (if \(S\.loudCall\) )?W\.ask/.test(l)).length, 2, "after a tool's output (the person's own turn goes on; not after a plain ok, live test 2026-12-20)");
  assert.equal(creates.filter((l) => /instructions: L\.retell\(r\)/.test(l)).length, 1, "a report to retell (askRetell)");
  assert.match(OV, /W\.probeBy = Date\.now\(\) \+ L\.PROBE_MS; W\.send\(\{ type: "session\.update", session: \{ audio: \{ output: \{ speed:/);
  assert.ok(L.CANCEL_WAIT_MS >= 200 && L.CANCEL_WAIT_MS <= 1000);
});

// ── IN CHROMIUM: the overlay with a fake realtime socket ──
async function until(p, fn, arg, tries = 400) { for (let i = 0; i < tries; i++) { if (await p.evaluate(fn, arg)) return; await p.clock.runFor(5); } throw new Error("waited too long: " + fn); }
function fakes() {
  const log = { sent: [], closed: 0, tools: [], sources: 0 };
  window.__log = log;
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: true }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Tabs test" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => ({ token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }),
    tool: async (name) => { log.tools.push(name); return JSON.stringify({ ok: true }); }, tts: async () => null, sample: async () => null,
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
  let s = ""; for (let i = 0; i < 48000; i++) s += "\0"; window.__sec = btoa(s);
  window.__ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
  window.__delta = (item, response) => window.__ev({ type: "response.output_audio.delta", item_id: item, response_id: response, delta: window.__sec });
}
async function page(b) {
  const p = await b.newPage();
  await p.clock.install();
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await until(p, () => !!(window.VoiceOverlay && window.__open));
  await p.evaluate(() => { window.__open(); window.VoiceOverlay.S.still = true; });
  await until(p, () => window.VoiceOverlay.S.open);
  // (The AudioContext normally comes with the microphone; the tests' stand-in, so audio can "play".)
  await p.evaluate(() => { if (!window.__ctx) new window.AudioContext(); });
  await p.clock.runFor(500);
  await until(p, () => window.__log.sent.length > 0);
  return p;
}
const types = (xs) => xs.map((m) => m.type).filter((t) => t !== "input_audio_buffer.append");

test("VQ-ov1 silence: no response.create across minutes, the probe and the timers; xAI's idle event and any unasked answer are cancelled, never played or kept", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await page(b);
    const mark = () => p.evaluate(() => window.__log.sent.length);
    const since = (k) => p.evaluate((x) => window.__log.sent.slice(x), k);
    let log = await p.evaluate(() => window.__log);
    assert.deepEqual(log.sent[0].session.turn_detection, { type: "server_vad", idle_timeout_ms: null }, "the idle timer is said off on connect");
    // The person says something; the voice answers it (never cancelled).
    let n = await mark();
    await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.speech_started" }); window.__ev({ type: "input_audio_buffer.speech_stopped" }); window.__ev({ type: "response.created", response: { id: "r1" } }); window.__delta("i1", "r1"); window.__ev({ type: "response.output_audio_transcript.done", item_id: "i1", response_id: "r1", transcript: "Hey, doing well." }); window.__ev({ type: "response.done", response: { id: "r1" } }); });
    assert.ok(!(await since(n)).some((m) => m.type === "response.cancel"), "the answer to the person is never cancelled");
    // A minute of silence: nothing from us but keep-alive audio; no response.create, no idle timer turned on.
    n = await mark();
    for (let i = 0; i < 6; i++) await p.clock.runFor(10_000);
    let s = await since(n);
    assert.ok(!s.some((m) => m.type === "response.create"), "no response.create after silence: " + JSON.stringify(types(s)));
    assert.ok(!s.some((m) => m.session && m.session.turn_detection && m.session.turn_detection.idle_timeout_ms), "the idle timer is never turned on");
    // The dead-line probe: the person talks (the microphone), stops, xAI says nothing back: a session.update, never response.create.
    n = await mark();
    await p.evaluate(() => { const loud = new Float32Array(480).fill(0.3); window.__loud = loud; });
    for (let i = 0; i < 40; i++) { await p.evaluate(() => window.VoiceOverlay.hear(window.__loud)); await p.clock.runFor(20); }
    for (let i = 0; i < 80; i++) { await p.evaluate(() => window.VoiceOverlay.hear(new Float32Array(480))); await p.clock.runFor(20); }
    await p.clock.runFor(L.HEARD_MS + 500);
    s = await since(n);
    assert.ok(s.some((m) => m.type === "session.update" && m.session.audio && m.session.audio.output && !m.session.instructions), "the probe went out: " + JSON.stringify(types(s)));
    assert.ok(!s.some((m) => m.type === "response.create"), "the probe never asks for an answer");
    await p.evaluate(() => window.__ev({ type: "session.updated" })); // (the line is alive)
    // xAI's idle event comes anyway: the silent turn's answer is cancelled, its audio not played, its words not kept.
    n = await mark();
    const src0 = await p.evaluate(() => window.__log.sources);
    await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.timeout_triggered" }); window.__ev({ type: "input_audio_buffer.committed" }); window.__ev({ type: "response.created", response: { id: "rq" } }); window.__delta("iq", "rq"); window.__ev({ type: "response.output_audio_transcript.done", item_id: "iq", response_id: "rq", transcript: "Sounds like you might've gone quiet. Need anything?" }); window.__ev({ type: "response.done", response: { id: "rq", status: "cancelled" } }); });
    s = await since(n);
    assert.deepEqual(s, [L.idleOff(), { type: "response.cancel", response_id: "rq" }], "the timer is said off again and the check-in is cancelled");
    assert.equal(await p.evaluate(() => window.__log.sources), src0, "its audio is never played");
    assert.ok(!(await p.evaluate(() => window.VoiceOverlay.S.history.map((h) => h.text))).some((t) => /gone quiet/.test(t)), "and it isn't kept in the Transcript");
    // An answer nobody asked for, with no idle event and no speech: cancelled too.
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "response.created", response: { id: "ru" } }));
    assert.deepEqual(await since(n), [{ type: "response.cancel", response_id: "ru" }]);
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "ru", status: "cancelled" } }));
    // The voice calls a tool for the person: the app's response.create for its output is asked, and its answer is kept.
    n = await mark();
    await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.speech_started" }); window.__ev({ type: "response.created", response: { id: "rt" } }); window.__ev({ type: "response.function_call_arguments.done", name: "list_chats", call_id: "k1", arguments: "{}" }); window.__ev({ type: "response.done", response: { id: "rt" } }); });
    await until(p, () => window.__log.sent.some((m) => m.type === "response.create"));
    await p.evaluate(() => window.__ev({ type: "response.created", response: { id: "rt2" } }));
    s = await since(n);
    assert.equal(s.filter((m) => m.type === "response.create").length, 1);
    assert.ok(!s.some((m) => m.type === "response.cancel"), "an answer the app asked for is not cancelled");
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "rt2" } }));
    // Coder's report comes: retold (one response.create), and then silence again stays silent.
    n = await mark();
    await p.evaluate(() => window.__report({ chat: "c1", kind: "answer", title: "Tabs test", text: "Tabs test finished" }));
    await p.clock.runFor(300);
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "rr" } }); window.__ev({ type: "response.done", response: { id: "rr" } }); });
    for (let i = 0; i < 3; i++) await p.clock.runFor(10_000);
    s = await since(n);
    assert.equal(s.filter((m) => m.type === "response.create").length, 1, "only the report's retelling: " + JSON.stringify(types(s)));
    assert.ok(!s.some((m) => m.type === "response.cancel"));
  } finally { await b.close(); }
});

test("VQ-ov2 talked over: stop and truncate at once with the ms played; response.cancel only if that answer is still in progress CANCEL_WAIT_MS later", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await page(b);
    const mark = () => p.evaluate(() => window.__log.sent.length);
    const since = (k) => p.evaluate((x) => window.__log.sent.slice(x).filter((m) => m.type !== "input_audio_buffer.append"), k);
    // xAI's VAD cancels the answer itself (as in the live frames): our cancel never goes, so no "no active response" error.
    await p.evaluate(() => { window.__ctx.currentTime = 0; window.VoiceOverlay.S.asked++; window.__ev({ type: "response.created", response: { id: "a1" } }); for (let i = 0; i < 3; i++) window.__delta("x1", "a1"); window.__ctx.currentTime = 1.02; });
    let n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    assert.deepEqual(await since(n), [{ type: "conversation.item.truncate", item_id: "x1", content_index: 0, audio_end_ms: 1000 }], "truncate at once, with the ms really played");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.aiBusy), true);
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "a1", status: "cancelled" } }));
    await p.clock.runFor(L.CANCEL_WAIT_MS + 200);
    assert.ok(!(await since(n)).some((m) => m.type === "response.cancel"), "no cancel for an answer xAI already ended");
    // Late audio of that answer is dropped.
    const src = await p.evaluate(() => window.__log.sources);
    await p.evaluate(() => window.__delta("x1", "a1"));
    assert.equal(await p.evaluate(() => window.__log.sources), src);
    // An answer still in progress after the wait: the fallback cancel goes, with its id, once.
    await p.evaluate(() => { window.__ctx.currentTime = 10; window.VoiceOverlay.S.asked++; window.__ev({ type: "response.created", response: { id: "a2" } }); window.__delta("x2", "a2"); window.__ctx.currentTime = 10.5; });
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    await p.clock.runFor(L.CANCEL_WAIT_MS - 100);
    assert.ok(!(await since(n)).some((m) => m.type === "response.cancel"), "not before the wait");
    await p.clock.runFor(300);
    const s = await since(n);
    assert.deepEqual(s.filter((m) => m.type === "response.cancel"), [{ type: "response.cancel", response_id: "a2" }]);
    assert.equal(s[0].type, "conversation.item.truncate");
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "a2", status: "cancelled" } }));
    // Nothing playing and no answer in progress: nothing at all is sent.
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    await p.clock.runFor(L.CANCEL_WAIT_MS + 200);
    assert.deepEqual(await since(n), []);
    // xAI's "no active response" error, should it come, is never shown to the person.
    await p.evaluate(() => window.__ev({ type: "error", error: { type: "invalid_request_error", message: "Cancellation failed: no active response found" } }));
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.note), "");
  } finally { await b.close(); }
});
