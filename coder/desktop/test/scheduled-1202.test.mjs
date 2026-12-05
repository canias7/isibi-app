// LOCAL SCHEDULED TASKS IN THE DESKTOP APP (2026-12-02; scheduled.js; the full set is coder/test/local-safe-1202.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeScheduled, jitterMs, checkSchedule, readSkill, skillText } = require("../scheduled.js");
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
    s.ended(""); s.failed(runs[0].id, "test");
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
test("DS3 the schedule is looked at on the whole mark of the clock, whenever the app was opened, and stop() ends it", async () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "ds-"))), folder = join(d, "p");
  mkdirSync(folder);
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const at = []; let seeing = false;
  try {
    const s = makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), deliver: () => true, now: () => { const v = Date.now(); if (seeing) at.push(v); return v; } });
    s.create({ name: "any", prompt: "hi", folder, schedule: { kind: "daily", time: "09:00" } });
    await sleep((500 - (Date.now() % 300)) % 300 || 300); // (opened 200 ms after a mark)
    s.start(300);
    await sleep(60); seeing = true;
    await sleep(1300);
    s.stop(); seeing = false;
    const checks = at.filter((v, k) => k === 0 || v - at[k - 1] > 100);
    assert.ok(checks.length >= 3, "it checked several times: " + checks.length);
    assert.ok(checks.filter((v) => v % 300 < 150).length >= checks.length - 1, "each right after a whole mark: " + checks.map((v) => v % 300).join(","));
    const n = at.length; seeing = true;
    await sleep(450);
    assert.equal(at.length, n, "stopped: no more checks");
  } finally { rmSync(d, { recursive: true, force: true }); }
});
