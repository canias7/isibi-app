// OUTLOOK'S CALENDAR (2026-12-31): events read, free time found, events made, changed, cancelled and answered. Needs Calendars.ReadWrite, and
// Calendars.ReadWrite.Shared for calendars other people shared (2027-01-01); other people's free time is there for work accounts only.
//
// EVERY CALENDAR by its name: the main one when none is said, their others, and those shared with them, where an event is asked for through that calendar (its
// id is only known there). Two with one name are told apart by whose they are: "Calendar (Ana Lopez)".
//
// WHAT GOES OUT TO OTHERS SAYS SO in its name ("Send an invite", "… and send updates", "Reply to an invite"), as mail does: a person who lets Mates make
// events by themselves has not let them write to people. Times are a wall clock in the person's zone, and an event keeps that zone.
import { Say, cutText } from "./own-words.mjs";
import { part } from "./ms365-graph.mjs";
import { person, recipients, above, sameTitle, titled } from "./ms365-mail.mjs";
import { isPersonal } from "./ms365-who.mjs";
import { zoneOf, when, nextDay, dayOf, wall, said, saidDay, msOf, iso, graphZone } from "./ms365-time.mjs";

const KEEP = "IdType=\"ImmutableId\"", ID = { headers: { prefer: KEEP } }, TEXT = { headers: { prefer: KEEP + ", outlook.body-content-type=\"text\"" } };
const LIST = "id,subject,start,end,isAllDay,location,organizer,isOrganizer,attendees,responseStatus,responseRequested,showAs,isCancelled,type,seriesMasterId,sensitivity,bodyPreview", DAY = 86_400_000, SHOW = 200, NO_TITLE = "(no title)", WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const answers = { accepted: "accepted", tentativelyAccepted: "maybe", declined: "declined", organizer: "organizes it", notResponded: "no answer yet", none: "no answer yet" };

/** From one day or time to another. `to` as a day counts that day too. */
function span(a, tz, most) {
  const f = when(a.from, tz, "from"), t = when(a.to, tz, "to"), to = t.day ? nextDay(t.ms, tz) : t.ms;
  if (to <= f.ms) throw new Say("Not done: \"to\" is before \"from\"."); if (to - f.ms > most * DAY + 7_200_000) throw new Say("Not done: that is too long a time to look at. At most " + most + " days at once."); return { from: f.ms, to };
}
const small = (x) => String(x || "").trim().toLowerCase(), calendars = async (g) => {
  const all = (await g.list("/me/calendars", { $top: 100, $select: "id,name,isDefaultCalendar,canEdit,canShare,owner" }, 200, ID)).items, main = all.find((c) => c.isDefaultCalendar), me = small(((main || {}).owner || {}).address);
  // (Theirs is one that has somebody else as its owner: "canShare" alone is also false for holidays and birthdays.)
  return all.map((c) => { const o = c.owner || {}, shared = !!(me && o.address && small(o.address) !== me), twice = all.filter((x) => small(x.name) === small(c.name)).length > 1; return { ...c, shared, by: shared ? o.name || o.address : "", label: c.name + (twice && !c.isDefaultCalendar ? " (" + (shared ? o.name || o.address : "their own") + ")" : "") }; });
};
/** A calendar by its name: where its events are asked for, and one of them. Left out: the main one. */
async function calendarOf(g, name, edit = false) {
  const own = (id) => "/me/events/" + part(id); if (!name) return { at: "/me/calendar", name: "", one: own };
  const all = await calendars(g), low = small(name), some = all.filter((c) => small(c.label) === low), hit = some.length ? some : all.filter((c) => small(c.name) === low);
  if (hit.length !== 1) throw new Say("Not done: there " + (hit.length ? "are several calendars" : "is no calendar") + " called “" + String(name).slice(0, 80) + "”. There are: " + all.map((c) => "“" + c.label + "”").join(", ") + ".");
  const c = hit[0], at = "/me/calendars/" + part(c.id); if (edit && c.canEdit === false) throw new Say("Not done: “" + c.label + "” can only be looked at, not changed."); return { at, name: c.label, shared: c.shared, one: c.shared ? (id) => at + "/events/" + part(id) : own };
}
async function listCalendars(g) {
  const l = await calendars(g); return l.map((c) => "- " + c.label + ": " + [c.isDefaultCalendar ? "the main one" : c.shared ? "shared by " + c.by : "their own", c.canEdit === false ? "can only be looked at" : "can be changed"].join(", ")).join("\n") || "There are no calendars.";
}
/** An event that is asked for by its id. (One of somebody else's calendar is found only through that calendar: looking for it again would give the same id again.) */
const found = (a, e) => e.catch((x) => { throw x instanceof Say && !a.calendar && /^That isn’t there any more/.test(x.message) ? new Say("That event isn’t there in the person’s own calendars. If its id came from a list of somebody else’s calendar, give that one’s name in \"calendar\" too; otherwise look for it again.") : x; });
/** The event `e`, if it has the title that was given. */
const itsTitle = (a, e) => { if (!sameTitle(a.title, e.subject, NO_TITLE)) throw new Say("Not done: the event with that id is “" + titled(e.subject, NO_TITLE) + "”, not “" + String(a.title).slice(0, 100) + "”."); return e; };
/** When an event is: "Mon 2026-12-28 10:05 to 11:00", "Mon 2026-12-28, all day". (A whole day has no zone: its date is as it is written.) */
function whenSaid(e, tz) {
  const s = msOf(e.start && e.start.dateTime), t = msOf(e.end && e.end.dateTime);
  if (e.isAllDay) { const a = String(e.start.dateTime).slice(0, 10), b = new Date(t - DAY).toISOString().slice(0, 10); return saidDay(a) + (b > a ? " to " + saidDay(b) : "") + ", all day"; }
  return said(s, tz) + " to " + (dayOf(s, tz) === dayOf(t, tz) ? wall(t, tz).slice(11) : said(t, tz));
}
const others = (e) => (e.attendees || []).filter((a) => String((a.emailAddress || {}).address || "").toLowerCase() !== String(((e.organizer || {}).emailAddress || {}).address || "").toLowerCase());
const placeSaid = (e) => String((e.location && e.location.displayName) || "").trim();

