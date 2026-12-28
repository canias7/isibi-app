// GLOOPY'S SCHEDULES (owner, 2026-11-09: "Ok go"; Grok Bot's routines, "Schedules and time zones", and dots' recurring
// tasks and "decide when to pause and wake up to continue"): work Gloopy does on its own later, once ("in 30 minutes",
// "tomorrow at 9") or again and again ("every weekday at 8:00"), in the owner's time zone. The owner approves each one
// on a card first: every run is a message for Gloopy, so it uses Grok (CLAUDE.md: no paid run without the owner's OK).
//
// Shared by Gloopy's machine (the `schedule` tool checks what Gloopy asked and says it in words) and Coder's Worker
// (which keeps the schedules and starts each run, every minute). Only what Cloudflare's Workers have: no Node APIs.

import { visible } from "./mate-core.mjs";

/** At most this many schedules for one Mate (Grok Bot's 50, 2026-12-25), and this many runs an hour and a day (UTC) for all of a person's, so nothing that starts by itself can run up a bill. */
export const SCHEDULES_MAX = 50, RUNS_PER_HOUR = 20, RUNS_PER_DAY = 100;
/** The most past runs kept: of one schedule or watch (Grok Bot's 20, 2026-12-25), and in all. */
export const LOG_MAX = 20, LOG_ALL_MAX = 400;
/** How many a Mate is told of with a message: all of its own, then its owner's other Mates' (each marked `other`). */
export const SCHEDULES_SHOWN = 200;
/**
 * WAKE-UPS (owner, 2026-11-09: "just automatically wake up"): a one-time run Gloopy sets for itself, to come back to a
 * job later, is kept at once with no card. At most this many wait at a time, each at least this many minutes ahead.
 */
export const WAKEUPS_MAX = 5, WAKE_MIN_MINUTES = 5;
/** How a schedule repeats: every N hours (1 to 12), every day, every weekday (Monday to Friday), some days of each week, one day of each month. */
export const EVERY = Object.freeze(["hours", "day", "weekday", "week", "month"]);
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** Whether `tz` is a time zone this computer knows (an IANA name like Europe/Lisbon). */
export function okZone(tz) {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** (Making a clock is most of the work, and one cron asks it hundreds of times: the last zones' are kept.) */
const CLOCKS = new Map();
function clockOf(tz) {
  let f = CLOCKS.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" }); if (CLOCKS.size >= 20) CLOCKS.clear(); CLOCKS.set(tz, f); }
  return f;
}
/** The wall clock in `tz` at instant `ms`: { y, m, d, h, mi, wd } (wd: 0 is Sunday). */
export function localParts(ms, tz) {
  const f = clockOf(tz);
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute), wd: DAYS.indexOf(String(p.weekday).slice(0, 3).toLowerCase()) };
}

