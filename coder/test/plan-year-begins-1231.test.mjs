// THE YEAR BEGUN IN THE MIDDLE OF A MONTH (2026-12-31), when a bigger plan or a seat had come in the middle too: the days left of the month are taken off the year's price as whole days of that
// plan, so all the use they held goes with them. The sums here are the prices' own: two thirds of what was really paid.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
import { world } from "./team-fakes.mjs";

const DAY = 86400000, USD = 1e10, near = (a, b, what, by = 0.1) => assert.ok(Math.abs(a - b) < by, what + ": " + a + ", and not " + b);
/** `usd` of AI used, a dollar at a time, or as much as may be. → how much */
const use = async (env, id, usd, now) => { let n = 0; for (; n < usd; n++) { const c = "c" + Math.random(), r = await account(env, id, "open", { id: c, est: USD / 100, by: id }, now); if (!r.ok) break; await account(env, id, "close", { id: c, ticks: USD }, now); } return n; };
const clock = async (fn) => { const real = Date.now; let t = Date.UTC(2027, 2, 1, 12); Date.now = () => t; try { await fn((days) => { t += days * DAY; }, () => t); } finally { Date.now = real; } };

for (const [from, to, day] of [["pro", "ultramax", 15], ["pro", "max", 10], ["max", "ultra", 24], ["pro", "pro", 12]]) test(from + ", " + (from === to ? "the same" : to + " from day " + day) + ", used to its end, and then the year: what was used is counted, less what was paid for the days gone by", () => clock(async (go, now) => {
  const env = planEnv("on", { STRIPE_MANAGED: "off" }), S = fakeStripe({ now }), me = async (what, body) => (await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch, now: now() })).json();
  S.pay((await me("/checkout", { kind: "plan", plan: from, every: "month" })).url); await me("?fresh=1"); go(day);
  if (from !== to) { S.confirm((await me("/change", { plan: to, every: "month" })).url); await me("?fresh=1"); }
  const used = await use(env, "u1", 1000); S.confirm((await me("/change", { plan: to, every: "year" })).url); const v = await me("?fresh=1");
  const year = v.plans.find((p) => p.id === to).cents.year, gone = ((S.charges.reduce((a, c) => a + c.amount, 0) - year) / 100) * (2 / 3), m = env.PLAN_ACCOUNT.of("u1").month;
  assert.equal(v.plan.every, "year"); near(m.used / USD, used - gone, "used in the year's first month"); near(m.max / USD, (year / 1000) * (2 / 3), "what that month holds");
}));

const team = (fn) => clock(async (go) => {
  const w = world(); try {
    const ana = w.as("ana"), t = await w.team(ana), at = "/team/" + t.id, month = (p) => { const s = w.env.PLAN_ACCOUNT.of(p.place); return { used: s.month.used / USD, max: s.month.max / USD, more: Object.values(s.extras).reduce((a, x) => a + (x.month === s.month.start ? x.ticks : 0), 0) / USD }; };
    await fn({ w, ana, t, at, month });
  } finally { w.end(); }
});
test("a team: a seat bought in the middle of the month and used to its end, and then the year: all of that is counted", () => team(async ({ w, ana, t, at, month }) => {
  w.forward(15 * DAY); const M = await w.join(t, ana, w.as("mia"), { kind: "premium" }), all = await use(w.env, M.place, 200); near(all, 34, "half a month of a Premium seat", 1.1);
  assert.equal((await ana.post(at + "/yearly", {})).status, 200); near(month(M).used, all, "bought today, and taken off the year's price whole today"); near(month(M).max, 66.67, "what the month holds");
}));
test("a team: a seat used up by somebody who left, and then the year: whoever sits there now begins with that counted", () => team(async ({ w, ana, t, at, month }) => {
  const leo = w.as("leo"), L = await w.join(t, ana, leo); w.forward(9 * DAY); assert.equal(await use(w.env, L.place, 50), 14); await leo.post(at + "/leave", {});
  const kim = w.as("kim"), K = await w.join(t, ana, kim); assert.equal(await use(w.env, K.place, 5), 0); assert.equal((await ana.post(at + "/yearly", {})).status, 200);
  // (Nine of thirty days of $13.33 are paid for, and all of it was used.)
  near(month(K).used, 13.33 * 0.7, "counted"); const v = (await kim.get("/plan", { team: t.id })).d; near(v.month.used, 70, "the percent", 1.1); assert.deepEqual(v.split, { mates: 0, coder: v.month.used });
}));
test("a team: a pack given to somebody for this month is still theirs when the year begins in the middle of it, less what they used", () => team(async ({ w, ana, t, at, month }) => {
  const L = await w.join(t, ana, w.as("leo")); w.forward(15 * DAY);
  await ana.post(at + "/set", { more: { on: true, cap: 20000, each: 20000 } }); w.stripe.pay((await ana.post(at + "/checkout", { kind: "pack", uid: Object.keys(w.env.TEAM.of(t.id).people)[1], cents: 5000 })).d.url); await ana.get(at + "?fresh=1");
  assert.equal(await use(w.env, L.place, 30), 30); assert.equal((await ana.post(at + "/yearly", {})).status, 200); const l = month(L);
  // (Fifteen of the month's thirty days of $13.33, the year's first month of $13.33 and $33.35 more, and $30 used.)
  near(l.max + l.more - l.used, 6.67 + 13.33 + 33.35 - 30, "the rest"); near(await use(w.env, L.place, 200), 24, "and it can be used", 1.1);
  // (The next month is a whole one, and what was given has ended.)
  w.forward(31 * DAY); await ana.get(at + "?fresh=1"); assert.equal(await use(w.env, L.place, 200), 14); assert.equal(month(L).more, 0);
}));
test("a team: somebody who left before the year began and comes back in its first month has the seat there is, and no pack of the month before", () => team(async ({ w, ana, t, at, month }) => {
  const leo = w.as("leo"), L = await w.join(t, ana, leo); w.forward(10 * DAY);
  await ana.post(at + "/set", { more: { on: true, cap: 20000, each: 20000 } }); w.stripe.pay((await ana.post(at + "/checkout", { kind: "pack", uid: leo.id, cents: 1000 })).d.url); await ana.get(at + "?fresh=1");
  const all = await use(w.env, L.place, 200); near(all, 20, "the seat and the pack", 1.1); await leo.post(at + "/leave", {}); w.forward(60000); assert.equal((await ana.post(at + "/yearly", {})).status, 200); w.forward(DAY); await w.join(t, ana, leo);
  // (Ten of the seat's thirty days are paid for, and all of it was used: a third of it is left in the year's first month.)
  const l = month(L); near(l.max + l.more - l.used, 13.33 / 3, "what there is"); near(await use(w.env, L.place, 200), 5, "and can be used", 1.1);
}));
