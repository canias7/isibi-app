// PAYING FOR A TEAM, WITH STRIPE (2026-12-25), on the parts an account's own plan is paid with (src/plan-stripe.mjs): the same pages, the
// same rule that news is only ever a reason to read the whole truth again, and the same words for it.
//
// ONE BILL A TEAM. The customer and the subscription belong to the team (their `team` mark), not to its Owner's own account, so an
// Owner's Personal plan and the team never mix. The subscription has each kind of seat with how many, the Owner's
// Premium one among them.
//   THE ADMIN DECIDES HOW MANY SEATS THERE ARE (owner, 2026-12-31; `chosen` in team-ledger.mjs), and each bill is for that many, empty ones too
//   more seats              charged at once, for the days left of what is paid; not paid: nothing changes
//   fewer seats             nothing is given back: they are there until the paid month or year ends, and the next bill is for fewer
//   somebody invited        takes an empty seat from then on; joining and leaving change nothing on the bill
//   a seat made Premium     the difference is charged at once, for the days left (an empty Premium one there: nothing)
// WHAT IS PAID FOR UNTIL THEN is written on the subscription itself in the same call that changes it (`paid`, with the start of the
// paid time it is about), so what was charged and what is known of it can never come apart.
import { EVERY, PLAN, pricesOf } from "./plan-config.mjs";
import { KINDS, SOLD, counts, seatCents, teamCents } from "./team-config.mjs";
import { account } from "./plan-ledger.mjs";
import { team } from "./team-ledger.mjs";
import { endsAt, formOf, reline } from "./pay-form.mjs";
import { stripe, StripeError, CHECKOUT_MS, all, billOf, dropBills, dueNow, mailMark, ofPlan, paidFrom, onePage, openPage, payWay, priceRight, shut, stopsAt, stripePage, unpaidNow } from "./plan-stripe.mjs";
import { bankAsks, cardOf, face, givenBack, payOwed, paysOf } from "./plan-billing.mjs";

const ms = (s) => (Number(s) || 0) * 1000, idOf = (x) => (typeof x === "string" ? x : x && x.id ? String(x.id) : "");
const ALIVE = new Set(["active", "trialing", "past_due", "unpaid"]);
/** Those whose rows are the next bill's: a plan that isn't paid just now too, so its next bill is right as well. */
const SETTLES = new Set(["active", "ending", "past_due"]);
const same = (a, b) => KINDS.every((k) => a[k] === b[k]);
const PAID = /^(?:[a-z_]+:\d{1,3},?){1,8}$/, paidOf = (v) => { if (!PAID.test(String(v || ""))) return null; const m = Object.fromEntries(String(v).split(",").map((x) => x.split(":"))); return counts((k) => Number(m[k]) || 0); };
const mark = (sub, n) => ({ paid: KINDS.map((k) => k + ":" + (n[k] || 0)).join(","), paid_from: String(sub.start / 1000) });

