// GLOOPY'S SCHEDULES, KEPT AND RUN BY CODER'S WORKER (owner, 2026-11-09: "Ok go"; Grok Bot's routines, dots' recurring
// tasks and its waking up to continue). Gloopy asks with its `schedule` tool; the owner approves each new one on a card
// (each run uses Grok); the Worker keeps them here and, every minute, starts the ones that are due: a message for Gloopy
// in its chat, as if sent by the owner's app (container/gloopy-schedule.mjs has the times).
//
// Kept per person (coder/<uid>/gloopy/schedules.json: { items, day, runs }), with one small record per person under
// coder/gloopy-due/ that says when their next run is, so the every-minute check reads only those.
//
// Limits, so a schedule never runs up a bill: at most SCHEDULES_MAX schedules a Mate, and RUNS_PER_HOUR runs an hour and RUNS_PER_DAY a day per person; a
// run that cannot start (Gloopy busy with another message, or its computer not starting) is tried again each minute for
// LATE_MS, then skipped (said in the chat).
//
// PAUSE, EDIT, RUN NOW AND A HISTORY (the audit, owner 2026-11-10: "do all of that"; Grok Bot's routines can be paused,
// edited and run once to try them, and show their past runs): one schedule can be paused (it does not run until it goes
// again, from then on), or all of Gloopy's background work (schedules, wake-ups and webhook calls; what came due
// meanwhile is skipped and said once when it goes again); a schedule's words or times can be changed; and the last
// LOG_MAX runs of each (ran, skipped and why, tried) are kept.

import { cleanSchedule, shownSchedule, nextRun, whenWords, whenLocal, SCHEDULES_MAX, SCHEDULES_SHOWN, RUNS_PER_HOUR, RUNS_PER_DAY, WAKEUPS_MAX } from "../container/gloopy-schedule.mjs";
export { LOG_MAX } from "../container/gloopy-schedule.mjs";
import { updateJson, readJson } from "./coder-store.mjs";
import { visible, countFail, pausedLine } from "../container/mate-core.mjs";
import { WATCH_ID } from "../container/gloopy-watch.mjs";
import { LOG_MAX, LOG_ALL_MAX } from "../container/gloopy-schedule.mjs";
import { cleanPermissions } from "../container/gloopy-permissions.mjs";
import { cleanAl, tellAlert } from "./alert-tell.mjs";
import { eventText, howOf, HOOK_QUEUE_MAX, HOOK_TEXT_MAX } from "./gloopy-webhooks.mjs";

import { GLOOPY_ID, GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";

/** Gloopy's first chat; a schedule set in another one carries `chat` and runs there (2026-12-24). */
export const GLOOPY_CHAT = GLOOPY_ID;
/** The marks of runs being started: coder/gloopy-runs/<uid>/<schedule>-<its time>.json. One is made once, so a run can't start twice. */
export const RUNS_PREFIX = "coder/gloopy-runs/";
/** While there is no computer for it (the host off, or all in use), a run waits this long; past WEEK_MS it is let go. */
const NO_COMPUTER_MS = 24 * 60 * 60 * 1000, WEEK_MS = 7 * NO_COMPUTER_MS, CLAIM_MS = 10 * 60 * 1000;
export const DUE_PREFIX = "coder/gloopy-due/";
/** A run that has not started this long after its time is skipped. */
export const LATE_MS = 30 * 60 * 1000;
const MAX_EVENTS = 4000;

export const schedulesKey = (uid) => ["coder", uid, "gloopy", "schedules.json"].join("/");
const dueKey = (uid) => DUE_PREFIX + uid + ".json";
const chatKey = (uid, file, chat = GLOOPY_CHAT) => ["coder", uid, chat, file].join("/");
export const chatOf = (x) => (x && GLOOPY_CHAT_ID.test(String(x.chat || "")) ? x.chat : GLOOPY_CHAT);
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}
const putJson = (bucket, key, v) => bucket.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });

