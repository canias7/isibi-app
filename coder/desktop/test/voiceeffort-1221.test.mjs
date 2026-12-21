// SCREEN CONTROL'S EFFORT AS ITS OWN TAB (owner, 2026-12-21, on 0.1.83: "in the voice thing, on the left for the screen control
// where it shows the model, user can't choose effort level"). The panel had one tab "Model  Grok 4.7 · Medium ›" whose column
// held only the model; the efforts opened only from a third column off the model's own tab, easy to miss. Now Screen control's
// panel has "Model  Grok 4.7 ›" (the models) and "Effort  Medium ›" (Low, Medium, High, Extra high, each with its one line, a ✓
// on the one in use), like Coder's own model and effort. A choice goes the same way as before: voice-preload.js setScreenHelper
// → main.js voice:setScreenHelper → screen-agent.js makeScreenSettings (here the real store, in a temporary folder).
// Fakes only, no paid call. VOICE_EFFORT_SHOTS=<dir> saves screenshots.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { mkdirSync, readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const SHOTS = process.env.VOICE_EFFORT_SHOTS || "";
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const SA = require("../screen-agent.js");
const CW = require("../coder-window.js");

const withPw = (name, fn) => test(name, { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch { return; }
  try { await fn(b); } finally { await b.close(); }
});

const fakes = ([platform]) => {
  const noop = () => {};
  window.__log = [];
  const cc = { mode: platform === "linux" ? "none" : "limited", apps: ["Figma"], blocked: [], platform, access: true, screen: "granted", supported: platform !== "linux" };
  window.voiceApp = {
    state: async () => ({ tools: [] }), set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop, token: async () => null, tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [], onOpen: noop, onClosing: noop, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop, chats: async () => ({ chats: [] }), switchTo: async () => ({}),
    computerSettings: async () => cc, computerSave: async (o) => ({ ...cc, ...o }), computerIcon: async (n) => ({ name: n, icon: "" }),
    // (As voice-preload.js and main.js: the real store in Node, through the page's bindings.)
    screenHelper: () => window.__helperGet(),
    setScreenHelper: async (o) => { window.__log.push(["helper", JSON.parse(JSON.stringify(o))]); return window.__helperSet(o); },
    profile: async () => ({ name: "chris", email: "chris@example.com", photo: "", plan: "Free while testing", letter: "C" }), twoFactor: async () => ({ on: false }),
    account: { signOut: async () => true },
  };
  window.WebSocket = class { send() {} close() {} };
};
const PICK = { model: "grok", effort: "medium", mode: "auto", models: [{ id: "grok", name: "Grok 4.7", efforts: ["low", "medium", "high"] }] };
async function open(b, { width = 1440, height = 900, platform = "darwin", screen = true, coder = null } = {}) {
  const store = SA.makeScreenSettings(join(mkdtempSync(join(tmpdir(), "screen-helper-")), "screen-helper.json"));
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1 });
  p.store = store;
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  // (main.js's two handlers, word for word in what they do.)
  await p.exposeFunction("__helperGet", () => SA.screenSettingsView(store.get()));
  await p.exposeFunction("__helperSet", (o) => { const r = store.set({ ...(o.model !== undefined ? { model: String(o.model) } : {}), ...(o.effort !== undefined ? { effort: String(o.effort) } : {}) }); return { ...SA.screenSettingsView(r), ...(r.error ? { error: r.error } : {}) }; });
  await p.addInitScript(fakes, [platform]);
  await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
  await p.waitForFunction(() => !!window.VoiceOverlay);
  await p.evaluate(([pick, screen, coder]) => {
    localStorage.clear();
    window.VoiceOverlay.show({ tools: screen ? [{ name: "stop_screen_task" }] : [], pick, target: { chat: "c1", title: "Effort test" }, settings: { voice: "eve", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 }, mic: "allowed", ...(coder ? { coder } : {}) });
    if (coder) window.VoiceOverlay.drawCoder();
  }, [PICK, screen, coder]);
  await p.waitForTimeout(500);
  return p;
}
const away = async (p) => { const v = p.viewportSize(); await p.mouse.move(v.width - 30, 30); await p.waitForTimeout(400); };
const tabs = (p, panel) => p.evaluate((panel) => [...document.querySelectorAll('#rail .rp[data-panel="' + panel + '"] > .tab')].map((t) => t.innerText.replace(/\s+/g, " ").trim()), panel);
const panels = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => e.dataset.panel));
const boxes = (p) => p.evaluate(() => [...document.querySelectorAll("#rail .rp[data-lv]")].map((e) => { const r = e.getBoundingClientRect(); return { panel: e.dataset.panel, x: r.left, y: r.top, b: r.bottom, r: r.right }; }));
const floorOf = (p) => p.evaluate(() => Math.min(...["wave", "left", "right"].map((id) => document.getElementById(id).getBoundingClientRect()).filter((r) => r.height).map((r) => r.top)));
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, name + ".png") }); } };

