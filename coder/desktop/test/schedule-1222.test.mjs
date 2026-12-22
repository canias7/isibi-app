// THE SCHEDULE'S LIMITS (2026-12-22): a damaged or odd task list, a clock that was wrong, a folder or an instructions file
// that is gone, runs cut off by the app closing or the page loading again, one-time tasks whose time is over, 29 February and
// dates that never come. scheduled.js on real files; the page's side is coder/test/schedule-page-1222.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const S = require("../scheduled.js");
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

function setup({ raw = null, at = new Date(2026, 11, 22, 12, 0).getTime() } = {}) {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "sch22-")));
  const x = { d, file: join(d, "scheduled-tasks.json"), n: at, runs: [], notes: [], take: true, trusted: new Set() };
  x.folder = join(d, "shop"); mkdirSync(x.folder); x.trusted.add(x.folder);
  if (raw !== null) writeFileSync(x.file, typeof raw === "string" ? raw : JSON.stringify(raw));
  // (Trusted, as folders.js says it: on the list and still there.)
  x.make = () => S.makeScheduled({ dataFile: x.file, home: join(d, "h"), now: () => x.n, isTrusted: (f) => x.trusted.has(f) && existsSync(f), deliver: (r) => { if (x.take) x.runs.push(r); return x.take; }, notify: (...a) => x.notes.push(a) });
  x.s = x.make();
  x.new = (o = {}) => x.s.create({ name: "a", prompt: "do it", folder: x.folder, mode: "auto", schedule: { kind: "hourly", minute: 0 }, ...o });
  x.saved = () => JSON.parse(readFileSync(x.file, "utf8"));
  x.done = () => rmSync(d, { recursive: true, force: true });
  return x;
}
const on = (name, f) => test(name, () => { const x = setup(); try { return f(x); } finally { x.done(); } });

test("SF1 a damaged task list is put aside and said once, never written over; the tasks' own files stay", () => {
  const x = setup({ raw: '{"tasks":[{"name":"a","prom' });
  try {
    x.s.tick(); x.s.tick();
    assert.equal(readFileSync(x.file + ".damaged", "utf8"), '{"tasks":[{"name":"a","prom');
    assert.equal(x.notes.length, 1);
    assert.match(x.notes[0][1], /damaged.*kept at/);
    assert.equal(x.new().ok, true, "a new task can be made");
    x.s = x.make();
    assert.deepEqual(x.s.list().map((t) => t.name), ["a"]);
    assert.equal(x.notes.length, 1, "not said again");
  } finally { x.done(); }
});
test("SF2 a list saved with a byte order mark, as some editors do, is read; so is an instructions file with one", () => {
  const x = setup();
  try {
    x.new({ description: "short" });
    writeFileSync(x.file, "\ufeff" + readFileSync(x.file, "utf8"));
    writeFileSync(x.s.get("a").file, "\ufeff" + readFileSync(x.s.get("a").file, "utf8"));
    x.s = x.make();
    assert.equal(x.s.get("a").prompt, "do it");
  } finally { x.done(); }
});
test("SF3 one entry that is not a whole task (no schedule, a name that is a path, twice the same) stops no other task", () => {
  const at = new Date(2026, 11, 22, 12, 0).getTime();
  const x = setup({ raw: { tasks: [null, 7, { name: "../../out", schedule: { kind: "manual" } }, { name: "bad", enabled: true, history: "x" }, { name: "worse", enabled: true, schedule: { kind: "once", at: "soon" }, history: [null] }] } });
  try {
    assert.deepEqual(x.s.list().map((t) => [t.name, t.schedule.kind, t.enabled]), [["bad", "manual", false], ["worse", "manual", false]]);
    x.new(); x.n = at + 2 * HOUR; x.s.tick();
    assert.equal(x.runs.length, 1, "the whole one still runs, the broken ones don't");
    assert.equal(x.runs[0].name, "a");
  } finally { x.done(); }
});
on("SF4 a save goes to its own file first and leaves nothing behind; nothing changed, nothing written", (x) => {
  x.new();
  assert.deepEqual(readdirSync(x.d).filter((f) => /scheduled/.test(f)), ["scheduled-tasks.json"]);
  writeFileSync(x.file, "marker"); x.s.tick();
  assert.equal(readFileSync(x.file, "utf8"), "marker", "a check with nothing new writes nothing");
});
test("SF5 a list that can't be read just now is not written over, and making a task says so", { skip: process.platform === "win32" }, () => {
  const x = setup();
  try {
    rmSync(x.file, { force: true }); mkdirSync(x.file); // (reading it fails with something other than "not there")
    x.s = x.make(); x.s.tick();
    assert.match(x.new().error, /could not be read just now/);
    rmSync(x.file, { recursive: true });
    assert.equal(x.new().ok, true, "read again once it can be");
  } finally { x.done(); }
});