/** A person's schedules, each checked again: { items: [{ id, ...schedule, next, last, runs, at }], day, runs }. To change them: changeSchedules. */
export const readSchedules = async (bucket, uid) => schedulesOf(await getJson(bucket, schedulesKey(uid), null));
function schedulesOf(d) {
  const plain = (t, max) => [...visible(String(t == null ? "" : t).replace(/\s+/g, " ")).trim()].slice(0, max).join("");
  const items = (d && Array.isArray(d.items) ? d.items : []).map((x) => {
    const s = cleanSchedule(x);
    // A webhook call waiting while Gloopy was busy (2026-11-09) is a one-time item carrying what the call brought.
    const ev = Number.isFinite(s && s.once) && x.event && typeof x.event === "object" && typeof x.event.data === "string" ? { event: { hook: String(x.event.hook || "").slice(0, 30), data: x.event.data.slice(0, HOOK_TEXT_MAX + 2000), at: Number(x.event.at) || 0, ...(typeof x.event.task === "string" && x.event.task ? { task: x.event.task.slice(0, 7000) } : {}), ...(cleanAl(x.event.al) ? { al: cleanAl(x.event.al) } : {}) } } : {};
    return s && typeof x.id === "string" && /^s[a-z0-9]{4,20}$/.test(x.id) ? { id: x.id, ...s, next: Number.isFinite(x.next) ? x.next : null, last: Number(x.last) || 0, runs: Number(x.runs) || 0, at: Number(x.at) || 0, ...(chatOf(x) !== GLOOPY_CHAT ? { chat: x.chat } : {}), ...(x.self === true && Number.isFinite(s.once) ? { self: true } : {}), ...(x.paused === true && !ev.event ? { paused: true } : {}), ...(Number(x.held) > 0 ? { held: Number(x.held) } : {}), ...(Number(x.since) > 0 ? { since: Number(x.since) } : {}), ...(Number(x.fails) > 0 ? { fails: Math.floor(Number(x.fails)) } : {}), ...(Number(x.countFrom) > 0 ? { countFrom: Number(x.countFrom) } : {}), ...(x.paused === true && typeof x.failed === "string" && x.failed ? { failed: plain(x.failed, 400) } : {}), ...ev } : null;
  }).filter((x) => x && x.next !== null); // (All of them: a limit is for making one, never a reason to lose one that is there.)
  const log = (d && Array.isArray(d.log) ? d.log : []).filter((e) => e && Number.isFinite(e.at) && ["ran", "skipped", "test"].includes(e.result)).map((e) => ({ at: e.at, id: plain(e.id, 30), name: plain(e.name, 60), kind: ["schedule", "wake", "event"].includes(e.kind) ? e.kind : "schedule", result: e.result, ...(e.result === "test" && e.page === true ? { page: true } : {}), ...(OUTCOMES.includes(e.outcome) ? { outcome: e.outcome } : {}), ...(e.why ? { why: plain(e.why, 200) } : {}), ...(e.once === true ? { once: true, chat: chatOf(e) } : {}) })).slice(-LOG_ALL_MAX);
  return { items, day: d && typeof d.day === "string" ? d.day : "", runs: d && Number.isInteger(d.runs) ? d.runs : 0, ...(d && d.paused === true ? { paused: true, pausedAt: Number(d.pausedAt) || 0 } : {}), log, began: (d && Array.isArray(d.began) ? d.began : []).filter(Number.isFinite).slice(-RUNS_PER_HOUR) };
}

/** Kept, with the person's record of when their next run is (none when they have no schedules left). */
const stored = (data) => ({ items: data.items, day: data.day, runs: data.runs, ...(data.paused ? { paused: true, pausedAt: data.pausedAt || 0 } : {}), log: Array.isArray(data.log) ? data.log.slice(-LOG_ALL_MAX) : [], began: (Array.isArray(data.began) ? data.began : []).slice(-RUNS_PER_HOUR) });
/** Written whole, over whatever is there. Everything in the app changes them with changeSchedules instead. */
export async function writeSchedules(bucket, uid, email, data) {
  await putJson(bucket, schedulesKey(uid), stored(data));
  await noteDue(bucket, uid, email);
}
/** The person's record of when their next run is, from the schedules as they are kept now. (One changed meanwhile is read again, so an older list never has the last word.) */
async function noteDue(bucket, uid, email) {
  for (let i = 0, was = await readJson(bucket, schedulesKey(uid), null); i < 5; i++) {
    const data = schedulesOf(was.value);
    // Nothing is due while Gloopy's background work is paused, nor a schedule that is paused.
    const next = data.paused ? null : data.items.reduce((m, s) => (!s.paused && Number.isFinite(s.next) && (m === null || s.next < m) ? s.next : m), null);
    if (next === null) await bucket.delete(dueKey(uid));
    else await putJson(bucket, dueKey(uid), { uid, email: String(email || ""), next });
    const now = await readJson(bucket, schedulesKey(uid), null);
    if (now.etag === was.etag) return;
    was = now;
  }
}
/**
 * CHANGED IN ONE CONDITIONAL WRITE (2026-12-25): `fn(data)` changes the schedules as they are at that moment, and may be asked again
 * when somebody else changed them first (two tabs, a webhook's call, a run ending); false: nothing is written. What it throws is
 * thrown here, with nothing written. Answers { data, out }: the schedules after it, and what `fn` answered.
 */
