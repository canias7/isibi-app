// ONE APP, THREE PLACES (2026-12-22; one-view.js): the switch, on by default since 2026-12-23; where the squares go; the voice's tools by place;
// and the app's own main process in a real Electron with it on (the three places, the mouse, the keys, closing) and off.
// Fakes only: no network, no model, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const OV = require("../one-view.js");

test("V1 the layout is on unless it was turned off: the file, or the setting GOFARTHER_ONE_VIEW, which wins", () => {
  const dir = mkdtempSync(join(tmpdir(), "one-")), file = join(dir, "one-view.json");
  assert.equal(OV.isOn({ env: {}, file }), true); assert.equal(OV.isOn(), true);
  for (const other of ["", "nope", "{}", '{"on":"no"}', '{"on":0}', "null", '{"on": true}']) { writeFileSync(file, other); assert.equal(OV.isOn({ env: {}, file }), true, other); }
  writeFileSync(file, '{"on": false}');
  assert.equal(OV.isOn({ env: {}, file }), false);
  assert.equal(OV.isOn({ env: { GOFARTHER_ONE_VIEW: "1" }, file }), true);
  assert.equal(OV.isOn({ env: { GOFARTHER_ONE_VIEW: "0" }, file: join(dir, "none") }), false);
});

const src = (f) => readFileSync(join(here, "..", f), "utf8");
test("V2 the switch is read in one place, its files ship with the app, and its messages are refused while it is off", () => {
  const main = src("main.js"), files = JSON.parse(src("package.json")).build.files;
  assert.equal(main.match(/OV\.isOn\(/g).length, 1);
  for (const f of ["one-view.js", "voice-places.js"]) assert.ok(files.includes(f), f);
  const own = main.match(/ipcMain\.handle\("one:\w+", (\w+)/g); assert.ok(own.length >= 12);
  for (const l of own) assert.match(l, /, oneOnly$/, l);
  assert.match(main, /const oneOnly = \(f\) => allowed\(\(o\) => \{ if \(!ONE\) throw/);
  assert.match(src("preload.js"), /process\.argv\.includes\("--gf-one-view"\) \? \{\s+one: \{/);
});

test("V3 the squares in the voice view are where the window has them, and never on its own controls or off the screen", () => {
  const display = { x: 0, y: 0, width: 1440, height: 900 };
  assert.deepEqual(OV.squaresAt({ content: { x: 100, y: 60 }, rect: { x: 16, y: 78, w: 77 }, display }), { x: 116, y: 138, k: 1, w: 77 });
  assert.deepEqual(OV.squaresAt({ content: { x: 100, y: 60 }, rect: { x: 16, y: 78, w: 77 }, zoom: 1.25, display }), { x: 120, y: 158, k: 1.25, w: 77 });
  assert.deepEqual(OV.squaresAt({ content: { x: 1540, y: 60 }, rect: { x: 16, y: 78, w: 57 }, display: { ...display, x: 1440 } }), { x: 116, y: 138, k: 1, w: 57 }, "on the second screen");
  for (const [W, H] of [[1440, 900], [1280, 720], [1920, 1080], [1024, 640]]) for (let x = -400; x < W; x += 97) for (let y = -50; y < H; y += 61) for (const zoom of [1, 1.5]) {
    const s = OV.squaresAt({ content: { x, y }, rect: { x: 16, y: 78, w: 77 }, zoom, display: { x: 0, y: 0, width: W, height: H } }), w = (3 * 77 + 2 * OV.GAP) * s.k, h = OV.HIGH * s.k, t = JSON.stringify([W, H, x, y, zoom, s]);
    assert.ok(s.x >= 0 && s.y >= 0 && s.x + w <= W && s.y + h <= H - 250, t);
    assert.ok(!(s.x < 90 && s.y + h > H / 2 - 170 && s.y < H / 2 + 170), "clear of the little menu " + t);
    assert.ok(!(s.x + w > W - 60 && s.y < 54), "clear of the ✕ " + t);
  }
});

test("V3b each place's voice: exactly its own tools and nothing of the other's in its instructions; only open_coder has no place", () => {
  const VT = require("../voice-tools.js"), L = require("../voice-logic.js"), names = (p) => VT.placeToolDefs(p, "").map((t) => t.name || t.type);
  const screen = ["do_on_screen", "answer_screen_task", "stop_screen_task", "web_search", "x_search"];
  const coder = ["start_chat", "send_to_chat", "switch_chat", "stop_updates", "stop_chat2", "list_chats", "read_chat2", "answer_approval", "approve_plan", "change_settings", "web_search", "x_search"];
  assert.deepEqual(names("screen").sort(), [...screen].sort()); assert.deepEqual(names("coder").sort(), [...coder].sort());
  const all = VT.voiceToolDefs("").map((t) => t.name || t.type);
  assert.deepEqual(all.filter((n) => !screen.includes(n) && !coder.includes(n)), ["open_coder"]);
  for (const [p, other] of [["screen", coder], ["coder", screen]]) {
    const text = L.instructionsFor({ place: p }) + JSON.stringify(VT.placeToolDefs(p, ""));
    for (const n of [...other.filter((n) => !/search$/.test(n)), "open_coder"]) assert.ok(!text.includes(n), p + " knows nothing of " + n);
    assert.ok(L.instructionsFor({ place: p }).length <= 6000);
    for (const n of other.filter((x) => !/search$/.test(x))) assert.equal(VT.placeAllows(p, n), false, n);
  }
  assert.doesNotMatch(L.instructionsFor({ place: "screen" }), /\bCoder\b/);
});

const electron = (() => { for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) { try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ } } return ""; })();
const xvfb = process.platform === "linux" && !process.env.DISPLAY;
const runnable = electron && process.platform !== "win32" && (!xvfb || spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0);
const SCALE = Number(process.env.ONE_VIEW_SCALE) || 1; // (2, with ONE_VIEW_SHOTS=<folder>, for the pictures)
function run(on, { w = 1440, h = 900, voice = false, moves = false } = {}) {
  const args = ["--no-sandbox", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--force-device-scale-factor=" + SCALE, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "one-ud-")), join(here, "fixtures", "one-view-electron.js")];
  const env = { ...process.env, GOFARTHER_ONE_VIEW: on ? "1" : "0", GOFARTHER_GLOOPY_LOCAL: "1", /* (this account has no Mates in the cloud: those here are what opens the app on Mates) */ ...(voice ? { ONE_VIEW_VOICE: "1" } : {}), ...(moves ? { ONE_VIEW_MOVES: "1", ONE_VIEW_TWO: "1" } : {}) };
  const r = xvfb ? spawnSync("xvfb-run", ["-a", "-s", `-screen 0 ${w * SCALE}x${h * SCALE}x24`, ...(moves ? ["sh", "-c", 'openbox & sleep 1; "$@"; r=$?; kill $!; exit $r', "sh"] : []), electron, ...args], { encoding: "utf8", timeout: 120000, env }) : spawnSync(electron, args, { encoding: "utf8", timeout: 100000, env });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ONE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice(11));
  assert.equal(o.error, undefined, o.error + " " + (o.at || ""));
  return o;
}
// (Where there is no screen control, on Linux, the voice keeps do_on_screen alone, to say why: voice-tools.js. A Mac has all three.)
const SCREEN_TOOLS = process.platform === "darwin" ? ["answer_screen_task", "do_on_screen", "stop_screen_task", "web_search", "x_search"] : ["do_on_screen", "web_search", "x_search"];
test("V4 in Electron, on: opens in a normal window, the first time on Mates; the three places; the squares don't move; the ✕ goes back; closing", { skip: !runnable && "no Electron to run (or no display)", timeout: 120000 }, () => {
  const o = run(true);
  assert.deepEqual([o.start.window, o.start.voice, o.start.full], [true, false, false], "the window first, no voice view"); assert.equal(o.first, "assistant");
  assert.deepEqual([o.start.resizable, o.start.closable], [true, true]);
  assert.equal(o.start.zoom, 1);
  assert.equal(o.typed, "hello");
  assert.deepEqual(o.screen, { window: false, voice: true });
  for (const i of [0, 1]) assert.ok(Math.abs(o.at.page[i] - o.at.voice[i]) <= 2, "the squares stay put: " + JSON.stringify(o.at));
  assert.deepEqual(o.pills.map((x) => x.split(":")[0]), ["hmodel", "heffort"], "only the screen helper's two: " + o.pills);
  assert.match(o.pills[0], /Grok 4\.7/); assert.equal(o.logo, 0);
  assert.equal(o.tools[0], "screen"); assert.deepEqual(o.tools[1].slice().sort(), SCREEN_TOOLS, "the screen Model's own tools and the web");
  assert.equal(o.tabs.length, 2, o.tabs.join()); assert.match(o.tabs[0], /App access/); assert.match(o.tabs[1], /Permissions/);
  assert.deepEqual(o.rail, ["eye", "voice", "screen"], "Settings and Profile are in Coder's window only");
  assert.deepEqual(o.back, { window: true, voice: false, typed: "hello", open: false });
  assert.match(o.soon, /Create your first Mate[\s\S]*New Mate/); /* (Mate works on this computer since 2026-12-25) */ assert.deepEqual(o.assistant, { window: true, voice: false });
  assert.deepEqual(o.coder, { window: true, voice: false, shown: "coder" });
  assert.equal(o.closed, true, "closed as a normal window is");
});
test("V5 in Electron, off: the voice view as today, and Coder in its small window, its page told nothing", { skip: !runnable && "no Electron to run (or no display)", timeout: 120000 }, () => {
  const o = run(false);
  assert.equal(o.voice, true); assert.equal(o.places, true); assert.equal(o.pageOne, false);
  assert.ok(o.rail.includes("model") || o.rail.length > 2, String(o.rail));
  assert.ok(o.width > 0 && o.width < o.area - 100, "the small window: " + JSON.stringify(o));
});
test("V6 in Electron, the two voices: each its own tools and rules; it never speaks first; it follows the chat on screen; switching place ends one and starts the other; one microphone at a time", { skip: !runnable && "no Electron to run (or no display)", timeout: 120000 }, () => {
  const o = run(true, { voice: true });
  for (const [l, n] of [[o.lineEmpty, 3], [o.lineWords, 4]]) assert.ok(l.length === n && Math.max(...l) - Math.min(...l) <= 1, "+, mic, voice (and Send) on one line: " + l); assert.equal(o.under, true, "under the words");
  assert.deepEqual([o.quiet.lines, o.quiet.shown, o.quiet.window], [0, false, true], "on, but no line and nothing said until the person talks; its own window never shows");
  assert.deepEqual(o.coder.tools.slice().sort(), ["answer_approval", "approve_plan", "change_settings", "list_chats", "read_chat2", "send_to_chat", "start_chat", "stop_chat2", "stop_updates", "switch_chat", "web_search", "x_search"]);
  assert.match(o.coder.instructions, /Booking app/); assert.doesNotMatch(o.coder.instructions, /do_on_screen|screen Model/); assert.equal(o.coder.asked, 0, "it doesn't speak first");
  assert.match(o.words, /^You\s+What is it doing\?$/);
  assert.deepEqual(o.label, { under: true, whole: true, size: "11px" }, "the chat says Voice chat in progress, whole, under its name");
  assert.equal(o.followed, true); assert.match(o.switched, /Booking app/); assert.equal(o.stillOn, true); assert.equal(o.live, true);
  assert.match(o.refused, /error/i, "a screen tool is refused here: " + o.refused);
  assert.deepEqual([o.between.open, o.between.mics, o.pageOff], [0, 1, true], "Coder's voice ended before Screen control's line");
  assert.deepEqual(o.screen.tools.slice().sort(), SCREEN_TOOLS);
  assert.doesNotMatch(o.screen.instructions, /\bCoder\b|Booking app|send_to_chat/); assert.equal(o.screen.asked, 0); assert.equal(o.screenHistory, 0, "nothing of Coder's talk");
  assert.equal(o.screenVoice, "rex", "one shared voice setting");
  assert.deepEqual([o.after.open, o.after.mics], [0, 0]); assert.equal(o.ended, true);
});

/** The icons are at one place on the screen in Coder, the Assistant, Screen control and Coder again. */
function still(o) {
  for (const s of o.states) for (const k of ["assistant", "screen", "back"]) for (const i of [0, 1]) assert.ok(Math.abs(s[k][i] - s.coder[i]) <= 2, s.name + ", " + k + ": " + JSON.stringify(s));
}
const desk = runnable && process.platform === "linux" && ["openbox", "xdotool"].every((c) => spawnSync("sh", ["-c", "command -v " + c]).status === 0);
test("V7 in Electron, with a real window manager: the icons stay put with the window moved, dragged by its title bar, small, on a second screen and filling the screen", { skip: !desk && "no Electron, openbox or xdotool", timeout: 130000 }, () => {
  const o = run(true, { w: 2880, moves: true });
  assert.deepEqual(o.states.map((s) => s.name), ["normal", "dragged", "small", "second screen", "full screen"]);
  still(o);
  assert.ok(Math.abs(o.dragged[0] - 80) <= 4 && Math.abs(o.dragged[1] - 40) <= 4, "the title bar moves it: " + o.dragged + " " + o.dragSaid);
  assert.equal(o.states[4].full, true); assert.ok(o.states[3].voice.x >= 1440, "the voice view is on the window's screen: " + JSON.stringify(o.states[3].voice));
});

test("V8 the title bar follows the page's colours: the page's dark or light reaches the app; and only a Mac keeps room for a menu bar", () => {
  const pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8"), main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(pre, /squares: \(o\) => ipcRenderer\.invoke\("one:squares", \{ x: [^\n]*dark: !!o && o\.dark === true \}\)/);
  assert.match(main, /ipcMain\.handle\("one:squares", oneOnly\([^\n]*nativeTheme\.themeSource = o\.dark === true \? "dark" : "light"/);
  assert.match(main, /function oneTop\(\) \{\n  if \(process\.platform !== "darwin"\) return 0;/);
});
