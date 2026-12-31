// SETTINGS > BILLING (2026-12-29): the person's own card, backup card and invoices, read from Stripe when the page asks. Only a card's brand,
// last four digits and expiry ever leave here, and none of that is kept: the account's record holds Stripe's ids and what became of a backup
// try. The customer is always the one in the account's own record, never one a request names.
//
// THE BACKUP CARD is used once for a renewal the main card was declined for (`tryBackup`, called from the webhook). Not while Stripe is the
// seller of record (STRIPE_MANAGED): there an invoice can't be paid with another card than its own (docs.stripe.com/payments/managed-payments),
// so the page has no backup card then.
import { account } from "./plan-ledger.mjs";
import { planBy } from "./plan-config.mjs";
import { stripe, all, managed, idOf, byPrice, billOf, openPage, onStripe, reconcile, stopsAt, unmade, StripeError, CHECKOUT_MS } from "./plan-stripe.mjs";

const PM = /^pm_\w{1,80}$|^card_\w{1,80}$/, KIND = "backup", ROWS = 40;
/** Stripe keeps the answer to a repeated request at least a day: a try whose answer never came is repeated for less than that, then left. */
export const TRY_AGAIN_MS = 20 * 3_600_000;
const byStripe = (env, s) => managed(env) || !!(s && s.managed_payments && s.managed_payments.enabled);
/** What the page may know of a way to pay. */
export const face = (p) => { if (!p || typeof p !== "object") return null; const c = p.card || {}; return p.type === "card" || p.card ? { brand: String(c.brand || "card").slice(0, 20), last4: /^\d{4}$/.test(String(c.last4)) ? String(c.last4) : "", month: Number(c.exp_month) || 0, year: Number(c.exp_year) || 0 } : { brand: String(p.type || "").replace(/_/g, " ").slice(0, 30), last4: /^\d{4}$/.test(String((p[p.type] || {}).last4)) ? String(p[p.type].last4) : "", month: 0, year: 0, other: true }; };

/** The ways to pay of one customer: { main, backup, spare, sub, own, theirs }. `main`: the subscription's own, else the customer's. */
async function cards(env, customer, subId, o) {
  const [c, s] = await Promise.all([
    stripe(env, "GET", "/customers/" + customer, { expand: { 0: "invoice_settings.default_payment_method" } }, o),
    subId ? stripe(env, "GET", "/subscriptions/" + subId, { expand: { 0: "default_payment_method", 1: "latest_invoice" } }, o).catch((e) => { if (e.status === 404) return null; throw e; }) : null,
  ]);
  const sub = s && idOf(s.customer) === customer ? s : null, own = (sub && sub.default_payment_method) || null, theirs = (c.invoice_settings && c.invoice_settings.default_payment_method) || null, main = own || theirs;
  if (byStripe(env, sub)) return { main, own, theirs, sub, backup: null, spare: [] };
  // (Which card is the backup: the newest one saved on a page this server made for that, still kept by this customer, and not the main one.)
  const [saved, has] = await Promise.all([all(env, "/checkout/sessions", { customer, status: "complete", expand: { 0: "data.setup_intent" } }, o), all(env, "/customers/" + customer + "/payment_methods", { type: "card" }, o)]);
  const ids = saved.filter((x) => x.mode === "setup" && x.metadata && x.metadata.kind === KIND).sort((a, b) => b.created - a.created).map((x) => idOf(x.setup_intent && x.setup_intent.payment_method));
  const spare = ids.map((id) => has.find((p) => p.id === id && idOf(p.customer) === customer)).filter((p) => p && p.id !== idOf(own) && p.id !== idOf(theirs));
  return { main, own, theirs, sub, backup: spare[0] || null, spare };
}

const link = (u) => (onStripe(u) ? String(u) : "");
/** What of these payments' money was given back, in words: "Refunded", "Partly refunded" or "". */
export const givenBack = (charges) => (!charges.some((c) => Number(c.amount_refunded) > 0 || c.refunded === true) ? "" : charges.every((c) => c.refunded === true) ? "Refunded" : "Partly refunded");
/** An invoice's own payments. (One given back stays "paid" at Stripe: its payment's charge tells.) */
export const paysOf = (i, charges) => { const by = ((i.payments && i.payments.data) || []).map((p) => idOf(p.payment && p.payment.payment_intent)).filter(Boolean); return charges.filter((c) => c.paid && by.includes(idOf(c.payment_intent))); };
/**
 * Invoices and packs, newest first: { at, what, cents, status, url, file, id }. `subId`: the plan there is; only its own bill can still be paid.
 * (A bill of a move to a bigger plan that was taken back is left out: the card was refused, nothing changed and nothing was owed.)
 */
