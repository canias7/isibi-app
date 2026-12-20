// VOICE MODE, A LINE THAT DROPS MID-CALL (owner-approved, 2026-12-20, from a live test): while the voice answered, the network
// was cut; the line closed about 2 s later, the answer was lost and for 30 s nothing showed. Now:
//   1. NET_LOST shows at once (the line closing by itself mid-call, or the computer going offline during a call), the
//      microphone sends nothing, nothing reconnects while offline, and once online it reconnects with a backoff, never in a
//      loop; the message clears when the line is back. A planned quiet hang-up shows nothing.
//   2. The person's last turn that got no finished answer is brought back: once the line is back, one response.create asks,
//      in one short line, whether to go on. Not when that turn was answered, and not when the person speaks first.
// No network, no paid call: the WebSocket, navigator.onLine, the audio and the clock are stand-ins.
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

test("VD-1 the rules: backoff 2 s doubling to 30 s; a finished answer; the lost question in one short line", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(L.retryDelay), [2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  assert.ok(L.RETRY_TRIES >= 3 && L.RETRY_TRIES <= 12);
  assert.equal(L.answered({ status: "completed" }), true);
  assert.equal(L.answered({ status: "cancelled" }), false);
  assert.equal(L.answered({ status: "incomplete" }), false);
  assert.equal(L.answered({ status: "completed" }, true), false, "a tool call's response: its answer is still to come");
  const q = L.resumeAsk("Count from one to thirty  please");
  assert.match(q, /"Count from one to thirty please"/);
  assert.match(q, /lost the connection/);
  assert.match(q, /should I go on\?/);
  assert.match(q, /Don't answer it yet/);
  assert.match(L.resumeAsk(""), /dropped before you finished answering their last request\. Don't/);
  // The line: the app connecting by itself starts the quiet time; it hangs up after QUIET_MS like any other connection.
  const line = L.makeLine();
  line.lost();
  line.opened(1000);
  assert.equal(line.connected(), true);
  assert.equal(line.step({ now: 1000 + L.QUIET_MS - 1 }), null);
  assert.equal(line.step({ now: 1000 + L.QUIET_MS }), "disconnect");
});

test("VD-2 the overlay: offline is checked before any token; the microphone sends nothing while down; the backoff is used", () => {
  assert.match(OV, /if \(!navigator\.onLine\) \{ goDown\(\); return; \}\s*W\.connecting = true;/);
  assert.match(OV, /if \(W\.ready && !W\.down\) W\.send\(\{ type: "input_audio_buffer\.append"/);
  assert.match(OV, /window\.addEventListener\("offline", wentOffline\);/);
  assert.match(OV, /navigator\.onLine && W\.tries < L\.RETRY_TRIES && Date\.now\(\) >= W\.retryAt/);
  assert.match(OV, /W\.retryAt = Date\.now\(\) \+ L\.retryDelay\(W\.tries\)/);
  assert.match(OV, /if \(act === "connect" && W\.down\) \{ if \(!navigator\.onLine \|\| Date\.now\(\) < W\.retryAt\) W\.line\.lost\(\);/, "talking while down keeps to the backoff too");
});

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
    token: async () => { log.tokens++; return window.__tokenOk ? { token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" } : null; },
    tool: async () => JSON.stringify({ ok: true }), tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor() { this.readyState = 0; window.__ws = this; log.opened++; setTimeout(() => { if (this.readyState === 0) { this.readyState = 1; this.onopen && this.onopen(); } }, 10); }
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

test("VD-ov1 offline mid-answer: NET_LOST at once, nothing reconnects while offline, online reconnects, the message clears and the lost question is asked once", { skip: !pw && "playwright not installed" }, async () => {
  const b = await launch(); if (!b) return;
  try {
    const p = await page(b, { always: true });
    await until(p, () => window.__log.sent.length > 0);
    await p.evaluate(() => window.__turn("Count from one to thirty", "r1", false)); // (the answer is being made)
    await p.evaluate(() => window.__net(false));
    assert.equal(await p.evaluate(() => window.__note()), L.NET_LOST, "the message shows at once");
    assert.equal(await p.evaluate(() => window.__log.closed), 1, "the dead line is closed");
    const before = await p.evaluate(() => ({ opened: window.__log.opened, tokens: window.__log.tokens, sent: window.__log.sent.length }));
    await talk(p, 600); await hush(p, 1600); // (the person talks while offline: nothing goes out, nothing connects)
    await p.clock.runFor(60_000);
    const mid = await p.evaluate(() => ({ opened: window.__log.opened, tokens: window.__log.tokens, sent: window.__log.sent.length, note: window.__note() }));
    assert.deepEqual(mid, { ...before, note: L.NET_LOST }, "no token, no line and no audio while offline; the message stays");
    await p.evaluate(() => window.__net(true));
    await p.clock.runFor(500);
    await until(p, () => window.VoiceOverlay.S.open && window.__log.opened === 2 && window.__ws.readyState === 1);
    await p.clock.runFor(300);
    assert.equal(await p.evaluate(() => window.__note()), "", "the message clears when the line is back");
    let s = await p.evaluate((n) => window.__log.sent.slice(n), before.sent);
    assert.equal(resumes(s).length, 1, "one resume question");
    assert.match(resumes(s)[0].response.instructions, /"Count from one to thirty"/);
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r2" } }); window.__ev({ type: "response.done", response: { id: "r2", status: "completed" } }); });
    s = await p.evaluate((n) => window.__log.sent.slice(n), before.sent);
    assert.ok(!s.some((m) => m.type === "response.cancel"), "the resume question is an asked answer, never cancelled");
    await p.clock.runFor(60_000);
    s = await p.evaluate((n) => window.__log.sent.slice(n), before.sent);
    assert.equal(resumes(s).length, 1, "never asked again");
  } finally { await b.close(); }
});

test("VD-ov2 no resume question when the last turn was answered, or when the person speaks first", { skip: !pw && "playwright not installed" }, async () => {
  const b = await launch(); if (!b) return;
  try {
    // Answered, then offline and back: the line comes back ("Always connected"), and nothing is asked.
    let p = await page(b, { always: true });
    await until(p, () => window.__log.sent.length > 0);
    await p.evaluate(() => window.__turn("What time is it", "r1", true));
    let n = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => window.__net(false));
    assert.equal(await p.evaluate(() => window.__note()), L.NET_LOST);
    await p.clock.runFor(5000);
    await p.evaluate(() => window.__net(true));
    await until(p, () => window.__log.opened === 2 && window.__ws.readyState === 1);
    await p.clock.runFor(2000);
    assert.equal(await p.evaluate(() => window.__note()), "");
    let s = await p.evaluate((k) => window.__log.sent.slice(k), n);
    assert.ok(!s.some((m) => m.type === "response.create"), "nothing asked: " + JSON.stringify(s.map((m) => m.type)));
    await p.close();
    // Unanswered, but the person is talking when the line comes back: they are just answered.
    p = await page(b, { always: false });
    await talk(p, 400);
    await until(p, () => window.__log.opened === 1 && window.__ws.readyState === 1);
    await p.evaluate(() => window.__turn("Count from one to thirty", "r1", false));
    n = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => window.__ws.drop()); // (the line closes by itself mid-answer, while "online")
    assert.equal(await p.evaluate(() => window.__note()), L.NET_LOST, "a line closing mid-answer shows the message at once");
    await p.evaluate(() => { window.__online = false; });
    await p.clock.runFor(3000);
    await talk(p, 300); // (talking starts while still offline)
    await p.evaluate(() => { window.__online = true; });
    await talk(p, 400);
    await until(p, () => window.__log.opened === 2 && window.__ws.readyState === 1);
    await p.evaluate(() => window.__turn("Actually count to five", "r3", true));
    await hush(p, 600);
    s = await p.evaluate((k) => window.__log.sent.slice(k), n);
    assert.equal(resumes(s).length, 0, "the person spoke first: no resume question");
    assert.equal(await p.evaluate(() => window.__note()), "");
  } finally { await b.close(); }
});

test("VD-ov3 a planned quiet hang-up shows no message; online with nothing to say clears it without a line; failed tries back off", { skip: !pw && "playwright not installed" }, async () => {
  const b = await launch(); if (!b) return;
  try {
    const p = await page(b, { always: false });
    await talk(p, 400);
    await until(p, () => window.__log.opened === 1 && window.__ws.readyState === 1);
    await p.evaluate(() => window.__turn("Hello", "r1", true));
    await hush(p, 1000);
    await p.clock.runFor(L.QUIET_MS + 1000);
    assert.equal(await p.evaluate(() => window.__log.closed), 1, "hung up after the quiet time");
    assert.equal(await p.evaluate(() => window.__note()), "", "a planned hang-up says nothing");
    await p.clock.runFor(30_000);
    assert.equal(await p.evaluate(() => window.__log.opened), 1, "and it stays hung up");
    // Answered, line up, then offline: the message; online again with nothing to say: it clears, no new line (no spending).
    await talk(p, 400);
    await until(p, () => window.__log.opened === 2 && window.__ws.readyState === 1);
    await p.evaluate(() => window.__turn("Thanks", "r2", true));
    await hush(p, 1600);
    await p.evaluate(() => window.__net(false));
    assert.equal(await p.evaluate(() => window.__note()), L.NET_LOST);
    await p.clock.runFor(10_000);
    await p.evaluate(() => window.__net(true));
    await p.clock.runFor(1000);
    assert.equal(await p.evaluate(() => window.__note()), "");
    assert.equal(await p.evaluate(() => window.__log.opened), 2, "no line opened just to clear the message");
    // A lost turn and tokens failing while online: tries back off (2 s, 4 s, 8 s, 16 s, 30 s…), never a tight loop.
    await talk(p, 400);
    await until(p, () => window.__log.opened === 3 && window.__ws.readyState === 1);
    await p.evaluate(() => window.__turn("Count from one to thirty", "r3", false));
    await hush(p, 1600);
    const t0 = await p.evaluate(() => { window.__tokenOk = false; return window.__log.tokens; });
    await p.evaluate(() => window.__ws.drop());
    await p.clock.runFor(31_000);
    const tries = (await p.evaluate(() => window.__log.tokens)) - t0;
    assert.ok(tries >= 3 && tries <= 4, "tries in 31 s with the backoff: " + tries);
    assert.notEqual(await p.evaluate(() => window.__note()), "", "a problem stays shown while it can't connect");
    await p.evaluate(() => { window.__tokenOk = true; });
    await p.clock.runFor(30_000);
    await until(p, () => window.__log.opened === 4 && window.__ws.readyState === 1);
    await p.clock.runFor(300);
    const s = await p.evaluate(() => window.__log.sent);
    assert.equal(resumes(s).length, 1, "the lost turn is asked about once the line is back");
    assert.equal(await p.evaluate(() => window.__note()), "");
  } finally { await b.close(); }
});
