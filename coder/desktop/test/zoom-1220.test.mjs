// CODER ZOOMED OUT IN ITS SMALL WINDOW (owner-approved, 2026-12-20: "50 is fine, that way when its working user can see it"):
// the page's zoom follows the window's width (coder-window.js autoZoom / pageZoom), the person's Ctrl/Cmd + − 0 (zoomKey,
// zoomAfter), main.js sets it with Electron's own zoom on every resize, maximize and page, and a real Electron shows the page's
// desktop layout at the default size.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const CW = require("../coder-window.js");
const read = (f) => readFileSync(join(here, "..", f), "utf8");

test("Z1 the zoom from the width: 0.5 at the default 420 and below, 1.0 from 1100 and maximized, rising evenly, never under 0.5", () => {
  assert.equal(CW.autoZoom(CW.DEFAULT_W), 0.5);
  assert.equal(CW.DEFAULT_W, 420);
  assert.equal(CW.autoZoom(CW.MIN_W), 0.5);
  assert.equal(CW.autoZoom(200), 0.5);
  assert.equal(CW.autoZoom(1100), 1);
  assert.equal(CW.autoZoom(2560), 1);
  assert.equal(CW.autoZoom(760), 0.75);
  assert.equal(CW.autoZoom(500, true), 1, "maximized: full size");
  assert.equal(CW.autoZoom(NaN), 0.5);
  let last = 0;
  for (let w = 300; w <= 1600; w += 7) {
    const z = CW.autoZoom(w);
    assert.ok(z >= last, "never smaller for a wider window at " + w);
    assert.ok(z >= 0.5 && z <= 1, w + " → " + z);
    // (The page always gets its desktop layout, which starts at 761 page pixels.)
    if (w >= CW.MIN_W) assert.ok(w / z >= 761, "desktop layout at " + w + ": " + w / z);
    last = z;
  }
  assert.ok(CW.MIN_W / 0.5 >= 761, "the least width is wide enough at half size");
});

test("Z2 the person's offset: added at every size, the page's zoom kept between 0.5 and 2, a bad saved value is 0", () => {
  assert.equal(CW.pageZoom(420, 0), 0.5);
  assert.equal(CW.pageZoom(420, 0.2), 0.7);
  assert.equal(CW.pageZoom(420, -0.3), 0.5, "never under 0.5");
  assert.equal(CW.pageZoom(1400, 5), 2, "never over 2");
  assert.equal(CW.pageZoom(600, 0, true), 1);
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
  assert.equal(CW.zoomAfter(0, "in", 420), 0.1);
  assert.equal(CW.pageZoom(420, CW.zoomAfter(0.1, "in", 420)), 0.7);
  assert.equal(CW.zoomAfter(0, "out", 420), 0, "already at 0.5");
  assert.equal(CW.zoomAfter(0.3, "reset", 420), 0);
  assert.equal(CW.zoomAfter(0.2, "nothing", 420), 0.2);
  // (An offset that the edge swallows: one step out still makes it smaller.)
  assert.equal(CW.pageZoom(1200, CW.zoomAfter(1.5, "out", 1200)), 1.9);
  assert.equal(CW.pageZoom(420, CW.zoomAfter(-1, "in", 420)), 0.6);
  // (Maximized, the offset is still the person's.)
  assert.equal(CW.pageZoom(600, CW.zoomAfter(0, "out", 600, true), true), 0.9);
});

test("Z5 main.js: the page's zoom set by Electron (not CSS) on every layout (resize, maximize, full screen) and page; the bar never; the keys on the page and bar; the menu steps; kept with the window's place; the Browser pane's place scaled", () => {
  const main = read("main.js");
  assert.match(main, /function coderLayout\(w\) \{[\s\S]*?w\.pageView\.setBounds\([^)]*\);\n  coderZoom\(w\);/);
  assert.match(main, /wc\.setZoomFactor\(z\)/);
  assert.match(main, /CW\.pageZoom\(cw, coderZoomOffset, ONE \|\| w\.isMaximized\(\) \|\| w\.isFullScreen\(\)\)/);
  assert.match(main, /w\.on\("resize", \(\) => \{ coderLayout\(w\);/);
  assert.match(main, /w\.on\("maximize", \(\) => \{ coderLayout\(w\);/);
  assert.match(main, /w\.on\("unmaximize", \(\) => \{ coderLayout\(w\);/);
  assert.match(main, /w\.on\("enter-full-screen", \(\) => coderLayout\(w\)\);/);
  assert.match(main, /page\.webContents\.on\("did-navigate", \(\) => coderZoom\(w\)\);/);
  assert.match(main, /coderZoomKeys\(page\.webContents\); if \(bar\) coderZoomKeys\(bar\.webContents\);/);
  assert.doesNotMatch(main, /coderBar\.webContents\.setZoom|bar\.webContents\.setZoom/, "the bar is not zoomed");
  assert.match(main, /zoomOffset: coderZoomOffset/);
  assert.match(main, /coderZoomOffset = CW\.zoomOffsetOf\(st\.zoomOffset\);/);
  assert.match(main, /click: \(\) => coderZoomStep\("in", true\)/);
  assert.doesNotMatch(main, /setZoomLevel\(/, "the old menu's own zoom is gone");
  assert.match(main, /"desk:paneBounds"[^\n]*getZoomFactor\(\)[^\n]*x: sc\(o && o\.x\)/);
  // (Only web pages: the app's own offline page, a file, keeps its size.)
  assert.match(main, /if \(wc\.isDestroyed\(\) \|\| !\/\^https\?:\/i\.test\(wc\.getURL\(\) \|\| ""\)\) return;/);
});

// ── A REAL ELECTRON ─────────────────────────────────────────────────────────────────────────────────────────────────────
const electron = (() => {
  for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) {
    try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ }
  }
  return "";
})();
const hasXvfb = process.platform === "linux" && !process.env.DISPLAY ? spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0 : true;
const runnable = electron && hasXvfb && process.platform !== "win32";

test("Z6 in Electron: at the default size the page is at half size and sees 840 pixels, its desktop layout (sidebar); at the least size 768; medium in between; big at full size; the bar never zoomed", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), "zoom-ud-"));
  const args = ["--no-sandbox", "--force-device-scale-factor=1", "--user-data-dir=" + ud, join(here, "fixtures", "zoom-electron.js")];
  const r = process.platform === "linux" && !process.env.DISPLAY
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1600x1000x24", electron, ...args], { encoding: "utf8", timeout: 80000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ZOOM-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("ZOOM-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  assert.equal(o.small.zoom, 0.5);
  assert.ok(o.small.innerWidth >= 800, JSON.stringify(o.small));
  assert.equal(o.small.side, "block", "the desktop layout, with its sidebar");
  assert.ok(o.least.innerWidth >= 761 && o.least.side === "block", JSON.stringify(o.least));
  assert.ok(o.medium.zoom > 0.5 && o.medium.zoom < 1 && o.medium.side === "block", JSON.stringify(o.medium));
  assert.equal(o.big.zoom, 1);
  for (const k of ["small", "least", "medium", "big"]) assert.equal(o[k].barZoom, 1, k);
});