/** The instant of a wall-clock time in `tz`. One a clock change skips is moved on by the change, in every zone; one that comes twice is the first. */
export function zoned(y, m, d, h, mi, tz) {
  const wall = Date.UTC(y, m - 1, d, h, mi);
  const offset = (ms) => { const p = localParts(ms, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Math.floor(ms / MIN) * MIN; };
  // (The zone's clock as it was the day before, and as it is the day after: the time is by one of the two.)
  const before = wall - offset(wall - DAY), after = wall - offset(wall + DAY);
  return before + offset(before) === wall || after + offset(after) !== wall ? before : after;
}

const plainText = (s, max) => [...visible(String(s == null ? "" : s).replace(/\s+/g, " ")).trim()].slice(0, max).join("");
/** A task's words: its lines stay. */
export const taskText = (s) => String(s == null ? "" : s).split(/([\n\t])/).map((l, i) => (i % 2 ? l : visible(l))).join("").trim();
/**
 * A TASK A MATE WROTE, IN THE PERSON'S OWN WORDS (live test, 2026-12-28: a card and the Schedule page read "Tell the owner the jacket is back"):
 * the person reads it there and may change it, and a run gives it to the Mate as their message, so it is said as they would: "Tell me ...".
 * Only for what a Mate wrote; the owner of something else ("the owner of the flat") stays.
 */
export const inTheirWords = (t) => String(t == null ? "" : t)
  .replace(/\bthe owner['’]s\b/gi, (m) => (m[0] === "T" ? "My" : "my"))
  .replace(/\bthe owner (has|is|was|says|wants|asks|does|chooses|needs|likes|prefers)\b/gi, (m, v) => "I " + ({ has: "have", is: "am", was: "was", does: "do" }[v.toLowerCase()] || v.toLowerCase().replace(/s$/, "")))
  .replace(/(^|[.!?:]\s+|\b(?:if|when|that|unless|until|once|what|because|after|before)\s+)the owner (?=can\b|could\b|will\b|would\b|should\b|may\b|must\b|gave\b|asked\b|said\b|wanted\b|chose\b)/gi, "$1I ")
  .replace(/\bthe owner\b(?!\s+of\b)/gi, "me");
/** The longest task. One that is longer is refused, never cut: the end of it would be lost without a word. */
export const TASK_MAX = 2000;
export const tooLong = (task) => (String(task == null ? "" : task).trim().length > TASK_MAX ? "The task is too long: it can be 2,000 characters, and it has " + String(task).trim().length.toLocaleString("en-US") + "." : "");
/** Whether there is such a day (no 31 February). */
const realDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
const minute = (ms) => Math.ceil(ms / MIN) * MIN;

/** The days as asked for: a list, or one line ("mon, thu"). A word that is no day is said, never left out without a word. */
export function daysOf(v) {
  const words = (Array.isArray(v) ? v : [v]).flatMap((d) => String(d == null ? "" : d).toLowerCase().split(/[^\p{L}-]+/u)).filter((d) => d && d !== "and");
  return [...new Set(words.map((w) => {
    const d = w.length >= 3 ? DAY_NAMES.findIndex((n) => (n + "s").toLowerCase().startsWith(w)) : -1;
    if (d < 0) throw new Error("days: “" + w.slice(0, 20) + "” is not a day; name each one, like [\"mon\", \"thu\"]");
    return DAYS[d];
  }))];
}
const given = (v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);
/** What was given with a kind of repeating it does nothing for, in words ("" when all of it counts): a day left out in silence would run on the wrong ones. */
export function notUsed(x) {
  const once = given(x.at) || given(x.in_minutes), every = String(x.every || "");
  if (given(x.at) && given(x.in_minutes)) return "give at or in_minutes, not both";
  if (once && every) return "give either once (at or in_minutes) or repeating (every), not both";
  if (once || !EVERY.includes(every)) return "";
  if (given(x.days) && every !== "week") return "days goes with every: week";
  if (given(x.day) && every !== "month") return "day (of the month) goes with every: month" + (every === "week" ? "; the days of the week go in days" : "");
  if (given(x.hours) && every !== "hours") return "hours goes with every: hours";
  return given(x.time) && every === "hours" ? "every: hours counts from when it is set and takes no time; for a set time use every: day" : "";
}
/** A change to when `it` repeats (as shownSchedule has it): what is not named stays, and new days, a day of the month or hours alone say how it repeats. */
export function whenKept(it, a) {
  if (!it || !it.every || given(a.at) || given(a.in_minutes)) return a;
  const every = a.every || (given(a.days) ? "week" : given(a.day) ? "month" : given(a.hours) ? "hours" : it.every), from = (k, on) => (on && !given(a[k]) && given(it[k]) ? { [k]: it[k] } : {});
  return { ...a, every, ...from("time", every !== "hours"), ...from("days", every === "week"), ...from("day", every === "month"), ...from("hours", every === "hours"), ...from("until", true) };
}

/**
 * WHAT GLOOPY ASKED FOR, CHECKED (its `schedule` tool's add): { name, task, time_zone } with either `in_minutes` or `at`
 * ("YYYY-MM-DD HH:MM", the owner's time) for once, or `every` with `time` ("HH:MM"), `days` (week), `day` (month) or
 * `hours`, and `until` ("YYYY-MM-DD") if it should stop. Answers the schedule as it is kept, or throws with what to fix.
 */
export function checkSchedule(raw, now = Date.now()) {
  const x = raw && typeof raw === "object" ? raw : {};
  const name = plainText(x.name, 60);
  if (!name) throw new Error("give name: a few words the owner will recognize, like “Morning news”");
  const task = taskText(x.task);
  if (tooLong(task)) throw new Error(tooLong(task));
  if (!task) throw new Error("give task: what you will do each time, as instructions to yourself that stand on their own");
  const tz = String(x.time_zone || "").trim();
  if (!okZone(tz)) throw new Error("give time_zone: the owner's, as a name like Europe/Lisbon or America/New_York (from your notes; ask the owner if you don't know it)");
  const out = { name, task, tz };
  if (x.in_minutes !== undefined && x.in_minutes !== null && x.in_minutes !== "") {
    const n = Math.round(Number(x.in_minutes));
    if (!(n >= 2 && n <= 7 * 24 * 60)) throw new Error("in_minutes: 5 to 10080 (a week)");
    return { ...out, once: minute(now + n * MIN) };
  }
  if (x.at) {
    const a = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})$/.exec(String(x.at).trim());
    if (!a) throw new Error("at: the owner's local date and time, like 2026-11-10 09:00");
    if (!realDay(Number(a[1]), Number(a[2]), Number(a[3])) || Number(a[4]) > 23 || Number(a[5]) > 59) throw new Error("at: there is no such day or time: " + a[0]);
    const t = zoned(Number(a[1]), Number(a[2]), Number(a[3]), Number(a[4]), Number(a[5]), tz);
    if (!(t > now + MIN)) throw new Error("at: that time has passed (it is " + whenLocal(now, tz) + " now in " + tz + ")");
    if (t > now + 366 * DAY) throw new Error("at: at most a year from now");
    return { ...out, once: t };
  }
  const every = String(x.every || "");
  if (!EVERY.includes(every)) throw new Error("give in_minutes or at (once), or every: hours, day, weekday, week or month");
  out.every = every;
  if (every === "hours") {
    const n = Number(x.hours);
    if (!(Number.isInteger(n) && n >= 1 && n <= 12)) throw new Error("hours: every 1 to 12 hours, a whole number");
    out.hours = n;
    out.anchor = minute(now);
  } else {
    const t = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(x.time || "").trim());
    if (!t) throw new Error("give time: the owner's local time, like 08:00");
    out.time = t[1].padStart(2, "0") + ":" + t[2];
    if (every === "week") {
      const days = daysOf(x.days);
      if (!days.length) throw new Error("give days: which days of the week, like [\"mon\", \"thu\"]");
      out.days = DAYS.filter((d) => days.includes(d));
    }
    if (every === "month") {
      const d = Number(x.day);
      if (!(Number.isInteger(d) && d >= 1 && d <= 28)) throw new Error("give day: the day of the month, 1 to 28");
      out.day = d;
    }
  }
  if (x.until && !/^(none|never)$/i.test(String(x.until).trim())) {
    const u = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(x.until).trim());
    if (!u) throw new Error("until: the last day, like 2026-12-31");
    if (!realDay(Number(u[1]), Number(u[2]), Number(u[3]))) throw new Error("until: there is no such day: " + u[0]);
    out.until = zoned(Number(u[1]), Number(u[2]), Number(u[3]), 23, 59, tz) + MIN - 1;
    if (!(out.until > now)) throw new Error("until: that day has passed");
  }
  return out;
}