export async function changeSchedules(bucket, uid, email, fn) {
  let data = null, out;
  const r = await updateJson(bucket, schedulesKey(uid), async (d) => { data = schedulesOf(d); out = await fn(data); return out === false ? undefined : stored(data); }, { tries: 12 });
  if (r.wrote) await noteDue(bucket, uid, email);
  return { data, out };
}

/** The schedules as Gloopy is told of them with each message (and as the page may show them). */
/** The schedules themselves (not webhook calls waiting their turn). */
const own = (data) => data.items.filter((x) => !x.event);
/** One Mate's. */
const ofMate = (data, chat) => own(data).filter((x) => chatOf(x) === chatOf({ chat }));

/** `chat`: the Mate they are told to. Its own come first and all of them; other Mates' are marked, as many as fit in SCHEDULES_SHOWN. */
export function schedulesForTurn(data, chat = "") {
  const mine = chat ? ofMate(data, chat) : own(data), rest = chat ? own(data).filter((x) => !mine.includes(x)).slice(0, Math.max(0, SCHEDULES_SHOWN - mine.length)) : [];
  // (Its own with their whole task, so it can change a part of one; of another Mate's, the start.)
  return [...mine, ...rest].map((s) => ({ ...shownSchedule(s), ...(rest.includes(s) ? { other: true, task: s.task.length > 600 ? s.task.slice(0, 600) + "…" : s.task } : {}) }));
}

/** What a run is, for the history: a schedule, a wake-up Gloopy set itself, or a webhook's call. */
const kindOf = (it) => (it.event ? "event" : Number.isFinite(it.once) && it.self ? "wake" : "schedule");
/**
 * A run kept in the history (the last LOG_MAX of that schedule): { at, id, name, kind, result: ran | skipped | test, why?, outcome? }; a
 * run that started gets its outcome when its job ends (endRun). One for a single time says so and whose it was: it is gone from the list then.
 */
export function logRun(data, it, result, why = "", now = Date.now(), page = false) {
  data.log = [...(Array.isArray(data.log) ? data.log : []), { at: now, id: String(it.event ? it.event.hook || it.id : it.id), name: it.name, kind: kindOf(it), result, ...(page ? { page: true } : {}), ...(Number.isFinite(it.once) && !it.event ? { once: true, chat: chatOf(it) } : {}), ...(why ? { why: String(why).slice(0, 200) } : {}) }];
  // (Counted apart from the history, which keeps only the last few of each one: runs of the last hour never drop out of the count.)
  if (result === "ran") data.began = [...(Array.isArray(data.began) ? data.began : []), now].slice(-RUNS_PER_HOUR);
  const id = data.log.at(-1).id, over = data.log.filter((e) => e.id === id).length - LOG_MAX;
  if (over > 0) { let n = 0; data.log = data.log.filter((e) => e.id !== id || ++n > over); }
  data.log = data.log.slice(-LOG_ALL_MAX);
}

/** How a run went, in the history. */
export const OUTCOMES = Object.freeze(["succeeded", "failed", "waiting"]);
/**
 * HOW A RUN WENT (the docs, 2026-11-10; Grok Bot's run history shows each run as Running, Succeeded or Failed, a failed
 * one with its reason): the latest run of `id` still going (no outcome, or waiting for the owner's answer on its card)
 * gets one. Only the history changes. Answers whether there was such a run.
 */
export const endRun = async (bucket, uid, id, outcome, why = "") => (await endRunCounted(bucket, uid, id, outcome, why)).there;
/**
 * THE SAME, AND ITS TASK'S FAILURES IN A ROW COUNTED (2026-12-27), in the one write: a repeating task that failed FAILS_MAX times is paused as by
 * its switch, with the line that says why kept on it (`failed`). `count`: { verdict (mate-core.mjs runVerdict), at: when the run started, test:
 * the person's Run now, known, tidy: hides what must not be said }. One run counts once (its place in the history), and one from before the task
 * was changed or turned on doesn't. Answers { there, paused: { id, name, line } | null }: `paused` to the one that paused it, only.
 */
