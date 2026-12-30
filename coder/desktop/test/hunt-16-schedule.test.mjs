// THE SCHEDULE PAGE'S TASKS AND THE CLOCK: the app open with its window closed, clock changes, and a task turned on that is on.
// A clock of the test's; nothing is started.
process.env.TZ = "America/New_York";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { makeScheduled, jitterMs, checkSchedule, nextCron, tooOften, SKIP_WHY } = createRequire(import.meta.url)("../scheduled.js");
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const rig = (t0, f) => {
  const d = mkdtempSync(join(tmpdir(), "h16-")), folder = join(d, "p"), clock = { t: t0 }, runs = [], told = [], at = { ready: true };
  mkdirSync(folder);
  try { return f({ s: makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => clock.t, notify: (a) => told.push(a), deliver: (r) => { if (!at.ready) return false; runs.push(r); return true; } }), clock, runs, told, at, folder }); } finally { rmSync(d, { recursive: true, force: true }); }
};

test("HS1 a daily task due while the app's window is closed runs once the window is back, noted once, and as usual the next day", () => rig(new Date(2026, 11, 18, 8, 0).getTime(), ({ s, clock, runs, told, at, folder }) => {
  assert.equal(s.create({ name: "News", prompt: "Read it.", folder, schedule: { kind: "daily", time: "09:00" } }).ok, true);
  const nine = new Date(2026, 11, 18, 9, 0).getTime(), h = () => s.get("news").history;
  at.ready = false; clock.t = nine + jitterMs("news") + 1000; s.tick();
  for (let i = 0; i < 90; i++) { clock.t += MIN; s.tick(); }
  assert.equal(runs.length, 0); assert.deepEqual(h().map((x) => [x.status, x.why, x.scheduledFor]), [["skipped", SKIP_WHY.page, nine]], "noted once");
  at.ready = true; clock.t += MIN; s.tick();
  assert.equal(runs.length, 1); assert.equal(runs[0].scheduledFor, nine); assert.equal(runs[0].catchUp, true); assert.deepEqual(told, ["Catch-up run started"]);
  s.started(runs[0].id, "local-1"); s.ended("local-1", []); clock.t += MIN; s.tick(); assert.equal(runs.length, 1, "once");
  clock.t = nine + DAY + jitterMs("news") + 1000; s.tick(); assert.equal(runs.length, 2); assert.equal(runs[1].catchUp, false);
  // Closed over several of its times: the latest one runs, each older one is noted once.
  s.started(runs[1].id, "local-2"); s.ended("local-2", []); at.ready = false;
  for (let i = 0; i < 3 * 24 * 4; i++) { clock.t += 15 * MIN; s.tick(); }
  const n = h().length; at.ready = true; clock.t += MIN; s.tick(); assert.equal(runs.length, 3); assert.equal(runs[2].scheduledFor, nine + 4 * DAY);
  assert.deepEqual(h().filter((x) => x.status === "skipped").map((x) => x.scheduledFor), [4, 3, 2, 0].map((k) => nine + k * DAY)); assert.equal(h().length, n + 1);
}));

test("HS2 an hourly time is taken in the week before the clocks change, and one more often than that still is not", () => {
  for (const [now, what] of [[new Date(2026, 2, 4, 12, 0).getTime(), "spring"], [new Date(2026, 9, 29, 12, 0).getTime(), "autumn"], [new Date(2026, 5, 1).getTime(), "summer"]]) {
    for (const cron of ["30 * * * *", "59 * * * *", "0 * * * *", "30 1,2,3 * * *"]) assert.equal(checkSchedule({ kind: "custom", cron }, { now }).error, undefined, what + " " + cron);
    for (const cron of ["*/59 * * * *", "0,30 * * * *", "* * * * *", "59 1 * * *".replace("59 1", "0,59 1")]) assert.match(checkSchedule({ kind: "custom", cron }, { now }).error, /once an hour/, what + " " + cron);
  }
});

test("HS3 turning on a task that is on already leaves its run that is due in a moment", () => rig(new Date(2026, 11, 18, 8, 0).getTime(), ({ s, clock, runs, folder }) => {
  s.create({ name: "News", prompt: "Read it.", folder, schedule: { kind: "daily", time: "09:00" } });
  const nine = new Date(2026, 11, 18, 9, 0).getTime(), j = jitterMs("news"); assert.ok(j > 2000);
  clock.t = nine + 1000; assert.equal(s.setEnabled("news", true).ok, true); clock.t = nine + j + 1000; s.tick(); assert.equal(runs.length, 1);
  // Paused and turned on again: what was missed is not caught up.
  s.started(runs[0].id, "local-1"); s.ended("local-1", []); s.setEnabled("news", false); clock.t = nine + DAY + HOUR; s.tick(); s.setEnabled("news", true); s.tick(); assert.equal(runs.length, 1);
}));

