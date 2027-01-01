// The app's own notifications about a scheduled task say its title, as the person wrote it, not the name of its folder. 2027-01-01.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { makeScheduled } = createRequire(import.meta.url)("../scheduled.js");
const MIN = 60_000, HOUR = 60 * MIN;

test("a caught-up run and one that could not start are told with the task's title", () => {
  const dir = mkdtempSync(join(tmpdir(), "sched-notice-")), folder = join(dir, "p"); mkdirSync(folder);
  let now = new Date(2027, 0, 5, 8, 0).getTime(), trusted = true; const told = [], runs = [];
  const s = makeScheduled({ dataFile: join(dir, "t.json"), home: join(dir, "h"), now: () => now, isGit: () => false, isTrusted: () => trusted, notify: (a, b) => told.push([a, b]), deliver: (r) => { runs.push(r); return true; } });
  try {
    const { task } = s.create({ name: "Morning mail, for Zoë", title: "Morning mail, for Zoë", prompt: "Read it", folder, schedule: { kind: "daily", time: "09:00" } });
    assert.notEqual(task.name, task.title);
    now += 6 * HOUR; s.tick({ wake: true });
    assert.equal(told.length, 1); assert.match(told[0][1], /^“Morning mail, for Zoë” missed its run at /);
    s.started(runs[0].id, "local-1"); s.failed("local-1", "x"); trusted = false; now += 24 * HOUR; s.tick();
    assert.equal(told.length, 2); assert.equal(told[1][0], "A scheduled task could not run"); assert.match(told[1][1], /^“Morning mail, for Zoë”: /);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
