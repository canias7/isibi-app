// The voice's Screen control button (owner, 2026-12-18): under the wave, between the mode and Transcript. On, the voice uses the
// screen itself instead of handing the job to the chat. Only while computer control is on; off at each opening; the words show
// when there is room, else the icon alone.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const L = require("../voice-logic.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("SC1 the instructions get the Screen control line only while it is on", () => {
  assert.equal(L.screenInstructions("base", false), "base");
  const on = L.screenInstructions("base", true);
  assert.ok(on.startsWith("base\n\n"));
  assert.match(on, /SCREEN CONTROL IS ON/); assert.match(on, /not send_to_chat/); assert.match(on, /type2/);
});

test("SC2 the overlay: every instructions it sends carries the line while on; a press sends the change at once; off at each opening", () => {
  const o = src("voice-overlay.js");
  assert.match(o, /W\.send\(withScreen\(L\.sessionUpdate\(/, "the connection's first instructions");
  assert.match(o, /W\.send\(withScreen\(p\.update\)\)/, "a switch to another chat keeps it");
  assert.match(o, /el\.closest\("\[data-screen\]"\)\) \{\n\s+S\.screen = !S\.screen;[^\n]*\n\s+if \(W\.ready && S\.instr\) W\.send\(\{ type: "session\.update", session: \{ instructions: L\.screenInstructions\(S\.instr, S\.screen\) \} \}\);/);
  assert.match(o, /S\.transcript = false; S\.screen = false;/, "off each time the bubble opens");
});

const fakes = () => {
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "eve", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  window.WebSocket = class { send() {} close() {} };
};

test("SC3 the button: only with computer control on; words when they fit, the icon alone when not; a press turns it on and off", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1800, height: 900 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    const pick = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "send_to_chat" }], pick }), pick);
    assert.equal(await p.locator("[data-screen]").count(), 0, "computer control off: no button");
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "send_to_chat" }, { name: "type2" }], pick, screen: false }), pick);
    const btn = p.locator("[data-screen]");
    assert.equal(await btn.count(), 1);
    assert.equal(await btn.getAttribute("title"), "Screen control");
    assert.equal(await p.evaluate(() => document.getElementById("right").classList.contains("narrow")), false, "wide screen: the words");
    assert.equal(await p.locator("[data-screen] .lbl").isVisible(), true);
    assert.equal(await btn.getAttribute("aria-pressed"), "false");
    await btn.click();
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), true);
    assert.match(await p.locator("[data-screen]").getAttribute("class"), /is-white/, "on: white, like Transcript");
    await p.locator("[data-screen]").click();
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), false);
    // A 1280-wide screen: the words don't fit, the icon alone; Transcript stays on the screen.
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.evaluate(() => window.dispatchEvent(new Event("resize")));
    assert.equal(await p.evaluate(() => document.getElementById("right").classList.contains("narrow")), true);
    assert.equal(await p.locator("[data-screen] .lbl").isVisible(), false);
    const tr = await p.locator("[data-transcript]").boundingBox();
    assert.ok(tr.x + tr.width <= 1280, "Transcript stays on the screen: " + (tr.x + tr.width));
  } finally { await b.close(); }
});
