// PAYING (2026-12-25), against a pretend Stripe: every state, news in any order, two taps, two devices, and never a second charge.
import test from "node:test";
import { TEAM, monthOf } from "../src/plan-config.mjs";
import assert from "node:assert/strict";
import { handlePlan, donePage, teamNote } from "../src/plan-routes.mjs";
import { reconcile, closePlan, signedByStripe, endWithCredit, teamPaid } from "../src/plan-stripe.mjs";
import { gate } from "../src/plan-meter.mjs";
import { account } from "../src/plan-ledger.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const setup = () => { const env = planEnv(), S = fakeStripe(), kept = new Map(); env.CODER_BUCKET = { get: async (k) => (kept.has(k) ? { text: async () => kept.get(k) } : null), put: async (k, v) => { kept.set(k, v); }, delete: async (k) => { kept.delete(k); } };
  const as = (id = "u1", email = "a@x.test") => async (what, body, { ua = "Chrome", method } = {}) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: method || (body ? "POST" : "GET"), ...(body ? { body: JSON.stringify(body) } : {}), headers: { "user-agent": ua } }), env, null, { authUser: async () => ({ id, email }), coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, data: await r.json() }; };
  const news = async (o, x) => (await handlePlan(await S.news(o, x), env, null, {}, { fetchFn: S.fetch })).status;
  return { env, S, me: as(), as, news, kept }; };
const PRO = { kind: "plan", plan: "pro", every: "month" }, plan = (p, e = "month") => ({ kind: "plan", plan: p, every: e });
const buy = async (t, what = PRO) => { const r = await t.me("/checkout", what === "pack" ? { kind: "pack" } : what); assert.equal(r.status, 200, JSON.stringify(r.data)); const c = t.S.pay(r.data.url); assert.ok(c, "paid"); await t.news(t.S.sessions.at(-1)); return c; };

