// WHAT RANDOM LIVES OF ACCOUNTS AND TEAMS FOUND (2026-12-31): two years of buying, changing, cancelling, declined cards, money given back and
// disputes, played against the rules. Each case here is one that ended differently from what the person had paid for.
import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS, PLAN, TICKS } from "../src/plan-config.mjs";
import { apply, close, fresh, open, room, view } from "../src/plan-ledger.mjs";
import { world } from "./team-fakes.mjs";

const HOUR = 3_600_000;
const run = (name, fn, more = {}) => test(name, async () => { const w = world({ more: { CODER_PLANS_ALL: "on", STRIPE_MANAGED: "off", ...more } }); try { await fn(w); } finally { w.end(); } });
const plan = async (p) => (await p.get("/plan?fresh=1")).d;
const buy = async (w, p, what = { plan: "pro", every: "month" }) => { const r = await p.post("/plan/checkout", { kind: "plan", ...what }); assert.equal(r.status, 200, JSON.stringify(r.d)); const c = w.stripe.pay(r.d.url); assert.ok(c); assert.equal((await plan(p)).state, "active"); return c; };
const over = (w) => { const s = w.stripe.subs.at(-1); w.forward(s.p.end * 1000 - w.clock() + 1000); };

run("a dispute about a plan that is over doesn't pause the next one", async (w) => {
  const ana = w.as("ana"), c = await buy(w, ana);
  w.stripe.fight(c, "needs_response"); assert.equal((await plan(ana)).state, "disputed");
  assert.equal((await ana.post("/plan/checkout", { kind: "plan", plan: "pro", every: "month" })).status, 409, "nothing is sold while the plan itself is disputed");
  assert.equal((await ana.post("/plan/cancel")).status, 200); over(w); w.stripe.renew();
  assert.equal((await plan(ana)).state, "ended");
  await buy(w, ana, { plan: "max", every: "month" });
  // (The bank says at last what became of the old payment: nothing of the new plan.)
  for (const how of ["lost", "won"]) { w.stripe.fight(c, how); assert.equal((await plan(ana)).state, "active", how); }
  // (Its own payment disputed pauses it, also one of an earlier month.)
  const own = w.stripe.charges.at(-1); over(w); w.stripe.renew(); w.stripe.fight(own, "needs_response"); assert.equal((await plan(ana)).state, "disputed");
});
run("the same for a team", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, state = async () => (await ana.get(url + "?fresh=1")).d.state, c = w.stripe.charges[0];
  w.stripe.fight(c, "needs_response"); assert.equal(await state(), "stopped");
  assert.equal((await ana.post(url + "/cancel")).status, 200); over(w); w.stripe.renew(); assert.equal(await state(), "ended");
  const r = await ana.post(url + "/checkout", { kind: "team", every: "month" }); assert.equal(r.status, 200, JSON.stringify(r.d)); assert.ok(w.stripe.pay(r.d.url));
  assert.equal(await state(), "active");
  w.stripe.fight(w.stripe.charges.at(-1), "needs_response"); assert.equal(await state(), "stopped");
});
run("a renewal that was declined holds little use, however late that is known", async (w) => {
  const ana = w.as("ana"), rec = () => w.env.PLAN_ACCOUNT.of(ana.id), left = () => room(structuredClone(rec()), w.clock()).left / TICKS, late = async () => { const v = await plan(ana); assert.equal(v.state, "past_due"); assert.equal(v.graceUntil, rec().sub.start + PLAN.graceDays * DAY_MS); assert.equal(left(), PLAN.graceMost / TICKS); };
  // (The new month was known, and the news that its payment was declined comes five days later.)
  await buy(w, ana, { plan: "max", every: "month" }); over(w); w.stripe.renew(false); w.stripe.subs[0].status = "active"; assert.equal((await plan(ana)).state, "active");
  w.stripe.subs[0].status = "past_due"; w.forward(5 * DAY_MS); await late();
  // (A plan that was disputed as it renewed, and isn't any more.)
  const bo = w.as("bo"), c = await buy(w, bo, { plan: "max", every: "month" }); w.stripe.fight(c, "needs_response"); await plan(bo); over(w); w.stripe.renew(false); w.forward(HOUR); await plan(bo); w.forward(9 * DAY_MS);
  w.stripe.fight(c, "won"); const v = await plan(bo), s = w.env.PLAN_ACCOUNT.of(bo.id); assert.equal(v.state, "past_due"); assert.equal(room(structuredClone(s), w.clock()).left, PLAN.graceMost); assert.equal(v.graceUntil, s.sub.start + PLAN.graceDays * DAY_MS);
});
run("the seat of somebody who leaves while the bank looks into the team's payment keeps its use", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), url = "/team/" + t.id, S = () => w.env.TEAM.all.get(t.id).it.s, holds = (who) => { const a = structuredClone(w.env.PLAN_ACCOUNT.of(S().people[who.id].place)); return Math.round((room(a, w.clock()).left / TICKS) * 100) / 100; };
  await w.join(t, ana, leo); assert.equal(holds(leo), 13.33);
  const c = w.stripe.charges[0]; w.stripe.fight(c, "needs_response"); await ana.get(url + "?fresh=1");
  assert.equal((await leo.post(url + "/leave")).status, 200);
  w.stripe.fight(c, "won"); assert.equal((await ana.get(url + "?fresh=1")).d.state, "active");
  await w.join(t, ana, mia); assert.equal(w.stripe.charges.length, 1, "the empty seat is there: nothing is paid"); assert.equal(holds(mia), 13.33);
});
test("going down counts from the first second of the new month, also when the news of it comes late", () => {
  const s = fresh(), T0 = Date.UTC(2027, 0, 31), END = Date.UTC(2027, 1, 28), sub = { id: "sub_1", status: "active", plan: "ultramax", every: "month", start: T0, end: END, next: { plan: "pro", every: "month", at: END } }, left = (at) => room(s, at).left / TICKS;
  s.customer = "cus_1"; apply(s, { seq: 1, customer: "cus_1", sub }, T0); assert.equal(left(T0 + DAY_MS), 333.33); assert.equal(left(END - 1), 333.33);
  // (A day and a half without a word from the payment service: the new month is Pro's by itself, and stays it when the word comes.)
  const late = END + 1.5 * DAY_MS; assert.equal(left(late), 13.33);
  apply(s, { seq: 2, customer: "cus_1", sub: { ...sub, plan: "pro", start: END, end: Date.UTC(2027, 2, 31), next: null } }, late); assert.equal(left(late), 13.33);
});
run("a team's year given back ends it, also when the month's renewal was paid just after the move to the year", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, S = w.stripe, state = async () => (await ana.get(url + "?fresh=1")).d.state;
  over(w); S.renew(); const late = S.charges.pop(); w.forward(20 * 60_000); assert.equal(await state(), "active");
  assert.equal((await ana.post(url + "/yearly")).status, 200); const year = S.charges.at(-1); w.forward(30 * 60_000); late.created = Math.floor(w.clock() / 1000); S.charges.push(late); assert.equal(await state(), "active");
  late.refunded = true; late.amount_refunded = late.amount; assert.equal(await state(), "active", "only that month's: the year is paid"); late.refunded = false;
  year.refunded = true; year.amount_refunded = year.amount; assert.equal(await state(), "ended");
});
test("a bigger plan that begins with the new month holds all of it, also when the news or the payment of it comes late", () => {
  // (By the year first, so the bigger plan by the month waits for the end of that year.)
  const T0 = Date.UTC(2027, 4, 1), END = Date.UTC(2028, 4, 1), TO = Date.UTC(2028, 5, 1), was = { id: "sub_1", status: "active", plan: "ultra", every: "year", start: T0, end: END, next: { plan: "ultramax", every: "month", at: END } }, is = { id: "sub_1", status: "active", plan: "ultramax", every: "month", start: END, end: TO };
  const life = () => { const s = fresh(); s.customer = "cus_1"; let seq = 0; const say = (sub, at) => apply(s, { seq: (seq += 1), customer: "cus_1", sub }, at); say(was, T0); return { s, say, holds: (at) => room(s, at).left / TICKS }; };
  // (Something is asked in the first second, the word comes a day later.)
  const a = life(); a.holds(END + 1000); a.say(is, END + DAY_MS); assert.equal(a.holds(END + DAY_MS), 333.33);
  // (The first word of it is that its payment was declined; it is paid five days later.)
  const b = life(); b.holds(END + 1000); b.say({ ...is, status: "past_due", coming: true }, END + HOUR); assert.equal(b.holds(END + HOUR), PLAN.graceMost / TICKS);
  b.say(is, END + 5 * DAY_MS); assert.equal(b.holds(END + 5 * DAY_MS), 333.33);
  // (A move up in the middle of that same month is still for the days left alone.)
  const c = life(), half = END + (TO - END) / 2, low = { ...is, plan: "max" }; c.say({ ...was, plan: "pro", next: { plan: "max", every: "month", at: END } }, T0 + 1000); c.holds(END + 1000); c.say(low, END + DAY_MS); assert.equal(c.holds(END + DAY_MS), 66.67);
  c.say({ ...low, plan: "ultra" }, half); assert.equal(Math.round(c.holds(half) * 100) / 100, 100);
});
run("more use bought for somebody in a team: back when the bank decides for us", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id, S = w.stripe; await w.join(t, ana, leo);
  const rec = () => w.env.PLAN_ACCOUNT.of(w.env.TEAM.all.get(t.id).it.s.people[leo.id].place), left = () => Math.round((room(structuredClone(rec()), w.clock()).left / TICKS) * 100) / 100, look = () => ana.get(url + "?fresh=1");
  assert.equal((await ana.post(url + "/set", { more: { on: true, cap: 10000, each: 5000 } })).status, 200); assert.equal(left(), 13.33);
  const r = await ana.post(url + "/checkout", { kind: "pack", uid: leo.id, cents: 1000 }); assert.equal(r.status, 200, JSON.stringify(r.d)); const c = S.pay(r.d.url); await look(); assert.equal(left(), 20);
  S.fight(c, "needs_response"); await look(); assert.equal(left(), 13.33);
  S.fight(c, "won"); await look(); assert.equal(left(), 20); await look(); assert.equal(left(), 20, "once");
  S.fight(c, "lost"); await look(); assert.equal(left(), 13.33);
});
run("a pack given back at once is not counted in a team's limit for packs any more", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id, S = w.stripe; await w.join(t, ana, leo); await ana.post(url + "/set", { more: { on: true, cap: 2000, each: 2000 } });
  const buy = () => ana.post(url + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 }), spent = async () => { const v = (await ana.get(url + "?fresh=1")).d; return [v.more.spent, v.people.find((p) => p.uid === leo.id).packs]; };
  const c = S.pay((await buy()).d.url); w.forward(60_000); assert.deepEqual(await spent(), [2000, 2000]);
  c.refunded = true; c.amount_refunded = c.amount; assert.deepEqual(await spent(), [0, 0]); assert.equal((await buy()).status, 200);
});
test("what is left of the extra use is a part of the packs since there was none, not of every pack ever bought", () => {
  const T0 = Date.UTC(2027, 0, 31), sub = { id: "sub_1", status: "active", plan: "pro", every: "month", start: T0, end: Date.UTC(2027, 1, 28) }, s = fresh(), packs = []; s.customer = "cus_1"; let seq = 0, now = T0;
  const buy = (...ids) => { for (const id of ids) packs.unshift({ id, session: "cs_" + id, cents: 1000, at: (now += 60_000) }); apply(s, { seq: (seq += 1), customer: "cus_1", sub, packs }, now); }, use = (usd) => { const id = "x" + (seq += 1); assert.ok(open(s, { id, est: 1, who: "coder" }, now).ok); close(s, { id, ticks: Math.round(usd * TICKS) }, now); }, says = () => { const { left, count } = view(s, now).packs; return [left, count]; };
  buy("a"); assert.deepEqual(says(), [100, 1]); use(13.33); assert.deepEqual(says(), [100, 1]); use(3.335); assert.deepEqual(says(), [50, 1]);
  // (One more while some is left: a part of both, and it only goes down as it is used.)
  buy("b"); assert.deepEqual(says(), [75, 2]); use(3.335); assert.deepEqual(says(), [50, 1]); use(6.67); assert.deepEqual(says(), [0, 0]);
  // (None left, and two bought: all of it is there.)
  buy("c", "d"); assert.deepEqual(says(), [100, 2]); use(6.67); assert.deepEqual(says(), [50, 1]);
  packs.find((p) => p.id === "d").gone = true; buy(); assert.deepEqual(says(), [0, 0]); packs.find((p) => p.id === "d").gone = false; buy(); assert.deepEqual(says(), [50, 1]);
});
