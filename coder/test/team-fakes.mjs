// Fakes for the teams' tests: people signed in with the real proof, the real Worker answering, a bucket and Durable Objects in memory,
// and a pretend Stripe that charges by the day. No network, no key, no AI call.
import worker from "../worker.js";
import { proofFor } from "../src/coder-auth.mjs";
import { Team } from "../src/team-ledger.mjs";
import { PlanAccount } from "../src/plan-ledger.mjs";
import { PLANS, EVERY, priceOf, priceFor, TEAM, PLAN } from "../src/plan-config.mjs";

const space = (Klass) => {
  const all = new Map();
  const ns = { fail: false, all, idFromName: (n) => n, of: (n) => all.get(n) && all.get(n).kept.get("s"),
    get(n) {
      if (!all.has(n)) { const kept = new Map(); all.set(n, { kept, it: new Klass({ storage: { get: async (k) => structuredClone(kept.get(k)), put: async (k, v) => { kept.set(k, structuredClone(v)); }, deleteAll: async () => { kept.clear(); } } }) }); }
      return { fetch: async (url, init) => { if (ns.fail) throw new Error("unreachable"); return all.get(n).it.fetch(new Request(url, init)); } };
    } };
  return ns;
};
/** A bucket with versions, so two writers are told apart as R2 tells them. */
export function bucket() {
  const m = new Map(); let v = 0;
  const bytes = async (x) => (typeof x === "string" ? new TextEncoder().encode(x) : x instanceof Uint8Array ? x : new Uint8Array(await new Response(x).arrayBuffer()));
  const out = (k, o) => ({ key: k, httpEtag: '"' + o.v + '"', etag: String(o.v), size: o.b.length, uploaded: new Date(o.at), customMetadata: o.custom || {}, httpMetadata: o.http || {}, body: new Response(o.b).body, text: async () => new TextDecoder().decode(o.b), json: async () => JSON.parse(new TextDecoder().decode(o.b)), arrayBuffer: async () => o.b.slice().buffer });
  return {
    m, json: (k) => (m.has(k) ? JSON.parse(new TextDecoder().decode(m.get(k).b)) : undefined), keys: (p = "") => [...m.keys()].filter((k) => k.startsWith(p)),
    async get(k, { range } = {}) { const x = m.get(k); return x ? out(k, range ? { ...x, b: x.b.slice(range.offset || 0, range.length === undefined ? undefined : (range.offset || 0) + range.length) } : x) : null; }, async head(k) { return m.has(k) ? out(k, m.get(k)) : null; },
    async put(k, x, o = {}) {
      const b = await bytes(x), c = o.onlyIf instanceof Headers ? o.onlyIf : null, had = m.get(k); // (looked at as it is written: two at one moment)
      if (c && ((c.get("if-match") && (!had || c.get("if-match") !== '"' + had.v + '"')) || (c.get("if-none-match") && had))) return null;
      m.set(k, { b, v: ++v, at: Date.now(), custom: o.customMetadata, http: o.httpMetadata }); return out(k, m.get(k));
    },
    async delete(k) { for (const x of Array.isArray(k) ? k : [k]) m.delete(x); },
    async list({ prefix = "", cursor, startAfter = "", limit = 1000 } = {}) { const all = [...m.keys()].filter((k) => k.startsWith(prefix) && k > startAfter).sort(), from = Number(cursor) || 0, page = all.slice(from, from + limit), next = from + page.length; return { objects: page.map((k) => out(k, m.get(k))), delimitedPrefixes: [], truncated: next < all.length, ...(next < all.length ? { cursor: String(next) } : {}) }; },
  };
}

const DAY = 86400;
/** Every price by its name in STRIPE_PRICES. */
export const PRICES = Object.fromEntries([...PLANS.flatMap((p) => EVERY.map((e) => [p.id + "_" + e, priceOf(p.id, e)])), ["pack", PLAN.packCents], ...EVERY.flatMap((e) => TEAM.seats.map((x) => ["team_" + x.id + "_" + e, priceFor(x.cents, e)]))]);
export const PRICE_LINE = Object.keys(PRICES).map((k) => k + "=price_" + k).join(",");

