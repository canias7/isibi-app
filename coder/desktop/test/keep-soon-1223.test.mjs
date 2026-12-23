// WHAT WAITS IS ON THE DISK AT ONCE (2026-12-23): each POST of the page has its storage written out a second later, once for several.
// (With a real app killed by force: tools-app-live.mjs, part q-reload.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const MAIN = readFileSync(new URL("../main.js", import.meta.url), "utf8");
test("KS1 a POST writes the page's storage out a second later; several write it once; a look (GET) doesn't", async () => {
  const code = MAIN.slice(MAIN.indexOf("let keepSoon = 0;"), MAIN.indexOf("\n", MAIN.indexOf('ipcMain.handle("local:call"')));
  let flushed = 0, call = null; const timers = [];
  new Function("session", "ipcMain", "allowed", "loc", "setTimeout", code)({ defaultSession: { flushStorageData: () => { flushed++; } } }, { handle: (n, f) => { call = f; } }, (f) => f, () => ({ call: () => "ran" }), (f, ms) => { timers.push([f, ms]); return timers.length; });
  assert.equal(call({ method: "GET", path: "/state" }), "ran"); assert.equal(timers.length, 0);
  assert.equal(call({ method: "POST", path: "/turn" }), "ran"); call({ method: "POST", path: "/turn" });
  assert.deepEqual(timers.map((t) => t[1]), [1000]); timers[0][0](); assert.equal(flushed, 1);
  call({ method: "POST" }); assert.equal(timers.length, 2);
});
