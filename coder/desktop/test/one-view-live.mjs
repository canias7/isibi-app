// THE NEW LAYOUT ON A REAL MAC AND ON REAL WINDOWS (2026-12-22). Run by the test buttons (.github/workflows/test-mac.yml and
// test-windows.yml, suite "places"). On Windows also: snapped to a half, maximized, the taskbar, a second start, closed with
// Alt+F4, and all of it at the display's 150 percent too (fixtures/win-desk.js). Not part
// of `npm test`. The app's own main.js in Electron with the new layout on, a made-up account and nothing on the network
// (fixtures/one-view-electron.js, ONE_VIEW_MOVES): the three icons' place on the screen in Coder, the Assistant and Screen
// control, with the window as it starts, dragged by its title bar with a real mouse, small, and filling the screen; and where
// the Mac's own window buttons are. Pictures of the whole screen are kept. No AI call, no voice call.
//   node test/one-view-live.mjs     (from coder/desktop, after npm ci)
// Out: PLACES_OUT (default ./places-out): light/<state>-<place>.png, light.json and dark.json.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const WIN = process.platform === "win32" ? createRequire(import.meta.url)("./fixtures/win-desk.js") : null;
const here = dirname(fileURLToPath(import.meta.url)), OUT = resolve(process.env.PLACES_OUT || "places-out");
mkdirSync(OUT, { recursive: true });
const electron = createRequire(import.meta.url)("electron");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "PASS " : "FAIL ") + what); };
function app(name, extra, more = []) {
  const env = { ...process.env, GOFARTHER_ONE_VIEW: "1", ONE_VIEW_MOVES: "1", ONE_VIEW_SHOTS: join(OUT, name), ...extra };
  delete env.ELECTRON_RUN_AS_NODE;
  mkdirSync(env.ONE_VIEW_SHOTS, { recursive: true });
  const r = spawnSync(electron, [...more, "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--user-data-dir=" + mkdtempSync(join(tmpdir(), "places-")), join(here, "fixtures", "one-view-electron.js")], { encoding: "utf8", timeout: WIN ? 280_000 : 150_000, env });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ONE-RESULT "));
  if (!line) { check(false, name + " said nothing. " + String(r.stderr || "").slice(-3000)); return { states: [], error: "nothing" }; }
  const o = JSON.parse(line.slice(11));
  writeFileSync(join(OUT, name + ".json"), JSON.stringify(o, null, 1));
  for (const s of o.states || []) console.log(name + " " + JSON.stringify(s));
  if (o.error) check(false, name + ": " + o.error + " " + (o.at || ""));
  return o;
}
if (WIN) console.log("the screen: " + (await WIN.bigger()));
const dark = app("dark", { ONE_VIEW_THEME: "dark", ONE_VIEW_MOVES: "quick" }), o = app("light", { ONE_VIEW_THEME: "light" });
const near = (a, b, by = 2) => Math.abs(a[0] - b[0]) <= by && Math.abs(a[1] - b[1]) <= by;
for (const s of [...(dark.states || []), ...(o.states || [])]) for (const k of ["assistant", "screen", "back"]) check(near(s.coder, s[k]), `${s.name}: the icons in ${k} at ${s[k]}, in Coder at ${s.coder}`);
if (WIN) {
  const all = (x, name) => {
    if (x.error) return;
    check(x.ring === 0, name + ": no keyboard ring on the icons when the window opens: " + x.ring);
    check(x.states.length === 6 && x.states[5].full, name + ": every state was seen: " + x.states.map((s) => s.name).join(", "));
    check(!x.picSaid, name + ": the pictures were taken" + (x.picSaid ? ": " + x.picSaid : ""));
    check(near(x.dragged, [80, 40], 6), name + ": dragged by its title bar by 80, 40: it moved " + x.dragged + " " + (x.dragSaid || ""));
    const h = x.snapped, a = x.area; check(Math.abs(h.x - a.x) <= 10 && Math.abs(h.width - Math.max(960, a.width / 2)) <= 20 && h.height >= a.height - 4, name + ": snapped to the left half with the Windows key (never narrower than 960): " + JSON.stringify(h) + " of " + JSON.stringify(a) + (x.keySaid || ""));
    check(x.unsnapped.x > 40 && x.maximized && x.stillMax, name + ": a double click on the title bar puts it back, the next maximizes it, and it still is after Screen control: " + [x.maximized, x.stillMax] + " " + JSON.stringify(x.unsnapped));
    check(x.taskbar.some((t) => /Go Farther|Electron/i.test(t)), name + ": its button is in the taskbar: " + JSON.stringify(x.taskbar));
    check(x.minimized && x.backUp, name + ": minimized, opening the app again brings it up"); check(x.closed === true, name + ": Alt+F4 closes the app");
  };
  all(o, "100 percent");
  // The display's own scaling, turned up while nothing runs: 150 percent, or the most this screen takes.
  let now = 100; for (const k of [2, 3, 1]) { now = await WIN.scale(k); if (now === 150) break; }
  console.log("the display's scaling is now " + now + " percent"); check(now === 150, "the display is at 150 percent");
  const big = app("scaled", { ONE_VIEW_THEME: "light" });
  check([now, now + 25].includes(Math.round(big.scale * 100)), "the app sees it: " + big.scale); // (GitHub's newer Windows machines step 100, 125, 175)
  all(big, now + " percent");
  // (On a short screen Screen control's icons stop higher, over its row of buttons on the left: placesAt in one-view.js.)
  const over = (s, k) => (k === "screen" && s.voice && s.coder[0] < 340 ? [s.coder[0], Math.min(s.coder[1], Math.max(8, Math.round(s.voice.height / 2 - 190 - 38)))] : s.coder);
  for (const s of big.states || []) for (const k of ["assistant", "screen", "back"]) check(near(over(s, k), s[k]), `${now} percent, ${s.name}: the icons in ${k} at ${s[k]}, in Coder at ${s.coder}`);
  await WIN.scale(0);
} else if (!o.error) {
  check(o.states.length === 4 && o.states[3].full, "every state was seen: " + o.states.map((s) => s.name).join(", "));
  // (How far a made-up mouse carries it differs on GitHub's Macs; that it follows it, right and down, is what counts.)
  check(o.dragged[0] >= 20 && o.dragged[1] >= 20, "dragged by its title bar towards 80, 40: it moved " + o.dragged + (o.dragSaid ? " (" + o.dragSaid + ")" : ""));
  const b = (o.buttons || []).filter((x) => /Close|Minimize|FullScreen|Zoom/.test(x[0]));
  check(b.length >= 3, "the Mac's window buttons were found: " + JSON.stringify(o.buttons || o.buttonsSaid));
  if (b.length) { const low = Math.max(...b.map((x) => x[1][1] + x[2][1])); check(o.icons[1] >= low, `the icons start at ${o.icons[1]}, below the window buttons, which end at ${low} (title bar ${o.title} high)`); }
}
// (PLACES_PRINT=1: the pictures as text in the log too, small, for a machine that can read the log but not download the files.)
if (process.env.PLACES_PRINT === "1") for (const f of ["dark/normal-coder", "light/normal-coder", "light/normal-assistant", "light/normal-screen", "light/full screen-coder", "light/full screen-screen", "light/small-coder", ...(WIN ? ["dark/normal-assistant", "dark/normal-screen", "light/snapped-coder", "light/maximized-coder", "scaled/normal-coder", "scaled/normal-assistant", "scaled/normal-screen", "scaled/snapped-coder", "scaled/maximized-screen"] : [])]) {
  if (WIN) { const b = await WIN.jpeg(join(OUT, f + ".png"), 1280); for (const l of b.match(/.{1,4000}/g) || []) console.log("PICTURE " + f.replace(/\W/g, "-") + " " + l); continue; }
  const to = join(tmpdir(), "p.jpg");
  if (spawnSync("sips", ["-Z", "1280", "-s", "format", "jpeg", "-s", "formatOptions", "70", join(OUT, f + ".png"), "--out", to]).status !== 0) continue;
  for (const l of readFileSync(to).toString("base64").match(/.{1,4000}/g)) console.log("PICTURE " + f.replace(/\W/g, "-") + " " + l);
}
process.exitCode = bad ? 1 : 0; // (not exit(): the log would be cut)
