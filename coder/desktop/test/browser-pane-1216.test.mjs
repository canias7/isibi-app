// THE BROWSER PANE KEEPS PAINTING WHILE CLOSED (2026-12-16, from a live test: Coder used the browser five times, its
// screenshot came back blank, and the pane opened later on a white page). A web view that was never on screen has no
// picture (capturePage fails, the page is laid out at 0 by 0), so each folder's view is in the window from the start,
// parked at the pane's size with one corner pixel in the window. BP1-BP3 use a pretend view; BP4 runs a real Electron
// (under xvfb-run where there is no display) when one is installed.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = fileURLToPath(new URL(".", import.meta.url));
const { makePane, parkBounds, sideSize } = require("../browser-pane.js");

function fake() {
  const added = [], told = [];
  class View {
    constructor(o) { this.opts = o; this.visible = true; const wc = this.webContents = { url: "", title: "", on() {}, setWindowOpenHandler() {}, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} } },
      getURL: () => wc.url, getTitle: () => wc.title, isLoading: () => false, loadURL: async (u) => { wc.url = u; wc.title = "T"; }, invalidate: () => { wc.invalidated = (wc.invalidated || 0) + 1; },
      executeJavaScript: async () => "- heading \"Hi\" [ref=e1]", capturePage: async () => wc.img, navigationHistory: { canGoBack: () => false, canGoForward: () => false } }; }
    setBounds(b) { this.bounds = b; } setVisible(v) { this.visible = v; }
  }
  const w = { getContentSize: () => [1200, 800], contentView: { addChildView: (v) => added.push(v) } };
  const pane = makePane({ View, win: () => w, desk: { configFor: () => null }, send: (ch, m) => told.push(m), wait: async () => {} });
  return { pane, added, told };
}

test("BP1 a folder's view is in the window from its first step, parked at a side-pane size, never hidden", async () => {
  const { pane, added } = fake();
  await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "https://example.com" } });
  assert.equal(added.length, 1, "in the window before the pane was ever opened");
  const v = added[0];
  assert.equal(v.visible, true);
  assert.deepEqual(sideSize([1200, 800]), { width: 540, height: 740 });
  assert.deepEqual(v.bounds, { x: -539, y: -739, width: 540, height: 740 });
  assert.equal(v.bounds.x + v.bounds.width, 1, "one pixel across");
  assert.equal(v.bounds.y + v.bounds.height, 1, "one pixel down");
  assert.equal(v.opts.webPreferences.backgroundThrottling, false, "a parked page's timers keep running");
});

test("BP1b a screenshot in a tab nothing was opened in loads an empty page first: such a tab answers nothing, and the step waited 45 seconds", async () => {
  const { pane, added } = fake();
  await pane.forAgent({ folder: "/a", op: "act", args: { action: "screenshot" } });
  assert.equal(added[0].webContents.url, "about:blank");
});

test("BP2 opened, closed, reopened: the same view; closed it is parked at the pane's last size; another chat's folder is parked too", async () => {
  const { pane, added } = fake();
  await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "https://example.com" } });
  const r = pane.setBounds({ folder: "/a", x: 600, y: 60, width: 580, height: 700 });
  assert.equal(r.url, "https://example.com", "the page Coder is on");
  assert.equal(added.length, 1, "no fresh view");
  assert.deepEqual(added[0].bounds, { x: 600, y: 60, width: 580, height: 700 });
  assert.ok(added[0].webContents.invalidated >= 1, "drawn afresh when shown");
  await pane.forAgent({ folder: "/b", op: "act", args: { action: "open", url: "https://b.test" } });
  assert.deepEqual(added[1].bounds, parkBounds({ width: 580, height: 700 }));
  assert.deepEqual(added[0].bounds, { x: 600, y: 60, width: 580, height: 700 }, "the shown chat's pane stays where it is");
  pane.setBounds({ folder: "" });
  assert.deepEqual(added[0].bounds, { x: -579, y: -699, width: 580, height: 700 });
  assert.equal(added[0].visible, true);
  // (A zero-size placement from the page never shrinks the parked size.)
  pane.setBounds({ folder: "/a", x: 0, y: 0, width: 0, height: 0 });
  assert.deepEqual(added[0].bounds, { x: -579, y: -699, width: 580, height: 700 });
});