/** What the team's customer has at Stripe, read whole: { sub, packs, refundedSub, prices }. `known`, `prices`: what the prices of its rows are called, as an account's own (`truth` in plan-stripe.mjs): an older price goes on for a team that has it. */
export async function teamTruth(env, customer, { fetchFn = fetch, known = {} } = {}) {
  const o = { fetchFn }, P = pricesOf(env);
  const [subs, sessions, charges] = await Promise.all([
    all(env, "/subscriptions", { customer, status: "all", expand: { 0: "data.latest_invoice" } }, o),
    all(env, "/checkout/sessions", { customer, expand: { 0: "data.payment_intent" } }, o),
    all(env, "/charges", { customer }, o),
  ]);
  const fight = new Map();
  await Promise.all(charges.filter((c) => c.disputed).map(async (c) => {
    const ds = await all(env, "/disputes", { charge: c.id }, o);
    fight.set(c.id, ds.some((d) => d.status === "lost") ? "lost" : ds.some((d) => /^(appeal_)?(needs_response|under_review)$/.test(d.status)) ? "open" : "");
  }));
  const back = (c) => (c.refunded === true && c.amount > 0) || fight.get(c.id) === "lost";
  const packs = [], packPays = new Set();
  for (const s of sessions) {
    if (!(s.metadata && s.metadata.kind === "teampack") || s.mode !== "payment") continue;
    const pi = idOf(s.payment_intent);
    if (pi) packPays.add(pi);
    if (s.payment_status !== "paid" || !pi) continue;
    const paid = charges.filter((c) => idOf(c.payment_intent) === pi && c.paid);
    packs.push({ id: pi, session: s.id, uid: String(s.metadata.person || ""), cents: Math.max(1, Math.min(100, Math.floor(Number(s.metadata.count) || 1))) * PLAN.packCents, at: ms(paid[0] ? paid[0].created : s.created), gone: paid.some((c) => back(c) || fight.get(c.id) === "open") });
  }
  const ours = subs.filter((s) => s.metadata && s.metadata.plan === "team" && s.status !== "incomplete" && s.status !== "incomplete_expired").sort((a, b) => b.created - a.created);
  const s = ours.find((x) => ALIVE.has(x.status)) || ours[0] || null;
  if (!s) return { sub: null, packs, refundedSub: "" };
  const NAMES = new Map([...Object.entries(known), ...EVERY.flatMap((e) => KINDS.map((k) => "team_" + k + "_" + e)).filter((n) => P[n]).map((n) => [P[n], n])]), nameOf = (i) => NAMES.get(idOf(i.price)) || "";
  const items = ((s.items && s.items.data) || []).filter(nameOf), one = (n) => items.find((i) => EVERY.some((e) => nameOf(i) === n + "_" + e)), base = items[0] || {};
  const start = ms(base.current_period_start || s.current_period_start), end = ms(base.current_period_end || s.current_period_end);
  const of = (k) => { const i = one("team_" + k); return i ? Number(i.quantity) || 0 : 0; }, id = (n) => (one(n) || {}).id || "";
  const seats = counts(of), m = paidOf(s.metadata.paid), about = ms(s.metadata.paid_from) === start;
  const paid = m && about ? m : seats;
  const mine = charges.filter((c) => c.paid && !packPays.has(idOf(c.payment_intent))); let now = mine.filter((c) => ms(c.created) >= start - 120_000);
  if (now.some(back) && !now.every(back)) now = await paidFrom(env, customer, s.id, start, now, o);
  let status = s.status === "past_due" || s.status === "unpaid" ? "past_due" : ALIVE.has(s.status) ? (s.cancel_at_period_end || s.cancel_at ? "ending" : "active") : "ended", refundedSub = "";
  if (now.length && now.every(back)) { if (ALIVE.has(s.status)) refundedSub = s.id; status = "refunded"; }
  else if (status !== "ended" && mine.some((c) => fight.get(c.id) === "open" && ofPlan(c, s))) status = "disputed";
  return { sub: { id: s.id, status, ...(status === "disputed" && stopsAt(s) ? { stops: true } : {}), ...((await dueNow(env, s, start, o)) ? { coming: true } : {}), every: /_year$/.test(nameOf(base)) ? "year" : "month", start, end: Math.max(end, start + 1), seats, paid, items: Object.fromEntries(KINDS.map((k) => [k, id("team_" + k)])) }, packs, refundedSub, prices: Object.fromEntries(items.map((i) => [idOf(i.price), nameOf(i)])) };
}