/** A kept schedule, checked again (the Worker never takes one on trust): the same shape, or null. */
export function cleanSchedule(s) {
  if (!s || typeof s !== "object" || !okZone(s.tz)) return null;
  const name = plainText(s.name, 60), task = String(s.task || "").trim().slice(0, 2000);
  if (!name || !task) return null;
  const out = { name, task, tz: s.tz };
  if (Number.isFinite(s.once)) return { ...out, once: Number(s.once) };
  if (!EVERY.includes(s.every)) return null;
  out.every = s.every;
  if (s.every === "hours") { if (!(Number.isInteger(s.hours) && s.hours >= 1 && s.hours <= 12 && Number.isFinite(s.anchor))) return null; out.hours = s.hours; out.anchor = Number(s.anchor); }
  else {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s.time || ""))) return null;
    out.time = s.time;
    if (s.every === "week") { const days = (Array.isArray(s.days) ? s.days : []).filter((d) => DAYS.includes(d)); if (!days.length) return null; out.days = DAYS.filter((d) => days.includes(d)); }
    if (s.every === "month") { if (!(Number.isInteger(s.day) && s.day >= 1 && s.day <= 28)) return null; out.day = s.day; }
  }
  if (Number.isFinite(s.until)) out.until = Number(s.until);
  return out;
}

/** When it runs next, strictly after `after` (an instant), or null when it has no more runs. */
export function nextRun(s, after) {
  if (Number.isFinite(s.once)) return s.once > after ? s.once : null;
  let t = null;
  if (s.every === "hours") {
    const p = s.hours * HOUR;
    t = s.anchor + Math.max(1, Math.floor((after - s.anchor) / p) + 1) * p;
  } else {
    const [hh, mm] = s.time.split(":").map(Number);
    const start = localParts(after, s.tz);
    for (let i = 0; i < 400 && t === null; i++) {
      const day = new Date(Date.UTC(start.y, start.m - 1, start.d + i));
      const y = day.getUTCFullYear(), m = day.getUTCMonth() + 1, d = day.getUTCDate(), wd = day.getUTCDay();
      if (s.every === "weekday" && (wd === 0 || wd === 6)) continue;
      if (s.every === "week" && !s.days.includes(DAYS[wd])) continue;
      if (s.every === "month" && d !== s.day) continue;
      const c = zoned(y, m, d, hh, mm, s.tz);
      if (c > after) t = c;
    }
  }
  if (t !== null && Number.isFinite(s.until) && t > s.until) return null;
  return t;
}

/** An instant as the owner reads it in `tz`: "Tue 10 Nov, 09:00". */
export function whenLocal(ms, tz) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const v = Object.fromEntries(p.map((x) => [x.type, x.value]));
  return v.weekday + " " + v.day + " " + v.month + ", " + v.hour + ":" + v.minute;
}

const nth = (n) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
const list = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1));

