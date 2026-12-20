// The voice view's bottom chip menus in full view (owner-approved fix, 2026-12-20, found live: screenshot walk/84-ann). The
// effort menu (Low/Medium/High/Extra high) and the mode menu (Manual/Plan/Auto) open upward from their chips; at Coder's default
// place their top went under Coder's window, and the "Talking in" chip sat on top of them, covering "Extra high" and "Auto".
// Now an open menu draws above every voice-view control, stays above its chip and on screen, and keeps clear of Coder's window.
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
const SHOTS = process.env.VOICE_POP_SHOTS || "";
const read = (f) => readFileSync(join(here, "..", f), "utf8");

test("VP1 an open chip menu raises the stage above every control; placePop runs with placeTop", () => {
  const html = read("voice.html"), js = read("voice-overlay.js");
  const z = (sel) => { const m = html.match(new RegExp("(?:^|\\n|\\})" + sel.replace(/[.#]/g, "\\$&") + "\\{[^}]*z-index:(\\d+)")); return m ? Number(m[1]) : 0; };
  const up = Number((html.match(/body\.popup \.stage\{z-index:(\d+)\}/) || [])[1]);
  for (const sel of [".top", ".rail", ".quit", ".clogo"]) assert.ok(up > z(sel), sel + " " + z(sel));
  assert.match(js, /function placeTop\(\) \{\n {4}placePop\(\);/);
  assert.match(js, /CWL\.clearPlace\(box, cr, view, \{ margin: m \}\)/);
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

for (const [w, h] of [[1440, 900], [1280, 720], [1200, 640]]) {
  withPw(`VP2 ${w}x${h}: the effort and mode menus open clear of Coder's window at its default place, on screen, nothing on top of them`, async (b) => {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
    await p.addInitScript(fakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    await p.waitForFunction(() => !!window.VoiceOverlay);
    await p.evaluate((pick) => window.VoiceOverlay.show({ tools: [], pick, history: [], target: { chat: "", title: "" }, settings: { voice: "ara", voiceModel: "grok-voice-3.0", speed: 1, volume: 80 } }, 0), PICK);
    const cb = CW.defaultBounds({ x: 0, y: 0, width: w, height: h });
    await p.evaluate((r) => { const V = window.VoiceOverlay; V.S.coder = { state: "open", glow: "", logo: null, rect: r }; V.drawCoder(); }, cb);
    await p.waitForTimeout(450); // (the stage's fade in)
    for (const [pill, names] of [["effort", ["Low", "Medium", "High", "Extra high"]], ["mode", ["Manual", "Plan", "Auto"]]]) {
      await p.click(`[data-pill="${pill}"]`);
      const got = await p.evaluate(() => {
        const pop = document.querySelector("#stage .pop"); if (!pop) return null;
        const r = pop.getBoundingClientRect(), chip = pop.parentElement.querySelector(".pill").getBoundingClientRect();
        const items = [...pop.querySelectorAll(".it")].map((it) => { const q = it.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, top = document.elementFromPoint(x, y); return { text: it.textContent, top: !!top && (top === it || it.contains(top)), by: top ? (top.id || top.className || top.tagName) : "" }; });
        return { box: { x: r.left, y: r.top, width: r.width, height: r.height }, chipTop: chip.top, items };
      });
      assert.ok(got, pill + " menu open");
      assert.deepEqual(got.items.map((i) => i.text), names);
      assert.ok(!overlaps(got.box, cb), pill + " menu clear of Coder: " + JSON.stringify({ box: got.box, cb }));
      assert.ok(got.box.x >= 0 && got.box.y >= 0 && got.box.x + got.box.width <= w && got.box.y + got.box.height <= h, pill + " menu on screen");
      assert.ok(got.box.y + got.box.height <= got.chipTop, pill + " menu stays above its chip");
      for (const it of got.items) assert.ok(it.top, `${pill}: "${it.text}" is covered by ${it.by}`);
      if (SHOTS && pill === "effort") {
        mkdirSync(SHOTS, { recursive: true });
        await p.evaluate((r) => { document.documentElement.style.background = "#2a2d33"; const d = document.createElement("div"); d.id = "standin"; d.style.cssText = `position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;background:#faf9f7;border-radius:8px;z-index:20;font:13px sans-serif;color:#555;display:flex;align-items:center;justify-content:center`; d.textContent = "Coder's window (stand-in)"; document.body.appendChild(d); }, cb);
        await p.screenshot({ path: join(SHOTS, `voice-effort-menu-${w}x${h}.png`) });
        await p.evaluate(() => document.getElementById("standin").remove());
      }
      await p.keyboard.press("Escape");
    }
    // Coder hidden: the menu opens in its own place again, still above everything.
    await p.evaluate(() => { const V = window.VoiceOverlay; V.S.coder = { state: "min", glow: "green", logo: { x: 10, y: 10 }, rect: null }; V.drawCoder(); });
    await p.click('[data-pill="effort"]');
    const free = await p.evaluate(() => { const pop = document.querySelector("#stage .pop"); return { left: pop.style.left, chip: pop.parentElement.getBoundingClientRect().left, x: pop.getBoundingClientRect().left }; });
    assert.equal(free.left, "", "no shift without Coder's window");
    assert.deepEqual(errors, []);
  });
}
