// LOCAL SCHEDULED TASKS IN THE DESKTOP APP (2026-12-02; scheduled.js; the full set is coder/test/local-safe-1202.test.mjs).
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeScheduled, jitterMs, checkSchedule, readSkill, skillText, TICK_PAD_MS } = require("../scheduled.js");
const PRELOAD = readFileSync(new URL("../preload.js", import.meta.url), "utf8");

test("DS1 a daily task runs once at its time plus its delay; a missed day is caught up once, with a notification", () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "ds-"))), folder = join(d, "p");
  mkdirSync(folder);
  const clock = { t: new Date(2026, 11, 2, 8, 0).getTime() }, runs = [], notes = [];
  try {
    const s = makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => clock.t, deliver: (r) => { runs.push(r); return true; }, notify: (t) => notes.push(t) });
    assert.equal(s.create({ name: "Review", prompt: "Look at the commits.", folder, schedule: { kind: "daily", time: "09:00" } }).ok, true);
    clock.t = new Date(2026, 11, 2, 9, 0).getTime() + jitterMs("review") + 1000; s.tick();
    assert.equal(runs.length, 1); assert.equal(runs[0].prompt, "Look at the commits.");
    s.ended(""); s.started(runs[0].id, "local-1"); s.failed("local-1", "test");
    clock.t = new Date(2026, 11, 5, 12, 0).getTime(); s.woke();
    assert.equal(runs.length, 2); assert.equal(runs[1].catchUp, true); assert.equal(notes.length, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("DS2 the forms' rules and the task file's shape", () => {
  assert.match(checkSchedule({ kind: "custom", cron: "*/5 * * * *" }).error, /once an hour/);
  assert.deepEqual(readSkill(skillText({ name: "a", description: "b", prompt: "c" })), { name: "a", description: "b", prompt: "c" });
  for (const k of ["sched:list", "sched:create", "sched:due", "sched:ready"]) assert.ok(PRELOAD.includes(k), k);
});

// THE CHECK IS ON THE WHOLE MINUTE (2026-12-05, the second re-test: due at 12:42:35, shown as 12:42, started at 12:43:03;
// the full set is coder/test/stopfix-1205.test.mjs SF2). Here every 300 ms, so it is quick.
// (THE TEST'S OWN CLOCK, 2026-12-13. This used the machine's clock: real 300 ms timers, each check to land within 150 ms of
// its mark. On a busy machine a timer is late by more than that and the test failed by chance. Now the clock and the timers
// are the test's (node:test's mock timers), moved on 5 ms at a time: the same checks, exact.)
test("DS3 the schedule is looked at on the whole mark of the clock, whenever the app was opened, and stop() ends it", () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "ds-"))), folder = join(d, "p");
  mkdirSync(folder);
  const at = []; let seeing = false;
  try {
    const s = makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), deliver: () => true, now: () => { const v = Date.now(); if (seeing) at.push(v); return v; } });
    s.create({ name: "any", prompt: "hi", folder, schedule: { kind: "daily", time: "09:00" } });
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(2026, 11, 5, 10, 0, 0, 0).getTime() + 200 }); // (opened 200 ms after a mark)
    s.start(300);
    seeing = true;
    for (let k = 0; k < 260; k++) mock.timers.tick(5);
    s.stop(); seeing = false;
    // (Each check reads the time a few times in a row; the first of each is when it ran.)
    const checks = at.filter((v, k) => k === 0 || v - at[k - 1] > 100);
    assert.equal(checks.length, 4, "it checked at every mark in 1.3 s: " + checks.length);
    assert.deepEqual(checks.map((v) => v % 300), checks.map(() => TICK_PAD_MS), "each right after a whole mark");
    const n = at.length; seeing = true;
    mock.timers.tick(450);
    assert.equal(at.length, n, "stopped: no more checks");
  } finally { mock.timers.reset(); rmSync(d, { recursive: true, force: true }); }
});
