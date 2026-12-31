// A NEW MONTH WHOSE PAYMENT IS STILL ON ITS WAY (2026-12-31): the payment service asks the card about an hour after the month starts. Until
// then a small part of the month can be used, a person's and a team's, and the rest once it is paid. The real Worker, a pretend Stripe.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import * as L from "../src/plan-ledger.mjs";
import { stopWords } from "../src/plan-meter.mjs";
import { PLAN, DAY_MS, dollars, monthOf } from "../src/plan-config.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
import { world } from "./team-fakes.mjs";

const T = Date.UTC(2027, 0, 1), MONTH = 31 * DAY_MS, END = T + MONTH, NEXT = END + 28 * DAY_MS, HOUR = 3_600_000;
const sub = (o = {}) => ({ id: "s", status: "active", plan: "pro", every: "month", start: T, end: END, ...o });
const person = (o) => { const s = L.fresh(); s.customer = "cus"; tell(s, o, T); return s; };
let seq = 0; const tell = (s, o, now, packs = []) => L.apply(s, { seq: ++seq + 1e6, customer: "cus", sub: sub(o), packs }, now);
let calls = 0; const use = (s, ticks, now) => { const id = "u" + ++calls; assert.equal(L.open(s, { id, est: 1 }, now).ok, true); L.close(s, { id, ticks }, now); };
const NEW = { start: END, end: NEXT };

test("until the new month is paid, a small part of it can be used; then all of it, and what was used counts", () => {
  for (const [plan, most] of [["pro", PLAN.graceMost], ["ultramax", Math.round(monthOf("ultramax") * PLAN.soonShare)]]) {
    const s = person({ plan }), now = END + 60_000; use(s, monthOf(plan), T + DAY_MS); assert.equal(L.may(s, {}, T + DAY_MS).ok, false);
    tell(s, { plan, ...NEW, coming: true }, now); assert.equal(L.room(s, now).left, most, plan); assert.ok(most >= dollars(5) && most < monthOf(plan) / 2);
    use(s, most, now); const no = L.may(s, {}, now); assert.equal(no.ok, false); assert.equal(no.stop.which, "soon"); assert.equal(no.stop.resetsAt, 0);
    assert.ok(L.view(s, now).month.used < 50, "the page still counts from the whole month"); assert.equal(L.view(s, now).stopped.which, "soon");
    tell(s, { plan, ...NEW }, now + HOUR); assert.equal(L.room(s, now + HOUR).left, monthOf(plan) - most); assert.equal(L.view(s, now + HOUR).stopped, null);
  }
});
test("the words say what it waits for, not that the month is used up, and name no price", () => {
  for (const short of [false, true]) { const w = stopWords({ which: "soon", resetsAt: 0, short }); assert.match(w, /payment for the new month is on its way/); assert.doesNotMatch(w, /used all|\$|buy/i); }
});
test("news that is late or never comes: the small part from the new month's first minute, and after six hours all of it", () => {
  const s = person(); assert.equal(L.room(s, END - 1).left, monthOf("pro"), "the month that is paid is whole to its last minute");
  assert.equal(L.room(s, END + 1).left, PLAN.graceMost); assert.equal(L.room(s, END + PLAN.soonMs - 1).which, "soon"); assert.equal(L.room(s, END + PLAN.soonMs).left, monthOf("pro"));
  const d = person(); tell(d, { ...NEW, coming: true }, END + 60_000); assert.equal(L.room(d, END + PLAN.soonMs).left, monthOf("pro"));
});
test("a plan just bought, and the months inside a year that is paid, are whole at once; a year's renewal is not", () => {
  assert.equal(L.room(person(), T).left, monthOf("pro"));
  const Y = { every: "year", end: L.addMonths(T, 12) }, y = person(Y); for (const k of [1, 5, 11]) assert.equal(L.room(y, L.addMonths(T, k) + 1).left, monthOf("pro"), k + " months on");
  tell(y, { every: "year", start: Y.end, end: L.addMonths(T, 24), coming: true }, Y.end + 1); assert.equal(L.room(y, Y.end + 1).left, PLAN.graceMost); assert.equal(L.room(y, L.addMonths(Y.end, 1) + 1).left, monthOf("pro"));
});
test("a pack paid for before can be used on top meanwhile, and none of it is taken for what the month holds", () => {
  const now = END + 60_000, s = person(), pack = { id: "pi", cents: PLAN.packCents, at: T }; tell(s, { ...NEW, coming: true }, now, [pack]); const had = L.room(s, now).packs; assert.ok(had > 0);
  assert.equal(L.room(s, now).left, PLAN.graceMost + had); use(s, PLAN.graceMost + had / 2, now); assert.equal(L.room(s, now).packs, had); assert.equal(L.room(s, now).left, had / 2);
  use(s, had / 2, now); assert.equal(L.may(s, {}, now).stop.which, "soon"); tell(s, NEW, now + HOUR, [pack]); assert.equal(L.room(s, now + HOUR).left, monthOf("pro") - PLAN.graceMost);
});
test("declined after that hour: the days of grace, as before", () => {
  const s = person(), now = END + 60_000; tell(s, { ...NEW, coming: true }, now); use(s, PLAN.graceMost, now); tell(s, { ...NEW, status: "past_due" }, now + HOUR);
  assert.equal(L.room(s, now + HOUR).left, 0); assert.equal(L.may(s, {}, now + HOUR).stop.which, "month"); assert.equal(L.view(s, now + HOUR).state, "past_due");
});

