// "WHEN IT NEEDS MY OK" (owner, 2026-12-19): a local task's Stop (default) or Skip, kept with the task, handed to each run,
// and a Skip run's skipped steps kept in its History (scheduled.js; the agent's side is coder/test/sched-skip-1219.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const S = require("../scheduled.js");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function setup(pre = null) {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "sk19-")));
  const folder = join(d, "shop"); mkdirSync(folder);
  if (pre) writeFileSync(join(d, "t.json"), JSON.stringify(pre(folder)));
  const runs = [];
  const make = () => S.makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => new Date(2026, 11, 19, 8, 0).getTime(), deliver: (r) => { runs.push(r); return true; } });
  return { d, folder, s: make(), make, runs, done: () => rmSync(d, { recursive: true, force: true }) };
}

test("SK1 a new task is Stop unless Skip is picked; Skip is saved, an edit that doesn't name it keeps it, Stop clears it", () => {
  const x = setup();
  try {
    assert.deepEqual(S.ON_ASK, ["stop", "skip"]);
    assert.equal(x.s.create({ name: "a", prompt: "p", folder: x.folder, schedule: { kind: "manual" } }).task.onAsk, "stop");
    assert.equal(x.s.create({ name: "b", prompt: "p", folder: x.folder, schedule: { kind: "manual" }, onAsk: "nonsense" }).task.onAsk, "stop");
    assert.equal(x.s.create({ name: "c", prompt: "p", folder: x.folder, schedule: { kind: "manual" }, onAsk: "skip" }).task.onAsk, "skip");
    assert.equal(x.s.edit("c", { prompt: "p2", folder: x.folder, schedule: { kind: "manual" } }).task.onAsk, "skip", "kept");
    assert.equal(x.make().get("c").onAsk, "skip", "saved in the file");
    assert.equal(x.s.edit("c", { folder: x.folder, schedule: { kind: "manual" }, onAsk: "stop" }).task.onAsk, "stop");
    const file = JSON.parse(readFileSync(join(x.d, "t.json"), "utf8"));
    assert.ok(file.tasks.every((t) => !("onAsk" in t)), "Stop is not stored");
    // (A chat's update_scheduled_task, which doesn't name it, keeps it too.)
    x.s.edit("a", { folder: x.folder, schedule: { kind: "manual" }, onAsk: "skip" });
    assert.equal(x.s.fromChat({ op: "update", folder: x.folder, args: { taskId: "a", prompt: "new words" } }).task.onAsk, "skip");
  } finally { x.done(); }
});

test("SK2 an old task saved before the field behaves as Stop: its view, its run", () => {
  const x = setup((folder) => ({ tasks: [{ name: "old-one", description: "d", folder, schedule: { kind: "manual" }, mode: "default", model: "", enabled: true, createdAt: 1, lastFor: 1, history: [] }] }));
  try {
    // (Its instructions are in its own file: with none, a run is refused since 2026-12-22.)
    mkdirSync(join(x.d, "h/.coder/scheduled-tasks/old-one"), { recursive: true }); writeFileSync(join(x.d, "h/.coder/scheduled-tasks/old-one/SKILL.md"), "p\n");
    assert.equal(x.s.get("old-one").onAsk, "stop");
    assert.equal(x.s.runNow("old-one").ok, true);
    assert.equal(x.runs[0].onAsk, "stop");
  } finally { x.done(); }
});

test("SK3 a Skip task's run carries onAsk; when it ends, what it skipped is kept on its History entry (cleaned, at most 50), and a Stop run's entry has none", () => {
  const x = setup();
  try {
    x.s.create({ name: "nightly", prompt: "p", folder: x.folder, schedule: { kind: "manual" }, onAsk: "skip" });
    x.s.runNow("nightly");
    const run = x.runs[0];
    assert.equal(run.onAsk, "skip");
    x.s.started(run.id, "local-c1");
    assert.equal(x.s.ended("local-c1", ["running npm publish", "  running   git push  ", "running npm publish", "", 7, "x".repeat(400)]), true);
    const h = x.s.get("nightly").history[0];
    assert.deepEqual(h.skippedAsks, ["running npm publish", "running git push", "x".repeat(300)]);
    assert.equal(x.make().get("nightly").history[0].skippedAsks.length, 3, "saved");
    assert.equal(S.cleanSkipped(Array.from({ length: 80 }, (_, i) => "s" + i)).length, 50);
    // A run that skipped nothing, or a Stop task's: no list.
    x.s.create({ name: "plain", prompt: "p", folder: x.folder, schedule: { kind: "manual" } });
    x.s.runNow("plain"); const r2 = x.runs[1]; x.s.started(r2.id, "local-c2"); x.s.ended("local-c2");
    assert.equal(x.s.get("plain").history[0].skippedAsks, undefined);
    // (A Stop run nobody answers still stops as "Needs your answer".)
    x.s.runNow("plain"); const r3 = x.runs[2]; x.s.started(r3.id, "local-c3"); x.s.needs(r3.id, "a permission");
    assert.equal(x.s.get("plain").history[0].status, "needs");
  } finally { x.done(); }
});

test("SK4 the app hands the list from the page to the task: preload sends `skipped`, main passes it to ended", () => {
  assert.match(read("preload.js"), /ended: \(o\) => ipcRenderer\.invoke\("sched:ended", \{ chat: String\(\(o && o\.chat\) \|\| ""\), skipped: Array\.isArray\(o && o\.skipped\) \? o\.skipped\.slice\(0, 50\)/);
  assert.match(read("main.js"), /sc\(\)\.ended\(String\(\(o && o\.chat\) \|\| ""\), Array\.isArray\(o && o\.skipped\) \? o\.skipped : \[\], !!o && o\.stopped === true\)/);
});