export function stripe({ now = () => Date.now() } = {}) {
  const S = { customers: {}, sessions: [], subs: [], charges: [], invoices: [], disputes: [], keys: {}, asked: [], n: 0, refuse: false, down: false };
  const sec = () => Math.floor(now() / 1000), id = (p) => p + "_" + (++S.n), cents = (p) => PRICES[p.replace("price_", "")];
  const nest = (q) => { const o = {}; for (const [k, v] of q) { const ks = k.replace(/\]/g, "").split("["); let x = o; ks.slice(0, -1).forEach((y) => { x = x[y] = x[y] || {}; }); x[ks.at(-1)] = v; } return o; };
  const no = (status, code) => Response.json({ error: { code } }, { status }), page = (rows) => ({ object: "list", data: rows, has_more: false });
  const length = (e) => (e === "year" ? 365 : 30) * DAY, everyOf = (p) => (/_year$/.test(p) ? "year" : "month");
  const item = (price, quantity) => ({ id: id("si"), price: { id: price, recurring: { interval: everyOf(price) } }, quantity: Number(quantity) });
  // (`billed`: what each row was last charged for. Stripe gives back, in a change paid at once, the days left of THAT, not of what the row
  // says now ("flexible billing", what its API gives since 2025-09): a row taken away and put on again without being charged gives nothing back.)
  const billed = new Map(), worthOf = (i) => cents(i.price.id) * i.quantity, allBilled = (s) => { for (const i of s.items.data) billed.set(i.id, worthOf(i)); };
  const worth = (s) => s.items.data.reduce((a, i) => a + cents(i.price.id) * i.quantity, 0);
  const invoice = (customer, amount, status = "paid", pay = "") => { const own = S.subs.filter((s) => s.customer === customer).at(-1), i = { id: id("in"), object: "invoice", customer, created: sec(), total: amount, amount_remaining: status === "paid" ? 0 : amount, attempted: true, billing_reason: "subscription_cycle", status, parent: { subscription_details: { subscription: own ? own.id : null } }, payments: { data: pay ? [{ payment: { type: "payment_intent", payment_intent: pay } }] : [] }, hosted_invoice_url: "https://invoice.stripe.com/i/" + S.n }; S.invoices.push(i); return i; };
  // (`bill: false`: something bought once. Stripe makes no invoice for it, only a receipt.)
  const charge = (customer, amount, { bill = true, ...extra } = {}) => { const c = { id: id("ch"), object: "charge", customer, amount, paid: true, refunded: false, disputed: false, payment_intent: id("pi"), metadata: {}, created: sec(), receipt_url: "https://pay.stripe.com/receipts/" + S.n, ...extra }; S.charges.push(c); if (bill) invoice(customer, amount, "paid", c.payment_intent); return c; };
  const period = (s, start, end) => { for (const i of s.items.data) { i.current_period_start = start; i.current_period_end = end; } s.p = { start, end }; };
  S.fetch = async (url, init = {}) => {
    const u = new URL(url), path = u.pathname.replace("/v1", ""), m = init.method || "GET", b = nest(new URLSearchParams(m === "POST" ? init.body || "" : u.search));
    S.asked.push({ m, path, b });
    if (S.down) throw new Error("down");
    const idem = init.headers["idempotency-key"];
    if (idem && S.keys[idem]) return S.keys[idem].body === init.body ? Response.json(S.keys[idem].out) : no(400, "idempotency_error");
    const done = (out) => { if (idem) S.keys[idem] = { body: init.body, out: structuredClone(out) }; return Response.json(out); };
    let x;
    if ((x = /^\/prices\/price_(.+)$/.exec(path))) return PRICES[x[1]] ? Response.json({ id: "price_" + x[1], product: "prod_" + x[1], currency: "usd", unit_amount: PRICES[x[1]], recurring: x[1] === "pack" ? null : { interval: everyOf(x[1]), interval_count: 1 } }) : no(404, "resource_missing");
    if (path === "/customers" && m === "POST") { const c = { id: id("cus"), object: "customer", currency: "usd", balance: 0, email: b.email, metadata: b.metadata || {} }; S.customers[c.id] = c; return done(c); }
    if ((x = /^\/customers\/(\w+)\/balance_transactions$/.exec(path))) { const c = S.customers[x[1]]; if (m === "GET") return Response.json({ data: c.balance ? [{ id: "cbtxn_sum", amount: c.balance, currency: "usd" }] : [], has_more: false }); c.balance = (c.balance || 0) + Number(b.amount); return done({ id: id("cbtxn") }); }
    if ((x = /^\/customers\/(.+)$/.exec(path))) { const c = S.customers[x[1]]; if (!c) return no(404, "resource_missing"); if (m === "POST" && !c.deleted) { if (b.email !== undefined) c.email = b.email; if (b.name !== undefined) c.name = b.name; } return Response.json(c); }
    if (path === "/checkout/sessions" && m === "POST") { if (b.ui_mode === "form" ? !b.return_url || b.success_url || b.cancel_url : b.return_url || !b.success_url) return no(400, "parameter_invalid"); const s = { id: id("cs"), mode: b.mode, customer: b.customer, metadata: b.metadata, status: "open", payment_status: "unpaid", payment_intent: null, created: sec(), expires_at: Number(b.expires_at), asked: b }; if (b.ui_mode === "form") { s.ui_mode = "form"; s.url = null; s.client_secret = s.id + "_secret_x"; } else s.url = "https://checkout.stripe.com/c/" + s.id; S.sessions.push(s); return done(s); }
    if (path === "/checkout/sessions") { const full = /latest_charge/.test(JSON.stringify(b.expand || "")); return Response.json(page(S.sessions.filter((s) => s.customer === b.customer && (!b.status || s.status === b.status)).map((s) => (full && s.payment_intent ? { ...s, payment_intent: { id: s.payment_intent, latest_charge: S.charges.find((c) => c.payment_intent === s.payment_intent) } } : s)))); }
    if ((x = /^\/checkout\/sessions\/(\w+)\/expire$/.exec(path))) { const s = S.sessions.find((y) => y.id === x[1]); if (s.status !== "open" || S.paying === s.id) return no(400, "resource_not_open"); s.status = "expired"; return Response.json(s); }
    if ((x = /^\/checkout\/sessions\/(\w+)$/.exec(path)) && m === "GET") { const s = S.sessions.find((y) => y.id === x[1]); return s ? Response.json(s) : no(404, "resource_missing"); }
    if ((x = /^\/checkout\/sessions\/(\w+)$/.exec(path)) && m === "POST") { const s = S.sessions.find((y) => y.id === x[1]); if (S.slow) await S.slow(); if (!s) return no(404, "resource_missing"); if (s.status !== "open" || s.expires_at < sec()) return no(400, "checkout_session_not_open"); if (b.line_items) s.asked = { ...s.asked, line_items: b.line_items }; return Response.json(s); }
    if (path === "/subscriptions") return Response.json(page(S.subs.filter((s) => s.customer === b.customer).map((s) => ({ ...s, latest_invoice: (/latest_invoice/.test(JSON.stringify(b.expand || "")) && S.invoices.find((i) => i.id === s.latest_invoice)) || s.latest_invoice || null }))));
    if ((x = /^\/subscriptions\/(\w+)$/.exec(path))) {
      const s = S.subs.find((y) => y.id === x[1]); if (!s) return no(404, "resource_missing");
      if (m === "DELETE") { if (s.status === "canceled") return no(404, "resource_missing"); s.status = "canceled"; if (b.prorate === "true") S.customers[s.customer].balance = (S.customers[s.customer].balance || 0) - Math.round(worth(s) * (s.p.end - sec()) / (s.p.end - s.p.start)); return Response.json(s); }
      if (m === "GET") return Response.json({ ...s, default_payment_method: S.card === undefined ? { type: "card", card: { brand: "visa", last4: "4242" } } : S.card });
      if (s.status === "canceled") return no(400, "subscription_canceled");
      const t = structuredClone(s);
      for (const [k, v] of Object.entries(b.metadata || {})) if (v === "") delete t.metadata[k]; else t.metadata[k] = v;
      if (b.cancel_at_period_end) t.cancel_at_period_end = b.cancel_at_period_end === "true";
      for (const i of Object.values(b.items || {})) {
        const had = i.id && t.items.data.find((y) => y.id === i.id);
        if (i.id && !had) return no(404, "resource_missing");
        if (i.deleted === "true") t.items.data = t.items.data.filter((y) => y !== had);
        else if (had) { if (i.price) had.price = item(i.price, 1).price; if (i.quantity) had.quantity = Number(i.quantity); } else t.items.data.push(item(i.price, i.quantity));
      }
      const e = everyOf(t.items.data[0].price.id); if (t.items.data.some((i) => everyOf(i.price.id) !== e)) return no(400, "mixed_intervals");
      const share = (s.p.end - sec()) / (s.p.end - s.p.start), turned = b.billing_cycle_anchor === "now", now1 = b.proration_behavior === "always_invoice", all = b.items || turned;
      // (The start of the paid time stays where it is unless it is asked to be now, whatever the rows become.)
      if (e !== everyOf(s.items.data[0].price.id) && !turned) return no(400, "test_ask_for_the_anchor");
      const touched = new Set([...s.items.data, ...t.items.data].map((i) => i.id).filter((i) => { const a = s.items.data.find((y) => y.id === i), c = t.items.data.find((y) => y.id === i); return turned || !a || !c || worthOf(a) !== worthOf(c) || a.price.id !== c.price.id; }));
      const back = [...touched].reduce((a, i) => a + (billed.get(i) || 0), 0) * share, on = t.items.data.filter((i) => touched.has(i.id)).reduce((a, i) => a + worthOf(i), 0) * (turned ? 1 : share);
      const due = now1 && all ? Math.round(on - back) : 0;
      if (due > 0 && S.refuse) return no(402, S.refuse === "bank" ? "subscription_payment_intent_requires_action" : "card_declined");
      if (turned) period(t, sec(), sec() + length(e)); else period(t, s.p.start, s.p.end);
      if (now1 && all) for (const i of touched) billed.set(i, (t.items.data.some((y) => y.id === i) && worthOf(t.items.data.find((y) => y.id === i))) || 0);
      if (due > 0) charge(s.customer, due);
      Object.assign(s, t); return Response.json(s);
    }
    if (path === "/charges") return Response.json(page(S.charges.filter((c) => c.customer === b.customer)));
    if (path === "/invoices") return Response.json(page(S.invoices.filter((c) => c.customer === b.customer && (!b.status || c.status === b.status)).reverse()));
    if (path === "/invoice_payments") { const i = S.invoices.find((y) => y.id === b.invoice); return Response.json(page(i && i.status === "open" ? [{ object: "invoice_payment", status: "open", payment: { type: "payment_intent", payment_intent: { id: "pi_open", status: i.asks ? "requires_action" : "requires_payment_method" } } }] : [])); }
    if ((x = /^\/invoices\/(\w+)\/void$/.exec(path)) && m === "POST") { const i = S.invoices.find((y) => y.id === x[1]); if (!i || i.status !== "open") return no(400, "invoice_not_editable"); i.status = "void"; return Response.json(i); }
    if (path === "/disputes") return Response.json(page(S.disputes.filter((d) => d.charge === b.charge)));
    if (path === "/billing_portal/configurations") return Response.json(m === "POST" ? { id: "bpc_1" } : page([]));
    if (path === "/billing_portal/sessions") return Response.json({ url: "https://billing.stripe.com/p/x" });
    return no(404, "no_such_address");
  };
  S.pay = (url) => {
    const s = S.sessions.find((y) => y.id === url || String(url).split("#")[0] === y.url);
    if (!s || s.status !== "open") return false;
    Object.assign(s, { status: "complete", payment_status: "paid" });
    if (s.mode === "payment") { const c = charge(s.customer, PLAN.packCents * Number(s.asked.line_items[0].quantity), { bill: false }); Object.assign(s, { payment_intent: c.payment_intent, amount_total: c.amount }); return c; }
    const items = Object.values(s.asked.line_items).map((i) => item(i.price, i.quantity)), sub = { id: id("sub"), object: "subscription", customer: s.customer, status: "active", cancel_at_period_end: false, metadata: { ...(s.asked.subscription_data.metadata) }, created: sec(), items: { data: items } };
    period(sub, sec(), sec() + length(everyOf(items[0].price.id))); S.subs.push(sub); allBilled(sub);
    return charge(s.customer, worth(sub));
  };
  /** The paid time is over: renewed and paid, or the card refused; or ended, if it was cancelled. */
  S.renew = (ok = true) => { const s = S.subs.at(-1); if (s.cancel_at_period_end) { s.status = "canceled"; return 0; } period(s, s.p.end, s.p.end + (s.p.end - s.p.start)); s.status = ok ? "active" : "past_due"; allBilled(s); if (ok) charge(s.customer, worth(s)); else s.latest_invoice = invoice(s.customer, worth(s), "open").id; return worth(s); };
  S.fight = (c, status) => { c.disputed = true; const d = S.disputes.find((x) => x.charge === c.id); if (d) d.status = status; else S.disputes.push({ id: id("dp"), charge: c.id, status }); };
  S.total = () => S.charges.reduce((a, c) => a + c.amount, 0);
  S.bill = () => worth(S.subs.at(-1));
  return S;
}

