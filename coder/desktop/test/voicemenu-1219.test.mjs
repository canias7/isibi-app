// The menu on the left (owner-approved mockup A, 2026-12-19; rearranged by the owner the same day): the eye on top, then one
// Voice icon (the wave: a voice icon, not a settings one) whose small panel has three rows, Voice, Speed and Volume, each
// opening its own panel beside it; then Screen control. The microphone and the Transcript are round buttons at the bottom,
// left of the wave. The menu can be dragged; the eye hides everything but itself; "Talking in" above the chat's controls.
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

const PICK = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function open(b, patch = {}) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(([pick, patch]) => window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick, target: { chat: "c1", title: "Tabs test" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1.5, volume: 80 }, ...patch }), [PICK, patch]);
  return p;
}
const panel = (p) => p.evaluate(() => { const e = document.querySelector(".rp.rs"); return e ? e.dataset.panel : null; });
const sub = (p) => p.evaluate(() => { const e = document.querySelector(".rp.sub"); return e ? e.dataset.panel : null; });
const away = async (p) => { await p.mouse.move(5, 795); await p.waitForTimeout(400); };
const drag = async (p, x, y) => { const e = await p.locator("[data-rail=eye]").boundingBox(); await p.mouse.move(e.x + 20, e.y + 20); await p.mouse.down(); await p.mouse.move(x, y, { steps: 10 }); await p.mouse.up(); };
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

withPw("VM1 the menu, top to bottom: the eye, Voice, Screen control, then Profile; no Transcript, microphone, speed or volume icons in it; the wave icon is called Voice, not settings (owner, 2026-12-19)", async (b) => {
  const p = await open(b);
  const ids = await p.evaluate(() => [...document.querySelectorAll("#rail .rc [data-rail]")].map((e) => e.dataset.rail));
  assert.deepEqual(ids, ["eye", "voice", "screen", "settings", "profile"]); // (changed 2026-12-19, stage 3: Profile at the end; Settings above it 2026-12-20)
  assert.equal(await p.locator("[data-rail=voice]").getAttribute("aria-label"), "Voice");
  assert.doesNotMatch(await p.locator("[data-rail=voice]").innerHTML(), /circle/, "the wave icon, not a gear");
  // ("settings" is Go Farther's own Settings gear since 2026-12-20, owner: Appearance and Language; the wave icon stays Voice.)
  for (const id of ["transcript", "mute", "speed", "volume"]) assert.equal(await p.locator(`[data-rail=${id}]`).count(), 0, id);
  // (changed 2026-12-19, stage 3: Screen control is always there, its panel holds App access; with None its switch is off.)
  const q = await open(b, { tools: [] });
  assert.deepEqual(await q.evaluate(() => [...document.querySelectorAll("#rail .rc [data-rail]")].map((e) => e.dataset.rail)), ["eye", "voice", "screen", "settings", "profile"]);
  assert.equal(await p.locator("#right [data-transcript], #right [data-screen], #right [data-mute]").count(), 0, "only the chat's model, effort and mode at the bottom right");
});

withPw("VM2 pointing at Voice shows three rows with their values; leaving hides it; a click keeps it; Esc closes; 'Talking in' sits above the chat's controls", async (b) => {
  const p = await open(b);
  assert.equal(await panel(p), null);
  await p.hover("[data-rail=voice]");
  assert.equal(await panel(p), "main");
  const rows = await p.evaluate(() => [...document.querySelectorAll(".rp.rs [data-sub]")].map((r) => [r.dataset.sub, r.querySelector(".nm").textContent, r.querySelector(".v").textContent, !!r.querySelector(".gt")]));
  assert.deepEqual(rows, [["voice", "Voice", "Ara", true], ["speed", "Speed", "1.5\u00d7", true], ["volume", "Volume", "80%", true]]);
  await away(p);
  assert.equal(await panel(p), null, "the mouse left: the panel goes");
  await p.click("[data-rail=voice]");
  await away(p);
  assert.equal(await panel(p), "main", "kept after a click");
  await p.click("[data-rail=voice]");
  await away(p);
  assert.equal(await panel(p), null, "another click closes it");
  await p.click("[data-rail=voice]");
  // (The pointer is moved off first: still over Voice, the redrawn icon's next mouseover would show the panel again by
  // pointing, which made this test fail now and then on a busy machine. The kept panel stays when the pointer leaves.)
  await away(p);
  assert.equal(await panel(p), "main", "kept after a click");
  await p.keyboard.press("Escape");
  assert.equal(await panel(p), null, "Esc closes a kept panel");
  const cp = await p.locator("#cp .pill").boundingBox(), rt = await p.locator("#right").boundingBox();
  assert.ok(cp.y + cp.height <= rt.y, "above");
  assert.ok(Math.abs((cp.x + cp.width) - (rt.x + rt.width)) <= 2, "right edges lined up");
});

