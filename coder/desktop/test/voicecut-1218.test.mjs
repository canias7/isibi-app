// VOICE MODE, TALKED OVER (2026-12-18): when the person talks over the voice, the playback stops and the voice model is told
// what was really heard (response.cancel while the answer is still being made, then conversation.item.truncate with the ms
// played), late audio of that answer is dropped and its Transcript line is cut. No network, no paid call: the WebSocket and
// the audio clock are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

test("VCUT-1 the playhead counts what was played of each answer by the audio clock, not what was received", () => {
  const h = L.makePlayhead();
  h.add("i1", 0.02, 1); h.add("i1", 1.02, 1); h.add("i1", 2.02, 1); h.add("i2", 3.02, 0.5);
  assert.equal(h.heardMs("i1", 1.52), 1500);
  assert.equal(h.sentMs("i1"), 3000);
  assert.equal(h.heardMs("i2", 1.52), 0);
  assert.deepEqual(h.queued(1.52), ["i1", "i2"]);
  assert.deepEqual(h.queued(3.6), [], "nothing left to play");
  assert.equal(h.heardMs("i1", 10), 3000);
  h.add("", 4, 1); assert.deepEqual(h.queued(4.5), [], "audio with no item id is never cut");
  h.clear(); assert.equal(h.sentMs("i1"), 0);
});

test("VCUT-2 the messages: truncate with the item and the ms heard, never a cancel (xAI's VAD cancels; ours is a later fallback); nothing when idle, unknown or a force_message line", () => {
  assert.deepEqual(L.interruptMessages({ cut: [{ item: "i1", heardMs: 1500 }], generating: true }), [
    { type: "conversation.item.truncate", item_id: "i1", content_index: 0, audio_end_ms: 1500 },
  ], "no response.cancel in the immediate messages (live test 2026-12-20: 'Cancellation failed: no active response found')");
  assert.deepEqual(L.interruptMessages({ cut: [{ item: "i1", heardMs: 1500.4 }] }), [{ type: "conversation.item.truncate", item_id: "i1", content_index: 0, audio_end_ms: 1500 }]);
  assert.deepEqual(L.interruptMessages({ cut: [] }), [], "nothing was playing: nothing extra");
  assert.deepEqual(L.interruptMessages({ cut: [{ item: "", heardMs: 10 }] }), [], "no item id: nothing extra");
  assert.deepEqual(L.interruptMessages({ cut: [{ item: "f1", heardMs: 300, forced: true }] }), [], "a force_message line is never cut");
  assert.deepEqual(L.interruptMessages(), []);
  assert.ok(L.CANCEL_WAIT_MS >= 200 && L.CANCEL_WAIT_MS <= 1000);
});

