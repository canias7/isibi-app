// BACK AND FORWARD IN THE BROWSER PANE (2026-12-22): BH1 the keys; BH2 the wiring; BH3 the real pane in a real Electron, with what the
// page is told after each step (pane-history-electron.js), real keys and mouse buttons where xdotool is.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), here = fileURLToPath(new URL(".", import.meta.url));
const P = require("../browser-pane.js");

test("BH1 the usual keys: Cmd+[ and ] on a Mac, Alt+Left and Right elsewhere, a keyboard's own two; nothing else", () => {
  const k = (o, mac) => P.historyKey(o, mac);
  assert.deepEqual([k({ key: "[", code: "BracketLeft", meta: true }, true), k({ key: "]", code: "BracketRight", meta: true }, true), k({ key: "ArrowLeft", code: "ArrowLeft", alt: true }, true)], ["back", "forward", ""], "alt+left on a Mac moves a word");
  assert.deepEqual([k({ key: "ArrowLeft", alt: true }, false), k({ key: "ArrowRight", alt: true }, false), k({ key: "ArrowLeft", alt: true, control: true }, false), k({ key: "ArrowLeft", alt: true, shift: true }, false), k({ key: "ArrowLeft" }, false)], ["back", "forward", "", "", ""]);
  assert.deepEqual([k({ key: "BrowserBack" }, false), k({ key: "BrowserForward" }, true)], ["back", "forward"]);
});
test("BH2 the page is told whether there is somewhere to go, and the question is the address box's own", () => {
  const pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8"), main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(pre, /back: m\.back, forward: m\.forward === true/);
  assert.match(main, /askSite: \(h\) => askOpen\(h\)/); assert.match(main, /!\(await askOpen\(u\.host\)\)/);
});
const electron = (() => { try { const p = require("electron"); return typeof p === "string" && existsSync(p) ? p : ""; } catch { return ""; } })();
const linux = process.platform === "linux", has = (c) => linux && spawnSync("sh", ["-c", "command -v " + c]).status === 0;
test("BH3 real Electron: pages, reloads, redirects, a page's own address changes, a crash, tabs, approval, keys and mouse", { skip: !(electron && (!linux || process.env.DISPLAY || has("xvfb-run"))) && "electron or a display is not available" }, () => {
  const ud = mkdtempSync(join(tmpdir(), "pane-ud-")), real = has("xdotool") && !process.env.DISPLAY;
  const args = ["--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "pane-history-electron.js")], opt = { encoding: "utf8", timeout: 100000, env: { ...process.env, ...(real ? { REAL_INPUT: "1" } : {}) } };
  const r = linux && !process.env.DISPLAY ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], opt) : spawnSync(electron, args, opt);
  try { rmSync(ud, { recursive: true, force: true }); } catch { /* the system clears it */ }
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, String(r.stderr || r.stdout || "").slice(-1500));
  const o = JSON.parse(line.slice(12));
  assert.equal(o.error, undefined, o.error);
  const L = "localhost";
  // (address, whether Back works, whether Forward works)
  const want = { empty: " false false", first: L + "/one false false", second: L + "/two true false", back: L + "/one false true", nowhere: L + "/one false true", forward: L + "/two true false",
    reloadAtTwo: L + "/two true false", reloadAtOne: L + "/one false true", newAfterBack: L + "/three true false", twice: L + "/one false true",
    pushed: L + "/pushed true false", pushedBack: L + "/four true true", moved: L + "/landed true false", movedBack: L + "/four true true", sent: L + "/sent true false", sentBack: L + "/four true true",
    tab2: " false false", tab1: L + "/four true true", crashed: true, crashedWays: L + "/five true false", crashedBack: L + "/four true true", crashedGone: true,
    // A site the person opened shows with no question; one Coder's step led to is asked about, not shown after a No, and asked once.
    mine: "mine.test/m true true", askedMine: 0, led: "other.test/o true false", whereTo: "http://other.test/o", no: L + "/eight true false", askedNo: ["other.test"], yes: "other.test/o true true", askedYes: 2, again: "other.test/o true true", askedAgain: 2,
    keyBack: L + "/k1 true true", keyForward: L + "/k2 true false", mouseBack: L + "/k1 true true", mouseForward: L + "/k2 true false",
    ...(real ? { realKeyBack: L + "/k2 true true", realKeyForward: L + "/k3 true false", realMouseBack: L + "/k2 true true", realMouseForward: L + "/k3 true false" } : {}), menuBack: 0 };
  assert.deepEqual(o, want);
});
