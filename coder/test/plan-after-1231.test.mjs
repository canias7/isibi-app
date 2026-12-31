// WHAT HAPPENS TO A PLAN AFTER IT IS BOUGHT (2026-12-31), against a pretend Stripe as strict as the real one: bills of a plan that is over, the
// address receipts go to, days of grace, the same thing asked for twice in one moment, a page somebody is paying on, and prices mixed up.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { closePlan } from "../src/plan-stripe.mjs";
import { apply, view, fresh } from "../src/plan-ledger.mjs";
import { PLAN, DAY_MS } from "../src/plan-config.mjs";
import { planEnv, KEYS } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
import { world } from "./team-fakes.mjs";

const PRO = { kind: "plan", plan: "pro", every: "month" }, ON = { STRIPE_MANAGED: "off", STRIPE_PUBLISHABLE_KEY: "pk_test_fake" };
const setup = (more = {}) => {
  const env = planEnv("on", { STRIPE_MANAGED: "off", ...more }), S = fakeStripe(), who = { id: "u1", email: "ana@x.test" };
  const as = (user) => async (what, body, ua = "Chrome") => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}), headers: { "user-agent": ua } }), env, null, { authUser: async () => user, coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, data: await r.json() }; };
  const news = async (o, x) => (await handlePlan(await S.news(o, x), env, null, {}, { fetchFn: S.fetch })).status;
  return { env, S, who, as, me: as(who), news, rec: () => env.PLAN_ACCOUNT.of("u1"), told: () => S.asked.filter((x) => x.m === "POST" && /^\/customers\/\w+$/.test(x.path)) };
};
const later = (t) => { for (const x of t.env.PLAN_ACCOUNT.all.get("u1").it.s.tries) x.at -= 20_000; };
const buy = async (t, what = PRO) => { await t.me(""); later(t); const r = await t.me("/checkout", what); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.ok(t.S.pay(r.data.url)); await t.me("?fresh=1"); return t.S.subs.at(-1); };
/** The renewal was declined, and the page knows. */
const late = async (t) => { t.S.renew(false); assert.equal(await t.news(t.S.invoices[0], { type: "invoice.payment_failed" }), 200); assert.equal((await t.me("")).data.state, "past_due"); return t.S.invoices[0]; };
const bills = async (t) => (await t.me("/billing")).data.invoices.map((x) => [x.status, x.file]);

// ── THE BILLS OF A PLAN THAT IS OVER ──
test("cancelled while its last payment was missing: the bill is taken back, and nothing offers to pay it", async () => {
  const t = setup(); await buy(t); const i = await late(t); assert.deepEqual((await bills(t))[0], ["Not paid", "Pay"], "while the plan is there it can be paid");
  assert.equal((await t.me("/cancel", {})).data.state, "ended"); assert.equal(i.status, "void"); assert.deepEqual((await bills(t))[0], ["Cancelled", "PDF"]); assert.equal(t.S.charges.length, 1);
  await buy(t); assert.equal((await t.me("")).data.state, "active"); assert.equal(i.status, "void");
});
test("ended by Stripe after its last try: the same, on its news; the bill of a running plan and one made by hand are left", async () => {
  const t = setup(); await buy(t); const i = await late(t); t.S.subs[0].status = "canceled"; t.S.invoices.push({ ...i, id: "in_hand", parent: null });
  assert.deepEqual((await bills(t))[0], ["Not paid", "Pay"], "not known yet");
  assert.equal(await t.news(t.S.subs[0], { type: "customer.subscription.deleted" }), 200); assert.equal(i.status, "void"); assert.equal(t.S.invoices.at(-1).status, "open");
  const u = setup(); await buy(u); const j = await late(u); u.S.subs.push({ ...u.S.subs[0], id: "sub_old", status: "canceled", created: 1 }); assert.equal(await u.news(u.S.subs[1], { type: "customer.subscription.deleted" }), 200); assert.equal(j.status, "open");
});
test("a bill that could not be taken back: no Pay beside it once the plan is over, and it is taken back later", async () => {
  const t = setup(); await buy(t); const i = await late(t); t.S.no = /\/void$/; assert.equal((await t.me("/cancel", {})).data.state, "ended", "cancelled all the same"); assert.equal(i.status, "open"); assert.deepEqual((await bills(t))[0], ["Not paid", "PDF"]);
  assert.equal(await t.news(t.S.subs[0], { type: "customer.subscription.deleted", eid: "evt_1" }), 500, "sent again"); t.S.no = null; assert.equal(await t.news(t.S.subs[0], { type: "customer.subscription.deleted", eid: "evt_1" }), 200); assert.equal(i.status, "void");
});
test("the account deleted with a payment missing: the plan ends and its bill goes with it, or nothing is deleted", async () => {
  const t = setup(); await buy(t); const i = await late(t); t.S.no = /\/void$/; await assert.rejects(closePlan(t.env, "u1", { fetchFn: t.S.fetch })); assert.ok(t.rec(), "its record is still there");
  t.S.no = null; await closePlan(t.env, "u1", { fetchFn: t.S.fetch }); assert.equal(t.S.subs[0].status, "canceled"); assert.equal(i.status, "void"); assert.equal(t.rec(), undefined);
});

