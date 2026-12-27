// WHICH DAYS A MATE'S TASK IS ON (2026-12-27; public/mate-schedule.js, mateWeek): every kind of time, across the ends of months and years
// and both clock changes, in the person's own time zone; a day that is gone shows only what is known. Checked against the server's own
// reckoning (container/gloopy-schedule.mjs), which is what really starts them.
process.env.TZ = "America/New_York";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { nextRun } from "../container/gloopy-schedule.mjs";
const w = { window: {}, document: {}, Intl, Date, Math, Number, String, Array }; vm.runInNewContext(readFileSync(new URL("../public/mate-schedule.js", import.meta.url), "utf8"), w);
const { runsIn, dayOf } = w.window.mateWeek, NY = "America/New_York", H = 36e5, D = 864e5, plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const day = (y, m, d) => new Date(y, m - 1, d), show = (t) => { const d = new Date(t); return d.getMonth() + 1 + "/" + d.getDate() + " " + d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0"); };
/** Seven days from `s`, each as its tasks' ids. */
const week = (s, tasks, o = {}, log = []) => Array.from({ length: 7 }, (_, i) => [...dayOf(+plus(s, i), +plus(s, i + 1), tasks, log, { now: o.now ?? +s, zone: NY, ...o })]);
const ids = (w) => w.map((d) => d.map((o) => o.x.id).join("")).join("|"), T = (id, o) => ({ id, name: id, since: 1, tz: NY, ...o });

test("MW1 every kind of time is on its own days, across the end of a year and a month", () => {
  const s = day(2026, 12, 27), l = [T("d", { every: "day", time: "07:00" }), T("w", { every: "weekday", time: "08:00" }), T("k", { every: "week", days: ["sun", "wed"], time: "09:00" }), T("m", { every: "month", day: 1, time: "10:00" }), T("h", { every: "hours", hours: 3, anchor: +s - 5 * D }), T("o", { once: true, next: +day(2027, 1, 2) + 11 * H })];
  assert.equal(ids(week(s, l)), "dkh|dwh|dwh|dwkh|dwh|dwmh|doh"); // (The one for every few hours last.)
  assert.equal(ids(week(day(2027, 2, 28), [T("a", { every: "month", day: 28, time: "23:59" }), T("b", { every: "month", day: 1, time: "00:00" })])), "a|b|||||", "February's last day, March's first");
});

test("MW2 the week says the same times as the server's own reckoning, on both clock changes and for a task made in another time zone", () => {
  for (const [name, s] of [["spring", day(2027, 3, 14)], ["autumn", day(2026, 11, 1)], ["year", day(2026, 12, 27)]]) for (const tz of [NY, "Europe/London", "Asia/Kolkata", "Pacific/Auckland", "UTC"]) for (const spec of [{ every: "day", time: "02:30" }, { every: "day", time: "23:30" }, { every: "weekday", time: "00:15" }, { every: "week", days: ["mon", "sat"], time: "01:30" }, { every: "month", day: 1, time: "02:00" }]) {
    const from = +s, to = +plus(s, 7), want = []; for (let t = from - 1, n = 0; n < 20; n++) { t = nextRun({ ...spec, tz }, t); if (!(t < to)) break; want.push(t); }
    assert.deepEqual([...runsIn({ ...spec, tz }, from, to, NY)].map(show), want.map(show), [name, tz, JSON.stringify(spec)].join(" "));
  }
  assert.equal(week(day(2027, 3, 14), [T("a", { every: "day", time: "08:00" })]).every((d) => d.length === 1 && new Date(d[0].at).getHours() === 8), true, "8 o'clock stays 8 o'clock");
});

test("MW3 a zone the browser does not know, a time that cannot be read and a last day", () => {
  const s = day(2026, 12, 27); assert.equal(ids(week(s, [T("a", { every: "day", time: "08:00", tz: "Not/AZone" })])), "a|a|a|a|a|a|a"); assert.equal(ids(week(s, [T("a", { every: "day", time: "", next: +s + 30 * H })])), "|a|||||");
  assert.equal(ids(week(s, [T("a", { every: "day", time: "23:30", until: "2026-12-29" }), T("h", { every: "hours", hours: 12, anchor: +s - D, until: "2026-12-28" })])), "ah|ah|a||||"); assert.equal(ids(week(s, [T("h", { every: "hours", hours: 12 })])), "||||||");
});

test("MW4 a day that is gone shows what ran and what is known to have been set, never more", () => {
  const s = day(2026, 12, 27), now = +day(2026, 12, 30) + 12 * H, x = T("a", { every: "day", time: "08:00" }), wk = (o, log = []) => ids(week(s, [{ ...x, ...o }], { now }, log));
  assert.equal(wk({ since: +day(2026, 12, 28) + 9 * H }), "||a|a|a|a|a", "set on Monday at 9: Tuesday's is known, Sunday's and Monday's are not"); assert.equal(wk({ since: 0 }), "||||a|a|a", "since when is not known: only what is to come");
  assert.equal(wk({ since: 0 }, [{ id: "a", at: +day(2026, 12, 27) + 8 * H, result: "ran" }, { id: "a", at: +day(2026, 12, 28) + 8 * H, result: "test" }, { id: "a", at: +day(2026, 12, 29) + 8 * H, result: "skipped", why: "Off" }]), "a||a||a|a|a", "what it did is known; a try by hand is not one of its days");
  assert.equal(wk({ since: 0 }, [1, 2, 3].map((h) => ({ id: "a", at: +day(2026, 12, 27) + h * H, result: "ran" }))), "a||||a|a|a", "once a day");
  const off = week(s, [{ ...x, paused: true }], { now }, [{ id: "a", at: +day(2026, 12, 28) + 8 * H, result: "ran" }]); assert.equal(ids(off), "|a||a|a|a|a"); assert.deepEqual(off.map((d) => d.map((o) => o.off)).flat(), [false, true, true, true, true], "off from today on; Monday it did run");
});

test("MW5 one for a single time stays on its day once it ran; all of them off is every cloud one off; order is by time, then name", () => {
  const s = day(2026, 12, 27), now = +s + 5 * D, log = [{ id: "z", name: "Call mom", at: +s + 9 * H, result: "ran", once: true, chat: "gloopy-x" }], [sun] = week(s, [], { now }, log);
  assert.deepEqual([sun[0].x.id, sun[0].x.name, sun[0].x.chat, sun[0].x.gone, sun[0].off], ["z", "Call mom", "gloopy-x", true, false]); assert.equal(ids(week(s, [], { now }, [{ ...log[0], once: undefined }])), "||||||", "one deleted since is not brought back");
  const [d] = week(s, [T("b", { every: "day", time: "08:00" }), T("a", { every: "day", time: "08:00" }), T("h", { every: "hours", hours: 1, anchor: +s - D }), T("c", { every: "day", time: "07:59", here: true })], { paused: true }); assert.equal(d.map((o) => o.x.id + (o.off ? "-" : "+")).join(" "), "c+ a- b- h-");
});
