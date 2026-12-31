// A MOVE TO A BIGGER PLAN THE CARD WAS REFUSED FOR (2026-12-31, seen on the test site with Stripe's test cards): Stripe keeps the move waiting for 23 hours, with an open
// bill of its own. The plan is paid for and goes on whole, nothing is owed, and every other button works as before.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { monthOf } from "../src/plan-config.mjs";
import * as L from "../src/plan-ledger.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const setup = async (plan = "max", ago = 0) => {
  const env = planEnv("on", { STRIPE_MANAGED: "off" }), S = fakeStripe();
  const me = async (what, body) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, data: await r.json() }; };
  S.pay((await me("/checkout", { kind: "plan", plan, every: "month" })).data.url); await me("?fresh=1");
  // (Bought a while ago.)
  const s = S.subs[0], i = s.items.data[0]; if (ago) { i.current_period_start -= ago; i.current_period_end -= ago; s.created -= ago; S.charges[0].created -= ago; S.invoices[0].created -= ago; }
  const refused = async (to, every = "month") => { const r = await me("/change", { plan: to, every }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(S.confirm(r.data.url, false), 0); return S.invoices.find((x) => x.id === s.latest_invoice); };
  return { env, S, s, me, refused, left: () => L.room(structuredClone(env.PLAN_ACCOUNT.of("u1")), Date.now()).left, taken: () => S.charges.reduce((a, c) => a + c.amount, 0) };
};

test("refused in the first minutes of a plan just paid for: the whole month's use is still there", async () => {
  const t = await setup("pro"); assert.equal(t.left(), monthOf("pro")); await t.refused("max");
  assert.equal((await t.me("?fresh=1")).data.plan.id, "pro"); assert.equal(t.left(), monthOf("pro")); assert.equal(t.taken(), 2000);
});
test("refused in the first hour of a new month whose own bill still waits: held back for that one only, until it is paid", async () => {
  const t = await setup("pro"); t.S.renew(); const month = t.S.invoices[0], c = t.S.charges.pop(); month.status = "draft"; t.s.items.data[0].current_period_start = month.created;
  await t.refused("max"); await t.me("?fresh=1"); assert.ok(t.left() < monthOf("pro")); month.status = "paid"; t.S.charges.push(c); await t.me("?fresh=1"); assert.equal(t.left(), monthOf("pro"));
});
test("refused, and then a smaller plan chosen: it waits for the end of the month, and the bill of the move is taken back", async () => {
  const t = await setup("max", 3 * 86400), bill = await t.refused("ultra"), r = await t.me("/change", { plan: "pro", every: "month" });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.plan.id, "max"); assert.equal(r.data.next.id, "pro"); assert.equal(bill.status, "void"); assert.equal(t.S.payBill(bill.id), false); assert.equal(t.taken(), 10000);
  t.S.renew(); await t.me("?fresh=1"); assert.equal(t.taken(), 12000);
});
test("refused, paid after all on the bill's own page in the same moment as a smaller plan is chosen: what runs is the plan paid for", async () => {
  const t = await setup("max", 3 * 86400), bill = await t.refused("ultra"), fetch = t.S.fetch; let once = true;
  t.S.fetch = async (u, i) => { if (once && /\/void$/.test(String(u))) { once = false; assert.ok(t.S.payBill(bill.id)); } return fetch(u, i); };
  const r = await t.me("/change", { plan: "pro", every: "month" }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(once, false);
  assert.equal(t.s.items.data[0].price.id, "price_ultra_month"); assert.equal(r.data.plan.id, "ultra"); assert.equal(r.data.next.id, "pro");
});
test("refused, and then cancelled: nothing is left to pay, and the plan runs to its end", async () => {
  const t = await setup("max", 3 * 86400), bill = await t.refused("ultra"), r = await t.me("/cancel", {});
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.state, "ending"); assert.equal(r.data.plan.id, "max"); assert.equal(bill.status, "void"); assert.equal(t.taken(), 10000);
});
test("Billing never shows a move that was not paid for as something owed: not while it waits, not once it is taken back; one that was paid is there", async () => {
  const t = await setup("max", 3 * 86400), rows = async () => (await t.me("/billing")).data.invoices.map((x) => [x.what, x.cents, x.status, x.file]), had = [["Max plan", 10000, "", "PDF"]];
  const bill = await t.refused("ultra"); assert.deepEqual(await rows(), had); const again = await t.refused("ultramax"); assert.equal(bill.status, "void"); assert.deepEqual(await rows(), had);
  assert.ok(t.S.payBill(again.id)); assert.deepEqual(await rows(), [["Ultra Max plan", again.total, "", "PDF"], ...had]);
  // (A renewal that failed is owed, and says so.)
  t.S.renew(false); await t.me("?fresh=1"); assert.deepEqual((await rows())[0].slice(2), ["Not paid", "Pay"]);
});
test("Stripe's page for a bigger plan left open, a smaller one or the end chosen in another tab, and the old page paid: one payment, and the page says what really goes on", async () => {
  for (const [what, body, was] of [["/change", { plan: "pro", every: "month" }, (v) => v.next && v.next.id === "pro"], ["/cancel", {}, (v) => v.state === "ending"]]) {
    const t = await setup("max", 3 * 86400), page = (await t.me("/change", { plan: "ultra", every: "month" })).data.url; assert.ok(was((await t.me(what, body)).data), what);
    const due = t.S.confirm(page); assert.ok(due > 8900 && due < 9100, String(due)); const v = (await t.me("?fresh=1")).data;
    assert.deepEqual([v.state, v.plan.id, v.next, t.taken()], ["active", "ultra", undefined, 10000 + due], what); t.S.renew(); await t.me("?fresh=1"); assert.equal(t.S.charges.at(-1).amount, 20000);
  }
});
