// VOICE MODE, THE ONE CHECK-IN (2026-12-18, owner's decision: Grok's built-in idle timer). After the voice is done and the
// person says nothing for IDLE_MS, xAI's timer (turn_detection.idle_timeout_ms) makes the voice check in once; the app turns
// the timer off after that one, on again when the person talks, off while Coder works on what the voice sent it and after a
// "needs you" line, and hangs up AFTER_CHECKIN_MS after the check-in. "Always connected" still never hangs up.
// No network, no paid call: the WebSocket, the audio and the clock are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

test("VIDLE-1 the timings and the session: idle_timeout_ms only when a check-in may come; the switch message keeps server_vad", () => {
  assert.equal(L.IDLE_MS, 10_000);
  assert.ok(L.AFTER_CHECKIN_MS >= 6_000 && L.AFTER_CHECKIN_MS <= 8_000);
  assert.deepEqual(L.sessionUpdate({ idleMs: L.IDLE_MS }).session.turn_detection, { type: "server_vad", idle_timeout_ms: 10_000 });
  assert.deepEqual(L.sessionUpdate({}).session.turn_detection, { type: "server_vad" }, "off: left out (xAI's default is off)");
  assert.deepEqual(L.idleUpdate(10_000), { type: "session.update", session: { turn_detection: { type: "server_vad", idle_timeout_ms: 10_000 } } });
  assert.deepEqual(L.idleUpdate(null), { type: "session.update", session: { turn_detection: { type: "server_vad", idle_timeout_ms: null } } });
  assert.match(L.INSTRUCTIONS, /check in/i);
  assert.match(L.INSTRUCTIONS, /Anything else\?/);
  assert.match(L.INSTRUCTIONS, /vary it/);
  assert.doesNotMatch(L.INSTRUCTIONS, /Claude|Anthropic/);
});

test("VIDLE-2 one check-in, then the timer is off; it re-arms when the person talks; off while Coder works; a needs-you line counts as the prompt", () => {
  const i = L.makeIdle();
  assert.equal(i.connected({ eligible: true }), 10_000);
  assert.equal(i.on(), true);
  assert.equal(i.sync(true), null, "no change: nothing sent");
  assert.equal(i.quietMs(10_000), 15_000, "the line waits for the check-in (with a little grace)");
  // The timer fires: the first is the check-in, and the timer goes off on xAI's side.
  let r = i.fired();
  assert.equal(r.first, true);
  assert.deepEqual(r.send, L.idleUpdate(null));
  assert.equal(i.on(), false);
  assert.equal(i.quietMs(10_000), L.AFTER_CHECKIN_MS, "after the check-in the line closes sooner");
  assert.equal(i.sync(true), null, "stays off for the rest of the quiet stretch");
  r = i.fired();
  assert.equal(r.first, false, "a second one in the same stretch is not a check-in");
  assert.deepEqual(r.send, L.idleUpdate(null), "and the timer is turned off again");
  // The person talks: a new quiet stretch, the timer comes back.
  i.spoke();
  assert.deepEqual(i.sync(true), L.idleUpdate(10_000));
  // Coder works on what the voice sent it: off, and the line closes after the usual quiet time.
  assert.deepEqual(i.sync(false), L.idleUpdate(null));
  assert.equal(i.quietMs(10_000), 10_000);
  assert.deepEqual(i.sync(true), L.idleUpdate(10_000), "Coder answered: on again");
  // A "needs you" line: that is this stretch's prompt.
  assert.deepEqual(i.skip(), L.idleUpdate(null));
  assert.equal(i.sync(true), null);
  assert.equal(i.quietMs(10_000), L.AFTER_CHECKIN_MS);
  // A new connection for a "needs you" line starts with the timer off; one while Coder works too.
  i.disconnected();
  assert.equal(i.sync(true), null, "nothing is sent on a closed line");
  assert.equal(i.connected({ eligible: true, skip: true }), null);
  assert.equal(i.connected({ eligible: false }), null);
  assert.equal(i.connected({ eligible: true }), 10_000);
});

