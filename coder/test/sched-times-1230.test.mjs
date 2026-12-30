// THE CLOUD TASKS' CLOCK AT ITS EDGES (2026-12-30; container/coder-schedule.mjs nextCron). On a stand-in clock; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { checkTrigger, checkCron, cleanTrigger, triggerNext, nextCron, shortestGap } from "../container/coder-schedule.mjs";
const D = createRequire(import.meta.url)("../desktop/scheduled.js");

const iso = (t) => (t === null ? null : new Date(t).toISOString().slice(0, 16));
const make = (cron, now, more = {}) => { const it = cleanTrigger({ ...checkTrigger({ name: "T", prompt: "p", cron_expression: cron, ...more }, now), id: "trig_aaaaaaaaaaaa", at: now, enabled: true, runs: [], hooks: [] }); it.next = triggerNext(it, now); return it; };

test("ST1 a task on 29 February waits for the next leap year, is kept, and goes on after its run; a date that never comes is refused", () => {
  const now = Date.UTC(2026, 11, 30, 12), it = make("0 9 29 2 *", now);
  assert.equal(iso(it.next), "2028-02-29T09:00");
  assert.equal(iso(triggerNext(it, it.next)), "2032-02-29T09:00");
  assert.ok(cleanTrigger({ ...it, at: it.next + 86400000 }), "kept as it is read again after its run");
  assert.equal(iso(nextCron("0 9 29 2 *", Date.UTC(2096, 2, 1))), "2104-02-29T09:00", "2100 has none");
  for (const c of ["0 9 30 2 *", "0 9 31 2,4,6,9,11 *"]) assert.throws(() => make(c, now), /never matches: there is no such date/);
  assert.throws(() => make("0,30 9 29 2 *", now), /once every hour/);
  // A chat's own timer is for weeks, not years: as before.
  assert.throws(() => checkCron({ cron: "0 9 29 2 *", prompt: "p" }, now), /never matches in the next year/);
});

test("ST2 the 31st skips the shorter months, midnight is the new day's, and the week starts nowhere wrong", () => {
  const seq = (c, from, n, tz) => { const out = []; let t = from; for (let i = 0; i < n; i++) { t = nextCron(c, t, tz); out.push(iso(t)); } return out; };
  assert.deepEqual(seq("0 9 31 * *", Date.UTC(2027, 0, 1), 4), ["2027-01-31T09:00", "2027-03-31T09:00", "2027-05-31T09:00", "2027-07-31T09:00"]);
  assert.deepEqual(seq("0 0 * * *", Date.UTC(2026, 11, 31, 23, 59), 2), ["2027-01-01T00:00", "2027-01-02T00:00"]);
  assert.deepEqual(seq("0 0 * * 0", Date.UTC(2026, 11, 31), 1), seq("0 0 * * 7", Date.UTC(2026, 11, 31), 1)); assert.deepEqual(seq("0 0 * * 0", Date.UTC(2026, 11, 31), 1), ["2027-01-03T00:00"]);
  // Midnight that the clock skips (Cairo, in April): once, at the first minute after.
  assert.deepEqual(seq("0 0 * * *", Date.UTC(2027, 3, 29, 12), 2, "Africa/Cairo"), ["2027-04-29T22:00", "2027-04-30T21:00"]);
});

test("ST3 the desktop app's clock and the cloud's say the same, a year on, in the computer's own zone", () => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  for (const c of ["30 2 * * *", "0 9 * * 1-5", "15 23 31 * *", "0 0 29 2 *", "0 12 1,15 * 1", "5 */6 * * *"]) { let a = Date.UTC(2026, 11, 30, 5), b = a; for (let i = 0; i < 40; i++) { a = nextCron(c, a, tz); b = D.nextCron(c, b); assert.equal(iso(a), iso(b), c); if (a === null) break; } }
});

test("ST4 looking for a far day is quick", () => { const at = performance.now(); for (let i = 0; i < 20; i++) { assert.throws(() => make("0 9 30 2 *", Date.now())); shortestGap("0 9 29 2 *", Date.now(), 200); } assert.ok(performance.now() - at < 3000, String(performance.now() - at)); });