export async function endRunCounted(bucket, uid, id, outcome, why = "", count = null, now = Date.now()) {
  if (typeof id !== "string" || !id || !OUTCOMES.includes(outcome)) return { there: false, paused: null };
  let there = false, paused = null, email = "";
  await updateJson(bucket, schedulesKey(uid), (d) => {
    const data = schedulesOf(d), log = data.log, i = log.findLastIndex((e) => e.id === id && (e.result === "ran" || e.result === "test") && (!e.outcome || e.outcome === "waiting"));
    there = i >= 0; paused = null;
    if (!there) return undefined;
    const { why: _old, ...rest } = log[i];
    log[i] = { ...rest, outcome, ...(why ? { why: String(why).slice(0, 200) } : {}) };
    const it = count && count.verdict ? own(data).find((x) => x.id === id && x.every) : null;
    const n = it && !it.paused && (Number(count.at) || now) >= (it.countFrom || 0) ? countFail(it, count.verdict, { test: count.test === true }) : null;
    if (n) { if (n.fails) it.fails = n.fails; else delete it.fails; }
    if (n && n.pause) {
      const line = pausedLine(it.name, count.verdict, { known: count.known !== false });
      setPaused(data, id, true, now); it.failed = typeof count.tidy === "function" ? count.tidy(line) : line;
      paused = { id, name: it.name, line: it.failed };
    }
    return stored(data);
  }, { tries: 12 });
  // (Its next run is off the clock now. The clock's own record has the person's address when it isn't given.)
  if (paused) { email = count.email || String((await getJson(bucket, dueKey(uid), {})).email || ""); await noteDue(bucket, uid, email); }
  return { there, paused };
}
/** Counted from here on: turned on again, or changed. */
const freshCount = (it, now) => { delete it.fails; delete it.failed; it.countFrom = now; };

/**
 * ONE SCHEDULE PAUSED, OR GOING AGAIN: paused, it does not run; going again, its next run is the next one from now (a
 * one-time run whose time passed meanwhile is over, kept in the history). Answers it, or null when there is no such one.
 */
export function setPaused(data, id, paused, now = Date.now()) {
  const it = own(data).find((x) => x.id === id);
  if (!it) return null;
  if (paused) { it.paused = true; return it; }
  if (!it.paused) return it; // (on already, as another device turned it on: a run that waits its turn stays)
  delete it.paused; freshCount(it, now); it.since = now; // (`since`: when it runs has been this from then on, so the week's past days show only what was planned)
  if (!(it.next > now)) {
    const n = Number.isFinite(it.once) ? null : nextRun(it, now);
    if (n === null) { data.items = data.items.filter((x) => x !== it); logRun(data, it, "skipped", "its time passed while it was paused", now); return { ...it, gone: true }; }
    it.next = n; delete it.held;
  }
  return it;
}

/**
 * ALL OF GLOOPY'S BACKGROUND WORK PAUSED, OR GOING AGAIN: paused, no schedule, wake-up or webhook call runs (the owner can
 * still talk to Gloopy). Going again, what came due meanwhile is skipped (one-time runs end; repeating ones go on from
 * now), each kept in the history. Answers the names of what was skipped.
 */
export function pauseAll(data, paused, now = Date.now()) {
  if (paused) { if (!data.paused) { data.paused = true; data.pausedAt = now; } return []; }
  if (!data.paused) return [];
  delete data.paused; delete data.pausedAt;
  for (const it of data.items) if (!it.event) it.since = now;
  return passOver(data, "Mate was paused", now);
}
/** What came due meanwhile is not run late: said in the history, and each goes on from its next time after `now`. Answers their names. */
function passOver(data, why, now) {
  const skipped = [];
  for (const it of [...data.items]) {
    if (it.paused || it.next > now) continue;
    skipped.push(it.name);
    logRun(data, it, "skipped", why, now);
    const n = Number.isFinite(it.once) ? null : nextRun(it, now);
    if (n === null) data.items = data.items.filter((x) => x !== it); else { it.next = n; delete it.held; } // (`held`: the run it waited with is over)
  }
  return skipped;
}
/** A blocked account is about to be opened again (admin-door.mjs): what came due while it was blocked does not all start at once. */
export async function skipMissed(bucket, uid, now = Date.now(), why = "The account was blocked") {
  const rec = await getJson(bucket, dueKey(uid), null);
  if (!rec || !(Number(rec.next) <= now)) return 0;
  const { out } = await changeSchedules(bucket, uid, rec.email, (d) => (d.paused ? false : passOver(d, why, now)));
  return Array.isArray(out) ? out.length : 0;
}
/** Each schedule paused as by its own switch (somebody is back in a team they had left, team-back.mjs), and what waited to run then is over. */
export async function pauseEach(bucket, uid, email, now = Date.now()) {
  await changeSchedules(bucket, uid, email, (d) => {
    if (!d.items.length) return false;
    for (const it of d.items.filter((x) => x.event)) logRun(d, it, "skipped", "You had left the team", now);
    d.items = own(d); for (const it of d.items) it.paused = true;
    return true;
  });
}

