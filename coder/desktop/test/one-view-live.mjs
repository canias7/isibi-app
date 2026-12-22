// THE NEW LAYOUT ON A REAL MAC (2026-12-22). Run by the Mac test button (.github/workflows/test-mac.yml, suite "places"). Not part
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

const here = dirname(fileURLToPath(import.meta.url)), OUT = resolve(process.env.PLACES_OUT || "places-out");
mkdirSync(OUT, { recursive: true });
const electron = createRequire(import.meta.url)("electron");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "PASS " : "FAIL ") + what); };
function app(name, extra) {
  const env = { ...process.env, GOFARTHER_ONE_VIEW: "1", ONE_VIEW_MOVES: "1", ONE_VIEW_SHOTS: join(OUT, name), ...extra };
  delete env.ELECTRON_RUN_AS_NODE;
  mkdirSync(env.ONE_VIEW_SHOTS, { recursive: true });
  const r = spawnSync(electron, ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--user-data-dir=" + mkdtempSync(join(tmpdir(), "places-")), join(here, "fixtures", "one-view-electron.js")], { encoding: "utf8", timeout: 150_000, env });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ONE-RESULT "));
  if (!line) { check(false, name + " said nothing. " + String(r.stderr || "").slice(-3000)); return { states: [], error: "nothing" }; }
  const o = JSON.parse(line.slice(11));
  writeFileSync(join(OUT, name + ".json"), JSON.stringify(o, null, 1));
  for (const s of o.states || []) console.log(name + " " + JSON.stringify(s));
  if (o.error) check(false, name + ": " + o.error + " " + (o.at || ""));
  return o;
}
const dark = app("dark", { ONE_VIEW_THEME: "dark", ONE_VIEW_MOVES: "quick" }), o = app("light", { ONE_VIEW_THEME: "light" });
const near = (a, b, by = 2) => Math.abs(a[0] - b[0]) <= by && Math.abs(a[1] - b[1]) <= by;
for (const s of [...(dark.states || []), ...(o.states || [])]) for (const k of ["assistant", "screen", "back"]) check(near(s.coder, s[k]), `${s.name}: the icons in ${k} at ${s[k]}, in Coder at ${s.coder}`);
if (!o.error) {
  check(o.states.length === 4 && o.states[3].full, "every state was seen: " + o.states.map((s) => s.name).join(", "));
  // (How far a made-up mouse carries it differs on GitHub's Macs; that it follows it, right and down, is what counts.)
  check(o.dragged[0] >= 20 && o.dragged[1] >= 20, "dragged by its title bar towards 80, 40: it moved " + o.dragged + (o.dragSaid ? " (" + o.dragSaid + ")" : ""));
  const b = (o.buttons || []).filter((x) => /Close|Minimize|FullScreen|Zoom/.test(x[0]));
  check(b.length >= 3, "the Mac's window buttons were found: " + JSON.stringify(o.buttons || o.buttonsSaid));
  if (b.length) { const low = Math.max(...b.map((x) => x[1][1] + x[2][1])); check(o.icons[1] >= low, `the icons start at ${o.icons[1]}, below the window buttons, which end at ${low} (title bar ${o.title} high)`); }
}
// (PLACES_PRINT=1: the pictures as text in the log too, small, for a machine that can read the log but not download the files.)
if (process.env.PLACES_PRINT === "1") for (const f of ["dark/normal-coder", "light/normal-coder", "light/normal-assistant", "light/normal-screen", "light/full screen-coder", "light/full screen-screen", "light/small-coder"]) {
  const to = join(tmpdir(), "p.jpg");
  if (spawnSync("sips", ["-Z", "1280", "-s", "format", "jpeg", "-s", "formatOptions", "70", join(OUT, f + ".png"), "--out", to]).status !== 0) continue;
  for (const l of readFileSync(to).toString("base64").match(/.{1,4000}/g)) console.log("PICTURE " + f.replace(/\W/g, "-") + " " + l);
}
process.exitCode = bad ? 1 : 0; // (not exit(): the log would be cut)
