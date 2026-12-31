// PAYING FOR A PLAN, WITH STRIPE (2026-12-25; docs.stripe.com). Cards are typed on Stripe's own pages or in Stripe's own form only: a
// checkout page (or our page with its form: pay-form.mjs) and a customer page (invoices, card). This server asks for those pages, and learns what was paid by asking Stripe.
//
// ONE RULE KEEPS IT RIGHT: news from Stripe (a webhook) is never believed for what it says, only for who it is about. Whatever
// the news, the customer's whole truth is read again (`truth`) and put in the account's record under a number taken before the
// reading, so news that comes twice, late or in the wrong order ends in the same place.
import { PLAN, PLANS, TEAM, EVERY, canSell, pricesOf, priceOf, planBy, moveOf, onceOf } from "./plan-config.mjs";
import { account } from "./plan-ledger.mjs";
import { bodyUpTo } from "./host-cloud.mjs";
import { teamNews } from "./team-stripe.mjs";
import { endsAt, formOf, reline } from "./pay-form.mjs";
import { tryBackup, sameCard, chosenAt, payOwed } from "./plan-billing.mjs";

const API = "https://api.stripe.com/v1", VERSION = "2026-04-22.dahlia";
const word = (env, k) => String((env && env[k]) || "").trim();
/** Stripe as the seller of record (it works out, collects and pays sales tax, and answers disputes): on unless told "off". */
export const managed = (env) => word(env, "STRIPE_MANAGED").toLowerCase() !== "off";
/** Who sells and works out the tax, for a page to pay on. */
// (Address and tax number: Managed Payments asks for them by itself, and takes none of these settings.)
export const payWay = (env) => (managed(env) ? { managed_payments: { enabled: true } } : { billing_address_collection: "required", tax_id_collection: { enabled: true }, customer_update: { address: "auto", name: "auto" }, ...(word(env, "STRIPE_TAX").toLowerCase() === "on" ? { automatic_tax: { enabled: true } } : {}) });
export const onStripe = (url) => /^https:\/\/([\w-]+\.)*stripe\.com\//.test(String(url));
export const stripePage = (url) => { if (!/^https:\/\/([\w-]+\.)*stripe\.com\//.test(String(url))) throw new StripeError(200, "no page"); return url; };
/** How long a checkout page can be paid on (Stripe's shortest is 30 minutes). */
export const CHECKOUT_MS = 31 * 60 * 1000;

export class StripeError extends Error { constructor(status, code) { super("stripe: " + status + " " + code); this.status = status; this.code = code; } }
const form = (o, at = "", out = new URLSearchParams()) => { for (const [k, v] of Object.entries(o)) { const n = at ? at + "[" + k + "]" : k; if (v === undefined || v === null) continue; if (typeof v === "object") form(v, n, out); else out.append(n, String(v)); } return out; };
export async function stripe(env, method, path, params = null, { fetchFn = fetch, once = "", again = 0 } = {}) {
  const q = params ? form(params).toString() : "";
  let r;
  try {
    r = await fetchFn(API + path + (method !== "POST" && q ? "?" + q : ""), { method, signal: AbortSignal.timeout(20_000), headers: { authorization: "Bearer " + word(env, "STRIPE_SECRET_KEY"), "stripe-version": VERSION, ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(once ? { "idempotency-key": onceOf(env, once) } : {}) }, ...(method === "POST" ? { body: q } : {}) });
  } catch { throw new StripeError(0, "unreachable"); }
  const j = await r.json().catch(() => null);
  // (The very same request is being answered just now, asked from another tab: a moment later both have the one answer. docs.stripe.com/error-low-level)
  if (r.status === 409 && once && again < 5) { await new Promise((ok) => setTimeout(ok, 400 * (again + 1))); return stripe(env, method, path, params, { fetchFn, once, again: again + 1 }); }
  // (Stripe's own message can name a customer: only its code is kept, for the log.)
  if (!r.ok || !j) throw new StripeError(r.status, String((j && j.error && (j.error.code || j.error.type)) || "failed").slice(0, 60));
  return j;
}
/** Every page of a list, at most 1,000 rows. */
export async function all(env, path, params, o) {
  const out = [];
  for (let i = 0; i < 10; i++) {
    const j = await stripe(env, "GET", path, { ...params, limit: 100, ...(out.length ? { starting_after: out.at(-1).id } : {}) }, o);
    out.push(...(Array.isArray(j.data) ? j.data : []));
    if (!j.has_more || !j.data.length) break;
  }
  return out;
}

const ms = (s) => (Number(s) || 0) * 1000;
export const idOf = (x) => (typeof x === "string" ? x : x && x.id ? String(x.id) : "");
const ALIVE = new Set(["active", "trialing", "past_due", "unpaid"]);
/** Which plan a price is: { plan, every }, or null. `known`: the prices this account paid before, by the names they had then (an older price goes on for who has it after a plan gets a new one). */
export const byPrice = (env, id, known = {}) => { for (const [name, p] of [...Object.entries(pricesOf(env)), ...Object.entries(known).map(([p, name]) => [name, p])]) { const m = /^([a-z]+)_(month|year)$/.exec(name); if (p === id && m && planBy(m[1])) return { plan: m[1], every: m[2] }; } return null; };
/** A subscription's plan: by its price now, else by what was written on it when it was bought (moved to another plan since, that is still there); null: not a personal plan of ours. */
function planOf(env, s, known) {
  const item = (s.items && s.items.data && s.items.data[0]) || {}, got = byPrice(env, idOf(item.price), known);
  if (got) return got;
  const m = s.metadata && planBy(s.metadata.plan) ? s.metadata.plan : "";
  return m ? { plan: m, every: item.price && item.price.recurring && item.price.recurring.interval === "year" ? "year" : "month" } : null;
}
/** What a subscription becomes at the end of what is paid, when that was asked for: { plan, every, at }, or null. */
function nextOf(env, s, end, known) {
  const c = s.schedule;
  if (!c || typeof c !== "object" || (c.status && c.status !== "active" && c.status !== "not_started")) return null;
  const f = (c.phases || []).find((p) => ms(p.start_date) >= end - 3_600_000), it = f && f.items && f.items[0], to = it && byPrice(env, idOf(it.price), known);
  return to ? { ...to, at: ms(f.start_date) } : null;
}
const period = (s) => { const i = (s.items && s.items.data && s.items.data[0]) || {}; return { start: ms(i.current_period_start || s.current_period_start), end: ms(i.current_period_end || s.current_period_end) }; };

/** Was this payment for this plan, and not for one before it? */
export const ofPlan = (c, s) => ms(c.created) >= ms(s.created) - 120_000;
/** It won't renew. (Said beside a "disputed" one, whose own word doesn't tell.) */
export const stopsAt = (s) => !!(s.cancel_at_period_end || s.cancel_at);
/** What was paid on a bill: Stripe's ids of the payments. (Asked for with it: `data.payments`.) */
const paysOf = (i) => ((i.payments && i.payments.data) || []).map((x) => idOf(x.payment && x.payment.payment_intent)).filter(Boolean);
/**
 * Those of these payments whose bill was made at `from` (seconds) or later. (A month's renewal is charged an hour after its bill is made, and the move to the
 * year may have come in between: that payment is still the month's.)
 */
const billedFrom = (bills, from, now) => { const ids = bills.filter((i) => i.created >= from).flatMap(paysOf); return now.filter((c) => ids.includes(idOf(c.payment_intent))); };
export const billsOf = (env, customer, sub, start, o) => all(env, "/invoices", { customer, subscription: sub, created: { gte: Math.floor(start / 1000) - 120 }, expand: { 0: "data.payments" } }, o);
/** A team's payments of the time that began at `start`, looked at when one of them was given back. */
export const paidFrom = async (env, customer, sub, start, now, o) => billedFrom(await billsOf(env, customer, sub, start, o), Math.floor(start / 1000) - 5, now);
/**
 * ONE OF THE TIME'S PAYMENTS WAS GIVEN BACK (or lost to the bank): was it a move to a bigger plan? That goes back alone, to what is still paid for: the plan the time
 * began with and each move whose money we have; the biggest plan that is worth. Which payment was for what is on Stripe's invoices: a move has a line
 * for the plan before it (less than nothing) and one for the plan after. A move to the year began a time of its own: what was paid before it is
 * not for the year. → { now: the payments that count, kept: { plan, every }, or null when no move was given back }
 */
async function keptOf(env, customer, sub, start, now, back, o, known) {
  const bills = await billsOf(env, customer, sub, start, o);
  const moves = bills.reverse().filter((i) => i.status === "paid" && i.billing_reason === "subscription_update").sort((a, b) => a.created - b.created).map((i) => {
    const plan = (less) => (((i.lines && i.lines.data) || []).filter((l) => (less ? l.amount < 0 : l.amount > 0)).map((l) => byPrice(env, idOf(l.pricing && l.pricing.price_details && l.pricing.price_details.price), known)).find(Boolean));
    return { at: i.created, from: plan(true), to: plan(false), pays: now.filter((c) => paysOf(i).includes(idOf(c.payment_intent))) };
  }).filter((m) => m.from && m.to);
  const k = moves.findLastIndex((m) => m.from.every !== m.to.every), year = moves[k], ups = moves.slice(k + 1), gone = (m) => m.pays.some(back);
  if (year) now = billedFrom(bills, year.at, now);
  if (!ups.some(gone)) return { now, kept: null };
  const worth = ups.reduce((a, m) => a + (gone(m) ? 0 : planBy(m.to.plan).cents - planBy(m.from.plan).cents), planBy(ups[0].from.plan).cents);
  return { now, kept: { plan: (PLANS.filter((x) => x.cents <= worth).at(-1) || PLANS[0]).id, every: ups[0].from.every } };
}
/** Is the payment of the time that began at `start` still to be taken? (A renewal's bill waits about an hour before the card is asked.) */
const waiting = (i, start) => !!i && (i.status === "draft" || i.status === "open") && Math.abs(ms(i.created) - start) < 10 * 60_000;
/**
 * A MOVE TO A BIGGER PLAN THAT WAS NOT PAID FOR: Stripe leaves the plan as it is and keeps the move waiting on it for up to 23 hours, with an open bill of
 * its own, the plan's latest (docs.stripe.com/billing/subscriptions/pending-updates). Nobody owes that bill. Is `i` that one?
 */
export const unmade = (s, i) => !!(s && s.pending_update && i && i.status === "open" && i.billing_reason === "subscription_update" && idOf(s.latest_invoice) === i.id);
/** (A move or a seat bought in that first hour has a bill of its own, the newest: the renewal's is then looked for.) */
export async function dueNow(env, s, start, o) {
  const i = s.latest_invoice, extra = !!i && i.billing_reason === "subscription_update" && ms(i.created) >= start && ms(i.created) < start + PLAN.soonMs;
  return (waiting(i, start) && !unmade(s, i)) || (extra && (await all(env, "/invoices", { customer: idOf(s.customer), subscription: s.id, created: { gte: Math.floor(start / 1000) - 600 } }, o)).some((x) => x.billing_reason === "subscription_cycle" && waiting(x, start)));
}
/** What a customer has, read whole: { sub, packs, refundedSub, down, prices }. `sub.status` is the ledger's word. `down`: Stripe must be put on that smaller plan too (`goBack`). `prices`: the names of the plan's price and of the one it goes to, to be known by later (`known`, as in byPrice). */
export async function truth(env, customer, { fetchFn = fetch, known = {} } = {}) {
  const o = { fetchFn };
  const [subs, sessions, charges] = await Promise.all([
    all(env, "/subscriptions", { customer, status: "all", expand: { 0: "data.schedule", 1: "data.latest_invoice" } }, o),
    all(env, "/checkout/sessions", { customer, expand: { 0: "data.payment_intent" } }, o),
    all(env, "/charges", { customer }, o),
  ]);
  // Fought over: open (needs an answer, or the bank is looking) or lost. Won, and a bank's mere question, change nothing.
  const fight = new Map();
  await Promise.all(charges.filter((c) => c.disputed).map(async (c) => {
    const ds = await all(env, "/disputes", { charge: c.id }, o);
    fight.set(c.id, ds.some((d) => d.status === "lost") ? "lost" : ds.some((d) => /^(appeal_)?(needs_response|under_review)$/.test(d.status)) ? "open" : "");
  }));
  const back = (c) => (c.refunded === true && c.amount > 0) || fight.get(c.id) === "lost";

  const packs = [], packPays = new Set();
  for (const s of sessions) {
    if (!(s.metadata && s.metadata.kind === "pack") || s.mode !== "payment") continue;
    const pi = idOf(s.payment_intent);
    if (pi) packPays.add(pi);
    if (s.payment_status !== "paid" || !pi) continue;
    const paid = charges.filter((c) => idOf(c.payment_intent) === pi && c.paid);
    packs.push({ id: pi, session: s.id, cents: PLAN.packCents, at: ms(paid[0] ? paid[0].created : s.created), gone: paid.some((c) => back(c) || fight.get(c.id) === "open") });
  }
  const ours = subs.filter((s) => planOf(env, s, known) && s.status !== "incomplete" && s.status !== "incomplete_expired").sort((a, b) => b.created - a.created);
  const s = ours.find((x) => ALIVE.has(x.status)) || ours[0] || null;
  if (!s) return { sub: null, packs, refundedSub: "" };
  const p = period(s), mine = charges.filter((c) => c.paid && !packPays.has(idOf(c.payment_intent)) && !(c.metadata && c.metadata.kind === "pack"));
  let now = mine.filter((c) => ms(c.created) >= p.start - 120_000), kept = null;
  if (now.some(back) && !now.every(back)) ({ now, kept } = await keptOf(env, customer, s.id, p.start, now, back, o, known));
  let status = s.status === "past_due" || s.status === "unpaid" ? "past_due" : ALIVE.has(s.status) ? (s.cancel_at_period_end || s.cancel_at ? "ending" : "active") : "ended";
  let refundedSub = "";
  // (The month's payment given back, or lost to the bank: the plan is over, and must not renew.)
  if (now.length && now.every(back)) { if (ALIVE.has(s.status)) refundedSub = s.id; status = "refunded"; }
  // (One about an earlier plan, over by now, pauses nothing: this one was paid for since.)
  else if (status !== "ended" && mine.some((c) => fight.get(c.id) === "open" && ofPlan(c, s))) status = "disputed";
  // (Paid another way than by card, the last time it was asked for: the page then says "payment method".)
  const last = charges.filter((c) => !packPays.has(idOf(c.payment_intent)) && c.payment_method_details).sort((a, b) => b.created - a.created)[0], other = !!last && last.payment_method_details.type !== "card";
  const is = planOf(env, s, known), to = kept && kept.every === is.every && planBy(kept.plan).times < planBy(is.plan).times ? kept : null, has = to || is, then = nextOf(env, s, p.end, known), next = then && (then.plan !== has.plan || then.every !== has.every) ? then : null;
  const prices = {}; for (const x of [s.items.data[0], ...((s.schedule && s.schedule.phases) || []).map((f) => f.items && f.items[0])]) { const k = x && idOf(x.price), n = k && byPrice(env, k); if (n) prices[k] = n.plan + "_" + n.every; }
  return {
    prices, sub: { id: s.id, status, ...(status === "disputed" && stopsAt(s) ? { stops: true } : {}), ...has, ...(kept ? { back: true } : {}), ...((await dueNow(env, s, p.start, o)) ? { coming: true } : {}), ...(other ? { other } : {}), start: p.start, end: Math.max(p.end, p.start + 1), next: status === "active" ? next : null },
    packs, refundedSub, down: to && ALIVE.has(s.status) && !refundedSub ? { id: s.id, was: idOf(s.items.data[0].price), ...to, next } : null,
  };
}

/** A subscription ended at once. (A change waiting on it holds it: let go first.) */
async function endNow(env, s, o, body = null) {
  await unplan(env, s, o).catch((e) => { if (e.status !== 404) throw e; });
  await stripe(env, "DELETE", "/subscriptions/" + s.id, body, o).catch((e) => { if (e.status !== 404) throw e; });
}
/**
 * THE UNPAID BILLS OF PLANS THAT ARE OVER, taken back: Stripe leaves such a bill open, and its page would still take the money for nothing.
 * (Those of a plan that is still there stay, and so does a bill that is for no plan.)
 */
export async function dropBills(env, customer, o) {
  const open = (await all(env, "/invoices", { customer, status: "open" }, o).catch((e) => { if (e.status === 400 || e.status === 404) return []; throw e; })).filter(billOf);
  if (!open.length) return;
  const there = new Set((await all(env, "/subscriptions", { customer, status: "all" }, o)).filter((s) => !/^(canceled|incomplete_expired)$/.test(s.status)).map((s) => s.id));
  for (const i of open) if (!there.has(billOf(i))) await stripe(env, "POST", "/invoices/" + i.id + "/void", {}, o).catch((e) => { if (e.status !== 400 && e.status !== 404) throw e; });
}
/** The subscription a bill is for. */
export const billOf = (i) => idOf(i && i.parent && i.parent.subscription_details && i.parent.subscription_details.subscription);
/** The change waiting on a subscription taken back; the subscription goes on as it is. */
async function unplan(env, s, o) {
  const x = "schedule" in s ? s : await stripe(env, "GET", "/subscriptions/" + s.id, null, o), id = idOf(x.schedule);
  if (id) await stripe(env, "POST", "/subscription_schedules/" + id + "/release", {}, o).catch((e) => { if (e.status !== 400 && e.status !== 404) throw e; });
}

/** A move that waits unpaid (`unmade`) taken back with its bill, so nobody can pay for it later. (Paid in this very moment: then it was made. → true: the subscription has to be read again.) */
async function dropMove(env, s, o) {
  if (!unmade(s, s.latest_invoice)) return false;
  await stripe(env, "POST", "/invoices/" + s.latest_invoice.id + "/void", {}, o).catch((e) => { if (e.status !== 400 && e.status !== 404) throw e; });
  return true;
}
/** One subscription with its latest bill. */
const withBill = (env, id, o) => stripe(env, "GET", "/subscriptions/" + id, { expand: { 0: "latest_invoice" } }, o);

/** What runs now and what comes after it, for the change that waits on a subscription: `price` until the end of what is paid, then `next`. Nothing is charged for it. */
const waits = (env, id, p, price, next, every, o) => stripe(env, "POST", "/subscription_schedules/" + id, { end_behavior: "release", proration_behavior: "none", phases: {
  0: { items: { 0: { price, quantity: 1 } }, start_date: p.start / 1000, end_date: p.end / 1000, proration_behavior: "none" },
  1: { items: { 0: { price: next, quantity: 1 } }, duration: { interval: every, interval_count: 1 }, proration_behavior: "none" },
} }, o);
/** The subscription put on the smaller plan that is still paid for (`truth`'s `down`): that is its next renewal's price. Nothing is charged or credited for it, and a change that waits goes on waiting. */
async function goBack(env, { id, was, plan, every, next }, o) {
  const s = await stripe(env, "GET", "/subscriptions/" + id, null, o), item = s.items.data[0], price = priceId(env, plan, every), wait = idOf(s.schedule);
  // (Changed again since it was read: the next reading knows.)
  if (idOf(item.price) !== was || !ALIVE.has(s.status)) return;
  if (wait && next) return waits(env, wait, period(s), price, priceId(env, next.plan, next.every), next.every, o);
  await unplan(env, s, o);
  await stripe(env, "POST", "/subscriptions/" + id, { items: { 0: { id: item.id, price, quantity: 1 } }, proration_behavior: "none" }, o);
}

/** The account's record made the same as Stripe's truth now. */
export async function reconcile(env, uid, { fetchFn = fetch } = {}) {
  const { seq, customer, prices: known } = await account(env, uid, "seq");
  if (!customer) return false;
  const t = await truth(env, customer, { fetchFn, known }).catch(async (e) => { if ([400, 404].includes(e.status) && (await customerGone(env, customer, { fetchFn }))) return { sub: null, packs: [] }; throw e; });
  await account(env, uid, "apply", { seq, customer, sub: t.sub, packs: t.packs, prices: t.prices });
  if (t.refundedSub) await endNow(env, { id: t.refundedSub }, { fetchFn });
  // (Refused for good, it stops nothing else: the person has the smaller plan here all the same.)
  if (t.down) await goBack(env, t.down, { fetchFn }).catch((e) => { if (e.status !== 400 && e.status !== 404) throw e; console.log("plan back: " + String(e.message).slice(0, 120)); });
  return true;
}

/** (Stripe deletes a customer who asks it to forget them, with their subscriptions; nothing can be sold to that one again.) */
const customerGone = (env, id, o) => stripe(env, "GET", "/customers/" + id, null, o).then((c) => c.deleted === true, (e) => { if (e.status === 404) return true; throw e; });
/** The account's customer at Stripe, made once (and once more when Stripe has deleted it). */
async function customerFor(env, uid, email, o) {
  const { customer: had, mail } = await account(env, uid, "who"), mark = await mailMark(email);
  if (had && !(await customerGone(env, had, o))) { if (mark && mark !== mail) await newMail(env, uid, email, o); return had; }
  const c = await stripe(env, "POST", "/customers", { email: email || undefined, metadata: { uid } }, { ...o, once: "customer-" + uid + (had ? "-" + had : "") });
  return (await account(env, uid, "customer", { id: c.id, was: had, mail: mark })).customer;
}
/**
 * STRIPE SENDS ITS RECEIPTS TO THE CUSTOMER'S ADDRESS, so that has to be the one the person signs in with now, also after they changed it.
 * The account's record keeps only a mark of the address Stripe was last told (`mailMark`), never the address itself.
 */
export const mailMark = async (email) => { const x = String(email || "").trim().toLowerCase(); return x ? hex(await crypto.subtle.digest("SHA-256", enc.encode(x))).slice(0, 16) : ""; };
export async function newMail(env, uid, email, { fetchFn = fetch } = {}) {
  const { customer } = await account(env, uid, "who"), mark = await mailMark(email);
  if (!customer || !mark) return;
  await stripe(env, "POST", "/customers/" + customer, { email: String(email).trim() }, { fetchFn }).catch((e) => { if (e.status !== 400 && e.status !== 404) throw e; });
  await account(env, uid, "mail", { customer, mark });
}
// (The price at Stripe must be the one the page shows, or nothing is sold. Checked once for each price, by each running copy.)
const checked = new Set();
export async function priceRight(env, id, cents, every, o) {
  if (!id) return false;
  const key = [id, cents, every].join(":");
  if (checked.has(key)) return true;
  const p = await stripe(env, "GET", "/prices/" + encodeURIComponent(id), null, o);
  const ok = p.active !== false && p.currency === "usd" && p.unit_amount === cents && (every ? !!p.recurring && p.recurring.interval === every && (p.recurring.interval_count || 1) === 1 : !p.recurring) && p.tax_behavior !== "inclusive";
  if (ok) checked.add(key); else console.log("plan: the price " + id + " at Stripe is not the one in plan-config.mjs");
  return ok;
}

/** A page to pay on, closed: "" (it was, or its time was up), "paid", or "paying": somebody is paying on it at this very moment, and nobody knows yet. */
export async function shut(env, id, o) {
  try { await stripe(env, "POST", "/checkout/sessions/" + id + "/expire", {}, o); return ""; } catch (e) { if (e.status === 0 || e.status >= 500) throw e; }
  const s = await stripe(env, "GET", "/checkout/sessions/" + id, null, o).catch((e) => { if (e.status === 404) return {}; throw e; });
  return s.status === "complete" ? "paid" : s.status === "open" ? "paying" : "";
}
/**
 * ONE PAGE TO PAY ON, also when two were asked for in the same moment (two tabs, a phone and a computer), before either could see the other:
 * looked at again once this one (`mine`) is there. The one asked for last stays. → "" when that is this one, else why it was closed.
 */
export async function onePage(env, customer, meta, mine, o) {
  const open = (await all(env, "/checkout/sessions", { customer, status: "open" }, o)).filter((s) => s.id !== mine.id && s.metadata && s.metadata.kind === meta.kind && (s.metadata.person || "") === (meta.person || ""));
  let why = open.some((s) => Number(s.metadata.n) > meta.n) ? "newer" : "";
  if (!why) for (const s of open) if (await shut(env, s.id, o)) why = "have";
  if (why) await shut(env, mine.id, o);
  return why;
}
const priceId = (env, plan, every) => pricesOf(env)[plan + "_" + every];
/** A page to pay on: { url }, { form } or { why }. `kind`: "plan" (with `plan` and `every`: "month" or "year") or "pack". `app`: asked from the desktop app (it comes back to a small page). `form`: a plan, on our own page (pay-form.mjs says when). */
export async function checkout(env, uid, { kind, plan, every, email, app, form = false, origin }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn }, pack = kind === "pack", what = (pack ? "" : plan + "-" + every) + (app ? ":app" : ""), price = pack ? pricesOf(env).pack : priceId(env, plan, every);
  if (!(await priceRight(env, price, pack ? PLAN.packCents : priceOf(plan, every), pack ? "" : every, o))) return { why: "price" };
  const customer = await customerFor(env, uid, email, o);
  // (`what` tells the app's page from the website's: each comes back to its own place, so they are not the same page.)
  // (What was paid a moment ago on another device is known before anything is offered again.)
  await reconcile(env, uid, o);
  const t = await account(env, uid, "buy", { kind: pack ? "pack" : "plan", what, form, until: now + CHECKOUT_MS }, now);
  if (!t.ok) return { why: t.why };
  const meta = { uid, kind: pack ? "pack" : "plan", n: t.n };
  // ONE PAGE TO PAY ON: those opened before for the same thing are closed first. One that can't be was paid just now: read again,
  // and not sold twice. (Or it is being paid at this moment: then nothing else is sold until that is known.)
  let paid = false;
  for (const s of await all(env, "/checkout/sessions", { customer, status: "open" }, o)) if (s.metadata && s.metadata.kind === meta.kind && s.metadata.n !== String(t.n)) {
    const how = await shut(env, s.id, o); if (how) paid = true;
    if (how === "paying") { await account(env, uid, "bought", { n: t.n }); return { why: "have" }; }
  }
  if (paid) {
    await reconcile(env, uid, o);
    const v = (await account(env, uid, "view")).view;
    if (!pack && ["active", "ending", "past_due"].includes(v.state)) { await account(env, uid, "bought", { n: t.n }); return { why: "have" }; }
    if (pack && v.more.spent > v.more.cap) { await account(env, uid, "bought", { n: t.n }); return { why: "cap" }; }
  }
  try {
    const s = await stripe(env, "POST", "/checkout/sessions", {
      mode: pack ? "payment" : "subscription", customer, client_reference_id: uid, metadata: meta,
      line_items: { 0: { price, quantity: 1 } }, expires_at: Math.floor(t.until / 1000),
      ...endsAt(form, app ? origin + "/plan-done" : origin + "/plans?paid=" + (pack ? "pack" : "plan"), app ? origin + "/plan-done?back=1" : origin + (pack ? "/settings/billing?open=extra" : "/plans")),
      ...(pack ? { payment_intent_data: { metadata: meta } } : { subscription_data: { metadata: { uid, plan } } }),
      ...payWay(env),
    }, { ...o, once: "checkout-" + uid + "-" + t.n + "-" + t.until });
    const other = await onePage(env, customer, meta, s, o);
    if (other) { await account(env, uid, "bought", { n: t.n }); return { why: other }; }
    await account(env, uid, "bought", { n: t.n, session: s.id });
    if (form) return { form: formOf(env, s, t.until, now) };
    if (!/^https:\/\/([\w-]+\.)*stripe\.com\//.test(String(s.url))) throw new StripeError(200, "no page");
    return { url: s.url };
  } catch (e) { if ([400, 402, 404].includes(e.status) && !/^idempotency/.test(e.code)) await account(env, uid, "bought", { n: t.n }); throw e; }
}

/**
 * THE MONTH OR THE YEAR CHANGED on our own page while it is open: { ok } or { why }. `session` comes from the browser, so it counts only when it
 * is the page this account has open now (the ledger's try); the price is looked up here.
 */
export async function recheckout(env, uid, { session, every }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn }, t = await account(env, uid, "retry", { session }, now);
  if (!t.ok) return { why: t.why };
  const price = priceId(env, t.plan, every);
  if (!(await priceRight(env, price, priceOf(t.plan, every), every, o))) return { why: "price" };
  if (!(await reline(env, session, [{ price, quantity: 1 }], o))) { await reconcile(env, uid, o); const x = await account(env, uid, "retry", { session }, now); return { why: x.ok ? "old" : x.why }; }
  await account(env, uid, "retry", { session, every }, now);
  return { ok: true };
}

/**
 * STRIPE'S CUSTOMER PAGES, set up from here (so nothing has to be ticked by hand there): "bills" shows invoices and the card and
 * changes nothing else; "change" also lets one change of plan be confirmed, what it costs now shown first and paid at once. (Less, and
 * from the year to the month, never go through it: change() below; its own rule for those is there in case somebody finds a way.)
 */
const PAGES_V = "1", pages = new Map();
export async function pageSetUp(env, kind, o) {
  const p = pricesOf(env), ids = PLANS.flatMap((x) => EVERY.map((e) => p[x.id + "_" + e])), mark = [PAGES_V, kind, ...(kind === "change" ? ids.map((x) => x.slice(-8)) : [])].join("."), key = word(env, "STRIPE_SECRET_KEY").slice(-8) + mark;
  if (pages.has(key)) return pages.get(key);
  let c = (await all(env, "/billing_portal/configurations", { active: true }, o)).find((x) => x.metadata && x.metadata.go_farther === mark);
  if (!c) {
    const products = {};
    if (kind === "change") for (const id of ids) { const pr = idOf((await stripe(env, "GET", "/prices/" + encodeURIComponent(id), null, o)).product); (products[pr] = products[pr] || []).push(id); }
    c = await stripe(env, "POST", "/billing_portal/configurations", {
      metadata: { go_farther: mark },
      features: {
        invoice_history: { enabled: true }, payment_method_update: { enabled: true }, customer_update: { enabled: true, allowed_updates: { 0: "address", 1: "tax_id" } }, subscription_cancel: { enabled: false },
        subscription_update: kind === "change" ? { enabled: true, default_allowed_updates: { 0: "price" }, proration_behavior: "always_invoice", schedule_at_period_end: { conditions: { 0: { type: "decreasing_item_amount" }, 1: { type: "shortening_interval" } } }, products: Object.fromEntries(Object.entries(products).map(([product, prices], i) => [i, { product, prices: Object.fromEntries(prices.map((x, k) => [k, x])) }])) } : { enabled: false },
      },
    }, { ...o, once: "page-" + mark });
  }
  pages.set(key, c.id);
  return c.id;
}
/** One of those pages opened. (Its set-up remembered here may have been switched off there: looked up again, once.) */
export async function openPage(env, kind, body, o) {
  const go = async () => stripe(env, "POST", "/billing_portal/sessions", { ...body, configuration: await pageSetUp(env, kind, o) }, o);
  try { return await go(); } catch (e) { if (e.status !== 400 || !pages.size) throw e; pages.clear(); return go(); }
}

/**
 * ANOTHER PLAN, or the same paid another way. More (or by the year): { url } Stripe's page, which shows the difference, takes it and changes
 * the plan at once; a payment that fails changes nothing. Less (or by the month again): { ok }, from the end of what is paid. Or { why }.
 */
export async function change(env, uid, { plan, every, app, origin }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn };
  await reconcile(env, uid, o);
  const { sub, customer } = await account(env, uid, "who");
  if (!sub || !["active", "ending", "past_due"].includes(sub.status)) return { why: "none" };
  if (sub.status !== "active") return { why: sub.status === "ending" ? "ending" : "have" };
  const move = moveOf(sub, { plan, every });
  if (move === "same") return { why: "same" };
  // (One change waiting at a time, and never one lost without a word: it is taken back first.)
  if (sub.next) return sub.next.plan === plan && sub.next.every === every ? { ok: true } : { why: "next" };
  // (Stripe takes off what it billed last for the days left, also when that was given back since: up again would cost nothing, or too little.)
  if (move === "now" && sub.back) return { why: "back" };
  const price = priceId(env, plan, every);
  if (!(await priceRight(env, price, priceOf(plan, every), every, o))) return { why: "price" };
  let live = await withBill(env, sub.id, o);
  // (Stripe lets nothing else wait on a plan while a move waits there unpaid. Another move takes the first one's place by itself.)
  if (move !== "now" && (await dropMove(env, live, o))) live = await withBill(env, sub.id, o);
  const item = live.items.data[0];
  if (move === "now") {
    const back = app ? origin + "/plan-done" : origin + "/plans?paid=" + plan + "-" + every;
    if (idOf(live.schedule)) await unplan(env, live, o);
    const s = await openPage(env, "change", {
      customer, return_url: app ? origin + "/plan-done?back=1" : origin + "/plans",
      flow_data: { type: "subscription_update_confirm", after_completion: { type: "redirect", redirect: { return_url: back } }, subscription_update_confirm: { subscription: sub.id, items: { 0: { id: item.id, price, quantity: 1 } } } },
    }, o);
    return /^https:\/\/([\w-]+\.)*stripe\.com\//.test(String(s.url)) ? { url: s.url } : { why: "price" };
  }
  let id = idOf(live.schedule);
  // (Two taps: the second finds the first one's.)
  if (!id) id = (await stripe(env, "POST", "/subscription_schedules", { from_subscription: sub.id }, o).catch(async (e) => { if (e.status !== 400) throw e; const again = idOf((await stripe(env, "GET", "/subscriptions/" + sub.id, null, o)).schedule); if (!again) throw e; return { id: again }; })).id;
  await waits(env, id, period(live), idOf(item.price), price, every, o);
  await reconcile(env, uid, o);
  return { ok: true };
}
/** The change waiting for the end of what is paid, taken back. */
export async function stay(env, uid, { fetchFn = fetch } = {}) {
  await reconcile(env, uid, { fetchFn });
  const { sub } = await account(env, uid, "who");
  if (!sub || !["active", "ending", "past_due"].includes(sub.status)) return { why: "none" };
  await unplan(env, { id: sub.id }, { fetchFn });
  await reconcile(env, uid, { fetchFn });
  return { ok: true };
}