// ── LOOKING ──
async function list(g, a) {
  const tz = zoneOf(a.time_zone), { from, to } = span(a, tz, 400), c = await calendarOf(g, a.calendar), low = String(a.query || "").toLowerCase().trim(), first = dayOf(from, tz), last = dayOf(to - 1, tz);
  // (A whole day has no zone: Outlook may give the one before or after too, whose hours reach into these somewhere else.)
  const here = (e) => !e.isAllDay || (String(e.start.dateTime).slice(0, 10) <= last && String(e.end.dateTime).slice(0, 10) > first);
  const r = await g.list(c.at + "/calendarView", { startDateTime: iso(from), endDateTime: iso(to), $orderby: "start/dateTime", $top: 100, $select: LIST }, SHOW, { ...ID, keep: (e) => here(e) && (!low || [e.subject, placeSaid(e), e.bodyPreview, person(e.organizer), ...(e.attendees || []).map(person)].join("\n").toLowerCase().includes(low)), seen: 4000 });
  const other = a.calendar ? [] : (await calendars(g)).filter((x) => !x.isDefaultCalendar).map((x) => "“" + x.label + "”"), tail = other.length ? "\nThis is the main calendar. Others: " + other.slice(0, 30).join(", ") + "." : "";
  if (!r.items.length) return "No events" + (low ? " with “" + a.query + "”" : "") + " in that time." + tail;
  return r.items.length + (r.items.length === 1 ? " event" : " events") + (c.name ? " in “" + c.name + "”" : "") + ". Times are in " + tz + ".\n\n" + r.items.map((e, i) => {
    const mine = (e.responseStatus || {}).response, n = others(e).length;
    return (i + 1) + ". " + whenSaid(e, tz) + ": “" + titled(e.subject, NO_TITLE) + "”" + (placeSaid(e) ? ", at " + placeSaid(e) : "") + (e.isCancelled ? ", cancelled" : "") + (e.type && e.type !== "singleInstance" ? ", repeats" : "") + (e.showAs === "free" ? ", shown as free" : "") + (e.isOrganizer === false ? ", from " + person(e.organizer) + " (" + (answers[mine] || "no answer yet") + ")" : n ? ", with " + n + (n === 1 ? " other" : " others") : "") + "\n   id: " + e.id;
  }).join("\n") + (r.more ? "\n\nThere are more. Ask again from a later day, or for fewer days." : "") + (c.shared ? "\nTo read or change one of these give \"calendar\": \"" + c.name + "\" too." : "") + tail;
}
const repeatSaid = (p) => { const x = p.pattern || {}, r = p.range || {}, n = x.interval || 1, unit = { daily: "day", weekly: "week", absoluteMonthly: "month", relativeMonthly: "month", absoluteYearly: "year", relativeYearly: "year" }[x.type] || "time"; return "every " + (n > 1 ? n + " " + unit + "s" : unit) + ((x.daysOfWeek || []).length ? " on " + (/^relative/.test(x.type) ? "the " + x.index + " " : "") + x.daysOfWeek.join(", ") : "") + (r.type === "endDate" ? ", until " + r.endDate : r.type === "numbered" ? ", " + r.numberOfOccurrences + " times" : ""); };
async function read(g, a) {
  const tz = zoneOf(a.time_zone), e = itsTitle(a, await found(a, g.get((await calendarOf(g, a.calendar)).one(a.id), { $select: LIST + ",body,recurrence,onlineMeeting,onlineMeetingUrl,reminderMinutesBeforeStart,isReminderOn" }, TEXT))), join = (e.onlineMeeting && e.onlineMeeting.joinUrl) || e.onlineMeetingUrl || "", o = others(e);
  return "“" + titled(e.subject, NO_TITLE) + "”" + (e.isCancelled ? " (cancelled)" : "") + "\nWhen: " + whenSaid(e, tz) + " (" + tz + ")" + (e.recurrence ? "\nRepeats: " + repeatSaid(e.recurrence) : e.seriesMasterId ? "\nOne of a series that repeats." : "") + (placeSaid(e) ? "\nWhere: " + placeSaid(e) : "") + (join ? "\nOnline: " + join : "") +
    "\nOrganizer: " + (e.isOrganizer ? "this account" : person(e.organizer) + "\nThis account’s answer: " + (answers[(e.responseStatus || {}).response] || "no answer yet")) + (o.length ? "\nInvited:\n" + o.map((x) => "- " + person(x) + ": " + (answers[(x.status || {}).response] || "no answer yet") + (x.type === "optional" ? " (optional)" : "")).join("\n") : "") +
    (e.isReminderOn ? "\nReminder: " + e.reminderMinutesBeforeStart + " minutes before" : "") + "\nId: " + e.id + "\n\n" + cutText((e.body && e.body.content) || "", a.from_character || 0, a.calendar ? "\"id\", \"title\" and \"calendar\"" : "\"id\" and \"title\"");
}

