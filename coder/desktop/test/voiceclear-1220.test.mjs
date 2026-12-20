// Two owner-approved fixes in the voice view (2026-12-20, found live at 1440x900):
// 1. The transcript went under Coder's window (a separate window above the voice view, bottom right), cutting off the person's
//    lines. While Coder's window shows, the transcript (and the greeting, "Talking in", its menu and the needs-you line) keep
//    clear of it; Coder hidden (–) or off (✕): the full width again. The main process tells the view on show, hide, move,
//    resize, minimize and restore.
// 2. The bottom buttons' black native name labels: no element in the voice view has a title; Transcript and the microphone
//    show the app's own small dark label above the button, never while a panel or menu is open.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const CW = require("../coder-window.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const SHOTS = process.env.VOICE_CLEAR_SHOTS || "";
const read = (f) => readFileSync(join(here, "..", f), "utf8");

test("VC1 clearOf: nothing to change when they don't meet; else moved left, then narrowed, past the menu's edge", () => {
  assert.equal(CW.clearOf({ x: 420, y: 220, width: 600, height: 396 }, null, 1440), null);
  assert.equal(CW.clearOf({ x: 340, y: 500, width: 600, height: 100 }, { x: 836, y: 60, width: 420, height: 400 }, 1280), null, "below it");
  assert.equal(CW.clearOf({ x: 100, y: 100, width: 300, height: 100 }, { x: 836, y: 60, width: 420, height: 400 }, 1280), null, "left of it");
  assert.deepEqual(CW.clearOf({ x: 420, y: 220, width: 600, height: 396 }, { x: 996, y: 240, width: 420, height: 400 }, 1440), { left: 380, width: 600 });
  assert.deepEqual(CW.clearOf({ x: 340, y: 119, width: 600, height: 317 }, { x: 836, y: 60, width: 420, height: 400 }, 1280), { left: 220, width: 600 });
  // No room to move: narrower, never nearer the left than the menu's edge.
  assert.deepEqual(CW.clearOf({ x: 340, y: 119, width: 600, height: 317 }, { x: 600, y: 60, width: 420, height: 400 }, 1280), { left: CW.CLEAR_EDGE, width: 600 - CW.CLEAR_GAP - CW.CLEAR_EDGE });
  // Too little room even then: the least width, as clear as it can be.
  const f = CW.clearOf({ x: 340, y: 119, width: 600, height: 317 }, { x: 300, y: 60, width: 900, height: 400 }, 1280);
  assert.equal(f.width, CW.CLEAR_MIN_W);
  // Coder on the left: the box starts after it.
  assert.deepEqual(CW.clearOf({ x: 340, y: 119, width: 600, height: 317 }, { x: 100, y: 60, width: 420, height: 400 }, 1280), { left: 536, width: 600 });
});

test("VC2 the main process tells the voice view of Coder's window on show, hide, minimize and restore, as on move and resize", () => {
  const m = read("main.js");
  assert.match(m, /for \(const ev of \["show", "hide", "minimize", "restore"\]\) w\.on\(ev, \(\) => coderMoved\(\)\);/);
  assert.match(m, /w\.on\("move", \(\) => coderMoved\(\)\);/);
  assert.match(m, /w\.on\("resize", \(\) => \{ coderLayout\(w\); coderMoved\(\); \}\);/);
  // (Only an open, shown, not minimized window has a rect.)
  assert.match(m, /const open = coderState === "open" && win && !win\.isDestroyed\(\) && win\.isVisible\(\) && !win\.isMinimized\(\);/);
});

test("VC3 no title attribute anywhere in the voice view's files", () => {
  for (const f of ["voice.html", "voice-overlay.js", "voice-panels.js", "voice-signin.js", "voice-card.js", "voice-profile.js", "voice-terms.js"]) {
    const src = read(f).replace(/<title>[^<]*<\/title>/, "");
    assert.doesNotMatch(src, /\stitle=/, f);
    assert.doesNotMatch(src, /\.title\s*=[^=]/, f);
  }
});

