// THE REAL APP, STARTED BY A TEST ON LINUX, A MAC OR WINDOWS (2026-12-24): its own main.js in Electron with a made-up home and data
// folder. Linux: under xvfb with a window manager, in `npm test` too. Mac and Windows: Electron directly, only when OWN_DRY=1 (the test
// buttons' suite "own-dry"), with longer waits, and what each run saw written beside its pictures in OWN_DRY_OUT.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url)), D = join(here, "..", "..");
export const WIN = process.platform === "win32", MAC = process.platform === "darwin", LIVE = process.env.OWN_DRY === "1", OUT = LIVE ? process.env.OWN_DRY_OUT || "" : "";
/** How much longer a test machine of GitHub's may take. */
export const SLOW = LIVE ? 3 : 1;
const electron = (() => { for (const d of [D, join(D, "..", "..", "..", "..", "..", "coder", "desktop")]) { try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ } } return ""; })();
const has = (...c) => c.every((x) => spawnSync("sh", ["-c", "command -v " + x]).status === 0);
// (On the test buttons nothing is passed over: with no Electron there the test fails.)
export const skip = !LIVE && !(electron && process.platform === "linux" && has("xvfb-run", "openbox")) && "no Electron, or no desktop to run it on";

/** A made-up home and data folder. `done()` clears them away; on Windows a program that is still ending may hold a file a while. */
export function madeUp(name) {
  const real = realpathSync.native || realpathSync, top = real(mkdtempSync(join((LIVE && process.env.RUNNER_TEMP) || tmpdir(), name + "-"))), home = join(top, "home"), ud = join(top, "ud");
  mkdirSync(home); mkdirSync(ud);
  return { top, home, ud, done() { try { rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 * SLOW }); } catch (e) { if (!LIVE) throw e; console.log("(left on the test machine: " + e.message + ")"); } } };
}
/** Runs fixtures/`main` as the app. `mark`: what its one line starts with; `label`: this run's name in the log. → what it saw. */
export function runApp({ main, mark, home, ud, env = {}, args = [], size = "1440x900", timeout = 90000, label = "" }) {
  const e = { ...process.env, HOME: home, USERPROFILE: home, ...env }; delete e.ELECTRON_RUN_AS_NODE;
  if (WIN) { e.APPDATA = join(home, "AppData", "Roaming"); e.LOCALAPPDATA = join(home, "AppData", "Local"); mkdirSync(e.APPDATA, { recursive: true }); mkdirSync(e.LOCALAPPDATA, { recursive: true }); }
  // (The Mac's own keychain is never asked: a made-up one.)
  const a = [...(WIN ? [] : ["--no-sandbox"]), ...(process.platform === "linux" ? [] : ["--password-store=basic", "--use-mock-keychain"]), ...args, "--user-data-dir=" + ud, join(here, main)];
  // (What it prints goes to files: with pipes this waited for whatever still held them, a command left running too. 2026-12-24.)
  const said = mkdtempSync(join(tmpdir(), "real-app-")), fds = ["out", "err"].map((n) => openSync(join(said, n), "w")), t0 = Date.now();
  const o = { stdio: ["ignore", ...fds], timeout: timeout * SLOW, env: e };
  const r = process.platform === "linux" ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 " + size + "x24", "sh", "-c", 'openbox & sleep 1; "$@"; r=$?; kill $!; exit $r', "sh", electron, ...a], o) : spawnSync(electron, a, o);
  const ms = Date.now() - t0; fds.forEach((f) => closeSync(f)); [r.stdout, r.stderr] = ["out", "err"].map((n) => readFileSync(join(said, n), "utf8")); try { rmSync(said, { recursive: true, force: true }); } catch { /* still held on Windows: left on the test machine */ }
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith(mark + " "));
  if (OUT) { mkdirSync(OUT, { recursive: true }); appendFileSync(join(OUT, "runs.log"), "── " + label + " (" + Math.round(ms / 1000) + " s)\n" + (line || "(it said nothing: exit " + r.status + " " + (r.signal || "") + " " + (r.error ? r.error.message : "") + ")") + "\n" + String(r.stderr || "").slice(-4000) + "\n"); }
  assert.ok(line, label + ": the run said what it saw: " + String((r.error && r.error.message) || "") + String(r.stderr || "").slice(-1500));
  return JSON.parse(line.slice(mark.length + 1));
}
/** A folder for the pictures of one run on the test buttons, or "". */
export const shots = (name) => { if (!OUT) return ""; const d = join(OUT, name); mkdirSync(d, { recursive: true }); return d; };
/** Words with a path in them, compared the same on every system. */
export const slashes = (s) => String(s).replace(/\\/g, "/");
