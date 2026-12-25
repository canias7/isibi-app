// A pretend Stripe for the tests: customers, checkout pages, subscriptions, charges and disputes in memory, answering the same
// addresses in the same shapes (docs.stripe.com/api). `pay(id)` is a person paying on a checkout page. No network, no key.
import { KEYS } from "./plan-fakes.mjs";
export function fakeStripe({ now = () => Date.now() } = {}) {
  const S = { customers: {}, sessions: [], subs: [], charges: [], disputes: [], keys: {}, asked: [], down: false, n: 0, prices: { price_ind: { id: "price_ind", currency: "usd", unit_amount: 2000, recurring: { interval: "month", interval_count: 1 } }, price_pack: { id: "price_pack", currency: "usd", unit_amount: 1000, recurring: null } } };
  const sec = () => Math.floor(now() / 1000), id = (p) => p + "_" + (++S.n), MONTH = 30 * 86400;
  const nest = (q) => { const o = {}; for (const [k, v] of q) { const ks = k.replace(/\]/g, "").split("["); let x = o; ks.slice(0, -1).forEach((y) => { x = x[y] = x[y] || {}; }); x[ks.at(-1)] = v; } return o; };
  const no = (status, code) => Response.json({ error: { code, message: "secret detail " + code } }, { status });
  const page = (rows) => ({ object: "list", data: rows, has_more: false });
  S.fetch = async (url, init = {}) => {
    const u = new URL(url), path = u.pathname.replace("/v1", ""), m = init.method || "GET", b = nest(new URLSearchParams(m === "POST" ? init.body : u.search));
    S.asked.push({ m, path, b, key: init.headers["idempotency-key"] });
    if (S.down) throw new Error("down");
    if (init.headers.authorization !== "Bearer " + KEYS.STRIPE_SECRET_KEY) return no(401, "bad_key");
    const idem = init.headers["idempotency-key"];
    if (idem && S.keys[idem]) return S.keys[idem].body === init.body ? Response.json(S.keys[idem].out) : no(400, "idempotency_error");
    const done = (out) => { if (idem) S.keys[idem] = { body: init.body, out: structuredClone(out) }; return Response.json(out); };
    let x;
    if ((x = /^\/prices\/(.+)$/.exec(path))) return S.prices[x[1]] ? Response.json(S.prices[x[1]]) : no(404, "resource_missing");
    if (path === "/customers" && m === "POST") { const c = { id: id("cus"), object: "customer", email: b.email, metadata: b.metadata || {} }; S.customers[c.id] = c; return done(c); }
    if ((x = /^\/customers\/(.+)$/.exec(path))) return S.customers[x[1]] ? Response.json(S.customers[x[1]]) : no(404, "resource_missing");
    if (path === "/checkout/sessions" && m === "POST") { const s = { id: id("cs"), object: "checkout.session", mode: b.mode, customer: b.customer, metadata: b.metadata, status: "open", payment_status: "unpaid", payment_intent: null, created: sec(), expires_at: Number(b.expires_at), sub_meta: b.subscription_data && b.subscription_data.metadata, asked: b }; s.url = "https://checkout.stripe.com/c/" + s.id; S.sessions.push(s); return done(s); }
    if (path === "/checkout/sessions") return Response.json(page(S.sessions.filter((s) => s.customer === b.customer && (!b.status || s.status === b.status)).map((s) => ({ ...s, payment_intent: s.payment_intent ? { id: s.payment_intent } : null }))));
    if ((x = /^\/checkout\/sessions\/(\w+)\/expire$/.exec(path))) { const s = S.sessions.find((y) => y.id === x[1]); if (s.status !== "open") return no(400, "resource_not_open"); s.status = "expired"; return Response.json(s); }
    if (path === "/subscriptions") return Response.json(page(S.subs.filter((s) => s.customer === b.customer)));
    if ((x = /^\/subscriptions\/(\w+)$/.exec(path))) { const s = S.subs.find((y) => y.id === x[1]); if (!s) return no(404, "resource_missing"); if (m === "DELETE") { if (s.status === "canceled") return no(404, "resource_missing"); s.status = "canceled"; } else if (m === "POST") s.cancel_at_period_end = b.cancel_at_period_end === "true"; return Response.json(s); }
    if (path === "/charges") return Response.json(page(S.charges.filter((c) => c.customer === b.customer)));
    if ((x = /^\/charges\/(\w+)$/.exec(path))) return Response.json(S.charges.find((c) => c.id === x[1]));
    if (path === "/disputes") return Response.json(page(S.disputes.filter((d) => d.charge === b.charge)));
    if (path === "/billing_portal/sessions") return Response.json({ url: "https://billing.stripe.com/p/x" });
    return no(404, "no_such_address");
  };
  const charge = (customer, amount, pi, metadata = {}) => { const c = { id: id("ch"), object: "charge", customer, amount, paid: true, refunded: false, disputed: false, payment_intent: pi, metadata, created: sec() }; S.charges.push(c); return c; };
  /** The person pays on a page; false when it can no longer be paid on. */
  S.pay = (sid) => {
    const s = S.sessions.find((x) => x.id === sid || x.url === sid);
    if (!s || s.status !== "open" || s.expires_at < sec()) return false;
    Object.assign(s, { status: "complete", payment_status: "paid" });
    if (s.mode === "payment") { s.payment_intent = id("pi"); return charge(s.customer, 1000, s.payment_intent, s.metadata); }
    S.subs.push({ id: id("sub"), object: "subscription", customer: s.customer, status: "active", cancel_at_period_end: false, metadata: s.sub_meta, created: sec(), items: { data: [{ price: { id: "price_ind" }, current_period_start: sec(), current_period_end: sec() + MONTH }] } });
    return charge(s.customer, 2000, id("pi"));
  };
  /** The next month: paid, or the card refused. */
  S.renew = (ok = true) => { const s = S.subs.at(-1), i = s.items.data[0]; i.current_period_start = i.current_period_end; i.current_period_end += MONTH; s.status = ok ? "active" : "past_due"; if (ok) charge(s.customer, 2000, id("pi")); };
  S.fight = (c, status) => { c.disputed = true; const d = S.disputes.find((x) => x.charge === c.id); if (d) d.status = status; else S.disputes.push({ id: id("dp"), charge: c.id, status }); };
  /** The news Stripe would send, signed. */
  S.news = async (object, { type = "x", eid = id("evt"), secret = KEYS.STRIPE_WEBHOOK_SECRET, at = now() } = {}) => {
    const body = JSON.stringify({ id: eid, type, data: { object } }), t = Math.floor(at / 1000);
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const v = [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t + "." + body)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    return new Request("https://coder.gofarther.dev/api/coder/plan/webhook", { method: "POST", body, headers: { "stripe-signature": "t=" + t + ",v1=" + v } });
  };
  return S;
}