test("HS4 a day of the month of */1 or 1-31 is every day, so with a day of the week it is that day only", () => {
  const from = new Date(2026, 11, 15, 12, 0).getTime(), monday = new Date(2026, 11, 21, 9, 0).getTime();
  for (const cron of ["0 9 * * 1", "0 9 */1 * 1", "0 9 1-31 * 1"]) assert.equal(nextCron(cron, from), monday, cron);
  for (const cron of ["0 9 25 * *", "0 9 25 * */1", "0 9 25 * 0-6"]) assert.equal(nextCron(cron, from), new Date(2026, 11, 25, 9, 0).getTime(), cron);
  assert.equal(nextCron("0 9 18 * 1", from), new Date(2026, 11, 18, 9, 0).getTime(), "both limited: either");
  assert.equal(tooOften("0 9 * * 1", from), false);
});

test("HS5 every setting of a task at its limits: taken at the edge, refused in words past it", () => rig(new Date(2026, 11, 18, 8, 0).getTime(), ({ s, folder, clock }) => {
  const make = (o) => s.create({ name: "t" + Math.random().toString(36).slice(2), prompt: "x", folder, schedule: { kind: "manual" }, ...o }), bad = (o, re) => assert.match(make(o).error, re, JSON.stringify(o).slice(0, 80)), now = clock.t;
  for (const n of [undefined, "", "   ", "!!!"]) bad({ name: n }, /Give the task a name/); assert.equal(make({ name: "日本" }).task.title, "日本", "(a name in any letters is one: sched-names-1230.test.mjs)"); assert.equal(make({ name: "Ünï Code_1" }).task.name, "uni-code-1"); bad({ name: "uni code 1" }, /already exists/); assert.equal(make({ name: "n".repeat(70) }).task.name.length, 60);
  for (const p of [undefined, "", " \n"]) bad({ prompt: p }, /Write the instructions/); assert.equal(make({ prompt: "p".repeat(20000) }).task.prompt.length, 20000); bad({ prompt: "p".repeat(20001) }, /20,001 characters, and 20,000 is the most/);
  bad({ folder: "" }, /Choose a folder/); assert.equal(make({ description: "d".repeat(400) }).task.description.length, 300); bad({ worktree: true }, /Git repository/);
  const sc = (o) => make({ schedule: o }); for (const x of [undefined, null, 5, {}, { kind: "yearly" }]) bad({ schedule: x }, /how often/);
  for (const t of ["", "24:00", "9", "09:60", undefined]) bad({ schedule: { kind: "daily", time: t } }, /Choose a time/); for (const t of ["00:00", "23:59", "9:05"]) assert.ok(sc({ kind: "daily", time: t }).ok, t);
  for (const d of [-1, 7, 1.5, "x", undefined]) bad({ schedule: { kind: "weekly", time: "09:00", day: d } }, /Choose a day/); for (const d of [0, 6]) assert.ok(sc({ kind: "weekly", time: "09:00", day: d }).ok);
  for (const at of [undefined, 0, now, now - 1, "x"]) bad({ schedule: { kind: "once", at } }, /future/); assert.ok(sc({ kind: "once", at: now + 1 }).ok); assert.ok(sc({ kind: "once", at: now + 400 * DAY }).ok);
  for (const [cron, re] of [["", /five fields/], ["0 9 * *", /five fields/], ["0 9 * * 7", /Sunday is 0/], ["0 9 * * MON", /numbers/], ["60 9 * * *", /five fields/], ["0 9 30 2 *", /never comes/], ["*/30 * * * *", /once an hour/]]) bad({ schedule: { kind: "custom", cron } }, re); assert.ok(sc({ kind: "custom", cron: "0 9 29 2 *" }).ok, "a leap day");
  const t = make({ name: "rules" }).task.name; for (const r of ["", 5, "a\nb", "r".repeat(501)]) assert.match(s.allow(t, r).error, /not a rule/); assert.ok(s.allow(t, "r".repeat(500)).ok);
  for (let i = 1; i < 100; i++) assert.ok(s.allow(t, "Bash(x" + i + ")").ok); assert.match(s.allow(t, "Bash(one more)").error, /100 saved approvals/); assert.ok(s.allow(t, "Bash(x1)").ok, "one it has"); s.revoke(t, "Bash(x1)"); assert.ok(s.allow(t, "Bash(one more)").ok);
  for (const n of ["", null, "none"]) for (const f of [() => s.setEnabled(n, true), () => s.edit(n, {}), () => s.runNow(n), () => s.remove(n), () => s.allow(n, "x")]) assert.match(f().error, /No such task/);
}));
