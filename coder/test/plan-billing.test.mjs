// SETTINGS > BILLING, THE SERVER'S SIDE (2026-12-29; src/plan-billing.mjs), against a pretend Stripe: only one's own cards and invoices, nothing
// of a card kept, a part that can't be read, and the backup card: once for each renewal, never twice, never for what is over.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { TRY_AGAIN_MS } from "../src/plan-billing.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const setup = async ({ managed = "off", backup = true } = {}) => {
  const env = planEnv("on", { STRIPE_MANAGED: managed }), S = fakeStripe();
  const as = (id, extra = {}) => async (what, body, ua = "Chrome", method) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: method || (body ? "POST" : "GET"), ...(body ? { body: JSON.stringify(body) } : {}), headers: { "user-agent": ua } }), env, null, { authUser: async () => ({ id, email: id + "@x.test", ...extra }), coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, data: await r.json() }; };
  const news = async (o, x = {}, now) => (await handlePlan(await S.news(o, { ...x, ...(now ? { at: now } : {}) }), env, null, {}, { fetchFn: S.fetch, ...(now ? { now } : {}) })).status;
  const t = { env, S, as, me: as("u1"), news, pays: () => S.asked.filter((x) => /\/pay$/.test(x.path)), rec: () => env.PLAN_ACCOUNT.of("u1") };
  const join = async (who) => { S.pay((await who("/checkout", { kind: "plan", plan: "pro", every: "month" })).data.url); await who("?fresh=1"); return S.subs.at(-1); };
  t.join = join; t.sub = await join(t.me);
  if (backup) { const r = await t.me("/backup", {}); assert.equal(r.status, 200, JSON.stringify(r.data)); t.spare = S.pay(r.data.url); }
  return t;
};
const V = { brand: "visa", last4: "4242", month: 4, year: 2030 }, M = { brand: "mastercard", last4: "5454", month: 4, year: 2030 };

