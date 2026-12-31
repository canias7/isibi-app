// A MOVE TO A BIGGER PLAN, PAID BACK (2026-12-31): refunded, or lost to the person's bank. What is left is what is still paid for: the smaller plan, to the
// same day, with its own month's use, and at Stripe too, so the next renewal costs what that plan costs. Against a pretend Stripe.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { roll, apply, view, fresh } from "../src/plan-ledger.mjs";
import { monthOf, DAY_MS, dollars } from "../src/plan-config.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const plan = (p, every = "month") => ({ kind: "plan", plan: p, every });
const setup = () => {
  const env = planEnv("on", { STRIPE_MANAGED: "off" }), S = fakeStripe();
  const me = async (what, body) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, data: await r.json() }; };
  const news = async (o, x) => (await handlePlan(await S.news(o, x), env, null, {}, { fetchFn: S.fetch })).status;
  return { env, S, me, news, rec: () => env.PLAN_ACCOUNT.all.get("u1").it.s, item: () => S.subs[0].items.data[0] };
};
const buy = async (t, p = "pro", every = "month") => { const r = await t.me("/checkout", plan(p, every)); assert.equal(r.status, 200, JSON.stringify(r.data)); t.S.pay(r.data.url); await t.me("?fresh=1"); };
/** To a bigger plan, on Stripe's page. → its payment */
const up = async (t, p, every = "month") => { const r = await t.me("/change", plan(p, every)); assert.equal(r.status, 200, JSON.stringify(r.data)); t.S.confirm(r.data.url); await t.me("?fresh=1"); return t.S.charges.at(-1); };
/** So many days go by. */
const days = (t, n) => {
  const s = n * 86400, i = t.item(), L = t.rec(); i.current_period_start -= s; i.current_period_end -= s; for (const x of [...t.S.charges, ...t.S.invoices, ...t.S.subs]) x.created -= s;
  for (const x of [L.sub, L.month]) { x.start -= s * 1000; x.end -= s * 1000; } for (const c of t.S.schedules) for (const p of c.phases) { p.start_date -= s; p.end_date -= s; }
};
const back = async (t, c) => { c.refunded = true; c.amount_refunded = c.amount; assert.equal(await t.news(c, { type: "charge.refunded" }), 200); };
const now_ = async (t) => { const v = (await t.me("")).data; return [v.state, v.plan && v.plan.id]; };
const NEAR = dollars(0.02), near = (a, b, say) => assert.ok(Math.abs(a - b) < NEAR, (say || "") + " " + a / dollars(1) + " is not " + b / dollars(1));

