// THE SCHEDULING TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the tool-by-tool program, group 6:
// every parameter and limit). The findings in docs/tool-by-tool.md (the scheduling section, SC1-SC8) were fixed on
// 2026-12-21; KNOWN lists any check that still fails on purpose (none now), so a change to any of them shows.
//   SL1 test/sched-ai-live.mjs with its scripted model (SCHEDAI_DRY=1): Coder's real local runner answering cron_create,
//       cron_list, cron_delete, schedule_wakeup, remote_trigger and list/create/update_scheduled_task, every call as written.
//   SL2 a local chat's timers as the open app keeps and fires them (public/coder.js LOCAL CRONS, on a fake clock): between
//       turns, no catch-up, one-shot gone, 30-day end, the jitter against Claude Code's docs, closing the app.
//   SL3 the Schedule page's tasks as the desktop app runs them (desktop/scheduled.js): a real run after a short real wait,
//       the once-an-hour form limit, catch-up after the app was closed or the computer slept, at most 3 at once, a run still
//       going, pause and resume, one-time tasks, delete, no cap on how many.
//   SL4 time zones and daylight saving: the runner's times in the owner's zone, the page's and the Schedule page's in the
//       machine's (a child process with TZ=America/New_York).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { nextCron, jitterMs, cronWords } from "../container/coder-schedule.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const D = createRequire(import.meta.url)("../desktop/scheduled.js");
const PAGE = readFileSync(join(HERE, "..", "public", "coder.js"), "utf8");
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

// (scenario | check name) of today's findings; SCn = the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  // (Empty since 2026-12-21: SC1-SC8 fixed. A check that fails now is a new failure.)
]);

test("SL1: the scheduling tools at every parameter and limit, through the real runner (scripted model)", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs it (suite sched-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "sched-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "sched-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, SCHEDAI_DRY: "1", SCHEDAI_QUIET: "1", SCHEDAI_OUT: out }, encoding: "utf8", timeout: 580_000 });
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const set = process.platform === "darwin" ? "mac-dry" : "linux-dry";
    const res = JSON.parse(readFileSync(join(out, "results-" + set + ".json"), "utf8"));
    assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
    const failing = [], fixedNow = [];
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const key = s.id + "|" + c.name;
      if (!c.pass && !KNOWN.has(key)) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && KNOWN.has(key)) fixedNow.push(key);
    }
    assert.ok(n >= 100, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});

// ── SL2: the page's timers (public/coder.js LOCAL CRONS), its own code on a fake clock ──
function pageCron({ now = Date.now(), desk = null } = {}) {
  const from = PAGE.indexOf("  const LCRON = "), to = PAGE.indexOf("  // /resume (previous session) AFTER /clear");
  assert.ok(from > 0 && to > from);
  const clock = { t: now };
  const env = { S: { project: null, running: false }, LT: new Map(), LT_ENDING: new Map(), LT_SENDING: new Map(), sent: [], bg: [], notes: [], bgOk: true, desk };
  const fn = new Function("env", "Date0", `
    const S = env.S, LT = env.LT, LT_ENDING = env.LT_ENDING, LT_SENDING = env.LT_SENDING, LT_LOOKING = new Map(), GLOOPY = false, DESKTOP_LOCAL = env.desk;
    const Date = class extends globalThis.Date { constructor(...a) { if (a.length) super(...a); else super(Date0.t); } static now() { return Date0.t; } };
    const ltOn = (id) => !!(S.project && S.project.id === id);
    const localSend = (text, o) => env.sent.push({ text, ...o });
    const ltBgTurn = async (id, o) => { env.bg.push({ id, ...o }); return env.bgOk; };
    const note = (t) => env.notes.push(t);
    const esc = (s) => String(s); const draw = () => {};
    const setInterval = () => 1, clearInterval = () => {}, tellList = async (...a) => { (env.told = env.told || []).push(a); };
    ${PAGE.slice(from, to)}
    return { LCRON, lcNext, lcJitter, lcParse, lcSched, lcApply, lcTick, lcRows, lcStop, lcLoopOff, lcEscWake, lcWords, lcRestore, lcHold, chatTimerGroups };`);
  return { ...fn(env, clock), env, clock };
}

