// Coder's window sits higher, clear of the voice view's bottom controls (owner-approved fix, 2026-12-20: "the coder square should
// be up a little more, so the model effort dont collide"; screenshots walk/67-small and 84-chips). Its default place, and a saved
// place made again at the app's start, keep its bottom at least 24px above the "Talking in" chip's top (the highest of the bottom
// controls: Talking in, the wave, the microphone, and the Grok / Medium / Manual chips); on a short screen it goes up, then gets
// shorter, before it would reach them.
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
const SHOTS = process.env.CODER_POS_SHOTS || "";
const read = (f) => readFileSync(join(here, "..", f), "utf8");

const SIZES = [[1440, 900], [1280, 800], [1280, 720], [1920, 1080]];
const onArea = (r, a) => r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height;
const ctrlTop = (sc) => sc.y + sc.height - CW.CONTROLS_TOP;

test("CP1 the default place at 1440x900, 1280x800, 1280x720 and 1920x1080: bottom right, 24px or more above the controls, on screen", () => {
  assert.equal(CW.CONTROLS_GAP, 24);
  for (const [w, h] of SIZES) {
    // The whole screen as the work area (Linux, a hidden taskbar), a Windows taskbar at the bottom, a Mac menu bar and Dock.
    const screen = { x: 0, y: 0, width: w, height: h };
    for (const a of [{ ...screen }, { x: 0, y: 0, width: w, height: h - 48, screen }, { x: 0, y: 25, width: w, height: h - 25 - 70, screen }]) {
      const d = CW.defaultBounds(a);
      const tag = `${w}x${h} ${JSON.stringify(a)} → ${JSON.stringify(d)}`;
      assert.ok(onArea(d, a), "fully on screen: " + tag);
      assert.ok(d.y + d.height <= ctrlTop(screen) - CW.CONTROLS_GAP, "above the controls' top less 24: " + tag);
      assert.equal(d.x + d.width, a.x + a.width - CW.RIGHT_GAP, "right-aligned as before: " + tag);
      assert.deepEqual([d.width, d.height], [CW.DEFAULT_W, CW.DEFAULT_H], "its full default size: " + tag);
      assert.deepEqual(CW.coderBounds({}, [a]), d, "no saved place: the default");
    }
  }
  // Without a `screen`, the work area is taken as the screen (as the tests and the overlay pass it).
  const d = CW.defaultBounds({ x: 0, y: 0, width: 1440, height: 900 });
  assert.deepEqual(d, { x: 1440 - 24 - 420, y: 900 - 300 - 400, width: 420, height: 400 });
});

test("CP2 a short screen: higher first, then shorter (never under the least height), before reaching the controls", () => {
  for (const h of [640, 600, 560, 520]) {
    const a = { x: 0, y: 0, width: 1024, height: h };
    const d = CW.defaultBounds(a);
    assert.ok(onArea(d, a), h + ": on screen " + JSON.stringify(d));
    assert.ok(d.y + d.height <= h - CW.CONTROLS_TOP - 24, h + ": clear of the controls " + JSON.stringify(d));
    assert.ok(d.height >= CW.MIN_H && d.height <= CW.DEFAULT_H, h + ": " + d.height);
    if (d.height < CW.DEFAULT_H) assert.equal(d.y, CW.TOP_GAP, h + ": made shorter only once it reached the top");
  }
  assert.equal(CW.defaultBounds({ x: 0, y: 0, width: 1024, height: 600 }).height, 600 - 226 - 8);
  // Too short even at the least height: the least height, on screen (the least bad place).
  const a = { x: 0, y: 0, width: 1024, height: 400 }, d = CW.defaultBounds(a);
  assert.equal(d.height, CW.MIN_H); assert.ok(onArea(d, a));
});