// ── THE ADDRESS RECEIPTS GO TO ──
test("every way of paying ends at a customer with the person's address of now", async () => {
  const t = setup(); await buy(t); const c = Object.values(t.S.customers)[0]; assert.equal(c.email, "ana@x.test"); await t.me(""); await t.me(""); assert.equal(t.told().length, 0, "nothing to tell");
  t.who.email = "ana@new.test"; await t.me(""); assert.equal(c.email, "ana@new.test", "told as soon as the app looks at the plan"); await t.me(""); await t.me("?fresh=1"); assert.equal(t.told().length, 1, "once");
  assert.doesNotMatch(JSON.stringify(t.rec()), /ana|new\.test/, "the address itself is not kept here");
  // (Straight to a page to pay on, without a look first.)
  t.who.email = "ana@third.test"; await t.me("/more", { on: true, cap: 5000 }); const r = await t.me("/checkout", { kind: "pack" }); assert.equal(r.status, 200); assert.equal(c.email, "ana@third.test"); assert.equal(t.S.sessions.at(-1).customer, c.id); assert.equal(Object.keys(t.S.customers).length, 1);
});
test("the address: from the phone too, tried again when Stripe was away, never another person's, and never without one", async () => {
  const t = setup(); await buy(t); const eve = t.as({ id: "eve", email: "eve@x.test" }), c = Object.values(t.S.customers)[0]; await eve(""); await eve("?fresh=1"); assert.equal(c.email, "ana@x.test");
  t.who.email = "ana@new.test"; t.S.down = true; assert.equal((await t.me("")).status, 200, "the plan shows all the same"); t.S.down = false; assert.equal(c.email, "ana@x.test"); await t.me("", null, "GoFartherApp/1"); assert.equal(c.email, "ana@new.test");
  t.who.email = ""; await t.me(""); assert.equal(c.email, "ana@new.test"); const n = t.told().length; t.who.email = "ANA@new.test "; await t.me(""); assert.equal(t.told().length, n, "the same address written another way");
  const seat = t.as({ id: "u1", email: "boss@x.test", place: { team: "t1", teamName: "Shop", role: "member" } }); await seat(""); assert.equal(c.email, "ana@new.test");
});
test("a customer from before this was kept is told once", async () => {
  const t = setup(); await buy(t); delete t.env.PLAN_ACCOUNT.all.get("u1").it.s.mail; const c = Object.values(t.S.customers)[0]; c.email = "old@x.test"; await t.me(""); await t.me(""); assert.equal(c.email, "ana@x.test"); assert.equal(t.told().length, 1);
});

