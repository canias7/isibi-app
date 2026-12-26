// Reload on the page that says Go Farther can't be reached: it is asked for again, not that page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { madeUp, runApp, skip } from "./fixtures/real-app.mjs";

for (const mode of ["500", "off"]) test("H19 Reload in the menu opens Go Farther once it answers (" + (mode === "off" ? "no internet" : "a failing server") + ")", { skip, timeout: 120000 }, () => {
  const m = madeUp("reload");
  try { const o = runApp({ main: "one-view-electron.js", mark: "ONE-RESULT", home: m.home, ud: m.ud, label: "reload", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], env: { GOFARTHER_ONE_VIEW: "1", DESK_APP_CASE: "reload", DESK_APP_SERVER: mode } }); assert.equal(o.error, undefined, o.error); assert.deepEqual([o.still, o.back], [true, true]); } finally { m.done(); }
});
