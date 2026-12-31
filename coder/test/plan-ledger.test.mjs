// ONE ACCOUNT'S PLAN AND USE (2026-12-25): the month, the packs, whose use it was, and what may finish.
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/plan-ledger.mjs";
import { PLAN, PLANS, MARKUP, MARGIN, YEAR_PAYS, yearSave, seatMonthOf, monthOf, packOf, priceOf, moveOf, money, dollars, DAY_MS } from "../src/plan-config.mjs";

const T = Date.UTC(2027, 0, 1), END = T + 31 * DAY_MS, M = monthOf("pro"), W = M * 0.4, PACK = packOf();
const member = (status = "active", more = {}) => { const s = L.fresh(); s.customer = "cus"; L.apply(s, { seq: 1, customer: "cus", sub: { id: "s", status, plan: "pro", every: "month", start: T, end: END, ...more } }, T); return s; };
let k = 0;
const use = (s, ticks, now, o = {}) => { const id = "c" + k++; const r = L.open(s, { id, est: 1, ...o }, now); if (r.ok) L.close(s, { id, ticks }, now); return r; };

test("no plan: nothing starts, everything is told plainly; a plan that ended says so", () => {
  const s = L.fresh();
  assert.deepEqual(use(s, 1, T).stop, { which: "none", resetsAt: 0, more: false }); assert.equal(L.view(s, T).state, "none");
  const m = member("active"); L.apply(m, { seq: 2, customer: "cus", sub: null }, T);
  assert.equal(L.view(m, T).state, "ended"); assert.equal(L.may(m, {}, T).stop.which, "ended");
});
test("a plan that ends while work is under way: it finishes, within the same bounds", () => {
  const s = member("ending"); use(s, 1, END - 1000, { turn: "a" });
  assert.ok(use(s, PLAN.finishOver, END + 1, { turn: "a" }).ok); assert.ok(!use(s, 1, END + 2, { turn: "a" }).ok);
});
test("only the month counts: all of it may go in one day, and then it is over till the next", () => {
  const s = member();
  assert.ok(use(s, M - 1, T).ok); assert.ok(use(s, 1, T + DAY_MS).ok);
  const e = use(s, 1, T + 21 * DAY_MS); assert.equal(e.stop.which, "month"); assert.equal(e.stop.resetsAt, END); assert.equal(e.stop.more, true);
  assert.ok(use(s, 1, END + 1).ok); assert.ok(!/week/.test(JSON.stringify([L.view(s, END + 2), s])));
});
test("a record from before, with its week: the week is dropped, and used up it no longer stops anything", () => {
  const s = member(); use(s, W, T); s.week = { start: T, used: W }; delete s.month.mates;
  assert.ok(use(s, 5, T + DAY_MS).ok); assert.equal(s.week, undefined); assert.equal(s.month.used, W + 5);
});
test("each side's part of the month: Mates' own calls, voice and pictures; Coder's; they add up to what is shown", () => {
  const s = member(), pc = (x) => Math.round(M * x / 100);
  use(s, pc(10), T, { who: "coder" }); use(s, pc(5), T, { who: "mate" }); use(s, pc(3), T, { who: "voice" }); use(s, pc(2), T, { who: "media" }); use(s, pc(1), T, { who: "lines" }); use(s, pc(4), T, { who: "media", side: "coder" });
  assert.equal(L.view(s, T).month.used, 25); assert.deepEqual(L.view(s, T).split, { mates: 11, coder: 14 });
  for (let i = 0; i < 60; i++) { use(s, pc(1) / 3 + i, T + i, { who: i % 3 ? "mate" : "coder" }); const v = L.view(s, T + i); assert.equal(v.split.mates + v.split.coder, v.month.used); }
  assert.deepEqual(L.view(s, END + 1).split, { mates: 0, coder: 0 }); assert.deepEqual(L.view(member(), T).split, { mates: 0, coder: 0 });
  // (A chat known to be a Mate's, asked for under Coder's name.)
  const t = member(); t.mates = ["gloopy-1"]; use(t, pc(8), T, { who: "coder", turn: "gloopy-1" }); assert.deepEqual(L.view(t, T).split, { mates: 8, coder: 0 });
});
test("a month begun before the two were counted apart is split by what its days say", () => {
  const s = member(); use(s, M * 0.3, T, { who: "coder" }); use(s, M * 0.1, T + DAY_MS, { who: "mate" }); use(s, M * 0.1, T + 2 * DAY_MS, { who: "voice" }); delete s.month.mates;
  assert.deepEqual(L.view(s, T + 3 * DAY_MS).split, { mates: 20, coder: 30 });
  const t = member(); use(t, M / 10, T); t.days = {}; delete t.month.mates; assert.deepEqual(L.view(t, T).split, { mates: 0, coder: 10 }, "nothing known: Coder's");
});
test("a new month starts everything again, also when the news of the payment is late, but not for ever", () => {
  const s = member(); use(s, W, T + 29 * DAY_MS);
  assert.equal(L.view(s, END + 1).month.used, 0);
  assert.ok(use(s, 5, END + 1).ok);
  L.apply(s, { seq: 2, customer: "cus", sub: { id: "s", status: "active", start: END, end: END + 28 * DAY_MS } }, END + 2);
  assert.equal(s.month.used, 5, "what was used while waiting is kept");
  assert.ok(!L.may(member(), {}, END + L.LATE_NEWS_MS).ok);
});
test("work under way when the limit is reached finishes; new work does not start; finishing has an end", () => {
  const s = member();
  use(s, M - 1, T, { turn: "a" }); use(s, 1, T, { turn: "a" });
  assert.ok(use(s, 10, T + 60_000, { turn: "a" }).ok);
  assert.ok(!use(s, 10, T + 60_000, { turn: "b" }).ok); assert.ok(!L.may(s, {}, T + 60_000).ok);
  assert.ok(!use(s, 10, T + PLAN.finishMs, { turn: "a" }).ok, "half an hour later");
  use(s, PLAN.finishOver, T + 60_000, { turn: "a" });
  assert.ok(!use(s, 10, T + 61_000, { turn: "a" }).ok, "and not past its money");
});
test("packs come after what is included, oldest first, and don't end with the month", () => {
  const s = member(); const pack = (id, at, gone) => ({ id, session: "x" + id, cents: 1000, at, gone });
  L.apply(s, { seq: 2, customer: "cus", sub: s.sub, packs: [pack("p2", T + 2), pack("p1", T + 1)] }, T);
  use(s, M + 7, T); assert.equal(s.packs[0].id, "p1"); assert.equal(s.packs[0].left, PACK - 7); assert.equal(s.month.used, M);
  L.apply(s, { seq: 3, customer: "cus", sub: s.sub, packs: [pack("p1", T + 1, true), pack("p2", T + 2)] }, T);
  assert.equal(L.room(s, T).left, PACK, "one given back holds nothing, the other is not filled again");
  L.apply(s, { seq: 4, customer: "cus", sub: null, packs: [pack("p2", T + 2)] }, T);
  assert.ok(L.may(s, {}, END + 90 * DAY_MS).ok);
});
test("a failed payment: seven days as before, then paused; a dispute pauses at once; cancelled runs to its end", () => {
  const p = member("past_due"); assert.equal(L.view(p, T + 13 * DAY_MS).state, "past_due"); assert.ok(L.may(p, {}, T + 13 * DAY_MS).ok);
  const x = L.may(p, {}, T + 14 * DAY_MS); assert.equal(x.stop.which, "past_due"); assert.equal(L.view(p, T + 14 * DAY_MS).state, "unpaid");
  const d = member("disputed"); assert.equal(L.may(d, {}, T).stop.which, "stopped");
  const c = member("ending"); assert.ok(L.may(c, {}, END - 1).ok); assert.ok(!L.may(c, {}, END).ok);
});
test("an older reading of the payment service never takes the place of a newer one, nor another customer's", () => {
  const s = member(); L.apply(s, { seq: 9, customer: "cus", sub: { id: "s", status: "ending", start: T, end: END } }, T);
  L.apply(s, { seq: 8, customer: "cus", sub: { id: "s", status: "active", start: T, end: END } }, T); assert.equal(s.sub.status, "ending");
  assert.equal(L.apply(s, { seq: 20, customer: "other", sub: null }, T).ok, false); assert.equal(s.sub.status, "ending");
});
test("buying: off until switched on, never over the person's own monthly limit, two taps make one page", () => {
  const s = member(), u = T + 30 * 60_000;
  assert.equal(L.tryBuy(s, { kind: "pack", until: u }, T).why, "off");
  assert.equal(L.setMore(s, { cap: 5 }).ok, false); assert.equal(L.setMore(s, { cap: PLAN.packCapMax + 1 }).ok, false);
  L.setMore(s, { on: true });
  const a = L.tryBuy(s, { kind: "pack", until: u }, T), b = L.tryBuy(s, { kind: "pack", until: u + 9 }, T + 100);
  assert.equal(a.n, b.n); assert.equal(b.until, u); L.tried(s, { n: a.n, session: "cs1" });
  const c = L.tryBuy(s, { kind: "pack", until: u }, T + 60_000); assert.ok(c.ok); assert.notEqual(c.n, a.n);
  L.tried(s, { n: c.n, session: "cs2" });
  L.apply(s, { seq: 2, customer: "cus", sub: s.sub, packs: [{ id: "p", session: "cs2", cents: 1000, at: T + 61_000 }] }, T + 62_000);
  assert.equal(L.tryBuy(s, { kind: "pack", until: u }, T + 90_000).why, "cap"); assert.equal(L.view(s, T + 90_000).more.spent, 1000);
  assert.equal(L.tryBuy(s, { kind: "plan", what: "max-year", until: u }, T).why, "have");
  assert.equal(L.tryBuy(member("past_due"), { kind: "pack", until: u }, T).why, "plan");
});
test("the page is told shares and times, never what the AI costs", () => {
  const s = member(); use(s, W / 2, T, { who: "mate" }); use(s, W / 2, T, { who: "coder" });
  const v = L.view(s, T); assert.deepEqual(v.month, { used: 40, resetsAt: END }); assert.deepEqual(v.split, { mates: 20, coder: 20 }); assert.deepEqual(v.parts, { mate: 50, coder: 50 });
  assert.ok(!JSON.stringify(v).includes(String(W)));
  const t = member(); use(t, 5, T); assert.equal(L.view(t, T).month.used, 1, "a little used is not nothing");
});