async function invoices(env, customer, subId, o) {
  const [bills, pages, charges] = await Promise.all([stripe(env, "GET", "/invoices", { customer, limit: ROWS, expand: { 0: "data.payments" } }, o), stripe(env, "GET", "/checkout/sessions", { customer, limit: 100, expand: { 0: "data.payment_intent.latest_charge" } }, o), stripe(env, "GET", "/charges", { customer, limit: 100 }, o)]);
  const rows = (bills.data || []).filter((i) => i.status !== "draft" && !(i.status === "void" && i.billing_reason === "subscription_update") && idOf(i.customer) === customer).map((i) => {
    const lines = (i.lines && i.lines.data) || [], l = lines.filter((x) => x.amount > 0).at(-1) || lines[0] || {}, p = byPrice(env, idOf(l.pricing && l.pricing.price_details && l.pricing.price_details.price));
    const open = i.status === "open" && !!subId && billOf(i) === subId && link(i.hosted_invoice_url), file = open ? "" : link(i.invoice_pdf), at = (i.status_transitions && i.status_transitions.finalized_at) || i.created;
    return { id: i.id, at: at * 1000, what: p ? planBy(p.plan).name + " plan" : "Plan", cents: Number(i.total) || 0, status: i.status === "paid" ? givenBack(paysOf(i, charges.data || [])) : i.status === "void" ? "Cancelled" : "Not paid", url: file || link(i.hosted_invoice_url), file: file ? "PDF" : open ? "Pay" : "View" };
  });
  // (A pack is paid once and makes no invoice at Stripe: it has a receipt.)
  for (const s of pages.data || []) {
    if (s.mode !== "payment" || !(s.metadata && s.metadata.kind === "pack") || s.payment_status !== "paid" || idOf(s.customer) !== customer) continue;
    const c = (s.payment_intent && s.payment_intent.latest_charge) || {};
    rows.push({ at: (c.created || s.created) * 1000, what: "Extra usage", cents: Number(s.amount_total ?? c.amount) || 0, status: givenBack([c]), url: link(c.receipt_url), file: "Receipt" });
  }
  return { rows: rows.sort((a, b) => b.at - a.at).slice(0, ROWS), more: !!(bills.has_more || pages.has_more) };
}

/**
 * What the Billing page shows: { card, backup, canBackup, tried, invoices, moreInvoices }. A part Stripe didn't answer for is `false`, and the
 * others still show. `fresh`: just back from Stripe's page, so a card changed there is made the plan's, and a declined renewal is asked for
 * again with it (`owed`: how that went, see `payOwed`; "ask" also before anything was changed, when the bank only waits for a yes).
 */
export async function billing(env, uid, { fresh = false, fetchFn = fetch } = {}) {
  const o = { fetchFn }, who = await account(env, uid, "who"), { customer, sub } = who;
  if (!customer) return { card: null, backup: null, canBackup: false, invoices: [], moreInvoices: false };
  let paid = {};
  if (fresh) try {
    await sameCard(env, uid, o);
    if (sub && ["past_due", "unpaid"].includes(sub.status)) { paid = await payOwed(env, customer, sub.id, o); if (paid.owed === "paid") await reconcile(env, uid, o); }
  } catch (e) { console.log("billing card: " + String(e.message).slice(0, 120)); }
  const or = (p) => p.catch((e) => { console.log("billing: " + String(e.message).slice(0, 120)); return false; });
  const [c, i] = await Promise.all([or(cards(env, customer, sub && sub.id, o)), or(invoices(env, customer, sub && !["ended", "refunded"].includes(sub.status) ? sub.id : "", o))]);
  // (Tried for the time that runs now: a renewal is asked for after its time began. One of the plan before this one is not said under it. The minute: two clocks.)
  const last = Object.values(who.backups || {}).filter((x) => x.state !== "try" && sub && x.at > sub.start - 60_000).sort((a, b) => b.at - a.at)[0];
  const can = !!c && !byStripe(env, c.sub);
  if (!paid.owed && c && c.sub && sub && ["past_due", "unpaid"].includes(sub.status)) paid = await bankAsks(env, c.sub.latest_invoice, o).catch((e) => { console.log("billing: " + String(e.message).slice(0, 120)); return {}; });
  // (While such a move still waits unpaid, its bill is the plan's latest: left out too.)
  const waits = c && c.sub && unmade(c.sub, c.sub.latest_invoice) ? c.sub.latest_invoice.id : "", rows = i && i.rows.filter((x) => !waits || x.id !== waits).map(({ id, ...x }) => x);
  return { card: c && face(c.main), backup: c && face(c.backup), canBackup: can, ...(can && last ? { tried: { at: last.at, paid: last.state === "paid" } } : {}), invoices: rows, moreInvoices: !!i && i.more, ...(paid.owed ? paid : {}) };
}

