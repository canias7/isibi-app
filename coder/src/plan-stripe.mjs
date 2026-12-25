// PAYING FOR A PLAN, WITH STRIPE (2026-12-25; docs.stripe.com). Cards are typed on Stripe's own pages only: a checkout page and
// a customer page (invoices, card). This server asks for those pages, and learns what was paid by asking Stripe.
//
// ONE RULE KEEPS IT RIGHT: news from Stripe (a webhook) is never believed for what it says, only for who it is about. Whatever
// the news, the customer's whole truth is read again (`truth`) and put in the account's record under a number taken before the
// reading, so news that comes twice, late or in the wrong order ends in the same place.
import { NEEDS, PLAN } from "./plan-config.mjs";
import { account } from "./plan-ledger.mjs";

const API = "https://api.stripe.com/v1", VERSION = "2026-04-22.dahlia";
const word = (env, k) => String((env && env[k]) || "").trim();
/** Stripe as the seller of record (it works out, collects and pays sales tax, and answers disputes): on unless told "off". */
const managed = (env) => word(env, "STRIPE_MANAGED").toLowerCase() !== "off";
/** How long a checkout page can be paid on (Stripe's shortest is 30 minutes). */
export const CHECKOUT_MS = 31 * 60 * 1000;

export class StripeError extends Error { constructor(status, code) { super("stripe: " + status + " " + code); this.status = status; this.code = code; } }
const form = (o, at = "", out = new URLSearchParams()) => { for (const [k, v] of Object.entries(o)) { const n = at ? at + "[" + k + "]" : k; if (v === undefined || v === null) continue; if (typeof v === "object") form(v, n, out); else out.append(n, String(v)); } return out; };
export async function stripe(env, method, path, params = null, { fetchFn = fetch, once = "" } = {}) {
  const q = params ? form(params).toString() : "";
  let r;
  try {
    r = await fetchFn(API + path + (method === "GET" && q ? "?" + q : ""), { method, signal: AbortSignal.timeout(20_000), headers: { authorization: "Bearer " + word(env, "STRIPE_SECRET_KEY"), "stripe-version": VERSION, ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(once ? { "idempotency-key": once } : {}) }, ...(method === "POST" ? { body: q } : {}) });
  } catch { throw new StripeError(0, "unreachable"); }
  const j = await r.json().catch(() => null);
  // (Stripe's own message can name a customer: only its code is kept, for the log.)
  if (!r.ok || !j) throw new StripeError(r.status, String((j && j.error && (j.error.code || j.error.type)) || "failed").slice(0, 60));
  return j;
}
/** Every page of a list, at most 1,000 rows. */
async function all(env, path, params, o) {
  const out = [];
  for (let i = 0; i < 10; i++) {
    const j = await stripe(env, "GET", path, { ...params, limit: 100, ...(out.length ? { starting_after: out.at(-1).id } : {}) }, o);
    out.push(...(Array.isArray(j.data) ? j.data : []));
    if (!j.has_more || !j.data.length) break;
  }
  return out;
}

const ms = (s) => (Number(s) || 0) * 1000, idOf = (x) => (typeof x === "string" ? x : x && x.id ? String(x.id) : "");
const ALIVE = new Set(["active", "trialing", "past_due", "unpaid"]);
const planOf = (env, s) => (s.metadata && s.metadata.plan === PLAN.id) || (s.items && s.items.data || []).some((i) => i.price && i.price.id === word(env, "STRIPE_PRICE_INDIVIDUAL"));
const period = (s) => { const i = (s.items && s.items.data && s.items.data[0]) || {}; return { start: ms(i.current_period_start || s.current_period_start), end: ms(i.current_period_end || s.current_period_end) }; };

