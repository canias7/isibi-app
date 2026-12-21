// COMPUTER CONTROL AT ITS LIMITS (2026-12-18), the bugs the limits run on GitHub's real Mac and Windows found or confirmed
// (test/computer-limits-live.mjs, the "limits" suite of the Mac and Windows test buttons):
//   L1 a point off the view (x or y below 0, or at or past the view's size) is refused, not moved to the screen's edge and done
//      there; the edges themselves (0,0 and width-1,height-1) are done.
//   L2 an element from list_elements whose middle is now off the screen is refused.
//   L3 drag: the drop point is checked like the start: off the view refused, Go Farther's own window refused, a blocked app
//      refused, an app Limited doesn't list asks; and a drag before any look says to look first (it crashed on no view).
// No real mouse: the system helper and the screen are fakes.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../computer-run.js");

function rig({ mode = "full", apps = [], at = () => ({ name: "Notes" }), elements = [] } = {}) {
  const did = [];
  const native = {
    frontApp: async () => ({ name: "Notes" }), appAt: async (x, y) => at(x, y), windows: async () => [],
    click: async (...a) => { did.push(["click", ...a]); }, drag: async (...a) => { did.push(["drag", ...a]); },
    scroll: async (...a) => { did.push(["scroll", ...a]); }, key: async () => {}, type: async () => ({}), openApp: async () => {}, elements: async () => ({ elements }),
  };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } });
  const comp = R.makeComputer({ settings: () => ({ mode, apps }), native, capture, isSelf: (a) => /go farther/i.test(a && a.name), sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  return { comp, did };
}

test("L1 off the view is refused; the view's own edges are done", async () => {
  const { comp, did } = rig();
  await comp.act("c", "look", {});
  for (const [x, y] of [[-1, 10], [10, -1], [1372, 10], [10, 887], [99999, 99999], [-5000, -5000]]) {
    for (const name of ["click", "double_click", "right_click", "scroll", "show_on_screen"]) {
      const r = await comp.act("c", name, { x, y, direction: "down" });
      assert.equal(r.ok, false, name + " " + x + "," + y);
      assert.match(r.error, /off the screen: the view is 1372x887 pixels \(x 0 to 1371, y 0 to 886\)/);
    }
  }
  assert.deepEqual(did, [], "nothing done");
  assert.equal((await comp.act("c", "click", { x: 0, y: 0 })).ok, true);
  assert.deepEqual(did.at(-1).slice(1, 3), [0, 0]);
  assert.equal((await comp.act("c", "right_click", { x: 1371, y: 886 })).ok, true);
  const [, x, y] = did.at(-1);
  assert.ok(x >= 1725 && x <= 1727 && y >= 1114 && y <= 1116, "the bottom-right corner: " + x + "," + y);
});

test("L2 an element whose middle is off the screen is refused", async () => {
  const { comp, did } = rig({ elements: [{ name: "Below", role: "button", x: 100, y: 1200, width: 50, height: 20 }, { name: "Here", role: "button", x: 100, y: 100, width: 50, height: 20 }] });
  await comp.act("c", "look", {});
  await comp.act("c", "list_elements", {});
  assert.match((await comp.act("c", "click", { element: 1 })).error, /off the screen now/);
  assert.match((await comp.act("c", "click", { element: "Below" })).error, /off the screen now/);
  assert.equal((await comp.act("c", "click", { element: "Here" })).ok, true);
  assert.equal(did.length, 1);
});

test("L3 a drag's drop point: off the view, Go Farther's own window and blocked apps refused; an unlisted app asks; no view yet", async () => {
  const where = (x) => (x > 1500 ? { name: "Go Farther" } : x > 1000 ? { name: "1Password" } : x > 600 ? { name: "Microsoft Excel" } : { name: "Notes" });
  const { comp, did } = rig({ mode: "limited", apps: ["Notes"], at: (x) => where(x) });
  assert.match((await comp.act("c", "drag", { x: 10, y: 10, to_x: 20, to_y: 20 })).error, /Look at the screen first/, "no crash before a look");
  await comp.act("c", "look", {});
  assert.match((await comp.act("c", "drag", { x: 10, y: 10, to_x: 5000, to_y: 20 })).error, /The drop point: x 5000, y 20 is off the screen/);
  assert.match((await comp.act("c", "drag", { x: 10, y: 10, to_x: 1300, to_y: 20 })).error, /Go Farther's own window/);
  assert.match((await comp.act("c", "drag", { x: 10, y: 10, to_x: 900, to_y: 20 })).error, /never-these list/);
  const ask = await comp.act("c", "drag", { x: 10, y: 10, to_x: 600, to_y: 20 });
  assert.equal(ask.ok, false); assert.equal(ask.ask.app, "Microsoft Excel");
  assert.deepEqual(did, [], "nothing dragged");
  comp.grant("c", "Microsoft Excel", "once");
  assert.equal((await comp.act("c", "drag", { x: 10, y: 10, to_x: 600, to_y: 20 })).ok, true);
  assert.equal((await comp.act("c", "drag", { x: 10, y: 10, to_x: 100, to_y: 20 })).ok, true, "within the listed app");
  assert.equal(did.length, 2);
});

test("L4 the frame's covers: Go Farther's windows as the app names them, never its overlay from the system's list (Windows: all grey)", async () => {
  const masks = [];
  const native = {
    frontApp: async () => ({ name: "Notes" }), appAt: async () => ({ name: "Notes" }),
    // (What Windows lists: the overlay first, a click-through window of Go Farther over the whole screen; then the apps.)
    windows: async () => [{ name: "Go Farther", pid: 7, title: "Go Farther computer control", x: 0, y: 0, width: 1728, height: 1117 }, { name: "1Password", pid: 9, x: 10, y: 10, width: 100, height: 100 }, { name: "Notes", pid: 8, x: 200, y: 0, width: 400, height: 300 }],
  };
  const capture = async ({ mask }) => { masks.push(mask); return { type: "jpeg", data: "AAAA", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } }; };
  const comp = R.makeComputer({ settings: () => ({ mode: "full" }), native, capture, isSelf: (a) => Number(a && a.pid) === 7, selfRects: () => [{ x: 1300, y: 800, width: 400, height: 300 }], sleep: async () => {}, settleMs: 0 });
  await comp.act("c", "look", {});
  assert.deepEqual(masks[0], [{ x: 1300, y: 800, width: 400, height: 300 }, { x: 10, y: 10, width: 100, height: 100 }], "the main window and the blocked app; not the overlay");
});

test("L5 the app's wiring: the overlay covers the whole screen on a Mac; every window of Go Farther but the overlays is covered", () => {
  const { readFileSync } = require("node:fs");
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  // (Its options moved to float.js compOverlayOptions, 2026-12-21.)
  assert.match(main, /compWin = new BrowserWindow\(compOverlayOptions\(b, /);
  const F = require("../float.js");
  assert.equal(F.compOverlayOptions({ x: 0, y: 0, width: 10, height: 10 }, "p").enableLargerThanScreen, true, "else a Mac pushes it below the menu bar and its bottom edge off the screen");
  const jxa = readFileSync(new URL("../computer-mac.jxa", import.meta.url), "utf8");
  assert.match(jxa, /se\.keystroke\("a", \{ using: \["command down"\] \}\); pause\(0\.15\); se\.keyCode\(51\)/, "clear waits for select-all");
  // (changed 2026-12-19: the voice view is the app) Coder's window is a BaseWindow; BaseWindow.getAllWindows lists it with the rest.
  assert.match(main, /selfRects: \(\) => BaseWindow\.getAllWindows\(\)\.filter\(\(w\) => !w\.isDestroyed\(\) && w !== compWin && w !== voiceWin && w !== compHelper/);
});

test("L6 the app's own Escape presses never stop it; the person's still do", async () => {
  let t = 10_000;
  // (The watcher sees each Escape the step presses; audit 2026-12-18: only those many are not counted.)
  const comp = R.makeComputer({ settings: () => ({ mode: "full" }), now: () => t,
    native: { frontApp: async () => ({ name: "Notes" }), appAt: async () => ({ name: "Notes" }), windows: async () => [], key: async (mods, key, repeat) => { for (let i = 0; i < (key === "escape" ? repeat - 1 : 0); i++) { comp.escape(t); t += 50; } }, type: async () => ({}) },
    capture: async () => ({ type: "jpeg", data: "AAAA", width: 100, height: 100, bounds: { x: 0, y: 0, width: 100, height: 100 } }), sleep: async () => {}, settleMs: 0 });
  await comp.act("c", "look", {});
  assert.equal((await comp.act("c", "key", { keys: "Escape", repeat: 2 })).ok, true);
  t += 100; comp.escape(t); // (the watcher sees the last one just after the step ends)
  assert.equal((await comp.act("c", "key", { keys: "Escape" })).ok, true, "two steps' Escapes in a row");
  t += 100; comp.escape(t);
  assert.equal((await comp.act("c", "type", { text: "x" })).ok, true);
  assert.equal(comp.stopped(), null, "not stopped by its own keys");
  t += 1000; assert.equal(comp.escape(t), false); t += 300; assert.equal(comp.escape(t), true, "the person's Esc twice");
  assert.equal(comp.stopped(), "c");
});

test("L7 a blocked app known by its window's title is named as listed; Windows' list of an Electron app gets a second walk", () => {
  const C = require("../computer.js");
  const d = C.decide({ settings: { mode: "full" }, app: { name: "Windows Explorer", process: "explorer", title: "Credential Manager" } });
  assert.equal(d.verdict, "blocked");
  assert.match(d.why, /^Credential Manager is on the never-these list/);
  assert.match(C.decide({ settings: { mode: "full" }, app: { name: "1Password 7" } }).why, /^1Password 7 is on the never-these list/);
  const { readFileSync } = require("node:fs");
  const ps = readFileSync(new URL("../computer-win.ps1", import.meta.url), "utf8");
  assert.match(ps, /if \(\$list\.Count -lt 3\) \{ Start-Sleep -Milliseconds 600; \$again = \[GfUia\.Uia\]::List/);
});

test("L8 the Mac helper: a large scroll is sent in events of at most 5 lines; no app marked frontmost is not an error", () => {
  const { readFileSync } = require("node:fs");
  const jxa = readFileSync(new URL("../computer-mac.jxa", import.meta.url), "utf8");
  assert.match(jxa, /var sy = Math\.max\(-5, Math\.min\(5, dy\)\), sx = Math\.max\(-5, Math\.min\(5, dx\)\);/);
  assert.match(jxa, /function frontProcess\(se\)[\s\S]*whose\(\{ unixId: f\.pid \}\)/);
  assert.match(jxa, /var p = frontProcess\(se\);\n  if \(!p\) return \{ app: "", elements: \[\] \};/);
  // (The scroll's arithmetic, as the script runs it: 50 lines down → ten events of 5; 7 right → 5 and 2.)
  const ev = [];
  let dy = -50, dx = 0;
  while (dy !== 0 || dx !== 0) { const sy = Math.max(-5, Math.min(5, dy)), sx = Math.max(-5, Math.min(5, dx)); ev.push([sy, sx]); dy -= sy; dx -= sx; }
  assert.equal(ev.length, 10); assert.ok(ev.every(([y]) => y === -5));
  const ev2 = []; dy = 0; dx = -7;
  while (dy !== 0 || dx !== 0) { const sy = Math.max(-5, Math.min(5, dy)), sx = Math.max(-5, Math.min(5, dx)); ev2.push([sy, sx]); dy -= sy; dx -= sx; }
  assert.deepEqual(ev2, [[0, -5], [0, -2]]);
});

test("L9 Windows: what goes to the helper is ASCII (any code page carries it), and comes back the same; the helper answers in ASCII", async () => {
  const N = require("../computer-native.js");
  const text = "smile 😀👍🏽 مرحبا こんにちは नमस्ते — \"q\" \\ é";
  const j = N.asciiJson({ op: "type", text });
  assert.match(j, /^[\x00-\x7e]*$/, "only ASCII");
  assert.equal(JSON.parse(j).text, text, "the same text when read");
  // The runner writes exactly that to the helper's stdin.
  const { EventEmitter } = require("node:events");
  const written = [];
  const child = new EventEmitter();
  child.stdout = new EventEmitter(); child.stdout.setEncoding = () => {};
  child.stdin = { write: (s) => { written.push(s); const q = JSON.parse(s); setImmediate(() => child.stdout.emit("data", JSON.stringify({ id: q.id, ok: true, value: q.text }) + "\n")); }, end() {} };
  child.kill = () => {};
  const run = N.winRunner({ dir: "/x", spawn: () => child });
  assert.equal(await run("type", { text }), text);
  assert.match(written[0], /^[\x00-\x7e]*\n$/);
  const { readFileSync } = require("node:fs");
  const ps = readFileSync(new URL("../computer-win.ps1", import.meta.url), "utf8");
  assert.match(ps, /function Ascii\(\[string\]\$j\) \{ return \[regex\]::Replace\(\$j, '\[\^\\x00-\\x7E\]'/);
  assert.equal((ps.match(/\[Console\]::Out\.WriteLine\(\(Ascii \(/g) || []).length, 2, "both answers, done and failed");
});

test("L10 the overlay keeps a drawing's label on the screen near an edge", () => {
  const { readFileSync } = require("node:fs");
  const js = readFileSync(new URL("../computer-overlay.js", import.meta.url), "utf8");
  assert.match(js, /const dx = r\.left < pad \? pad - r\.left : r\.right > innerWidth - pad \? innerWidth - pad - r\.right : 0; if \(dx\) l\.style\.marginLeft/);
});

test("L11 the tag's Stop and Resume act on the mouseup too (Windows lost the mousedown), once per press", () => {
  const { readFileSync } = require("node:fs");
  const js = readFileSync(new URL("../computer-overlay.js", import.meta.url), "utf8");
  assert.match(js, /\$\(id\)\.addEventListener\("mouseup", go\); \$\(id\)\.addEventListener\("click", go\);/);
  assert.match(js, /if \(t - at < 600\) return;/, "a mouseup and its click count once");
  assert.match(js, /press\("stop", \(\) => \{ if \(S\.count\) \{ endCount\(false\); return; \} if \(A\) A\.stop\(\); \}\);/);
  assert.match(js, /press\("resume", \(\) => \{ if \(A\) A\.resume\(\); \}\);/);
});
