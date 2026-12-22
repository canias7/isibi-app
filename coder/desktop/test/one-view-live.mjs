// THE NEW LAYOUT ON A REAL MAC (2026-12-22). Run by the Mac test button (.github/workflows/test-mac.yml, suite "places"). Not part
// of `npm test`. The app's own main.js in Electron with the new layout on, a made-up account and nothing on the network
// (fixtures/one-view-electron.js, ONE_VIEW_MOVES): the three icons' place on the screen in Coder, the Assistant and Screen
// control, with the window as it starts, dragged by its title bar with a real mouse, small, and filling the screen; and where
// the Mac's own window buttons are. Pictures of the whole screen are kept. No AI call, no voice call.
//   node test/one-view-live.mjs     (from coder/desktop, after npm ci)
// Out: PLACES_OUT (default ./places-out): <state>-<place>.png, results.json.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url)), OUT = resolve(process.env.PLACES_OUT || "places-out");
mkdirSync(OUT, { recursive: true });
const electron = createRequire(import.meta.url)("electron");
const env = { ...process.env, GOFARTHER_ONE_VIEW: "1", ONE_VIEW_MOVES: "1", ONE_VIEW_SHOTS: OUT };
delete env.ELECTRON_RUN_AS_NODE;
const r = spawnSync(electron, ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--user-data-dir=" + mkdtempSync(join(tmpdir(), "places-")), join(here, "fixtures", "one-view-electron.js")], { encoding: "utf8", timeout: 150_000, env });
const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ONE-RESULT "));
if (!line) { console.log("It said nothing. " + String(r.stderr || "").slice(-3000)); process.exit(1); }
const o = JSON.parse(line.slice(11));
writeFileSync(join(OUT, "results.json"), JSON.stringify(o, null, 1));
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "PASS " : "FAIL ") + what); };
if (o.error) check(false, o.error + " " + (o.at || ""));
const near = (a, b, by = 2) => Math.abs(a[0] - b[0]) <= by && Math.abs(a[1] - b[1]) <= by;
for (const s of o.states || []) for (const k of ["assistant", "screen", "back"]) check(near(s.coder, s[k]), `${s.name}: the icons in ${k} at ${s[k]}, in Coder at ${s.coder}`);
if (!o.error) {
  check(o.states.length === 4 && o.states[3].full, "every state was seen: " + o.states.map((s) => s.name).join(", "));
  check(near(o.dragged, [80, 40], 5), "dragged by its title bar by 80, 40: it moved " + o.dragged + (o.dragSaid ? " (" + o.dragSaid + ")" : ""));
  const b = (o.buttons || []).filter((x) => /Close|Minimize|FullScreen|Zoom/.test(x[0]));
  check(b.length >= 3, "the Mac's window buttons were found: " + JSON.stringify(o.buttons || o.buttonsSaid));
  if (b.length) { const low = Math.max(...b.map((x) => x[1][1] + x[2][1])); check(o.icons[1] >= low, `the icons start at ${o.icons[1]}, below the window buttons, which end at ${low} (title bar ${o.title} high)`); }
}
process.exit(bad ? 1 : 0);