on("SC-1 the clock was years ahead and is put right: the task runs again at its next hour, once", (x) => {
  x.new(); const real = x.n;
  x.n = new Date(2030, 0, 1, 0, 30).getTime(); x.s.woke();
  assert.equal(x.runs.length, 1); x.s.started(x.runs[0].id, "c1"); x.s.ended("c1");
  x.n = real + 20 * MIN; x.s.tick();
  assert.equal(x.runs.length, 1, "nothing at once");
  assert.ok(x.s.get("a").nextRunAt < real + 2 * HOUR, "the next run is in the next hour, not in 2030");
  x.n = real + HOUR + 6 * MIN; x.s.tick();
  assert.equal(x.runs.length, 2);
});
on("SC-2 the clock put back a little (a correction, not a wrong year) runs nothing twice", (x) => {
  x.new(); x.n += HOUR + 6 * MIN; x.s.tick();
  assert.equal(x.runs.length, 1); x.s.started(x.runs[0].id, "c1"); x.s.ended("c1");
  x.n -= 30 * MIN; x.s.tick(); x.n += 31 * MIN; x.s.tick();
  assert.equal(x.runs.length, 1);
});
on("SC-3 the clock put back while a run goes: the run is still given up in time", (x) => {
  x.new(); x.n += 400 * DAY; x.s.runNow("a"); x.s.started(x.runs[0].id, "c1");
  x.n -= 400 * DAY; assert.equal(x.s.get("a").running, true);
  x.n += 7 * HOUR; assert.equal(x.s.get("a").running, false);
});