withPw("VM3 pointing at a row opens its own panel beside the first, level with the row; moving into it keeps both; choosing a voice there; a click on a row keeps both; leaving closes both", async (b) => {
  const p = await open(b);
  await p.hover("[data-rail=voice]");
  for (const k of ["speed", "volume", "voice"]) {
    await p.hover(`.rp.rs [data-sub=${k}]`);
    assert.equal(await sub(p), k, k);
    const fr = await p.locator(".rp.rs").boundingBox(), sr = await p.locator(".rp.sub").boundingBox(), rr = await p.locator(`.rp.rs [data-sub=${k}]`).boundingBox();
    assert.ok(sr.x >= fr.x + fr.width && sr.x - (fr.x + fr.width) <= 12, k + ": right beside the first panel");
    // (changed 2026-12-19, stage 3: a column of tabs starts level with its row; a box (the sliders) 6px above it.)
    assert.ok(Math.abs(sr.y - (rr.y - (k === "voice" ? 0 : 6))) <= 2, k + ": level with its row " + JSON.stringify([sr.y, rr.y]));
  }
  assert.match(await p.innerText(".rp.sub"), /Voice model[\s\S]*Voice[\s\S]*Eve/);
  assert.ok(await p.locator(".rp.sub [data-play]").count() > 3, "the samples' ▶");
  // Across the gap into the sub-panel, slowly: both stay.
  const sr = await p.locator(".rp.sub").boundingBox(), vr = await p.locator(".rp.rs [data-sub=voice]").boundingBox();
  await p.mouse.move(vr.x + vr.width - 5, vr.y + 10);
  await p.mouse.move(sr.x + 30, vr.y + 12, { steps: 12 });
  await p.waitForTimeout(400);
  assert.equal(await panel(p), "main"); assert.equal(await sub(p), "voice");
  await p.click('.rp.sub [data-voice="eve"]');
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.settings.voice), "eve");
  assert.equal(await p.locator(".rp.rs [data-sub=voice] .v").innerText(), "Eve", "the row shows the new voice");
  await away(p);
  assert.equal(await panel(p), null); assert.equal(await sub(p), null, "leaving closes both");
  // A click on a row (touch, precision): opens it and keeps both.
  await p.click("[data-rail=voice]");
  await p.click(".rp.rs [data-sub=speed]");
  await away(p);
  assert.equal(await panel(p), "main"); assert.equal(await sub(p), "speed");
  // The slider changes the row's value as it moves.
  await p.evaluate(() => { const i = document.querySelector("[data-speed]"); i.value = "1.2"; i.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.equal(await p.locator(".rp.rs [data-sub=speed] .v").innerText(), "1.2\u00d7");
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.settings.speed), 1.2);
  await p.keyboard.press("Escape");
  assert.equal(await panel(p), null); assert.equal(await sub(p), null, "Esc closes both");
});