/** An unpaid renewal that only waits for the bank's check: `ask`, and Stripe's page for it. (Another card would not help more than a yes there.) */
export async function bankAsks(env, inv, o) {
  if (!inv || typeof inv !== "object" || inv.status !== "open") return {};
  const pays = await stripe(env, "GET", "/invoice_payments", { invoice: inv.id, status: "open", expand: { 0: "data.payment.payment_intent" } }, o), url = link(inv.hosted_invoice_url);
  return url && (pays.data || []).some((p) => p.payment && (p.payment.payment_intent || {}).status === "requires_action") ? { owed: "ask", url } : {};
}

const back = (origin, app) => (app ? origin + "/plan-done" : origin + "/settings/billing?card=1");
/** Stripe's page to change the main card. */
export async function cardPage(env, uid, { origin, app }, { fetchFn = fetch } = {}) {
  const { customer } = await account(env, uid, "who");
  if (!customer) return { why: "none" };
  const s = await openPage(env, "bills", { customer, return_url: app ? origin + "/plan-done?back=1" : origin + "/settings/billing", flow_data: { type: "payment_method_update", after_completion: { type: "redirect", redirect: { return_url: back(origin, app) } } } }, { fetchFn });
  return onStripe(s.url) ? { url: s.url } : { why: "none" };
}
/**
 * A CARD CHANGED ON STRIPE'S PAGE becomes the customer's, but a plan bought here has a card of its own, and would go on with the old one: the
 * newer of the two is made the plan's. (With Stripe as the seller its own page does this, and it can't be done from here.)
 * A card kept there from before can be made the main one too: `o.chosen` (`chosenAt`) says when, and it counts as if it was put in then.
 */
export async function sameCard(env, uid, o) {
  const { customer, sub } = await account(env, uid, "who");
  return !!customer && !!sub && sub.status !== "ended" && cardOf(env, customer, sub.id, o);
}
/** When a customer's main card was made another one, by Stripe's news of it (docs.stripe.com/api/events/object: `previous_attributes`). 0: this news is not about that. */
export const chosenAt = (ev) => (ev.type === "customer.updated" && ((ev.data.previous_attributes || {}).invoice_settings || {}).default_payment_method !== undefined ? Number(ev.created) || 0 : 0);
/** The same for any customer (a person's or a team's) and its plan. */
export async function cardOf(env, customer, subId, o) {
  if (managed(env)) return false;
  const c = await cards(env, customer, subId, o);
  if (byStripe(env, c.sub) || !c.sub || !["active", "trialing", "past_due", "unpaid"].includes(c.sub.status) || !c.own || !c.theirs || idOf(c.own) === idOf(c.theirs) || !(c.theirs.created > c.own.created || (o.chosen || 0) > Math.max(c.own.created, c.sub.created)) || idOf(c.theirs.customer) !== customer) return false;
  await stripe(env, "POST", "/subscriptions/" + c.sub.id, { default_payment_method: idOf(c.theirs) }, o);
  return true;
}
/**
 * WHAT IS OWED, PAID WITH THE NEW CARD (2026-12-31): the main card was declined for a renewal and the person put another one in its place.
 * Stripe asks again only days later, and until then the plan would stand as unpaid: here the renewal is asked for at once. Only for a card
 * newer than that renewal, once for each card (the request carries both marks), and never for a plan that is cancelled.
 * → "paid", "no" (declined too), "ask" (the bank wants to check that it is them: `url`, where it can), or "" (nothing to do)
 */
export async function payOwed(env, customer, subId, o) {
  if (managed(env)) return { owed: "" };
  const c = await cards(env, customer, subId, o), s = c.sub, inv = s && s.latest_invoice, main = c.main;
  if (!s || !["past_due", "unpaid"].includes(s.status) || stopsAt(s) || byStripe(env, s) || !inv || typeof inv !== "object" || !main || idOf(main.customer) !== customer) return { owed: "" };
  if (inv.status !== "open" || inv.billing_reason !== "subscription_cycle" || !inv.attempted || !(inv.amount_remaining > 0) || idOf(inv.customer) !== customer) return { owed: "" };
  if (!(main.created > ((inv.status_transitions && inv.status_transitions.finalized_at) || inv.created))) return { owed: "" };
  try { return { owed: (await stripe(env, "POST", "/invoices/" + inv.id + "/pay", { payment_method: main.id, off_session: true }, { ...o, once: "card-" + inv.id + "-" + main.id })).status === "paid" ? "paid" : "no" }; }
  catch (e) {
    if (!(e instanceof StripeError) || ![400, 402, 409].includes(e.status)) throw e;
    // (Paid, or being paid, in the same moment by the news of the same change.)
    if (e.status === 409) { await new Promise((r) => setTimeout(r, o.wait ?? 2500)); if ((await stripe(env, "GET", "/invoices/" + inv.id, null, o)).status !== "paid") return { owed: "" }; return { owed: "paid" }; }
    if (e.status === 400) return { owed: (await stripe(env, "GET", "/invoices/" + inv.id, null, o)).status === "paid" ? "paid" : "no" };
    return /requires_action|authentication_required/.test(e.code) ? { owed: "ask", url: link(inv.hosted_invoice_url) } : { owed: "no" };
  }
}

