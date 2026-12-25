// ONE ACCOUNT'S PLAN AND USE (2026-12-25): the month, the week, the packs, and what may finish.
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/plan-ledger.mjs";
import { PLAN, DAY_MS, WEEK_MS } from "../src/plan-config.mjs";

const T = Date.UTC(2027, 0, 1), END = T + 31 * DAY_MS, W = PLAN.month * PLAN.weekShare;
const member = (status = "active", more = {}) => { const s = L.fresh(); s.customer = "cus"; L.apply(s, { seq: 1, customer: "cus", sub: { id: "s", status, start: T, end: END, ...more } }, T); return s; };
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
test("a week holds its part of the month, starts again after seven days, and the month ends the rest", () => {
  const s = member();
  use(s, W, T);
  const r = use(s, 1, T + DAY_MS); assert.equal(r.stop.which, "week"); assert.equal(r.stop.resetsAt, T + WEEK_MS); assert.equal(r.stop.more, true);
  assert.ok(use(s, W, T + WEEK_MS).ok); assert.ok(use(s, PLAN.month - 2 * W, T + 2 * WEEK_MS).ok);
  const e = use(s, 1, T + 3 * WEEK_MS); assert.equal(e.stop.which, "month"); assert.equal(e.stop.resetsAt, END);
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
  use(s, W - 1, T, { turn: "a" }); use(s, 1, T, { turn: "a" });
  assert.ok(use(s, 10, T + 60_000, { turn: "a" }).ok);
  assert.ok(!use(s, 10, T + 60_000, { turn: "b" }).ok); assert.ok(!L.may(s, {}, T + 60_000).ok);
  assert.ok(!use(s, 10, T + PLAN.finishMs, { turn: "a" }).ok, "half an hour later");
  use(s, PLAN.finishOver, T + 60_000, { turn: "a" });
  assert.ok(!use(s, 10, T + 61_000, { turn: "a" }).ok, "and not past its money");
});
test("packs come after what is included, oldest first, and don't end with the month", () => {
  const s = member(); const pack = (id, at, gone) => ({ id, session: "x" + id, cents: 1000, at, gone });
  L.apply(s, { seq: 2, customer: "cus", sub: s.sub, packs: [pack("p2", T + 2), pack("p1", T + 1)] }, T);
  use(s, W + 7, T); assert.equal(s.packs[0].id, "p1"); assert.equal(s.packs[0].left, PLAN.pack - 7); assert.equal(s.week.used, W);
  L.apply(s, { seq: 3, customer: "cus", sub: s.sub, packs: [pack("p1", T + 1, true), pack("p2", T + 2)] }, T);
  assert.equal(L.room(s, T).left, PLAN.pack, "one given back holds nothing, the other is not filled again");
  L.apply(s, { seq: 4, customer: "cus", sub: null, packs: [pack("p2", T + 2)] }, T);
  assert.ok(L.may(s, {}, END + 90 * DAY_MS).ok);
});
test("a failed payment: seven days as before, then paused; a dispute pauses at once; cancelled runs to its end", () => {
  const p = member("past_due"); assert.equal(L.view(p, T + 6 * DAY_MS).state, "past_due"); assert.ok(L.may(p, {}, T + 6 * DAY_MS).ok);
  const x = L.may(p, {}, T + 7 * DAY_MS); assert.equal(x.stop.which, "past_due"); assert.equal(L.view(p, T + 7 * DAY_MS).state, "unpaid");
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
  assert.equal(L.tryBuy(s, { kind: "individual", until: u }, T).why, "have");
  assert.equal(L.tryBuy(member("past_due"), { kind: "pack", until: u }, T).why, "plan");
});
test("the page is told shares and times, never what the AI costs", () => {
  const s = member(); use(s, W / 2, T, { who: "mate" }); use(s, W / 2, T, { who: "coder" });
  const v = L.view(s, T); assert.deepEqual(v.month, { used: 40, resetsAt: END }); assert.equal(v.week.used, 100); assert.deepEqual(v.parts, { mate: 50, coder: 50 });
  assert.ok(!JSON.stringify(v).includes(String(W)));
  const t = member(); use(t, 5, T); assert.equal(L.view(t, T).month.used, 1, "a little used is not nothing");
});
