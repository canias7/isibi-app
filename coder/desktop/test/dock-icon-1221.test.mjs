// THE DOCK ICON STAYS (2026-12-21). The owner, Mac app 0.1.84: when the app is open, the Go Farther icon doesn't show in the
// Dock. Electron's setVisibleOnAllWorkspaces with visibleOnFullScreen and without skipTransformProcessType turns the
// app into a UIElement app (no Dock icon, no app menu); main.js did it for the voice view at every start. float.js is the fix;
// the Mac test button's suite "dock" (test/dock-icon-live.mjs) checks it on a real Mac.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const F = require("../float.js");
const V = require("../voice.js");
const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function fakeWin() {
  const calls = [];
  return { calls, setAlwaysOnTop: (...a) => calls.push(["top", ...a]), setVisibleOnAllWorkspaces: (...a) => calls.push(["all", ...a]) };
}
function fakeApp(visible) {
  const s = { visible, shown: 0 };
  return { s, dock: { isVisible: () => s.visible, show: () => { s.shown++; s.visible = true; return Promise.resolve(); } } };
}

test("D1 floatEverywhere: every Space and over full screen, with skipTransformProcessType (the app keeps its Dock icon)", () => {
  const w = fakeWin();
  F.floatEverywhere(w, { app: fakeApp(true), platform: "darwin" });
  assert.deepEqual(w.calls, [["top", true, "screen-saver"], ["all", true, { visibleOnFullScreen: true, skipTransformProcessType: true }]]);
});

test("D2 keepDock: shows the Dock icon again only when it is hidden, only on a Mac", () => {
  const hidden = fakeApp(false);
  assert.equal(F.keepDock(hidden, "darwin"), true);
  assert.equal(hidden.s.shown, 1);
  const shown = fakeApp(true);
  assert.equal(F.keepDock(shown, "darwin"), false);
  assert.equal(shown.s.shown, 0);
  const win = fakeApp(false);
  assert.equal(F.keepDock(win, "win32"), false);
  assert.equal(win.s.shown, 0);
  assert.equal(F.keepDock(null, "darwin"), false);
  assert.equal(F.keepDock({ dock: { isVisible: () => { throw new Error("x"); } } }, "darwin"), false, "never throws");
  const w = fakeWin();
  const a = fakeApp(false);
  F.floatEverywhere(w, { app: a, platform: "darwin" });
  assert.equal(a.s.shown, 1, "floatEverywhere keeps the Dock icon too");
});

test("D3 the voice view and computer control's border are panels on a Mac only", () => {
  assert.equal(V.overlayOptions({ x: 0, y: 0, width: 5, height: 5 }, "p", "darwin").type, "panel");
  assert.equal(V.overlayOptions({ x: 0, y: 0, width: 5, height: 5 }, "p", "win32").type, undefined);
  assert.equal(V.overlayOptions({ x: 0, y: 0, width: 5, height: 5 }, "p", "linux").type, undefined);
  const c = F.compOverlayOptions({ x: 1, y: 2, width: 3, height: 4 }, "pre", "darwin");
  assert.equal(c.type, "panel");
  assert.equal(c.focusable, false);
  assert.equal(c.webPreferences.preload, "pre");
  assert.equal(c.webPreferences.partition, "gofarther-computer");
  assert.equal(F.compOverlayOptions({}, "pre", "win32").type, undefined);
});

test("D4 main.js: no call that hides the Dock is left; both floating windows go through float.js", () => {
  // Every setVisibleOnAllWorkspaces call passes skipTransformProcessType (main.js has none of its own now).
  for (const m of main.matchAll(/setVisibleOnAllWorkspaces\(([^)]*)\)/g)) assert.match(m[1], /skipTransformProcessType: true/, m[0]);
  assert.doesNotMatch(main, /app\.dock\.hide\(|setActivationPolicy\(["'](accessory|prohibited)/);
  assert.match(main, /voiceWin = new BrowserWindow\(V\.overlayOptions\([^\n]*\n[\s\S]{0,400}floatEverywhere\(voiceWin, \{ app \}\)/);
  assert.match(main, /compWin = new BrowserWindow\(compOverlayOptions\(b, [^\n]*\n\s*floatEverywhere\(compWin, \{ app \}\)/);
  // The Dock icon brings the voice view and Coder back (a minimized Coder too).
  assert.match(main, /app\.on\("activate", \(\) => \{ keepDock\(app\); if \(ONE\) \{ oneFront\(\); return; \} voiceShow\(\);[^\n]*win\.isMinimized\(\)\) win\.restore\(\)/);
  // The Dock's Quit quits: before-quit marks quitting first, so the voice view doesn't refuse to close.
  assert.match(main, /app\.on\("before-quit", \(e\) => \{\n\s*quitting = true;/);
  assert.match(main, /voiceWin\.on\("close", \(e\) => \{ if \(!quitting\) e\.preventDefault\(\); \}\)/);
});

test("D5 float.js ships in the app, and nothing else in the app hides the Dock", () => {
  assert.ok(pkg.build.files.includes("float.js"));
  for (const f of pkg.build.files.filter((x) => x.endsWith(".js"))) {
    const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.doesNotMatch(src, /dock\.hide\(\)/, f);
    for (const m of src.matchAll(/setVisibleOnAllWorkspaces\(([^)]*)\)/g)) assert.match(m[1], /skipTransformProcessType: true/, f + ": " + m[0]);
  }
  assert.equal((pkg.build.mac && pkg.build.mac.extendInfo && pkg.build.mac.extendInfo.LSUIElement) || false, false, "no LSUIElement in Info.plist");
});