/** Every place's own meter made to hold its seat (or one person's). A place nobody sits in holds nothing. */
export async function pushSeats(env, id, uid = "") {
  if (!env.PLAN_ACCOUNT) return;
  const r = await team(env, id, "seats", { uid });
  for (let i = 0; i < r.seats.length; i += 10) await Promise.all(r.seats.slice(i, i + 10).map((s) => account(env, s.place, "seat", { sub: s.sub, full: s.full, part: s.part, gifts: s.gifts, free: r.free && s.on })));
}
/** (A customer deleted at Stripe, its subscriptions with it: nothing can be sold to that one again, and nothing is left to end.) */
const customerGone = (env, customer, o) => stripe(env, "GET", "/customers/" + customer, null, o).then((c) => c.deleted === true, (e) => { if (e.status === 404) return true; throw e; });
/** The team's record made the same as Stripe's truth now, and every seat with it. */
export async function reconcileTeam(env, id, { fetchFn = fetch } = {}) {
  const { seq, customer, prices: known } = await team(env, id, "seq");
  if (!customer) return false;
  const t = await teamTruth(env, customer, { fetchFn, known }).catch(async (e) => { if (e.status === 404 && (await customerGone(env, customer, { fetchFn }))) return { sub: null, packs: [] }; throw e; });
  await team(env, id, "apply", { seq, customer, sub: t.sub, packs: t.packs, prices: t.prices });
  await pushSeats(env, id);
  if (t.refundedSub) await stripe(env, "DELETE", "/subscriptions/" + t.refundedSub, null, { fetchFn }).catch((e) => { if (e.status !== 404) throw e; });
  return true;
}

/**
 * The bill's rows made `n`; `paid`: what is paid for until the end of the paid time, once this is done. (A row nobody needs any more stays, at
 * none, while something is paid for it: what is left of it is known by its row alone, and it would be paid for twice when it is needed again.)
 */
function setRows(env, sub, n, paid, how, o) {
  const P = pricesOf(env), want = n, now = sub.seats, items = [];
  for (const k of KINDS) if (want[k] !== now[k]) items.push(!want[k] && !paid[k] ? { id: sub.items[k], deleted: true } : sub.items[k] ? { id: sub.items[k], quantity: want[k] } : { price: P["team_" + k + "_" + sub.every], quantity: want[k] });
  return stripe(env, "POST", "/subscriptions/" + sub.id, { ...(items.length ? { items } : {}), metadata: mark(sub, paid), ...how }, o);
}
const RUNS = new Set(["active", "ending"]);
/** (One change of a team's seats at a time.) */
async function alone(env, id, fn) {
  if (!(await team(env, id, "lock")).ok) return { why: "busy" };
  try { return await fn(); } finally { await team(env, id, "lock", { off: true }).catch(() => {}); }
}
/** The bill made to renew for the seats chosen. Costs nothing, and gives nothing back. (Asked at every change, and on Stripe's news: one that failed is put right by the next.) */
export async function settleSeats(env, id, { fetchFn = fetch } = {}) {
  const right = (w) => !w.sub || !SETTLES.has(w.sub.status) || !!w.deleted || same(w.want, w.sub.seats);
  // (Another change is being made just now: it may have looked before this one, so this waits for it and looks again.)
  for (let i = 0; i < 10; i++) {
    if (right(await team(env, id, "who"))) return;
    const r = await alone(env, id, async () => {
      // (A renewal whose news hasn't come: what is paid for now would be said of the month before, and lost.)
      await reconcileTeam(env, id, { fetchFn });
      const w = await team(env, id, "who");
      if (right(w)) return;
      await setRows(env, w.sub, w.want, w.paid, { proration_behavior: "none" }, { fetchFn });
      await reconcileTeam(env, id, { fetchFn });
    });
    if (!r || r.why !== "busy") return;
    await new Promise((ok) => setTimeout(ok, 500));
  }
}
/** A payment that didn't go through: refused, or the bank wants to check first that it is them (docs.stripe.com/error-codes). That can't be done for seats here, and with nothing paid nothing is changed. */
const notPaid = (e) => (/requires_action|authentication_required/.test(e.code) ? "bank" : "card");
/**
 * THE SEATS `asked(paid)` SAYS, paid now for the days left of the month or year: { ok } or { why }. The card refused: nothing changes, the
 * next bill neither.
 * (`asked` is given what is paid at that moment, under the lock, so two things asked for together are each paid for once, and one thing
 * said twice is paid for once: it answers null then. Or { why }: not to be done after all.)
 * `most`: the most it may cost, in cents before tax, which is what the person was shown and said yes to. More by now: { why: "pay" }, nothing done.
 */