test("the upgrade's payment given back: the smaller plan to the same day, with its own month, and its price at the next renewal", async () => {
  const t = setup(); await buy(t); days(t, 9); const end = t.rec().month.end; t.rec().month.used = dollars(3); const c = await up(t, "max"); assert.ok(t.rec().month.max > dollars(40)); days(t, 6);
  const paid = t.S.charges.length, bills = t.S.invoices.length; await back(t, c);
  assert.deepEqual(await now_(t), ["active", "pro"]); const m = t.rec().month; assert.equal(m.max, monthOf("pro"), "what Pro's own month holds"); assert.equal(m.used, dollars(3), "what was used stays used"); assert.ok(Math.abs(m.end - (end - 6 * DAY_MS)) < 2000, "to the same day");
  assert.equal(t.item().price.id, "price_pro_month"); assert.equal(t.S.charges.length, paid, "nothing charged"); assert.equal(t.S.invoices.length, bills); assert.equal(Object.values(t.S.customers)[0].left, undefined, "nothing credited");
  await t.news(c, { type: "charge.refunded" }); await t.me("?fresh=1"); assert.equal(t.rec().month.max, monthOf("pro"), "said again, the same"); assert.equal(t.S.asked.filter((x) => x.b.items && x.path.startsWith("/subscriptions/")).length, 1, "put right once");
  t.S.renew(); await t.news(t.S.invoices[0], { type: "invoice.paid" }); assert.equal(t.S.charges.at(-1).amount, 2000); assert.deepEqual(await now_(t), ["active", "pro"]);
});
test("fought over at the bank: paused while it is looked into; lost, the smaller plan; won, as it was", async () => {
  for (const [end, want] of [["lost", "pro"], ["won", "max"]]) {
    const t = setup(); await buy(t); const c = await up(t, "max"); t.S.fight(c, "needs_response"); await t.news({ object: "dispute", charge: c.id }); assert.deepEqual(await now_(t), ["disputed", "max"]);
    t.S.fight(c, end); await t.news({ object: "dispute", charge: c.id }); assert.deepEqual(await now_(t), ["active", want]); assert.equal(t.item().price.id, "price_" + want + "_month"); if (want === "pro") assert.equal(t.rec().month.max, monthOf("pro"));
  }
});
test("a part given back changes nothing; everything given back ends the plan; only the first payment given back leaves it", async () => {
  const t = setup(); await buy(t); const c = await up(t, "max"), max = t.rec().month.max; c.amount_refunded = 4000; await t.news(c, { type: "charge.refunded" }); assert.deepEqual(await now_(t), ["active", "max"]); assert.equal(t.rec().month.max, max);
  await back(t, c); assert.deepEqual(await now_(t), ["active", "pro"]); await back(t, t.S.charges[0]); assert.equal((await now_(t))[0], "refunded"); assert.equal(t.S.subs[0].status, "canceled");
  const u = setup(); await buy(u); await up(u, "max"); await back(u, u.S.charges[0]); assert.deepEqual(await now_(u), ["active", "max"]);
});
test("two upgrades in one month: back only by the one given back", async () => {
  for (const [which, want] of [[[2], "max"], [[1], "max"], [[1, 2], "pro"], [[2, 1], "pro"]]) {
    const t = setup(); await buy(t); days(t, 5); await up(t, "max"); const maxed = t.rec().month.max; days(t, 5); await up(t, "ultra"); for (const k of which) await back(t, t.S.charges[k]);
    assert.deepEqual(await now_(t), ["active", want], String(which)); assert.equal(t.item().price.id, "price_" + want + "_month"); assert.equal(t.rec().month.max, want === "pro" ? monthOf("pro") : maxed, String(which));
  }
});
test("Stripe away just then: the plan is the smaller one at once, and Stripe is told when it is back", async () => {
  const t = setup(); await buy(t); const c = await up(t, "max"), real = t.S.fetch; let cut = true; c.refunded = true;
  t.S.fetch = async (u, i) => { if (cut && i.method === "POST" && /\/subscriptions\//.test(u)) throw new Error("down"); return real(u, i); };
  const send = async (id) => (await handlePlan(await t.S.news(c, { type: "charge.refunded", eid: id }), t.env, null, {}, { fetchFn: t.S.fetch })).status;
  assert.equal(await send("evt_r"), 500, "sent again"); assert.equal(t.rec().sub.plan, "pro"); assert.equal(t.item().price.id, "price_max_month"); cut = false; assert.equal(await send("evt_r"), 200); assert.equal(t.item().price.id, "price_pro_month"); assert.equal(t.rec().month.max, monthOf("pro"));
});
test("with a change waiting, or cancelled: that stays as it was asked for", async () => {
  let t = setup(); await buy(t); await up(t, "max"); const c = await up(t, "ultra"); await t.me("/change", plan("pro")); assert.equal(t.rec().sub.next.plan, "pro"); await back(t, c);
  assert.deepEqual(await now_(t), ["active", "max"]); assert.equal(t.item().price.id, "price_max_month"); assert.equal(t.rec().sub.next.plan, "pro", "still waiting"); await t.me("?fresh=1"); assert.equal(t.rec().sub.next.plan, "pro"); t.S.renew(); await t.me("?fresh=1"); assert.deepEqual(await now_(t), ["active", "pro"]); assert.equal(t.S.charges.at(-1).amount, 2000);
  t = setup(); await buy(t); const d = await up(t, "max"); await t.me("/change", plan("pro")); await back(t, d); assert.deepEqual(await now_(t), ["active", "pro"]); assert.equal(t.rec().sub.next, undefined, "it is that plan already"); assert.equal(t.S.subs[0].schedule, null); assert.equal(t.item().price.id, "price_pro_month");
  t = setup(); await buy(t); const e = await up(t, "max"); await t.me("/cancel", {}); await back(t, e); assert.deepEqual(await now_(t), ["ending", "pro"]); assert.equal(t.S.subs[0].cancel_at_period_end, true);
});
test("up again in the same month waits for the renewal (Stripe would count the money it gave back); down, cancel and the next month work", async () => {
  const t = setup(); await buy(t, "max"); const c = await up(t, "ultra"), old = (await t.me("/change", plan("ultramax"))).data.url; await back(t, c); assert.deepEqual(await now_(t), ["active", "max"]);
  for (const x of [plan("ultra"), plan("ultramax"), plan("max", "year")]) { const r = await t.me("/change", x); assert.equal(r.status, 409); assert.match(r.data.error, /paid back.*renews/); }
  assert.equal((await t.me("/change", plan("pro"))).status, 200); assert.equal(t.rec().sub.next.plan, "pro"); await t.me("/stay", {});
  // (A page to change it opened before the money went back: only what is really paid for counts.)
  t.S.confirm(old); await t.news(t.S.charges.at(-1), { type: "charge.succeeded" }); assert.deepEqual(await now_(t), ["active", "ultra"], "$100 and $300 more, as Stripe counts it"); assert.equal(t.item().price.id, "price_ultra_month");
  t.S.renew(); await t.me("?fresh=1"); assert.equal(t.S.charges.at(-1).amount, 20000); assert.equal((await t.me("/change", plan("ultramax"))).status, 200); assert.equal(t.rec().sub.back, undefined);
});
test("last month's upgrade given back in the next month changes nothing now: this month is paid in full", async () => {
  const t = setup(); await buy(t); const c = await up(t, "max"); days(t, 30); t.S.renew(); await t.me("?fresh=1"); await back(t, c); assert.deepEqual(await now_(t), ["active", "max"]); assert.equal(t.rec().month.max, monthOf("max"));
});
test("by the year: the smaller plan for the rest of the year, each month its own; the month's own use when it was changed in an earlier month", async () => {
  const t = setup(); await buy(t, "pro", "year"); days(t, 40); await t.me("?fresh=1"); const end = t.rec().sub.end, c = await up(t, "max", "year"); assert.ok(c.amount > 60000); days(t, 65); await t.me("?fresh=1"); near(t.rec().month.max, monthOf("max")); await back(t, c);
  assert.deepEqual(await now_(t), ["active", "pro"]); assert.equal(t.rec().month.max, monthOf("pro")); assert.equal(t.item().price.id, "price_pro_year"); assert.ok(Math.abs(t.rec().sub.end - (end - 65 * DAY_MS)) < 2000); assert.equal(t.rec().sub.every, "year");
});
test("a move from the month to the year given back: the year is over, however Stripe counts its days (never a year for a month's price)", async () => {
  for (const keeps of [false, true]) for (const more of [false, true]) {
    const t = setup(); t.S.keeps = keeps; await buy(t); days(t, 9); const y = await up(t, "pro", "year"); days(t, 3); const c = more ? await up(t, "max", "year") : null;
    if (c) { await back(t, c); assert.deepEqual(await now_(t), ["active", "pro"], "the year stays"); assert.equal(t.item().price.id, "price_pro_year"); }
    await back(t, y); assert.equal((await now_(t))[0], "refunded", "keeps " + keeps); assert.equal(t.S.subs[0].status, "canceled");
  }
});
test("the ledger alone: a smaller plan without that word is as before; an old record without its steps gets the smaller plan's month; never more than it had", () => {
  const T = Date.UTC(2027, 0, 1), E = T + 30 * DAY_MS, on = (seq, p, more = {}) => ({ seq, customer: "c", sub: { id: "s", status: "active", plan: p, every: "month", start: T, end: E, ...more } }), rec = () => ({ ...fresh(), customer: "c" });
  let s = rec(); apply(s, on(1, "pro"), T); apply(s, on(2, "max"), T + 15 * DAY_MS); near(s.month.max, dollars(40)); apply(s, on(3, "pro"), T + 15 * DAY_MS); near(s.month.max, monthOf("pro"), "no flag: the days left"); 
  s = rec(); apply(s, on(1, "pro"), T); apply(s, on(2, "max"), T + 15 * DAY_MS); delete s.month.ups; apply(s, on(3, "pro", { back: true }), T + 20 * DAY_MS); assert.equal(s.month.max, monthOf("pro"));
  s = rec(); apply(s, on(1, "pro"), T); s.month.max = dollars(5); apply(s, on(2, "max"), T + 29.9 * DAY_MS); delete s.month.ups; const had = s.month.max; apply(s, on(3, "pro", { back: true }), T + 29.9 * DAY_MS); assert.equal(s.month.max, had);
  s = rec(); apply(s, on(1, "pro"), T); apply(s, on(2, "max"), T); s.month.used = dollars(50); apply(s, on(3, "pro", { back: true }), T + DAY_MS); assert.equal(view(s, T + DAY_MS).month.used, 100); assert.equal(view(s, T + DAY_MS).stopped.which, "month"); roll(s, E + 1); assert.equal(s.month.used, 0); assert.equal(s.month.max, monthOf("pro"));
});
test("to the year in a renewal's first hour, whose payment comes in after it: the year's own given back ends the plan, that month's doesn't", async () => {
  for (const [which, want] of [["year", ["refunded", "pro"]], ["month", ["active", "pro"]]]) {
    const t = setup(); await buy(t); days(t, 30); t.S.renew(); const late = t.S.charges.pop(), bill = t.S.invoices[0]; bill.created -= 1200; t.item().current_period_start -= 1200; await t.me("?fresh=1");
    const year = await up(t, "pro", "year"); late.created = year.created + 2400; t.S.charges.push(late); assert.deepEqual(await now_(t), ["active", "pro"]);
    await back(t, which === "year" ? year : late); assert.deepEqual(await now_(t), want, which);
  }
});