/**
 * THE PLAN ENDED NOW, AND WHAT IS LEFT OF IT CREDITED: the price of the days not gone by. Stripe keeps it as credit for the customer (it doesn't
 * go back to the card), and takes it off that customer's next bill by itself. `to`: another customer to give it to, the team's: a team has a
 * customer of its own, so its bills, refunds and disputes never touch a personal plan's, and "one subscription for each customer" never stops it.
 * Nothing is credited for a renewal that was never paid. Safe to call again: a credit is made once and moved once. → { ok, credited, moved }
 */
export async function endWithCredit(env, uid, { to = "", fetchFn = fetch } = {}) {
  const o = { fetchFn };
  await reconcile(env, uid, o);
  const { sub, customer } = await account(env, uid, "who"), paid = !!sub && (sub.status === "active" || sub.status === "ending"), open = paid || (!!sub && sub.status === "past_due");
  if (open) { await endNow(env, { id: sub.id }, o, paid ? { prorate: true, invoice_now: true } : null); await reconcile(env, uid, o); }
  let moved = false;
  if (sub && customer && to && to !== customer) {
    // (Added up from its entries, where less than nothing is credit: Stripe's own total for each currency is written the other way round.)
    const left = {}; for (const x of await all(env, "/customers/" + customer + "/balance_transactions", {}, o)) left[x.currency] = (left[x.currency] || 0) + (Number(x.amount) || 0);
    // (Given first, then taken: cut off in between, the same two marks finish it the next time and give nothing twice.)
    for (const [currency, n] of Object.entries(left)) if (n < 0) {
      const mark = "credit-" + sub.id + "-" + currency;
      await stripe(env, "POST", "/customers/" + to + "/balance_transactions", { amount: n, currency, description: "What was left of your personal plan" }, { ...o, once: mark + "-give" });
      await stripe(env, "POST", "/customers/" + customer + "/balance_transactions", { amount: -n, currency, description: "Moved to your team" }, { ...o, once: mark + "-take" });
      moved = true;
    }
  }
  return { ok: true, credited: paid, moved };
}
/** A TEAM WAS PAID FOR by this person (`to`: the team's customer at Stripe): what happens to their personal plan (TEAM.endsPersonal). Safe to call again. */
export async function teamPaid(env, uid, o = {}) { return TEAM.endsPersonal ? endWithCredit(env, uid, o) : { ok: true, credited: false, moved: false }; }

