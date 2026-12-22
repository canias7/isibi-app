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
  assert.match(on, /SCREEN CONTROL IS ON/); assert.match(on, /not send_to_chat/); assert.match(on, /do_on_screen/);
});

test("SC2 the overlay: every instructions it sends carries the line while on; a press sends the change at once; off at each opening", () => {
  const o = src("voice-overlay.js");
  assert.match(o, /W\.send\(withScreen\(L\.sessionUpdate\(/, "the connection's first instructions");
  assert.match(o, /W\.send\(withScreen\(p\.update\)\)/, "a switch to another chat keeps it");
  assert.match(o, /el\.closest\("\[data-screen\]"\)\) \{\n\s+S\.screen = !S\.screen;[^\n]*\n\s+if \(W\.ready && S\.instr\) W\.send\(\{ type: "session\.update", session: \{ instructions: withLine\(S\.instr\) \} \}\);/);
  assert.match(o, /const withLine = \(t\) => \(S\.place \? String\(t \|\| ""\) : L\.screenInstructions\(t, S\.screen\)\);/, "with the new layout off (no place), the line as before");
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

// (changed 2026-12-19, stage 3: the menu's Screen control icon opens its panel; the switch is the panel's first tab, and with
//  App access None (no screen tools) it is off and can't be turned on.)
test("SC3 the Screen control switch, the first tab of its panel in the menu on the left: off with no screen tools; a press turns it on and off", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    const pick = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "send_to_chat" }], pick }), pick);
    assert.equal(await p.locator("[data-rail=screen]").getAttribute("aria-label"), "Screen control");
    await p.click("[data-rail=screen]");
    const sw = p.locator(".rp[data-panel=screen] [data-screen]");
    assert.match(await sw.getAttribute("class"), /\bdis\b/, "App access None: no screen tools");
    await sw.click();
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), false, "can't be turned on");
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "send_to_chat" }, { name: "stop_screen_task" }], pick, screen: false, pin: "screen" }), pick);
    assert.equal(await p.locator(".rp[data-panel=screen] [data-screen] .sw").getAttribute("aria-checked"), "false");
    await p.click(".rp[data-panel=screen] [data-screen]");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), true);
    assert.match(await p.locator(".rp[data-panel=screen] [data-screen] .sw").getAttribute("class"), /\bon\b/, "on: the switch is green");
    await p.click(".rp[data-panel=screen] [data-screen]");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), false);
  } finally { await b.close(); }
});