const fakes = () => {
  const noop = () => {};
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "", title: "" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    profile: async () => ({ name: "chris", email: "c@x", photo: "", letter: "C" }),
    onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, onCoder: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "manual", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
const HISTORY = [
  { who: "person", text: "Tell me a long story about a dragon, at least two minutes long." },
  { who: "ai", text: "Alright, settle in. In a valley..." },
  { who: "person", text: "Wait, stop. What is two plus two?" },
  { who: "ai", text: "Four. Want me to pick the dragon story back up, or something else?" },
  { who: "ai", text: "Didn't catch a word there. You still with me?" },
  { who: "person", text: "Mike is back on. Say yes if you hear me." },
  { who: "ai", text: "Yes, I hear you. Mike, good to have you." },
];
async function open(b, w, h) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(([pick, history]) => window.VoiceOverlay.show({ tools: [{ name: "type2" }], pick, history, target: { chat: "", title: "" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 } }), [PICK, HISTORY]);
  await p.click("[data-transcript]");
  await p.mouse.move(w / 2, 10);
  return p;
}
// Coder's window at its default place on this screen (the voice view covers the work area), shown or hidden.
const coderAt = (p, w, h, state) => p.evaluate(([b, state]) => {
  const V = window.VoiceOverlay;
  V.S.coder = state === "open" ? { state, glow: "", logo: null, rect: b } : { state, glow: state === "min" ? "green" : "red", logo: { x: b.x + b.width - 48, y: b.y + b.height - 48 }, rect: null };
  V.drawCoder();
}, [CW.defaultBounds({ x: 0, y: 0, width: w, height: h }), state]);
const box = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e || e.hidden || getComputedStyle(e).display === "none") return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
const lines = (p) => p.evaluate(() => [...document.querySelectorAll("#tx .ln")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }));
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

for (const [w, h] of [[1440, 900], [1280, 720]]) {
  withPw(`VC4 ${w}x${h}: the transcript stays clear of Coder's window at its default place, and takes the full width when Coder is hidden or off`, async (b) => {
    const p = await open(b, w, h);
    const full = await box(p, "#tx");
    assert.ok(full && full.w >= 590, "the transcript shows, full width");
    await coderAt(p, w, h, "open");
    const c = CW.defaultBounds({ x: 0, y: 0, width: w, height: h }), cb = { x: c.x, y: c.y, w: c.width, h: c.height };
    const tx = await box(p, "#tx");
    assert.ok(overlaps(full, cb), "it did meet Coder's window before the fix");
    assert.ok(!overlaps(tx, cb), JSON.stringify({ tx, cb }));
    assert.ok(tx.x + tx.w <= c.x - CW.CLEAR_GAP + 1, "ends a gap before Coder");
    assert.ok(tx.w >= CW.CLEAR_MIN_W && tx.x >= CW.CLEAR_EDGE - 1, "still readable, past the menu");
    for (const l of await lines(p)) assert.ok(!overlaps(l, cb), "no line under Coder's window");
    // The other things in the middle: none under Coder's window.
    for (const sel of ["#cp", "#al", "#cm", "#greet"]) { const r = await box(p, sel); if (r) assert.ok(!overlaps(r, cb), sel); }
    if (SHOTS) {
      // (Coder's real window is another window: a stand-in where it sits, for the picture only.)
      mkdirSync(SHOTS, { recursive: true });
      await p.evaluate(() => { document.documentElement.style.background = "#2a2d33"; }); // (a desktop behind, for the picture)
      await p.evaluate((c) => { const d = document.createElement("div"); d.id = "standin"; d.style.cssText = `position:fixed;left:${c.x}px;top:${c.y}px;width:${c.width}px;height:${c.height}px;background:#f7f6f3;z-index:99;font:600 13px system-ui;color:#111;box-sizing:border-box;padding:8px 12px;border-bottom:1px solid #ddd`; d.textContent = "Coder (stand-in for its window)"; document.body.appendChild(d); }, c);
      await p.screenshot({ path: join(SHOTS, `transcript-coder-open-${w}x${h}.png`) });
      await p.evaluate(() => document.getElementById("standin").remove());
    }
    for (const state of ["min", "off"]) {
      await coderAt(p, w, h, state);
      assert.deepEqual(await box(p, "#tx"), full, state + ": back to its own place and width");
      if (SHOTS && state === "min") await p.screenshot({ path: join(SHOTS, `transcript-coder-minimized-${w}x${h}.png`) });
    }
    // Opened again: clear again.
    await coderAt(p, w, h, "open");
    assert.ok(!overlaps(await box(p, "#tx"), cb));
    assert.deepEqual(p.errors, []);
  });
}

