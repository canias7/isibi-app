// PAYING FOR A TEAM, WITH STRIPE (2026-12-25), on the parts an account's own plan is paid with (src/plan-stripe.mjs): the same pages, the
// same rule that news is only ever a reason to read the whole truth again, and the same words for it.
//
// ONE BILL A TEAM. The customer and the subscription belong to the team (their `team` mark), not to its Owner's own account, so an
// Owner's Personal plan and the team never mix. The subscription has the team's price once and, for each person added, the person's price.
//   somebody is added    their seat is charged at once, for the days left of what is paid; not paid: no seat
//   somebody leaves      nothing is given back: the seat is free for the next person until the paid month or year ends, then it goes
import { PLAN, pricesOf } from "./plan-config.mjs";
import { TEAM, teamCents } from "./team-config.mjs";
import { account } from "./plan-ledger.mjs";
import { team } from "./team-ledger.mjs";
import { stripe, StripeError, CHECKOUT_MS, all, payWay, priceRight, stripePage } from "./plan-stripe.mjs";

const ms = (s) => (Number(s) || 0) * 1000, idOf = (x) => (typeof x === "string" ? x : x && x.id ? String(x.id) : "");
const ALIVE = new Set(["active", "trialing", "past_due", "unpaid"]);

/** What the team's customer has at Stripe, read whole: { sub, packs, refundedSub }. */
export async function teamTruth(env, customer, { fetchFn = fetch } = {}) {
  const o = { fetchFn }, P = pricesOf(env);
  const [subs, sessions, charges] = await Promise.all([
    all(env, "/subscriptions", { customer, status: "all" }, o),
    all(env, "/checkout/sessions", { customer, expand: { 0: "data.payment_intent" } }, o),
    all(env, "/charges", { customer }, o),
  ]);
  const fight = new Map();
  await Promise.all(charges.filter((c) => c.disputed).map(async (c) => {
    const ds = await all(env, "/disputes", { charge: c.id }, o);
    fight.set(c.id, ds.some((d) => d.status === "lost") ? "lost" : ds.some((d) => d.status === "needs_response" || d.status === "under_review") ? "open" : "");
  }));
  const back = (c) => (c.refunded === true && c.amount > 0) || fight.get(c.id) === "lost";
  const packs = [], packPays = new Set();
  for (const s of sessions) {
    if (!(s.metadata && s.metadata.kind === "teampack") || s.mode !== "payment") continue;
    const pi = idOf(s.payment_intent);
    if (pi) packPays.add(pi);
    if (s.payment_status !== "paid" || !pi) continue;
    const paid = charges.filter((c) => idOf(c.payment_intent) === pi && c.paid);
    packs.push({ id: pi, session: s.id, uid: String(s.metadata.person || ""), cents: PLAN.packCents, at: ms(paid[0] ? paid[0].created : s.created), gone: paid.some((c) => back(c) || fight.get(c.id) === "open") });
  }
  const ours = subs.filter((s) => s.metadata && s.metadata.plan === "team" && s.status !== "incomplete" && s.status !== "incomplete_expired").sort((a, b) => b.created - a.created);
  const s = ours.find((x) => ALIVE.has(x.status)) || ours[0] || null;
  if (!s) return { sub: null, packs, refundedSub: "" };
  const items = (s.items && s.items.data) || [], first = items[0] || {}, more = items.find((i) => i.price && (i.price.id === P.person_month || i.price.id === P.person_year));
  const start = ms(first.current_period_start || s.current_period_start), end = ms(first.current_period_end || s.current_period_end);
  const every = items.some((i) => i.price && (i.price.id === P.team_year || (i.price.recurring && i.price.recurring.interval === "year"))) ? "year" : "month";
  const mine = charges.filter((c) => c.paid && !packPays.has(idOf(c.payment_intent))), now = mine.filter((c) => ms(c.created) >= start - 120_000);
  let status = s.status === "past_due" || s.status === "unpaid" ? "past_due" : ALIVE.has(s.status) ? (s.cancel_at_period_end || s.cancel_at ? "ending" : "active") : "ended", refundedSub = "";
  if (now.length && now.every(back)) { if (ALIVE.has(s.status)) refundedSub = s.id; status = "refunded"; }
  else if (status !== "ended" && mine.some((c) => fight.get(c.id) === "open")) status = "disputed";
  return { sub: { id: s.id, status, every, start, end: Math.max(end, start + 1), seats: TEAM.included + (more ? Number(more.quantity) || 0 : 0), item: more ? more.id : "" }, packs, refundedSub };
}