test("SL2 the page's timers: every minute, waits while busy, no catch-up, one-shot gone, 30-day final run, wake-up clamp, 50 at most", () => {
  const t0 = new Date(2026, 11, 21, 10, 0, 5).getTime();
  const P = pageCron({ now: t0 });
  P.env.S.project = { id: "c1", where: "local" };
  P.lcApply("c1", { cronAdds: [{ id: "11111111", cron: "* * * * *", prompt: "tick", recurring: true, expires: t0 + 30 * DAY }] }, "");
  const c = P.LCRON.get("c1").crons[0];
  // Every minute, jitter included: late by up to half the gap (30 s), the same each run.
  const late = c.fire - c.next;
  assert.ok(late >= 0 && late <= 30_000, "every-minute jitter " + late);
  P.clock.t = c.fire - 1; P.lcTick(); assert.equal(P.env.sent.length, 0, "not before its time");
  P.clock.t = c.fire; P.lcTick(); assert.equal(P.env.sent.length, 1, "at its time");
  const c2 = P.LCRON.get("c1").crons[0];
  assert.equal(c2.fire - c2.next, late, "the same delay each run");
  // Busy for ten minutes: one run when free, not ten.
  P.env.S.running = true; P.clock.t += 10 * MIN; P.lcTick(); assert.equal(P.env.sent.length, 1);
  P.env.S.running = false; P.lcTick(); P.lcTick(); assert.equal(P.env.sent.length, 2, "one run after the busy spell");
  // A wake-up asked for 5 s from now is held to at least a minute; one asked for 2 hours to at most an hour.
  P.lcApply("c1", { wakeup: { at: P.clock.t + 5000, prompt: "/loop x", reason: "r", started: P.clock.t } }, "/loop x");
  assert.equal(P.LCRON.get("c1").wake.at, P.clock.t + MIN);
  P.lcApply("c1", { wakeup: { at: P.clock.t + 2 * HOUR, prompt: "/loop x", reason: "r", started: P.clock.t } }, "/loop x");
  assert.equal(P.LCRON.get("c1").wake.at, P.clock.t + HOUR);
  assert.equal(P.lcEscWake("c1"), true); assert.equal(P.env.notes.at(-1), "Pending wakeup cancelled");
  // 30 days: one final run, then gone.
  P.LCRON.get("c1").crons[0].expires = P.clock.t + 1;
  P.clock.t = P.LCRON.get("c1").crons[0].fire; P.lcTick();
  assert.equal(P.env.sent.length, 3, "the final run");
  assert.equal(P.LCRON.has("c1"), false, "then gone");
  // 50 at most, whatever the turn sends.
  P.lcApply("c2", { cronAdds: Array.from({ length: 70 }, (_, k) => ({ id: (0xb0000000 + k).toString(16), cron: "* * * * *", prompt: "p", recurring: true })) }, "");
  assert.equal(P.LCRON.get("c2").crons.length, 50);
});

