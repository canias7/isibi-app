// ONE WINDOW, TWO PLACES, MATES AND CODER (2026-12-22; one-view.js): the voice's tools, and the app's own main process in a real
// Electron (the places, the mouse, the keys, closing). Fakes only: no network, no model, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const OV = require("../one-view.js");

const src = (f) => readFileSync(join(here, "..", f), "utf8");
test("V2 the two places; the file ships with the app, and its messages are the app's own page's only", () => {
  const main = src("main.js");
  assert.deepEqual([OV.PLACES, OV.FIRST], [["assistant", "coder"], "coder"]);
  for (const [p, is] of [["assistant", true], ["coder", true], ["screen", false], ["", false], [null, false]]) assert.equal(OV.isPlace(p), is, String(p));
  assert.ok(JSON.parse(src("package.json")).build.files.includes("one-view.js"));
  const own = main.match(/ipcMain\.handle\("one:\w+", (\w+)/g); assert.ok(own.length >= 12);
  for (const l of own) assert.match(l, /, oneOnly$/, l);
  assert.match(main, /const oneOnly = \(f\) => allowed\(/);
  assert.match(src("preload.js"), /\n  one: \{/);
});

test("V3b Coder's voice: exactly its own tools, each named in what it is told or offered", () => {
  const VT = require("../voice-tools.js"), L = require("../voice-logic.js");
  const coder = ["start_chat", "send_to_chat", "switch_chat", "stop_updates", "stop_chat2", "list_chats", "read_chat2", "answer_approval", "approve_plan", "change_settings", "web_search", "x_search"];
  assert.deepEqual(VT.voiceToolDefs().map((t) => t.name || t.type).sort(), [...coder].sort());
  const text = L.instructionsFor({}) + JSON.stringify(VT.voiceToolDefs());
  for (const n of ["do_on_screen", "answer_screen_task", "stop_screen_task", "open_coder", "App access"]) assert.ok(!text.includes(n), n);
  assert.ok(L.instructionsFor({}).length <= 6000);
});

const electron = (() => { for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) { try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ } } return ""; })();
const xvfb = process.platform === "linux" && !process.env.DISPLAY;
const runnable = electron && process.platform !== "win32" && (!xvfb || spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0);
const SCALE = Number(process.env.ONE_VIEW_SCALE) || 1; // (2, with ONE_VIEW_SHOTS=<folder>, for the pictures)
function run({ w = 1440, h = 900, voice = false, moves = false } = {}) {
  const args = ["--no-sandbox", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--force-device-scale-factor=" + SCALE, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "one-ud-")), join(here, "fixtures", "one-view-electron.js")];
  const env = { ...process.env, GOFARTHER_GLOOPY_LOCAL: "1", /* (this account has no Mates in the cloud: those here are what opens the app on Mates) */ ...(voice ? { ONE_VIEW_VOICE: "1" } : {}), ...(moves ? { ONE_VIEW_MOVES: "1", ONE_VIEW_TWO: "1" } : {}) };
  const r = xvfb ? spawnSync("xvfb-run", ["-a", "-s", `-screen 0 ${w * SCALE}x${h * SCALE}x24`, ...(moves ? ["sh", "-c", 'openbox & sleep 1; "$@"; r=$?; kill $!; exit $r', "sh"] : []), electron, ...args], { encoding: "utf8", timeout: 120000, env }) : spawnSync(electron, args, { encoding: "utf8", timeout: 100000, env });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ONE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice(11));
  assert.equal(o.error, undefined, o.error + " " + (o.at || ""));
  return o;
}
test("V4 in Electron: opens in a normal window, the first time on Mates; Mates and Coder, what is typed stays; closing", { skip: !runnable && "no Electron to run (or no display)", timeout: 120000 }, () => {
  const o = run();
  assert.deepEqual([o.start.window, o.start.voice, o.start.full], [true, false, false], "the window, and nothing else"); assert.equal(o.first, "assistant");
  assert.deepEqual([o.start.resizable, o.start.closable], [true, true]);
  assert.equal(o.start.zoom, 1); assert.deepEqual(o.icons, ["assistant", "coder"]);
  assert.equal(o.typed, "hello");
  assert.match(o.soon, /Create your first Mate[\s\S]*New Mate/); /* (Mate works on this computer since 2026-12-25) */ assert.deepEqual(o.assistant, { window: true, voice: false });
  assert.deepEqual(o.coder, { window: true, voice: false, shown: "coder", typed: "hello" });
  assert.equal(o.closed, true, "closed as a normal window is");
});
test("V6 in Electron, Coder's voice: its own tools and rules; it never speaks first; it follows the chat on screen; going to Mates ends it", { skip: !runnable && "no Electron to run (or no display)", timeout: 120000 }, () => {
  const o = run({ voice: true });
  // (Send stands where the voice button was once there are words: public/chat-box.js, 2026-12-30.)
  for (const [l, n] of [[o.lineEmpty, 3], [o.lineWords, 3]]) assert.ok(l.length === n && Math.max(...l) - Math.min(...l) <= 1, "+, mic, and voice or Send, on one line: " + l); assert.equal(o.beside, true, "beside the words, never under or over them");
  assert.deepEqual([o.quiet.lines, o.quiet.shown, o.quiet.window], [0, false, true], "on, but no line and nothing said until the person talks; its own window never shows");
  assert.deepEqual(o.coder.tools.slice().sort(), ["answer_approval", "approve_plan", "change_settings", "list_chats", "read_chat2", "send_to_chat", "start_chat", "stop_chat2", "stop_updates", "switch_chat", "web_search", "x_search"]);
  assert.match(o.coder.instructions, /Booking app/); assert.doesNotMatch(o.coder.instructions, /do_on_screen|screen Model/); assert.equal(o.coder.asked, 0, "it doesn't speak first");
  assert.match(o.words, /^You\s+What is it doing\?$/);
  assert.deepEqual(o.label, { under: true, whole: true, size: "11px" }, "the chat says Voice chat in progress, whole, under its name");
  assert.equal(o.followed, true); assert.match(o.switched, /Booking app/); assert.equal(o.stillOn, true); assert.equal(o.live, true);
  assert.match(o.refused, /error/i, "a tool it has not is refused: " + o.refused);
  assert.deepEqual([o.after.open, o.after.mics, o.pageOff], [0, 0, true], "going to Mates ends it"); assert.equal(o.voice, "rex"); assert.equal(o.ended, true);
});

/** The icons are at one place on the screen in Coder, Mates and Coder again. */
function still(o) {
  for (const s of o.states) for (const k of ["assistant", "back"]) for (const i of [0, 1]) assert.ok(Math.abs(s[k][i] - s.coder[i]) <= 2, s.name + ", " + k + ": " + JSON.stringify(s));
}
const desk = runnable && process.platform === "linux" && ["openbox", "xdotool"].every((c) => spawnSync("sh", ["-c", "command -v " + c]).status === 0);
test("V7 in Electron, with a real window manager: the icons stay put with the window moved, dragged by its title bar, small, on a second screen and filling the screen", { skip: !desk && "no Electron, openbox or xdotool", timeout: 130000 }, () => {
  const o = run({ w: 2880, moves: true });
  assert.deepEqual(o.states.map((s) => s.name), ["normal", "dragged", "small", "second screen", "full screen"]);
  still(o);
  assert.ok(Math.abs(o.dragged[0] - 80) <= 4 && Math.abs(o.dragged[1] - 40) <= 4, "the title bar moves it: " + o.dragged + " " + o.dragSaid);
  assert.equal(o.states[4].full, true); assert.ok(o.states[3].bounds.x >= 1440, "on the second screen: " + JSON.stringify(o.states[3].bounds));
});

test("V8 the title bar follows the page's colours: the page's dark or light reaches the app; and only a Mac keeps room for a menu bar", () => {
  const pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8"), main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(pre, /squares: \(o\) => ipcRenderer\.invoke\("one:squares", \{ dark: !!o && o\.dark === true \}\)/);
  assert.match(main, /ipcMain\.handle\("one:squares", oneOnly\([^\n]*nativeTheme\.themeSource = o\.dark === true \? "dark" : "light"/);
  assert.match(main, /function oneTop\(\) \{\n  if \(process\.platform !== "darwin"\) return 0;/);
});