/** Stripe's own page for the account's invoices, receipts and card. */
export async function portal(env, uid, { origin }, { fetchFn = fetch } = {}) {
  const { customer } = await account(env, uid, "who");
  if (!customer) return { why: "none" };
  const s = await openPage(env, "bills", { customer, return_url: origin + "/settings/billing" }, { fetchFn });
  return /^https:\/\/([\w-]+\.)*stripe\.com\//.test(String(s.url)) ? { url: s.url } : { why: "none" };
}
/** Is its last payment one that failed? (Asked for one that is disputed too.) */
export const unpaidNow = async (env, id, o) => ["past_due", "unpaid"].includes((await stripe(env, "GET", "/subscriptions/" + id, null, o)).status);
/** Not renewed (the plan runs to its paid end), or, `on: true`, renewed after all. */
export async function renew(env, uid, on, { fetchFn = fetch } = {}) {
  // (News may not have come yet: a plan that ended or wasn't paid meanwhile is another matter than a running one.)
  await reconcile(env, uid, { fetchFn });
  const { sub, customer } = await account(env, uid, "who");
  if (!sub || !(on ? ["active", "ending", "past_due"] : ["active", "ending", "past_due", "disputed"]).includes(sub.status)) return { why: "none" };
  // (A plan whose payment failed has no paid days left: it ends now, so the card is not tried again. One the bank is looking into is
  // paused, and can still be stopped from being charged again.)
  // (Its bill goes with it. Not answered for just now: Stripe's news that the plan ended does it again.)
  if (!on && (sub.status === "past_due" || (sub.status === "disputed" && (await unpaidNow(env, sub.id, { fetchFn }))))) { await endNow(env, { id: sub.id }, { fetchFn }); await dropBills(env, customer, { fetchFn }).catch((e) => console.log("plan bill: " + String(e.message).slice(0, 120))); }
  // (Kept already, in another tab, and a change may wait on it since: Stripe takes no word about ending then, and none is needed.)
  else if (!on || sub.status !== "active") { if (!on) { const s = await withBill(env, sub.id, { fetchFn }); await dropMove(env, s, { fetchFn }); await unplan(env, s, { fetchFn }); } await stripe(env, "POST", "/subscriptions/" + sub.id, { cancel_at_period_end: !on }, { fetchFn }); }
  await reconcile(env, uid, { fetchFn });
  return { ok: true };
}