/** Every place's own meter made to hold its seat (or one person's). A place nobody sits in holds nothing. */
export async function pushSeats(env, id, uid = "") {
  if (!env.PLAN_ACCOUNT) return;
  const r = await team(env, id, "seats", { uid });
  for (let i = 0; i < r.seats.length; i += 10) await Promise.all(r.seats.slice(i, i + 10).map((s) => account(env, s.place, "seat", { sub: s.sub, grant: s.grant, packs: s.packs, free: r.free && s.on })));
}
/** The team's record made the same as Stripe's truth now, and every seat with it. */
export async function reconcileTeam(env, id, { fetchFn = fetch } = {}) {
  const { seq, customer } = await team(env, id, "seq");
  if (!customer) return false;
  const t = await teamTruth(env, customer, { fetchFn });
  await team(env, id, "apply", { seq, customer, sub: t.sub, packs: t.packs });
  await pushSeats(env, id);
  if (t.refundedSub) await stripe(env, "DELETE", "/subscriptions/" + t.refundedSub, null, { fetchFn }).catch((e) => { if (e.status !== 404) throw e; });
  return true;
}

const setPeople = (env, sub, seats, how, o) => {
  const n = seats - TEAM.included, price = pricesOf(env)["person_" + sub.every];
  if (!n && !sub.item) return null;
  return stripe(env, "POST", "/subscriptions/" + sub.id, { items: { 0: !n ? { id: sub.item, deleted: true } : sub.item ? { id: sub.item, quantity: n } : { price, quantity: n } }, ...how }, o);
};
/** The bill made to renew for as many people as there are. Costs nothing now: only seats already paid for are moved. */
export async function settleSeats(env, id, { fetchFn = fetch } = {}) {
  const w = await team(env, id, "who"), sub = w.sub;
  if (!sub || !["active", "ending"].includes(sub.status) || w.deleted) return;
  const n = Math.min(w.want, w.paid);
  if (n === sub.seats) return;
  await setPeople(env, sub, n, { proration_behavior: "none" }, { fetchFn });
  await reconcileTeam(env, id, { fetchFn });
}
/** ROOM FOR `n` PEOPLE, paid now for the days left of the month or year. { ok } or { why }. The card refused: nothing is added. */
export async function addSeats(env, id, n, { fetchFn = fetch } = {}) {
  await reconcileTeam(env, id, { fetchFn });
  let w = await team(env, id, "who");
  if (n > TEAM.max) return { why: "full" };
  if (!w.sub || !["active", "ending"].includes(w.sub.status)) return { why: "unpaid" };
  if (n <= w.paid) return { ok: true };
  // (Seats paid for earlier and given up for the renewal count again first, so they are not paid for twice.)
  if (w.sub.seats < w.paid) { await setPeople(env, w.sub, w.paid, { proration_behavior: "none" }, { fetchFn }); await reconcileTeam(env, id, { fetchFn }); w = await team(env, id, "who"); }
  try { await setPeople(env, w.sub, n, { proration_behavior: "always_invoice", payment_behavior: "error_if_incomplete" }, { fetchFn }); }
  catch (e) { if (e instanceof StripeError && e.status === 402) { await settleSeats(env, id, { fetchFn }).catch(() => {}); return { why: "card" }; } throw e; }
  await reconcileTeam(env, id, { fetchFn });
  return { ok: true };
}
/** What adding people costs now and from the next bill, in cents before tax, for the question before it. */
export function seatCost(sub, paid, n, now) {
  const whole = teamCents(n, sub.every) - teamCents(paid, sub.every);
  return { now: Math.round(whole * Math.min(1, Math.max(0, (sub.end - now) / (sub.end - sub.start)))), next: teamCents(n, sub.every), every: sub.every };
}

