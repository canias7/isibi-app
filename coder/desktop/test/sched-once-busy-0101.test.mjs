// A one-time task whose time comes while its own "Run now" is still going runs when that one is over: it has no next time. 2027-01-01.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { makeScheduled } = createRequire(import.meta.url)("../scheduled.js");
const MIN = 60_000;

test("it waits for its own run now, noted once, then runs once and is over", () => {
  const dir = mkdtempSync(join(tmpdir(), "sched-once-")), folder = join(dir, "p"); mkdirSync(folder);
  let now = new Date(2027, 0, 5, 8, 0).getTime(); const runs = [];
  const s = makeScheduled({ dataFile: join(dir, "t.json"), home: join(dir, "h"), now: () => now, isGit: () => false, isTrusted: () => true, notify: () => {}, deliver: (r) => { runs.push(r); return true; } });
  const minutes = (n) => { for (let i = 0; i < n; i++) { now += MIN; s.tick(); } };
  try {
    const at = now + 10 * MIN, { task } = s.create({ name: "invoice", prompt: "Send it", folder, schedule: { kind: "once", at } });
    minutes(8); s.runNow(task.name); s.started(runs[0].id, "c1"); minutes(20);
    assert.equal(runs.length, 1); assert.equal(s.get("invoice").enabled, true);
    assert.equal(s.get("invoice").history.filter((h) => h.status === "skipped").length, 1);
    s.ended("c1"); minutes(5);
    assert.deepEqual(runs.map((r) => [r.via, r.scheduledFor === at]), [["run", false], ["schedule", true]]);
    s.ended("c1"); s.started(runs[1].id, "c2"); s.ended("c2"); minutes(60);
    assert.equal(runs.length, 2); assert.equal(s.get("invoice").enabled, false); assert.equal(s.get("invoice").ended, "ran once");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