/** Stripe's page to save a backup card: nothing is paid there. */
export async function backupPage(env, uid, { origin, app }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn }, { customer, sub } = await account(env, uid, "who");
  if (!customer || managed(env)) return { why: "none" };
  if (sub && byStripe(env, await stripe(env, "GET", "/subscriptions/" + sub.id, null, o).catch((e) => { if (e.status === 404) return null; throw e; }))) return { why: "none" };
  // (A newer version of Stripe's API names the first setting `allowed_payment_method_types`, and then asks for a currency too.)
  const s = await stripe(env, "POST", "/checkout/sessions", { mode: "setup", customer, client_reference_id: uid, payment_method_types: { 0: "card" }, metadata: { uid, kind: KIND }, expires_at: Math.floor((now + CHECKOUT_MS) / 1000), success_url: back(origin, app), cancel_url: app ? origin + "/plan-done?back=1" : origin + "/settings/billing" }, o);
  return onStripe(s.url) ? { url: s.url } : { why: "none" };
}
/** The backup card taken off the customer at Stripe (and any older one saved as such). Never the card that pays for the plan. */
export async function dropBackup(env, uid, { fetchFn = fetch } = {}) {
  const o = { fetchFn }, { customer, sub } = await account(env, uid, "who");
  if (!customer) return { why: "none" };
  for (const p of (await cards(env, customer, sub && sub.id, o)).spare) await stripe(env, "POST", "/payment_methods/" + p.id + "/detach", {}, o).catch((e) => { if (e.status !== 400 && e.status !== 404) throw e; });
  return { ok: true };
}

/**
 * A RENEWAL THE MAIN CARD WAS DECLINED FOR, tried once with the backup card. Called on every piece of Stripe's news about the customer, after
 * the account was read again, and safe however often and in whatever order that comes:
 *  - everything is asked of Stripe now: the plan past due, not cancelled, not disputed or refunded; its last invoice a renewal, tried, unpaid;
 *  - the account's record takes one try for each invoice before anything is asked for, with the card it is for;
 *  - the request carries the invoice's own mark, so the same request sent again is the same payment; Stripe takes no second one for a paid invoice.
 * No clear answer: this throws, Stripe sends its news again, and the same request is repeated. → "paid", "no", or "" (nothing to do)
 */
export async function tryBackup(env, uid, customer, { fetchFn = fetch, now = Date.now() } = {}) {
  if (managed(env)) return "";
  const o = { fetchFn }, { sub, backups = {} } = await account(env, uid, "who");
  const pay = async (invoice, pm) => {
    let state = "no";
    try { const r = await stripe(env, "POST", "/invoices/" + invoice + "/pay", { payment_method: pm, off_session: true }, { ...o, once: "backup-" + invoice }); state = r.status === "paid" ? "paid" : "no"; }
    catch (e) { if (!(e instanceof StripeError) || ![400, 402, 404].includes(e.status)) throw e; }
    await account(env, uid, "backup", { invoice, state }, now);
    if (state === "paid") await reconcile(env, uid, o);
    return state;
  };
  // (An answer that never came, for an invoice that is paid now: asked for again only to know whether it was this card.)
  for (const [id, x] of Object.entries(backups)) if (x.state === "try") {
    if (now - x.at > TRY_AGAIN_MS) { await account(env, uid, "backup", { invoice: id, state: "no" }, now); continue; }
    if ((await stripe(env, "GET", "/invoices/" + id, null, o)).status === "paid") return pay(id, x.pm);
  }
  if (!sub || sub.status !== "past_due") return "";
  const c = await cards(env, customer, sub.id, o), s = c.sub, inv = s && s.latest_invoice;
  if (!s || s.status !== "past_due" || stopsAt(s) || byStripe(env, s) || !inv || typeof inv !== "object") return "";
  if (inv.status !== "open" || inv.billing_reason !== "subscription_cycle" || !inv.attempted || !(inv.amount_remaining > 0) || idOf(inv.customer) !== customer) return "";
  const had = backups[inv.id], pm = had ? had.pm : c.backup && c.backup.id;
  if ((had && had.state !== "try") || !PM.test(String(pm))) return "";
  if (!c.spare.some((p) => p.id === pm)) { if (had) await account(env, uid, "backup", { invoice: inv.id, state: "no" }, now); return ""; }
  const mine = await account(env, uid, "backup", { invoice: inv.id, pm }, now);
  return mine.ok ? pay(inv.id, mine.pm) : "";
}