/** THE ACCOUNT IS BEING DELETED: its plan ends at Stripe first, then its record here goes. Throws when Stripe can't be told. */
export async function closePlan(env, uid, { fetchFn = fetch } = {}) {
  if (!env || !env.PLAN_ACCOUNT) return;
  // (No payment account set up: an account that never paid is not held up by this.)
  const key = word(env, "STRIPE_SECRET_KEY"), who = await account(env, uid, "who").catch((e) => { if (key) throw e; return {}; });
  if (who.customer && key && !(await customerGone(env, who.customer, { fetchFn }))) {
    // (Paying at this very moment: the plan would begin for an account that is gone. A minute later it is known, and ends with the rest.)
    for (const s of await all(env, "/checkout/sessions", { customer: who.customer, status: "open" }, { fetchFn })) if ((await shut(env, s.id, { fetchFn })) === "paying") throw new StripeError(409, "paying");
    for (const s of await all(env, "/subscriptions", { customer: who.customer }, { fetchFn })) if (ALIVE.has(s.status) || s.status === "incomplete" || s.status === "paused") await endNow(env, s, { fetchFn });
    await dropBills(env, who.customer, { fetchFn });
  } else if (who.customer && !key) throw new StripeError(0, "no key");
  await account(env, uid, "wipe").catch((e) => { if (key) throw e; });
}

