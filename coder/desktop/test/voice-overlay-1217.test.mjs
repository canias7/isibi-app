// VOICE MODE (owner, 2026-12-17): the overlay page in Chromium, with the voice model's line faked. No network, no paid call:
// the WebSocket is a stand-in that records what the page sends and plays back the events a real session would send.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

// Stands in for window.voiceApp (the preload) and the WebSocket, before the page's scripts run.
function fakes() {
  const log = { tokens: 0, tools: [], saved: [], sent: [], urls: [], protocols: [] };
  window.__log = log;
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: false }, tools: [{ type: "function", name: "list_chats", description: "x", parameters: { type: "object", properties: {} } }], pick: { model: "grok", effort: "medium", mode: "manual" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => { log.tokens++; return { token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "Status board: Tabs test needs you." }; },
    tool: async (name, args) => { log.tools.push([name, args]); return JSON.stringify({ chats: [{ title: "Tabs test", status: "waiting" }] }); },
    tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async (h) => { log.saved.push(h); return true; }, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: (f) => { window.__closing = f; }, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor(url, protocols) { this.readyState = 0; log.urls.push(url); log.protocols.push(protocols); window.__ws = this; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; log.closed = (log.closed || 0) + 1; }
  }
  window.WebSocket = FakeWS;
  // (No microphone in the test browser: the page is told it isn't there and is fed sound through VoiceOverlay.hear.)
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic in tests"); };
}

test("V-ov1 the overlay connects only when the person talks, sends the session first with the context, then the held sound; a tool's answer goes back before response.create; the transcript is kept", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => window.VoiceOverlay && window.__open);
    await p.evaluate(() => window.__open());
    await p.waitForFunction(() => window.VoiceOverlay.S.open);
    // Quiet: nothing connects (the paid line stays closed).
    await p.waitForTimeout(700);
    assert.equal(await p.evaluate(() => window.__log.tokens), 0, "no talking, no connection");
    // Talking: loud frames for half a second.
    await p.evaluate(async () => {
      const f = new Float32Array(960); for (let i = 0; i < f.length; i++) f[i] = Math.sin(i / 3) * 0.4;
      for (let i = 0; i < 25; i++) { window.VoiceOverlay.hear(f); await new Promise((r) => setTimeout(r, 40)); }
    });
    await p.waitForFunction(() => window.__log.sent.length > 0, null, { timeout: 4000 });
    const log = await p.evaluate(() => window.__log);
    assert.equal(log.tokens, 1);
    assert.deepEqual(log.protocols[0], ["xai-client-secret.fake-secret"], "the short-lived secret goes as the subprotocol");
    assert.equal(log.sent[0].type, "session.update", "the session comes first");
    assert.match(JSON.stringify(log.sent[0]), /Tabs test needs you/, "with the status board from the app");
    assert.ok(log.sent[0].session.tools.some((t) => t.name === "list_chats"));
    assert.ok(log.sent.slice(1).some((m) => m.type === "input_audio_buffer.append" && m.audio), "the held sound follows");
    // The model calls a tool, then finishes its response.
    await p.evaluate(() => {
      const ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
      ev({ type: "conversation.item.input_audio_transcription.completed", transcript: "What's waiting?" });
      ev({ type: "response.created" });
      ev({ type: "response.function_call_arguments.done", name: "list_chats", call_id: "call_1", arguments: "{}" });
    });
    await p.waitForFunction(() => window.__log.sent.some((m) => m.type === "conversation.item.create"));
    await p.evaluate(() => {
      const ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
      ev({ type: "response.done" });
    });
    await p.waitForFunction(() => window.__log.sent.some((m) => m.type === "response.create"));
    await p.evaluate(() => {
      const ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
      ev({ type: "response.created" });
      ev({ type: "response.output_audio_transcript.done", transcript: "Tabs test is waiting for you." });
      ev({ type: "response.done" });
    });
    const after = await p.evaluate(() => window.__log);
    assert.deepEqual(after.tools, [["list_chats", "{}"]]);
    const out = after.sent.findIndex((m) => m.type === "conversation.item.create");
    const create = after.sent.findIndex((m) => m.type === "response.create");
    assert.ok(out >= 0 && create > out, "the tool's answer goes back before response.create");
    assert.equal(after.sent[out].item.call_id, "call_1");
    assert.equal(after.sent.filter((m) => m.type === "response.create").length, 1, "one response.create for one round of calls");
    // The transcript: shown when asked, the person on the right, the AI with its voice's name.
    await p.click("#left [data-transcript]"); // (at the bottom, left of the wave, since 2026-12-19)
    const tx = await p.evaluate(() => ({ white: document.body.classList.contains("tr"), text: document.getElementById("tx").innerText }));
    assert.ok(tx.white, "the wave turns white over the darkness");
    assert.match(tx.text, /What's waiting\?/);
    assert.match(tx.text, /Tabs test is waiting for you\./);
    assert.doesNotMatch(tx.text, /list_chats/, "tool calls are not in the transcript");
    // Closing hangs up and keeps the transcript on the computer.
    await p.evaluate(() => window.__closing());
    const end = await p.evaluate(() => window.__log);
    assert.ok(end.closed >= 1, "the line is hung up");
    assert.ok(end.saved.length && JSON.stringify(end.saved.at(-1)).includes("Tabs test is waiting"), "the transcript is saved");
  } finally { await b.close(); }
});