/**
 * A SCHEDULE CHANGED (its name, its task, or when it runs: `spec`, a whole new time checked by checkSchedule), kept with
 * its id, its runs and whether it is paused; its next run from now when its time changed. Answers it, or throws with what is wrong.
 */
export function editSchedule(data, id, { name = "", task = "", spec = null } = {}, now = Date.now()) {
  const it = own(data).find((x) => x.id === id);
  if (!it) throw new Error("No schedule has that id.");
  const merged = cleanSchedule({ ...(spec && typeof spec === "object" ? spec : it), name: name || it.name, task: task || it.task });
  if (!merged) throw new Error("that schedule could not be read");
  // (Only its words: the run that comes, or waits its turn, stays. 2026-12-31.)
  const next = spec || !Number.isFinite(it.next) ? nextRun(merged, now) : it.next;
  if (next === null) throw new Error("that schedule's time has passed");
  for (const k of ["name", "task", "tz", "once", "every", "hours", "anchor", "time", "days", "day", "until"]) delete it[k];
  freshCount(it, now);
  Object.assign(it, merged, { next }); if (spec) { it.since = now; delete it.held; }
  if (!Number.isFinite(merged.once)) delete it.self;
  return it;
}

/** What Gloopy is sent for a run the owner started to try a schedule ("Run now"): as a run of it, said to be a try. `page`: started with a button on one of its pages. */
export function testText(s, now = Date.now(), page = false) {
  if (page) return "(“" + s.name + "”, " + whenWords(s) + ": the owner started it now with a button on your page. Do its task now. It is " + whenLocal(now, s.tz) + " now in " + s.tz + ".)\n\n" + s.task;
  return "(Test run of “" + s.name + "”, " + whenWords(s) + ": the owner started it now to try it. Do its task as it would run then. It is " + whenLocal(now, s.tz) + " now in " + s.tz + ".)\n\n" + s.task;
}

/** A new schedule, approved by the owner, for the Mate of `chat`: kept with its first run; refused past SCHEDULES_MAX. Answers it, or throws. */
export function addSchedule(data, spec, now = Date.now(), chat = "") {
  const s = cleanSchedule(spec);
  if (!s) throw new Error("that schedule could not be read");
  if (ofMate(data, chat).length >= SCHEDULES_MAX) throw new Error("Mate has " + SCHEDULES_MAX + " schedules already. Delete one first.");
  const next = nextRun(s, now);
  if (next === null) throw new Error("that schedule's time has passed");
  const item = { id: "s" + crypto.randomUUID().replace(/-/g, "").slice(0, 10), ...s, next, last: 0, runs: 0, at: now, since: now, ...(chatOf({ chat }) !== GLOOPY_CHAT ? { chat } : {}) };
  data.items.push(item);
  return item;
}

/**
 * WAKE-UPS GLOOPY SET IN A TURN (owner, 2026-11-09: "just automatically wake up"), kept when the turn ends, with no card:
 * one-time only, at most WAKEUPS_MAX waiting and SCHEDULES_MAX in all. Answers how many were kept.
 */
export function addWakeups(data, specs, now = Date.now(), chat = "") {
  let kept = 0;
  for (const raw of Array.isArray(specs) ? specs.slice(0, WAKEUPS_MAX) : []) {
    const s = cleanSchedule(raw);
    if (!s || !Number.isFinite(s.once) || !(s.once > now - 24 * 60 * 60 * 1000)) continue;
    // (Its minute passed while the turn that set it still ran: the next minute, never dropped without a word.)
    if (!(s.once > now)) s.once = Math.ceil((now + 1) / 60_000) * 60_000;
    if (ofMate(data, chat).filter((x) => x.self).length >= WAKEUPS_MAX || ofMate(data, chat).length >= SCHEDULES_MAX) break;
    try { addSchedule(data, s, now, chat).self = true; kept++; } catch { break; }
  }
  return kept;
}

/**
 * WHAT A TURN ASKED TO KEEP, BY THE OWNER'S SETTINGS AS KEPT HERE (2026-11-09; never as the machine says): wake-ups when
 * "Wake-ups" is Always allow, repeating schedules when "Repeating schedules" is (anything else came as a card instead).
 */
