// Two owner-approved fixes in the voice view (2026-12-20, found live):
// 1. The eye ("Hide the controls") hides Coder's window too, as – does (Coder keeps working, its logo hidden with the rest);
//    showing the controls again brings Coder's window back only if the eye hid it (already hidden or off: left so).
// 2. The menu and its panels keep clear of Coder's window: the eye parked over where Coder's window is, then the controls shown,
//    the menu moved the least distance to a clear place; the Voice panel and its boxes flipped or moved up or down.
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
const SHOTS = process.env.VOICE_EYE_SHOTS || "";
const read = (f) => readFileSync(join(here, "..", f), "utf8");

test("VE1 eyeToggle: hiding minimizes an open Coder; showing opens it again only when the eye hid it", () => {
  assert.deepEqual(CW.eyeToggle(true, "open", false), { action: "minimize", byEye: true });
  assert.deepEqual(CW.eyeToggle(true, "min", false), { action: "", byEye: false });
  assert.deepEqual(CW.eyeToggle(true, "off", false), { action: "", byEye: false });
  assert.deepEqual(CW.eyeToggle(false, "min", true), { action: "open", byEye: false });
  assert.deepEqual(CW.eyeToggle(false, "min", false), { action: "", byEye: false }, "already minimized before: stays");
  assert.deepEqual(CW.eyeToggle(false, "off", true), { action: "", byEye: false }, "closed meanwhile: stays off");
  assert.deepEqual(CW.eyeToggle(false, "open", true), { action: "", byEye: false }, "opened meanwhile: nothing");
});

// main.js's own coderEye, run with the window's moves stubbed (main.js needs Electron to load whole).
function mainEye() {
  const src = read("main.js");
  const a = src.indexOf("let coderByEye = false;"), b = src.indexOf("/** ✕ : Coder stops.");
  assert.ok(a > 0 && b > a, "coderEye is in main.js");
  const calls = [];
  const env = { state: "open" };
  const f = new Function("CW", "env", "calls", `const ONE = false; let coderState = env.state;
    function coderMinimize() { calls.push("minimize"); if (coderState === "open") coderState = "min"; }
    function coderOpen() { calls.push("open"); coderState = "open"; coderByEye = false; }
    ${src.slice(a, b)}
    return { eye: (h) => coderEye(h), set: (s) => { coderState = s; }, get: () => coderState };`);
  return { ...f(CW, env, calls), calls };
}
test("VE2 main.js: the eye hides Coder's window and brings it back as it was", () => {
  let m = mainEye();
  m.eye(true); assert.deepEqual(m.calls, ["minimize"]); assert.equal(m.get(), "min");
  m.eye(false); assert.deepEqual(m.calls, ["minimize", "open"]); assert.equal(m.get(), "open");
  // Already minimized: hiding and showing leave it minimized.
  m = mainEye(); m.set("min");
  m.eye(true); m.eye(false); assert.deepEqual(m.calls, []); assert.equal(m.get(), "min");
  // Off: stays off.
  m = mainEye(); m.set("off");
  m.eye(true); m.eye(false); assert.deepEqual(m.calls, []); assert.equal(m.get(), "off");
  // Hidden by the eye, then closed (✕ from the tray, say): showing doesn't open it.
  m = mainEye(); m.eye(true); m.set("off"); m.eye(false); assert.deepEqual(m.calls, ["minimize"]);
  // The wiring: only the voice view asks; the preload sends it; ✕ and an open clear the mark.
  const src = read("main.js");
  assert.match(src, /ipcMain\.on\("voice:coderEye", \(e, hide\) => \{ if \(fromVoice\(e\)\) coderEye\(hide === true\); \}\);/);
  assert.match(src, /coderState = CW\.next\(coderState, "open"\); runHidden = false; coderLogo = null; coderByEye = false;/);
  assert.match(src, /coderState = CW\.next\(coderState, "close"\); runHidden = true; coderByEye = false;/);
  assert.match(read("voice-preload.js"), /coderEye: \(hide\) => ipcRenderer\.send\("voice:coderEye", hide === true\)/);
});