test("VIDLE-3 the line follows: AI done, quiet, check-in, quiet, close; Always connected never closes", () => {
  const l = L.makeLine();
  assert.equal(l.step({ now: 0, report: true }), "connect");
  assert.equal(l.step({ now: 3000, aiBusy: true }), null, "the voice speaks");
  assert.equal(l.step({ now: 13_500, quiet: 15_000 }), null, "10 s of quiet: still open, waiting for the check-in");
  assert.equal(l.step({ now: 14_000, aiBusy: true, quiet: 7_000 }), null, "the check-in plays");
  assert.equal(l.step({ now: 20_000, quiet: 7_000 }), null);
  assert.equal(l.step({ now: 21_001, quiet: 7_000 }), "disconnect", "7 s after the check-in the paid line closes");
  const a = L.makeLine({ alwaysConnected: true });
  assert.equal(a.step({ now: 0 }), "connect");
  assert.equal(a.step({ now: 60_000, quiet: 7_000 }), null, "Always connected: never closed by quiet");
  const d = L.makeLine();
  d.step({ now: 0, talking: true });
  assert.equal(d.step({ now: 10_001 }), "disconnect", "without the override, the quiet time is still QUIET_MS");
});

// Stands in for window.voiceApp, the WebSocket and the audio, before the page's scripts run. `always`: the switch.
// (The page's clock is a stand-in, so waiting is done by moving it a little at a time.)
async function until(p, fn, arg, tries = 200) { for (let i = 0; i < tries; i++) { if (await p.evaluate(fn, arg)) return; await p.clock.runFor(5); } throw new Error("waited too long: " + fn); }

function fakes(always) {
  const log = { sent: [], closed: 0, tools: [] };
  window.__log = log;
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: always }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Tabs test" } }),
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
    createBufferSource() { const s = { connect() {}, start() {}, stop() {} }; return s; }
    createMediaStreamSource() { return { connect() {} }; }
    close() {}
  }
  window.AudioContext = FakeCtx;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic in tests"); };
  window.__ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
}

async function page(b, always) {
  const p = await b.newPage();
  await p.clock.install();
  await p.addInitScript(fakes, always);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await until(p, () => !!(window.VoiceOverlay && window.__open));
  await p.evaluate(() => { window.__open(); window.VoiceOverlay.S.still = true; }); // (no wave drawing: the fake clock runs minutes)
  await until(p, () => window.VoiceOverlay.S.open);
  return p;
}
const idleSet = (log) => log.sent.filter((m) => m.type === "session.update" && m.session && m.session.turn_detection && "idle_timeout_ms" in m.session.turn_detection).map((m) => m.session.turn_detection.idle_timeout_ms);

