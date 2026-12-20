// SCREEN SETTINGS CHANGED DURING A CALL (owner-approved, 2026-12-20, found live): during a call the person switched App access
// from None to Full in the voice view's Screen control panel, and the voice still said "App access is off on this computer".
// The line's tools and instructions were set when it opened. Now main tells the voice window (voice:screenChanged) on every
// change to the screen settings, and the overlay sends one session.update with the fresh tools and instructions to an open
// line: no response.create, so the voice says nothing. Changes close together send one update; with no line open nothing is
// sent and the next connection uses the new set.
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
const VT = require("../voice-tools.js");
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const OV = read("voice-overlay.js"), MAIN = read("main.js"), PRE = read("voice-preload.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

test("VS-1 the update: the tools and the instructions only, as a session.update", () => {
  assert.deepEqual(L.screenUpdate([{ name: "a" }], "hi"), { type: "session.update", session: { tools: [{ name: "a" }], instructions: "hi" } });
  assert.deepEqual(L.screenUpdate([{ name: "a" }], null), { type: "session.update", session: { tools: [{ name: "a" }] } }, "no instructions yet: the tools only");
  assert.ok(L.SCREEN_REFRESH_MS >= 100 && L.SCREEN_REFRESH_MS <= 1000);
  // (None: the screen tools only answer why; Full: the real ones.)
  assert.notDeepEqual(VT.voiceToolDefs(VT.screenRefusal({ mode: "none", supported: true })), VT.voiceToolDefs(VT.screenRefusal({ mode: "full", supported: true })));
});

test("VS-2 main tells the voice on every screen-settings change; the preload passes it on; the overlay listens", () => {
  assert.match(MAIN, /const voiceScreenChanged = \(\) => \{ if \(voiceOpen\) toVoice\("voice:screenChanged", \{\}\); \};/);
  assert.match(MAIN, /const compSave = [^\n]*voiceScreenChanged\(\); return compView\(\); \};/, "App access and the lists, from the voice view or Settings");
  assert.match(MAIN, /ipcMain\.handle\("voice:setScreenHelper"[^\n]*voiceScreenChanged\(\)/, "the screen helper's model and effort");
  assert.match(MAIN, /async function compAskAccess\(\) \{[\s\S]*?voiceScreenChanged\(\);\n  return compView\(\);/, "the permissions asked");
  assert.equal((MAIN.match(/voiceScreenChanged\(\);/g) || []).length >= 5, true);
  assert.match(PRE, /onScreenChanged: on\("voice:screenChanged"\)/);
  assert.match(OV, /app\.onScreenChanged\(\(\) => screenChanged\(\)\)/);
  assert.match(OV, /function modeChanged\(k\) \{\n\s+if \(k === "none" && S\.screen\) S\.screen = false;[\s\S]{0,300}?screenChanged\(\);/, "the panel's own change goes the same way");
  const fn = OV.slice(OV.indexOf("function screenChanged()"), OV.indexOf("function screenChanged()") + 900);
  assert.doesNotMatch(fn, /response\.create/, "the voice says nothing");
});

// ── IN CHROMIUM: the overlay with a fake realtime socket and a fake app ──
async function until(p, fn, arg, tries = 400) { for (let i = 0; i < tries; i++) { if (await p.evaluate(fn, arg)) return; await p.clock.runFor(5); } throw new Error("waited too long: " + fn); }
function fakes(always) {
  const log = { sent: [], states: 0 };
  window.__log = log;
  window.__mode = "none";
  const noop = () => {};
  const toolsFor = (m) => m === "none" ? [{ type: "function", name: "send_to_chat" }, { type: "function", name: "do_on_screen", description: "Screen control can't be used now (App access is set to None.)" }] : [{ type: "function", name: "send_to_chat" }, { type: "function", name: "do_on_screen", description: "Do it on the screen." }, { type: "function", name: "stop_screen_task" }];
  window.__toolsFor = toolsFor;
  window.voiceApp = {
    state: async () => { log.states++; return { settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: always }, tools: toolsFor(window.__mode), pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Tabs test" } }; },
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => ({ token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }),
    tool: async () => JSON.stringify({ ok: true }), tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop,
    onScreenChanged: (f) => { window.__screen = f; },
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor() { this.readyState = 0; window.__ws = this; log.opened = (log.opened || 0) + 1; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; }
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
}
async function page(b, always) {
  const p = await b.newPage();
  await p.clock.install();
  await p.addInitScript(fakes, always);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await until(p, () => !!(window.VoiceOverlay && window.__open));
  await p.evaluate(() => { window.__open(); window.VoiceOverlay.S.still = true; });
  await until(p, () => window.VoiceOverlay.S.open);
  await p.evaluate(() => { if (!window.__ctx) new window.AudioContext(); });
  await p.clock.runFor(500);
  return p;
}
const real = (xs) => xs.filter((m) => m.type !== "input_audio_buffer.append");
const toolNames = (m) => m.session.tools.map((t) => t.name);

test("VS-ov1 a line open: App access None → Full sends exactly one session.update with the new tools and instructions, no response.create; rapid changes send one", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await page(b, true);
    await until(p, () => window.__log.sent.some((m) => m.type === "session.update" && m.session.tools));
    const first = (await p.evaluate(() => window.__log.sent)).find((m) => m.type === "session.update" && m.session.tools);
    assert.ok(!toolNames(first).includes("stop_screen_task"), "opened with App access None");
    const instr0 = first.session.instructions;
    // The person switches App access to Full (main says voice:screenChanged).
    let n = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => { window.__mode = "full"; window.__screen(); });
    await p.clock.runFor(L.SCREEN_REFRESH_MS - 100);
    assert.deepEqual(real(await p.evaluate((x) => window.__log.sent.slice(x), n)), [], "not before the wait");
    await p.clock.runFor(300);
    let s = real(await p.evaluate((x) => window.__log.sent.slice(x), n));
    assert.equal(s.length, 1, JSON.stringify(s.map((m) => m.type)));
    assert.equal(s[0].type, "session.update");
    assert.deepEqual(Object.keys(s[0].session).sort(), ["instructions", "tools"], "everything else in the session stays the same");
    assert.deepEqual(s[0].session.tools, await p.evaluate(() => window.__toolsFor("full")), "the fresh tools");
    assert.equal(s[0].session.instructions, instr0, "the same instructions (Screen control's switch is off)");
    assert.ok(!s.some((m) => m.type === "response.create"), "the voice says nothing");
    assert.ok(toolNames({ session: { tools: await p.evaluate(() => window.VoiceOverlay.S.tools) } }).includes("stop_screen_task"), "kept for the next connection");
    // Rapid toggles: Full → None → Limited → None → Full inside the wait: one update, with the last set.
    n = await p.evaluate(() => window.__log.sent.length);
    for (const m of ["none", "limited", "none", "full"]) { await p.evaluate((x) => { window.__mode = x; window.__screen(); }, m); await p.clock.runFor(50); }
    await p.clock.runFor(L.SCREEN_REFRESH_MS + 200);
    s = real(await p.evaluate((x) => window.__log.sent.slice(x), n));
    assert.equal(s.length, 1, "one update for the burst: " + JSON.stringify(s.map((m) => m.type)));
    assert.ok(toolNames(s[0]).includes("stop_screen_task"));
    // Screen control's switch on, then App access changes: the instructions sent carry its line.
    await p.evaluate(() => { window.VoiceOverlay.S.screen = true; });
    n = await p.evaluate(() => window.__log.sent.length);
    await p.evaluate(() => { window.__mode = "limited"; window.__screen(); });
    await p.clock.runFor(L.SCREEN_REFRESH_MS + 200);
    s = real(await p.evaluate((x) => window.__log.sent.slice(x), n));
    assert.equal(s.length, 1);
    assert.equal(s[0].session.instructions, L.screenInstructions(instr0, true));
  } finally { await b.close(); }
});

test("VS-ov2 no line open: nothing is sent; the next connection uses the new set", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await page(b, false);
    assert.equal(await p.evaluate(() => !!window.__ws), false, "no line yet");
    await p.evaluate(() => { window.__mode = "full"; window.__screen(); });
    await p.clock.runFor(L.SCREEN_REFRESH_MS + 200);
    assert.deepEqual(await p.evaluate(() => window.__log.sent), [], "nothing sent");
    assert.equal(await p.evaluate(() => !!window.__ws), false, "and no line opened for it");
    // The person talks: the line opens with App access Full's tools.
    for (let i = 0; i < 40; i++) { await p.evaluate(() => window.VoiceOverlay.hear(new Float32Array(480).fill(0.3))); await p.clock.runFor(20); }
    await until(p, () => window.__log.sent.some((m) => m.type === "session.update" && m.session.tools));
    const first = (await p.evaluate(() => window.__log.sent)).find((m) => m.type === "session.update" && m.session.tools);
    assert.deepEqual(first.session.tools, await p.evaluate(() => window.__toolsFor("full")));
  } finally { await b.close(); }
});
