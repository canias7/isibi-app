// A pretend Stripe for the tests: customers, checkout pages, subscriptions, charges and disputes in memory, answering the same
// addresses in the same shapes (docs.stripe.com/api). `pay(id)` is a person paying on a checkout page. No network, no key.
import { KEYS } from "./plan-fakes.mjs";
const CENTS = { pro: 2000, max: 10000, ultra: 20000, ultramax: 50000 };
export function fakeStripe({ now = () => Date.now() } = {}) {
  const S = { customers: {}, sessions: [], subs: [], charges: [], disputes: [], keys: {}, asked: [], down: false, n: 0, schedules: [], configs: [], confirms: [], pms: {}, invoices: [], bad: new Set(), under: new Set(), moves: new Map(), lose: 0, prices: { price_pack: { id: "price_pack", product: "prod_pack", currency: "usd", unit_amount: 1000, recurring: null } } };
  for (const [p, c] of Object.entries(CENTS)) for (const e of ["month", "year"]) { const x = "price_" + p + "_" + e; S.prices[x] = { id: x, product: "prod_" + p, currency: "usd", unit_amount: e === "year" ? c * 10 : c, recurring: { interval: e, interval_count: 1 } }; }
  const sec = () => Math.floor(now() / 1000), id = (p) => p + "_" + (++S.n), MONTH = 30 * 86400, long = (price) => (price.recurring.interval === "year" ? 365 * 86400 : MONTH);
  const nest = (q) => { const o = {}; for (const [k, v] of q) { const ks = k.replace(/\]/g, "").split("["); let x = o; ks.slice(0, -1).forEach((y) => { x = x[y] = x[y] || {}; }); x[ks.at(-1)] = v; } return o; };
  const no = (status, code) => Response.json({ error: { code, message: "secret detail " + code } }, { status });
  const page = (rows) => ({ object: "list", data: rows, has_more: false });
  const pm = (customer, brand = "visa", last4 = "4242", year = 2030) => { const x = { id: id("pm"), object: "payment_method", type: "card", customer, created: sec() + S.n, card: { brand, last4, exp_month: 4, exp_year: year, fingerprint: "fp_secret_" + last4 } }; S.pms[x.id] = x; return x; };
  const bill = (s, reason, paid, c) => { const i = s.items.data[0], v = { id: id("in"), object: "invoice", customer: s.customer, created: sec(), total: i.price.unit_amount, amount_remaining: paid ? 0 : i.price.unit_amount, attempted: true, status: paid ? "paid" : "open", billing_reason: reason, parent: { type: "subscription_details", subscription_details: { subscription: s.id } }, charge: c && c.id, invoice_pdf: "https://pay.stripe.com/invoice/" + S.n + "/pdf", hosted_invoice_url: "https://invoice.stripe.com/i/" + S.n, status_transitions: { finalized_at: sec() }, lines: { data: [{ amount: i.price.unit_amount, pricing: { price_details: { price: i.price.id } } }] }, pi: c && c.payment_intent }; S.invoices.unshift(v); s.latest_invoice = v.id; s.billed = i.price.id; return v; };
  const billOf = (i) => (i.parent && i.parent.subscription_details ? i.parent.subscription_details.subscription : "");
  const full = (s) => ({ ...s, default_payment_method: S.pms[s.default_payment_method] || null, latest_invoice: S.invoices.find((i) => i.id === s.latest_invoice) || null });
  S.fetch = async (url, init = {}) => {
    const u = new URL(url), path = u.pathname.replace("/v1", ""), m = init.method || "GET", b = nest(new URLSearchParams(m === "POST" ? init.body : u.search));
    S.asked.push({ m, path, b, key: init.headers["idempotency-key"] });
    if (S.down) throw new Error("down");
    if (init.headers.authorization !== "Bearer " + KEYS.STRIPE_SECRET_KEY) return no(401, "bad_key");
    const idem = init.headers["idempotency-key"];
    if (idem && S.keys[idem]) return S.keys[idem].body === init.body ? Response.json(S.keys[idem].out, { status: S.keys[idem].status || 200 }) : no(400, "idempotency_error");
    if (idem && S.under.has(idem)) return no(409, "idempotency_key_in_use");
    if (idem) { S.under.add(idem); await new Promise((ok) => setTimeout(ok, 5)); S.under.delete(idem); }
    const done = (out) => { if (idem) S.keys[idem] = { body: init.body, out: structuredClone(out) }; return Response.json(out); };
    let x;
    // (A deleted customer: its lists are refused, and it says of itself only that it is gone.)
    if (b.customer && S.customers[b.customer] && S.customers[b.customer].deleted) return no(400, "resource_missing");
    if ((x = /^\/prices\/(.+)$/.exec(path))) return S.prices[x[1]] ? Response.json(S.prices[x[1]]) : no(404, "resource_missing");
    if (path === "/customers" && m === "POST") { const c = { id: id("cus"), object: "customer", email: b.email, metadata: b.metadata || {} }; S.customers[c.id] = c; return done(c); }
    if ((x = /^\/customers\/(\w+)\/balance_transactions$/.exec(path)) && m === "POST") { const c = S.customers[x[1]]; if (!c) return no(404, "resource_missing"); c.left = (c.left || 0) + Number(b.amount); return done({ id: id("cbtxn") }); }
    if ((x = /^\/customers\/(\w+)\/balance_transactions$/.exec(path))) { const c = S.customers[x[1]]; return c ? Response.json(page(c.left ? [{ id: "cbtxn_sum", amount: c.left, currency: "usd" }] : [])) : no(404, "resource_missing"); }
    if (S.no && S.no.test(path)) return no(500, "api_error");
    if ((x = /^\/customers\/(\w+)\/payment_methods$/.exec(path))) return S.customers[x[1]] ? Response.json(page(Object.values(S.pms).filter((p) => p.customer === x[1] && p.type === b.type))) : no(404, "resource_missing");
    if ((x = /^\/payment_methods\/(\w+)\/detach$/.exec(path)) && m === "POST") { const p = S.pms[x[1]]; if (!p || !p.customer) return no(400, "not_attached"); p.customer = null; return Response.json(p); }
    if (path === "/invoices") { const has = S.invoices.filter((i) => (!b.customer || i.customer === b.customer) && (!b.subscription || billOf(i) === b.subscription) && (!b.status || i.status === b.status) && !(b.created && i.created < Number(b.created.gte))).map((i) => (b.expand && b.expand[0] === "data.payments" ? { ...i, payments: { object: "list", data: i.pi ? [{ object: "invoice_payment", status: "paid", payment: { type: "payment_intent", payment_intent: i.pi } }] : [] } } : i)), from = b.starting_after ? has.findIndex((i) => i.id === b.starting_after) + 1 : 0, most = Number(b.limit) || 10; return Response.json({ ...page(has.slice(from, from + most)), has_more: has.length > from + most }); }
    // (A bill nobody has to pay any more. The last one a plan waited for: the plan counts as paid, docs.stripe.com/billing/subscriptions/overview.)
    if (path === "/invoice_payments") { const i = S.invoices.find((y) => y.id === b.invoice); return i ? Response.json(page(i.status === "open" ? [{ object: "invoice_payment", invoice: i.id, status: "open", payment: { type: "payment_intent", payment_intent: { id: "pi_open", status: i.asks ? "requires_action" : "requires_payment_method" } } }].filter(() => !b.status || b.status === "open") : [])) : no(404, "resource_missing"); }
    if ((x = /^\/invoices\/(\w+)\/void$/.exec(path)) && m === "POST") { const i = S.invoices.find((y) => y.id === x[1]), s = i && S.subs.find((y) => y.id === billOf(i)); if (!i) return no(404, "resource_missing"); if (i.status !== "open" && i.status !== "uncollectible") return no(400, "invoice_not_open"); i.status = "void"; if (s && s.latest_invoice === i.id) delete s.pending_update; if (s && s.latest_invoice === i.id && s.status === "past_due") s.status = "active"; return Response.json(i); }
    if ((x = /^\/invoices\/(\w+)$/.exec(path))) { const i = S.invoices.find((y) => y.id === x[1]); return i ? Response.json(i) : no(404, "resource_missing"); }
    if ((x = /^\/invoices\/(\w+)\/pay$/.exec(path)) && m === "POST") {
      const i = S.invoices.find((y) => y.id === x[1]), p = S.pms[b.payment_method], keep = (status, out) => { S.keys[idem] = { body: init.body, out: structuredClone(out), status }; if (S.lose) { S.lose--; throw new Error("cut off"); } return Response.json(out, { status }); };
      if (!i || i.status !== "open") return no(400, "invoice_already_paid"); if (!p || p.customer !== i.customer) return no(400, "payment_method_not_theirs"); if (S.asManaged) return no(400, "managed");
      if (S.bad.has(p.id)) return keep(402, { error: { code: "card_declined" } }); if (S.asks === p.id) return keep(402, { error: { code: "subscription_payment_intent_requires_action" } });
      const s = S.subs.find((y) => y.id === billOf(i)); Object.assign(i, { status: "paid", amount_remaining: 0 }); if (s.status !== "canceled") s.status = "active"; const c = charge(i.customer, i.total, id("pi")); c.pm = p.id; i.pi = c.payment_intent; return keep(200, i);
    }
    if ((x = /^\/customers\/(\w+)$/.exec(path)) && b.expand && S.customers[x[1]]) { const c = S.customers[x[1]]; return Response.json({ ...c, invoice_settings: { default_payment_method: S.pms[c.theirs] || null } }); }
    if ((x = /^\/customers\/(\w+)$/.exec(path)) && m === "POST") { const c = S.customers[x[1]]; if (!c || c.deleted) return no(404, "resource_missing"); if (b.email) c.email = b.email; return Response.json(c); }
    if ((x = /^\/customers\/(.+)$/.exec(path))) return S.customers[x[1]] ? Response.json(S.customers[x[1]]) : no(404, "resource_missing");
    if (path === "/checkout/sessions" && m === "POST") { if (b.ui_mode === "form" ? !b.return_url || b.success_url || b.cancel_url : b.return_url || !b.success_url) return no(400, "parameter_invalid"); const s = { id: id("cs"), object: "checkout.session", mode: b.mode, customer: b.customer, metadata: b.metadata, status: "open", payment_status: "unpaid", payment_intent: null, created: sec(), expires_at: Number(b.expires_at), price: b.line_items && b.line_items[0].price, sub_meta: b.subscription_data && b.subscription_data.metadata, asked: b }; if (b.ui_mode === "form") { s.ui_mode = "form"; s.url = null; s.client_secret = s.id + "_secret_x"; } else s.url = "https://checkout.stripe.com/c/" + s.id; S.sessions.push(s); return done(s); }
    if (path === "/checkout/sessions") return Response.json(page(S.sessions.filter((s) => s.customer === b.customer && (!b.status || s.status === b.status)).map((s) => ({ ...s, payment_intent: s.payment_intent ? { id: s.payment_intent, latest_charge: S.charges.find((c) => c.payment_intent === s.payment_intent) || null } : null }))));
    if ((x = /^\/checkout\/sessions\/(\w+)\/expire$/.exec(path))) { const s = S.sessions.find((y) => y.id === x[1]); if (s.status !== "open" || s.paying) return no(400, "resource_not_open"); s.status = "expired"; return Response.json(s); }
    if ((x = /^\/checkout\/sessions\/(\w+)$/.exec(path)) && m === "POST") { const s = S.sessions.find((y) => y.id === x[1]); if (S.slow) await S.slow(); if (!s) return no(404, "resource_missing"); if (s.status !== "open" || s.expires_at < sec()) return no(400, "checkout_session_not_open"); if (b.line_items) { s.asked = { ...s.asked, line_items: b.line_items }; s.price = b.line_items[0].price; } return Response.json(s); }
    if ((x = /^\/checkout\/sessions\/(\w+)$/.exec(path)) && m === "GET") { const s = S.sessions.find((y) => y.id === x[1]); return s ? Response.json(s) : no(404, "resource_missing"); }
    if (path === "/subscriptions") return Response.json(page(S.subs.filter((s) => s.customer === b.customer).map((s) => ({ ...s, schedule: (b.expand && S.schedules.find((c) => c.id === s.schedule)) || s.schedule, latest_invoice: (/latest_invoice/.test(JSON.stringify(b.expand || "")) && S.invoices.find((i) => i.id === s.latest_invoice)) || s.latest_invoice }))));
    if ((x = /^\/subscriptions\/(\w+)$/.exec(path))) { const s = S.subs.find((y) => y.id === x[1]); if (!s) return no(404, "resource_missing"); if (m !== "GET" && s.schedule && !(m === "POST" && b.default_payment_method && b.cancel_at_period_end === undefined)) return no(400, "managed_by_schedule"); if (m === "DELETE") { if (s.status === "canceled") return no(404, "resource_missing"); s.status = "canceled"; if (new URL(url).searchParams.get("prorate") === "true") { const i = s.items.data[0]; const k = S.customers[s.customer], n = Math.round(i.price.unit_amount * (i.current_period_end - sec()) / (i.current_period_end - i.current_period_start)); S.credit = (S.credit || 0) + n; k.left = (k.left || 0) - n; } } else if (m === "POST") { if (b.items) { const i = s.items.data[0], price = S.prices[b.items[0].price]; if (b.items[0].id !== i.id || !price || b.proration_behavior !== "none" || price.recurring.interval !== i.price.recurring.interval) return no(400, "only_the_same_time_and_nothing_charged"); dropMove(s); i.price = price; } else if (b.default_payment_method) s.default_payment_method = b.default_payment_method; else s.cancel_at_period_end = b.cancel_at_period_end === "true"; } return Response.json(b.expand ? full(s) : s); }
    if (path === "/charges") return Response.json(page(S.charges.filter((c) => c.customer === b.customer)));
    if ((x = /^\/charges\/(\w+)$/.exec(path))) return Response.json(S.charges.find((c) => c.id === x[1]));
    if (path === "/disputes") return Response.json(page(S.disputes.filter((d) => d.charge === b.charge)));
    if (path === "/subscription_schedules" && m === "POST") {
      const s = S.subs.find((y) => y.id === b.from_subscription); if (s.schedule || s.cancel_at_period_end || s.pending_update) return no(400, "already"); const i = s.items.data[0];
      const c = { id: id("sub_sched"), status: "active", sub: s.id, end_behavior: "release", phases: [{ items: [{ price: i.price.id }], start_date: i.current_period_start, end_date: i.current_period_end }] }; s.schedule = c.id; S.schedules.push(c); return done(c);
    }
    if ((x = /^\/subscription_schedules\/(\w+?)(\/release)?$/.exec(path)) && m === "POST") {
      const c = S.schedules.find((y) => y.id === x[1]), s = c && S.subs.find((y) => y.id === c.sub); if (!c) return no(404, "resource_missing"); if (c.status !== "active") return no(400, "not_active");
      if (x[2]) { c.status = "released"; s.schedule = null; return Response.json(c); }
      const now = c.phases[0], [a, z] = [b.phases[0], b.phases[1]]; if (Number(a.start_date) !== now.start_date || Number(a.end_date) !== now.end_date || !S.prices[a.items[0].price] || !S.prices[z.items[0].price]) return no(400, "phase");
      // (The running part put on another price: the subscription is too, and nothing is charged when that was said.)
      if (a.items[0].price !== now.items[0].price) { if (b.proration_behavior !== "none") return no(400, "would_charge"); now.items = [{ price: a.items[0].price }]; s.items.data[0].price = S.prices[a.items[0].price]; }
      Object.assign(c, { end_behavior: b.end_behavior, phases: [now, { items: [{ price: z.items[0].price }], start_date: now.end_date, end_date: now.end_date + long(S.prices[z.items[0].price]) }] }); return Response.json(c);
    }
    if (path === "/billing_portal/configurations") { if (m === "GET") return Response.json(page(S.configs)); const c = { id: id("bpc"), active: true, metadata: b.metadata, features: b.features }; S.configs.push(c); return done(c); }
    if (path === "/billing_portal/sessions") {
      const c = S.configs.find((y) => y.id === b.configuration), f = b.flow_data && b.flow_data.subscription_update_confirm; if (!c) return no(400, "configuration");
      if (b.flow_data && b.flow_data.type === "payment_method_update") { const p = { url: "https://billing.stripe.com/p/" + id("bps"), customer: b.customer, asked: b }; S.confirms.push(p); return Response.json({ url: p.url }); }
      if (!f) return Response.json({ url: "https://billing.stripe.com/p/x" });
      const s = S.subs.find((y) => y.id === f.subscription); if (c.features.subscription_update.enabled !== "true" || s.schedule || s.cancel_at_period_end || s.items.data[0].id !== f.items[0].id) return no(400, "flow");
      const p = { url: "https://billing.stripe.com/p/" + id("bps"), sub: s, price: f.items[0].price, asked: b }; S.confirms.push(p); return Response.json({ url: p.url });
    }
    return no(404, "no_such_address");
  };
  const charge = (customer, amount, pi, metadata = {}) => { const c = { id: id("ch"), object: "charge", customer, amount, paid: true, refunded: false, disputed: false, payment_intent: pi, metadata, created: sec(), receipt_url: "https://pay.stripe.com/receipts/" + S.n }; S.charges.push(c); return c; };
  /** A customer deleted at Stripe, its plan with it. */
  S.gone = (cus) => { S.customers[cus] = { id: cus, object: "customer", deleted: true }; for (const s of S.subs) if (s.customer === cus) s.status = "canceled"; };
  /** The person pays on a page; false when it can no longer be paid on. */
  S.pay = (sid) => {
    const s = S.sessions.find((x) => x.id === sid || x.url === sid);
    if (!s || s.status !== "open" || s.expires_at < sec()) return false;
    Object.assign(s, { status: "complete", payment_status: "paid", paying: false });
    if (s.mode === "payment") { s.payment_intent = id("pi"); s.amount_total = 1000; return charge(s.customer, 1000, s.payment_intent, s.metadata); }
    if (s.mode === "setup") { s.payment_status = "no_payment_required"; s.setup_intent = { id: id("seti"), payment_method: pm(s.customer, "mastercard", "5454").id }; return S.pms[s.setup_intent.payment_method]; }
    const price = S.prices[s.price];
    S.subs.push({ default_payment_method: pm(s.customer).id, id: id("sub"), object: "subscription", customer: s.customer, status: "active", cancel_at_period_end: false, schedule: null, metadata: s.sub_meta, created: sec(), items: { data: [{ id: id("si"), price, current_period_start: sec(), current_period_end: sec() + long(price) }] } });
    const c = charge(s.customer, price.unit_amount, id("pi")); bill(S.subs.at(-1), "subscription_create", true, c); return c;
  };
  /** Another card typed on the page to change it: the customer's, newer than the plan's own. */
  S.newCard = (url, brand = "amex", last4 = "0005") => { const p = pm(S.confirms.find((x) => x.url === url).customer, brand, last4); S.customers[p.customer].theirs = p.id; return p; };
  /**
   * The person confirms a change on Stripe's page: the difference is charged, or their card is refused: nothing changes and the move waits (below). → cents charged. What is taken off is what was BILLED
   * last for the days left, whatever the price is now and whether that money was given back (docs.stripe.com/billing/subscriptions/billing-mode/compare). `S.keeps`: a move to the year keeps the day the period began.
   */
  S.confirm = (url, ok = true) => {
    const c = S.confirms.find((x) => x.url === url), i = c.sub.items.data[0], price = S.prices[c.price]; dropMove(c.sub);
    const left = (i.current_period_end - sec()) / (i.current_period_end - i.current_period_start), same = price.recurring.interval === i.price.recurring.interval, had = S.prices[c.sub.billed], off = had.unit_amount * left, due = Math.round((same ? price.unit_amount * left : price.unit_amount) - off);
    const made = () => { i.price = price; c.sub.billed = price.id; if (!same) { if (!S.keeps) i.current_period_start = sec(); i.current_period_end = i.current_period_start + long(price); } }, was = c.sub.billed;
    // (Its page was still open when a smaller plan or the end was chosen elsewhere: what is paid for here takes those back. Seen so on the test site, 2026-12-31.)
    // (Refused there: the end that was chosen stays, a smaller plan that waited is taken back all the same. Seen so too.)
    if (ok) { made(); c.sub.cancel_at_period_end = false; } const w = S.schedules.find((x) => x.id === c.sub.schedule); if (w) { w.status = "released"; c.sub.schedule = null; }
    const v = bill(c.sub, "subscription_update", ok, ok && due > 0 ? charge(c.sub.customer, due, id("pi")) : null), line = (amount, x) => ({ amount, pricing: { price_details: { price: x.id } }, parent: { type: "subscription_item_details", subscription_item_details: { subscription: c.sub.id, proration: true } } });
    v.total = Math.max(0, due); v.lines.data = [line(-Math.round(off), had), line(due + Math.round(off), price)]; if (ok) return due;
    c.sub.billed = was; v.amount_remaining = v.total; c.sub.pending_update = { expires_at: Math.min(sec() + 23 * 3600, i.current_period_end), subscription_items: [{ id: i.id, price }] }; S.moves.set(v.id, made); return 0;
  };
  /**
   * A MOVE THAT WAS NOT PAID FOR (docs.stripe.com/billing/subscriptions/pending-updates, seen so on the test site 2026-12-31): the plan stays as it is and the move waits on it
   * (`pending_update`) with an open bill, the plan's latest one. Paid on its own page (`payBill`), the move is made. Taken back when that bill is voided, at another move, or after 23 hours (`late`).
   */
  const dropMove = (s) => { if (!s.pending_update) return; delete s.pending_update; const v = S.invoices.find((x) => x.id === s.latest_invoice); if (v && v.status === "open") v.status = "void"; };
  S.payBill = (vid) => { const v = S.invoices.find((x) => x.id === vid), s = v && S.subs.find((x) => x.id === billOf(v)); if (!v || v.status !== "open") return false; Object.assign(v, { status: "paid", amount_remaining: 0 }); const c = charge(v.customer, v.total, id("pi")); v.pi = c.payment_intent; if (S.moves.has(vid)) { S.moves.get(vid)(); delete s.pending_update; } return c; };
  S.late = () => { for (const s of S.subs) if (s.pending_update && s.pending_update.expires_at <= sec()) dropMove(s); };
  /** The next month or year: paid, or the card refused; a change that waited for it is made. */
  S.renew = (ok = true) => {
    const s = S.subs.at(-1), i = s.items.data[0], c = S.schedules.find((x) => x.id === s.schedule);
    if (c && c.phases[1]) { i.price = S.prices[c.phases[1].items[0].price]; c.status = "released"; s.schedule = null; }
    dropMove(s); i.current_period_start = i.current_period_end; i.current_period_end += long(i.price); s.status = ok ? "active" : "past_due"; bill(s, "subscription_cycle", ok, ok ? charge(s.customer, i.price.unit_amount, id("pi")) : null);
  };
  S.fight = (c, status) => { c.disputed = true; const d = S.disputes.find((x) => x.charge === c.id); if (d) d.status = status; else S.disputes.push({ id: id("dp"), charge: c.id, status }); };
  /** The news Stripe would send, signed. */
  S.news = async (object, { type = "x", was, made, eid = id("evt"), secret = KEYS.STRIPE_WEBHOOK_SECRET, at = now() } = {}) => {
    const body = JSON.stringify({ id: eid, type, created: made || Math.floor(at / 1000), data: { object, ...(was ? { previous_attributes: was } : {}) } }), t = Math.floor(at / 1000);
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const v = [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t + "." + body)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    return new Request("https://coder.gofarther.dev/api/coder/plan/webhook", { method: "POST", body, headers: { "stripe-signature": "t=" + t + ",v1=" + v } });
  };
  return S;
}
