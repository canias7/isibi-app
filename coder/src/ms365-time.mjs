// DAYS AND TIMES FOR THE MICROSOFT 365 TOOLS (2026-12-31). The AI gives and reads a wall clock in the person's time zone ("2026-12-28T10:05"); Graph is
// asked and answers in UTC, except for what is put in the calendar, which keeps a zone, or a weekly meeting would move when the clocks change.
import { okZone, localParts, zoned } from "../container/gloopy-schedule.mjs";
import { Say } from "./own-words.mjs";

const two = (n) => String(n).padStart(2, "0"), DAY = 86_400_000;
/** The zone as it was given, or a Say. `or`: taken when none was. */
export function zoneOf(tz, or = "") { const z = String(tz || or || ""); if (!okZone(z)) throw new Say("Not done: \"time_zone\" has to be the person’s time zone, like Europe/Lisbon or America/New_York."); return z; }
/** A day or a time the AI gave: { ms, day } (`day`: only a day was said, and ms is its start there). One with an offset or a Z is that very moment. */
export function when(s, tz, what) {
  const t = String(s || "").trim(), m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/i.exec(t);
  const [, y, mo, d, h = "0", mi = "0", sec = "00", at = ""] = m || [], real = m && new Date(Date.UTC(+y, mo - 1, +d)), ok = real && real.getUTCMonth() === mo - 1 && real.getUTCDate() === +d && +h < 24 && +mi < 60 && +sec < 60;
  if (!ok) throw new Say("Not done: \"" + what + "\" has to be a day like 2026-12-28, or a day and a time like 2026-12-28T10:05.");
  if (at) return { ms: Date.parse(y + "-" + mo + "-" + d + "T" + h + ":" + mi + ":" + sec + (/z/i.test(at) ? "Z" : at.slice(0, 3) + ":" + at.slice(-2))), day: false };
  return { ms: zoned(+y, +mo, +d, +h, +mi, tz) + sec * 1000, day: !m[4] };
}
/** The start of the day after this one, there. */
export function nextDay(ms, tz) { const p = localParts(ms, tz), n = new Date(Date.UTC(p.y, p.m - 1, p.d + 1)); return zoned(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), 0, 0, tz); }
/** "2026-12-28" and "2026-12-28T10:05", there. */
export const dayOf = (ms, tz) => { const p = localParts(ms, tz); return p.y + "-" + two(p.m) + "-" + two(p.d); };
export const wall = (ms, tz) => { const p = localParts(ms, tz); return dayOf(ms, tz) + "T" + two(p.h) + ":" + two(p.mi); };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Mon 2026-12-28 10:05", as the lists say it. */
export const said = (ms, tz) => DAYS[localParts(ms, tz).wd] + " " + wall(ms, tz).replace("T", " ");
export const saidDay = (day) => DAYS[new Date(day + "T00:00:00Z").getUTCDay()] + " " + day;
/** A moment as Graph writes it (with or without its zone, which is UTC wherever it isn't asked for another). */
export const msOf = (s) => { const t = String(s || ""); return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(t) ? t : t.replace(/(\.\d{3})\d*$/, "$1") + "Z"); };
/**
 * The day something is due (a task, a flagged mail), from what Graph says of it. It is kept as the midnight that begins that day: in UTC when it was written
 * here, in the person's own zone when it was in Outlook or To Do, and answered in UTC either way ("2026-12-27T23:00" is the 28th in Berlin).
 */
export function dueDay(d, tz = "UTC") {
  if (!d || !d.dateTime) return ""; if (d.timeZone && d.timeZone !== "UTC") return String(d.dateTime).slice(0, 10);
  const ms = msOf(d.dateTime), p = localParts(ms, tz); if (ms % DAY === 0) return new Date(ms).toISOString().slice(0, 10); if (!p.h && !p.mi) return dayOf(ms, tz);
  return new Date(ms + (new Date(ms).getUTCHours() >= 12 ? DAY / 2 : 0)).toISOString().slice(0, 10); // (Another zone's midnight: the nearest day.)
}
export const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

// (The IANA names Graph's calendar says it takes: its dateTimeTimeZone page. Others are not sure to be taken, so one of these with the same clock is sent.)
const TAKEN = "Europe/London Europe/Berlin Europe/Paris Europe/Budapest Europe/Warsaw Europe/Bucharest Europe/Kyiv Europe/Istanbul Europe/Kaliningrad Europe/Moscow America/New_York America/Chicago America/Denver America/Phoenix America/Los_Angeles America/Anchorage Pacific/Honolulu America/Halifax America/St_Johns America/Indiana/Indianapolis America/Mexico_City America/Chihuahua America/Santa_Isabel America/Guatemala America/Regina America/Bogota America/Caracas America/Asuncion America/Cuiaba America/La_Paz America/Santiago America/Sao_Paulo America/Argentina/Buenos_Aires America/Cayenne America/Godthab America/Montevideo America/Bahia Atlantic/Azores Atlantic/Cape_Verde Atlantic/Reykjavik Africa/Casablanca Africa/Lagos Africa/Windhoek Africa/Cairo Africa/Johannesburg Africa/Nairobi Asia/Beirut Asia/Damascus Asia/Jerusalem Asia/Amman Asia/Baghdad Asia/Riyadh Asia/Tehran Asia/Dubai Asia/Baku Asia/Tbilisi Asia/Yerevan Asia/Kabul Asia/Karachi Asia/Toshkent Asia/Kolkata Asia/Colombo Asia/Kathmandu Asia/Astana Asia/Dhaka Asia/Yekaterinburg Asia/Yangon Asia/Bangkok Asia/Novosibirsk Asia/Shanghai Asia/Krasnoyarsk Asia/Singapore Asia/Taipei Asia/Ulaanbaatar Asia/Irkutsk Asia/Tokyo Asia/Seoul Asia/Yakutsk Asia/Vladivostok Asia/Magadan Australia/Perth Australia/Adelaide Australia/Darwin Australia/Brisbane Australia/Sydney Australia/Hobart Indian/Mauritius Pacific/Port_Moresby Pacific/Guadalcanal Pacific/Auckland Pacific/Fiji Pacific/Tongatapu Pacific/Apia Pacific/Kiritimati Etc/GMT Etc/GMT+2 Etc/GMT+11 Etc/GMT+12 Etc/GMT-12".split(" ");
const KEPT = new Map();
/** The name to give Graph for this zone: itself, or one whose clock shows the same for the next two years; "" when there is none. */
export function graphZone(tz, now = Date.now()) {
  if (TAKEN.includes(tz) || tz === "UTC") return tz;
  if (!KEPT.has(tz)) {
    const same = (z, days) => days.every((d) => wall(now + d * DAY, z) === wall(now + d * DAY, tz)), few = [0, 91, 182, 273], all = Array.from({ length: 730 }, (_, i) => i);
    if (KEPT.size > 100) KEPT.clear();
    KEPT.set(tz, TAKEN.find((z) => okZone(z) && same(z, few) && same(z, all)) || "");
  }
  return KEPT.get(tz);
}