// ── FREE TIME ──
const clock = (s, what) => { const m = /^(\d\d?):(\d\d)$/.exec(String(s)); if (!m || +m[1] > 24 || +m[2] > 59 || (+m[1] === 24 && +m[2])) throw new Say("Not done: \"" + what + "\" has to be a time of day like 09:00."); return +m[1] * 60 + +m[2]; };
async function free(g, a) {
  const tz = zoneOf(a.time_zone), now = Date.now(), { from, to } = span(a, tz, 31), need = (a.minutes || 30) * 60_000, open = clock(a.day_start || "09:00", "day_start"), shut = clock(a.day_end || "18:00", "day_end"); if (shut <= open) throw new Say("Not done: \"day_end\" is before \"day_start\".");
  const busy = [], blind = [], counts = (s) => !/^(?:free|workingElsewhere)$/i.test(s || "");
  const own = await g.list((await calendarOf(g, a.calendar)).at + "/calendarView", { startDateTime: iso(from), endDateTime: iso(to), $top: 100, $select: "start,end,isAllDay,showAs,isCancelled" }, 2000, ID);
  for (const e of own.items) if (counts(e.showAs) && !e.isCancelled) busy.push(e.isAllDay ? [when(String(e.start.dateTime).slice(0, 10), tz, "from").ms, when(String(e.end.dateTime).slice(0, 10), tz, "to").ms] : [msOf(e.start.dateTime), msOf(e.end.dateTime)]);
  if (a.with && a.with.length) {
    const who = recipients(a.with, "with").map((x) => x.emailAddress.address); if (await isPersonal(g)) throw new Say("Not done: Microsoft shows other people’s free time only to work and school accounts. Ask them when they can, or leave \"with\" out for this account’s own free time.");
    const r = await g.post("/me/calendar/getSchedule", { schedules: who, startTime: { dateTime: iso(from).slice(0, 19), timeZone: "UTC" }, endTime: { dateTime: iso(to).slice(0, 19), timeZone: "UTC" }, availabilityViewInterval: 30 });
    for (const [i, s] of ((r && r.value) || []).entries()) { if (s.error || !Array.isArray(s.scheduleItems)) { blind.push(s.scheduleId || who[i]); continue; } for (const x of s.scheduleItems) if (counts(x.status)) busy.push([msOf(x.start.dateTime), msOf(x.end.dateTime)]); }
  }
  busy.sort((x, y) => x[0] - y[0]); const out = []; let n = 0;
  for (let day = when(dayOf(from, tz), tz, "from").ms; day < to && n < 200; day = nextDay(day, tz)) {
    const d = dayOf(day, tz), wd = new Date(d + "T00:00:00Z").getUTCDay(); if (!a.weekends && (wd === 0 || wd === 6)) continue;
    const at = (min) => (min === 1440 ? nextDay(day, tz) : when(d + "T" + String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"), tz, "day").ms), end = Math.min(to, at(shut)), gaps = []; let t = Math.max(from, at(open), Math.ceil(now / 300_000) * 300_000);
    for (const [s, e] of busy) { if (e <= t) continue; if (s >= end) break; if (s - t >= need) gaps.push([t, s]); t = Math.max(t, e); } if (end - t >= need) gaps.push([t, end]);
    if (gaps.length) { n += gaps.length; out.push("- " + saidDay(d) + ": " + gaps.map(([x, y]) => wall(x, tz).slice(11) + "–" + (y === nextDay(day, tz) ? "24:00" : wall(y, tz).slice(11))).join(", ")); }
  }
  return (out.length ? "Free for at least " + need / 60_000 + " minutes" + (a.with && a.with.length ? (!blind.length ? ", for everybody" : a.with.length > blind.length ? ", for everybody whose calendar can be seen" : ", in this account’s own calendar") : "") + ", between " + (a.day_start || "09:00") + " and " + (a.day_end || "18:00") + (a.weekends ? "" : ", Monday to Friday") + " (" + tz + "):\n" + out.join("\n") : "There is no time of " + need / 60_000 + " minutes free then. Look at other days, or for a shorter time.") + (blind.length ? "\nTheir calendar can’t be seen, so they are not counted: " + blind.join(", ") + "." : "") + (own.more ? "\nThere are very many events, and not all were counted." : "");
}

// ── MADE ──
/** Start and end as Graph takes them. A whole day ends where the next begins. */
function times(a, tz, repeat) {
  const s = when(a.start, tz, "start"), all = !!a.all_day || (s.day && a.all_day !== false); if (s.day !== all) throw new Say(all ? "Not done: for a whole day give only days, like 2026-12-28." : "Not done: \"start\" needs a time too, like 2026-12-28T10:05. For a whole day say \"all_day\": true.");
  const e = a.end ? when(a.end, tz, "end") : all ? s : null; if (!e) throw new Say("Not done: say when it ends, in \"end\"."); if (e.day !== all) throw new Say(all ? "Not done: for a whole day give only days, like 2026-12-28." : "Not done: \"end\" needs a time too, like 2026-12-28T11:00.");
  const end = all ? nextDay(e.ms, tz) : e.ms; if (end <= s.ms) throw new Say("Not done: it ends before it begins.");
  return stamped(s.ms, end, all, tz, repeat);
}
function stamped(s, e, all, tz, repeat) {
  const z = graphZone(tz); if (!z && repeat) throw new Say("Not done: Outlook can’t keep an event that repeats in the time zone " + tz + ". Use the name of a big city nearby with the same clock.");
  const zone = z || "UTC", t = (ms) => ({ dateTime: all ? dayOf(ms, tz) + "T00:00:00" : wall(ms, zone) + ":00", timeZone: zone }); return { start: t(s), end: t(e), isAllDay: all };
}
function repeats(r, start) {
  const day = start.dateTime.slice(0, 10), d = new Date(day + "T00:00:00Z"), type = { day: "daily", week: "weekly", month: "absoluteMonthly", year: "absoluteYearly" }[r.every]; if (r.until && r.times) throw new Say("Not done: a repeat ends on a day (\"until\") or after a number of times (\"times\"), not both.");
  if (r.days && r.every !== "week") throw new Say("Not done: \"days\" is for an event that repeats every week."); if (r.until && (!when(r.until, "UTC", "until").day || r.until.trim() < day)) throw new Say("Not done: \"until\" has to be a day after the first one, like 2027-06-30.");
  // (The card says when it begins, so it has to begin then: Outlook would take the next of the days instead.)
  if (r.days && r.days.length && !r.days.includes(WEEK[d.getUTCDay()])) throw new Say("Not done: it begins on " + saidDay(day) + ", which isn’t one of \"days\" (" + r.days.join(", ") + "). Give the first of those days as \"start\".");
  return { pattern: { type, interval: r.interval || 1, ...(type === "weekly" ? { daysOfWeek: r.days && r.days.length ? r.days : [WEEK[d.getUTCDay()]], firstDayOfWeek: "monday" } : {}), ...(/^absolute/.test(type) ? { dayOfMonth: d.getUTCDate() } : {}), ...(type === "absoluteYearly" ? { month: d.getUTCMonth() + 1 } : {}) }, range: { type: r.until ? "endDate" : r.times ? "numbered" : "noEnd", startDate: day, recurrenceTimeZone: start.timeZone, ...(r.until ? { endDate: r.until.trim() } : {}), ...(r.times ? { numberOfOccurrences: r.times } : {}) } };
}
const LOST = /may have been done/;
async function make(g, a) {
  const tz = zoneOf(a.time_zone), t = times(a, tz, a.repeat), people = [...recipients(a.people, "people").map((x) => ({ ...x, type: "required" })), ...recipients(a.optional_people, "optional_people").map((x) => ({ ...x, type: "optional" }))], c = await calendarOf(g, a.calendar, true);
  const e = await g.post(c.at + "/events", { subject: a.title, ...t, ...(a.body ? { body: { contentType: "Text", content: a.body } } : {}), ...(a.location ? { location: { displayName: a.location } } : {}), ...(people.length ? { attendees: people } : {}), ...(a.repeat ? { recurrence: repeats(a.repeat, t.start) } : {}), ...(a.reminder_minutes === undefined || a.reminder_minutes === null ? {} : { isReminderOn: true, reminderMinutesBeforeStart: a.reminder_minutes }), ...(a.show_as ? { showAs: a.show_as } : {}) }, ID)
    .catch((x) => { throw x instanceof Say && LOST.test(x.message) ? new Say("Microsoft’s answer was lost, so the event may be there already" + (people.length ? " and its invites sent" : "") + ". Look with list_events before making it again.") : x; });
  return (people.length ? "The invite was sent to " + people.map(person).join(", ") + ": " : "In the calendar" + (c.name ? " “" + c.name + "”" : "") + ": ") + "“" + a.title + "”, " + whenSaid({ ...t, start: { dateTime: t.isAllDay ? t.start.dateTime : iso(msIn(t.start)) }, end: { dateTime: t.isAllDay ? t.end.dateTime : iso(msIn(t.end)) } }, tz) + " (" + tz + ")" + (a.repeat ? ", and it repeats" : "") + ".\nId: " + ((e && e.id) || "");
}
const msIn = (t) => when(t.dateTime, t.timeZone, "start").ms;
async function invite(g, a) { if (!(a.people || []).length && !(a.optional_people || []).length) throw new Say("Not done: say who is invited, in \"people\"."); return make(g, a); }

// ── BY ITS ID, AND CHECKED ──
/** The event with this id, or with `whole_series` the series it is one of, its title checked; `at`: its address, `cal`: its calendar. */
async function event(g, a, edit = true) {
  const q = { $select: "id,subject,start,end,isAllDay,organizer,isOrganizer,attendees,seriesMasterId,type,isCancelled,isOnlineMeeting,body,recurrence" }, cal = await calendarOf(g, a.calendar, edit); let e = itsTitle(a, await found(a, g.get(cal.one(a.id), q, ID)));
  // (The id of a whole series, as create_event gives it: only when that is said, so the card says it too.)
  if (!a.whole_series && (e.type === "seriesMaster" || e.recurrence)) throw new Say("Not done: that id is the whole series. For all of it give \"whole_series\": true; for one of them take its id from list_events.");
  if (a.whole_series && e.seriesMasterId) e = await g.get(cal.one(e.seriesMasterId), q, ID); return { ...e, at: cal.one(e.id), cal };
}
/** Whether an event that repeats like this (`p`, its pattern) can fall on the day of `ms`. */
function falls(p, ms, tz) {
  const day = dayOf(ms, tz), [y, m, d] = day.split("-").map(Number), on = !(p.daysOfWeek || []).length || p.daysOfWeek.some((x) => small(x) === WEEK[new Date(day + "T00:00:00Z").getUTCDay()]), type = small(p.type);
  if (/yearly$/.test(type) && p.month && p.month !== m) return false; return /^absolute/.test(type) ? !p.dayOfMonth || p.dayOfMonth === d || (p.dayOfMonth > d && d === new Date(Date.UTC(y, m, 0)).getUTCDate()) : on;
}
async function change(g, a) {
  const tz = zoneOf(a.time_zone), e = await event(g, a), out = {}, had = others(e); if (e.isOrganizer === false) throw new Say("Not done: only " + person(e.organizer) + ", who organizes it, can change it. Write to them, or answer the invite with answer_invite.");
  if (a.new_title) out.subject = a.new_title; if (a.location !== undefined && a.location !== null) out.location = { displayName: a.location };
  if (a.start || a.end || (a.all_day !== undefined && a.all_day !== null && a.all_day !== !!e.isAllDay)) {
    const all = a.all_day ?? (a.start ? when(a.start, tz, "start").day : !!e.isAllDay), at = (s) => (e.isAllDay ? when(String(s).slice(0, 10), tz, "start").ms : msOf(s)), s0 = at(e.start.dateTime), e0 = at(e.end.dateTime);
    if (all !== !!e.isAllDay && !(a.start && (a.end || all))) throw new Say("Not done: say when it begins and ends now, in \"start\" and \"end\".");
    let s = a.start ? when(a.start, tz, "start") : { ms: s0, day: all }, n = a.end ? when(a.end, tz, "end") : null; if (s.day !== all || (n && n.day !== all)) throw new Say(all ? "Not done: for a whole day give only days, like 2026-12-28." : "Not done: \"start\" and \"end\" need a time too, like 2026-12-28T10:05.");
    // (A series begins on its own first day: only its time of day is another one.)
    if (e.recurrence) {
      if (all || e.isAllDay) throw new Say("Not done: the days of a whole series can’t be changed here. Cancel it and make a new one.");
      const on = (ms, day = s0) => when(dayOf(day, tz) + "T" + wall(ms, tz).slice(11), tz, "start").ms, over = dayOf(s0, tz) !== dayOf(e0 - 1, tz) && a.end && !a.start && on(n.ms) <= s0; // (It goes over midnight, and still does.)
      const long = !a.end ? e0 - s0 : a.start ? n.ms - s.ms : on(n.ms, over ? nextDay(s0, tz) : s0) - s0; s = { ms: a.start ? on(s.ms) : s0 }; n = { ms: s.ms + long };
      // (Looked at from far away it may be another day there: then it would be moved to a day it doesn't repeat on.)
      const p = e.recurrence.pattern || {}, wd = WEEK[new Date(dayOf(s.ms, tz) + "T00:00:00Z").getUTCDay()]; if (p.type === "weekly" && (p.daysOfWeek || []).length && !p.daysOfWeek.some((d) => small(d) === wd)) throw new Say("Not done: in the time zone " + tz + " this series falls on a " + wd[0].toUpperCase() + wd.slice(1) + ", but it repeats on " + p.daysOfWeek.join(", ") + ". Give its times in the time zone it was made in.");
      // (A day it doesn't fall on is asked for because the days are meant to change, and the card says that day. Only the time would have: so nothing is done.)
      if (a.start ? !falls(p, when(a.start, tz, "start").ms, tz) : !falls(p, when(a.end, tz, "end").ms - 1, tz) && !falls(p, when(a.end, tz, "end").ms - DAY, tz)) throw new Say("Not done: that isn’t a day of this series, and the days of a whole series can’t be changed here, only its time. Repeats: " + repeatSaid(e.recurrence) + ". For another time give one of its own days with the new time; for other days cancel it and make a new one.");
    }
    const end = n ? (all ? nextDay(n.ms, tz) : n.ms) : all ? (e.isAllDay ? when(new Date(Date.parse(dayOf(s.ms, tz) + "T00:00:00Z") + Math.round((e0 - s0) / DAY) * DAY).toISOString().slice(0, 10), tz, "end").ms : nextDay(s.ms, tz)) : s.ms + (e0 - s0); if (end <= s.ms) throw new Say("Not done: it ends before it begins.");
    Object.assign(out, stamped(s.ms, end, all, tz, e.recurrence));
  }
  if ((a.add_people || []).length || (a.remove_people || []).length) {
    const gone = recipients(a.remove_people, "remove_people").map((x) => x.emailAddress.address.toLowerCase()), here = new Set(had.map((x) => String(x.emailAddress.address).toLowerCase())), missing = gone.filter((x) => !here.has(x)); if (missing.length) throw new Say("Not done: " + missing.join(", ") + " isn’t invited to it.");
    out.attendees = [...had.filter((x) => !gone.includes(String(x.emailAddress.address).toLowerCase())).map((x) => ({ emailAddress: x.emailAddress, type: x.type || "required" })), ...recipients(a.add_people, "add_people").filter((x) => !here.has(x.emailAddress.address.toLowerCase())).map((x) => ({ ...x, type: "required" }))];
  }
  // (An online meeting's way in stands in its words: without it there nobody could join.)
  if (a.body !== undefined && a.body !== null) out.body = e.isOnlineMeeting ? above(a.body, e.body) : { contentType: "Text", content: a.body };
  if (a.reminder_minutes !== undefined && a.reminder_minutes !== null) Object.assign(out, { isReminderOn: true, reminderMinutesBeforeStart: a.reminder_minutes }); if (!Object.keys(out).length) throw new Say("Not done: say what is to change.");
  // (A reminder is the account's own; with other people alone only those hear of it.)
  const keys = Object.keys(out), mine = keys.every((k) => /^(?:isReminderOn|reminderMinutesBeforeStart)$/.test(k)), few = keys.every((k) => k === "attendees");
  const now = await g.patch(e.at, out, ID), told = !mine && ((out.attendees || had).length || had.length); return "Changed" + (e.recurrence ? " for the whole series" : "") + ": “" + titled((now && now.subject) || out.subject || e.subject, NO_TITLE) + "”" + (now && now.start ? ", " + whenSaid(now, tz) + " (" + tz + ")" : "") + "." + (told ? (few ? " Outlook tells those who are new or no longer invited." : " Outlook tells the people who are invited.") : "") + "\nId: " + e.id;
}
async function cancel(g, a) {
  const e = await event(g, a), had = others(e), name = "“" + (e.subject || NO_TITLE) + "”" + (e.recurrence ? ", the whole series," : ""); if (e.isOrganizer === false && !e.isCancelled) throw new Say("Not done: " + person(e.organizer) + " organizes it, so only they can cancel it. To say that the person isn’t coming use answer_invite.");
  if (had.length && e.isOrganizer !== false && !e.isCancelled) { await g.post(e.at + "/cancel", a.comment ? { comment: a.comment } : {}, { as: "none" }); return name + " is cancelled, and " + had.map(person).join(", ") + (had.length === 1 ? " was" : " were") + " told" + (a.comment ? ", with the words given" : "") + "."; }
  await g.del(e.at); return name + " is taken out of " + (e.cal.name ? "“" + e.cal.name + "”" : "the calendar") + "." + (e.cal.shared || e.seriesMasterId ? "" : " It is in Outlook’s Deleted Items.");
}
async function answer(g, a) {
  const e = await event(g, a); if (e.isOrganizer) throw new Say("Not done: this account organizes it itself. To change or cancel it use change_event or cancel_event."); if (e.isCancelled) throw new Say("Not done: that event was cancelled. To take it out of the calendar use cancel_event.");
  await g.post(e.at + "/" + { yes: "accept", maybe: "tentativelyAccept", no: "decline" }[a.answer], { sendResponse: true, ...(a.comment ? { comment: a.comment } : {}) }, { as: "none" })
    .catch((x) => { throw x.status === 400 && /response/i.test(x.message) ? new Say("Not done: its organizer asked for no answers.") : x; });
  return "Answered " + { yes: "yes", maybe: "maybe", no: "no" }[a.answer] + " to “" + (e.subject || NO_TITLE) + "”" + (e.recurrence ? ", the whole series" : "") + ". " + person(e.organizer) + " was told" + (a.comment ? ", with the words given" : "") + ".";
}

// ── THE TOOLS ──
const str = (description, more = {}) => ({ type: "string", description, ...more }), TZ = str("The person's time zone, like Europe/Lisbon."), addresses = (description) => ({ type: "array", items: { type: "string" }, maxItems: 100, description });
const IDS = { id: str("The event's id, from list_events."), title: str("Its title, as it was given. It is checked."), whole_series: { type: "boolean", description: "true: every one of an event that repeats. Left out: only this one." } }, CAL = str("The calendar it is in, by its name from list_calendars. Left out: the main one.");
const REPEAT = { type: "object", description: "For an event that repeats.", properties: { every: str("How often.", { enum: ["day", "week", "month", "year"] }), interval: { type: "integer", minimum: 1, maximum: 99, description: "2 for every other week, and so on." }, days: { type: "array", items: { type: "string", enum: WEEK }, maxItems: 7, description: "For every week: on which days. \"start\" is on the first of them." }, until: str("Its last day, like 2027-06-30."), times: { type: "integer", minimum: 1, maximum: 999, description: "Or how many times in all." } }, required: ["every"] };
const MAKE = { title: str("Its title.", { maxLength: 255 }), start: str("When it begins, like 2026-12-28T10:05, or a day for a whole day."), end: str("When it ends, like 2026-12-28T11:00. For a whole day: its last day."), time_zone: TZ, all_day: { type: "boolean", description: "true: a whole day, or several." }, location: str("Where it is.", { maxLength: 1000 }), body: str("What is written in it, as plain text.", { maxLength: 100_000 }), repeat: REPEAT, reminder_minutes: { type: "integer", minimum: 0, maximum: 40_320, description: "A reminder this many minutes before." }, show_as: str("How the time is shown to others.", { enum: ["free", "tentative", "busy", "oof", "workingElsewhere"] }), calendar: CAL };
export const CALENDAR = [
  { name: "list_calendars", title: "List the calendars", read: true, run: listCalendars, description: "All calendars of the person, and those others shared with them, with what can be done in each.", input: { properties: {} } },
  { name: "list_events", title: "List calendar events", read: true, run: list, description: "The events of a calendar between two days, with each one's title and id, which the other calendar tools take.", input: { properties: { from: str("The first day, or a day and a time, like 2026-12-28."), to: str("The last day (it counts too), or a day and a time."), time_zone: TZ, query: str("Only events with these words in their title, place, text or people."), calendar: CAL }, required: ["from", "to", "time_zone"] } },
  { name: "read_event", title: "Read a calendar event", read: true, run: read, description: "One event in full: when, where, who is invited and what they answered, how to join, and its text.", input: { properties: { id: IDS.id, title: IDS.title, time_zone: TZ, calendar: CAL, from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long text: go on from here." } }, required: ["id", "title", "time_zone"] } },
  { name: "find_free_time", title: "Find free time", read: true, run: free, description: "When there is nothing in the calendar. With a work or school account also when other people in the company are free.", input: { properties: { from: str("The first day to look at."), to: str("The last day to look at, at most 31 days later."), time_zone: TZ, minutes: { type: "integer", minimum: 5, maximum: 1440, description: "How long it has to be (30 when left out)." }, day_start: str("Not before this time of day (09:00 when left out)."), day_end: str("Not after this time of day (18:00 when left out)."), weekends: { type: "boolean", description: "true: Saturdays and Sundays too." }, with: addresses("Work accounts: other people who have to be free too, as email addresses."), calendar: CAL }, required: ["from", "to", "time_zone"] } },
  { name: "create_event", title: "Create an event", run: make, description: "Puts an event in a calendar. Nobody is invited: for that use invite_people.", input: { properties: MAKE, required: ["title", "start", "time_zone"] } },
  { name: "invite_people", title: "Send an invite", run: invite, description: "Puts an event in the calendar and sends an invite to the people given.", input: { properties: { ...MAKE, people: addresses("Who is invited, as email addresses."), optional_people: addresses("Who can come but doesn't have to.") }, required: ["title", "start", "time_zone"] } },
  { name: "change_event", title: "Change an event and send updates", run: change, description: "Changes an event this account organizes. Left out things stay as they are; with a new start alone it stays as long as it was. People who are invited are told by Outlook.", input: { properties: { ...IDS, new_title: str("Its new title.", { maxLength: 255 }), start: MAKE.start, end: MAKE.end, time_zone: TZ, all_day: MAKE.all_day, location: str("Where it is now. Empty: nowhere.", { maxLength: 1000 }), body: str("Its new text, in place of the old.", { maxLength: 100_000 }), add_people: addresses("Who is invited too."), remove_people: addresses("Who is no longer invited."), reminder_minutes: MAKE.reminder_minutes, calendar: CAL }, required: ["id", "title", "time_zone"] } },
  { name: "cancel_event", title: "Delete an event, or cancel it and send word", del: true, run: cancel, description: "Takes an event this account organizes out of the calendar. If people are invited, it is cancelled for them too and they are told.", input: { properties: { ...IDS, comment: str("What to tell the people who are invited.", { maxLength: 5000 }), calendar: CAL }, required: ["id", "title"] } },
  { name: "answer_invite", title: "Reply to an invite", run: answer, description: "Answers an invite from somebody else. Its organizer is told.", input: { properties: { ...IDS, answer: str("The answer.", { enum: ["yes", "maybe", "no"] }), comment: str("Words to send with it.", { maxLength: 5000 }), calendar: CAL }, required: ["id", "title", "answer"] } },
];