export async function paySeats(env, id, asked, { fetchFn = fetch, most = Infinity } = {}) {
  const o = { fetchFn }, asIs = () => settleSeats(env, id, o).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
  const r = await alone(env, id, async () => {
    await reconcileTeam(env, id, o);
    let w = await team(env, id, "who");
    if (!w.sub || !RUNS.has(w.sub.status)) return { why: "unpaid" };
    const n = await asked(w.paid);
    if (n && n.why) return n;
    if (!n || same(n, w.paid)) return { ok: true };
    if (costNow(w.sub, w.paid, n, Date.now()) > most) return { why: "pay" };
    // (Seats paid for but not on the next bill are put back on it first, so they are not paid for twice.)
    if (!same(w.sub.seats, w.paid)) { await setRows(env, w.sub, w.paid, w.paid, { proration_behavior: "none" }, o); await reconcileTeam(env, id, o); w = await team(env, id, "who"); }
    try { await setRows(env, w.sub, n, n, { proration_behavior: "always_invoice", payment_behavior: "error_if_incomplete" }, o); }
    catch (e) { if (e instanceof StripeError && e.status === 402) return { why: notPaid(e) }; throw e; }
    await reconcileTeam(env, id, o);
    return { ok: true, bought: true };
  }).catch(async (e) => { await asIs(); throw e; });
  if (r.why === "card" || r.why === "bank") await asIs();
  return r;
}
/** PAID BY THE YEAR from now on: the year starts today, and what is left of the month paid for is taken off its price. `bill`: the year's price that was said yes to, in cents; another one by now: { why: "pay", bill }, nothing done. */
export async function payYearly(env, id, { fetchFn = fetch, bill } = {}) {
  const o = { fetchFn }, P = pricesOf(env);
  return alone(env, id, async () => {
    await reconcileTeam(env, id, o);
    const w = await team(env, id, "who");
    if (!w.sub || w.sub.status !== "active" || w.sub.every === "year") return { why: "none" };
    const want = w.want, items = [], year = teamCents(want, "year");
    // (What is left of the month comes off the price, seats that end with it too: but not once their use is used.)
    if (w.spent) return { why: "spent" };
    if (bill !== undefined && bill !== year) return { why: "pay", bill: year };
    if (!(await pricesRight(env, "year", o, KINDS.filter((k) => want[k])))) return { why: "price" };
    for (const k of KINDS) if (want[k] || w.sub.items[k]) items.push(!want[k] ? { id: w.sub.items[k], deleted: true } : { ...(w.sub.items[k] ? { id: w.sub.items[k] } : {}), price: P["team_" + k + "_year"], quantity: want[k] });
    try { await stripe(env, "POST", "/subscriptions/" + w.sub.id, { items, metadata: { paid: "", paid_from: "" }, billing_cycle_anchor: "now", proration_behavior: "always_invoice", payment_behavior: "error_if_incomplete" }, o); }
    catch (e) { if (e instanceof StripeError && e.status === 402) return { why: notPaid(e) }; throw e; }
    await reconcileTeam(env, id, o);
    return { ok: true };
  });
}
/** What going from the seats paid for to `n` costs now, in cents before tax, for the question before it. */
export const daysLeft = (sub, now) => Math.min(1, Math.max(0, (sub.end - now) / (sub.end - sub.start)));
export const costNow = (sub, paid, n, now) => Math.max(0, Math.round((teamCents(n, sub.every) - teamCents(paid, sub.every)) * daysLeft(sub, now)));