const SB = "https://sb.example", idOf = (n) => { const h = [...new TextEncoder().encode(n.padEnd(6, "x"))].map((x) => x.toString(16)).join("").slice(0, 12); return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4aaa-8aaa-" + h; };
/** A little world: `w.as("ana")` is a signed-in person; `ana.call(method, path, body, { team })` is their page, in Personal or in a team. */
export function world({ plans = true, free = "", teams = "on", mail = false, more = {} } = {}) {
  const real = Date.now; let skew = 0;
  const w = { sent: [], clock: () => real() + skew, forward: (ms) => { skew += ms; } };
  w.stripe = stripe({ now: w.clock });
  w.env = { CODER_ON: "on", CODER_USERS: "everyone", CODER_FREE_USERS: free, CODER_PLANS: plans ? "on" : "off", CODER_TEAMS: teams, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), SUPABASE_URL: SB, SUPABASE_ANON_KEY: "anon", XAI_API_KEY: "k",
    STRIPE_SECRET_KEY: "sk_test_fake", STRIPE_WEBHOOK_SECRET: "whsec_fake", STRIPE_PRICES: PRICE_LINE, PLAN_ACCOUNT: space(PlanAccount), TEAM: space(Team), CODER_BUCKET: bucket(),
    ...(mail ? { FEEDBACK_EMAIL_FROM: "hello@gofarther.test", FEEDBACK_EMAIL: { send: async (x) => { if (w.mailDown) throw Object.assign(new Error("no"), { code: "E_X" }); w.sent.push(x); } } } : {}), ...more };
  w.bucket = w.env.CODER_BUCKET;
  const tokens = new Map(), realFetch = globalThis.fetch;
  Date.now = w.clock;
  globalThis.fetch = async (url, init = {}) => {
    const to = String((url && url.url) || url);
    if (to.startsWith("https://api.stripe.com/")) return w.stripe.fetch(to, init);
    if (to.startsWith(SB)) { const t = String(new Headers(init.headers).get("authorization") || "").slice(7), p = tokens.get(t); return p ? Response.json({ id: p.id, email: p.email }) : Response.json({ msg: "bad" }, { status: 401 }); }
    throw new Error("a test reached for the network: " + to.slice(0, 80));
  };
  w.end = () => { globalThis.fetch = realFetch; Date.now = real; };
  w.fetch = async (req) => { const later = []; const r = await worker.fetch(req, w.env, { waitUntil: (p) => later.push(p), passThroughOnException() {} }); await Promise.allSettled(later); return r; };
  w.as = (name, email = name + "@shop.test") => {
    const id = idOf(name), sid = "sid-" + name, token = "h." + Buffer.from(JSON.stringify({ session_id: sid, sub: id })).toString("base64url") + ".s";
    tokens.set(token, { id, email });
    const p = { name, id, email, token, async call(method, path, body, { team = "", headers = {} } = {}) {
      const proof = (await proofFor(w.env, sid)) + (team ? "~" + team : "");
      const r = await w.fetch(new Request("https://coder.test/api/coder" + path, { method, headers: { authorization: "Bearer " + token, "x-coder-proof": proof, "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
      const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
      return { status: r.status, d };
    } };
    p.get = (path, o) => p.call("GET", path, undefined, o); p.post = (path, body = {}, o) => p.call("POST", path, body, o);
    return p;
  };
  /** A paid team: { id, owner, place }. */
  w.team = async (owner, name = "Sunny Shop", o = {}) => {
    const r = await owner.post("/team", { name, every: "month", ...o });
    if (r.status !== 200) throw new Error("no team: " + JSON.stringify(r.d));
    if (r.d.made) return r.d.made;
    w.stripe.pay(r.d.url);
    return (await owner.get("/team?paid=1")).d.made;
  };
  /** Invited (their seat paid for, when none is empty) and joined; → their team as they see it. */
  w.join = async (t, owner, p, o = {}) => {
    const r = await owner.post("/team/" + t.id + "/invite", { emails: [p.email], kind: "standard", pay: true, ...o });
    if (r.status !== 200) return r;
    const secret = r.d.sent[0].link.split(".").at(-1), j = await p.post("/team/join", { team: t.id, secret, ...(o.agree ? { agree: o.agree } : {}) });
    return j.status === 200 ? j.d.team : j;
  };
  return w;
}