test("the card, the backup card and the invoices, newest first, and nothing more of a card than its face", async () => {
  const t = await setup(); await t.me("/more", { on: true, cap: 5000 }); t.S.pay((await t.me("/checkout", { kind: "pack" })).data.url); t.S.charges.at(-1).created += 60;
  const r = await t.me("/billing"), d = r.data; assert.equal(r.status, 200);
  assert.deepEqual([d.card, d.backup, d.canBackup, d.moreInvoices, d.tried], [V, M, true, false, undefined]);
  assert.deepEqual(d.invoices.map((x) => [x.what, x.cents, x.status, x.file]), [["Extra usage", 1000, "", "Receipt"], ["Pro plan", 2000, "", "PDF"]]);
  for (const i of d.invoices) assert.match(i.url, /^https:\/\/pay\.stripe\.com\//);
  assert.doesNotMatch(JSON.stringify(d), /fp_secret|pm_|cus_|sub_/, "no fingerprint and no id");
  assert.doesNotMatch(JSON.stringify(t.rec()), /(?<!\d)(4242|5454)(?!\d)|visa|mastercard|exp_/i, "nothing of a card is kept");
});
test("only one's own: another account sees none of it, a customer named in the request is not looked at, and it needs a sign-in", async () => {
  const t = await setup(), eve = t.as("eve"), cus = t.sub.customer;
  assert.deepEqual((await eve("/billing?customer=" + cus)).data, { ok: true, card: null, backup: null, canBackup: false, invoices: [], moreInvoices: false });
  await t.join(eve); t.S.asked.length = 0;
  const d = (await eve("/billing?customer=" + cus)).data; assert.equal(d.backup, null); assert.equal(d.invoices.length, 1); assert.ok(t.S.asked.every((x) => !JSON.stringify(x).includes('"' + cus + '"') && !x.path.split("/").includes(cus)));
  assert.equal((await eve("/backup", { remove: true, customer: cus, payment_method: t.spare.id })).status, 200); assert.equal(t.S.pms[t.spare.id].customer, cus, "still the other one's");
  assert.equal((await handlePlan(new Request("https://gofarther.dev/api/coder/plan/billing"), t.env, null, { authUser: async () => null, coderAllowed: () => true })).status, 401);
});
test("not in the phone apps, and not in a team's place", async () => {
  const t = await setup(), seat = t.as("u1", { place: { team: "t1", teamName: "Shop", role: "member" } });
  for (const [what, body] of [["/billing"], ["/card", {}], ["/backup", {}]]) { assert.equal((await t.me(what, body, "GoFartherApp/1")).status, 403); assert.equal((await seat(what, body)).status, 403); }
  assert.equal((await t.me("/card", undefined, "Chrome", "GET")).status, 405);
});
test("Stripe not answering: the part that can't be read says so, and the other shows", async () => {
  const t = await setup(); t.S.no = /^\/invoices/; let d = (await t.me("/billing")).data; assert.deepEqual([d.card, d.invoices], [V, false]);
  t.S.no = /payment_methods/; d = (await t.me("/billing")).data; assert.equal(d.card, false); assert.equal(d.canBackup, false); assert.equal(d.invoices.length, 1);
  t.S.no = null; t.S.down = true; const r = await t.me("/billing"); assert.equal(r.status, 200); assert.deepEqual([r.data.card, r.data.invoices], [false, false]);
});
test("the card changed on Stripe's page is the one the plan is paid with from then on", async () => {
  const t = await setup(), r = await t.me("/card", {}), a = t.S.confirms.at(-1).asked; assert.equal(a.flow_data.type, "payment_method_update"); assert.equal(a.flow_data.after_completion.redirect.return_url, "https://gofarther.dev/settings/billing?card=1");
  const p = t.S.newCard(r.data.url); assert.equal(t.sub.default_payment_method === p.id, false);
  const d = (await t.me("/billing?fresh=1")).data; assert.equal(d.card.last4, "0005"); assert.equal(d.backup.last4, "5454"); assert.equal(t.sub.default_payment_method, p.id);
  const q = t.S.newCard((await t.me("/card", {})).data.url, "visa", "1111"); assert.equal(await t.news(t.S.customers[t.sub.customer], { type: "customer.updated" }), 200); assert.equal(t.sub.default_payment_method, q.id, "the news alone does it too");
});
test("a card kept at Stripe from before and made the main one there is the plan's too, from the news of that choice", async () => {
  const t = await setup(), was = t.sub.default_payment_method, cus = t.S.customers[t.sub.customer], at = Date.now(), says = (made, x = { invoice_settings: { default_payment_method: was } }) => t.news(cus, { type: "customer.updated", was: x, made: Math.floor((at + made) / 1000) });
  const p = t.S.newCard((await t.me("/card", {})).data.url); await t.me("/billing?fresh=1"); assert.equal(t.sub.default_payment_method, p.id); cus.theirs = was;
  assert.equal(await says(3600_000, { email: "old@x.test" }), 200); assert.equal(t.sub.default_payment_method, p.id, "news of something else changes no card");
  assert.equal(await says(-3600_000), 200); assert.equal(t.sub.default_payment_method, p.id, "nor does a choice made before the plan's own card came");
  assert.equal(await says(3600_000), 200); assert.equal(t.sub.default_payment_method, was); assert.equal((await t.me("/billing")).data.card.last4, "4242"); assert.equal(t.S.charges.length, 1, "nothing is charged by it");
});
test("a backup card: saved without paying, a newer one takes its place, and Remove takes off every one of them, never the main card", async () => {
  const t = await setup(), a = t.S.sessions.at(-1).asked; assert.equal(a.mode, "setup"); assert.equal(a.payment_method_types[0], "card"); assert.equal(a.line_items, undefined); assert.equal(t.S.charges.length, 1);
  await new Promise((ok) => setTimeout(ok, 1100)); const two = t.S.pay((await t.me("/backup", { app: true })).data.url); two.card.last4 = "9999"; assert.match(t.S.sessions.at(-1).asked.success_url, /\/plan-done$/); assert.equal((await t.me("/billing")).data.backup.last4, "9999");
  const d = (await t.me("/backup", { remove: true })).data; assert.equal(d.backup, null); assert.deepEqual(d.card, V); assert.equal(t.S.pms[t.spare.id].customer, null); assert.equal(two.customer, null); assert.equal(t.S.pms[t.sub.default_payment_method].customer, t.sub.customer);
  assert.equal((await t.me("?fresh=1")).data.state, "active");
});
test("declined, then paid with the backup card: once, however often and in whatever order the news comes", async () => {
  const t = await setup(); t.S.renew(false); const inv = t.S.invoices[0], then = t.sub.items.data[0].current_period_start * 1000 + 60_000;
  const at = [["invoice.payment_failed", "evt_a"], ["customer.subscription.updated", "evt_b"], ["invoice.payment_failed", "evt_a"], ["charge.failed", "evt_c"]];
  assert.deepEqual(await Promise.all(at.map(([type, eid]) => t.news(inv, { type, eid }, then))), [200, 200, 200, 200]);
  for (const [type, eid] of [...at].reverse()) assert.equal(await t.news(inv, { type, eid }, then), 200);
  assert.equal(inv.status, "paid"); assert.equal(t.S.charges.length, 2); assert.equal(t.S.charges[1].pm, t.spare.id); assert.equal(new Set(t.pays().map((x) => x.key)).size, 1);
  const v = (await t.me("")).data; assert.equal(v.state, "active"); const d = (await t.me("/billing")).data; assert.equal(d.tried.paid, true); assert.deepEqual(d.card, V, "the main card stays the main card");
  t.S.renew(false); await t.news(t.S.invoices[0]); assert.equal(t.S.charges.length, 3, "the next declined renewal has its own one try");
});
test("the backup card's try is said under the plan it was for, never under a plan bought after that one ended, the same day", async () => {
  const t = await setup(), now = Math.floor(Date.now() / 1000), i = t.sub.items.data[0]; i.current_period_start = now - 6 * 3600; i.current_period_end = now + 30 * 86400; t.sub.status = "past_due"; await t.me("?fresh=1");
  Object.assign(t.S.invoices[0], { status: "open", billing_reason: "subscription_cycle", amount_remaining: 2000 }); assert.equal(await t.news(t.S.invoices[0]), 200); assert.equal((await t.me("/billing")).data.tried.paid, true);
  t.sub.status = "canceled"; for (const x of Object.values(t.env.PLAN_ACCOUNT.all.get("u1").it.s.backups)) x.at -= 5 * 3600_000; await t.me("?fresh=1"); // (five hours ago)
  t.S.pay((await t.me("/checkout", { kind: "plan", plan: "max", every: "month" })).data.url); await t.me("?fresh=1"); assert.deepEqual([(await t.me("")).data.state, (await t.me("")).data.plan.id], ["active", "max"]); assert.equal((await t.me("/billing")).data.tried, undefined);
});
test("the backup card is declined too: one try for that invoice, and the plan stays past due", async () => {
  const t = await setup(); t.S.bad.add(t.spare.id); t.S.renew(false);
  for (let i = 0; i < 4; i++) assert.equal(await t.news(t.S.invoices[0], {}, t.sub.items.data[0].current_period_start * 1000 + 60_000), 200);
  assert.equal(t.pays().length, 1); assert.equal(t.S.charges.length, 1); assert.equal((await t.me("")).data.state, "past_due"); assert.equal((await t.me("/billing")).data.tried.paid, false);
});
test("the answer never came: the same request again, and one payment only", async () => {
  const t = await setup(); t.S.renew(false); t.S.lose = 1;
  assert.equal(await t.news(t.S.invoices[0], { eid: "evt_x" }), 500, "so Stripe sends it again"); assert.equal(t.rec().backups[t.S.invoices[0].id].state, "try");
  assert.equal(await t.news(t.S.invoices[0], { eid: "evt_x" }), 200); assert.equal(t.S.charges.length, 2); assert.equal(t.rec().backups[t.S.invoices[0].id].state, "paid"); assert.equal((await t.me("")).data.state, "active");
});
test("no answer for longer than Stripe remembers the request: left alone", async () => {
  const t = await setup(); t.S.renew(false); t.S.no = /\/pay$/; assert.equal(await t.news(t.S.invoices[0]), 500); t.S.no = null; const n = t.pays().length;
  t.env.PLAN_ACCOUNT.all.get("u1").it.s.backups[t.S.invoices[0].id].at -= TRY_AGAIN_MS + 1000;
  assert.equal(await t.news(t.S.invoices[0]), 200); assert.equal(t.pays().length, n); assert.equal(t.S.charges.length, 1);
});
test("not used for what is over, fought over, given back, not a renewal, or not tried yet", async () => {
  const no = async (what, f, o) => { const t = await setup(o); t.S.renew(false); await f(t); assert.equal(await t.news(t.S.invoices[0]), 200, what); assert.equal(t.pays().length, 0, what); };
  await no("cancelled at the end", (t) => { t.sub.cancel_at_period_end = true; }); await no("ended", (t) => { t.sub.status = "canceled"; }); await no("unpaid for good", (t) => { t.sub.status = "unpaid"; });
  await no("disputed", (t) => t.S.fight(t.S.charges[0], "needs_response")); await no("a change of plan", (t) => { t.S.invoices[0].billing_reason = "subscription_update"; }); await no("not tried", (t) => { t.S.invoices[0].attempted = false; });
  await no("a draft", (t) => { t.S.invoices[0].status = "draft"; }); await no("another customer's invoice", async (t) => { const cus = t.sub.customer; t.S.invoices[0].customer = "cus_other"; t.S.news_ = cus; }, {});
  await no("no backup card", () => {}, { backup: false }); await no("taken off", (t) => t.me("/backup", { remove: true })); await no("sold by Stripe, whatever the setting says now", (t) => { t.sub.managed_payments = { enabled: true }; });
  await no("the backup card is another customer's now", (t) => { t.S.pms[t.spare.id].customer = "cus_other"; });
});
test("Stripe as the seller: no backup card to add, none used, and the rest is there", async () => {
  const t = await setup({ managed: "", backup: false }), d = (await t.me("/billing")).data; assert.equal(d.canBackup, false); assert.deepEqual(d.card, V); assert.equal(d.invoices.length, 1);
  assert.equal((await t.me("/backup", {})).status, 409); t.S.renew(false); assert.equal(await t.news(t.S.invoices[0]), 200); assert.equal(t.pays().length, 0);
});

// ANOTHER CARD PUT IN AFTER A DECLINED RENEWAL (2026-12-31): what is owed is asked for at once, with that card.
const late = async (o = { backup: false }) => { const t = await setup(o); t.S.renew(false); const i = t.S.invoices[0]; i.created += 30; i.status_transitions.finalized_at += 30; assert.equal(await t.news(i), 200); assert.equal((await t.me("")).data.state, "past_due"); return t; };
const swap = async (t, f = () => {}) => { const p = t.S.newCard((await t.me("/card", {})).data.url, "visa", "1111"); p.created += 60; f(p); return p; };
test("back with another card: the declined renewal is paid with it, once, and the plan runs again", async () => {
  const t = await late(), p = await swap(t), d = (await t.me("/billing?fresh=1")).data;
  assert.equal(d.owed, "paid"); assert.equal(d.card.last4, "1111"); assert.equal((await t.me("")).data.state, "active"); assert.equal(t.S.charges.at(-1).pm, p.id); assert.equal(d.invoices[0].status, "", "nothing says Not paid any more");
  await t.me("/billing?fresh=1"); await t.news(t.S.customers[t.sub.customer], { type: "customer.updated" }); assert.equal(t.S.charges.length, 2); assert.equal(t.pays().length, 1);
});
test("Stripe's news of the new card does it alone, and at the same moment as the page only one payment is made", async () => {
  const t = await late(); await swap(t); assert.equal(await t.news(t.S.customers[t.sub.customer], { type: "customer.updated" }), 200); assert.equal((await t.me("")).data.state, "active"); assert.equal(t.S.charges.length, 2);
  const u = await late(); await swap(u); const [d] = await Promise.all([u.me("/billing?fresh=1"), u.news(u.S.customers[u.sub.customer], { type: "customer.updated" })]); assert.equal(d.status, 200); assert.equal(u.S.charges.length, 2); assert.equal((await u.me("")).data.state, "active");
});
test("the new card is declined too, or the bank wants to check: said, and still owed", async () => {
  const t = await late(); await swap(t, (p) => t.S.bad.add(p.id)); let d = (await t.me("/billing?fresh=1")).data; assert.equal(d.owed, "no"); assert.equal((await t.me("")).data.state, "past_due"); assert.deepEqual([d.invoices[0].status, d.invoices[0].file], ["Not paid", "Pay"]); assert.match(d.invoices[0].url, /^https:\/\/invoice\.stripe\.com\//);
  const u = await late(); await swap(u, (p) => { u.S.asks = p.id; }); d = (await u.me("/billing?fresh=1")).data; assert.equal(d.owed, "ask"); assert.match(d.url, /^https:\/\/invoice\.stripe\.com\//);
});
test("a renewal that only waits for the bank's yes: said before anything is pressed, with Stripe's page for it, and never for a plain decline", async () => {
  const t = await late(); let d = (await t.me("/billing")).data; assert.equal(d.owed, undefined, "declined: nothing to say yes to");
  t.S.invoices[0].asks = true; d = (await t.me("/billing")).data; assert.equal(d.owed, "ask"); assert.match(d.url, /^https:\/\/invoice\.stripe\.com\//); assert.equal(t.pays().length, 0, "nothing is asked for by looking");
  t.S.invoices[0].status = "paid"; assert.equal((await t.me("/billing")).data.owed, undefined);
  const u = await setup({ backup: false }); assert.equal((await u.me("/billing")).data.owed, undefined); assert.equal(u.S.asked.some((a) => a.path === "/invoice_payments"), false, "not asked while all is paid");
});
test("nothing is asked for with a card that was there before, for a cancelled plan, or when nothing is owed", async () => {
  const no = async (what, f, make = late) => { const t = await make({ backup: false }); await f(t); const d = (await t.me("/billing?fresh=1")).data; assert.equal(d.owed, undefined, what); assert.equal(t.pays().length, 0, what); };
  await no("looked at only", () => {}); await no("an older card", (t) => swap(t, (p) => { p.created = t.S.invoices[0].created - 5; })); await no("cancelled", async (t) => { await swap(t); t.sub.cancel_at_period_end = true; }); await no("paid up", (t) => swap(t), setup);
  await no("not a renewal", async (t) => { await swap(t); t.S.invoices[0].billing_reason = "subscription_update"; });
});