on("SR1 the folder deleted: no chat is made, History says why, said once on screen while it stays so", (x) => {
  x.new(); rmSync(x.folder, { recursive: true });
  for (let i = 0; i < 3; i++) { x.n += HOUR + (i ? 0 : 6 * MIN); x.s.tick(); }
  assert.equal(x.runs.length, 0);
  const h = x.s.get("a").history;
  assert.equal(h.length, 3);
  assert.ok(h.every((e) => e.status === "failed" && e.why.includes(x.folder) && /gone, was moved, or is no longer trusted/.test(e.why)));
  assert.equal(x.notes.length, 1);
  assert.equal(x.s.get("a").running, false);
  mkdirSync(x.folder); x.n += HOUR; x.s.tick();
  assert.equal(x.runs.length, 1, "back: it runs again by itself");
});
on("SR2 the folder no longer trusted: Run now and a GitHub event say so and start nothing", (x) => {
  x.new(); x.new({ name: "g", schedule: { kind: "github", repo: "a/b", events: ["push"] } });
  x.trusted.clear();
  assert.match(x.s.runNow("a").error, /no longer trusted/);
  assert.match(x.s.fireEvent({ repo: "a/b", event: "push", text: "x" })[0].error, /no longer trusted/);
  assert.equal(x.runs.length, 0);
});
on("SR3 the instructions file deleted or emptied: the run fails and says which file", (x) => {
  x.new(); const f = x.s.get("a").file;
  writeFileSync(f, "---\nname: \"a\"\n---\n\n   \n");
  assert.match(x.s.runNow("a").error, /instructions are missing/);
  rmSync(f);
  assert.ok(x.s.runNow("a").error.includes(f));
  assert.equal(x.runs.length, 0);
  assert.equal(x.s.edit("a", { ...x.s.get("a"), prompt: "again" }).ok, true);
  assert.equal(x.s.runNow("a").ok, true);
  assert.equal(x.runs[0].prompt, "again");
});
on("SR4 a run that broke off is told by its chat and is a failed one in History; one that finished stays done", (x) => {
  x.new(); x.s.runNow("a"); x.s.started(x.runs[0].id, "c1");
  assert.equal(x.s.failed("c1", "The AI did not answer."), true);
  assert.deepEqual([x.s.get("a").history[0].status, x.s.get("a").history[0].why], ["failed", "The AI did not answer."]);
  x.s.runNow("a"); x.s.started(x.runs[1].id, "c2"); x.s.ended("c2");
  assert.equal(x.s.get("a").history[0].status, "started");
  assert.equal("open" in x.s.get("a").history[0], false);
  assert.equal(x.s.failed("c2", "late"), false, "a run that is over is not changed");
});
on("SR5 the app closed during a run: History says it was cut off, at the next start, and the task is free", (x) => {
  x.new(); x.s.runNow("a"); x.s.started(x.runs[0].id, "c1");
  x.s = x.make();
  const t = x.s.get("a");
  assert.equal(t.running, false);
  assert.deepEqual([t.history[0].status, t.history[0].why, t.history[0].chat], ["failed", S.FAIL_WHY.closed, "c1"]);
  // (An entry from before this, with no mark, is left as it is.)
  const j = x.saved(); j.tasks[0].history = [{ at: 1, id: "o", status: "started", chat: "c0" }]; writeFileSync(x.file, JSON.stringify(j));
  assert.equal(x.make().get("a").history[0].status, "started");
});
on("SR6 the page loaded again before it made the run's chat: the run is failed at once, not six hours later", (x) => {
  x.new(); x.s.start(); x.s.runNow("a");
  assert.equal(x.s.get("a").running, true);
  x.s.start();
  assert.deepEqual([x.s.get("a").running, x.s.get("a").history[0].why], [false, S.FAIL_WHY.reload]);
  x.s.runNow("a"); x.s.started(x.runs[1].id, "c1"); x.s.start(); x.s.stop();
  assert.equal(x.s.get("a").running, true, "a run with its chat goes on");
});
on("SR7 a run the page never answers for is given up after 15 minutes; one with a chat after six hours", (x) => {
  x.new({ schedule: { kind: "manual" } }); x.s.runNow("a");
  x.n += S.RUN_NOCHAT_MS; assert.equal(x.s.get("a").running, true);
  x.n += 1; assert.equal(x.s.get("a").running, false);
  assert.equal(x.s.list()[0].history[0].why, S.FAIL_WHY.lost);
  x.s.runNow("a"); x.s.started(x.runs[1].id, "c1");
  x.n += 6 * HOUR - MIN; assert.equal(x.s.get("a").running, true);
  x.n += 2 * MIN; assert.equal(x.s.get("a").running, false);
});

