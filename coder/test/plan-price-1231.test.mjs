// A PLAN GETS A NEW PRICE, and those who have it go on at the one they pay (2026-12-31): what they have goes by that older price, also when they
// moved from one plan to another since they bought. Against the pretend Stripe.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { monthOf } from "../src/plan-config.mjs";
import { planEnv, KEYS } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const setup = () => {
  const env = planEnv("on", { STRIPE_MANAGED: "off" }), S = fakeStripe();
  const me = async (what, body) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, data: await r.json() }; };
  const buy = async (plan) => { await me(""); const r = await me("/checkout", { kind: "plan", plan, every: "month" }); assert.equal(r.status, 200); assert.ok(S.pay(r.data.url)); await me("?fresh=1"); };
  /** Every plan has another price at the payment service from now on; the ones before stay for who pays them. */
  const dearer = () => { env.STRIPE_PRICES = KEYS.STRIPE_PRICES.replace(/=price_(\w+)/g, "=price_$1_2"); };
  return { env, S, me, buy, dearer, has: () => env.PLAN_ACCOUNT.of("u1") };
};

test("bought Max, gone to Pro, then Pro gets a new price: it is Pro that is paid and Pro that is had", async () => {
  const t = setup(); await t.buy("max"); assert.equal((await t.me("/change", { plan: "pro", every: "month" })).data.next.id, "pro");
  t.S.renew(); assert.equal((await t.me("?fresh=1")).data.plan.id, "pro"); assert.equal(t.S.charges.at(-1).amount, 2000);
  t.dearer(); t.S.renew(); const v = (await t.me("?fresh=1")).data; assert.equal(v.plan.id, "pro"); assert.equal(t.S.charges.at(-1).amount, 2000); assert.equal(t.has().month.max, monthOf("pro"));
});
test("bought Pro, gone up to Max, then both get a new price: Max is paid and Max is had", async () => {
  const t = setup(); await t.buy("pro"); const r = await t.me("/change", { plan: "max", every: "month" }); t.S.confirm(r.data.url); await t.me("?fresh=1");
  t.dearer(); t.S.renew(); const v = (await t.me("?fresh=1")).data; assert.equal(v.plan.id, "max"); assert.equal(t.S.charges.at(-1).amount, 10000); assert.equal(t.has().month.max, monthOf("max"));
});
test("a change that waits when the prices change is still said, and is made", async () => {
  const t = setup(); await t.buy("ultra"); await t.me("/change", { plan: "max", every: "month" });
  t.dearer(); assert.deepEqual([(await t.me("?fresh=1")).data.plan.id, (await t.me("")).data.next.id], ["ultra", "max"]);
  t.S.renew(); assert.equal((await t.me("?fresh=1")).data.plan.id, "max"); assert.equal(t.has().month.max, monthOf("max"));
});