test("CP3 a saved place that reaches the controls is moved up just enough at the app's start; one clear of them is kept", () => {
  const screen = { x: 0, y: 0, width: 1440, height: 900 }, line = 900 - 202 - 24;
  // The place seen live (walk/67-small): 340..740, over "Talking in" (698) and the chips.
  assert.deepEqual(CW.coderBounds({ x: 996, y: 340, width: 420, height: 400 }, [screen]), { x: 996, y: line - 400, width: 420, height: 400 });
  // Clear of them: untouched, even low and on the left.
  assert.deepEqual(CW.coderBounds({ x: 40, y: 200, width: 500, height: 474 }, [screen]), { x: 40, y: 200, width: 500, height: 474 });
  // Taller than the room above the line: up to the top, then shorter.
  assert.deepEqual(CW.coderBounds({ x: 100, y: 100, width: 800, height: 800 }, [screen]), { x: 100, y: 8, width: 800, height: line - 8 });
  // After a change of screen size (saved on a 1920x1080, now on a 1280x720 work area under a 48px taskbar).
  const small = { x: 0, y: 0, width: 1280, height: 672, screen: { x: 0, y: 0, width: 1280, height: 720 } };
  const r = CW.coderBounds({ x: 1476, y: 420, width: 420, height: 400 }, [small]);
  assert.ok(onArea(r, small) && r.y + r.height <= 720 - 226, JSON.stringify(r));
  assert.equal(r.height, 400);
  // A second screen: measured on its own screen.
  const two = [screen, { x: 1440, y: 0, width: 1920, height: 1080 }];
  assert.deepEqual(CW.coderBounds({ x: 2000, y: 700, width: 420, height: 360 }, two), { x: 2000, y: 1080 - 226 - 360, width: 420, height: 360 });
  // Only when the window is made: opening from the logo (where the person put it) keeps their place.
  assert.deepEqual(CW.windowAtLogo({ x: 1368, y: 692 }, { width: 420, height: 400 }, [screen]), { x: 996, y: 340, width: 420, height: 400 });
});

test("CP4 main passes each screen's bounds with its work area", () => {
  const main = read("main.js");
  assert.match(main, /\.map\(\(d\) => \(\{ \.\.\.d\.workArea, screen: d\.bounds \}\)\)/);
  assert.match(main, /CW\.coderBounds\(st, workAreas\(\)\)/);
  // The voice view covers the whole screen (bounds), which is why the line is measured from it.
  assert.match(read("voice.js"), /return \{ \.\.\.d\.bounds \};/);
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
const PICK = { model: "grok", effort: "medium", mode: "manual", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high", "xhigh"] }] };
const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});
const overlaps = (a, c) => a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height;

for (const [w, h] of SIZES) {
  withPw(`CP5 ${w}x${h}: at the default place, Coder's window meets neither "Talking in" nor the Grok / Medium / Manual chips; CONTROLS_TOP is the real chip's top`, async (b) => {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [], pick, history: [], target: { chat: "", title: "" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 } }, 0), PICK);
    const cb = CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
    await p.evaluate((r) => { const V = window.VoiceOverlay; V.S.coder = { state: "open", glow: "", logo: null, rect: r }; V.drawCoder(); }, cb);
    await p.waitForTimeout(450); // (the stage's fade in)
    // (On a busy machine it is still sliding into place then: up to 10 s more for it to land; the check below is the same. 2026-12-22.)
    await p.waitForFunction((y) => Math.round(document.querySelector("#cp .pill").getBoundingClientRect().top) === y, h - CW.CONTROLS_TOP, { timeout: 10000 }).catch(() => {});
    const boxes = await p.evaluate(() => {
      const r = (e) => { const q = e.getBoundingClientRect(); return { x: q.left, y: q.top, width: q.width, height: q.height }; };
      const out = { talking: r(document.querySelector("#cp .pill")) };
      for (const k of ["model", "effort", "mode"]) out[k] = r(document.querySelector(`[data-pill="${k}"]`));
      return out;
    });
    assert.equal(Math.round(boxes.talking.y), h - CW.CONTROLS_TOP, "CONTROLS_TOP matches the real 'Talking in' chip");
    for (const [k, box] of Object.entries(boxes)) {
      assert.ok(box.width > 0, k + " shows");
      assert.ok(!overlaps(box, cb), `${k} clear of Coder: ${JSON.stringify({ box, cb })}`);
      assert.ok(box.y >= cb.y + cb.height + CW.CONTROLS_GAP, `${k} at least 24px below Coder's window`);
    }
    if (SHOTS && w === 1440) {
      mkdirSync(SHOTS, { recursive: true });
      await p.evaluate((r) => { document.documentElement.style.background = "#7a7a7a"; const d = document.createElement("div"); d.id = "standin"; d.style.cssText = `position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;background:#faf9f7;border-radius:8px;z-index:20;font:13px sans-serif;color:#555;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 1px rgba(0,0,0,.2)`; d.textContent = "Coder's window (stand-in), new default place"; document.body.appendChild(d); }, cb);
      await p.screenshot({ path: join(SHOTS, "coderpos.png") });
    }
    assert.deepEqual(errors, []);
    await p.close();
  });
}