test("a team's receipts go to its Owner of now, at the address they sign in with now, also after it changed hands", async () => {
  const w = world({ mail: true, more: { STRIPE_MANAGED: "off" } }), told = () => w.stripe.asked.filter((x) => x.m === "POST" && /^\/customers\/\w+$/.test(x.path)).length;
  try {
    const ana = w.as("ana"), t = await w.team(ana, "Sunny Shop"), url = "/team/" + t.id, c = Object.values(w.stripe.customers)[0]; assert.equal(c.email, "ana@shop.test"); await ana.get(url); assert.equal(told(), 0);
    const again = w.as("ana", "ana@new.test"); await again.get(url); await again.get(url); assert.equal(c.email, "ana@new.test"); assert.equal(told(), 1); assert.doesNotMatch(JSON.stringify(w.env.TEAM.of([...w.env.TEAM.all.keys()][0]).bill), /ana@/);
    const max = w.as("max"); await w.join(t, again, max); await max.get(url); assert.equal(c.email, "ana@new.test", "a teammate's look changes nothing");
    assert.equal((await again.post(url + "/seat", { uid: max.id, kind: "premium", pay: true })).status, 200); assert.equal((await again.post(url + "/hand", { uid: max.id })).status, 200); assert.equal(c.email, "max@shop.test"); await again.get(url); assert.equal(c.email, "max@shop.test");
  } finally { w.end(); }
});

// ── DAYS OF GRACE ──
test("a plan left unpaid has its days of grace once, not again every month", () => {
  const T = Date.UTC(2027, 0, 1), M = 30 * DAY_MS, s = { ...fresh(), customer: "cus_1" }, put = (seq, sub, now) => apply(s, { seq, customer: "cus_1", sub: { id: "sub_1", plan: "pro", every: "month", ...sub } }, now);
  put(1, { status: "active", start: T - M, end: T }, T - M); put(2, { status: "past_due", start: T, end: T + M }, T + 1000); assert.equal(view(s, T + DAY_MS).state, "past_due"); assert.equal(view(s, T + 15 * DAY_MS).state, "unpaid");
  put(3, { status: "past_due", start: T + M, end: T + 2 * M }, T + M + 1000); assert.equal(view(s, T + M + DAY_MS).state, "unpaid", "the next month, still unpaid");
  put(4, { status: "active", start: T + M, end: T + 2 * M }, T + M + 2 * DAY_MS); assert.equal(view(s, T + M + 2 * DAY_MS).state, "active"); put(5, { status: "past_due", start: T + 2 * M, end: T + 3 * M }, T + 2 * M + 1000); assert.equal(view(s, T + 2 * M + DAY_MS).state, "past_due", "paid in between: a new time of grace");
});
test("unpaid since the middle of a month: the next month, not paid either, holds as little as any unpaid one", () => {
  const T = Date.UTC(2027, 0, 1), M = 30 * DAY_MS, s = { ...fresh(), customer: "cus_1" }, put = (seq, sub, now) => apply(s, { seq, customer: "cus_1", sub: { id: "sub_1", plan: "ultra", every: "month", ...sub } }, now), left = (now) => { const v = structuredClone(s); view(v, now); return v; };
  put(1, { status: "active", start: T, end: T + M }, T); put(2, { status: "past_due", start: T, end: T + M }, T + 25 * DAY_MS); put(3, { status: "past_due", start: T + M, end: T + 2 * M }, T + M + 1000);
  const now = T + M + DAY_MS, v = left(now); assert.equal(view(s, now).state, "past_due"); v.month.used = PLAN.graceMost; assert.equal(view(v, now).month.used, 100);
});

