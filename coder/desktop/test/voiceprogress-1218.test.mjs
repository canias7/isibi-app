// VOICE MODE, SPOKEN PROGRESS (2026-12-18, owner-approved): while Coder works on what the voice sent it, the app says a short
// line of what it is doing now (from the chat's latest step) after 30 s, then every 30 s, at most 4; never while someone is
// speaking; it stops when the turn ends, on "stop updating me" (stop_updates) and on mute. The voice says one short line
// before handing work over (instructions). No network, no paid call: the WebSocket, the audio and the clock are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const T = require("../voice-tools.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();

test("VPROG-1 the clock: first at 30 s, then every 30 s, at most 4; a due one while someone speaks is skipped; stop ends it", () => {
  assert.equal(L.PROGRESS_FIRST_MS, 30_000); assert.equal(L.PROGRESS_EVERY_MS, 30_000); assert.equal(L.PROGRESS_MAX, 4);
  const p = L.makeProgress();
  assert.equal(p.due({ now: 0 }), false, "not started: nothing");
  p.start(0);
  assert.equal(p.due({ now: 29_999 }), false);
  assert.equal(p.due({ now: 30_000 }), true, "the first at 30 s");
  assert.equal(p.due({ now: 30_200 }), false, "once");
  assert.equal(p.due({ now: 60_000, busy: true }), false, "someone speaks: skipped");
  assert.equal(p.due({ now: 60_200 }), false, "not said late");
  assert.equal(p.due({ now: 90_000 }), true);
  assert.equal(p.due({ now: 120_000 }), true);
  assert.equal(p.due({ now: 150_000 }), true);
  assert.equal(p.said(), 4);
  assert.equal(p.due({ now: 180_000 }), false, "the cap: then quiet until it finishes");
  assert.equal(p.due({ now: 900_000 }), false);
  p.start(1_000_000);
  p.unsay();
  assert.equal(p.said(), 0);
  p.stop();
  assert.equal(p.due({ now: 1_030_000 }), false, "stopped");
});