test("off: nothing to see, nothing to buy", async () => {
  const t = setup(); t.env.CODER_PLANS = "off";
  assert.deepEqual((await t.me("")).data, { ok: true, on: false }); assert.equal((await t.me("/checkout", PRO)).status, 404);
});
test("from no plan to a plan: refused before, a page to pay on, then in, before and without the news", async () => {
  const t = setup();
  assert.equal((await t.me("")).data.state, "none"); assert.equal((await gate(t.env, "u1", "a@x.test")).status, 402);
  const r = await t.me("/checkout", PRO); assert.equal(r.data.url.slice(0, 28), "https://checkout.stripe.com/");
  const a = t.S.sessions[0].asked; assert.equal(a.managed_payments.enabled, "true"); assert.equal(a.success_url, "https://gofarther.dev/plans?paid=plan"); assert.equal(a.payment_method_types, undefined);
  assert.equal((await t.me("")).data.state, "none", "a page opened is not a plan");
  t.S.pay(r.data.url);
  const v = (await t.me("?fresh=1")).data; assert.equal(v.state, "active"); assert.equal(v.month.used, 0); assert.equal(await gate(t.env, "u1", "a@x.test"), null);
  assert.equal((await t.me("/checkout", PRO)).status, 409, "never a second plan");
});
test("two taps get one page; a later one closes the earlier; one paid meanwhile is not sold again", async () => {
  const t = setup();
  const [a, b] = await Promise.all([t.me("/checkout", PRO), t.me("/checkout", PRO)]);
  assert.equal(a.data.url, b.data.url); assert.equal(t.S.sessions.length, 1); assert.equal(Object.keys(t.S.customers).length, 1);
  t.env.PLAN_ACCOUNT.all.get("u1").it.s.tries[0].at -= 20_000;
  const c = await t.me("/checkout", PRO); assert.notEqual(c.data.url, a.data.url); assert.equal(t.S.pay(a.data.url), false, "the first page is closed"); assert.ok(t.S.pay(c.data.url));
  t.env.PLAN_ACCOUNT.all.get("u1").it.s.tries[0].at -= 20_000;
  assert.equal((await t.me("/checkout", PRO)).status, 409); assert.equal(t.S.subs.length, 1);
});
test("cancel: runs to its end, can be taken back; a renewal starts the month again", async () => {
  const t = setup(); await buy(t);
  assert.equal((await t.me("/cancel", {})).data.state, "ending"); assert.equal(await gate(t.env, "u1"), null);
  assert.equal((await t.me("/resume", {})).data.state, "active");
  await account(t.env, "u1", "open", { id: "z", est: 1 }); await account(t.env, "u1", "close", { id: "z", ticks: monthOf("pro") / 5 }); assert.equal((await t.me("")).data.month.used, 20);
  const later = Date.now() + 30 * 86400000 + 5000; t.S.renew(); await reconcile(t.env, "u1", { fetchFn: t.S.fetch });
  assert.equal((await account(t.env, "u1", "view", {}, later)).view.month.used, 0);
});
test("a payment refused: two weeks of grace, then paused; cancelling then ends it at once and stops the card being tried", async () => {
  const t = setup(); await buy(t); const day = 86400000, end = t.S.subs[0].items.data[0].current_period_end * 1000;
  t.S.renew(false); assert.equal(await t.news(t.S.subs[0]), 200);
  const at = async (d) => (await account(t.env, "u1", "view", {}, end + d * day)).view; assert.equal((await at(13)).state, "past_due"); assert.equal((await at(15)).state, "unpaid"); assert.equal((await at(15)).stopped.which, "past_due");
  await t.me("/cancel", {}); assert.equal(t.S.subs[0].status, "canceled");
});
test("refunded: over now and never renewed; buying again the same day works", async () => {
  const t = setup(), c = await buy(t); c.refunded = true; c.created -= 600; t.S.subs[0].items.data[0].current_period_start -= 600;
  await t.news({ object: "refund", charge: c.id });
  assert.equal((await t.me("")).data.state, "refunded"); assert.equal(t.S.subs[0].status, "canceled");
  t.env.PLAN_ACCOUNT.all.get("u1").it.s.tries = [];
  await buy(t); assert.equal((await t.me("")).data.state, "active");
});
test("disputed: paused while open, back when won, over when lost; a bank's question changes nothing", async () => {
  const t = setup(), c = await buy(t), after = async (st) => { t.S.fight(c, st); await t.news({ object: "dispute", charge: c.id }); return (await t.me("")).data.state; };
  assert.equal(await after("warning_needs_response"), "active"); assert.equal(await after("needs_response"), "disputed"); assert.equal((await gate(t.env, "u1")).status, 402);
  assert.equal(await after("won"), "active"); assert.equal(await after("lost"), "refunded");
});
test("packs: only when switched on, never past the person's own limit, given back when refunded", async () => {
  const t = setup(); await buy(t);
  assert.equal((await t.me("/checkout", { kind: "pack" })).data.why, "off"); assert.equal((await t.me("/more", { on: true, cap: 1234567 })).status, 400);
  await t.me("/more", { on: true }); const c = await buy(t, "pack"); let v = (await t.me("")).data; assert.equal(v.packs.count, 1); assert.equal(v.more.spent, 1000);
  t.env.PLAN_ACCOUNT.all.get("u1").it.s.tries = [];
  assert.equal((await t.me("/checkout", { kind: "pack" })).data.why, "cap"); assert.equal(t.S.charges.length, 2);
  c.refunded = true; await t.news(c); v = (await t.me("")).data; assert.equal(v.packs.count, 0); assert.equal(v.state, "active", "the plan is not touched");
});
test("news: signed, for us, fresh; the same twice, and out of order, ends in the same place", async () => {
  const t = setup(); await buy(t); const sub = t.S.subs[0];
  assert.equal(await t.news(sub, { secret: "whsec_other" }), 400); assert.equal(await t.news(sub, { at: Date.now() - 400_000 }), 400);
  const r = await t.S.news(sub), body = await r.text(); assert.equal(await signedByStripe(t.env, body + " ", r.headers.get("stripe-signature")), false); assert.equal(await signedByStripe({}, body, r.headers.get("stripe-signature")), false);
  sub.status = "canceled"; await t.news(sub, { eid: "evt_new" }); const asked = t.S.asked.length;
  assert.equal(await t.news({ ...sub, status: "active" }, { eid: "evt_old", type: "customer.subscription.created" }), 200); assert.equal((await t.me("")).data.state, "ended", "old news says active; Stripe's truth is read");
  const n = t.S.asked.length; assert.ok(n > asked); await t.news(sub, { eid: "evt_new" }); assert.ok(t.S.asked.length - n < 3, "seen: not worked through again");
});
test("a slow, older reading does not undo a newer one", async () => {
  const t = setup(); await buy(t); let go; const wait = new Promise((ok) => { go = ok; });
  const slow = reconcile(t.env, "u1", { fetchFn: async (u, i) => { const r = await t.S.fetch(u, i); await wait; return r; } });
  await new Promise((ok) => setTimeout(ok, 5)); await t.me("/cancel", {}); go(); await slow; assert.equal((await t.me("")).data.state, "ending");
});
test("news while Stripe can't be asked is asked for again; news of strangers is nothing", async () => {
  const t = setup(); await buy(t); t.S.down = true; assert.equal(await t.news(t.S.subs[0], { eid: "e9" }), 500); t.S.down = false; t.S.subs[0].status = "canceled"; assert.equal(await t.news(t.S.subs[0], { eid: "e9" }), 200); assert.equal((await t.me("")).data.state, "ended");
  assert.equal(await t.news({ object: "customer", id: "cus_nobody" }), 200); assert.equal(await t.news({ object: "product" }), 200);
  t.S.customers.cus_x = { id: "cus_x", metadata: { uid: "u1" } }; assert.equal(await t.news({ customer: "cus_x" }), 200); assert.equal((await account(t.env, "u1", "who")).customer !== "cus_x", true);
});
test("Stripe down or its price wrong: plain words, nothing sold, nothing of Stripe's own told", async () => {
  const t = setup(); t.S.down = true; let r = await t.me("/checkout", PRO); assert.equal(r.status, 503); assert.match(r.data.error, /Nothing was charged/); assert.ok(!/stripe|secret/i.test(r.data.error));
  t.S.down = false; t.env.STRIPE_PRICES = t.env.STRIPE_PRICES.replace("price_pro_month", "price_odd"); t.S.prices.price_odd = { ...t.S.prices.price_pro_month, unit_amount: 9900 }; r = await t.me("/checkout", PRO); assert.equal(r.data.why, "price"); assert.equal(t.S.sessions.length, 0);
});
test("the phone app sees its plan and use, no price, nothing to buy; it can still cancel", async () => {
  const t = setup(); await buy(t); const ua = "x GoFartherApp/0.1.0", v = await t.me("", null, { ua });
  assert.equal(v.data.state, "active"); assert.ok(!/\$|price|pack|url/.test(JSON.stringify(v.data))); for (const w of ["checkout", "portal", "more"]) assert.equal((await t.me("/" + w, { ...PRO, on: true }, { ua })).status, 403);
  assert.equal((await t.me("/cancel", {}, { ua })).data.state, "ending");
});
test("each account only its own; someone on the free list is never sold a plan", async () => {
  const t = setup(); await buy(t); const other = t.as("u2", "b@x.test"); assert.equal((await other("")).data.state, "none"); assert.equal((await other("/cancel", {})).status, 409); assert.equal((await other("/portal", {})).status, 409);
  const own = t.as("u3", "owner@x.test"); assert.equal((await own("")).data.state, "free"); assert.equal((await own("/checkout", PRO)).status, 409);
});
test("deleting the account ends the plan and closes its pages first; when Stripe can't be told, it says so and nothing goes", async () => {
  const t = setup(); await buy(t); await t.me("/more", { on: true }); await t.me("/checkout", { kind: "pack" });
  t.S.down = true; await assert.rejects(closePlan(t.env, "u1", { fetchFn: t.S.fetch })); assert.ok(t.env.PLAN_ACCOUNT.of("u1")); t.S.down = false;
  await closePlan(t.env, "u1", { fetchFn: t.S.fetch }); assert.equal(t.S.subs[0].status, "canceled"); assert.equal(t.S.sessions.at(-1).status, "expired"); assert.equal(t.env.PLAN_ACCOUNT.of("u1"), undefined);
  await t.news(t.S.subs[0]); assert.equal(t.env.PLAN_ACCOUNT.of("u1"), undefined, "late news writes nothing back");
  const e = planEnv("off", { STRIPE_SECRET_KEY: "" }); e.PLAN_ACCOUNT.fail = true; await closePlan(e, "u1"); await closePlan({}, "u1");
});
test("Contact sales is kept as a feedback report is, area Sales", async () => {
  const t = setup(); assert.equal((await t.me("/contact", { message: "" })).status, 400); assert.equal((await t.me("/contact", { message: "x", email: "nope" })).status, 400);
  assert.equal((await t.me("/contact", { name: "N", company: "Co", people: "20", message: "We need more\nplease" })).data.sent, true);
  const rec = JSON.parse([...t.kept].find(([k]) => k.startsWith("coder-feedback/"))[1]); assert.equal(rec.area, "Sales"); assert.match(rec.details, /Answer to: a@x\.test/); assert.match(rec.title, /Contact sales: Co/);
});
test("the page a payment from the desktop app ends on says nothing of the account", async () => { assert.match(await donePage().text(), /go back to the app/); });