test("the numbers: a dollar of use is sold for $1.50, five, ten and twenty-five times the use, a year for ten months' price", () => {
  assert.equal(MARKUP, 0.5); assert.deepEqual(PLANS.map((p) => monthOf(p.id)), [13.33, 66.67, 133.33, 333.33].map(dollars), "a price is one and a half times what it holds, to the cent");
  assert.equal(PACK, dollars(6.67)); assert.equal(monthOf("pro", 0), dollars(20), "at cost"); assert.equal(monthOf("max", 0.25), dollars(75)); assert.ok(Math.abs(MARGIN - 1 / 3) < 1e-12);
  assert.equal(seatMonthOf("standard"), monthOf("pro"), "the use of Pro"); assert.equal(seatMonthOf("premium"), monthOf("max"), "the use of Max"); assert.equal(seatMonthOf("premium_plus"), monthOf("ultra"));
  assert.equal(YEAR_PAYS, 10); assert.equal(yearSave(), 17); assert.deepEqual(PLANS.map((p) => money(priceOf(p.id, "year"))), ["$200", "$1,000", "$2,000", "$5,000"]);
});
test("which changes are made at once and which wait for the end of what is paid", () => {
  const x = (a, b) => { const [p, e] = a.split("-"), [q, f] = b.split("-"); return moveOf({ plan: p, every: e }, { plan: q, every: f }); };
  for (const [a, b] of [["pro-month", "max-month"], ["pro-month", "pro-year"], ["max-year", "ultra-year"], ["pro-month", "ultra-year"]]) assert.equal(x(a, b), "now", a + " " + b);
  for (const [a, b] of [["max-month", "pro-month"], ["max-year", "pro-year"], ["pro-year", "pro-month"], ["pro-year", "ultra-month"], ["max-month", "pro-year"]]) assert.equal(x(a, b), "later", a + " " + b);
  assert.equal(x("max-year", "max-year"), "same");
});
test("a bigger plan in the middle of a month holds the difference for the days left, as its price does; the next month all of it", () => {
  const s = member(), half = T + 15.5 * DAY_MS; use(s, W, T); L.apply(s, { seq: 2, customer: "cus", sub: { ...s.sub, plan: "max" } }, half);
  assert.equal(s.month.max, dollars(40)); assert.equal(s.month.used, W); L.roll(s, half + DAY_MS); assert.equal(s.month.max, dollars(40), "added once"); assert.equal(L.room(s, half).left, dollars(40) - W);
  L.roll(s, END + 1); assert.equal(s.month.max, monthOf("max"));
});
test("a margin changed later counts from the next month, not in the middle", () => {
  const s = member(); L.roll(s, T); Object.assign(s.month, { margin: 0.5, full: dollars(10), max: dollars(10) }); L.roll(s, T + DAY_MS); assert.equal(s.month.max, dollars(10));
  L.apply(s, { seq: 2, customer: "cus", sub: { ...s.sub, plan: "max" } }, T); assert.equal(s.month.max, dollars(50), "a change of plan keeps the month's own margin"); L.roll(s, END + 1); assert.equal(s.month.max, monthOf("max"));
});
test("paid by the year: the use comes month by month from the day it started, never a year's at once; it runs to the end of the year", () => {
  const S0 = Date.UTC(2027, 0, 31, 15), YE = Date.UTC(2028, 0, 31, 15), s = L.fresh(); s.customer = "cus"; const sub = { id: "s", status: "active", plan: "pro", every: "year", start: S0, end: YE }; L.apply(s, { seq: 1, customer: "cus", sub }, S0);
  assert.equal(L.view(s, S0).month.resetsAt, Date.UTC(2027, 1, 28, 15), "the 31st: the last day of a shorter month"); assert.equal(s.month.max, M);
  let sum = 0, months = new Set(); for (let t = S0; t < YE; t += DAY_MS) { L.roll(s, t); months.add(s.month.start); if (use(s, W / 2, t).ok) sum += W / 2; } assert.equal(months.size, 12); assert.ok(sum <= 12 * M * 1.2, String(sum / M));
  L.apply(s, { seq: 2, customer: "cus", sub: { ...sub, status: "ending" } }, YE - DAY_MS); assert.equal(L.view(s, YE - 1).state, "ending"); assert.equal(L.view(s, YE).state, "ended"); assert.equal(L.view(s, YE - 1).end, YE);
  L.apply(s, { seq: 3, customer: "cus", sub: { ...sub, start: YE, end: Date.UTC(2029, 0, 31, 15) } }, YE + 5); assert.equal(s.month.start, YE); assert.equal(s.month.used, 0);
});
test("from the month to the year in the middle: a new month starts; what was used past the days gone by comes along", () => {
  const s = member(), day10 = T + 10 * DAY_MS, year = { ...s.sub, every: "year", start: day10, end: day10 + 365 * DAY_MS }; use(s, W, T); use(s, W, T + 8 * DAY_MS);
  L.apply(s, { seq: 2, customer: "cus", sub: year }, day10); assert.equal(s.month.used, Math.round(2 * W - (M * 10) / 31)); assert.equal(s.month.max, M);
  const q = member(); use(q, 5, T); L.apply(q, { seq: 2, customer: "cus", sub: year }, day10); assert.equal(q.month.used, 0);
});
test("not paid yet: a renewal holds little whatever the plan, a bigger plan isn't given, a payment that fails in the middle has its own days", () => {
  const s = member("past_due", { plan: "ultra" }); assert.equal(L.room(s, T).left, PLAN.graceMost); L.apply(s, { seq: 2, customer: "cus", sub: { ...s.sub, status: "active" } }, T); assert.equal(L.room(s, T).left, monthOf("ultra"));
  const t = member(), at = T + 20 * DAY_MS; L.apply(t, { seq: 2, customer: "cus", sub: { ...t.sub, status: "past_due", plan: "ultra" } }, at); assert.equal(t.sub.plan, "pro"); assert.equal(L.view(t, at).state, "past_due"); assert.equal(L.view(t, at).graceUntil, at + 14 * DAY_MS);
  L.apply(t, { seq: 3, customer: "cus", sub: { ...t.sub, status: "past_due" } }, at + DAY_MS); assert.equal(L.view(t, at).graceUntil, at + 14 * DAY_MS, "asked again, it doesn't start again");
});
test("a dear call starts only when all of what it will cost is left, also side by side, and is told so", () => {
  const s = member(); use(s, M - dollars(1), T, { turn: "a" }); const dear = (id, c) => L.open(s, { id, est: dollars(c), whole: true, turn: "a" }, T);
  assert.ok(dear("v1", 0.8).ok); const no = dear("v2", 0.8); assert.equal(no.ok, false); assert.equal(no.stop.short, true); assert.equal(no.stop.which, "month"); assert.ok(L.open(s, { id: "w", est: dollars(3) }, T).ok, "an answer's guess is only a guess");
  const f = L.fresh(); assert.ok(L.open(f, { id: "x", est: dollars(9), whole: true, free: true }, T).ok); assert.ok(L.open(L.fresh(), { id: "x", est: dollars(9), whole: true, quiet: true }, T).ok);
});
test("the record is the payer's; how much each person used is beside it", () => {
  const s = member(); use(s, 5, T, { by: "p1" }); use(s, 7, T, { by: "p2" }); use(s, 1, T, { by: "p1" }); assert.equal(s.month.used, 13); assert.equal(s.people.p1.used, 6); assert.equal(s.people.p2.used, 7);
  use(s, 3, END + 1, { by: "p1" }); use(s, 3, END + 2, { by: "p1" }); assert.equal(s.people.p1.used, 6, "a new month, counted anew");
});

