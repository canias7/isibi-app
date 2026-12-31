// WHAT RANDOM LIVES OF ACCOUNTS AND TEAMS FOUND (2026-12-31): two years of buying, changing, cancelling, declined cards, money given back and
// disputes, played against the rules. Each case here is one that ended differently from what the person had paid for.
import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS, PLAN, TICKS } from "../src/plan-config.mjs";
import { apply, fresh, room } from "../src/plan-ledger.mjs";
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