const wait = (t) => { t.env.PLAN_ACCOUNT.all.get("u1").it.s.tries = []; }, at = async (t, when) => (await account(t.env, "u1", "view", {}, when)).view;
test("each plan by the month and by the year is sold at its own price, and one that isn't there not at all", async () => {
  for (const [p, e, c] of [["pro", "year", 20000], ["max", "month", 10000], ["ultra", "year", 200000]]) { const t = setup(), pay = await buy(t, plan(p, e)); assert.equal(pay.amount, c); const v = (await t.me("")).data; assert.equal(v.plan.id, p); assert.equal(v.plan.every, e); assert.equal(v.state, "active"); assert.equal(v.end - v.start > 300 * 86400000, e === "year"); }
  const t = setup(); for (const b of [{ kind: "plan" }, plan("team"), plan("pro", "week"), { kind: "individual" }]) assert.equal((await t.me("/checkout", b)).status, 400);
  t.env.STRIPE_PRICES = "pro_month=price_pro_month"; assert.equal((await t.me("")).data.on, false, "a price missing: plans are not on");
});
test("two taps on two plans: one page is left to pay on", async () => {
  const t = setup(), a = await t.me("/checkout", PRO), b = await t.me("/checkout", plan("max")); assert.notEqual(a.data.url, b.data.url); assert.equal(t.S.pay(a.data.url), false); assert.ok(t.S.pay(b.data.url)); assert.equal((await t.me("?fresh=1")).data.plan.id, "max");
});
test("going up: Stripe's page shows and takes the difference, then it is so at once; a card refused changes nothing", async () => {
  const t = setup(); await buy(t); const r = await t.me("/change", plan("max")); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.match(r.data.url, /^https:\/\/billing\.stripe\.com\//); assert.equal((await t.me("?fresh=1")).data.plan.id, "pro", "a page opened changes nothing");
  t.S.confirm(r.data.url, false); assert.equal((await t.me("?fresh=1")).data.plan.id, "pro"); assert.equal(t.S.charges.length, 1);
  assert.ok(Math.abs(t.S.confirm(r.data.url) - 8000) < 5); await t.news(t.S.subs[0]); const v = (await t.me("")).data; assert.equal(v.plan.id, "max"); assert.equal(v.plan.price, "$100"); assert.equal(t.S.subs.length, 1);
  const c = t.S.configs[0].features; assert.equal(c.subscription_cancel.enabled, "false"); assert.equal(c.subscription_update.proration_behavior, "always_invoice"); assert.equal(Object.keys(c.subscription_update.products).length, 4); assert.equal(t.S.confirms[0].asked.flow_data.after_completion.redirect.return_url, "https://gofarther.dev/plans?paid=max-month");
  await t.me("/change", plan("ultra")); assert.equal(t.S.configs.length, 1, "set up once");
});
test("going down: from the end of what is paid, nothing charged now; it can be taken back; two taps are one", async () => {
  const t = setup(); await buy(t, plan("ultra")); const end = (await t.me("")).data.end; const [a, b] = await Promise.all([t.me("/change", PRO), t.me("/change", PRO)]); assert.equal(a.status, 200, JSON.stringify(a.data)); assert.equal(b.status, 200, JSON.stringify(b.data)); assert.equal(t.S.schedules.length, 1);
  let v = (await t.me("")).data; assert.equal(v.plan.id, "ultra"); assert.deepEqual(v.next, { id: "pro", name: "Pro", every: "month", price: "$20", at: end }); assert.equal(t.S.charges.length, 1); assert.equal((await t.me("/change", plan("max"))).data.why, "next");
  v = (await t.me("/stay", {})).data; assert.equal(v.next, undefined); assert.equal(v.plan.id, "ultra"); await t.me("/change", PRO); t.S.renew(); await t.news(t.S.subs[0]); const s = t.env.PLAN_ACCOUNT.of("u1").sub; assert.equal(s.plan, "pro"); assert.equal(s.next, undefined); assert.equal(t.S.charges.at(-1).amount, 2000); assert.equal((await at(t, end + 1000)).month.used, 0);
});
test("month to year at once, what is left taken off; year to month at the end of the paid year; up in the middle of a year", async () => {
  const t = setup(); await buy(t); let r = await t.me("/change", plan("pro", "year")); assert.ok(Math.abs(t.S.confirm(r.data.url) - 18000) < 5); let v = (await t.me("?fresh=1")).data; assert.equal(v.plan.every, "year"); assert.ok(v.end > Date.now() + 360 * 86400000); assert.ok(v.month.resetsAt < Date.now() + 32 * 86400000);
  v = (await t.me("/change", PRO)).data; assert.equal(v.next.every, "month"); assert.equal(v.next.at, v.end); await t.me("/stay", {});
  const i = t.S.subs[0].items.data[0]; i.current_period_start -= 182 * 86400; i.current_period_end -= 182 * 86400; r = await t.me("/change", plan("max", "year")); const due = t.S.confirm(r.data.url); assert.ok(due > 39000 && due < 41500, String(due)); v = (await t.me("?fresh=1")).data; assert.equal(v.plan.id, "max"); assert.equal(v.end, i.current_period_end * 1000, "the year goes on");
});
test("a yearly plan: cancelled runs to the end of the year; refunded in full it is over; the page is told the whole year's price", async () => {
  const t = setup(), c = await buy(t, plan("max", "year")); const v = (await t.me("/cancel", {})).data; assert.equal(v.state, "ending"); assert.ok(v.end > Date.now() + 360 * 86400000); assert.equal(v.plan.price, "$1,000"); assert.equal((await at(t, v.end - 1000)).state, "ending"); await t.me("/resume", {});
  c.refunded = true; await t.news(c); assert.equal((await t.me("")).data.state, "refunded"); assert.equal(t.S.subs[0].status, "canceled");
});
test("cancelling or deleting with a change waiting: the change goes too; a cancelled or unpaid plan isn't changed", async () => {
  const t = setup(); await buy(t, plan("max")); await t.me("/change", PRO); let v = (await t.me("/cancel", {})).data; assert.equal(v.state, "ending"); assert.equal(v.next, undefined); assert.equal((await t.me("/change", plan("ultra"))).data.why, "ending"); await t.me("/resume", {});
  assert.equal((await t.me("/change", plan("max"))).data.why, "same"); await t.me("/change", PRO); await closePlan(t.env, "u1", { fetchFn: t.S.fetch }); assert.equal(t.S.subs[0].status, "canceled");
  const u = setup(); assert.equal((await u.me("/change", PRO)).data.why, "none"); assert.equal((await u.me("/stay", {})).status, 409); await buy(u); u.S.renew(false); await u.news(u.S.subs[0]); assert.equal((await u.me("/change", plan("max"))).data.why, "have"); assert.equal((await u.me("/change", plan("max"), { ua: "x GoFartherApp/1" })).status, 403);
});
test("kept in one tab, a smaller plan chosen there, and Keep pressed in an old tab: it is kept, and the change still waits", async () => {
  const t = setup(); await buy(t, plan("max")); await t.me("/cancel", {}); await t.me("/resume", {}); await t.me("/change", PRO);
  const r = await t.me("/resume", {}); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.state, "active"); assert.equal(r.data.next.name, "Pro"); assert.equal(t.S.charges.length, 1);
});
test("the page is told the same list for every plan", async () => {
  const v = (await setup().me("")).data; assert.deepEqual(v.gives.map((g) => g[0]), ["Coder", "Mates"]); assert.deepEqual(v.plans.map((p) => p.use), ["Usage for everyday work", "5x the usage of Pro", "10x the usage of Pro", "25x the usage of Pro"]); assert.equal(v.save, 17); assert.deepEqual(v.team, { open: false, price: { month: "$150", year: "$1,500" }, seats: [{ id: "standard", name: "Standard", price: { month: "$25", year: "$250" } }, { id: "premium", name: "Premium", price: { month: "$125", year: "$1,250" } }], kinds: [{ name: "Standard", price: { month: "$25", year: "$250" }, use: "the usage of Pro" }, { name: "Premium", price: { month: "$125", year: "$1,250" }, use: "the usage of Max" }], most: 100 });
});