const enc = new TextEncoder(), hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const SIGN_AGE_S = 300;
/** Is this news signed by Stripe, for us, just now? (docs.stripe.com/webhooks: HMAC-SHA256 of "<time>.<body>".) */
export async function signedByStripe(env, body, header, now = Date.now()) {
  const secret = word(env, "STRIPE_WEBHOOK_SECRET");
  if (!secret) return false;
  let t = "", v = [];
  for (const p of String(header || "").slice(0, 2000).split(",")) { const [k, x] = p.trim().split("="); if (k === "t") t = x; else if (k === "v1" && x) v.push(x); }
  if (!/^\d{1,12}$/.test(t) || !v.length || Math.abs(now / 1000 - Number(t)) > SIGN_AGE_S) return false;
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = hex(await crypto.subtle.sign("HMAC", k, enc.encode(t + "." + body)));
  return v.some((x) => { if (x.length !== want.length) return false; let r = 0; for (let i = 0; i < x.length; i++) r |= x.charCodeAt(i) ^ want.charCodeAt(i); return r === 0; });
}
/** Stripe's news: 200 once it is dealt with (or is nothing of ours), 500 so that Stripe sends it again. */
export async function webhook(request, env, { fetchFn = fetch, now = Date.now() } = {}) {
  const say = (status, o = {}) => Response.json({ received: status === 200, ...o }, { status, headers: { "cache-control": "no-store" } });
  if (request.method !== "POST") return say(405);
  const sent = await bodyUpTo(request, 1_000_000);
  if (!sent) return say(413);
  const body = new TextDecoder().decode(sent);
  if (!canSell(env) || !(await signedByStripe(env, body, request.headers.get("stripe-signature"), now))) return say(400);
  let ev; try { ev = JSON.parse(body); } catch { return say(400); }
  const x = (ev && ev.data && ev.data.object) || {}, o = { fetchFn };
  try {
    let customer = x.object === "customer" ? x.id : idOf(x.customer);
    if (!customer && x.charge) customer = idOf((await stripe(env, "GET", "/charges/" + encodeURIComponent(idOf(x.charge)), null, o)).customer);
    if (!/^cus_\w{1,60}$/.test(String(customer))) return say(200);
    // (Deleted at Stripe it has no mark left: the news itself says whose it was, and it is looked up whether it was that account's or team's.)
    const c = await stripe(env, "GET", "/customers/" + customer, null, o), mark = c && (c.deleted ? x.metadata : c.metadata), uid = String((mark && mark.uid) || "");
    // (A team's customer: src/team-stripe.mjs.)
    if (mark && mark.team) return say(200, (await teamNews(env, String(mark.team), customer, String(ev.id), { ...o, chosen: chosenAt(ev) }, String(ev.type))) ? { again: true } : {});
    if (!/^[\w-]{1,100}$/.test(uid)) return say(200);
    const who = await account(env, uid, "who");
    if (who.customer !== customer) return say(200);
    if ((await account(env, uid, "seen", { id: String(ev.id) })).had) return say(200, { again: true });
    await reconcile(env, uid, o);
    if (ev.type === "customer.subscription.deleted") await dropBills(env, customer, o);
    if (ev.type === "customer.updated") {
      await sameCard(env, uid, { ...o, chosen: chosenAt(ev) }); const { sub } = await account(env, uid, "who");
      if (sub && ["past_due", "unpaid"].includes(sub.status) && (await payOwed(env, customer, sub.id, o)).owed === "paid") await reconcile(env, uid, o);
    }
    await tryBackup(env, uid, customer, { ...o, now });
    await account(env, uid, "seen", { id: String(ev.id), keep: true });
    return say(200);
  } catch (e) {
    if (e instanceof StripeError && e.status === 404) return say(200);
    console.log("plan webhook: " + String((e && e.message) || e).slice(0, 160));
    return say(500);
  }
}
