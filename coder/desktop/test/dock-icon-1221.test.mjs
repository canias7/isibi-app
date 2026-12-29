// THE DOCK ICON STAYS (2026-12-21): with the Mac app 0.1.84 open, the Go Farther icon didn't show in the Dock, because a call had
// turned the app into one with no Dock icon and no menu bar of its own. float.js puts it back when the app comes to the front, and
// nothing in the app makes that call any more.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const F = require("../float.js");
const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function fakeApp(visible) {
  const s = { visible, shown: 0 };
  return { s, dock: { isVisible: () => s.visible, show: () => { s.shown++; s.visible = true; return Promise.resolve(); } } };
}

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
});

test("D4 main.js: no call that hides the Dock; the Dock icon brings the window back; the Dock's Quit quits", () => {
  assert.doesNotMatch(main, /setVisibleOnAllWorkspaces|app\.dock\.hide\(|setActivationPolicy\(["'](accessory|prohibited)/);
  assert.match(main, /app\.on\("activate", \(\) => \{ keepDock\(app\); oneFront\(\); \}\)/);
  assert.match(main, /onQuitting\(\(e\) => \{\n\s*quitting = true;/);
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