test("VCUT-3 the Transcript line is cut to about the share heard, with a trailing … and no code marks", () => {
  assert.equal(L.cutTranscript("one two three four five six", 1500, 3000), "one two three\u2026");
  assert.equal(L.cutTranscript("Sure, the tests pass. Then I pushed it.", 1200, 3000), "Sure, the tests\u2026");
  assert.equal(L.cutTranscript("all of it", 2950, 3000), "all of it", "heard to the end: kept whole");
  assert.equal(L.cutTranscript("not a word", 0, 3000), "", "nothing heard: no line");
  assert.equal(L.cutTranscript("one two", 10, 3000), "one\u2026", "at least one word");
  assert.equal(L.cutTranscript("unknown length", 500, 0), "unknown length");
  assert.doesNotMatch(L.cutTranscript("one two three four", 1000, 3000), /[`*]/);
});

// Stands in for window.voiceApp, the WebSocket and the audio (a clock the test moves), before the page's scripts run.
function fakes() {
  const log = { sent: [], saved: [], sources: 0 };
  window.__log = log;
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: true }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Tabs test" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => ({ token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }),
    tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async (h) => { log.saved.push(h); return true; }, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor() { this.readyState = 0; window.__ws = this; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; }
  }
  window.WebSocket = FakeWS;
  class FakeCtx {
    constructor() { this.currentTime = 0; this.outputLatency = 0; this.destination = {}; this.audioWorklet = { addModule: async () => {} }; window.__ctx = this; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    createAnalyser() { return { fftSize: 0, connect() {}, getByteTimeDomainData(a) { a.fill(128); } }; }
    createBuffer(ch, n, rate) { return { duration: n / rate, copyToChannel() {} }; }
    createBufferSource() { log.sources++; const s = { connect() {}, start(at) { s.at = at; }, stop() { s.stopped = true; } }; return s; }
    createMediaStreamSource() { return { connect() {} }; }
    close() {}
  }
  window.AudioContext = FakeCtx;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic in tests"); };
  // One second of silence, as xAI sends it (16-bit PCM, 24 kHz, base64).
  let s = ""; for (let i = 0; i < 48000; i++) s += "\0"; window.__sec = btoa(s);
  window.__ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
  window.__delta = (item, response) => window.__ev({ type: "response.output_audio.delta", item_id: item, response_id: response, delta: window.__sec });
}

test("VCUT-ov the overlay: talked over mid-answer sends cancel then truncate with the ms played, drops late audio, cuts the line; idle sends nothing; force_message lines aren't cut", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await b.newPage();
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => window.VoiceOverlay && window.__open);
    await p.evaluate(() => window.__open());
    await p.waitForFunction(() => window.__ws && window.__ws.readyState === 1 && window.__log.sent.length > 0, null, { timeout: 4000 });
    const after = (n) => p.evaluate((k) => window.__log.sent.slice(k).filter((m) => m.type !== "input_audio_buffer.append"), n);
    const mark = () => p.evaluate(() => window.__log.sent.length);

    // Idle: the person talks, nothing was playing: nothing extra is sent.
    let n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    assert.deepEqual(await after(n), [], "no truncate when idle");

    // An answer still being made: 3 s received, 1.5 s played when the person talks.
    await p.evaluate(() => {
      window.__ev({ type: "response.created", response: { id: "r1" } });
      window.__ev({ type: "response.output_audio_transcript.delta", item_id: "i1", delta: "one two three four five six" });
      for (let i = 0; i < 3; i++) window.__delta("i1", "r1");
      window.__ctx.currentTime = 1.52;
    });
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    assert.deepEqual(await after(n), [
      { type: "conversation.item.truncate", item_id: "i1", content_index: 0, audio_end_ms: 1500 },
    ], "truncate at once with the item and the ms played; no cancel yet (xAI's VAD cancels it itself)");
    // Late audio of the cancelled answer is dropped.
    const before = await p.evaluate(() => window.__log.sources);
    await p.evaluate(() => { window.__delta("i1", "r1"); window.__delta("i1x", "r1"); });
    assert.equal(await p.evaluate(() => window.__log.sources), before, "late deltas are dropped");
    // The line comes after the cut: it is kept cut to about the heard half.
    await p.evaluate(() => {
      window.__ev({ type: "response.output_audio_transcript.done", item_id: "i1", transcript: "one two three four five six" });
      window.__ev({ type: "response.done", response: { id: "r1", status: "cancelled" } });
      window.__ev({ type: "error", error: { code: "response_cancel_not_active", message: "Cancellation failed: no active response found" } });
    });
    let hist = await p.evaluate(() => window.VoiceOverlay.S.history.filter((h) => h.who === "ai").map((h) => h.text));
    assert.deepEqual(hist, ["one two three\u2026"], "the transcript is cut");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.note), "", "a cancel xAI didn't need isn't shown as a problem");
    // (xAI's VAD ended that answer itself: our fallback cancel never follows.)
    await new Promise((r) => setTimeout(r, L.CANCEL_WAIT_MS + 150));
    assert.ok(!(await after(n)).some((m) => m.type === "response.cancel"), "no response.cancel once the answer is done");

    // A finished answer still playing (its line already kept): only truncate, no cancel; the kept line is cut.
    await p.evaluate(() => {
      window.__ctx.currentTime = 10;
      window.VoiceOverlay.S.asked++; // (an answer the app asked for: one nobody asked for is cancelled since 2026-12-20)
      window.__ev({ type: "response.created", response: { id: "r2" } });
      window.__delta("i2", "r2"); window.__delta("i2", "r2");
      window.__ev({ type: "response.output_audio_transcript.done", item_id: "i2", transcript: "Alpha beta gamma delta." });
      window.__ev({ type: "response.done", response: { id: "r2" } });
      window.__ctx.currentTime = 10.52;
    });
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    assert.deepEqual(await after(n), [{ type: "conversation.item.truncate", item_id: "i2", content_index: 0, audio_end_ms: 500 }], "cancel only while generating");
    hist = await p.evaluate(() => window.VoiceOverlay.S.history.filter((h) => h.who === "ai").map((h) => h.text));
    assert.equal(hist[1], "Alpha\u2026");
    // xAI's own cut words, when it sends them, win.
    await p.evaluate(() => window.__ev({ type: "conversation.item.truncated", item_id: "i2", content_index: 0, audio_end_ms: 500, transcript: "Alpha beta" }));
    hist = await p.evaluate(() => window.VoiceOverlay.S.history.filter((h) => h.who === "ai").map((h) => h.text));
    assert.equal(hist[1], "Alpha beta\u2026", "xAI's own cut words, ending with … (live test 2026-12-18)");

    // Audio with no item id: nothing extra (the playback still stops).
    await p.evaluate(() => { window.__ctx.currentTime = 20; window.VoiceOverlay.S.asked++; window.__ev({ type: "response.created", response: { id: "r3" } }); window.__ev({ type: "response.output_audio.delta", delta: window.__sec }); window.__ev({ type: "response.done", response: { id: "r3" } }); window.__ctx.currentTime = 20.3; });
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    assert.deepEqual(await after(n), [], "no item id: nothing extra");

    // A force_message line ("<chat> needs you."): never cancelled or cut, kept whole; the next answer's audio still plays.
    await p.evaluate(() => { window.__ctx.currentTime = 30; window.VoiceOverlay.alerted({ chat: "c2", title: "Login bug fix", state: "waiting" }); });
    n = await mark();
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "rf" } }); window.__delta("f1", "rf"); window.__delta("f1", "rf"); window.__ctx.currentTime = 30.5; });
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    assert.deepEqual(await after(n), [], "force_message lines aren't cut");
    hist = await p.evaluate(() => window.VoiceOverlay.S.history.filter((h) => h.who === "ai").map((h) => h.text));
    assert.ok(hist.includes("Login bug fix needs you."));
    const s0 = await p.evaluate(() => window.__log.sources);
    await p.evaluate(() => { window.VoiceOverlay.S.asked++; window.__ev({ type: "response.created", response: { id: "r4" } }); window.__delta("i4", "r4"); });
    assert.equal(await p.evaluate(() => window.__log.sources), s0 + 1, "a new answer's audio plays");
  } finally { await b.close(); }
});