test("VPROG-2 the wording comes from the step, in plain words, varied, no paths or code marks", () => {
  assert.equal(L.progressLine({ tool: "edit", verb: "Edited", label: "src/auth/login.js" }, 0), "Still on it, it's editing the login file.");
  assert.equal(L.progressLine({ tool: "", verb: "", label: "npm test -- --watch=false" }, 1), "It's running the tests now.");
  assert.equal(L.stepWords({ tool: "write", verb: "Wrote", label: "src/LoginForm.tsx" }), "writing the login form file");
  assert.equal(L.stepWords({ tool: "read", verb: "Read", label: "docs/README.md (again, after the summary)" }), "reading the readme file");
  assert.equal(L.stepWords({ tool: "grep", verb: "Searched", label: "TODO" }), "searching the code");
  assert.equal(L.stepWords({ tool: "web_search", verb: "Searched the web for", label: "x" }), "looking something up online");
  assert.equal(L.stepWords("bash: npm install left-pad"), "installing packages", "the page's older step line works too");
  assert.equal(L.stepWords({ label: "git push origin main" }), "pushing the changes");
  assert.equal(L.stepWords({ label: "./weird-script --x" }), "running a command");
  assert.equal(L.progressLine(null, 0), "Still on it.", "no step known: a plain line");
  const lines = [0, 1, 2, 3].map((n) => L.progressLine({ tool: "edit", label: "a/b/app.js" }, n));
  assert.equal(new Set(lines).size, 4, "varied");
  for (const s of lines) { assert.doesNotMatch(s, /[`*/\\]|\.js/); assert.doesNotMatch(s, /Claude|Anthropic/); }
});

test("VPROG-3 the instructions: one short line before handing work over; stop_updates is a voice tool", () => {
  assert.match(L.INSTRUCTIONS, /On it\./);
  assert.match(L.INSTRUCTIONS, /never more than one/);
  assert.match(L.INSTRUCTIONS, /stop_updates/);
  const d = T.TOOL_DEFS.find((t) => t.name === "stop_updates");
  assert.ok(d && /stop updating me/.test(d.description));
});

// (The page's clock is a stand-in, so waiting is done by moving it a little at a time.)
async function until(p, fn, arg, tries = 200) { for (let i = 0; i < tries; i++) { if (await p.evaluate(fn, arg)) return; await p.clock.runFor(5); } throw new Error("waited too long: " + fn); }

// (Minutes of the fake clock: jumped, each timer due fires once, then a moment for the page to answer.)
async function jump(p, ms) { await p.clock.fastForward(ms); await p.clock.runFor(300); }

function fakes() {
  const log = { sent: [], tools: [], status: "working", step: { tool: "edit", verb: "Edited", label: "src/login.js" } };
  window.__log = log;
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: true }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "c1", title: "Tabs test" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => ({ token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }),
    tool: async (name) => { log.tools.push(name); return name === "read_chat2" ? JSON.stringify({ chat: "c1", status: log.status, recentSteps: ["bash: x"], lastStep: log.step }) : JSON.stringify({ ok: true }); },
    tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: noop, onPick: noop, onReport: (f) => { window.__report = f; }, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS {
    constructor() { this.readyState = 0; window.__ws = this; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
    send(s) { log.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; }
  }
  window.WebSocket = FakeWS;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("no mic in tests"); };
  window.__ev = (m) => window.__ws.onmessage({ data: JSON.stringify(m) });
}

test("VPROG-ov the overlay: first update at 30 s from the step, skipped while someone speaks, capped at 4, stopped by the turn's end, stop_updates and mute", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await b.newPage();
    await p.clock.install();
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await until(p, () => !!(window.VoiceOverlay && window.__open));
    await p.evaluate(() => { window.__open(); window.VoiceOverlay.S.still = true; }); // (no wave drawing: the fake clock runs minutes)
    await p.clock.runFor(500);
    await until(p, () => window.__log.sent.length > 0);
    const said = () => p.evaluate(() => window.__log.sent.filter((m) => m.type === "conversation.item.create" && m.item && m.item.type === "force_message").map((m) => m.item.content[0].text));
    const hand = async (id) => {
      await p.evaluate((k) => { window.__ev({ type: "response.created", response: { id: "h" + k } }); window.__ev({ type: "response.function_call_arguments.done", name: "send_to_chat", call_id: "k" + k, arguments: "{\"text\":\"fix it\"}" }); }, id);
      await until(p, () => window.VoiceOverlay.S.coderBusy === true);
      await p.evaluate((k) => window.__ev({ type: "response.done", response: { id: "h" + k } }), id);
    };
    await hand(1);
    await jump(p, 29_000);
    assert.deepEqual(await said(), [], "nothing before 30 s");
    await p.clock.runFor(1_400);
    await until(p, () => window.__log.sent.some((m) => m.item && m.item.type === "force_message"));
    assert.deepEqual(await said(), ["Still on it, it's editing the login file."], "the first update at 30 s, from the latest step");
    // Someone speaking when the next is due: skipped, not said late.
    await p.evaluate(() => window.__ev({ type: "response.created", response: { id: "talk" } }));
    await jump(p, 30_000);
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "talk" } }));
    await p.clock.runFor(1_000);
    assert.equal((await said()).length, 1, "skipped while the voice was speaking");
    // Then every 30 s, at most 4 in all.
    await p.evaluate(() => { window.__log.step = { tool: "", verb: "", label: "npm test" }; });
    await jump(p, 30_000);
    await jump(p, 30_000);
    await jump(p, 30_000);
    await jump(p, 30_000);
    await jump(p, 30_000);
    let s = await said();
    assert.equal(s.length, 4, "the cap");
    assert.match(s[1], /running the tests/);
    assert.ok(new Set(s).size === 4, "varied");
    // The turn ends: no more updates (the report is retold instead).
    await p.evaluate(() => window.__report({ chat: "c1", kind: "answer", title: "Tabs test", text: "Tabs test finished" }));
    await hand(2);
    await p.evaluate(() => window.__report({ chat: "c1", kind: "answer", title: "Tabs test", text: "Tabs test finished" }));
    await jump(p, 60_000);
    assert.equal((await said()).length, 4, "stops as soon as the turn ends");
    // A due update when the chat isn't working any more (the report is on its way): not said.
    await hand(3);
    await p.evaluate(() => { window.__log.status = "idle"; });
    await jump(p, 31_000);
    assert.equal((await said()).length, 4, "the turn ended meanwhile: not said");
    await p.evaluate(() => { window.__log.status = "working"; });
    // "Stop updating me": stop_updates.
    await hand(4);
    await p.evaluate(() => { window.__ev({ type: "response.created", response: { id: "su" } }); window.__ev({ type: "response.function_call_arguments.done", name: "stop_updates", call_id: "s1", arguments: "{}" }); });
    await until(p, () => window.__log.sent.some((m) => m.type === "conversation.item.create" && m.item && m.item.call_id === "s1"));
    await p.evaluate(() => window.__ev({ type: "response.done", response: { id: "su" } }));
    await jump(p, 61_000);
    assert.equal((await said()).length, 4, "stop_updates ends them");
    assert.ok(!(await p.evaluate(() => window.__log.tools)).includes("stop_updates"), "stop_updates is the overlay's own");
    // Mute ends them too.
    await hand(5);
    await p.evaluate(() => document.querySelector("#left [data-mute]").click());
    await jump(p, 61_000);
    assert.equal((await said()).length, 4, "mute ends them");
  } finally { await b.close(); }
});