/** What a customer has, read whole: { sub, packs, refundedSub }. `sub.status` is the ledger's word. */
export async function truth(env, customer, { fetchFn = fetch } = {}) {
  const o = { fetchFn };
  const [subs, sessions, charges] = await Promise.all([
    all(env, "/subscriptions", { customer, status: "all" }, o),
    all(env, "/checkout/sessions", { customer, expand: { 0: "data.payment_intent" } }, o),
    all(env, "/charges", { customer }, o),
  ]);
  // Fought over: open (needs an answer, or the bank is looking) or lost. Won, and a bank's mere question, change nothing.
  const fight = new Map();
  await Promise.all(charges.filter((c) => c.disputed).map(async (c) => {
    const ds = await all(env, "/disputes", { charge: c.id }, o);
    fight.set(c.id, ds.some((d) => d.status === "lost") ? "lost" : ds.some((d) => d.status === "needs_response" || d.status === "under_review") ? "open" : "");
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
  const ours = subs.filter((s) => planOf(env, s) && s.status !== "incomplete" && s.status !== "incomplete_expired").sort((a, b) => b.created - a.created);
  const s = ours.find((x) => ALIVE.has(x.status)) || ours[0] || null;
  if (!s) return { sub: null, packs, refundedSub: "" };
  const p = period(s), mine = charges.filter((c) => c.paid && !packPays.has(idOf(c.payment_intent)) && !(c.metadata && c.metadata.kind === "pack"));
  const now = mine.filter((c) => ms(c.created) >= p.start - 120_000);
  let status = s.status === "past_due" || s.status === "unpaid" ? "past_due" : ALIVE.has(s.status) ? (s.cancel_at_period_end || s.cancel_at ? "ending" : "active") : "ended";
  let refundedSub = "";
  // (The month's payment given back, or lost to the bank: the plan is over, and must not renew.)
  if (now.length && now.every(back)) { if (ALIVE.has(s.status)) refundedSub = s.id; status = "refunded"; }
  else if (status !== "ended" && mine.some((c) => fight.get(c.id) === "open")) status = "disputed";
  return { sub: { id: s.id, status, start: p.start, end: Math.max(p.end, p.start + 1) }, packs, refundedSub };
}

/** The account's record made the same as Stripe's truth now. */
export async function reconcile(env, uid, { fetchFn = fetch } = {}) {
  const { seq, customer } = await account(env, uid, "seq");
  if (!customer) return false;
  const t = await truth(env, customer, { fetchFn });
  await account(env, uid, "apply", { seq, customer, sub: t.sub, packs: t.packs });
  if (t.refundedSub) await stripe(env, "DELETE", "/subscriptions/" + t.refundedSub, null, { fetchFn }).catch((e) => { if (e.status !== 404) throw e; });
  return true;
}

/** The account's customer at Stripe, made once. */
async function customerFor(env, uid, email, o) {
  const had = (await account(env, uid, "who")).customer;
  if (had) return had;
  const c = await stripe(env, "POST", "/customers", { email: email || undefined, metadata: { uid } }, { ...o, once: "customer-" + uid });
  return (await account(env, uid, "customer", { id: c.id })).customer;
}
// (The price at Stripe must be the one the page shows, or nothing is sold. Checked once for each price, by each running copy.)
const checked = new Set();
async function priceRight(env, id, cents, monthly, o) {
  if (checked.has(id + cents)) return true;
  const p = await stripe(env, "GET", "/prices/" + encodeURIComponent(id), null, o);
  const ok = p.active !== false && p.currency === "usd" && p.unit_amount === cents && (monthly ? !!p.recurring && p.recurring.interval === "month" && (p.recurring.interval_count || 1) === 1 : !p.recurring) && p.tax_behavior !== "inclusive";
  if (ok) checked.add(id + cents); else console.log("plan: the price " + id + " at Stripe is not the one in plan-config.mjs");
  return ok;
}

/** A page to pay on: { url } or { why }. `kind`: "individual" or "pack". `app`: asked from the desktop app (it comes back to a small page). */
export async function checkout(env, uid, { kind, email, app, origin }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn }, pack = kind === "pack", price = word(env, pack ? "STRIPE_PRICE_PACK" : "STRIPE_PRICE_INDIVIDUAL");
  if (!(await priceRight(env, price, pack ? PLAN.packCents : PLAN.cents, !pack, o))) return { why: "price" };
  const customer = await customerFor(env, uid, email, o);
  // (What was paid a moment ago on another device is known before anything is offered again.)
  await reconcile(env, uid, o);
  const t = await account(env, uid, "buy", { kind, until: now + CHECKOUT_MS }, now);
  if (!t.ok) return { why: t.why };
  const meta = { uid, kind: pack ? "pack" : "plan", n: t.n };
  // ONE PAGE TO PAY ON: those opened before for the same thing are closed first. One that can't be was paid just now: read again,
  // and not sold twice.
  let closed = true;
  for (const s of await all(env, "/checkout/sessions", { customer, status: "open" }, o)) if (s.metadata && s.metadata.kind === meta.kind && s.metadata.n !== String(t.n)) await stripe(env, "POST", "/checkout/sessions/" + s.id + "/expire", {}, o).catch((e) => { if (e.status === 0 || e.status >= 500) throw e; closed = false; });
  if (!closed) {
    await reconcile(env, uid, o);
    const v = (await account(env, uid, "view")).view;
    if (!pack && ["active", "ending", "past_due"].includes(v.state)) { await account(env, uid, "bought", { n: t.n }); return { why: "have" }; }
    if (pack && v.more.spent > v.more.cap) { await account(env, uid, "bought", { n: t.n }); return { why: "cap" }; }
  }
  try {
    const s = await stripe(env, "POST", "/checkout/sessions", {
      mode: pack ? "payment" : "subscription", customer, client_reference_id: uid, metadata: meta,
      line_items: { 0: { price, quantity: 1 } }, expires_at: Math.floor(t.until / 1000),
      success_url: app ? origin + "/plan-done" : origin + "/plans?paid=" + (pack ? "pack" : "plan"), cancel_url: app ? origin + "/plan-done?back=1" : origin + (pack ? "/settings/plan" : "/plans"),
      ...(pack ? { payment_intent_data: { metadata: meta } } : { subscription_data: { metadata: { uid, plan: PLAN.id } } }),
      ...(managed(env) ? { managed_payments: { enabled: true } } : word(env, "STRIPE_TAX").toLowerCase() === "on" ? { automatic_tax: { enabled: true }, customer_update: { address: "auto" } } : {}),
    }, { ...o, once: "checkout-" + uid + "-" + t.n });
    await account(env, uid, "bought", { n: t.n, session: s.id });
    if (!/^https:\/\/([\w-]+\.)*stripe\.com\//.test(String(s.url))) throw new StripeError(200, "no page");
    return { url: s.url };
  } catch (e) { if ([400, 402, 404].includes(e.status) && !/^idempotency/.test(e.code)) await account(env, uid, "bought", { n: t.n }); throw e; }
}

/** Stripe's own page for the account's invoices, receipts and card. */
export async function portal(env, uid, { origin }, { fetchFn = fetch } = {}) {
  const { customer } = await account(env, uid, "who");
  if (!customer) return { why: "none" };
  const s = await stripe(env, "POST", "/billing_portal/sessions", { customer, return_url: origin + "/settings/plan" }, { fetchFn });
  return /^https:\/\/([\w-]+\.)*stripe\.com\//.test(String(s.url)) ? { url: s.url } : { why: "none" };
}
/** Not renewed (the plan runs to its paid end), or, `on: true`, renewed after all. */
export async function renew(env, uid, on, { fetchFn = fetch } = {}) {
  const { sub } = await account(env, uid, "who");
  if (!sub || !["active", "ending", "past_due"].includes(sub.status)) return { why: "none" };
  // (A plan whose payment failed has no paid days left: it ends now, so the card is not tried again.)
  if (!on && sub.status === "past_due") await stripe(env, "DELETE", "/subscriptions/" + sub.id, null, { fetchFn });
  else await stripe(env, "POST", "/subscriptions/" + sub.id, { cancel_at_period_end: !on }, { fetchFn });
  await reconcile(env, uid, { fetchFn });
  return { ok: true };
}

/** THE ACCOUNT IS BEING DELETED: its plan ends at Stripe first, then its record here goes. Throws when Stripe can't be told. */
export async function closePlan(env, uid, { fetchFn = fetch } = {}) {
  if (!env || !env.PLAN_ACCOUNT) return;
  // (No payment account set up: an account that never paid is not held up by this.)
  const key = word(env, "STRIPE_SECRET_KEY"), who = await account(env, uid, "who").catch((e) => { if (key) throw e; return {}; });
  if (who.customer && key) {
    const open = await all(env, "/checkout/sessions", { customer: who.customer, status: "open" }, { fetchFn });
    for (const s of open) await stripe(env, "POST", "/checkout/sessions/" + s.id + "/expire", {}, { fetchFn }).catch((e) => { if (e.status === 0 || e.status >= 500) throw e; });
    for (const s of await all(env, "/subscriptions", { customer: who.customer }, { fetchFn })) if (ALIVE.has(s.status) || s.status === "incomplete" || s.status === "paused") await stripe(env, "DELETE", "/subscriptions/" + s.id, null, { fetchFn }).catch((e) => { if (e.status !== 404) throw e; });
  } else if (who.customer) throw new StripeError(0, "no key");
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
  if (Number(request.headers.get("content-length")) > 1_000_000) return say(413);
  const body = await request.text();
  if (body.length > 1_000_000) return say(413);
  if (!NEEDS.every((k) => word(env, k)) || !(await signedByStripe(env, body, request.headers.get("stripe-signature"), now))) return say(400);
  let ev; try { ev = JSON.parse(body); } catch { return say(400); }
  const x = (ev && ev.data && ev.data.object) || {}, o = { fetchFn };
  try {
    let customer = x.object === "customer" ? x.id : idOf(x.customer);
    if (!customer && x.charge) customer = idOf((await stripe(env, "GET", "/charges/" + encodeURIComponent(idOf(x.charge)), null, o)).customer);
    if (!/^cus_\w{1,60}$/.test(String(customer))) return say(200);
    const c = await stripe(env, "GET", "/customers/" + customer, null, o), uid = c && c.metadata && String(c.metadata.uid || "");
    if (!uid || !/^[\w-]{1,100}$/.test(uid) || c.deleted) return say(200);
    const who = await account(env, uid, "who");
    if (who.customer !== customer) return say(200);
    if ((await account(env, uid, "seen", { id: String(ev.id) })).had) return say(200, { again: true });
    await reconcile(env, uid, o);
    await account(env, uid, "seen", { id: String(ev.id), keep: true });
    return say(200);
  } catch (e) {
    if (e instanceof StripeError && e.status === 404) return say(200);
    console.log("plan webhook: " + String((e && e.message) || e).slice(0, 160));
    return say(500);
  }
}