test("VE3 clearPlace: null when clear; else the nearest clear place inside the view", () => {
  const c = { x: 996, y: 240, width: 420, height: 400 }, view = { width: 1440, height: 900 };
  assert.equal(CW.clearPlace({ x: 24, y: 300, width: 64, height: 260 }, c, view), null);
  assert.equal(CW.clearPlace({ x: 1000, y: 260, width: 64, height: 260 }, null, view), null, "no Coder: no constraint");
  const p = CW.clearPlace({ x: 1040, y: 260, width: 64, height: 260 }, c, view);
  assert.deepEqual(p, { x: 996 - CW.CLEAR_GAP - 64, y: 260 }, "left of it, the least move");
  const q = CW.clearPlace({ x: 1040, y: 600, width: 64, height: 260 }, c, view);
  assert.ok(q.x + 64 <= c.x - CW.CLEAR_GAP || q.y >= c.y + c.height + CW.CLEAR_GAP, JSON.stringify(q));
  assert.ok(q.y + 260 <= 896 && q.x >= 4);
});

const fakes = () => {
  const noop = () => {};
  window.__eye = []; window.__cb = null;
  window.voiceApp = {
    state: async () => ({ settings: { voice: "ara", speed: 1, volume: 80 }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "", title: "" } }),
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    profile: async () => ({ name: "chris", email: "c@x", photo: "", letter: "C" }),
    onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
    onCoder: (f) => { window.__cb = f; }, coderOpen: noop, coderLogo: noop,
    coderEye: (h) => { window.__eye.push(h); },
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "manual", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function open(b, w, h, eye) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.addInitScript(fakes);
  if (eye) await p.addInitScript((e) => localStorage.setItem("gf-voice-eye", JSON.stringify(e)), eye);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [{ name: "stop_screen_task" }], pick, history: [], target: { chat: "", title: "" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 } }), PICK);
  await p.waitForTimeout(450); // (the slide-in)
  return p;
}
// What the main process would send: Coder open at `b`, or hidden (logo at its corner), or off.
const coderSays = (p, state, b) => p.evaluate(([state, b]) => window.__cb({ state, glow: state === "min" ? "green" : state === "off" ? "red" : "", logo: state === "open" ? null : { x: b.x + b.width - 48, y: b.y + b.height - 48 }, rect: state === "open" ? b : null }), [state, b]);
const box = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e || e.hidden || getComputedStyle(e).display === "none") return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
const overlaps = (a, c) => a.x < c.x + c.width && c.x < a.x + a.w && a.y < c.y + c.height && c.y < a.y + a.h;
const inside = (a, w, h) => a.x >= 0 && a.y >= 0 && a.x + a.w <= w && a.y + a.h <= h;
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const center = async (p, sel) => { const r = await box(p, sel); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };

withPw("VE4 the eye asks the main process to hide Coder's window, and to show it again; Coder's logo stays hidden meanwhile", async (b) => {
  const p = await open(b, 1440, 900);
  const c = CW.defaultBounds({ x: 0, y: 0, width: 1440, height: 900 });
  await coderSays(p, "open", c);
  await p.click('[data-rail="eye"]');
  assert.deepEqual(await p.evaluate(() => window.__eye), [true]);
  await coderSays(p, "min", c); // (the main process minimized it)
  assert.equal(await p.evaluate(() => { const l = document.getElementById("clogo"); return !l.hidden && getComputedStyle(l).visibility; }), "hidden", "the green logo is hidden with the rest");
  await p.click('[data-rail="eye"]');
  assert.deepEqual(await p.evaluate(() => window.__eye), [true, false]);
  assert.deepEqual(p.errors, []);
});