const pricesRight = async (env, every, o, kinds = SOLD) => { const P = pricesOf(env); return (await Promise.all(kinds.map((k) => priceRight(env, P["team_" + k + "_" + every], seatCents(k, every), every, o)))).every(Boolean); };
async function customerOf(env, id, email, o) {
  const w = await team(env, id, "who"), had = w.customer;
  if (had && !(await customerGone(env, had, o))) { await billTo(env, id, email, o); return had; }
  const c = await stripe(env, "POST", "/customers", { email: email || undefined, name: w.name || undefined, metadata: { team: id } }, { ...o, once: "team-customer-" + id + (had ? "-" + had : "") });
  return (await team(env, id, "customer", { id: c.id, was: had, mail: await mailMark(email) })).customer;
}
/** THE BILLS AND RECEIPTS GO TO WHO LOOKS AFTER THE TEAM NOW, at the address they sign in with (none given: the one the team knows them by), as an account's own do (`newMail` in plan-stripe.mjs). Told only when it is another one. */
export async function billTo(env, id, email = "", { fetchFn = fetch } = {}) {
  const w = await team(env, id, "who"), to = String(email || w.ownerMail).trim(), mark = await mailMark(to);
  if (!w.customer || !mark || w.mail === mark) return;
  await stripe(env, "POST", "/customers/" + w.customer, { email: to }, { fetchFn }).catch((e) => { if (e.status !== 400 && e.status !== 404) throw e; });
  await team(env, id, "mail", { customer: w.customer, mark });
}
const linesOf = (env, seats, every) => { const P = pricesOf(env); return KINDS.filter((k) => seats[k] > 0).map((k) => ({ price: P["team_" + k + "_" + every], quantity: seats[k] })); };
/** A page to pay on: { url }, { form } or { why }. `kind`: "team" (`every`: "month" or "year"; `picked`: the seats chosen, none: the smallest) or "pack" (`uid`: for whom). `form`: on our own page (pay-form.mjs). */
export async function teamCheckout(env, id, { by, kind, every = "month", uid = "", cents = 0, email, app, origin, again = false, picked = null, form = false }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn }, P = pricesOf(env), pack = kind === "pack";
  if (!(pack ? await priceRight(env, P.pack, PLAN.packCents, "", o) : await pricesRight(env, every, o))) return { why: "price" };
  const customer = await customerOf(env, id, email, o), ask = (until, n = 0) => team(env, id, "buy", { form, n, picked: pack ? null : picked, by, kind, every: pack ? "" : every, uid, cents: pack ? cents : 0, back: (app ? "app" : "") + (again ? "again" : ""), until }, now);
  await reconcileTeam(env, id, o);
  const t = await ask(now + CHECKOUT_MS);
  if (!t.ok) return { why: t.why };
  const meta = { team: id, kind: pack ? "teampack" : "team", n: t.n, ...(pack ? { person: uid, count: cents / PLAN.packCents } : {}) };
  // (One page to pay on, as an account's: those opened before for the same thing are closed first; one that can't be was just paid.)
  let closed = true;
  for (const s of await all(env, "/checkout/sessions", { customer, status: "open" }, o)) if (s.metadata && s.metadata.kind === meta.kind && (s.metadata.person || "") === (meta.person || "") && s.metadata.n !== String(t.n)) await stripe(env, "POST", "/checkout/sessions/" + s.id + "/expire", {}, o).catch((e) => { if (e.status === 0 || e.status >= 500) throw e; closed = false; });
  if (!closed) { await reconcileTeam(env, id, o); const again = await ask(t.until, form ? t.n : 0); if (!again.ok) return { why: again.why }; if (form && again.n !== t.n) { await team(env, id, "bought", { n: again.n }); return { why: "newer" }; } }
  try {
    const s = await stripe(env, "POST", "/checkout/sessions", {
      mode: pack ? "payment" : "subscription", customer, client_reference_id: id, metadata: meta,
      line_items: pack ? [{ price: P.pack, quantity: cents / PLAN.packCents }] : linesOf(env, t.seats, every),
      expires_at: Math.floor(t.until / 1000),
      ...endsAt(form, app ? origin + "/plan-done" : origin + (pack ? "/team/usage?paid=1" : again ? "/team/billing" : "/team/new?paid=1"), app ? origin + "/plan-done?back=1" : origin + (pack ? "/team/usage" : again ? "/team/billing" : "/plans?for=business")),
      ...(pack ? { payment_intent_data: { metadata: meta } } : { subscription_data: { metadata: { team: id, plan: "team" } } }),
      ...payWay(env),
    }, { ...o, once: "team-checkout-" + id + "-" + t.n });
    const other = await onePage(env, customer, meta, s, o);
    if (other) { await team(env, id, "bought", { n: t.n }); return { why: other }; }
    await team(env, id, "bought", { n: t.n, session: s.id });
    return form ? { form: formOf(env, s, t.until) } : { url: stripePage(s.url) };
  } catch (e) { if ([400, 402, 404].includes(e.status) && !/^idempotency/.test(e.code)) await team(env, id, "bought", { n: t.n }); throw e; }
}
/** The seats, or the month or year, changed on our own page while it is open: { ok } or { why }. `session` counts only when it is the page this team has open now. */
export async function teamRecheckout(env, id, { by, session, every, picked }, { fetchFn = fetch, now = Date.now() } = {}) {
  const o = { fetchFn }, ask = (done) => team(env, id, "retry", { by, session, every, picked, done }, now), t = await ask(false);
  if (!t.ok) return { why: t.why };
  if (!(await pricesRight(env, every, o))) return { why: "price" };
  if (!(await reline(env, session, linesOf(env, picked, every), o))) { await reconcileTeam(env, id, o); const x = await ask(false); return { why: x.ok ? "old" : x.why }; }
  await ask(true);
  return { ok: true };
}
export async function teamPortal(env, id, { origin, app }, { fetchFn = fetch } = {}) {
  const { customer } = await team(env, id, "who");
  if (!customer) return { why: "none" };
  const s = await openPage(env, "bills", { customer, return_url: app ? origin + "/plan-done?back=1" : origin + "/team/billing?card=1" }, { fetchFn });
  return { url: stripePage(s.url) };
}
/** For Billing: the card's last digits, the bills so far, and the packs (bought once: Stripe makes a receipt for one, and no bill). */
export async function teamBills(env, id, { fetchFn = fetch } = {}) {
  const { customer, sub } = await team(env, id, "who"), o = { fetchFn };
  if (!customer) return { card: null, bills: [] };
  const [s, c, inv, sessions, charges] = await Promise.all([
    sub ? stripe(env, "GET", "/subscriptions/" + sub.id, { expand: { 0: "default_payment_method" } }, o).catch(() => null) : null,
    // (A card put in on Stripe's page can be the customer's, and the plan then has none of its own.)
    stripe(env, "GET", "/customers/" + customer, { expand: { 0: "invoice_settings.default_payment_method" } }, o).catch(() => null),
    stripe(env, "GET", "/invoices", { customer, limit: 24, expand: { 0: "data.payments" } }, o).catch(() => ({ data: [] })),
    stripe(env, "GET", "/checkout/sessions", { customer, limit: 100, expand: { 0: "data.payment_intent.latest_charge" } }, o).catch(() => ({ data: [] })),
    stripe(env, "GET", "/charges", { customer, limit: 100 }, o).catch(() => ({ data: [] })),
  ]);
  const card = face((s && s.default_payment_method) || (c && c.invoice_settings && c.invoice_settings.default_payment_method)), back = (list) => { const g = givenBack(list); return g ? { back: g } : {}; }, safe = (u) => { try { return stripePage(u); } catch { return ""; } };
  const bills = (inv.data || []).filter((i) => i.status !== "draft" && i.status !== "void").map((i) => ({ at: ms(i.created), cents: Number(i.total) || 0, paid: i.status === "paid", ...back(paysOf(i, charges.data || [])), ...(i.status === "open" ? { open: true } : {}), url: safe(i.hosted_invoice_url) }));
  const packs = (sessions.data || []).filter((x) => x.mode === "payment" && x.payment_status === "paid" && x.metadata && x.metadata.kind === "teampack").map((x) => { const paid = (x.payment_intent && x.payment_intent.latest_charge) || {}; return { at: ms(paid.created || x.created), cents: Number(x.amount_total) || 0, paid: true, pack: true, ...back([paid]), url: safe(paid.receipt_url) }; });
  const { url: asks } = sub && sub.status === "past_due" ? await bankAsks(env, (inv.data || []).find((i) => i.status === "open" && billOf(i) === sub.id), o).catch(() => ({})) : {};
  return { ...(asks ? { asks } : {}), card: card ? { brand: card.brand, last4: card.last4, ...(card.other ? { other: true } : {}) } : null, bills: [...bills, ...packs].sort((x, y) => y.at - x.at).slice(0, 24) };
}
/** Not renewed (it runs to its paid end, then it is read only), or renewed after all. (Stripe is asked how the plan stands first: news of a payment that failed may be on its way.) */
export async function teamRenew(env, id, on, { fetchFn = fetch } = {}) {
  await reconcileTeam(env, id, { fetchFn });
  const { sub, customer } = await team(env, id, "who");
  if (!sub || !(on ? ["active", "ending", "past_due"] : ["active", "ending", "past_due", "disputed"]).includes(sub.status)) return { why: "none" };
  if (!on && (sub.status === "past_due" || (sub.status === "disputed" && (await unpaidNow(env, sub.id, { fetchFn }))))) { await stripe(env, "DELETE", "/subscriptions/" + sub.id, null, { fetchFn }); await dropBills(env, customer, { fetchFn }).catch((e) => console.log("team bill: " + String(e.message).slice(0, 120))); }
  else await stripe(env, "POST", "/subscriptions/" + sub.id, { cancel_at_period_end: !on }, { fetchFn });
  await reconcileTeam(env, id, { fetchFn });
  return { ok: true };
}
/** The team's pages to pay on that are still open, closed: nobody can pay on them. (Somebody paying on one at this very moment: it throws, and a minute later it is known what they paid for.) */
export async function shutPages(env, id, { fetchFn = fetch } = {}) {
  const { customer } = await team(env, id, "who"), o = { fetchFn };
  if (!customer || (await customerGone(env, customer, o))) return;
  for (const s of await all(env, "/checkout/sessions", { customer, status: "open" }, o)) if ((await shut(env, s.id, o)) === "paying") throw new StripeError(409, "paying");
}
/** The team is being deleted: nobody is charged for it again. Throws when Stripe can't be told, and then nothing is deleted. */
export async function closeTeam(env, id, { fetchFn = fetch } = {}) {
  const { customer } = await team(env, id, "who");
  const o = { fetchFn };
  if (!customer || (await customerGone(env, customer, o))) return;
  await shutPages(env, id, o);
  for (const s of await all(env, "/subscriptions", { customer }, o)) if (ALIVE.has(s.status) || s.status === "incomplete" || s.status === "paused") await stripe(env, "DELETE", "/subscriptions/" + s.id, null, o).catch((e) => { if (e.status !== 404) throw e; });
  await dropBills(env, customer, o);
}
/**
 * ANOTHER CARD PUT IN AT STRIPE: the team's plan is paid with it from now on, and so is a renewal the old one was declined for. Asked when the
 * admin is back from Stripe's page, and on its news. → as `payOwed`
 */
export async function teamCard(env, id, { fetchFn = fetch, chosen = 0 } = {}) {
  const { customer, sub } = await team(env, id, "who"), o = { fetchFn, chosen };
  if (!customer || !sub || sub.status === "ended") return { owed: "" };
  await cardOf(env, customer, sub.id, o);
  if (sub.status !== "past_due") return { owed: "" };
  const r = await payOwed(env, customer, sub.id, o);
  if (r.owed === "paid") { await reconcileTeam(env, id, o); await settleSeats(env, id, o); }
  return r;
}
/** Stripe's news about a team's customer (plan-stripe.mjs `webhook` hands it over once it is signed): true when it was dealt with before. */
export async function teamNews(env, id, customer, eventId, o, type = "") {
  if (!/^[0-9a-f]{12}$/.test(id) || !env.TEAM || (await team(env, id, "who")).customer !== customer) return false;
  if ((await team(env, id, "seen", { id: eventId })).had) return true;
  await reconcileTeam(env, id, o);
  if (type === "customer.subscription.deleted") await dropBills(env, customer, o);
  await settleSeats(env, id, o);
  if (type === "customer.updated") await teamCard(env, id, o);
  await team(env, id, "seen", { id: eventId, keep: true });
  return false;
}
