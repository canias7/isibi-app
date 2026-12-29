// THE PAGE'S ZOOM (2026-12-20): full size, and the person's own Ctrl/Cmd + − 0 (coder-window.js pageZoom, zoomKey, zoomAfter), set by
// main.js with Electron's own zoom and kept with the window's place.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const CW = require("../coder-window.js");
const read = (f) => readFileSync(join(here, "..", f), "utf8");

test("Z1 the zoom an app from before 2026-12-23 gave its small window, so the person's own steps carry over: half at 420 and below, full from 1100 and maximized", () => {
  for (const [w, max, z] of [[200, false, 0.5], [420, false, 0.5], [760, false, 0.75], [1100, false, 1], [2560, false, 1], [500, true, 1], [NaN, false, 0.5]]) assert.equal(CW.oldZoom(w, max), z, String(w));
});

test("Z2 the person's offset on full size: the page's zoom kept between 0.5 and 2, a bad saved value is 0", () => {
  assert.equal(CW.pageZoom(0), 1);
  assert.equal(CW.pageZoom(0.2), 1.2);
  assert.equal(CW.pageZoom(-0.3), 0.7);
  assert.equal(CW.pageZoom(-1), 0.5, "never under 0.5");
  assert.equal(CW.pageZoom(5), 2, "never over 2");
  assert.equal(CW.zoomOffsetOf("x"), 0);
  assert.equal(CW.zoomOffsetOf(undefined), 0);
  assert.equal(CW.zoomOffsetOf(9), 1.5);
});

test("Z3 the keys: Ctrl (Cmd on a Mac) with + or =, − and 0; only key presses, no Alt, not the other platform's key", () => {
  const k = (o, mac = false) => CW.zoomKey({ type: "keyDown", ...o }, mac);
  assert.equal(k({ control: true, key: "=" }), "in");
  assert.equal(k({ control: true, shift: true, key: "+" }), "in");
  assert.equal(k({ control: true, key: "+", code: "NumpadAdd" }), "in");
  assert.equal(k({ control: true, key: "-" }), "out");
  assert.equal(k({ control: true, key: "-", code: "NumpadSubtract" }), "out");
  assert.equal(k({ control: true, key: "0" }), "reset");
  assert.equal(k({ meta: true, key: "=" }, true), "in");
  assert.equal(k({ meta: true, key: "0" }, true), "reset");
  assert.equal(k({ control: true, key: "=" }, true), "", "Ctrl on a Mac is not the zoom key");
  assert.equal(k({ meta: true, key: "=" }), "", "the Windows key is not");
  assert.equal(k({ key: "=" }), "");
  assert.equal(k({ control: true, alt: true, key: "-" }), "");
  assert.equal(k({ control: true, key: "a" }), "");
  assert.equal(CW.zoomKey({ type: "keyUp", control: true, key: "=" }, false), "");
  assert.equal(CW.zoomKey(null, false), "");
});

test("Z4 a step: 0.1 bigger or smaller, stopping at 0.5 and 2 (a step back from the edge always changes it), 0 resets", () => {
  assert.equal(CW.zoomAfter(0, "in"), 0.1);
  assert.equal(CW.pageZoom(CW.zoomAfter(0.1, "in")), 1.2);
  assert.equal(CW.zoomAfter(0.3, "reset"), 0);
  assert.equal(CW.zoomAfter(0.2, "nothing"), 0.2);
  assert.equal(CW.pageZoom(CW.zoomAfter(-0.5, "out")), 0.5, "already at 0.5");
  // (An offset that the edge swallows: one step back still changes it.)
  assert.equal(CW.pageZoom(CW.zoomAfter(1.5, "out")), 1.9);
  assert.equal(CW.pageZoom(CW.zoomAfter(-1, "in")), 0.6);
});

test("Z5 main.js: the page's zoom set by Electron (not CSS) on every page; the keys on the page; the menu steps; kept with the window's place; the Browser pane's place scaled", () => {
  const main = read("main.js");
  assert.match(main, /wc\.setZoomFactor\(z\)/);
  assert.match(main, /page\.webContents\.on\("did-navigate", \(\) => coderZoom\(w\)\);/);
  assert.match(main, /coderZoomKeys\(page\.webContents\);/);
  assert.match(main, /zoomOffset: coderZoomOffset/);
  assert.match(main, /coderZoomOffset = CW\.zoomOffsetOf\(st\.zoomOffset\);/);
  assert.match(main, /click: \(\) => coderZoomStep\("in", true\)/);
  assert.doesNotMatch(main, /setZoomLevel\(/);
  assert.match(main, /"desk:paneBounds"[^\n]*getZoomFactor\(\)[^\n]*x: sc\(o && o\.x\)/);
  // (Only web pages: the app's own offline page, a file, keeps its size.)
  assert.match(main, /if \(wc\.isDestroyed\(\) \|\| !\/\^https\?:\/i\.test\(wc\.getURL\(\) \|\| ""\)\) return;/);
});