export function addFromTurn(data, specs, perms, now = Date.now(), chat = "") {
  const p = cleanPermissions(perms);
  const list = (Array.isArray(specs) ? specs : []).filter((x) => x && typeof x === "object").slice(0, SCHEDULES_MAX);
  let kept = p.wake === "allow" ? addWakeups(data, list.filter((x) => Number.isFinite(x.once)), now, chat) : 0;
  if (p.schedule === "allow") {
    for (const raw of list.filter((x) => !Number.isFinite(x.once))) {
      const s = cleanSchedule(raw);
      if (!s || ofMate(data, chat).length >= SCHEDULES_MAX) continue;
      try { addSchedule(data, s, now, chat); kept++; } catch { /* its time has passed */ }
    }
  }
  return kept;
}

/** Runs begun in the last hour. (The history too: what ran before the times were kept apart.) */
export const ranLastHour = (data, now = Date.now()) => { const hour = (at) => now - at < 60 * 60 * 1000; return Math.max((data.began || []).filter(hour).length, (data.log || []).filter((e) => e.result === "ran" && hour(e.at)).length); };
/** The day's count of runs, started over on a new day (UTC); whether one more may start now. */
export function runsLeft(data, now = Date.now()) {
  if (data.day !== utcDay(now)) { data.day = utcDay(now); data.runs = 0; }
  return data.runs < RUNS_PER_DAY && ranLastHour(data, now) < RUNS_PER_HOUR;
}

/** One more run begun: in the day's count and in the history. */
export function countRun(data, it, now = Date.now()) { runsLeft(data, now); data.runs++; logRun(data, it, "ran", "", now); }

/**
 * A WEBHOOK CALL WAITING WHILE GLOOPY IS BUSY (2026-11-09): kept as a one-time item due now, which the every-minute
 * check starts once Gloopy is free (or skips, saying so, after LATE_MS). At most HOOK_QUEUE_MAX wait; false when full.
 * An alert's news waits the same way (`al`, `id`: its own, so the same news never waits twice), counted apart: ALERTS_WAIT_MAX, the
 * oldest kept, as a computer that is off for days may have many.
 */
export const ALERTS_WAIT_MAX = 20;
export function queueEvent(data, { hook, name, task, data: said, at, chat = "", al = null, id = "" }) {
  if (id && data.items.some((x) => x.id === id)) return true;
  const watch = !!al || WATCH_ID.test(String(hook));
  if (data.items.filter((x) => x.event && (!!x.event.al || WATCH_ID.test(String(x.event.hook))) === watch).length >= (watch ? ALERTS_WAIT_MAX : HOOK_QUEUE_MAX)) return false;
  data.items.push({ id: id || "s" + crypto.randomUUID().replace(/-/g, "").slice(0, 10), name, task, tz: "UTC", once: at, next: at, last: 0, runs: 0, at, ...(chat && chat !== GLOOPY_CHAT ? { chat } : {}), event: { hook, data: said, at, ...(String(task).length > 2000 ? { task } : {}), ...(al ? { al } : {}) } });
  return true;
}

/** What Gloopy is sent for a run: when it is, and the task the owner approved (or that Gloopy set itself, for a wake-up). */
export function scheduledText(s, now = Date.now()) {
  if (Number.isFinite(s.once) && s.self) return "(Scheduled run of “" + s.name + "”: the wake-up you set to come back to this. It is " + whenLocal(now, s.tz) + " now in " + s.tz + ".)\n\n" + s.task;
  return "(Scheduled run of “" + s.name + "”, " + whenWords(s) + ", which the owner approved. It is " + whenLocal(now, s.tz) + " now in " + s.tz + ".)\n\n" + s.task;
}

/** A line in Gloopy's chat, from Coder's app (a run skipped). */
export async function noteInChat(bucket, uid, text, now, chat) {
  await updateJson(bucket, chatKey(uid, "events.json", chat), (ev) => [...(Array.isArray(ev) ? ev : []), { at: now, type: "note", text }].slice(-MAX_EVENTS));
}

/**
 * EVERY MINUTE (worker.js): for each person with a run due, the earliest due one is started, as a message for Gloopy
 * sent through Coder's own API as that person (deps.coder, like the watch list's). One run per person per minute.
 * From Gloopy's host's tick (2026-12-24): `only(rec)`: these people's; `back`: when the host came back after being off (what
 * was due meanwhile is late from then on, not before); `once`: each run is marked before it starts, so two ticks can't both.
 */
