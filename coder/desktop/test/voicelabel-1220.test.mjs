// The left menu's icon names (owner-approved fix, 2026-12-20): pointing at Voice, Screen control or Profile showed the
// browser's own black name label (the native title tooltip) right on top of the opened panel's tabs (Speed, App access,
// Photo). The icons have no title now, only aria-label; a small dark label right of the menu names an icon only while no
// panel is open, and never over a panel.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const SHOTS = process.env.VOICE_LABEL_SHOTS || "";
const fakes = () => {
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "auto" }, target: { chat: "", title: "" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    profile: async () => ({ name: "chris", email: "c@x", photo: "", letter: "C" }),
    onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function open(b) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick, target: { chat: "c1", title: "Label test" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 } }), PICK);
  return p;
}
// The label's box (the ::after) as the page draws it, or null when it isn't shown.
const label = (p, id) => p.evaluate((id) => {
  const b = document.querySelector(`[data-rail=${id}]`), cs = getComputedStyle(b, "::after");
  if (cs.content === "none" || cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return null;
  const r = b.getBoundingClientRect(), w = parseFloat(cs.width), h = parseFloat(cs.height), left = r.left + parseFloat(cs.left), top = r.top + r.height / 2 - h / 2;
  return { x: left, y: top, w, h, text: cs.content };
}, id);
const panels = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp, #rail .rp .tab")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }).filter((r) => r.w && r.h));
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

withPw("VL1 the menu's icons have no native title tooltip; each keeps its aria-label", async (b) => {
  const p = await open(b);
  const rows = await p.evaluate(() => [...document.querySelectorAll("#rail [data-rail]")].map((e) => [e.dataset.rail, e.hasAttribute("title"), e.getAttribute("aria-label")]));
  assert.deepEqual(rows, [["eye", false, "Hide the controls"], ["voice", false, "Voice"], ["screen", false, "Screen control"], ["settings", false, "Settings"], ["profile", false, "Profile"]]);
  assert.deepEqual(p.errors, []);
});

withPw("VL2 pointing at Voice, Screen control or Profile opens its panel with no name label on it", async (b) => {
  const p = await open(b);
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const [id, name] of [["voice", "voice"], ["screen", "screen-control"], ["profile", "profile"]]) {
    await p.mouse.move(5, 795); await p.waitForTimeout(400);
    await p.hover(`[data-rail=${id}]`);
    await p.waitForTimeout(700); // (past the label's delay)
    assert.equal(await p.evaluate(() => document.getElementById("rail").classList.contains("open")), true, id + ": a panel is open");
    const ps = await panels(p);
    assert.ok(ps.length, id + ": the panel is there");
    assert.equal(await label(p, id), null, id + ": no label while its panel is open");
    for (const other of ["eye", "voice", "screen", "profile"]) assert.equal(await label(p, other), null, other + ": no label at all while a panel is open");
    if (SHOTS) await p.screenshot({ path: join(SHOTS, name + ".png") });
  }
  // A kept (clicked) panel: pointing at another icon shows no label over it either.
  await p.click("[data-rail=voice]");
  await p.hover("[data-rail=screen]"); await p.waitForTimeout(700);
  assert.equal(await label(p, "screen"), null, "no label over a kept panel");
  assert.deepEqual(p.errors, []);
});

withPw("VL3 the eye, which has no panel, still shows its name to the right of the menu, clear of any panel, after a short wait", async (b) => {
  const p = await open(b);
  await p.hover("[data-rail=eye]"); await p.waitForTimeout(700);
  const l = await label(p, "eye"), eye = await p.locator("[data-rail=eye]").boundingBox(), rc = await p.locator("#rail .rc").boundingBox();
  assert.ok(l, "the eye's label shows");
  assert.equal(l.text, '"Hide the controls"');
  assert.ok(l.x >= rc.x + rc.width, "right of the menu");
  assert.ok(Math.abs(l.y + l.h / 2 - (eye.y + eye.height / 2)) <= 1, "level with the eye");
  for (const r of await panels(p)) assert.ok(!overlaps(l, r), "never over a panel");
  // Opening a panel takes it away.
  await p.hover("[data-rail=voice]"); await p.waitForTimeout(700);
  assert.equal(await label(p, "eye"), null);
  assert.deepEqual(p.errors, []);
});
