// The menu on the left (owner-approved mockup A, 2026-12-19): a column of icons at the left edge; an icon's panel shows while
// the mouse is over it and goes when it leaves; a click keeps it open; the eye hides every control but itself; "Talking in"
// above the chat's own controls at the bottom right.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const fakes = () => {
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  window.WebSocket = class { send() {} close() {} };
};

test("VM1 hover shows an icon's panel and leaving hides it; a click keeps it; the eye hides the rest and brings it back; 'Talking in' sits above the chat's controls", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    const pick = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "type2" }], pick, target: { chat: "c1", title: "Tabs test" } }), pick);
    const panel = () => p.evaluate(() => { const e = document.querySelector(".rp"); return e ? e.dataset.panel : null; });
    for (const id of ["voice", "speed", "volume", "screen", "transcript", "mute", "eye"]) assert.equal(await p.locator(`[data-rail=${id}]`).count(), 1, id);
    assert.equal(await p.locator("#left .pill").count(), 0, "nothing left at the bottom left");
    assert.equal(await p.locator("#right [data-transcript], #right [data-screen]").count(), 0, "only the chat's model, effort and mode at the bottom right");
    // Hover, leave.
    await p.hover("[data-rail=voice]");
    assert.equal(await panel(), "voice");
    assert.match(await p.innerText(".rp"), /Voice model[\s\S]*Voice/);
    await p.hover("[data-rail=speed]");
    assert.equal(await panel(), "speed");
    await p.mouse.move(700, 300);
    await p.waitForTimeout(400);
    assert.equal(await panel(), null, "the mouse left: the panel goes");
    // Into the panel: it stays.
    await p.hover("[data-rail=volume]");
    const r = await p.locator(".rp").boundingBox();
    await p.mouse.move(r.x + 20, r.y + 20, { steps: 4 });
    await p.waitForTimeout(400);
    assert.equal(await panel(), "volume");
    // A click keeps it; another closes it.
    await p.click("[data-rail=voice]");
    await p.mouse.move(700, 300);
    await p.waitForTimeout(400);
    assert.equal(await panel(), "voice", "kept after a click");
    await p.hover("[data-rail=speed]");
    assert.equal(await panel(), "voice", "a kept panel isn't replaced by hovering another icon");
    await p.click("[data-rail=voice]");
    await p.mouse.move(700, 300);
    await p.waitForTimeout(400);
    assert.equal(await panel(), null);
    // Choosing a voice from the panel.
    await p.click("[data-rail=voice]");
    await p.click('.rp [data-voice="eve"]');
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.settings.voice), "eve");
    await p.keyboard.press("Escape");
    assert.equal(await panel(), null, "Esc closes a kept panel");
    // The eye.
    await p.click("[data-rail=eye]");
    assert.equal(await p.evaluate(() => document.body.classList.contains("hid")), true);
    assert.equal(await p.locator("[data-rail=voice]").isVisible(), false);
    assert.equal(await p.locator("#right").isVisible(), false);
    assert.equal(await p.locator("[data-rail=eye]").isVisible(), true);
    assert.equal(await p.locator("[data-rail=eye]").getAttribute("title"), "Show the controls");
    await p.click("[data-rail=eye]");
    assert.equal(await p.locator("[data-rail=voice]").isVisible(), true);
    // "Talking in" above the chat's controls, their right edges lined up.
    const cp = await p.locator("#cp .pill").boundingBox(), rt = await p.locator("#right").boundingBox();
    assert.ok(cp.y + cp.height <= rt.y, "above");
    assert.ok(Math.abs((cp.x + cp.width) - (rt.x + rt.width)) <= 2, "right edges lined up: " + (cp.x + cp.width) + " / " + (rt.x + rt.width));
  } finally { await b.close(); }
});

test("VM2 a soft shade from the left edge behind the menu, shown with the bubble (owner, 2026-12-19)", async () => {
  const { readFileSync } = await import("node:fs");
  const h = readFileSync(join(here, "..", "voice.html"), "utf8");
  assert.match(h, /\.darkl\{position:fixed;inset:0;pointer-events:none;opacity:0;[^}]*linear-gradient\(to right,rgba\(0,0,0,\.7\) 0,/);
  assert.match(h, /body\.on\.rail-l \.darkl,body\.on\.rail-r \.darkr\{opacity:1\}/, "the shade follows the menu's side");
  assert.match(h, /<div class="darkl"><\/div>/);
});

test("VM3 the eye hides everything but itself (wave and shades too); dragged, it stays where it's left (kept for next time); a click without dragging brings everything back (owner, 2026-12-19)", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    const pick = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "type2" }], pick, target: { chat: "c1", title: "Tabs test" } }), pick);
    await p.click("[data-rail=eye]");
    const hidden = (sel) => p.evaluate((sel) => getComputedStyle(document.querySelector(sel)).visibility === "hidden", sel);
    for (const sel of [".stage", ".dark", ".darkl", "#right", "#cp"]) assert.equal(await hidden(sel), true, sel + " hidden");
    assert.equal(await p.locator("[data-rail=voice]").isVisible(), false);
    assert.equal(await p.locator("[data-rail=eye]").isVisible(), true);
    // Drag it.
    const e = await p.locator("[data-rail=eye]").boundingBox();
    await p.mouse.move(e.x + 20, e.y + 20); await p.mouse.down(); await p.mouse.move(600, 300, { steps: 8 }); await p.mouse.move(900, 500, { steps: 8 }); await p.mouse.up();
    const at = await p.locator("[data-rail=eye]").boundingBox();
    assert.ok(Math.abs(at.x + 20 - 900) <= 3 && Math.abs(at.y + 20 - 500) <= 3, "moved under the pointer: " + JSON.stringify(at));
    assert.equal(await p.evaluate(() => document.body.classList.contains("hid")), true, "a drag isn't a click: still hidden");
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem("gf-voice-eye")));
    assert.ok(kept && Math.abs(kept.x - at.x) <= 2 && Math.abs(kept.y - at.y) <= 2, "kept for next time: " + JSON.stringify(kept));
    // A click brings everything back, the menu around the eye's place.
    await p.click("[data-rail=eye]");
    assert.equal(await p.evaluate(() => document.body.classList.contains("hid")), false);
    assert.equal(await p.locator("[data-rail=voice]").isVisible(), true);
    const shown = await p.locator("[data-rail=eye]").boundingBox();
    assert.ok(Math.abs(shown.x - at.x) <= 4 && Math.abs(shown.y - at.y) <= 4, "the menu opens where the eye was left (changed 2026-12-19)");
    // Hidden again: the eye where it was left.
    await p.click("[data-rail=eye]");
    const again = await p.locator("[data-rail=eye]").boundingBox();
    assert.ok(Math.abs(again.x - at.x) <= 1 && Math.abs(again.y - at.y) <= 1, "where it was left");
  } finally { await b.close(); }
});

