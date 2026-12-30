// MANY TASKS AT ONE TIME ON THIS COMPUTER (2026-12-30): three run at once, and the ones past them wait their turn. They were left out until
// their next time, a day later, each day the same ones. A clock of the test's; nothing is started.
process.env.TZ = "America/New_York";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { makeScheduled, SKIP_WHY } = createRequire(import.meta.url)("../scheduled.js");
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const rig = (t0, f) => {
  const d = mkdtempSync(join(tmpdir(), "sm-")), folder = join(d, "p"), clock = { t: t0 }, runs = [], told = [], make = () => makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => clock.t, notify: (a) => told.push(a), deliver: (r) => { runs.push(r); return true; } });
  mkdirSync(folder);
  try { return f({ s: make(), make, clock, runs, told, folder }); } finally { rmSync(d, { recursive: true, force: true }); }
};
const eight = new Date(2026, 11, 18, 8, 0).getTime(), nine = eight + HOUR, NAMES = ["a1", "a2", "a3", "a4", "a5"];
const daily = (s, folder) => { for (const n of NAMES) assert.equal(s.create({ name: n, prompt: n, folder, schedule: { kind: "daily", time: "09:00" } }).ok, true); };
const done = (s, r) => { s.started(r.id, "local-" + r.id); s.ended("local-" + r.id, []); };

test("SM1 five tasks at nine: three at once, the other two as places come free, each once and noted once", () => rig(eight, ({ s, clock, runs, told, folder }) => {
  daily(s, folder); clock.t = nine + 1000; for (let i = 0; i < 6; i++) { s.tick(); clock.t += MIN; } assert.equal(runs.length, 3); for (const r of runs) s.started(r.id, "local-" + r.id);
  for (let i = 0; i < 20; i++) { clock.t += MIN; s.tick(); } assert.equal(runs.length, 3);
  done(s, runs[0]); clock.t += MIN; s.tick(); assert.equal(runs.length, 4);
  done(s, runs[1]); clock.t += MIN; s.tick(); assert.equal(runs.length, 5);
  for (const r of runs.slice(2)) done(s, r); for (let i = 0; i < 20; i++) { clock.t += MIN; s.tick(); }
  assert.deepEqual(runs.map((r) => r.name).sort(), NAMES); assert.ok(runs.every((r) => r.scheduledFor === nine && r.catchUp === false)); assert.deepEqual(told, []);
  assert.deepEqual(NAMES.map((n) => s.get(n).history.filter((h) => h.status === "skipped").length).sort(), [0, 0, 0, 1, 1]);
  clock.t = nine + DAY + 6 * MIN; s.tick(); assert.equal(runs.length, 8, "and the next day as usual");
}));

test("SM2 closed at nine, opened at noon: all five missed runs are caught up, once each", () => rig(eight, ({ s, make, clock, runs, folder }) => {
  daily(s, folder); clock.t = nine + 3 * HOUR; const t = make(); t.tick({ wake: true }); assert.equal(runs.length, 3);
  for (let i = 0; i < 6; i++) { for (const r of runs) if (!r.over) { r.over = true; done(t, r); } clock.t += MIN; t.tick(); }
  assert.deepEqual(runs.map((r) => r.name).sort(), NAMES);
}));

test("SM3 one that waited until its next time runs once for that time; one paused while it waits doesn't run", () => rig(eight, ({ s, clock, runs, folder }) => {
  daily(s, folder); clock.t = nine + 6 * MIN; s.tick(); const left = NAMES.filter((n) => !runs.some((r) => r.name === n));
  s.setEnabled(left[0], false); const first = runs.slice(); for (const r of first) s.started(r.id, "local-" + r.id);
  for (let i = 0; i < 5; i++) { clock.t += HOUR; s.tick(); } // (still going)
  for (const r of first) s.ended("local-" + r.id, []); clock.t += MIN; s.tick();
  assert.deepEqual(runs.slice(3).map((r) => r.name), [left[1]]);
  assert.ok(s.get(left[1]).history.some((h) => h.why === SKIP_WHY.full));
}));