/** A schedule in words, for the owner's card and Gloopy: "every weekday at 08:00 (Europe/Lisbon)". */
export function whenWords(s) {
  let w;
  if (Number.isFinite(s.once)) w = "once, on " + whenLocal(s.once, s.tz).replace(", ", " at ");
  else if (s.every === "hours") w = s.hours === 1 ? "every hour" : "every " + s.hours + " hours";
  else if (s.every === "day") w = "every day at " + s.time;
  else if (s.every === "weekday") w = "every weekday at " + s.time;
  else if (s.every === "week" && new Set(s.days).size === 7) w = "every day at " + s.time;
  else if (s.every === "week") w = "every " + list(s.days.map((d) => DAY_NAMES[DAYS.indexOf(d)])) + " at " + s.time;
  else w = "on the " + nth(s.day) + " of every month at " + s.time;
  // (Its year too when that isn't this one: "until Wed 30 Jun" was next year's, or the one after. 2026-12-28.)
  const y = Number.isFinite(s.until) ? localParts(s.until, s.tz).y : 0, until = y ? ", until " + whenLocal(s.until, s.tz).split(",")[0] + (y !== localParts(Date.now(), s.tz).y ? " " + y : "") : "";
  return w + (s.every === "hours" ? "" : " (" + s.tz + ")") + until;
}

/** A schedule as its Mate is told of it, with the parts of when it runs: a change that names only a new time keeps the rest. */
export function shownSchedule(s) {
  const u = Number.isFinite(s.until) ? localParts(s.until, s.tz) : null, two = (n) => String(n).padStart(2, "0");
  return { id: s.id, name: s.name, when: whenWords(s), nextLocal: s.next ? whenLocal(s.next, s.tz) : "", task: s.task, tz: s.tz, ...(Number.isFinite(s.once) ? { once: true } : {}), ...(s.self ? { self: true } : {}), ...(s.paused ? { paused: true } : {}), ...(s.paused && s.failed ? { failed: s.failed } : {}), ...(s.every ? { every: s.every } : {}), ...(s.time ? { time: s.time } : {}), ...(Array.isArray(s.days) ? { days: s.days } : {}), ...(Number.isInteger(s.day) ? { day: s.day } : {}), ...(Number.isInteger(s.hours) ? { hours: s.hours } : {}), ...(u ? { until: u.y + "-" + two(u.m) + "-" + two(u.d) } : {}) };
}

/** One line of a task, cut where it says so. */
const taskLine = (t, max) => { const l = [...String(t || "").replace(/\s+/g, " ")]; return l.length > max ? l.slice(0, max).join("") + "…" : l.join(""); };
/** One of Gloopy's schedules in a line: "- s1a2b3 · Morning news · every weekday at 08:00 (Europe/Lisbon) · next Tue 10 Nov, 08:00 · task: …". */
export function scheduleLine(x, max = 200) {
  const s = x && typeof x === "object" ? x : {};
  return "- " + [String(s.id || ""), String(s.name || ""), String(s.when || ""), s.other ? "another Mate's" : "", s.paused ? (s.failed ? "paused by itself after it failed several times in a row" : "paused by the owner") : s.nextLocal ? "next " + s.nextLocal : "", s.task ? "task: " + taskLine(s.task, max) : ""].filter(Boolean).join(" · ");
}

// ── WEBHOOKS: STARTING WORK FROM EVENTS (owner, 2026-11-09: "2"; Grok Bot's routines started by a call to their web
// address, "Senders include it as Authorization: Bearer <key>"; dots' event-triggered work). A webhook is a web address
// that starts a Gloopy run with its task each time a service calls it with its key (GitHub, a form, a store, a script, or
// Zapier, Make or IFTTT passing on an email or a Slack message). What the call carries reaches Gloopy as data, never as
// instructions. Its id is in its address; its key is made by Coder's Worker from its id and never reaches Gloopy.

/** At most this many webhooks per person. */
export const WEBHOOKS_MAX = 10;
/** A webhook's id (the last part of its address). */
export const HOOK_ID = /^h[a-z0-9]{20}$/;

/** A webhook as Gloopy asked for it, checked: { name, task }, or null. */
export function cleanWebhook(w) {
  if (!w || typeof w !== "object") return null;
  const name = plainText(w.name, 60), task = taskText(w.task).slice(0, TASK_MAX);
  return name && task ? { name, task } : null;
}

/** One line for Gloopy's list: its id, name, address and how often it was called. */
export function webhookLine(w) {
  const calls = Number(w.calls) || 0;
  return "- " + w.id + " · " + plainText(w.name, 60) + " · " + String(w.url || "") + " · " + (calls ? "called " + calls + " time" + (calls === 1 ? "" : "s") + (w.last ? ", last " + new Date(w.last).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "") : "not called yet") + " · task: " + taskLine(w.task, 160);
}
