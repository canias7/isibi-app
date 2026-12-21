// COMPUTER CONTROL ON A REAL MAC (2026-12-18): the Mac test button (.github/workflows/test-mac.yml) and its driver
// (test/mac-computer-live.mjs). What its first runs found, on GitHub's macOS 15.8 and 26.7 runners (1024x768, scale 1):
//   - computer-mac.jxa worked as it is: open_app, the elements list (text area, menu bar), click, type, cmd+a, scroll, drag,
//     the save sheet's "Delete" button by name. The image's own TCC rows already allow Accessibility and Screen Recording.
//   - The Mac's automatic capitalization turned the typed "hello" into "Hello"; the workflow turned the Mac's text
//     substitutions off so text read back as typed. Since typing is by paste (2026-12-18) they stay on.
//   - Typing moved the probe's mean only 0.07-0.11 (under CHANGE_MIN 1.5): the feed saw it by the few-bytes rule, as on Windows.
// These checks keep the button safe and wired; the live run itself moves the real mouse, so it is not part of npm test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const FD = require("../computer-feed.js");
const root = (f) => readFileSync(new URL("../../../" + f, import.meta.url), "utf8");
const desk = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("MACCC-1 the Mac button runs only when pressed, deploys nothing and keeps the frames", () => {
  const y = root(".github/workflows/test-mac.yml");
  assert.match(y, /^on:\n {2}workflow_dispatch:/m);
  assert.doesNotMatch(y, /^ {2}push:/m, "no push trigger");
  // (2026-12-20: one secret, the model key, and only on the screen-ai step; screenai-1220.test.mjs. 2026-12-21: and on the
  // bash-ai step, bashai-1221.test.mjs.)
  assert.doesNotMatch(y.split("XAI_API_KEY: ${{ secrets.XAI_API_KEY }}").join(""), /wrangler|deploy-coder|secrets\./i);
  assert.match(y, /runs-on: \$\{\{ matrix\.os \}\}/);
  assert.match(y, /macos-latest/);
  assert.match(y, /node test\/mac-computer-live\.mjs/);
  assert.match(y, /name: computer-control-mac-/);
  // (2026-12-18, typing by paste: the Mac's text substitutions are no longer turned off; see ccpaste-1218.test.mjs.)
  assert.doesNotMatch(y, /defaults write -g \$k -bool false/);
});

test("MACCC-2 the driver uses the app's own code, the way main.js does", () => {
  const d = desk("test/mac-computer-live.mjs");
  for (const s of ['require("../computer-native.js")', 'require("../computer-shot.js")', 'require("../computer-feed.js")', "desktopCapturer.getSources", "makeNative({ platform: process.platform, dir: DESK", "C.shotSize("]) assert.ok(d.includes(s), s);
  assert.match(d, /pbpaste/);
  assert.match(d, /don\.\?t save\|delete/i);
});

test("MACCC-3 a word typed on the Mac runner (mean 0.07, 9 bytes over 24) is a change; the caret there is not", () => {
  const n = 64 * 40 * 4; // computer-shot.js PROBE_W x PROBE_H, 4 bytes a pixel (8480 measured: the 4:3 screen's 53x40)
  const a = new Uint8Array(n).fill(240);
  const typed = a.slice(); for (let i = 0; i < 9; i++) typed[3000 + i * 4] = 205;
  assert.ok(FD.probeDiff(a, typed) < FD.CHANGE_MIN);
  assert.equal(FD.probeChanged(a, typed), true);
  const caret = a.slice(); caret[500] = 222; caret[501] = 222; caret[502] = 222; // as measured: max 18, none over 24
  assert.equal(FD.probeChanged(a, caret), false);
});