async function customerOf(env, id, email, o) {
  const w = await team(env, id, "who");
  if (w.customer) return w.customer;
  const c = await stripe(env, "POST", "/customers", { email: email || undefined, name: w.name || undefined, metadata: { team: id } }, { ...o, once: "team-customer-" + id });
  return (await team(env, id, "customer", { id: c.id })).customer;
}
/** A page to pay on: { url } or { why }. `kind`: "team" (`every`: "month" or "year") or "pack" (`uid`: for whom). */
export async function teamCheckout(env, id, { by, kind, every = "month", uid = "", email, app, origin }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn }, P = pricesOf(env), pack = kind === "pack";
  const right = pack ? await priceRight(env, P.pack, PLAN.packCents, "", o) : (await priceRight(env, P["team_" + every], teamCents(TEAM.included, every), every, o)) && (await priceRight(env, P["person_" + every], teamCents(TEAM.included + 1, every) - teamCents(TEAM.included, every), every, o));
  if (!right) return { why: "price" };
  const customer = await customerOf(env, id, email, o);
  await reconcileTeam(env, id, o);
  const t = await team(env, id, "buy", { by, kind, every: pack ? "" : every, uid, until: now + CHECKOUT_MS }, now);
  if (!t.ok) return { why: t.why };
  const meta = { team: id, kind: pack ? "teampack" : "team", n: t.n, ...(pack ? { person: uid } : {}) };
  // (One page to pay on, as an account's: those opened before for the same thing are closed first; one that can't be was just paid.)
  let closed = true;
  for (const s of await all(env, "/checkout/sessions", { customer, status: "open" }, o)) if (s.metadata && s.metadata.kind === meta.kind && (s.metadata.person || "") === (meta.person || "") && s.metadata.n !== String(t.n)) await stripe(env, "POST", "/checkout/sessions/" + s.id + "/expire", {}, o).catch((e) => { if (e.status === 0 || e.status >= 500) throw e; closed = false; });
  if (!closed) { await reconcileTeam(env, id, o); const again = await team(env, id, "buy", { by, kind, every: pack ? "" : every, uid, until: t.until }, now); if (!again.ok) return { why: again.why }; }
  try {
    const more = t.seats - TEAM.included;
    const s = await stripe(env, "POST", "/checkout/sessions", {
      mode: pack ? "payment" : "subscription", customer, client_reference_id: id, metadata: meta,
      line_items: pack ? { 0: { price: P.pack, quantity: 1 } } : { 0: { price: P["team_" + every], quantity: 1 }, ...(more > 0 ? { 1: { price: P["person_" + every], quantity: more } } : {}) },
      expires_at: Math.floor(t.until / 1000),
      success_url: app ? origin + "/plan-done" : origin + "/team/billing?paid=1", cancel_url: app ? origin + "/plan-done?back=1" : origin + "/team/billing",
      ...(pack ? { payment_intent_data: { metadata: meta } } : { subscription_data: { metadata: { team: id, plan: "team" } } }),
      ...payWay(env),
    }, { ...o, once: "team-checkout-" + id + "-" + t.n });
    await team(env, id, "bought", { n: t.n, session: s.id });
    return { url: stripePage(s.url) };
  } catch (e) { if ([400, 402, 404].includes(e.status) && !/^idempotency/.test(e.code)) await team(env, id, "bought", { n: t.n }); throw e; }
}
export async function teamPortal(env, id, { origin }, { fetchFn = fetch } = {}) {
  const { customer } = await team(env, id, "who");
  if (!customer) return { why: "none" };
  const s = await stripe(env, "POST", "/billing_portal/sessions", { customer, return_url: origin + "/team/billing" }, { fetchFn });
  return { url: stripePage(s.url) };
}
/** Not renewed (it runs to its paid end, then it is read only), or renewed after all. */
export async function teamRenew(env, id, on, { fetchFn = fetch } = {}) {
  const { sub } = await team(env, id, "who");
  if (!sub || !["active", "ending", "past_due"].includes(sub.status)) return { why: "none" };
  if (!on && sub.status === "past_due") await stripe(env, "DELETE", "/subscriptions/" + sub.id, null, { fetchFn });
  else await stripe(env, "POST", "/subscriptions/" + sub.id, { cancel_at_period_end: !on }, { fetchFn });
  await reconcileTeam(env, id, { fetchFn });
  return { ok: true };
}
/** The team is being deleted: nobody is charged for it again. Throws when Stripe can't be told, and then nothing is deleted. */
export async function closeTeam(env, id, { fetchFn = fetch } = {}) {
  const { customer } = await team(env, id, "who");
  if (!customer) return;
  const o = { fetchFn };
  for (const s of await all(env, "/checkout/sessions", { customer, status: "open" }, o)) await stripe(env, "POST", "/checkout/sessions/" + s.id + "/expire", {}, o).catch((e) => { if (e.status === 0 || e.status >= 500) throw e; });
  for (const s of await all(env, "/subscriptions", { customer }, o)) if (ALIVE.has(s.status) || s.status === "incomplete" || s.status === "paused") await stripe(env, "DELETE", "/subscriptions/" + s.id, null, o).catch((e) => { if (e.status !== 404) throw e; });
}
/** Stripe's news about a team's customer (plan-stripe.mjs `webhook` hands it over once it is signed): true when it was dealt with before. */
export async function teamNews(env, id, customer, eventId, o) {
  if (!/^[0-9a-f]{12}$/.test(id) || !env.TEAM || (await team(env, id, "who")).customer !== customer) return false;
  if ((await team(env, id, "seen", { id: eventId })).had) return true;
  await reconcileTeam(env, id, o);
  await team(env, id, "seen", { id: eventId, keep: true });
  return false;
}
