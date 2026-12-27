// A LOCAL TASK'S CONNECTORS AND WHETHER IT NOTIFIES (2026-12-27; scheduled.js), and several times a day, on real files.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url), S = require("../scheduled.js");
function on(name, f) {
  test(name, () => {
    const d = realpathSync(mkdtempSync(join(tmpdir(), "sf27-"))), x = { d, n: new Date(2026, 11, 28, 8, 0).getTime(), runs: [], file: join(d, "t.json"), folder: join(d, "shop") }; mkdirSync(x.folder);
    x.make = () => S.makeScheduled({ dataFile: x.file, home: join(d, "h"), now: () => x.n, isTrusted: (p) => p === x.folder, deliver: (r) => { x.runs.push(r); return true; }, notify: () => {} }); x.s = x.make();
    x.new = (o) => x.s.create({ name: "a", prompt: "do it", folder: x.folder, mode: "auto", schedule: { kind: "manual" }, ...o }); try { f(x); } finally { rmSync(d, { recursive: true, force: true }); }
  });
}
const F = (t) => [t.connectors, t.notifyOn, t.notify], WAS = (x) => { const t = x.s.get("a"); return { prompt: t.prompt, folder: t.folder, schedule: t.schedule, mode: t.mode }; };

on("SFD1 they are kept, shown and go with each run; a task without them has all connectors and notifies as before", (x) => {
  assert.equal(x.new({ connectors: ["account:Linear", "local:files", "local:files", "odd"], notifyOn: true, notify: "  When it\nbroke " }).ok, true); x.new({ name: "b" }); x.s = x.make();
  assert.deepEqual(F(x.s.get("a")), [["account:Linear", "local:files"], true, "When it broke"]); assert.deepEqual(F(x.s.get("b")), [null, null, ""]); assert.deepEqual(F(x.s.list().find((t) => t.name === "a")), [["account:Linear", "local:files"], true, "When it broke"]);
  x.s.runNow("a"); x.s.runNow("b"); assert.deepEqual(x.runs.map(F), [[["account:Linear", "local:files"], true, "When it broke"], [null, null, ""]]); assert.equal("connectors" in JSON.parse(readFileSync(x.file, "utf8")).tasks.find((t) => t.name === "b"), false);
});
on("SFD2 a change that doesn't name them keeps them, one that does changes them, and none at all is kept as none", (x) => {
  x.new({ connectors: ["local:files"], notifyOn: true, notify: "When it broke" }); x.s.edit("a", { ...WAS(x), prompt: "do more" }); assert.deepEqual(F(x.s.get("a")), [["local:files"], true, "When it broke"]);
  x.s.edit("a", { ...WAS(x), notifyOn: false, connectors: [] }); assert.deepEqual(F(x.s.get("a")), [[], false, "When it broke"]); x.s.edit("a", { ...WAS(x), connectors: null, notifyOn: true, notify: "" }); assert.deepEqual(F(x.s.get("a")), [null, true, ""]);
});
on("SFD3 what can't be is said and nothing is saved", (x) => {
  assert.match(x.new({ connectors: "Linear" }).error, /list/); assert.match(x.new({ connectors: Array.from({ length: 101 }, (_, i) => "local:" + i) }).error, /at most 100/); assert.match(x.new({ notifyOn: true, notify: "x".repeat(301) }).error, /300 characters, and it has 301/); assert.deepEqual(x.s.list(), []);
});
on("SFD4 several times a day on weekdays, as the page saves them, run at each of them", (x) => {
  assert.equal(x.new({ schedule: { kind: "custom", cron: "0 9,17 * * 1-5" } }).ok, true); const at = []; for (let i = 0; i < 24 * 60; i++) { x.n += 6e4; const n = x.runs.length; x.s.tick(); if (x.runs.length > n) { at.push(new Date(x.n).getHours()); x.s.started(x.runs[n].id, "c" + n); x.s.ended("c" + n); } } assert.deepEqual(at, [9, 17]);
});
test("SFD5 the bridge says what it can keep, and asks for a folder's connectors through the guarded way; only a trusted folder's are read", () => {
  const p = readFileSync(new URL("../preload.js", import.meta.url), "utf8"), m = readFileSync(new URL("../main.js", import.meta.url), "utf8"); assert.match(p, /can: \["connectors", "notify", "title"\]/); assert.match(p, /ipcRenderer\.invoke\("sched:connectors"/); const l = m.split("\n").find((y) => y.includes('ipcMain.handle("sched:connectors"')); assert.match(l, /allowed\(async/); assert.match(l, /if \(!f \|\| !fold\(\)\.isTrusted\(f\)\) return \[\]/);
});
on("SFD6 the name as it was typed is kept for showing beside the task's own name, goes with a run, and is the plain name when there is no difference", (x) => {
  assert.equal(x.new({ name: "Nightly tests", title: "Nightly tests" }).task.name, "nightly-tests"); x.new({ name: "plain", title: "plain" }); x.s = x.make(); assert.equal(x.s.get("nightly-tests").title, "Nightly tests"); x.s.runNow("nightly-tests"); assert.equal(x.runs[0].title, "Nightly tests");
  const t = x.s.get("nightly-tests"); x.s.edit("nightly-tests", { prompt: t.prompt, folder: t.folder, schedule: t.schedule, mode: t.mode }); assert.equal(x.s.get("nightly-tests").title, "Nightly tests"); x.s.edit("nightly-tests", { prompt: t.prompt, folder: t.folder, schedule: t.schedule, mode: t.mode, title: "Tests at night" }); assert.deepEqual([x.s.get("nightly-tests").title, x.s.list().length], ["Tests at night", 2]);
});