withPw("VC5 Coder's window dragged low over the bottom right: \"Talking in\" moves left of it", async (b) => {
  const p = await open(b, 1440, 900);
  const cp0 = await box(p, "#cp");
  assert.ok(cp0, "Talking in shows");
  const rect = { x: Math.round(cp0.x + cp0.w - 120), y: Math.round(cp0.y - 200), width: 420, height: 400 };
  await p.evaluate((rect) => { const V = window.VoiceOverlay; V.S.coder = { state: "open", glow: "", logo: null, rect }; V.drawCoder(); }, rect);
  const cp = await box(p, "#cp");
  assert.ok(!overlaps(cp, { x: rect.x, y: rect.y, w: rect.width, h: rect.height }), JSON.stringify(cp));
  await p.evaluate(() => { const V = window.VoiceOverlay; V.S.coder = { state: "min", glow: "green", logo: { x: 900, y: 600 }, rect: null }; V.drawCoder(); });
  assert.deepEqual(await box(p, "#cp"), cp0, "back in its place when Coder is hidden");
  assert.deepEqual(p.errors, []);
});

withPw("VC6 no element in the voice view has a title; Transcript and the microphone keep aria-label and a data-tip", async (b) => {
  const p = await open(b, 1440, 900);
  await p.evaluate(() => { const V = window.VoiceOverlay; V.S.coder = { state: "min", glow: "green", logo: { x: 900, y: 600 }, rect: null }; V.drawCoder(); });
  // Every panel and menu opened in turn, so their rows are drawn too.
  for (const id of ["voice", "screen", "profile"]) { await p.hover(`[data-rail=${id}]`); await p.waitForTimeout(150); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("[title]")].map((e) => e.outerHTML.slice(0, 80))), [], id); }
  await p.mouse.move(720, 10); await p.waitForTimeout(400);
  for (const sel of ["[data-pill=model]", "[data-pill=effort]", "[data-pill=mode]", "#cp .pill"]) {
    const el = await p.$(sel); if (!el) continue;
    await el.click(); await p.waitForTimeout(100);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("[title]")].map((e) => e.outerHTML.slice(0, 80))), [], sel);
    await p.keyboard.press("Escape"); await p.mouse.click(720, 10);
  }
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("[title]")].length), 0);
  const btns = await p.evaluate(() => [...document.querySelectorAll("#left button")].map((e) => [e.getAttribute("aria-label"), e.dataset.tip]));
  assert.deepEqual(btns, [["Transcript", "Transcript"], ["Mute the microphone", "Mute the microphone"]]);
  assert.deepEqual(p.errors, []);
});

// The label's box (the ::after) as drawn, or null when it isn't shown.
const tip = (p, sel) => p.evaluate((sel) => {
  const b = document.querySelector(sel), cs = getComputedStyle(b, "::after");
  if (cs.content === "none" || cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.99) return null;
  const r = b.getBoundingClientRect(), w = parseFloat(cs.width) + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), h = parseFloat(cs.height) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  return { x: r.left + r.width / 2 - w / 2, y: r.top - 8 - h, w, h, text: cs.content, btnTop: r.top };
}, sel);

withPw("VC7 pointing at Transcript or the microphone shows the app's own dark label above it after a short wait, never over an open panel or menu", async (b) => {
  const p = await open(b, 1440, 900);
  await p.hover("[data-transcript]");
  assert.equal(await tip(p, "[data-transcript]"), null, "not at once");
  await p.waitForTimeout(700);
  const t = await tip(p, "[data-transcript]");
  assert.ok(t, "shows after the wait");
  assert.equal(t.text, '"Transcript"');
  assert.ok(t.y + t.h <= t.btnTop, "above the button");
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("[data-transcript]"), "::after").backgroundColor), "rgba(10, 10, 10, 0.92)", "the app's dark style");
  if (SHOTS) await p.screenshot({ path: join(SHOTS, "label-transcript.png"), clip: { x: 300, y: 650, width: 400, height: 200 } });
  await p.hover("[data-mute]"); await p.waitForTimeout(700);
  assert.equal((await tip(p, "[data-mute]")).text, '"Mute the microphone"');
  // A rail panel kept open: no label at all.
  await p.click("[data-rail=voice]");
  await p.hover("[data-transcript]"); await p.waitForTimeout(700);
  assert.equal(await p.evaluate(() => document.getElementById("rail").classList.contains("open")), true);
  assert.equal(await tip(p, "[data-transcript]"), null, "no label while a panel is open");
  await p.click("[data-rail=voice]"); await p.mouse.move(720, 10); await p.waitForTimeout(400);
  // A menu (Grok's) open: no label either.
  const pick = await p.$("[data-pill=model]");
  if (pick) {
    await pick.click(); await p.waitForTimeout(100);
    assert.ok(await p.$(".pop"), "a menu is open");
    await p.hover("[data-mute]"); await p.waitForTimeout(700);
    assert.equal(await tip(p, "[data-mute]"), null, "no label while a menu is open");
  }
  assert.deepEqual(p.errors, []);
});