test("VIDLE-ov1 the overlay, line on demand: idle_timeout_ms on the session; one check-in, timer off; the line closes about 7 s after it", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await page(b, false);
    // Coder's answer comes back: the line connects to retell it, with xAI's idle timer on.
    await p.evaluate(() => window.__report({ chat: "c1", kind: "answer", title: "Tabs test", text: "Tabs test finished" }));
    await p.clock.runFor(500);
    await until(p, () => window.__log.sent.length > 0);
    let log = await p.evaluate(() => window.__log);
    assert.equal(log.sent[0].type, "session.update");
    assert.equal(log.sent[0].session.turn_detection.idle_timeout_ms, L.IDLE_MS, "idle_timeout_ms is set on the session");
    assert.ok(log.sent.some((m) => m.type === "response.create"), "the report is retold");
    // The retelling plays and ends; 9 s of quiet: still connected, waiting for the check-in.
    await p.evaluate(() => window.__ev({ type: "response.created", response: { id: "r1" } }));
    await p.clock.runFor(2_000);
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "r1" } }));
    await p.clock.runFor(9_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 0, "the line stays open long enough for the check-in");
    // xAI's timer fires: the app turns it off at once, and the check-in answer plays (not cancelled).
    let n = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.timeout_triggered" }); window.__ev({ type: "response.created", response: { id: "r2" } }); });
    let after = await p.evaluate((k) => window.__log.sent.slice(k), n);
    assert.deepEqual(after, [L.idleUpdate(null)], "the timer goes off after the first check-in, nothing is cancelled");
    await p.clock.runFor(1_000); // (the check-in is being said)
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "r2" } }));
    // Quiet after the check-in: closed after about 7 s, not before.
    await p.clock.runFor(L.AFTER_CHECKIN_MS - 1_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 0);
    await p.clock.runFor(1_500);
    assert.equal(await p.evaluate(() => window.__log.closed), 1, "the paid line closes quietly after the check-in");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.open), true, "the bubble stays open");
    // Coder working for the voice: a new connection without the timer, and the usual quiet time closes it.
    await p.evaluate(() => window.__report({ chat: "c1", kind: "needs", title: "Tabs test", text: "Tabs test needs you" }));
    await p.clock.runFor(500);
    await until(p, () => window.__log.opened === 2);
    await p.clock.runFor(100);
    n = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => window.__ev({ type: "response.function_call_arguments.done", name: "answer_approval", call_id: "k1", arguments: "{}" }));
    await until(p, () => window.VoiceOverlay.S.coderBusy === true);
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "rx1" } }); window.__ev({ type: "response.done", response: { id: "rx1" } }); }); // (xAI starts the answer to the tool's output: the idle update is held until then, 2026-12-18)
    await p.clock.runFor(400);
    log = await p.evaluate(() => window.__log);
    assert.deepEqual(idleSet({ sent: log.sent.slice(n) }), [null], "the timer is off while Coder works");
    // (xAI's timer fires anyway while Coder works, as in the live test of 2026-12-18: the answer it starts is cancelled.)
    n = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.timeout_triggered" }); window.__ev({ type: "response.created", response: { id: "rcheck" } }); });
    log = await p.evaluate(() => window.__log);
    const dbg = await p.evaluate(() => ({ busy: window.VoiceOverlay.S.coderBusy, c: window.VoiceOverlay.S.cancelIdle, asked: window.VoiceOverlay.S.asked, spoke: window.VoiceOverlay.S.spokeSinceDone, exp: window.VoiceOverlay.S.expectIdle, fn: window.VoiceOverlay.S.forceNext }));
    assert.ok(log.sent.slice(n).some((m) => m.type === "response.cancel" && m.response_id === "rcheck"), "no check-in while Coder works " + JSON.stringify(dbg) + JSON.stringify(log.sent.slice(n).map((m) => m.type)));
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "rcheck" } }));
    await p.clock.runFor(L.QUIET_MS + 500);
    assert.equal(await p.evaluate(() => window.__log.closed), 2, "while Coder works the line closes after the usual quiet time, no check-in");
  } finally { await b.close(); }
});