test("ended now for a team: the days left are credited once; an unpaid renewal is not; a change waiting goes", async () => {
  const t = setup(); await buy(t, plan("max")); await t.me("/change", PRO); assert.deepEqual(await endWithCredit(t.env, "u1", { fetchFn: t.S.fetch }), { ok: true, credited: true, moved: false }); assert.ok(Math.abs(t.S.credit - 10000) < 5, String(t.S.credit));
  assert.equal(t.S.subs[0].status, "canceled"); assert.deepEqual(await endWithCredit(t.env, "u1", { fetchFn: t.S.fetch }), { ok: true, credited: false, moved: false }); assert.ok(t.S.credit <= 10000); assert.equal((await t.me("")).data.state, "ended");
  const u = setup(); await buy(u); u.S.renew(false); await u.news(u.S.subs[0]); assert.equal((await endWithCredit(u.env, "u1", { fetchFn: u.S.fetch })).credited, false); assert.equal(u.S.credit, undefined); assert.equal(u.S.subs[0].status, "canceled");
});

test("a team paid for: the personal plan goes on beside it, each paid for by itself, and it is said in words first", async () => {
  const t = setup(); await buy(t); assert.equal(TEAM.endsPersonal, false); assert.deepEqual(await teamPaid(t.env, "u1", { fetchFn: t.S.fetch }), { ok: true, credited: false, moved: false }); assert.equal(t.S.subs[0].status, "active");
  assert.match(teamNote("Max"), /Max plan/); assert.doesNotMatch(teamNote("Max"), /ends/); assert.equal((await setup().me("")).data.team.note, undefined, "not said to someone without a plan");
});