for (const [w, h] of [[1440, 900], [1280, 720]]) {
  withPw(`VE5 ${w}x${h}: the eye parked over Coder's window, then shown: the menu and the open Voice panel and its boxes stay clear of it`, async (b) => {
    const p = await open(b, w, h);
    const c = CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
    await coderSays(p, "open", c);
    await p.click('[data-rail="eye"]');
    await coderSays(p, "min", c);
    // Drag the eye to just inside Coder's window's top (where it is hidden now).
    const e0 = await center(p, '[data-rail="eye"]');
    await p.mouse.move(e0.x, e0.y); await p.mouse.down();
    await p.mouse.move(e0.x + 30, e0.y + 30, { steps: 4 });
    await p.mouse.move(c.x + 80, c.y + 30, { steps: 10 });
    await p.mouse.up();
    await p.click('[data-rail="eye"]');
    await coderSays(p, "open", c); // (the main process opened it again)
    const rc = await box(p, "#rail .rc");
    assert.ok(!overlaps(rc, c), "menu " + JSON.stringify({ rc, c }));
    assert.ok(inside(rc, w, h), "menu on the screen");
    // Coder moved meanwhile: re-checked.
    const c2 = { ...c, x: c.x - 200 };
    await coderSays(p, "open", c2);
    assert.ok(!overlaps(await box(p, "#rail .rc"), c2), "after Coder moved");
    await coderSays(p, "open", c);
    // The Voice panel, then Speed, then Voice (the long list).
    await p.click('[data-rail="voice"]');
    for (const sub of ["speed", "volume", "voice"]) {
      const s = await center(p, `[data-sub="${sub}"]`);
      await p.mouse.move(s.x, s.y);
      await p.waitForFunction((sub) => !!document.querySelector(`.rp[data-panel="${sub}"]`), sub);
      for (const sel of ["#rail .rc", '.rp[data-panel="main"]', `.rp[data-panel="${sub}"]`]) {
        const r = await box(p, sel);
        assert.ok(r && !overlaps(r, c), sel + " " + JSON.stringify({ r, c }));
        assert.ok(inside(r, w, h), sel + " on the screen");
      }
      if (SHOTS && sub === "speed") {
        mkdirSync(SHOTS, { recursive: true });
        await p.evaluate(() => { document.documentElement.style.background = "#2a2d33"; });
        await p.evaluate((c) => { const d = document.createElement("div"); d.id = "standin"; d.style.cssText = `position:fixed;left:${c.x}px;top:${c.y}px;width:${c.width}px;height:${c.height}px;background:#f7f6f3;z-index:99;font:600 13px system-ui;color:#111;box-sizing:border-box;padding:8px 12px;border-radius:10px`; d.textContent = "Coder (stand-in for its window)"; document.body.appendChild(d); }, c);
        await p.screenshot({ path: join(SHOTS, `menu-clear-of-coder-speed-${w}x${h}.png`) });
        await p.evaluate(() => document.getElementById("standin").remove());
      }
      if (SHOTS && sub === "voice") {
        await p.evaluate((c) => { const d = document.createElement("div"); d.id = "standin"; d.style.cssText = `position:fixed;left:${c.x}px;top:${c.y}px;width:${c.width}px;height:${c.height}px;background:#f7f6f3;z-index:99;font:600 13px system-ui;color:#111;box-sizing:border-box;padding:8px 12px;border-radius:10px`; d.textContent = "Coder (stand-in for its window)"; document.body.appendChild(d); }, c);
        await p.screenshot({ path: join(SHOTS, `menu-clear-of-coder-voices-${w}x${h}.png`) });
        await p.evaluate(() => document.getElementById("standin").remove());
      }
    }
    assert.deepEqual(p.errors, []);
  });
}

withPw("VE6 with Coder hidden or off, the menu and its panel are placed as before", async (b) => {
  const w = 1440, h = 900, c = CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
  const eye = { x: c.x + 80, y: c.y + 30 };
  const places = [];
  for (const state of [null, "min", "off"]) {
    const p = await open(b, w, h, eye);
    if (state) await coderSays(p, state, c);
    await p.click('[data-rail="voice"]');
    const s = await center(p, '[data-sub="speed"]');
    await p.mouse.move(s.x, s.y);
    await p.waitForFunction(() => !!document.querySelector('.rp[data-panel="speed"]'));
    const eb = await box(p, '[data-rail="eye"]');
    places.push(JSON.stringify([await box(p, "#rail .rc"), await box(p, '.rp[data-panel="main"]'), await box(p, '.rp[data-panel="speed"]')]));
    if (!state) assert.deepEqual([Math.round(eb.x), Math.round(eb.y)], [eye.x, eye.y], "the eye where it was left");
    assert.deepEqual(p.errors, []);
    await p.close();
  }
  assert.equal(places[1], places[0]); assert.equal(places[2], places[0]);
});