test("BP3 no picture is said plainly, never a blank screenshot; a page that changes its own address updates the bar", async () => {
  const { pane, added } = fake();
  await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "https://example.com" } });
  added[0].webContents.img = { isEmpty: () => true, toJPEG: () => Buffer.alloc(0) };
  let r = await pane.forAgent({ folder: "/a", op: "act", args: { action: "screenshot" } });
  assert.equal(r.shot, "");
  assert.match(r.text, /No screenshot this time: the Browser pane could not take a picture of the page, for example while the app's window is minimized\. The outline above is current\.\)$/);
  added[0].webContents.img = { isEmpty: () => false, toJPEG: () => Buffer.from("jpg") };
  r = await pane.forAgent({ folder: "/a", op: "act", args: { action: "screenshot" } });
  assert.equal(r.shot, Buffer.from("jpg").toString("base64"));
  assert.doesNotMatch(r.text, /No screenshot/);
  const src = readFileSync(new URL("../browser-pane.js", import.meta.url), "utf8");
  // (Since 2026-12-17 each tab tells the page its chat's tabs, the selected one's address first: browser-tabs-1217.)
  assert.match(src, /wc\.on\("did-navigate-in-page", \(\) => \{ if \(live\(\)\) tell\(s\); \}\);/);
  assert.doesNotMatch(src, /\.view\.setVisible\(false\)/, "never hidden: a hidden view stops painting");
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

test("BP4 in Electron: steps with the pane never opened give real screenshots (also after another site and an animation frame), opening shows the page Coder is on, another chat's steps work, closing keeps them working; the message box keeps its focus", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), "pane-ud-"));
  const args = ["--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "pane-electron.js")];
  const r = process.platform === "linux" && !process.env.DISPLAY
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 80000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("PANE-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  const near = (rgb, want) => rgb && rgb.every((c, i) => Math.abs(c - want[i]) <= 8);
  assert.ok(o.closedOpen.pix && o.closedOpen.pix.w > 0, "a picture with the pane never opened");
  assert.ok(near(o.closedOpen.pix.rgb, [0, 136, 204]), JSON.stringify(o.closedOpen.pix));
  assert.match(o.closedOpen.text, /- heading "Page one" \[level=1\] \[ref=e1\]/, "the outline sees the page (laid out at a real size)");
  assert.equal(o.parked.x + o.parked.width, 1); assert.equal(o.parked.y + o.parked.height, 1);
  assert.ok(near(o.closedRaf.pix && o.closedRaf.pix.rgb, [0, 170, 68]), "the page's animation frame ran: " + JSON.stringify(o.closedRaf.pix));
  assert.ok(near(o.closedOtherSite.pix && o.closedOtherSite.pix.rgb, [204, 0, 0]), "another site: " + JSON.stringify(o.closedOtherSite.pix));
  assert.deepEqual(o.shownBounds, { x: 600, y: 60, width: 580, height: 700 });
  assert.ok(near(o.shownShot && o.shownShot.rgb, [204, 0, 0]), "opened on the page Coder is on, not white: " + JSON.stringify(o.shownShot));
  assert.ok(o.otherChat.pix && near(o.otherChat.pix.rgb, [0, 136, 204]), "another chat's steps while this one's pane is shown");
  assert.equal(o.otherParked.x + o.otherParked.width, 1);
  assert.ok(o.closedAgain.pix && near(o.closedAgain.pix.rgb, [0, 136, 204]), "closed again: still a picture");
  assert.deepEqual(o.reparked, { x: -579, y: -699, width: 580, height: 700 });
  assert.equal(o.views, 2, "one view per folder, kept");
  assert.equal(o.focusAfterSteps.active, "msg"); assert.equal(o.focusAfterOpen.active, "msg");
  assert.ok(o.told >= 4, "each step asks the page to show the pane");
});
