// A PLAN'S LIFE AT STRIPE, HURRIED ALONG (2026-12-31): what takes a month there (a renewal that is paid or declined) or a person at Stripe's own
// site (a refund) is made to happen now, so that what Go Farther does about it can be looked at on the test site. Pressed as the workflow
// "test stripe" (.github/workflows/test-stripe.yml).
//
// ONLY A TEST KEY, and only customers made for this: those whose address has "+gfpay" before the @. Nobody else's plan is read or changed.
// It prints what happened in plain words, with no id, no address and no key: the log is public.
//
//   node stripe-test-renew.mjs look            what each of them has, and what Stripe will ask for at the next renewal as things are now
//   node stripe-test-renew.mjs renew [n]       the plan's month ends in a minute and the next one is asked for ("+gfpay<n>"; without n, the newest)
//   node stripe-test-renew.mjs refund [n]      the last payment given back whole
import { fileURLToPath } from "node:url";
import { stripe, all, StripeError } from "./src/plan-stripe.mjs";

export const TAG = /\+gfpay(\d*)@/i;
const SOON_S = 75, usd = (c) => (c < 0 ? "-" : "") + "$" + (Math.abs(Number(c || 0)) / 100).toFixed(2), day = (s) => (s ? new Date(s * 1000).toISOString().slice(0, 16).replace("T", " ") : "never");
const nap = (ms) => new Promise((r) => setTimeout(r, ms)), idOf = (x) => (x && typeof x === "object" ? x.id : x || "");
export const testKey = (key) => /^(sk|rk)_test_\w+$/.test(String(key || ""));

/** The customers made for this, the newest first: [{ n, id, sub, inv }]. */
export async function ours(env, o) {
  const l = (await all(env, "/customers", {}, o)).filter((c) => TAG.test(String(c.email || ""))).sort((a, b) => b.created - a.created), out = [];
  for (const c of l) {
    const subs = (await all(env, "/subscriptions", { customer: c.id, status: "all" }, o)).sort((a, b) => b.created - a.created);
    out.push({ n: TAG.exec(c.email)[1], id: c.id, card: idOf(c.invoice_settings && c.invoice_settings.default_payment_method), subs });
  }
  return out;
}
const invoiceWords = (i) => i.billing_reason + ", " + i.status + ", " + usd(i.total) + " (tax " + usd((i.total_taxes || []).reduce((n, t) => n + (t.amount || 0), 0)) + ")" + (i.attempted ? ", tried" : "");

export async function look(env, { fetchFn = fetch, say = console.log } = {}) {
  const o = { fetchFn };
  for (const c of await ours(env, o)) {
    const cards = await all(env, "/customers/" + c.id + "/payment_methods", {}, o);
    say("gfpay" + c.n + ": cards " + (cards.map((p) => (p.card ? p.card.brand + " " + p.card.last4 : p.type) + (p.id === c.card ? " (main)" : "")).join(", ") || "none"));
    for (const s of c.subs) say("  plan: " + s.status + (s.cancel_at_period_end || s.cancel_at ? ", ends" : "") + ", paid until " + day(s.items && s.items.data[0] && s.items.data[0].current_period_end) + (s.default_payment_method ? ", a card of its own" : "") + ", " + s.items.data.map((x) => usd(x.price.unit_amount) + " x" + x.quantity).join(" + "));
    // (Stripe's own reckoning of the bill to come, credits and all: a month hurried to its end bills less, since that time was paid for before.)
    for (const s of c.subs.filter((x) => ["active", "trialing", "past_due"].includes(x.status))) { const n = await stripe(env, "POST", "/invoices/create_preview", { customer: c.id, subscription: s.id }, o).catch((e) => { if (e instanceof StripeError) return null; throw e; }); say("  next bill: " + (n ? usd(n.amount_due) + " on " + day(n.next_payment_attempt || n.period_end) + ", " + n.lines.data.map((l) => usd(l.amount)).join(" + ") : "none")); }
    for (const i of (await all(env, "/invoices", { customer: c.id }, o)).slice(0, 6)) say("  invoice: " + invoiceWords(i));
    for (const x of (await all(env, "/charges", { customer: c.id }, o)).slice(0, 6)) say("  payment: " + usd(x.amount) + " " + x.status + (x.payment_method_details && x.payment_method_details.card ? " with " + x.payment_method_details.card.last4 : "") + (x.refunded ? ", given back" : "") + (x.disputed ? ", fought over" : ""));
  }
}

const pick = async (env, n, o) => { const l = (await ours(env, o)).filter((c) => (n === "" || c.n === n)), c = l.find((x) => x.subs.some((s) => ["active", "trialing", "past_due"].includes(s.status))); if (!c) throw new Error("no such test customer with a running plan"); return { ...c, sub: c.subs.find((s) => ["active", "trialing", "past_due"].includes(s.status)) }; };

/** The month over in a minute (a trial that ends then is Stripe's own way to move a renewal's day), then its invoice finished and asked for at once. */
export async function renew(env, n = "", { fetchFn = fetch, say = console.log, soon = SOON_S, wait = nap } = {}) {
  const o = { fetchFn }, { sub } = await pick(env, n, o), end = Math.floor(Date.now() / 1000) + soon;
  await stripe(env, "POST", "/subscriptions/" + sub.id, { trial_end: end, proration_behavior: "none" }, o);
  say("the month ends at " + day(end));
  await wait((soon + 5) * 1000);
  let inv = null;
  for (let i = 0; i < 40 && !inv; i++) { inv = (await all(env, "/invoices", { subscription: sub.id }, o)).find((x) => x.billing_reason === "subscription_cycle" && x.created >= end - 5) || null; if (!inv) await wait(5000); }
  if (!inv) throw new Error("Stripe made no invoice for the next month");
  if (inv.status === "draft") inv = await stripe(env, "POST", "/invoices/" + inv.id + "/finalize", { auto_advance: true }, o);
  if (inv.status === "open") inv = await stripe(env, "POST", "/invoices/" + inv.id + "/pay", {}, o).catch((e) => { if (e instanceof StripeError && e.status === 402) { say("the main card was declined: " + e.code); return inv; } throw e; });
  say("right after: " + invoiceWords(inv));
  await wait(20_000); // (Go Farther hears of it, and may try the backup card)
  say("20 seconds later: " + invoiceWords(await stripe(env, "GET", "/invoices/" + inv.id, null, o)) + "; the plan is " + (await stripe(env, "GET", "/subscriptions/" + sub.id, null, o)).status);
}

export async function refund(env, n = "", { fetchFn = fetch, say = console.log } = {}) {
  const o = { fetchFn }, c = await pick(env, n, o), last = (await all(env, "/charges", { customer: c.id }, o)).filter((x) => x.paid && !x.refunded).sort((a, b) => b.created - a.created)[0];
  if (!last) throw new Error("nothing was paid");
  const r = await stripe(env, "POST", "/refunds", { charge: last.id }, o); say("given back: " + usd(r.amount) + ", " + r.status);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = { STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY }, [what = "look", n = ""] = process.argv.slice(2);
  if (!testKey(env.STRIPE_SECRET_KEY)) { console.error("This is not a Stripe test key: nothing was done."); process.exit(1); }
  if (!/^\d*$/.test(n) || !["look", "renew", "refund"].includes(what)) { console.error("Say look, renew or refund, and which one."); process.exit(1); }
  try { await { look, renew, refund }[what](env, ...(what === "look" ? [] : [n])); if (what !== "look") await look(env); }
  catch (e) { console.error("It didn't work: " + e.message); process.exit(1); }
}