/** The renewal's bill is made, and the card is asked in an hour. */
const waits = (S, s, start) => { const i = S.invoices.find((x) => x.id === s.latest_invoice) || S.invoices.at(-1); Object.assign(i, { status: "draft", created: Math.floor(start / 1000) }); s.latest_invoice = i.id; const c = S.charges.pop(); return () => { i.status = "paid"; S.charges.push({ ...c, created: i.created + 3600 }); }; };
test("from Stripe's news to the person's page: held back while the bill waits, whole once it is paid", async () => {
  const env = planEnv("on", { STRIPE_MANAGED: "off" }), S = fakeStripe(), me = async (what, body) => (await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch })).json();
  const news = async (type) => assert.equal((await handlePlan(await S.news(S.subs[0], { type }), env, null, {}, { fetchFn: S.fetch })).status, 200), left = (now) => L.room(structuredClone(env.PLAN_ACCOUNT.of("u1")), now).left;
  await me(""); S.pay((await me("/checkout", { kind: "plan", plan: "max", every: "month" })).url); await me("?fresh=1"); assert.equal(left(Date.now()), monthOf("max"));
  S.renew(); const start = S.subs[0].items.data[0].current_period_start * 1000, paid = waits(S, S.subs[0], start); await news("customer.subscription.updated");
  assert.equal(left(start + 60_000), Math.max(PLAN.graceMost, Math.round(monthOf("max") * PLAN.soonShare))); paid(); await news("invoice.paid"); assert.equal(left(start + 60_000), monthOf("max"));
});
test("a team: each seat is held back the same way, and nobody is shut out", async () => {
  const w = world(); try {
    const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), { place } = await w.join(t, ana, leo), at = "/team/" + t.id + "?fresh=1", S = w.stripe, s = S.subs.at(-1);
    w.forward(30 * DAY_MS + 1000); S.renew(); const paid = waits(S, s, s.items.data[0].current_period_start * 1000);
    const v = (await ana.get(at)).d; assert.equal(v.state, "active"); const rec = () => structuredClone(w.env.PLAN_ACCOUNT.of(place)); assert.equal(rec().sub.coming, true);
    assert.equal(L.room(rec(), w.clock()).left, PLAN.graceMost); paid(); await ana.get(at); assert.equal(rec().sub.coming, undefined); assert.ok(L.room(rec(), w.clock()).left > PLAN.graceMost);
  } finally { w.end(); }
});
test("something bought in that first hour has a bill of its own: the month is held back until its own bill is paid, a person's and a team's", async () => {
  const env = planEnv("on", { STRIPE_MANAGED: "off" }), S = fakeStripe(), me = async (what, body) => (await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch })).json();
  const news = async (type) => assert.equal((await handlePlan(await S.news(S.subs[0], { type }), env, null, {}, { fetchFn: S.fetch })).status, 200), left = (now) => L.room(structuredClone(env.PLAN_ACCOUNT.of("u1")), now).left;
  await me(""); S.pay((await me("/checkout", { kind: "plan", plan: "max", every: "month" })).url); await me("?fresh=1"); S.renew(); const s = S.subs[0], start = s.items.data[0].current_period_start * 1000, paid = waits(S, s, start);
  S.invoices.push({ ...S.invoices.at(-1), id: "in_more", status: "paid", billing_reason: "subscription_update", created: start / 1000 + 600 }); s.latest_invoice = "in_more"; await news("customer.subscription.updated");
  assert.equal(left(start + 700_000), Math.max(PLAN.graceMost, Math.round(monthOf("max") * PLAN.soonShare))); paid(); await news("invoice.paid"); assert.equal(left(start + 700_000), monthOf("max"));
  const w = world(); try {
    // (Its seats are fewer from this month on, and one more is bought in the first hour: that one is paid for and there, the rest waits as before.)
    const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana, "Shop", { seats: { standard: 4, premium: 1 } }), { place } = await w.join(t, ana, leo), url = "/team/" + t.id, Q = w.stripe, q = Q.subs.at(-1), rec = () => structuredClone(w.env.PLAN_ACCOUNT.of(place)), two = (c) => [c.standard, c.premium];
    assert.equal((await ana.post(url + "/seats", { seats: { standard: 2, premium: 1 } })).status, 200); w.forward(30 * DAY_MS + 1000); assert.equal(Q.renew(), 17500); const done = waits(Q, q, q.items.data[0].current_period_start * 1000);
    let v = (await ana.get(url + "?fresh=1")).d; assert.deepEqual([two(v.seats.have), two(v.seats.next), v.seats.at], [[2, 1], [2, 1], undefined]); assert.equal(rec().sub.coming, true);
    const had = Q.total(), r = await ana.post(url + "/seats", { seats: { standard: 3, premium: 1 }, pay: true }); assert.equal(r.status, 200); assert.ok(Math.abs(Q.total() - had - 2500) < 20, String(Q.total() - had));
    const more = Q.invoices.at(-1); more.billing_reason = "subscription_update"; q.latest_invoice = more.id; v = (await ana.get(url + "?fresh=1")).d; assert.deepEqual([two(v.seats.have), two(v.seats.next)], [[3, 1], [3, 1]]); assert.equal(rec().sub.coming, true); assert.equal(L.room(rec(), w.clock()).left, PLAN.graceMost);
    done(); await ana.get(url + "?fresh=1"); assert.equal(rec().sub.coming, undefined); assert.ok(L.room(rec(), w.clock()).left > PLAN.graceMost); assert.equal(Q.bill(), 20000);
  } finally { w.end(); }
});