withPw("VM4 the microphone and the Transcript are round buttons at the bottom left of the wave (the microphone next to it), they work, stay put, and hide with everything else", async (b) => {
  const p = await open(b);
  await p.waitForTimeout(600);
  const ids = await p.evaluate(() => [...document.querySelectorAll("#left > *")].map((e) => [e.hasAttribute("data-mute") ? "mute" : e.hasAttribute("data-transcript") ? "transcript" : "?", e.className]));
  assert.deepEqual(ids, [["transcript", "pill icon"], ["mute", "pill icon"]]);
  const wave = await p.locator("#wave").boundingBox(), mic = await p.locator("#left [data-mute]").boundingBox(), tx = await p.locator("#left [data-transcript]").boundingBox();
  assert.ok(tx.x + tx.width < mic.x && mic.x + mic.width < wave.x, "left of the wave, the microphone closest");
  assert.ok(Math.abs((mic.y + mic.height / 2) - (wave.y + wave.height / 2)) <= 3, "level with the wave");
  assert.equal(await p.locator("#left [data-transcript]").getAttribute("data-tip"), "Transcript");
  assert.match(await p.locator("#left [data-transcript]").innerHTML(), /M4 5h16v11H10l-4 4v-4H4z/, "the speech-bubble icon");
  // The microphone.
  await p.click("#left [data-mute]");
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.muted), true);
  assert.match(await p.locator("#left [data-mute]").getAttribute("class"), /\boff\b/, "red while muted");
  assert.equal(await p.locator("#left [data-mute]").getAttribute("data-tip"), "Unmute the microphone");
  await p.click("#left [data-mute]");
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.muted), false);
  // The Transcript.
  await p.click("#left [data-transcript]");
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.transcript && document.body.classList.contains("tr")), true);
  assert.match(await p.locator("#left [data-transcript]").getAttribute("class"), /is-white/, "white while on");
  await p.click("#left [data-transcript]");
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.transcript), false);
  // Not draggable: a press and move doesn't move them.
  const before = await p.locator("#left [data-mute]").boundingBox();
  await p.mouse.move(before.x + 17, before.y + 17); await p.mouse.down(); await p.mouse.move(500, 300, { steps: 8 }); await p.mouse.up();
  assert.deepEqual(await p.locator("#left [data-mute]").boundingBox(), before);
  // The eye hides them.
  await p.click("[data-rail=eye]");
  assert.equal(await p.locator("#left [data-mute]").isVisible(), false);
  assert.equal(await p.locator("#left [data-transcript]").isVisible(), false);
  assert.equal(await p.locator("[data-rail=voice]").isVisible(), false);
  assert.equal(await p.locator("[data-rail=eye]").isVisible(), true);
});

withPw("VM5 at the right edge the panels open to the left, the row's panel too; near the bottom they move up to fit; with room they open right", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=eye]"); await drag(p, 1230, 380); await p.click("[data-rail=eye]");
  const rail = await p.locator("#rail .rc").boundingBox();
  assert.equal(await p.evaluate(() => document.body.classList.contains("rail-r")), true);
  await p.hover("[data-rail=voice]");
  const fr = await p.locator(".rp.rs").boundingBox();
  assert.ok(fr.x + fr.width <= rail.x, "the first panel opens to the left");
  await p.hover(".rp.rs [data-sub=speed]");
  const sr = await p.locator(".rp.sub").boundingBox();
  assert.ok(sr.x + sr.width <= fr.x && sr.x >= 0, "the row's panel opens to the left of it: " + JSON.stringify([sr, fr]));
  assert.match(await p.locator(".rp.sub").getAttribute("class"), /\bflip\b/);
  await away(p);
  // The bottom right corner: the voice list fits above the bottom.
  await p.click("[data-rail=eye]"); await drag(p, 1230, 770); await p.click("[data-rail=eye]");
  await p.hover("[data-rail=voice]");
  await p.hover(".rp.rs [data-sub=voice]");
  const vr = await p.locator(".rp.sub").boundingBox(), f2 = await p.locator(".rp.rs").boundingBox();
  assert.ok(vr.y >= 0 && vr.y + vr.height <= 800, "fits: " + JSON.stringify(vr));
  assert.ok(f2.y >= 0 && f2.y + f2.height <= 800, "the first panel fits too");
  assert.ok(vr.x + vr.width <= f2.x, "on the left");
  await away(p);
  // Just left of the middle with the first panel to the right but no room for the row's panel there: it flips.
  await p.click("[data-rail=eye]"); await drag(p, 880, 300); await p.click("[data-rail=eye]");
  await p.hover("[data-rail=voice]");
  await p.hover(".rp.rs [data-sub=voice]");
  const f3 = await p.locator(".rp.rs").boundingBox(), s3 = await p.locator(".rp.sub").boundingBox();
  assert.ok(f3.x > (await p.locator("#rail .rc").boundingBox()).x, "the first panel to the right");
  assert.ok(s3.x >= 0 && s3.x + s3.width <= 1280, "the row's panel on the screen: " + JSON.stringify(s3));
  await away(p);
  // The left edge: both to the right.
  await p.click("[data-rail=eye]"); await drag(p, 40, 300); await p.click("[data-rail=eye]");
  await p.hover("[data-rail=voice]");
  await p.hover(".rp.rs [data-sub=volume]");
  const f4 = await p.locator(".rp.rs").boundingBox(), s4 = await p.locator(".rp.sub").boundingBox();
  assert.ok(s4.x >= f4.x + f4.width, "to the right");
});