test("VIDLE-ov2 the overlay, Always connected: never closed; a second check-in is cancelled; re-armed on speech; off while Coder works and after a needs-you line; the fallbacks", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await page(b, true);
    await p.clock.runFor(500);
    await until(p, () => window.__log.sent.length > 0);
    assert.equal(await p.evaluate(() => window.__log.sent[0].session.turn_detection.idle_timeout_ms), L.IDLE_MS);
    const mark = () => p.evaluate(() => window.__log.sent.length);
    const since = (k) => p.evaluate((x) => window.__log.sent.slice(x), k);
    // The check-in, then (a late re-fire) a second one: its answer is cancelled.
    let n = await mark();
    await p.evaluate(() => {
      window.__ev({ type: "input_audio_buffer.timeout_triggered" });
      window.__ev({ type: "response.created", response: { id: "r1" } }); window.__ev({ type: "response.done", response: { id: "r1" } });
      window.__ev({ type: "input_audio_buffer.timeout_triggered" });
      window.__ev({ type: "response.created", response: { id: "r2" } });
    });
    assert.deepEqual(await since(n), [L.idleUpdate(null), L.idleUpdate(null), { type: "response.cancel", response_id: "r2" }], "one check-in per quiet stretch");
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "r2", status: "cancelled" } }));
    // Always connected: a minute of quiet, still up.
    await p.clock.runFor(60_000);
    assert.equal(await p.evaluate(() => window.__log.closed), 0, "Always connected is unaffected");
    // The person talks: the timer comes back.
    n = await mark();
    await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.speech_started" }); window.__ev({ type: "input_audio_buffer.speech_stopped" }); window.__ev({ type: "response.created", response: { id: "r3" } }); window.__ev({ type: "response.done", response: { id: "r3" } }); });
    await p.clock.runFor(400);
    let s = await since(n);
    assert.deepEqual(idleSet({ sent: s }), [L.IDLE_MS], "re-armed when the person speaks");
    assert.ok(!s.some((m) => m.type === "response.cancel"), "the answer to the person is never cancelled");
    // Fallback: a speech_stopped with no speech_started before it is taken as the idle event.
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_stopped" }));
    assert.deepEqual(await since(n), [L.idleUpdate(null)], "orphan speech_stopped counts as the idle event");
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r4" } }); window.__ev({ type: "response.done", response: { id: "r4" } }); });
    // Fallback: no idle event at all, an answer nobody asked for while the timer is on is the check-in (kept, timer off).
    await p.evaluate(() => { window.__ev({ type: "input_audio_buffer.speech_started" }); window.__ev({ type: "input_audio_buffer.speech_stopped" }); window.__ev({ type: "response.created", response: { id: "r5" } }); window.__ev({ type: "response.done", response: { id: "r5" } }); });
    await p.clock.runFor(400);
    n = await mark();
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "r6" } }); window.__ev({ type: "response.done", response: { id: "r6" } }); });
    assert.deepEqual(await since(n), [L.idleUpdate(null)], "unannounced check-in: kept, timer off");
    // Coder works for the voice: off; its report comes back: on again (after the person talked).
    await p.evaluate(() => window.__ev({ type: "input_audio_buffer.speech_started" }));
    await p.clock.runFor(400);
    n = await mark();
    await p.evaluate(() => window.__ev({ type: "response.function_call_arguments.done", name: "send_to_chat", call_id: "k1", arguments: "{\"text\":\"run the tests\"}" }));
    await until(p, () => window.VoiceOverlay.S.coderBusy === true);
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "rx2" } }); window.__ev({ type: "response.done", response: { id: "rx2" } }); }); // (the answer starts, so the held idle update goes: 2026-12-18)
    await p.clock.runFor(400);
    assert.deepEqual(idleSet({ sent: await since(n) }), [null], "disabled while Coder works on the voice's task");
    assert.deepEqual(await p.evaluate(() => window.__log.tools), ["send_to_chat"]);
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "rx3" } }); window.__ev({ type: "response.done", response: { id: "rx3" } }); }); // (the answer to the tool's output)
    n = await mark();
    await p.evaluate(() => window.__report({ chat: "c1", kind: "answer", title: "Tabs test", text: "Tabs test finished" }));
    await p.clock.runFor(400);
    s = await since(n);
    assert.ok(s.some((m) => m.type === "response.create"), "the answer is retold");
    assert.deepEqual(idleSet({ sent: s }), [], "the idle update waits until xAI has started the answer (it drops a response.create that a session.update follows)");
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "rx4" } }); window.__ev({ type: "response.done", response: { id: "rx4" } }); });
    await p.clock.runFor(400);
    s = await since(n);
    assert.deepEqual(idleSet({ sent: s }), [L.IDLE_MS], "on again once Coder answered");
    // Another chat needs the person: the line is said and the timer goes off (no check-in right after it).
    n = await mark();
    await p.evaluate(() => window.VoiceOverlay.alerted({ chat: "c2", title: "Login bug fix" }));
    s = await since(n);
    assert.equal(s[0].type, "conversation.item.create");
    assert.deepEqual(idleSet({ sent: s }), [null], "no check-in right after a needs-you line");
  } finally { await b.close(); }
});