test("VM4 shown again, the menu opens where the eye was left, kept on the screen; its panels open to the side with room and fit above the bottom; the shade follows its side (owner, 2026-12-19)", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    const pick = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "type2" }], pick, target: { chat: "c1", title: "Tabs test" } }), pick);
    const drag = async (x, y) => { const e = await p.locator("[data-rail=eye]").boundingBox(); await p.mouse.move(e.x + 20, e.y + 20); await p.mouse.down(); await p.mouse.move(x, y, { steps: 10 }); await p.mouse.up(); };
    const rect = (sel) => p.locator(sel).boundingBox();
    // The right edge.
    await p.click("[data-rail=eye]"); await drag(1230, 380); await p.click("[data-rail=eye]");
    let rail = await rect("#rail .rc"), eye = await rect("[data-rail=eye]");
    assert.ok(rail.x + rail.width <= 1280 && rail.y >= 0 && rail.y + rail.height <= 800, "on the screen");
    assert.ok(Math.abs(eye.y + 20 - 380) <= 4, "the eye where it was left");
    assert.equal(await p.evaluate(() => document.body.classList.contains("rail-r")), true);
    await p.hover("[data-rail=voice]");
    let panel = await rect(".rp");
    assert.ok(panel.x + panel.width <= rail.x, "the panel opens to the left");
    await p.mouse.move(640, 300); await p.waitForTimeout(400);
    // The bottom right corner.
    await p.click("[data-rail=eye]"); await drag(1230, 770); await p.click("[data-rail=eye]");
    rail = await rect("#rail .rc");
    assert.ok(rail.y + rail.height <= 800, "kept above the bottom");
    await p.hover("[data-rail=voice]");
    panel = await rect(".rp");
    assert.ok(panel.y + panel.height <= 800 && panel.y >= 0, "the panel fits: " + JSON.stringify(panel));
    await p.mouse.move(640, 300); await p.waitForTimeout(400);
    // The middle: no side shade.
    await p.click("[data-rail=eye]"); await drag(640, 300); await p.click("[data-rail=eye]");
    assert.equal(await p.evaluate(() => document.body.classList.contains("rail-l") || document.body.classList.contains("rail-r")), false);
  } finally { await b.close(); }
});

test("VM5 the menu shown can be dragged too (by an icon or its bar), kept on the screen; a drag isn't a click; the bottom controls stay put (owner, 2026-12-19)", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    const pick = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "type2" }], pick, target: { chat: "c1", title: "Tabs test" } }), pick);
    await p.waitForTimeout(600); // (the slide-in is over)
    const right0 = await p.locator("#right").boundingBox();
    // Grab the Transcript icon and drag: the menu moves, Transcript isn't switched on.
    const t = await p.locator("[data-rail=transcript]").boundingBox();
    await p.mouse.move(t.x + 20, t.y + 20); await p.mouse.down(); await p.mouse.move(700, 400, { steps: 10 }); await p.mouse.up();
    const t2 = await p.locator("[data-rail=transcript]").boundingBox();
    assert.ok(Math.abs(t2.x + 20 - 700) <= 4 && Math.abs(t2.y + 20 - 400) <= 4, "moved under the pointer: " + JSON.stringify(t2));
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.transcript), false, "a drag isn't a click");
    assert.equal(await p.evaluate(() => document.body.classList.contains("hid")), false);
    // Dragged past the right edge and the bottom: kept on the screen.
    await p.mouse.move(t2.x + 20, t2.y + 20); await p.mouse.down(); await p.mouse.move(1279, 799, { steps: 10 }); await p.mouse.up();
    const rc = await p.locator("#rail .rc").boundingBox();
    assert.ok(rc.x + rc.width <= 1280 && rc.y + rc.height <= 800 && rc.x >= 0 && rc.y >= 0, "on the screen: " + JSON.stringify(rc));
    assert.equal(await p.evaluate(() => document.body.classList.contains("rail-r")), true);
    await p.hover("[data-rail=speed]");
    const panel = await p.locator(".rp").boundingBox();
    assert.ok(panel.x + panel.width <= rc.x && panel.y + panel.height <= 800, "its panel opens to the left and fits");
    // A plain click still works.
    await p.mouse.move(640, 200); await p.waitForTimeout(300);
    await p.click("[data-rail=transcript]");
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.transcript), true);
    // The bottom controls didn't move.
    assert.deepEqual(await p.locator("#right").boundingBox(), right0);
  } finally { await b.close(); }
});