test("VE1 the wiring is the same as before: the preload's setScreenHelper, main.js's handler and the store; no native titles", () => {
  assert.match(src("voice-preload.js"), /setScreenHelper: \(o\) => ipcRenderer\.invoke\("voice:setScreenHelper"/);
  assert.match(src("main.js"), /ipcMain\.handle\("voice:setScreenHelper", voiceOnly\(\(o\) => \{ const r = screenSet\(\)\.set\(/);
  const vp = src("voice-panels.js");
  assert.match(vp, /data-sub="effort"/);
  assert.match(vp, /data-panel="effort" data-lv="2"/, "the efforts are the second column, beside the Effort tab");
  assert.doesNotMatch(vp, /\btitle="/);
  // The store keeps High.
  const s = SA.makeScreenSettings(join(mkdtempSync(join(tmpdir(), "screen-helper-")), "screen-helper.json"));
  assert.deepEqual(s.set({ model: "grok-4.7", effort: "high" }), { model: "grok-4.7", effort: "high" });
});

withPw("VE2 Screen control's panel: Model Grok 4.7 › and Effort Medium › as two tabs; Effort › opens Low, Medium, High, Extra high (each with its line, ✓ on Medium); picking High saves it to the screen helper's settings and shows High on the tab", async (b) => {
  const p = await open(b);
  await away(p);
  await p.hover("[data-rail=screen]"); await p.waitForTimeout(250);
  assert.deepEqual(await tabs(p, "screen"), ["Screen control", "Model Grok 4.7 ›", "Effort Medium ›", "App access Limited ›", "Permissions ›"]);
  // Model › : the models only (✓ on the one in use), no third column.
  await p.hover('#rail [data-sub="model"]'); await p.waitForTimeout(250);
  assert.deepEqual(await panels(p), ["screen", "model"]);
  assert.deepEqual(await tabs(p, "model"), ["Grok 4.7 ✓"]);
  // Effort › by pointing: its column beside it, and it stays open while the mouse goes across to it.
  await p.hover('#rail [data-sub="effort"]'); await p.waitForTimeout(250);
  assert.deepEqual(await panels(p), ["screen", "effort"]);
  assert.equal(await p.getAttribute('#rail [data-sub="effort"]', "aria-expanded"), "true");
  assert.deepEqual(await tabs(p, "effort"), ["Low Fastest, for simple steps", "Medium The default ✓", "High Thinks more, slower", "Extra high Thinks the most, slowest"]);
  assert.equal(await p.getAttribute('#rail [data-heffort="medium"]', "aria-checked"), "true");
  const t = await p.locator('#rail [data-sub="effort"]').boundingBox(), hi = await p.locator('#rail [data-heffort="high"]').boundingBox();
  await p.mouse.move(t.x + t.width - 10, t.y + t.height / 2);
  await p.mouse.move(hi.x + 30, hi.y + hi.height / 2, { steps: 12 }); await p.waitForTimeout(200);
  assert.deepEqual(await panels(p), ["screen", "effort"], "still open on the way across");
  await shot(p, "effort-column");
  await p.click('#rail [data-heffort="high"]'); await p.waitForTimeout(250);
  assert.deepEqual((await p.evaluate(() => window.__log)).filter((x) => x[0] === "helper"), [["helper", { model: "grok-4.7", effort: "high" }]]);
  assert.deepEqual(p.store.get(), { model: "grok-4.7", effort: "high" }, "the screen helper's settings: effort high");
  assert.equal((await tabs(p, "screen"))[2], "Effort High ›");
  assert.deepEqual(await tabs(p, "effort"), ["Low Fastest, for simple steps", "Medium The default", "High Thinks more, slower ✓", "Extra high Thinks the most, slowest"]);
  // The click kept the panel (pinned): it stays after the mouse leaves.
  await away(p);
  assert.deepEqual(await panels(p), ["screen", "effort"], "a click keeps it");
  await shot(p, "effort-high-chosen");
  // Choosing the one in use again sends nothing.
  await p.click('#rail [data-heffort="high"]'); await p.waitForTimeout(150);
  assert.equal((await p.evaluate(() => window.__log)).filter((x) => x[0] === "helper").length, 1);
  // Read again when the panel opens next time: High.
  await p.keyboard.press("Escape"); await away(p);
  await p.click("[data-rail=screen]"); await p.waitForTimeout(250);
  assert.equal((await tabs(p, "screen"))[2], "Effort High ›");
  // By clicking (not pointing): Effort › opens and keeps its column.
  await p.click('#rail [data-sub="effort"]'); await p.waitForTimeout(200);
  await away(p);
  assert.deepEqual(await panels(p), ["screen", "effort"]);
  assert.deepEqual(p.errors, []);
});

withPw("VE3 Effort works with Screen control off (no screen tools), on Windows, and on Linux (the switch dimmed, the tabs still there)", async (b) => {
  for (const [platform, screen] of [["darwin", false], ["win32", true], ["win32", false], ["linux", false]]) {
    const p = await open(b, { platform, screen });
    await away(p);
    await p.click("[data-rail=screen]"); await p.waitForTimeout(250);
    const what = platform + (screen ? " on" : " off");
    assert.deepEqual((await tabs(p, "screen")).slice(1, 3), ["Model Grok 4.7 ›", "Effort Medium ›"], what);
    if (!screen) assert.match(await p.getAttribute('#rail [data-screen]', "class"), /\bdis\b/, what + ": the switch dimmed");
    await p.hover('#rail [data-sub="effort"]'); await p.waitForTimeout(250);
    await p.click('#rail [data-heffort="xhigh"]'); await p.waitForTimeout(250);
    assert.deepEqual(p.store.get(), { model: "grok-4.7", effort: "xhigh" }, what + ": saved");
    assert.equal((await tabs(p, "screen"))[2], "Effort Extra high ›", what);
    if (platform === "linux") await shot(p, "effort-linux-off");
    assert.deepEqual(p.errors, [], what);
    await p.close();
  }
});

withPw("VE4 the Effort column fits on the screen, above the bottom controls and clear of Coder's window, at 1440x900 and 1280x720", async (b) => {
  for (const [w, h] of [[1440, 900], [1280, 720]]) {
    for (const withCoder of [false, true]) {
      const coder = withCoder ? { state: "open", glow: "", logo: null, rect: CW.defaultBounds({ x: 0, y: 0, width: w, height: h }) } : null;
      const p = await open(b, { width: w, height: h, coder });
      const floor = await floorOf(p);
      await away(p);
      await p.hover("[data-rail=screen]"); await p.waitForTimeout(250);
      await p.hover('#rail [data-sub="effort"]'); await p.waitForTimeout(250);
      const bs = await boxes(p);
      assert.deepEqual(bs.map((x) => x.panel), ["screen", "effort"]);
      for (const x of bs) {
        const what = w + "x" + h + (withCoder ? " with Coder" : "") + " → " + x.panel;
        assert.ok(x.y >= 0 && x.b <= floor - 11, what + ": above the bottom controls (" + Math.round(x.b) + " vs " + Math.round(floor) + ")");
        assert.ok(x.x >= 0 && x.r <= w, what + ": inside sideways");
        if (coder) { const c = coder.rect; assert.ok(x.r <= c.x || x.x >= c.x + c.width || x.b <= c.y || x.y >= c.y + c.height, what + ": clear of Coder's window"); }
      }
      // Every effort can be clicked where it is (nothing over it).
      for (const id of ["low", "medium", "high", "xhigh"]) {
        const hit = await p.evaluate((id) => { const e = document.querySelector('#rail [data-heffort="' + id + '"]'), r = e.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(at && at.closest('[data-heffort="' + id + '"]')); }, id);
        assert.ok(hit, w + "x" + h + ": " + id + " can be clicked");
      }
      if (withCoder) await shot(p, "effort-with-coder-" + w + "x" + h);
      assert.deepEqual(p.errors, []);
      await p.close();
    }
  }
});