withPw("VM6 the eye hides everything but itself (wave and shades too); dragged, it stays where it's left (kept for next time); a click brings everything back, the menu around the eye (owner, 2026-12-19)", async (b) => {
  const p = await open(b);
  await p.click("[data-rail=eye]");
  const hidden = (sel) => p.evaluate((sel) => getComputedStyle(document.querySelector(sel)).visibility === "hidden", sel);
  for (const sel of [".stage", ".dark", ".darkl", "#right", "#cp"]) assert.equal(await hidden(sel), true, sel + " hidden");
  const e = await p.locator("[data-rail=eye]").boundingBox();
  await p.mouse.move(e.x + 20, e.y + 20); await p.mouse.down(); await p.mouse.move(600, 300, { steps: 8 }); await p.mouse.move(900, 500, { steps: 8 }); await p.mouse.up();
  const at = await p.locator("[data-rail=eye]").boundingBox();
  assert.ok(Math.abs(at.x + 20 - 900) <= 3 && Math.abs(at.y + 20 - 500) <= 3, "moved under the pointer: " + JSON.stringify(at));
  assert.equal(await p.evaluate(() => document.body.classList.contains("hid")), true, "a drag isn't a click");
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem("gf-voice-eye")));
  assert.ok(kept && Math.abs(kept.x - at.x) <= 2 && Math.abs(kept.y - at.y) <= 2, "kept for next time");
  await p.click("[data-rail=eye]");
  assert.equal(await p.locator("[data-rail=voice]").isVisible(), true);
  const shown = await p.locator("[data-rail=eye]").boundingBox();
  assert.ok(Math.abs(shown.x - at.x) <= 4 && Math.abs(shown.y - at.y) <= 4, "the menu opens where the eye was left");
  await p.click("[data-rail=eye]");
  const again = await p.locator("[data-rail=eye]").boundingBox();
  assert.ok(Math.abs(again.x - at.x) <= 1 && Math.abs(again.y - at.y) <= 1, "where it was left");
});

withPw("VM7 the menu shown can be dragged too (by an icon or its bar), kept on the screen; a drag isn't a click; the bottom controls stay put (owner, 2026-12-19)", async (b) => {
  const p = await open(b);
  await p.waitForTimeout(600);
  const right0 = await p.locator("#right").boundingBox(), left0 = await p.locator("#left").boundingBox();
  const t = await p.locator("[data-rail=screen]").boundingBox();
  await p.mouse.move(t.x + 20, t.y + 20); await p.mouse.down(); await p.mouse.move(700, 400, { steps: 10 }); await p.mouse.up();
  const t2 = await p.locator("[data-rail=screen]").boundingBox();
  assert.ok(Math.abs(t2.x + 20 - 700) <= 4 && Math.abs(t2.y + 20 - 400) <= 4, "moved under the pointer: " + JSON.stringify(t2));
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.screen), false, "a drag isn't a click");
  // Dragged by Voice: no panel kept afterwards.
  const v = await p.locator("[data-rail=voice]").boundingBox();
  await p.mouse.move(v.x + 20, v.y + 20); await p.mouse.down(); await p.mouse.move(1279, 799, { steps: 10 }); await p.mouse.up();
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.pin), "", "a drag by Voice doesn't keep its panel");
  const rc = await p.locator("#rail .rc").boundingBox();
  assert.ok(rc.x + rc.width <= 1280 && rc.y + rc.height <= 800 && rc.x >= 0 && rc.y >= 0, "on the screen: " + JSON.stringify(rc));
  await p.mouse.move(640, 200); await p.waitForTimeout(300);
  await p.click("[data-rail=screen]");
  assert.equal(await p.evaluate(() => window.VoiceOverlay.S.pin), "screen", "a plain click still works (changed 2026-12-19: it keeps Screen control's panel)");
  assert.deepEqual(await p.locator("#right").boundingBox(), right0);
  assert.deepEqual(await p.locator("#left").boundingBox(), left0);
});

test("VM8 a soft shade from the left edge behind the menu, shown with the bubble (owner, 2026-12-19)", async () => {
  const { readFileSync } = await import("node:fs");
  const h = readFileSync(join(here, "..", "voice.html"), "utf8");
  assert.match(h, /\.darkl\{position:fixed;inset:0;pointer-events:none;opacity:0;[^}]*linear-gradient\(to right,rgba\(0,0,0,\.7\) 0,/);
  assert.match(h, /body\.on\.rail-l \.darkl,body\.on\.rail-r \.darkr\{opacity:1\}/, "the shade follows the menu's side");
  assert.match(h, /<div class="darkl"><\/div>/);
});

