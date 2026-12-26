// THE VOICE'S LINE ON THE DESKTOP, WHEN THINGS GO WRONG (bug hunt, 2026-12-26; voice-overlay.js). No network, no paid call: the
// WebSocket, the pass, the microphone and the clock are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = !pw && "playwright not installed";

// ── IN CHROMIUM: the overlay with a fake realtime socket and a fake navigator.onLine ──
async function until(p, fn, arg, tries = 400) { for (let i = 0; i < tries; i++) { if (await p.evaluate(fn, arg)) return; await p.clock.runFor(5); } throw new Error("waited too long: " + fn); }
function fakes(opt) {
  const log = { sent: [], closed: 0, opened: 0, tokens: 0, sources: 0 };
  window.__log = log;
  window.__online = true;
  window.requestAnimationFrame = () => 0; // (no wave drawing: long stretches of the fake clock stay quick)
  window.__tokenOk = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => window.__online });
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: !!opt.always }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Count test" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => { log.tokens++; return window.__tokenOk ? { token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" } : { error: window.__why || "Voice couldn't connect. Try again." }; },
    tool: async () => JSON.stringify({ ok: true }), tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: (f) => { window.__closing = f; }, onPick: noop, onReport: (f) => { window.__report = f; }, onMute: (f) => { window.__mute = f; }, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor() { this.readyState = 0; window.__ws = this; log.opened++; setTimeout(() => { if (this.readyState === 0 && !window.__stuck) { this.readyState = 1; this.onopen && this.onopen(); } }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { if (this.readyState === 3) return; this.readyState = 3; log.closed++; setTimeout(() => this.onclose && this.onclose({ code: 1000 }), 1); }
    drop() { this.readyState = 3; this.onclose && this.onclose({ code: 1006 }); } // (closed by the network or the server)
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
  window.__net = (on) => { window.__online = on; window.dispatchEvent(new Event(on ? "online" : "offline")); };
  window.__note = () => document.getElementById("note").textContent;
  // The person's turn: speech, the commit and its words, and the answer starting (and, if `done`, finishing).
  window.__turn = (text, id, done) => {
    window.__ev({ type: "input_audio_buffer.speech_started" }); window.__ev({ type: "input_audio_buffer.speech_stopped" });
    window.__ev({ type: "input_audio_buffer.committed", item_id: "u-" + id });
    window.__ev({ type: "conversation.item.input_audio_transcription.completed", item_id: "u-" + id, transcript: text });
    window.__ev({ type: "response.created", response: { id } });
    if (done) window.__ev({ type: "response.done", response: { id, status: "completed" } });
  };
}
async function page(b, opt = {}) {
  const p = await b.newPage();
  await p.clock.install();
  await p.addInitScript(fakes, opt);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await until(p, () => !!(window.VoiceOverlay && window.__open));
  await p.evaluate(() => { window.__open(); window.VoiceOverlay.S.still = true; });
  await until(p, () => window.VoiceOverlay.S.open);
  await p.evaluate(() => { if (!window.__ctx) new window.AudioContext(); });
  await p.clock.runFor(500);
  return p;
}
async function talk(p, ms = 800) { for (let i = 0; i < ms / 50; i++) { await p.evaluate(() => window.VoiceOverlay.hear(new Float32Array(480).fill(0.3))); await p.clock.runFor(50); } }
async function hush(p, ms = 1600) { for (let i = 0; i < ms / 50; i++) { await p.evaluate(() => window.VoiceOverlay.hear(new Float32Array(480))); await p.clock.runFor(50); } }
const resumes = (sent) => sent.filter((m) => m.type === "response.create" && m.response && /lost the connection/.test(String(m.response.instructions || "")));
const launch = async () => { const { chromium } = require(pw); try { return await chromium.launch(); } catch (e) { return null; } };

const ANSWER = { chat: "c1", kind: "answer", title: "Count test", text: "Count test finished", answer: "The tests pass now." };
const told = (sent) => sent.filter((m) => m.type === "conversation.item.create" && /tests pass now/.test(JSON.stringify(m))).length;
const run = (name, opt, f) => test(name, { skip }, async () => { const b = await launch(); if (!b) return; try { await f(await page(b, opt)); } finally { await b.close(); } });

run("H17-d1 no pass to be had while news waits, or while the person talks on: it is asked for again after longer and longer waits, never several times a second; then it works", {}, async (p) => {
  await p.evaluate((r) => { window.__tokenOk = false; window.__report(r); }, ANSWER);
  await p.clock.runFor(10_000);
  let n = await p.evaluate(() => window.__log.tokens); assert.ok(n >= 2 && n <= 4, "asked " + n + " times in 10 s");
  await talk(p, 3000); n = await p.evaluate(() => window.__log.tokens) - n; assert.ok(n <= 2, "asked " + n + " times in 3 s of talking");
  assert.equal(await p.evaluate(() => window.__note()), "Voice couldn't connect. Try again.");
  await hush(p); await p.evaluate(() => { window.__tokenOk = true; }); await p.clock.runFor(40_000);
  assert.equal(told(await p.evaluate(() => window.__log.sent)), 1, "the news is told once the line opens"); assert.equal(await p.evaluate(() => window.__note()), "");
});
run("H17-d2 a line that never opens, with the person trying again and again: it is given up after a while, and another is tried", {}, async (p) => {
  await p.evaluate(() => { window.__stuck = true; }); await talk(p, 500); await hush(p, 3000);
  assert.equal(await p.evaluate(() => window.__log.opened), 1); await p.evaluate(() => { window.__stuck = false; });
  for (let i = 0; i < 5; i++) { await talk(p, 500); await hush(p, 3000); }
  assert.ok((await p.evaluate(() => window.__log.opened)) >= 2, "another one");
});
run("H17-d3 the line drops while Coder's answer is being told: it is told again once the line is back; told to the end, not again", {}, async (p) => {
  await p.evaluate((r) => window.__report(r), ANSWER); await until(p, () => window.__log.sent.some((m) => m.type === "response.create"));
  await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r1" } }); window.__ws.drop(); });
  assert.equal(await p.evaluate(() => window.__note()), L.NET_LOST); await p.clock.runFor(4000);
  assert.equal(told(await p.evaluate(() => window.__log.sent)), 2, "told again");
  await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r2" } }); window.__ev({ type: "response.done", response: { id: "r2", status: "completed" } }); });
  await talk(p, 300); await p.evaluate(() => window.__ws.drop()); await p.clock.runFor(4000); await talk(p, 300);
  assert.equal(told(await p.evaluate(() => window.__log.sent)), 2, "not a third time");
});
run("H17-d4 muted in the middle of a sentence: a moment of silence goes after it, so what was said is answered", {}, async (p) => {
  await talk(p, 600); await until(p, () => window.__log.opened === 1 && window.__ws.readyState === 1); await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" })); await talk(p, 200);
  const n = await p.evaluate(() => window.__log.sent.length); await p.evaluate(() => (window.VoiceOverlay.S.place = "coder", window.__mute({ on: true })));
  const s = (await p.evaluate((k) => window.__log.sent.slice(k), n)).filter((m) => m.type === "input_audio_buffer.append");
  assert.ok(s.reduce((t, m) => t + Buffer.from(m.audio, "base64").length, 0) >= 48000 * 0.8, "about a second"); assert.ok(s.every((m) => /^A*=*$/.test(m.audio)), "only silence");
  const k = await p.evaluate(() => window.__log.sent.length); await p.evaluate(() => { (window.VoiceOverlay.S.place = "coder", window.__mute({ on: true })); }); assert.equal(await p.evaluate(() => window.__log.sent.length), k, "once");
});
run("H17-d5 the microphone unplugged: another one takes over; with none, it says so, and goes on once one is connected", {}, async (p) => {
  await p.evaluate(() => { const mk = () => { const t = { readyState: "live", enabled: true, stop() { this.readyState = "ended"; } }; window.__track = t; return { getTracks: () => [t], getAudioTracks: () => [t] }; };
    window.__asked = 0; window.__none = false; navigator.mediaDevices.getUserMedia = async () => { window.__asked++; if (window.__none) throw new DOMException("no", "NotFoundError"); return mk(); };
    window.AudioWorkletNode = class { constructor() { this.port = {}; window.__node = this; } disconnect() {} }; });
  await p.evaluate(() => window.__closing()); await p.clock.runFor(100); await p.evaluate(() => window.__open()); await until(p, () => window.VoiceOverlay.S.open && !!window.__node && !!window.__node.port.onmessage);
  const cut = () => p.evaluate(() => { const t = window.__track; t.readyState = "ended"; if (t.onended) t.onended(); }); assert.equal(await p.evaluate(() => window.__asked), 1);
  await cut(); await p.clock.runFor(50); assert.equal(await p.evaluate(() => window.__asked), 2); assert.equal(await p.evaluate(() => window.__track.readyState), "live"); assert.equal(await p.evaluate(() => window.__note()), "");
  await p.evaluate(() => { window.__none = true; }); await cut(); await p.clock.runFor(50); assert.match(await p.evaluate(() => window.__note()), /microphone was disconnected/);
  await p.evaluate(() => { window.__none = false; navigator.mediaDevices.dispatchEvent(new Event("devicechange")); }); await p.clock.runFor(50); assert.equal(await p.evaluate(() => window.__track.readyState), "live"); assert.equal(await p.evaluate(() => window.__note()), "");
});