export async function runGloopySchedules(env, deps, now = Date.now(), opts = {}) {
  const bucket = env.CODER_BUCKET;
  const keys = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix: DUE_PREFIX, cursor });
    for (const o of page.objects || []) keys.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const out = { checked: 0, started: 0, waiting: 0, skipped: 0 };
  for (const key of keys) {
    // (One that can't be read: its turn comes again in a minute, and the others' goes on now. 2026-12-31.)
    const rec = await getJson(bucket, key, null).catch(() => 0); if (rec === 0) continue;
    if (!rec || typeof rec.uid !== "string" || !rec.uid) { await bucket.delete(key); continue; }
    if (!(Number(rec.next) <= now)) continue;
    if (typeof opts.only === "function" && !opts.only(rec)) continue;
    out.checked++;
    const r = await runDue(env, deps, rec, now, opts).catch(() => "error");
    if (r === "started") out.started++; else if (r === "waiting") out.waiting++; else if (r === "skipped") out.skipped++;
  }
  return out;
}

async function runDue(env, deps, rec, now, { back = 0, once = false } = {}) {
  const bucket = env.CODER_BUCKET;
  const data = await readSchedules(bucket, rec.uid);
  const ready = data.paused ? [] : data.items.filter((s) => !s.paused && s.next <= now).sort((a, b) => a.next - b.next);
  if (!ready.length) { await noteDue(bucket, rec.uid, rec.email); return "none"; }
  runsLeft(data, now); // (a new day starts its count over)
  const chats = new Map();
  const metaOf = async (chat) => { if (!chats.has(chat)) chats.set(chat, await getJson(bucket, chatKey(rec.uid, "meta.json", chat), null)); return chats.get(chat); };
  // (Each in its own chat; the first chat when that one is gone.)
  const target = async (s) => (chatOf(s) !== GLOOPY_CHAT && !(await metaOf(chatOf(s))) ? GLOOPY_CHAT : chatOf(s));
  // (One whose chat waits for the person's answer on a card lets the next one go.)
  let due = ready[0], chat = await target(due);
  for (const s of ready) { const c = await target(s); if (!cardHolds(await metaOf(c), now)) { due = s; chat = c; break; } }
  // A CARD WHOSE TIME IS UP IS CLOSED BEFORE THE NEXT RUN STARTS (2026-12-27): it ends the run that asked, and when that was the last failure
  // its task may have (endRunCounted), the task is off, and this run doesn't start.
  {
    const m = await metaOf(chat), p = m && m.status !== "running" && m.pending;
    if (p && Number(p.expires) > 0 && now > Number(p.expires) && m.run) {
      await deps.coder(new Request("https://gofarther.dev/api/coder/projects/" + chat + "/state"), { id: rec.uid, email: rec.email }).catch(() => null);
      chats.delete(chat);
      const it = (await readSchedules(bucket, rec.uid)).items.find((x) => x.id === due.id);
      if (!it || it.paused) return "none";
    }
  }
  // Its next time (a run that was once is then gone).
  // (Each change is made to the schedules as they are then: a start can take a while, and the person may have changed them meanwhile.)
  const time = due.next, keep = (fn) => changeSchedules(bucket, rec.uid, rec.email, (d) => fn(d, d.items.find((x) => x.id === due.id && x.next === time)));
  const onward = (d, it) => { delete it.held; it.next = nextRun(it, Math.max(now, time)); if (it.next === null) d.items = d.items.filter((x) => x !== it); };
  // (An alert's news whose job can't start now, or not at all: the person is told what happened all the same, once. alert-tell.mjs.)
  const tell = async (more) => {
    const al = due.event && due.event.al; if (!al || al.told || !al.on) return;
    if (!al.words) await tellAlert(env, rec.uid, { chat, id: al.id, title: ((await metaOf(chat)) || {}).name || "Mate", body: (al.what || al.name) + more }, { now, ...(deps.fetchFn ? { fetchFn: deps.fetchFn } : {}) }).catch(() => {});
    await keep((d, it) => { if (!it || !it.event || !it.event.al || al.words) return false; it.event.al.told = true; return true; });
  };
  const skip = async (why) => {
    const { out } = await keep((d, it) => { if (!it) return false; logRun(d, it, "skipped", why, now); onward(d, it); return true; });
    if (!out) return "none";
    await tell(" (skipped: " + why.replace(/\.$/, "") + ")");
    await noteInChat(bucket, rec.uid, "Skipped “" + due.name + "” (" + whenLocal(now, due.tz) + "): " + why, now, chat);
    return "skipped";
  };
  if (data.runs >= RUNS_PER_DAY) return skip("Mate already ran " + RUNS_PER_DAY + " scheduled tasks today, the most it runs in a day.");
  // (Too many in this hour: it waits its turn, and is never late for that.)
  if (ranLastHour(data, now) >= RUNS_PER_HOUR) return "waiting";
  if (now - time > WEEK_MS && back && !due.held) return skip("Mate's computer was off for more than a week.");
  // (One that waits for the plan to start again is never too late: it runs once when it can.)
  const free = data.began.length >= RUNS_PER_HOUR ? data.began[0] + 60 * 60 * 1000 : 0; // (when that hour had room again)
  // (Nor is one late for those before it: many at the same minute each get their turn, 2026-12-26.)
  const late = !due.held && now - Math.max(time, back, free, data.began.at(-1) || 0) > LATE_MS;
  const meta = await metaOf(chat);
  if (meta && meta.status === "running") return late ? skip("Mate was busy with another message for 30 minutes.") : "waiting";
  // A CARD STILL WAITING FOR THE OWNER (the audit, 2026-11-10): the run waits for their answer, up to 30 minutes from the
  // card (then the run goes ahead and the card is over: a card from a run they did not start has expired by then).
  if (cardHolds(meta, now)) return late ? skip("Mate was waiting for your answer on a card.") : "waiting";
  // MARKED BEFORE IT STARTS (2026-12-24). A mark whose start was cut off half-way is taken over after CLAIM_MS; the
  // message's own id (`mid`) then finds a run that had started after all.
  const mark = RUNS_PREFIX + rec.uid + "/" + due.id + "-" + time + ".json";
  if (once) {
    let was = null, mine = false;
    await updateJson(bucket, mark, (d) => { was = d; mine = !d || (d.state !== "started" && now - Number(d.at) > CLAIM_MS); return mine ? { at: now, state: "starting" } : undefined; });
    if (!mine && was && was.state === "started") { await keep((d, it) => { if (!it) return false; onward(d, it); return true; }); return "none"; }
    if (!mine) return "waiting";
  }
  const text = due.event ? eventText(due.name, due.event.task || due.task, due.event.data, due.event.at || due.once, true, howOf(due.event.hook)) : scheduledText(due, now);
  const res = await deps.coder(new Request("https://gofarther.dev/api/coder/projects/" + chat + "/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, ...(once ? { mid: ("run-" + due.id + "-" + time).slice(0, 64) } : {}), scheduled: due.event ? { id: due.event.hook, name: due.name, when: howOf(due.event.hook) === howOf("") ? "a call to its web address" : "something it watches", event: true, ...(due.event.al ? { alert: due.event.al } : {}) } : { id: due.id, name: due.name, when: whenWords(due), ...(due.self ? { wake: true } : {}) } }) }), { id: rec.uid, email: rec.email });
  if (res && res.status === 200) {
    if (once) await putJson(bucket, mark, { at: now, state: "started" });
    await keep((d, it) => { countRun(d, it || due, now); if (it) { delete it.held; it.last = now; it.runs++; onward(d, it); } });
    return "started";
  }
  if (once) await bucket.delete(mark).catch(() => {});
  // THE PLAN'S LIMIT (2026-12-25, plan-meter.mjs): the task waits, said once in its chat, and runs when there is room again.
  if (res && res.status === 402) {
    const why = await res.json().then((x) => String((x && x.error) || ""), () => "");
    if (!due.held) { const { out } = await keep((d, it) => { if (!it || it.held) return false; it.held = now; return true; }); if (out) await noteInChat(bucket, rec.uid, "Paused “" + due.name + "”: " + why + " It runs as soon as it can.", now, chat); }
    return "waiting";
  }
  // No computer for it now: it waits a day at most, never skipped for being half an hour late.
  const said = res && res.status === 503 ? await res.json().catch(() => ({})) : {};
  if (said.waiting === true && said.why !== "elsewhere") await tell("");
  if (said.waiting === true && said.why !== "elsewhere") return now - Math.max(time, back) > NO_COMPUTER_MS ? skip("there was no computer for it for a day.") : "waiting";
  // Not started (Gloopy busy, or its computer not starting): tried again next minute, until it is too late.
  return late ? skip(said.why === "elsewhere" ? "Another Mate was using the computer for 30 minutes." : "Mate's computer could not start it.") : "waiting";
}
/** Whether a chat waits for the person's answer on a card (30 minutes at most). */
export function cardHolds(meta, now) {
  const card = meta && meta.status !== "running" && meta.pending && typeof meta.pending === "object" ? meta.pending : null;
  return !!card && now - Number(card.at || meta.at || 0) < LATE_MS && !(Number(card.expires) > 0 && now > Number(card.expires));
}