on("SO1 a one-time task that ran: its other settings can be changed without a new time; Active says its time has passed", (x) => {
  const at = x.n + HOUR; x.new({ schedule: { kind: "once", at } });
  x.n = at + 6 * MIN; x.s.tick(); assert.equal(x.runs.length, 1); x.s.started(x.runs[0].id, "c1"); x.s.ended("c1");
  const r = x.s.edit("a", { ...x.s.get("a"), prompt: "new words" });
  assert.equal(r.ok, true); assert.equal(r.task.prompt, "new words"); assert.equal(r.task.completed, true);
  assert.match(x.s.setEnabled("a", true).error, /Its time has passed/);
  assert.match(x.s.fromChat({ op: "update", args: { taskId: "a", enabled: true } }).error, /Its time has passed\. Give it a new time/);
  assert.equal(x.s.get("a").enabled, false);
  assert.equal(x.s.fromChat({ op: "update", args: { taskId: "a", prompt: "p3" } }).ok, true);
  assert.match(x.s.edit("a", { ...x.s.get("a"), schedule: { kind: "once", at: x.n - 1 } }).error, /in the future/);
  x.s.edit("a", { ...x.s.get("a"), schedule: { kind: "once", at: x.n + HOUR } });
  assert.equal(x.s.get("a").enabled, true);
  x.n += HOUR + 6 * MIN; x.s.tick(); assert.equal(x.runs.length, 2, "a new time runs it again");
});
on("SO2 a one-time task paused past its time does not start the moment it is turned on", (x) => {
  x.new({ schedule: { kind: "once", at: x.n + HOUR } }); x.s.setEnabled("a", false);
  x.n += 3 * HOUR; assert.match(x.s.setEnabled("a", true).error, /time has passed/); x.s.tick();
  assert.equal(x.runs.length, 0);
});
on("SO3 an edit whose instructions file can't be written changes nothing", (x) => {
  x.new(); const f = x.s.get("a").file; rmSync(f); mkdirSync(f);
  assert.match(x.s.edit("a", { ...x.s.get("a"), prompt: "p", mode: "plan" }).error, /could not be written/);
  assert.equal(x.s.get("a").mode, "auto");
});

on("SD29 29 February: the next one is found years ahead and runs then; a date that never comes is refused", (x) => {
  const t = x.new({ schedule: { kind: "custom", cron: "0 9 29 2 *" } }).task, d = new Date(t.nextRunAt);
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2028, 1, 29, 9]);
  assert.equal(new Date(S.nextCron("0 9 29 2 *", new Date(2096, 2, 1).getTime())).getFullYear(), 2104, "the longest gap, eight years");
  x.n = t.nextRunAt; x.s.tick(); assert.equal(x.runs.length, 1);
  for (const cron of ["0 9 30 2 *", "0 9 31 4,6,9,11 *", "0 9 31 2 *"]) assert.match(S.checkSchedule({ kind: "custom", cron }, { now: x.n }).error, /never comes/);
  assert.match(x.s.fromChat({ op: "create", folder: x.folder, args: { taskId: "b", prompt: "p", cronExpression: "0 9 31 2 *" } }).error, /never comes/);
});
on("SD31 the 31st runs only in months that have one; the 31st or a Monday runs on either", (x) => {
  const days = (cron, n) => { const out = []; let t = new Date(2027, 0, 1).getTime(); while (out.length < n) { t = S.nextCron(cron, t); const d = new Date(t); out.push((d.getMonth() + 1) + "/" + d.getDate()); } return out; };
  assert.deepEqual(days("0 9 31 * *", 7), ["1/31", "3/31", "5/31", "7/31", "8/31", "10/31", "12/31"]);
  assert.deepEqual(days("0 9 31 * 1", 6), ["1/4", "1/11", "1/18", "1/25", "1/31", "2/1"]);
});
on("SH1 History keeps the newest 200 of a year of hourly runs, and 200 tasks are read and checked quickly", (x) => {
  x.new(); x.n += 6 * MIN;
  for (let i = 0; i < 260; i++) { x.n += HOUR; x.s.tick(); const r = x.runs.at(-1); x.s.started(r.id, "c" + i); x.s.ended("c" + i); }
  assert.equal(x.s.get("a").history.length, 200);
  for (let i = 0; i < 199; i++) x.new({ name: "t" + i, schedule: { kind: "custom", cron: "0 9 29 2 *" } });
  const t0 = Date.now(); assert.equal(x.s.list().length, 200); x.s.tick();
  assert.ok(Date.now() - t0 < 3000);
});