// ── THE SAME THING TWICE IN ONE MOMENT ──
test("two tabs at the same moment: both get their page, and one plan and one customer come of it", async () => {
  const t = setup(), all = await Promise.all([t.me("/checkout", PRO), t.me("/checkout", PRO), t.me("/checkout", PRO)]); assert.deepEqual(all.map((x) => x.status), [200, 200, 200]);
  assert.equal(new Set(all.map((x) => x.data.url)).size, 1); assert.equal(Object.keys(t.S.customers).length, 1); assert.equal(t.S.sessions.length, 1);
});
test("somebody is paying on the first page right now: no second one, and the account can't be deleted under it", async () => {
  for (const form of [false, true]) {
    const t = setup(form ? ON : {}); await t.me("/checkout", { ...PRO, form }); const s = t.S.sessions[0]; s.paying = true; later(t);
    const r = await t.me("/checkout", { ...PRO, plan: "max", form }); assert.equal(r.status, 409, JSON.stringify(r.data)); assert.match(r.data.error, /a payment being sorted out/); assert.equal(t.S.sessions.filter((x) => x.status === "open").length, 1);
    await assert.rejects(closePlan(t.env, "u1", { fetchFn: t.S.fetch })); assert.ok(t.S.pay(s.id)); assert.equal((await t.me("?fresh=1")).data.plan.id, "pro"); assert.equal(t.S.subs.length, 1);
    await closePlan(t.env, "u1", { fetchFn: t.S.fetch }); assert.equal(t.S.subs[0].status, "canceled");
  }
});
test("a payment begun on a page while the next one is being made: that next one is closed again", async () => {
  const t = setup(), fetchFn = t.S.fetch; let first = true; t.S.fetch = async (url, init) => { const r = await fetchFn(url, init); if (first && init.method === "POST" && /\/checkout\/sessions$/.test(url)) { first = false; t.S.sessions.push({ ...t.S.sessions[0], id: "cs_other", url: "https://checkout.stripe.com/c/cs_other", metadata: { ...t.S.sessions[0].metadata, n: "0" }, paying: true }); } return r; };
  const r = await t.me("/checkout", PRO); assert.equal(r.status, 409, JSON.stringify(r.data)); assert.deepEqual(t.S.sessions.map((s) => s.status), ["expired", "open"]);
});
test("a deletion that stopped half way: a plan can still be bought", async () => {
  const t = setup(); await t.me("/checkout", PRO); await closePlan(t.env, "u1", { fetchFn: t.S.fetch }); await new Promise((ok) => setTimeout(ok, 5)); const r = await t.me("/checkout", { ...PRO, plan: "max" }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.ok(t.S.pay(r.data.url)); assert.equal((await t.me("?fresh=1")).data.plan.id, "max");
});

// ── THE REST ──
test("a price set for the wrong one of two that cost the same is never sold", async () => {
  const mixed = KEYS.STRIPE_PRICES.replace("ultra_month=price_ultra_month", "ultra_month=price_pro_year"), t = setup({ STRIPE_PRICES: mixed });
  assert.equal((await t.me("/checkout", { ...PRO, every: "year" })).status, 200, "$200 a year"); const r = await t.me("/checkout", { ...PRO, plan: "ultra" }); assert.equal(r.status, 409); assert.equal(r.data.why, "price");
});
test("a new card while a smaller plan waits: the plan is paid with it, and the change stays", async () => {
  const t = setup(), sub = await buy(t, { ...PRO, plan: "max" }); assert.equal((await t.me("/change", PRO)).data.next.id, "pro"); const p = t.S.newCard((await t.me("/card", {})).data.url); p.created += 60;
  const d = (await t.me("/billing?fresh=1")).data; assert.equal(d.card.last4, "0005"); assert.equal(sub.default_payment_method, p.id); assert.equal((await t.me("?fresh=1")).data.next.id, "pro");
});
test("the form's time is said as how long it lasts, whatever the computer's clock says", async () => {
  const t = setup(ON), r = await t.me("/checkout", { ...PRO, form: true }); assert.ok(r.data.form.lasts > 30 * 60_000 && r.data.form.lasts <= 31 * 60_000, JSON.stringify(r.data));
});
test("the customer deleted at Stripe: the plan has ended, nothing is stuck, and another can be bought", async () => {
  const t = setup(), sub = await buy(t), cus = sub.customer; t.S.gone(cus);
  assert.equal(await t.news({ ...sub, metadata: { uid: "u1", plan: "pro" } }, { type: "customer.subscription.deleted" }), 200); assert.equal((await t.me("")).data.state, "ended");
  const u = setup(); u.S.gone((await buy(u)).customer); assert.equal((await u.me("/cancel", {})).status, 409); assert.equal((await u.me("?fresh=1")).data.state, "ended"); await buy(u); assert.equal((await u.me("")).data.state, "active"); assert.equal(Object.keys(u.S.customers).length, 2);
});
