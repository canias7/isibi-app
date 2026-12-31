// A TEAM'S SEATS GET A NEW PRICE, and a team from before goes on at the one it pays (2026-12-31): its seats, their use and its next bill stay as
// they are, and it can still have more seats or fewer. The real Worker, a pretend Stripe (team-fakes.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { room } from "../src/plan-ledger.mjs";
import { seatMonthOf } from "../src/plan-config.mjs";

const DAY = 86400000, N = (standard, premium) => ({ standard, premium }), two = (c) => [c.standard, c.premium];
const run = (name, fn) => test(name, async () => { const w = world(); try { await fn(w); } finally { w.end(); } });
/** A team of Ana's, then every price at the payment service has another id. */
async function before(w, seats) {
  const ana = w.as("ana"), t = await w.team(ana, "Sunny Shop", { seats }), url = "/team/" + t.id;
  w.env.STRIPE_PRICES = w.env.STRIPE_PRICES.replace(/=price_(\w+)/g, "=price_$1_2");
  const left = () => { const s = structuredClone(w.env.PLAN_ACCOUNT.of(w.env.TEAM.of(t.id).people[ana.id].place)); return room(s, w.clock()).left; };
  return { ana, url, v: async (q = "") => (await ana.get(url + q)).d, seats: (n, more = {}) => ana.post(url + "/seats", { seats: n, ...more }), left };
}

run("the seats, their use and the next bill stay as they were", async (w) => {
  const t = await before(w, N(3, 1)); w.forward(31 * DAY); assert.equal(w.stripe.renew(), 20000);
  const v = await t.v("?fresh=1"); assert.deepEqual([v.state, two(v.seats.have), two(v.seats.next)], ["active", [3, 1], [3, 1]]); assert.equal(v.bill.nextPrice, "$200"); assert.equal(t.left(), seatMonthOf("premium")); assert.equal(v.bill.start, w.stripe.subs.at(-1).p.start * 1000, "the month that was paid just now");
  assert.equal(w.stripe.bill(), 20000, "nothing is put on the bill a second time"); w.forward(31 * DAY); assert.equal(w.stripe.renew(), 20000); w.forward(10 * DAY); assert.equal((await t.v("?fresh=1")).state, "active");
});
run("fewer seats count from the next bill, more are paid for now, each on the row that is there", async (w) => {
  const t = await before(w, N(3, 1)); assert.equal((await t.seats(N(1, 1))).status, 200); assert.equal(w.stripe.bill(), 15000);
  const look = (await t.seats(N(5, 1), { look: true })).d; assert.equal((await t.seats(N(5, 1), { pay: true, most: look.most })).status, 200); assert.equal(w.stripe.bill(), 25000); assert.equal(w.stripe.subs.at(-1).items.data.length, 2);
});
