import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { windowBounds, MIN_W } = require("../window-state.js");
const A = [{ x: 0, y: 0, width: 1440, height: 875 }];

test("WS1: a tiny saved window (640x520) opens at the default size, centred", () => {
  assert.deepEqual(windowBounds({ x: 10, y: 10, width: 640, height: 520 }, A), { width: 1280, height: 800, minWidth: 960, minHeight: 600 });
});
test("WS2: a good saved window on a screen is kept", () => {
  assert.deepEqual(windowBounds({ x: 50, y: 40, width: 1100, height: 700 }, A), { x: 50, y: 40, width: 1100, height: 700, minWidth: 960, minHeight: 600 });
});
test("WS3: a saved place on no screen is dropped; a size bigger than the screen fits it", () => {
  const b = windowBounds({ x: 5000, y: 40, width: 3000, height: 2000 }, A);
  assert.equal(b.x, undefined); assert.equal(b.width, 1440); assert.equal(b.height, 875);
});
test("WS5: a screen smaller than the usual least size (large scaling): the window fits it", () => {
  assert.deepEqual(windowBounds({}, [{ x: 0, y: 0, width: 910, height: 552 }]), { width: 910, height: 552, minWidth: 910, minHeight: 552 });
  assert.deepEqual(windowBounds({ x: 0, y: 0, width: 1280, height: 800 }, [{ x: 0, y: 0, width: 960, height: 552 }]), { x: 0, y: 0, width: 960, height: 552, minWidth: 960, minHeight: 552 });
});
test("WS4: nothing saved: the default; the least width keeps the sidebar", () => {
  assert.equal(windowBounds({}, A).width, 1280);
  assert.ok(MIN_W >= 900);
  const src = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  // (changed 2026-12-19: the voice view is the app; Coder's window is small and placed by coder-window.js coderBounds,
  //  voicefirst-1219.test.mjs. windowBounds is no longer used by main.js.)
  assert.match(src, /CW\.coderBounds\(st, workAreas\(\)\)/);
  assert.doesNotMatch(src, /minWidth: 380/);
  assert.match(readFileSync(new URL("../package.json", import.meta.url), "utf8"), /"window-state\.js"/);
});

test("WS-carry the new layout's first window opens where Coder's small one was, with its zoom; later its own is used (2026-12-23)", () => {
  const { carriedState } = require("../window-state.js"), S = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: 0, width: 1600, height: 900 }];
  const auto = (w, max) => (max || w >= 1100 ? 1 : 0.5), go = (st, was) => { const s = carriedState(st, was, S, auto); return { ...windowBounds(s, S), max: !!s.maximized, zoom: s.zoomOffset }; };
  const big = { x: 40, y: 50, width: 1200, height: 700, maximized: false, zoomOffset: 0.2 };
  assert.deepEqual(go({}, big), { x: 40, y: 50, width: 1200, height: 700, minWidth: 960, minHeight: 600, max: false, zoom: 0.2 }, "big enough: as it was");
  const small = go({}, { x: 2900, y: 400, width: 420, height: 400, maximized: false, zoomOffset: 0 });
  assert.deepEqual([small.x, small.y, small.width, small.height], [2240, 100, 1280, 800], "small: the usual size, on the same screen, all of it on the screen");
  assert.equal(go({}, { x: 10, y: 10, width: 420, height: 400, zoomOffset: 0.5 }).zoom, 0, "made readable in the small window: the full size reads the same");
  assert.equal(go({}, { x: 10, y: 10, width: 420, height: 400, zoomOffset: 0.7 }).zoom, 0.2);
  assert.equal(go({}, { x: 10, y: 10, width: 420, height: 400, zoomOffset: -0.1 }).zoom, -0.1);
  assert.equal(go({}, { ...big, maximized: true }).max, true);
  assert.deepEqual(go({ x: 1, y: 2, width: 1000, height: 650, zoomOffset: 0 }, big), { x: 1, y: 2, width: 1000, height: 650, minWidth: 960, minHeight: 600, max: false, zoom: 0 }, "its own, once saved");
  assert.equal(go({}, { x: 9000, y: 10, width: 420, height: 400, zoomOffset: 0 }).x, undefined, "a screen that is gone: the usual place");
  assert.equal(go({}, null).width, 1280);
});
