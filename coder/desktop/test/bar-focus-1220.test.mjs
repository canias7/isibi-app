// NO RING ON CODER'S – AFTER IT COMES BACK (owner-approved fix, 2026-12-20, found live: after – or ✕, then the logo, Coder's
// window came back with the white keyboard ring on –; the person had used the mouse). Showing a window gives its first view,
// the bar, the "initial focus", which landed on – as if Tab had been pressed. Now the bar's buttons are out of the Tab order
// until a Tab is pressed (in the bar, or in the page just before), a focus no Tab gave is let go, and the page has the keyboard.
//   BF-1 the sources: the buttons start out of the Tab order; the bar asks the app about a Tab and hands the keyboard back;
//        main.js notes Tabs in the page and gives the page the keyboard when the window comes to the front
//   BF-2 in a real Electron (under xvfb-run where there is no display): Coder's window opened, hidden and shown (–, then the
//        logo), and made again (✕, then the logo): nothing in the bar is focused, no ring, even when the bar gets the keyboard,
//        which goes back to the page; Tab out of the page reaches – with the bar's light ring, the next Tab □
// No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(here, "..", f), "utf8");

test("BF-1 the sources: out of the Tab order until a Tab; a focus no Tab gave goes back to the page", () => {
  const html = src("coder-bar.html"), js = src("coder-bar.js"), pre = src("coder-bar-preload.js"), main = src("main.js");
  assert.equal((html.match(/<button type="button" tabindex="-1" class="b/g) || []).length, 3, "the three buttons start out of the Tab order");
  assert.match(js, /for \(const b of btns\(\)\) b\.tabIndex = on \? 0 : -1;/);
  assert.match(js, /document\.addEventListener\("focusin", \(e\) => \{ const t = e\.target; if \(t && t !== document\.body && !kbOn\(\)\) away\(\); \}\);/);
  assert.match(js, /if \(tabbed\(\)\) \{ kb\(true\); const b = btns\(\)\[0\]; if \(b\) b\.focus\(\); return; \}/);
  assert.match(pre, /tabbed: \(\) => ipcRenderer\.sendSync\("coderbar:tabbed"\) === true,/);
  assert.match(pre, /away: \(\) => ipcRenderer\.send\("coderbar:away"\),/);
  assert.match(main, /page\.webContents\.on\("before-input-event", \(_e, i\) => \{ if \(i\.type === "keyDown" && i\.key === "Tab"\) w\.lastTab = Date\.now\(\); \}\);/);
  assert.match(main, /w\.on\("focus", \(\) => setTimeout\(\(\) => \{ try \{ if \(!w\.isDestroyed\(\) && bar\.webContents\.isFocused\(\) && !\(Date\.now\(\) - \(w\.lastTab \|\| 0\) < 1000\)\) page\.webContents\.focus\(\); \}/);
  assert.match(main, /ipcMain\.on\("coderbar:tabbed", \(e\) => \{ e\.returnValue = fromBar\(e\) && Date\.now\(\) - \(win\.lastTab \|\| 0\) < 1000; \}\);/);
  assert.match(main, /ipcMain\.on\("coderbar:away", \(e\) => \{ if \(fromBar\(e\) && coderState === "open"\) \{ try \{ win\.webContents\.focus\(\); \}/);
  // (The fixture's copy of main.js's wiring is the same.)
  const fx = readFileSync(join(here, "fixtures", "coder-bar-focus-electron.js"), "utf8");
  assert.ok(fx.includes('page.webContents.on("before-input-event", (_e, i) => { if (i.type === "keyDown" && i.key === "Tab") w.lastTab = Date.now(); });'));
});

const electron = (() => {
  for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) {
    try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ }
  }
  return "";
})();
// (Always under its own xvfb on Linux: never on a display a live app uses.)
const hasXvfb = process.platform === "linux" ? spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0 : true;
const runnable = electron && hasXvfb && process.platform !== "win32";

test("BF-2 in Electron: after –, ✕ and the logo nothing in the bar is focused and no ring shows; Tab from the page reaches – with the light ring", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  const args = ["--no-sandbox", "--user-data-dir=" + mkdtempSync(join(tmpdir(), "bar-ud-")), join(here, "fixtures", "coder-bar-focus-electron.js")];
  const r = process.platform === "linux"
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 80000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("BAR-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("BAR-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  const clear = { active: null, ring: null, shadow: "none" };
  for (const k of ["open", "openBarFocused", "reopenMin", "reopenMinBarFocused", "reopenOff", "reopenOffBarFocused"]) assert.deepEqual(o[k], clear, k + ": nothing focused in the bar, no ring");
  for (const k of ["reopenMinPageHasKeys", "reopenMinPageHasKeys2", "reopenOffPageHasKeys"]) assert.equal(o[k], true, k + ": the page has the keyboard");
  assert.deepEqual(o.tab, { active: "min", ring: "min", shadow: "rgba(255, 255, 255, 0.55) 0px 0px 0px 2px inset" }, "Tab from the page: – with the light ring");
  assert.deepEqual(o.tab2, { active: "max", ring: "max", shadow: "rgba(255, 255, 255, 0.55) 0px 0px 0px 2px inset" }, "the next Tab: □");
});
