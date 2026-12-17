// COMPUTER CONTROL ON A REAL WINDOWS SCREEN (2026-12-17): what the Windows test button's computer-control job found, kept here.
//   - The screen feed missed small changes: typing "hello from Coder" in Notepad moved the probe's mean 0.22 and a scroll 0.17,
//     under CHANGE_MIN (1.5), so the feed said "same". Now a few bytes moving a lot also count (computer-feed.js probeChanged).
//   - The elements list was empty on Windows: .NET's managed UI Automation showed Notepad's text area and status bar as blank
//     panes and no menu (registering its client-side providers didn't help). computer-win.ps1 now lists them through Windows'
//     own COM UI Automation, as Inspect and Narrator do, and keeps the managed walk only as a fallback.
// The live run itself is coder/desktop/test/win-computer-live.mjs (not part of npm test: it moves the real mouse).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const FD = require("../computer-feed.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

/** A probe like the real one on a 1024x768 screen (53x40, 4 bytes a pixel), plain white. */
const blank = () => new Uint8Array(53 * 40 * 4).fill(250);

test("WINCC-1 a word typed (a few probe bytes moving a lot) is a change, though the mean barely moves", () => {
  const a = blank(), b = blank();
  for (let i = 0; i < 17; i++) b[400 + i] = 70; // as measured: 17 bytes moved 24 or more, mean 0.22
  assert.ok(FD.probeDiff(a, b) < FD.CHANGE_MIN, "the mean alone would miss it");
  assert.equal(FD.probeChanged(a, b), true);
});
test("WINCC-2 still not a change: nothing moved, a flicker of every byte by a little, or one or two pixels", () => {
  const a = blank();
  assert.equal(FD.probeChanged(a, blank()), false);
  const flick = blank().map((v) => v - 1);
  assert.equal(FD.probeChanged(a, flick), false);
  const caret = blank(); caret[100] = 200; caret[101] = 200; caret[102] = 200; caret[104] = 200;
  assert.equal(FD.probeChanged(a, caret), false, "one pixel and a bit: under CHANGE_COUNT bytes");
  assert.ok(FD.CHANGE_COUNT >= 6 && FD.CHANGE_BYTE >= 16);
});
test("WINCC-3 a big change still counts by the mean; probes that can't be compared always count", () => {
  assert.equal(FD.probeChanged(blank(), new Uint8Array(53 * 40 * 4).fill(10)), true);
  assert.equal(FD.probeChanged(blank(), null), true);
  assert.equal(FD.probeChanged(Uint8Array.of(1, 2), Uint8Array.of(1)), true);
});
test("WINCC-4 the feed uses it: a small change moves the frame number on", async () => {
  let p = blank();
  const f = FD.makeFeed({ probe: async () => p, frame: async () => ({ type: "jpeg", data: "x", width: 1024, height: 768 }) });
  await f.view("t");
  const s = f.seq();
  p = blank(); for (let i = 0; i < 17; i++) p[400 + i] = 70;
  const v = await f.view("t");
  assert.ok(!v.same && f.seq() === s + 1);
  assert.equal((await f.view("t")).same, true, "and nothing new after it");
});
test("WINCC-5 the Windows helper lists elements through COM UI Automation first, the managed walk only as a fallback", () => {
  const ps = read("computer-win.ps1");
  assert.match(ps, /ff48dba4-60ef-4201-aa87-54103eef594e/, "CUIAutomation");
  for (const iid of ["30cbe57d-d9d0-452a-ab13-7ac5ac4825ee", "d22108aa-8ac5-49a5-837b-37bbb3d7591e", "4042c624-389c-4afc-a630-9df854a541fc"]) assert.ok(ps.includes(iid), iid);
  const el = ps.slice(ps.indexOf("'elements' {"));
  assert.ok(el.indexOf("[GfUia.Uia]::List(") < el.indexOf("AutomationElement]::FromHandle"), "COM first, managed after");
  // The element interface's slots: the properties sit at their places in IUIAutomationElement's table.
  const body = ps.slice(ps.indexOf("interface IEl {"), ps.indexOf("interface IWalker"));
  const slots = body.replace(/\[return:[^\]]*\]/g, "").match(/void s\d+\(\);|\w+ Current\w+ \{\s*get;\s*\}/g);
  const at = (n) => slots.findIndex((x) => x.includes(n));
  assert.deepEqual([at("CurrentProcessId"), at("CurrentControlType"), at("CurrentName"), at("CurrentClassName"), at("CurrentIsPassword"), at("CurrentIsOffscreen"), at("CurrentBoundingRectangle")], [17, 18, 20, 27, 32, 35, 40]);
  // The same roles both ways.
  for (const [id, role] of [[50000, "button"], [50004, "text field"], [50011, "menu item"], [50030, "document"]]) assert.match(ps, new RegExp(id + " = '" + role + "'"));
});
test("WINCC-6 the Windows test button runs the live driver and keeps its frames", () => {
  const wf = readFileSync(new URL("../../../.github/workflows/test-windows.yml", import.meta.url), "utf8");
  assert.match(wf, /node test\/win-computer-live\.mjs/);
  assert.match(wf, /upload-artifact@v4[\s\S]*computer-control-windows/);
  const drv = read("test/win-computer-live.mjs");
  for (const m of ["../computer-native.js", "../computer-shot.js", "../computer-feed.js", "dipToScreenPoint", "screenToDipRect"]) assert.ok(drv.includes(m), m);
});