test("more for one month, given once: the same gift twice adds once, it ends with its month, and a late one gives nothing", () => {
  const s = member(); use(s, M, T); assert.equal(L.may(s, {}, T).ok, false); assert.deepEqual(L.give(s, { key: "ask-1", ticks: dollars(5), month: T }, T), { ok: true, had: false }); assert.deepEqual(L.give(s, { key: "ask-1", ticks: dollars(5), month: T }, T + 5), { ok: true, had: true });
  assert.equal(L.room(s, T).left, dollars(5)); use(s, dollars(5), T); assert.equal(L.may(s, {}, T).ok, false); L.give(s, { key: "ask-2", ticks: dollars(3), who: "p2" }, T); assert.equal(L.extraOf(s, "p2"), dollars(3)); assert.equal(L.room(s, T).left, 0, "one person's is not everybody's");
  L.roll(s, END + 1); assert.equal(L.room(s, END + PLAN.soonMs + 1).left, M); assert.equal(L.extraOf(s, "p2"), 0); assert.equal(L.give(s, { key: "ask-3", ticks: 5, month: T }, END + 1).why, "month"); assert.equal(L.give(s, { key: "ask-1", ticks: 5 }, END + 1).had, true);
  for (const bad of [{ ticks: 5 }, { key: "x" }, { key: "x", ticks: -5 }]) assert.equal(L.give(s, bad, END + 1).why, "bad"); assert.equal(L.give(L.fresh(), { key: "x", ticks: 5 }, T).why, "none");
});