test("what is left goes to the team's own customer, once, also when it is cut off half way", async () => {
  const t = setup(); await buy(t, plan("max")); const mine = t.S.subs[0].customer; t.S.customers.cus_team = { id: "cus_team", object: "customer", metadata: {} };
  const o = { to: "cus_team", fetchFn: async (u, i) => { if (String(u).includes(mine + "/balance_transactions") && !o.ok) throw new Error("cut"); return t.S.fetch(u, i); } };
  await assert.rejects(endWithCredit(t.env, "u1", o)); o.ok = true; assert.equal((await endWithCredit(t.env, "u1", o)).moved, true); assert.equal((await endWithCredit(t.env, "u1", o)).moved, false);
  assert.equal(t.S.customers.cus_team.left, -t.S.credit); assert.equal(t.S.customers[mine].left, 0); assert.ok(Math.abs(t.S.credit - 10000) < 5);
});
test("without Managed Payments the address and a tax number are asked for; with it, Stripe does that", async () => {
  const t = setup(); await t.me("/checkout", PRO); assert.equal(t.S.sessions[0].asked.tax_id_collection, undefined);
  const u = setup(); u.env.STRIPE_MANAGED = "off"; await u.me("/checkout", PRO); const a = u.S.sessions[0].asked; assert.equal(a.billing_address_collection, "required"); assert.equal(a.tax_id_collection.enabled, "true"); assert.equal(a.customer_update.name, "auto");
});