test("SL2 closing and reopening the app: a chat's cron_create jobs come back as Claude Code restores them on --resume (owner's call O1, 2026-12-21)", async () => {
  // (The desktop app's own file, desktop/session-crons.js, in a temp folder: the real store, as the app wires it.)
  const { makeSessionCrons } = createRequire(import.meta.url)("../desktop/session-crons.js");
  const top = mkdtempSync(join(tmpdir(), "sl2-keep-"));
  try {
    const store = makeSessionCrons({ file: join(top, "session-crons.json") });
    const desk = { cronsSave: async (o) => store.save(o.chat, o.jobs), cronsLoad: async () => store.load() };
    const tick = () => new Promise((ok) => setImmediate(ok));
    const t0 = new Date(2026, 11, 21, 10, 0, 5).getTime();
    const P = pageCron({ now: t0, desk });
    const later = new Date(t0 + 2 * HOUR), soon = new Date(t0 + 6 * MIN);
    P.lcApply("c1", { cronAdds: [
      { id: "aaaaaaa1", cron: "7 * * * *", prompt: "hourly", recurring: true, expires: t0 + 30 * DAY },
      { id: "aaaaaaa2", cron: later.getMinutes() + " " + later.getHours() + " " + later.getDate() + " " + (later.getMonth() + 1) + " *", prompt: "in two hours", recurring: false },
      { id: "aaaaaaa3", cron: soon.getMinutes() + " " + soon.getHours() + " " + soon.getDate() + " " + (soon.getMonth() + 1) + " *", prompt: "in six minutes", recurring: false },
      { id: "aaaaaaa4", cron: "9 * * * *", prompt: "durable", recurring: true, durable: true, expires: t0 + 30 * DAY },
      { id: "aaaaaaa5", cron: "11 * * * *", prompt: "nearly done", recurring: true, expires: t0 + HOUR },
    ], wakeup: { at: t0 + 10 * MIN, prompt: "/loop x", reason: "r", started: t0 } }, "");
    await tick();
    assert.deepEqual(Object.keys(store.load()), ["c1"]);
    assert.equal(store.load().c1.length, 5, "every cron_create job is kept on disk; the wake-up is not");
    // The app closes; it opens again three hours later.
    const t1 = t0 + 3 * HOUR;
    const Q = pageCron({ now: t1, desk });
    await tick(); await tick();
    const x = Q.LCRON.get("c1");
    assert.ok(x, "the chat's jobs are back");
    assert.deepEqual(x.crons.map((c) => c.id).sort(), ["aaaaaaa1", "aaaaaaa4"], "one-shots whose time passed and a recurring job past its end are dropped");
    assert.equal(x.wake, null, "a self-paced /loop's wake-up is not restored (Claude Code: rerun /loop)");
    for (const c of x.crons) { assert.ok(c.next > t1, "its next run is after the restart"); assert.equal(c.next, Q.lcNext(c.cron, t1)); }
    // No catch-up: nothing runs at once for the three hours missed.
    Q.env.S.project = { id: "c1", where: "local" };
    Q.lcTick(); assert.equal(Q.env.sent.length + Q.env.bg.length, 0);
    Q.clock.t = Math.min(...x.crons.map((c) => c.fire)); Q.lcTick();
    assert.equal(Q.env.sent.length, 1, "then on time");
    await tick();
    assert.deepEqual(store.load().c1.map((c) => c.id).sort(), ["aaaaaaa1", "aaaaaaa4"], "the file says what is left");
    // A one-shot still to come survives a restart too; once it runs, it is gone from the file.
    Q.lcApply("c2", { cronAdds: [{ id: "bbbbbbb1", cron: later.getMinutes() + " " + later.getHours() + " " + later.getDate() + " " + (later.getMonth() + 1) + " *", prompt: "once", recurring: false }] }, "");
    await tick();
    const R = pageCron({ now: Q.clock.t + MIN, desk });
    await tick(); await tick();
    assert.ok(R.LCRON.get("c2") && R.LCRON.get("c2").crons[0].id === "bbbbbbb1");
    R.clock.t = R.LCRON.get("c2").crons[0].fire; R.lcTick();
    await tick();
    assert.equal(store.load().c2, undefined, "a one-shot that ran is forgotten");
    // An app without the store (an older one): nothing is written or read, as before.
    const O = pageCron({ now: t1 });
    O.lcApply("c9", { cronAdds: [{ id: "ccccccc1", cron: "* * * * *", prompt: "p", recurring: true }] }, "");
    assert.equal(store.load().c9, undefined);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("SL2 jitter against Claude Code's docs: recurring late by up to half the gap (30 min at most), */5 15 s early; one-shots (SC7)", () => {
  const P = pageCron();
  const from = new Date(2026, 11, 22, 8, 0).getTime();
  const ids = Array.from({ length: 400 }, (_, k) => ((k * 2654435761) >>> 0).toString(16).padStart(8, "0"));
  const span = (cron, recurring) => { const next = P.lcNext(cron, from); const j = ids.map((id) => P.lcJitter({ id, cron, recurring }, next)); return [Math.min(...j), Math.max(...j)]; };
  const [a10, b10] = span("*/10 * * * *", true); assert.ok(a10 >= 0 && b10 <= 5 * MIN && b10 > 4 * MIN, "every 10 minutes: 0 to 5 minutes late");
  const [a30, b30] = span("*/30 * * * *", true); assert.ok(a30 >= 0 && b30 <= 15 * MIN && b30 > 13 * MIN, "every 30 minutes: 0 to 15 late");
  const [ah, bh] = span("0 * * * *", true); assert.ok(ah >= 0 && bh <= 30 * MIN && bh > 28 * MIN, "hourly: 0 to 30 late");
  const [ad, bd] = span("0 9 * * *", true); assert.ok(ad >= 0 && bd <= 30 * MIN, "daily: 0 to 30 late");
  assert.deepEqual(span("*/5 * * * *", true), [-15_000, -15_000], "*/5: 15 s early");
  // One-shots. Claude Code's docs: "scheduled on the hour or at 15, 30, or 45 minutes past can run up to 5 minutes early"
  // (SC7, fixed 2026-12-21: before, :00 and :30 up to 90 s and :15 and :45 never).
  for (const m of ["0", "15", "30", "45"]) {
    const [a, b] = span(m + " 9 * * *", false);
    assert.ok(a >= -5 * MIN && a < -4.5 * MIN && b <= 0, ":" + m.padStart(2, "0") + " one-shot: up to 5 minutes early " + a + " " + b);
    const next = nextCron(m + " 9 * * *", from), j = ids.map((id) => jitterMs(id, m + " 9 * * *", next, false));
    assert.ok(Math.min(...j) >= -5 * MIN && Math.min(...j) < -4.5 * MIN, "the runner's the same at :" + m);
  }
  assert.deepEqual(span("3 9 * * *", false), [0, 0], "any other minute: on time (docs agree)");
});

test("SL2 a cron step over 59 minutes or 23 hours is named by what it runs at (SC2, fixed 2026-12-21)", () => {
  // */90 runs at :00 every hour; 0 */30 * * * runs at midnight every day. Claude Code fixed naming these "every 90 minutes".
  assert.equal(cronWords("*/90 * * * *"), "every hour at :00");
  assert.equal(cronWords("0 */30 * * *"), "every day at 00:00 UTC");
  assert.equal(cronWords("*/45 * * * *"), "cron “*/45 * * * *” (UTC)", "runs at :00 and :45, not every 45 minutes");
  assert.equal(cronWords("*/15 * * * *"), "every 15 minutes");
  assert.equal(cronWords("0 */6 * * *"), "every 6 hours at :00");
  assert.equal(cronWords("0 */5 * * *"), "cron “0 */5 * * *” (UTC)", "runs at 0, 5, 10, 15, 20, then 0: not every 5 hours");
  const PW = pageCron();
  assert.equal(PW.lcWords({ cron: "*/90 * * * *" }), "every hour at :00");
  assert.equal(PW.lcWords({ cron: "*/45 * * * *" }), "cron “*/45 * * * *”");
  const t = Date.UTC(2026, 11, 21, 10, 7);
  assert.equal(nextCron("*/90 * * * *", t) - t, 53 * MIN, "it really runs at the next :00");
  const P = pageCron({ now: t });
  assert.equal(P.lcNext("*/90 * * * *", t), nextCron("*/90 * * * *", t, Intl.DateTimeFormat().resolvedOptions().timeZone), "the page fires it at the same :00");
});

// ── SL3: the Schedule page's tasks (desktop/scheduled.js) ──
function page3(opts = {}) {
  const top = mkdtempSync(join(tmpdir(), "sl3-"));
  const runs = [], notes = [];
  const clock = { t: opts.now || new Date(2026, 11, 21, 10, 0, 30).getTime() };
  const s = D.makeScheduled({ dataFile: join(top, "data.json"), home: top, deliver: (r) => { runs.push(r); return opts.take !== false; }, notify: (a, b) => notes.push(a + ": " + b), isTrusted: () => true, now: opts.real ? undefined : () => clock.t, isGit: () => false });
  return { s, runs, notes, clock, top, done: () => { s.stop(); rmSync(top, { recursive: true, force: true }); } };
}
/** A task name whose fixed delay is under `ms` (the delay comes from the name). */
const quickName = (ms, base = "quick") => { for (let k = 0; k < 100000; k++) if (D.jitterMs(base + "-" + k) < ms) return base + "-" + k; return base; };

test("SL3 a real run after a short real wait: a one-time task due in 2 s starts at the next whole second's check, once", async () => {
  const P = page3({ real: true });
  try {
    const name = quickName(400);
    const r = P.s.create({ name, prompt: "Say hello.", folder: P.top, schedule: { kind: "once", at: Date.now() + 2000 }, byCoder: true });
    assert.ok(r.ok, JSON.stringify(r));
    P.s.start(1000);
    await new Promise((ok) => setTimeout(ok, 1200));
    assert.equal(P.runs.length, 0, "not before its time");
    await new Promise((ok) => setTimeout(ok, 2600));
    assert.equal(P.runs.length, 1, "it ran");
    const run = P.runs[0];
    assert.equal(run.prompt, "Say hello.");
    assert.equal(run.folder, P.top);
    assert.equal(run.mode, "default", "Manual unless set");
    assert.equal(run.catchUp, false);
    const t = P.s.get(name);
    assert.equal(t.enabled, false, "a one-time task turns itself off");
    assert.equal(t.nextRunAt, null);
    await new Promise((ok) => setTimeout(ok, 1100));
    assert.equal(P.runs.length, 1, "once");
  } finally { P.done(); }
});

test("SL3 the form's once-an-hour limit; a chat's task isn't held to it; names, Sunday 0, five fields", () => {
  const chk = (cron, fromForm) => D.checkSchedule({ kind: "custom", cron }, { fromForm });
  assert.match(chk("*/30 * * * *", true).error, /at most once an hour/);
  assert.match(chk("0,30 9 * * *", true).error, /at most once an hour/, "two runs 30 minutes apart once a day");
  assert.equal(chk("0 * * * *", true).schedule.cron, "0 * * * *");
  assert.equal(chk("* * * * *", false).schedule.cron, "* * * * *", "a chat: every minute");
  assert.match(chk("0 9 * * 7", false).error, /Sunday is 0, not 7/);
  assert.match(chk("0 9 * * MON", false).error, /numbers/);
  assert.match(chk("0 9 * *", false).error, /five fields/);
  assert.match(D.checkSchedule({ kind: "once", at: Date.now() - 1 }).error, /future/);
  assert.match(D.checkSchedule({ kind: "weekly", time: "09:00", day: 7 }).error, /Choose a day/);
  // The fixed delay: the same for a name every time, under 5 minutes ("a small delay of a few minutes").
  const js = Array.from({ length: 500 }, (_, k) => D.jitterMs("task-" + k));
  assert.ok(Math.max(...js) < 5 * MIN && Math.min(...js) >= 0);
  assert.equal(D.jitterMs("daily-review"), D.jitterMs("daily-review"));
});

test("SL3 the app closed or the computer asleep: one catch-up run for the latest missed time within 7 days, with a notification; older ones noted as skipped", () => {
  const P = page3();
  try {
    const name = "hourly-check";
    assert.ok(P.s.create({ name, prompt: "Check.", folder: P.top, schedule: { kind: "custom", cron: "5 * * * *" } }).ok);
    const j = D.jitterMs(name);
    // Closed for 3 days, then opened (start's first check is a wake check).
    P.clock.t += 3 * DAY; P.s.tick({ wake: true });
    assert.equal(P.runs.length, 1, "exactly one catch-up run");
    assert.equal(P.runs[0].catchUp, true);
    assert.ok(P.clock.t - (P.runs[0].scheduledFor + j) < HOUR, "for the most recently missed time");
    assert.equal(P.notes.length, 1); assert.match(P.notes[0], /^Catch-up run started: “hourly-check” missed its run/);
    const h = P.s.get(name).history;
    assert.equal(h.filter((x) => x.status === "skipped" && x.why === D.SKIP_WHY.asleep).length, 20, "older missed runs noted (the last 20)");
    // A one-time task whose time passed more than 7 days ago: not run, noted.
    const Q = page3();
    assert.ok(Q.s.create({ name: "old-once", prompt: "x", folder: Q.top, schedule: { kind: "once", at: Q.clock.t + MIN }, byCoder: true }).ok);
    Q.clock.t += 8 * DAY; Q.s.tick({ wake: true });
    assert.equal(Q.runs.length, 0);
    assert.equal(Q.s.get("old-once").history[0].why, D.SKIP_WHY.asleep);
    Q.done();
  } finally { P.done(); }
});

test("SL3 a run still going is skipped; at most 3 runs at once; pause and resume catch nothing up; the window not ready", () => {
  const P = page3();
  try {
    for (const n of ["a1", "a2", "a3", "a4"]) assert.ok(P.s.create({ name: n, prompt: n, folder: P.top, schedule: { kind: "custom", cron: "* * * * *" }, byCoder: true }).ok);
    P.clock.t += 6 * MIN; P.s.tick();
    assert.equal(P.runs.length, 3, "3 at once");
    const full = P.s.list().find((t) => t.history[0] && t.history[0].why === D.SKIP_WHY.full);
    assert.ok(full, "the 4th: other scheduled tasks were already running");
    P.clock.t += MIN; P.s.tick();
    assert.ok(P.s.get("a1").history.some((x) => x.why === D.SKIP_WHY.busy), "the previous run was still in progress");
    // Pause for a day, resume: nothing caught up, the next run is after now.
    const n = P.runs.length;
    P.s.setEnabled("a1", false); P.clock.t += DAY; P.s.tick({ wake: true }); P.s.setEnabled("a1", true);
    assert.ok(P.s.get("a1").nextRunAt > P.clock.t);
    assert.equal(P.runs.filter((r) => r.name === "a1").length, P.runs.slice(0, n).filter((r) => r.name === "a1").length, "nothing for the paused day");
  } finally { P.done(); }
  const Q = page3({ take: false });
  try {
    assert.ok(Q.s.create({ name: "once-closed", prompt: "x", folder: Q.top, schedule: { kind: "once", at: Q.clock.t + MIN }, byCoder: true }).ok);
    Q.clock.t += 10 * MIN; Q.s.tick();
    const t = Q.s.get("once-closed");
    assert.equal(t.enabled, true, "a one-time run the window could not take stays on, tried again");
    assert.equal(t.history[0].why, D.SKIP_WHY.page);
  } finally { Q.done(); }
});

test("SL3 delete keeps the task's SKILL.md folder; the prompt is read from SKILL.md at each run; no cap on how many tasks", () => {
  const P = page3();
  try {
    assert.ok(P.s.create({ name: "edit-me", prompt: "Old.", folder: P.top, schedule: { kind: "manual" } }).ok);
    const f = join(P.top, ".coder", "scheduled-tasks", "edit-me", "SKILL.md");
    writeFileSync(f, readFileSync(f, "utf8").replace(/Old\.\n$/, "New from disk.\n"));
    P.s.runNow("edit-me");
    assert.equal(P.runs.at(-1).prompt, "New from disk.");
    const r = P.s.remove("edit-me");
    assert.ok(r.ok && existsSync(f), "the folder stays");
    let made = 0;
    for (let k = 0; k < 250; k++) if (P.s.create({ name: "t" + k, prompt: "p", folder: P.top, schedule: { kind: "manual" } }).ok) made++;
    assert.equal(made, 250, "no cap (Claude Code's docs name none)");
  } finally { P.done(); }
});

// ── SL4: time zones and daylight saving, in a child process at TZ=America/New_York ──
test("SL4 daylight saving: the runner, the page and the Schedule page on the spring-forward and fall-back days (SC8, fixed 2026-12-21)", { skip: process.platform === "win32" ? "TZ is not honoured the same way on Windows" : false }, () => {
  const code = `
    import { createRequire } from "node:module";
    import { readFileSync } from "node:fs";
    const S = await import(${JSON.stringify(join(HERE, "..", "container", "coder-schedule.mjs"))});
    const D = createRequire(import.meta.url)(${JSON.stringify(join(HERE, "..", "desktop", "scheduled.js"))});
    const PAGE = readFileSync(${JSON.stringify(join(HERE, "..", "public", "coder.js"))}, "utf8");
    const from = PAGE.indexOf("  // (A 5-field cron, as coder-schedule.mjs parseCron reads it"), to = PAGE.indexOf("  function lcJitter(");
    const P = new Function(PAGE.slice(from, to) + "; return { lcNext };")();
    const iso = (t) => t === null ? null : new Date(t).toISOString();
    const out = {};
    const spring = Date.UTC(2026, 2, 7, 12);
    out.runner = iso(S.nextCron("30 2 * * *", spring, "America/New_York"));
    out.page = iso(P.lcNext("30 2 * * *", spring));
    out.desktop = iso(D.nextCron("30 2 * * *", spring));
    // (After that run: the next is the following day's 02:30, once; every time in the gap gives the one minute after it.)
    out.after = [S.nextCron("30 2 * * *", Date.parse(out.runner), "America/New_York"), P.lcNext("30 2 * * *", Date.parse(out.page)), D.nextCron("30 2 * * *", Date.parse(out.desktop))].map(iso);
    out.gapAll = [iso(S.nextCron("*/15 2 * * *", spring, "America/New_York")), iso(S.nextCron("*/15 2 * * *", Date.UTC(2026, 2, 8, 7), "America/New_York")), iso(D.nextCron("*/15 2 * * *", Date.UTC(2026, 2, 8, 7))), iso(P.lcNext("*/15 2 * * *", Date.UTC(2026, 2, 8, 7)))];
    out.told = S.iso(S.nextCron("30 2 * * *", spring, "America/New_York"), "America/New_York");
    const fall = Date.UTC(2026, 10, 1, 4, 50); const seq = (f) => { let t = fall; const a = []; for (let i = 0; i < 3; i++) { t = f(t); a.push(iso(t)); } return a; };
    out.fallRunner = seq((t) => S.nextCron("30 * * * *", t, "America/New_York"));
    out.fallPage = seq((t) => P.lcNext("30 * * * *", t));
    out.fallDesktop = seq((t) => D.nextCron("30 * * * *", t));
    console.log(JSON.stringify(out));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, TZ: "America/New_York" }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  // 2:30 does not exist on 2026-03-08 in New York. One answer since 2026-12-21 (SC8): once, at 03:00 EDT, the first minute
  // after the jump (before: the chat was told 01:30, the page fired at 03:30 and the Schedule page skipped the day).
  for (const k of ["runner", "page", "desktop"]) assert.equal(o[k], "2026-03-08T07:00:00.000Z", k);
  assert.equal(o.told, "2026-03-08 03:00 America/New_York");
  assert.deepEqual(o.after, Array(3).fill("2026-03-09T06:30:00.000Z"), "then the next day's 02:30, once");
  assert.deepEqual(o.gapAll, ["2026-03-08T07:00:00.000Z", "2026-03-09T06:00:00.000Z", "2026-03-09T06:00:00.000Z", "2026-03-09T06:00:00.000Z"], "four times in the gap: one run at 03:00, then the next day's 02:00");
  // Fall back (01:00-01:59 twice): every one runs :30 once in the repeated hour, never twice (Claude Code fixed double runs).
  for (const k of ["fallRunner", "fallPage", "fallDesktop"]) assert.deepEqual(o[k], ["2026-11-01T05:30:00.000Z", "2026-11-01T07:30:00.000Z", "2026-11-01T08:30:00.000Z"], k);
});

test("SL2 a chat from before chats were kept on the computer (2026-12-24): its timed prompts are switched off as they fire, never erased, said once, shown off on the Schedule page, and Stop there removes one", async () => {
  const { makeSessionCrons } = createRequire(import.meta.url)("../desktop/session-crons.js"), top = mkdtempSync(join(tmpdir(), "sl2-held-")), tick = () => new Promise((ok) => setImmediate(ok));
  try {
    const store = makeSessionCrons({ file: join(top, "s.json") }), desk = { cronsSave: async (o) => store.save(o.chat, o.jobs), cronsLoad: async () => store.load() }, t0 = new Date(2026, 11, 21, 10, 0, 5).getTime();
    const P = pageCron({ now: t0, desk }), soon = new Date(t0 + 6 * MIN);
    P.lcApply("local-old00001", { cronAdds: [{ id: "aaaaaaa1", cron: "7 * * * *", prompt: "hourly", recurring: true, expires: t0 + DAY }, { id: "aaaaaaa2", cron: soon.getMinutes() + " 10 21 12 *", prompt: "one time", recurring: false }] }, "");
    // It fires, its chat turns out to be one from before (ltBgTurn), and the prompt is put back and switched off.
    P.env.bgOk = false; P.clock.t = t0 + 7 * MIN; P.lcTick(); assert.equal(P.env.bg.length, 1); await tick(); P.lcHold("local-old00001"); await tick(); await tick();
    assert.equal(P.env.told.length, 1); assert.equal(P.env.told[0][2].length, 2); assert.match(P.env.told[0][2].join("|"), /one time/);
    // Forty days later, past every one's time: all still there, nothing runs, nothing is said again.
    const Q = pageCron({ now: t0 + 40 * DAY, desk }); await tick(); await tick();
    assert.deepEqual(Q.LCRON.get("local-old00001").crons.map((c) => c.id).sort(), ["aaaaaaa1", "aaaaaaa2"]); Q.lcTick(); assert.equal(Q.env.bg.length, 0); assert.equal(Q.env.told, undefined);
    const g = Q.chatTimerGroups([], [], Q.clock.t); assert.equal(g[0].title, "A chat from an earlier version"); assert.ok(g[0].rows.every((r) => / · off$/.test(r.when) && !/next/.test(r.when)));
    Q.lcStop("local-old00001", { sched: "cron", cronId: "aaaaaaa1" }, true); await tick(); assert.deepEqual(store.load()["local-old00001"].map((c) => c.id), ["aaaaaaa2"]);
  } finally { rmSync(top, { recursive: true, force: true }); }
});
