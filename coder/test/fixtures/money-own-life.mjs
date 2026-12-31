// A long made-up life of one personal account, checked after every step by a second set of sums (none of the app's own).
// What was charged, what the month holds and what is left of it, what the page says, and whether the next AI call goes out: with the pretend Stripe, its news
// at once, late, twice or never. The same life for the same seed. money-second-sums-1231.test.mjs plays some; many more by hand:
//   node test/fixtures/money-own-life.mjs <first seed> <lives> <steps>     (LOG=1: each step)
import { handlePlan } from "../../src/plan-routes.mjs";
import { metered } from "../../src/plan-meter.mjs";
import { planEnv, callBody, AI_URL } from "../plan-fakes.mjs";
import { fakeStripe } from "../plan-stripe-fake.mjs";
const HOUR = 3600e3, DAY = 24 * HOUR, realNow = Date.now;
const PRICE = { pro: 2000, max: 10000, ultra: 20000, ultramax: 50000 }, NAMES = { pro: "Pro", max: "Max", ultra: "Ultra", ultramax: "Ultra Max" }, ORDER = Object.keys(PRICE);
const CENT = 1e8, FIVE = 500 * CENT, holds = (cents) => Math.round((cents * 2) / 3) * CENT, FULL = Object.fromEntries(ORDER.map((p) => [p, holds(PRICE[p])])), PACK = holds(1000);
const priceOf = (p, e) => PRICE[p] * (e === "year" ? 10 : 1);
/** The same day k months on, or that month's last. */
const plusMonths = (t, k) => { const d = new Date(t), x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds())); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(d.getUTCDate(), last)); return x.getTime(); };
export async function life(seed, steps, { log = false, stats = {} } = {}) {
  let a = seed * 2654435761 >>> 0; const R = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (l) => l[Math.floor(R() * l.length)], yes = (p) => R() < p, count = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };
  let T = Date.UTC(2027, Math.floor(R() * 12), 1 + Math.floor(R() * 31), Math.floor(R() * 24), Math.floor(R() * 60)); Date.now = () => T;
  const env = planEnv("on", { STRIPE_MANAGED: "off" }), S = fakeStripe({ now: () => T }), trace = [], uid = "u1", cf = (globalThis.CF ||= []), say = (...x) => { const l = new Date(T).toISOString().slice(0, 19) + " " + x.join(" "); trace.push(l); if (log) console.log(l); };
  S.configs = cf;
  const fail = (what, more = {}) => { const e = new Error("seed " + seed + ": " + what + " " + JSON.stringify(more)); e.trace = trace.slice(-45); e.rec = env.PLAN_ACCOUNT.of(uid); e.M = M; throw e; };
  // ── MY OWN BOOKS ──
  const M = { st: "none", packs: [], money: [], more: { on: false, cap: 1000 }, known: [] };
  let unheard = []; // (changes the app has not read yet)
  const inner = S.fetch; S.fetch = async (u, i = {}) => { const r = await inner(u, i); if (/\/v1\/subscriptions\?/.test(String(u)) && r.ok) { unheard = []; for (const x of M.said || []) M.lo += (x.diff * (T - x.t + 1000)) / x.len; M.said = []; } return r; };
  const api = async (what, body, { phone = false, fresh = false } = {}) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", headers: phone ? { "user-agent": "x GoFartherApp/1" } : {}, ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: uid, email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch, now: T }); return { status: r.status, d: await r.json() }; };
  const alive = () => ["active", "past_due"].includes(M.st), fighting = () => M.st !== "none" && M.st !== "ended" && M.st !== "refunded" && M.money.some((x) => x.fight === "open" && !x.pack && x.at >= M.born - 120e3);
  const sub = () => S.subs.at(-1), cardOf = () => { const s = sub(), c = S.customers[s.customer]; return s.default_payment_method || c.theirs; };
  const ofTime = () => { const l = M.money.filter((y) => !y.pack && y.at >= M.start - 120e3 && y.charge), k = l.findLastIndex((y) => y.turned); return l.slice(Math.max(0, k)); };
  const over = () => { const l = ofTime(); return M.st === "ended" && l.length && l.every((y) => y.back) ? "refunded" : M.st; };
  const shown = () => (fighting() ? "disputed" : M.st === "past_due" ? (T < M.since + 14 * DAY ? "past_due" : "unpaid") : M.st === "active" && M.cancel ? "ending" : over());
  const packsLeft = () => M.packs.reduce((x, p) => x + (p.gone() ? 0 : p.left), 0);
  const capNow = () => (M.st === "past_due" ? Math.min(M.cap, FIVE) : M.cap);
  const left = () => { const s = shown(); if (s === "disputed") return 0; if (!["active", "ending", "past_due"].includes(s)) return packsLeft(); let c = Math.max(0, capNow() - M.used); if (M.waiting && s !== "past_due") c = Math.min(c, Math.max(FIVE, Math.round(M.cap * 0.1)) - M.used); return Math.max(0, c + packsLeft()); };
  const which = () => { const s = shown(); return s === "disputed" ? "stopped" : ["active", "ending", "past_due"].includes(s) ? (M.waiting && s !== "past_due" && Math.max(FIVE, M.cap * 0.1) < M.cap ? "soon" : "month") : s === "unpaid" ? "past_due" : s === "none" ? "none" : "ended"; };
  const spendIt = (c) => { const s = shown(), on = ["active", "ending", "past_due"].includes(s); let x = on ? Math.min(c, Math.max(0, capNow() - M.used)) : 0; if (on) M.used += x; c -= x; for (const p of M.packs) { if (p.gone() || !c) continue; const y = Math.min(p.left, c); p.left -= y; c -= y; } if (on) M.used += c; if (c) { M.over = (M.over || 0) + c; count("over limit, cents", c / CENT); } };
  /** By the year: the twelve months turn by themselves. */
  const turn = () => { if (!alive() || M.every !== "year") return; while (T >= M.m1 && M.m1 < M.end) { M.k++; M.m0 = M.m1; M.m1 = M.k === 11 ? M.end : Math.min(plusMonths(M.start, M.k + 1), M.end); M.used = 0; M.cap = FULL[M.plan]; M.lo = 0; M.said = []; M.ups = []; } };
  const month = (plan, every, start, end, used = 0) => Object.assign(M, { plan, every, start, end, k: 0, m0: start, m1: every === "year" ? plusMonths(start, 1) : end, used, cap: FULL[plan], lo: 0, said: [], ups: [], base: plan });
  const paid = (cents, what, c, more = {}) => { const x = { cents, what, at: Math.floor(T / 1000) * 1000, charge: c, ...more }; M.money.push(x); return x; };
  const news = (type, object, more = {}) => {
    const go = (at) => M.known.push({ at, type, object: structuredClone(object), made: Math.floor(T / 1000), eid: "evt_" + (++nn), ...more }); let nn = S.n += 1; const w = R();
    if (w < 0.6) go(T); else if (w < 0.78) go(T + R() * 3 * DAY); else if (w < 0.9) { go(T); const e = M.known.at(-1); M.known.push({ ...e, at: T + R() * 2 * DAY }); } else count("news never");
  };
  const deliver = async (e) => { const n = S.charges.length, r = await handlePlan(await S.news(e.object, { type: e.type, was: e.was, made: e.made, eid: e.eid, at: T }), env, null, {}, { fetchFn: S.fetch, now: T }); if (r.status !== 200) { if (S.down) M.known.push({ ...e, at: T + HOUR }); else fail("news answered " + r.status, { type: e.type }); } count("news"); if (S.charges.length > n && M.st === "past_due" && M.due.bill.status === "paid" && !M.due.paid) { M.due.bill.asks = false; renewed(); say("paid with another card at the news of it"); count("paid by the news"); } };
  const subNews = (type = "customer.subscription.updated") => news(type, { object: "subscription", id: sub().id, customer: sub().customer });
  // ── STRIPE'S OWN CLOCK ──
  const ended = () => { M.st = "ended"; M.next = null; M.cancel = false; M.waiting = false; M.pend = null; };
  const renewed = () => { M.due.paid = true; M.waiting = false; M.st = "active"; M.since = 0; const c = S.charges.at(-1); if (c.amount !== M.due.cents) fail("a renewal took another sum", { took: c.amount, plan: M.plan, every: M.every }); const m = paid(M.due.cents, NAMES[M.due.plan], c, { base: true }); m.row = M.due.bill.created * 1000; };
  const tryCard = () => { const s = sub(), v = M.due.bill, p = cardOf(); if (v.status === "void") return; v.status = "open"; v.attempted = true; v.status_transitions = { finalized_at: Math.floor(T / 1000) }; if ((!S.bad.has(p) && S.asks !== p) || (M.due.moved && M.st === "active")) { v.asks = false; S.payBill(v.id); s.status = "active"; renewed(); say("the renewal is paid"); news("invoice.paid", { object: "invoice", id: v.id, customer: v.customer }); } else { v.asks = S.asks === p; if (M.st === "active") { M.st = "past_due"; M.since = M.start; M.waiting = false; } s.status = "past_due"; say("the renewal is refused", v.asks ? "(bank)" : ""); news("invoice.payment_failed", { object: "invoice", id: v.id, customer: v.customer }); subNews(); } unheard.push("renewal"); };
  const clock = async (to) => {
    for (;;) {
      const s = sub(), ev = [];
      if (s && ["active", "past_due"].includes(s.status)) {
        ev.push([s.items.data[0].current_period_end * 1000, "end"]); if (s.pending_update) ev.push([s.pending_update.expires_at * 1000, "late"]);
        if (M.due && !M.due.paid && M.due.bill.status !== "void" && M.due.tries.length) ev.push([M.due.tries[0], "try"]);
      }
      for (const e of M.known) ev.push([Math.max(T, e.at), "news", e]);
      ev.sort((x, y) => x[0] - y[0]); const [at, what, e] = ev[0] || [Infinity]; if (at > to) break;
      T = Math.max(T, at); turn();
      if (what === "news") { M.known.splice(M.known.indexOf(e), 1); await deliver(e); continue; }
      if (what === "late") { S.late(); M.pend = null; say("the move that waited is over"); subNews(); unheard.push("late"); continue; }
      if (what === "try") { M.due.tries.shift(); if (!M.due.tries.length && M.st === "past_due") { const p = cardOf(); if (S.bad.has(p) || S.asks === p) { s.status = "canceled"; ended(); say("not paid in 14 days: over at Stripe"); subNews("customer.subscription.deleted"); unheard.push("end"); continue; } } tryCard(); continue; }
      // the paid time is over
      if (s.cancel_at_period_end) { s.status = "canceled"; ended(); say("ran to its end"); subNews("customer.subscription.deleted"); unheard.push("end"); continue; }
      const n = S.charges.length; S.renew(false); const v = S.invoices[0]; v.status = "draft"; v.attempted = false; s.status = "active"; if (S.charges.length !== n) fail("charged at the turn"); M.pend = null;
      if (M.next) { M.plan = M.next.plan; M.every = M.next.every; M.next = null; } const i = s.items.data[0]; if (i.price.id !== "price_" + M.plan + "_" + M.every) fail("renews as another plan", { stripe: i.price.id, mine: M.plan + "_" + M.every });
      month(M.plan, M.every, i.current_period_start * 1000, i.current_period_end * 1000); M.back = false; M.waiting = true; M.due = { bill: v, plan: M.plan, cents: priceOf(M.plan, M.every), paid: false, tries: [T + HOUR, T + 3 * DAY, T + 5 * DAY, T + 7 * DAY, T + 14 * DAY - HOUR] }; say("a new", M.every, "of", M.plan, "begins"); unheard.push("turn"); news("invoice.created", { object: "invoice", id: v.id, customer: v.customer }); subNews();
    }
    T = Math.max(T, to); turn();
  };
  // ── COMPARING ──
  const near = (x, y, by = 2 * CENT) => Math.abs(x - y) <= by;
  const compare = async (where) => {
    turn(); const r = await api("?fresh=1"); if (r.status !== 200) fail("the page doesn't answer", r); const v = r.d, s = shown(), on = ["active", "ending", "past_due"].includes(s), rec = env.PLAN_ACCOUNT.of(uid) || {};
    if (v.state !== s) fail(where + ": state " + v.state + ", mine " + s, { stripe: sub() && [sub().status, sub().cancel_at_period_end] });
    if (M.st !== "none") { if (v.plan.id !== M.plan || v.plan.every !== M.every) fail(where + ": plan " + JSON.stringify(v.plan) + ", mine " + M.plan + " " + M.every); const p = priceOf(M.plan, M.every) / 100; if (v.plan.price !== "$" + p.toLocaleString("en-US")) fail("price " + v.plan.price); }
    if (on) {
      if (v.end !== M.end) fail("end", { theirs: new Date(v.end), mine: new Date(M.end) }); if (v.month.resetsAt !== M.m1) fail("resets", { theirs: new Date(v.month.resetsAt), mine: new Date(M.m1) });
      const n = M.next && s === "active" ? M.next : null; if (!!v.next !== !!n || (n && (v.next.id !== n.plan || v.next.every !== n.every || v.next.at !== M.end || v.next.price !== "$" + (priceOf(n.plan, n.every) / 100).toLocaleString("en-US")))) fail("what comes next", { theirs: v.next, mine: n });
      if (!near(rec.month.used, M.used)) fail(where + ": used", { theirs: rec.month.used / CENT, mine: M.used / CENT });
      if (rec.month.max > M.cap + 2 * CENT || rec.month.max < M.cap - M.lo - 2 * CENT) fail(where + ": the month holds", { theirs: rec.month.max / CENT, mine: M.cap / CENT, lo: M.lo / CENT }); M.cap = rec.month.max; M.lo = 0;
      const c = capNow(), pc = M.used > 0 ? Math.min(100, Math.max(1, Math.floor((M.used / c) * 100))) : 0; if (Math.abs(v.month.used - pc) > 1) fail("percent", { theirs: v.month.used, mine: pc });
      if (v.split.mates + v.split.coder !== v.month.used) fail("the two parts"); if (s === "past_due" && v.graceUntil !== M.since + 14 * DAY) fail("grace");
    } else if (v.month) fail("a month without a plan");
    const has = M.packs.filter((p) => !p.gone() && p.left > 0), l = left(); if (v.packs.count !== has.length) fail("packs", { theirs: v.packs, mine: has.length }); if (!near(rec.packs ? rec.packs.reduce((x, p) => x + (p.gone ? 0 : p.left), 0) : 0, packsLeft())) fail("packs' rest");
    if (!!v.stopped !== !(l > 0)) fail(where + ": stopped " + JSON.stringify(v.stopped) + ", mine left " + l / CENT, { which: which(), used: M.used / CENT, cap: M.cap / CENT }); if (v.stopped && v.stopped.which !== which()) fail("why stopped", { theirs: v.stopped.which, mine: which() });
    if (on) { const spent = M.packs.filter((p) => !p.gone() && p.at >= M.m0).length * 1000 + (M.page && M.page.kind === "pack" && M.page.until > T ? 1000 : 0); if (v.more.spent !== spent) fail("spent on packs", { theirs: v.more, mine: spent }); }
    // money: every payment there is one I made, and the page's bills say the same
    if (S.charges.length !== M.money.length) fail("payments", { theirs: S.charges.length, mine: M.money.length }); for (const [i, c] of S.charges.entries()) if (Math.abs(c.amount - M.money[i].cents) > 1) fail("a payment of another sum", { theirs: c.amount, mine: M.money[i] });
    if (S.subs.filter((x) => ["active", "past_due", "unpaid"].includes(x.status)).length > (alive() ? 1 : 0)) fail("more plans at Stripe than one", { subs: S.subs.map((x) => x.status) });
    if (yes(0.3) || where === "bills") {
      const b = await api("/billing"); if (b.status !== 200 || !b.d.invoices && M.st !== "none") fail("billing", b);
      const mine = M.money.filter((x) => x.cents > 0).map((x) => [x.row || x.at, x.pack ? "Extra usage" : x.what, x.cents, x.back === true ? "Refunded" : ""]), owed = M.st === "past_due" ? [[M.due.bill.created * 1000, NAMES[M.plan], priceOf(M.plan, M.every), "Not paid"]] : [];
      const rows = (b.d.invoices || []).filter((x) => x.cents > 0), theirs = rows.map((x) => [x.what.replace(/ plan$/, ""), x.cents, x.status].join("|")), want = [...mine, ...owed].sort((x, y) => y[0] - x[0]);
      const real = (x) => !/Cancelled$/.test(x) && (!/Not paid$/.test(x) || (owed.length && owed[0].slice(1).join("|") === x)), k = S.invoices.length > 38 ? 0 : Math.min(theirs.filter(real).length, want.length), A = theirs.filter(real).slice(0, k), Z = want.slice(0, k).map((x) => x.slice(1).join("|")); if (S.invoices.length <= 38 && theirs.filter(real).length !== want.length) fail("bills missing", { theirs, want: want.map((x) => x.slice(1).join("|")) });
      const loose = (x) => x.replace(/\|(\d+)\|/, (m, n) => "|" + Math.round(n / 10) + "|"), srt = (l) => l.map(loose).sort().join(","); if (srt(A) !== srt(Z)) fail("bills", { theirs: A, mine: Z });
      if (alive() && !b.d.card) fail("no card"); const ask = !!M.due && !!M.due.bill.asks; if (["past_due", "unpaid"].includes(shown()) && ask !== (b.d.owed === "ask")) fail("the bank's question", { owed: b.d.owed, ask });
      count("bills looked at");
    }
    if (yes(0.05)) { const p = await api("", null, { phone: true }); if (/\$\d|price|cents/i.test(JSON.stringify({ ...p.d, stopped: null }))) fail("a price in the phone app", p.d); }
    count("compared");
  };
  // ── WHAT CAN HAPPEN ──
  const expect = (r, ok, why, what) => { if (ok ? r.status !== 200 : r.status !== 409 || (why && r.d.why && r.d.why !== why)) fail(what + " answered " + r.status, { d: { error: r.d.error, why: r.d.why }, ok, why, state: shown() }); };
  const born = () => { const s = sub(), i = s.items.data[0]; M.st = "active"; M.cancel = false; M.next = null; M.back = false; M.waiting = false; M.pend = null; M.due = null; M.born = s.created * 1000; const [, p, e] = i.price.id.split("_"); month(p, e, i.current_period_start * 1000, i.current_period_end * 1000); paid(priceOf(p, e), NAMES[p], S.charges.at(-1), { base: true }); say("pays for", p, e); unheard.push("buy"); };
  const packIn = (c) => { const m = paid(1000, "", c, { pack: true }); M.packs.push({ left: PACK, at: m.at, gone: () => !!m.back || m.fight === "open" || m.fight === "lost" }); M.packs.sort((x, y) => x.at - y.at); unheard.push("pack"); say("pays for a pack"); };
  /** Moved to `to`, paid (from `was`, at `T`). */
  const moved = (plan, every, due, c) => {
    if (M.due && !M.due.paid) M.due.moved = true; const same = M.every === every, gone = (T - M.m0) / (M.m1 - M.m0);
    if (due > 0) paid(due, NAMES[plan], c, { up: { from: M.plan, to: plan }, turned: !same }); M.pend = null; M.cancel = sub().cancel_at_period_end; if (!sub().schedule) M.next = null;
    if (same) { const diff = FULL[plan] - FULL[M.plan]; M.ups.push({ from: M.plan, to: plan, cap: M.cap, money: M.money.at(-1) }); M.cap += Math.round(diff * (1 - gone)); M.said = [...(M.said || []), { diff, t: T, len: M.m1 - M.m0 }]; M.plan = plan; }
    else { const s = sub().items.data[0]; M.turned = { used: M.used, gone: M.cap - Math.round(FULL[M.plan] * (1 - gone)), short: M.m1 - T <= DAY }; const used = M.m1 - T > DAY ? Math.max(0, M.used - (M.cap - Math.round(FULL[M.plan] * (1 - gone)))) : 0; M.waiting = false; month(plan, every, s.current_period_start * 1000, s.current_period_end * 1000, used); }
    say("moved to", plan, every, "for", due); unheard.push("move");
  };
  const ACT = {
    async buy() {
      if (alive() || fighting()) { if (!yes(0.1)) return false; }
      const plan = pick(ORDER), every = yes(0.25) ? "year" : "month", n = yes(0.2) ? 2 : 1, can = !alive() && !fighting(), rs = await Promise.all(Array.from({ length: n }, () => api("/checkout", { kind: "plan", plan, every })));
      say("asks to buy", plan, every, "x" + n, rs.map((r) => r.status + (r.d.why || "")).join()); if (!can) { for (const r of rs) expect(r, false, "", "buying a second plan"); return; }
      const urls = [...new Set(rs.filter((r) => r.status === 200).map((r) => r.d.url))]; if (!urls.length) fail("could not buy", rs[0]); const w = R(); if (w < 0.15) { say("leaves the page"); return; } if (w < 0.25) await clock(T + R() * 40 * 60e3);
      let c = 0; for (const u of urls) if (S.pay(u)) c++; if (c > 1) fail("paid twice for a plan"); if (!c) { say("the page is closed"); return; } born(); subNews("customer.subscription.created"); news("checkout.session.completed", { object: "checkout.session", customer: sub().customer });
    },
    async move(at) {
      const plan = at ? at[0] : pick(ORDER), every = at ? at[1] : yes(0.3) ? (M.every === "year" ? "month" : "year") : M.every || "month", s = shown(), up = PRICE[plan] - PRICE[M.plan || "pro"], same = plan === M.plan && every === M.every, now_ = up >= 0 && !(M.every === "year" && every === "month");
      const why = !["active", "ending", "past_due"].includes(s) && s !== "unpaid" ? "none" : s === "ending" ? "ending" : s !== "active" ? "have" : same ? "same" : M.next && !(M.next.plan === plan && M.next.every === every) ? "next" : now_ && M.back ? "back" : "";
      const two = yes(0.1), rs = await Promise.all(Array.from({ length: two ? 2 : 1 }, () => api("/change", { plan, every }))), r = rs[0]; say("asks to go to", plan, every, rs.map((x) => x.status + (x.d.why || "")).join()); for (const x of rs) expect(x, !why, why, "a move"); if (why) return;
      if (!now_ || (M.next && !r.d.url)) { if (M.pend) { M.pend = null; } M.next = { plan, every }; unheard = []; if (r.d.url) fail("less, and to pay for"); subNews(); return; }
      if (!r.d.url) fail("more, and nothing to pay", r.d); M.pages = [...(M.pages || []), { url: r.d.url, plan, every, at: T, sub: sub().id }].slice(-4); if (yes(0.2)) { say("leaves the page open"); return; } return ACT.confirm(M.pages.at(-1));
    },
    async confirm(p) {
      p = p || pick((M.pages || []).filter((x) => T - x.at < HOUR)); if (!p || p.sub !== sub().id || M.st !== "active" || fighting() || sub().status !== "active") return false; if (p.plan === M.plan && p.every === M.every) return false;
      // (An old page: only what is more than now can come of it.)
      if (PRICE[p.plan] < PRICE[M.plan] || (M.every === "year" && p.every === "month") || M.back) return false; const card = cardOf(), good = !S.bad.has(card) && S.asks !== card && yes(0.65), n = S.charges.length;
      M.pages = M.pages.filter((x) => x !== p); const due = S.confirm(p.url, good); if (good) moved(p.plan, p.every, due, S.charges.length > n ? S.charges.at(-1) : null); else { if (M.due && !M.due.paid) M.due.moved = true; M.next = null; M.pend = { bill: S.invoices[0], plan: p.plan, every: p.every }; say("the move to", p.plan, p.every, "is refused"); unheard.push("refused"); } subNews(); if (yes(0.5)) news("invoice.updated", { object: "invoice", customer: sub().customer });
    },
    async payMove() { if (!M.pend || M.pend.bill.status !== "open") return false; const p = M.pend, n = S.charges.length; if (!S.payBill(p.bill.id)) fail("the bill can't be paid"); say("pays the move's bill"); moved(p.plan, p.every, p.bill.total, S.charges.length > n ? S.charges.at(-1) : null); subNews(); },
    async stay() { if (!M.next && !yes(0.1)) return false; const s = shown(), r = await api("/stay", {}); say("keeps the plan", r.status); if (["active", "ending", "past_due", "unpaid"].includes(s)) { expect(r, true, "", "stay"); M.next = null; } else expect(r, false, "", "stay"); },
    async cancel() { if (!alive() && !yes(0.1)) return false; const s = shown(), late = M.st === "past_due", r = await api("/cancel", {}); say("cancels", r.status); if (!alive()) return expect(r, false, "none", "cancel"); expect(r, true, "", "cancel"); if (late) { ended(); } else { M.cancel = true; M.next = null; M.pend = null; } subNews(); },
    async resume() { if (!M.cancel && !yes(0.05)) return false; const s = shown(), r = await api("/resume", {}); say("keeps on", r.status); if (["active", "ending"].includes(s)) { expect(r, true, "", "resume"); M.cancel = false; subNews(); } else if (!alive() || s === "disputed") expect(r, false, "none", "resume"); else if (r.status === 200) M.cancel = false; },
    async pack() {
      await clock(T + 20e3);
      if (yes(0.6)) { M.more = { on: true, cap: pick([1000, 2000, 5000, 20000]) }; const r = await api("/more", M.more); if (r.status !== 200) fail("more", r); } if (M.page && M.page.kind === "pack" && M.page.until > T) return false;
      const s = shown(), spent = M.packs.filter((p) => !p.gone() && p.at >= (M.m0 || 0)).length * 1000, why = !["active", "ending"].includes(s) ? "plan" : !M.more.on ? "off" : spent + 1000 > M.more.cap ? "cap" : "", n = yes(0.2) ? 2 : 1, rs = await Promise.all(Array.from({ length: n }, () => api("/checkout", { kind: "pack" })));
      say("asks for a pack x" + n, rs.map((r) => r.status + (r.d.why || "")).join()); if (why) { for (const r of rs) expect(r, false, why, "a pack"); return; } const urls = [...new Set(rs.filter((r) => r.status === 200).map((r) => r.d.url))]; if (!urls.length) fail("no pack", rs[0]);
      if (yes(0.15)) { M.page = { kind: "pack", until: T + 31 * 60e3 }; say("leaves it"); return; } let c = 0; for (const u of urls) { const x = S.pay(u); if (x) { c++; packIn(x); news("checkout.session.completed", { object: "checkout.session", customer: x.customer }); } } if (c > 1) fail("two packs for one");
    },
    async use(n) {
      const k = n || 1 + Math.floor(R() * 6);
      for (let i = 0; i < k; i++) {
        turn(); const cost = Math.round((yes(0.8) ? R() * 60 : R() * 900) * CENT), l = left(), r = await metered(env, uid, { fetchFn: async () => Response.json({ model: "grok-4.7", output: [], usage: { input_tokens: 10, output_tokens: 10, cost_in_usd_ticks: cost } }), turn: "t" + (++S.n), email: "ana@x.test", who: yes(0.5) ? "coder" : "mate" })(AI_URL, { method: "POST", body: callBody() }), went = r.status === 200; await r.text();
        if (went !== l > 0) { if (!unheard.length) fail("a call " + (went ? "went out" : "was refused") + ", mine left " + l / CENT, { which: which(), status: r.status }); count(went ? "went out before the news (" + unheard.at(-1) + ")" : "refused before the news (" + unheard.at(-1) + ")"); say("unheard:", unheard.join(), went ? "went out" : "refused", "cents", cost / CENT); await compareSoft(went ? cost : 0); await clock(T + 1000); continue; }
        if (went) { if (unheard.length) await compareSoft(cost, true); else spendIt(cost); count("AI, cents", cost / CENT); }
        await clock(T + 1000);
      }
      say("uses the AI x" + k, "used", (M.used / CENT || 0).toFixed(0), "of", (M.cap / CENT || 0).toFixed(0), "left", (left() / CENT).toFixed(0));
    },
    async time() { const w = R(); let d = w < 0.3 ? R() * 2 * HOUR : w < 0.6 ? R() * 3 * DAY : w < 0.9 ? R() * 16 * DAY : R() * 45 * DAY; if (alive() && yes(0.3)) d = Math.max(0, (yes(0.7) ? M.m1 : M.end) - T + (R() - 0.4) * 3 * HOUR); if (M.every === "year" && alive() && yes(0.1)) d = Math.max(0, M.end - T - R() * 2 * DAY); await clock(T + d); say("time passes"); },
    async card() {
      if (M.st === "none") return false; const w = R(), p = alive() ? cardOf() : null; if (p && w < 0.35) { S.bad.add(p); say("the card goes bad"); return; } if (p && w < 0.5) { S.asks = p; S.bad.delete(p); say("the card asks the bank"); return; } if (p && w < 0.6) { S.bad.delete(p); if (S.asks === p) S.asks = null; say("the card works again"); return; }
      if (unheard.length) await api("?fresh=1"); const r = await api("/card", {}); if (r.status !== 200) fail("card", r); await clock(T + 60e3); const pm = S.newCard(r.d.url), bad = yes(0.25); if (bad) S.bad.add(pm.id); say("another card", bad ? "(bad)" : "", pm.id); if (!alive()) return; const how = () => { if (M.st === "past_due" && !bad && !M.cancel && M.due.bill.status === "paid") { M.due.bill.asks = false; renewed(); say("the new card pays what was owed"); } else if (M.st === "past_due" && !bad && !fighting() && M.due.bill.status !== "paid") fail("a good new card, and still owed"); if (M.st === "past_due") M.due.bill.asks = false; };
      if (yes(0.7)) { const b = await api("/billing?fresh=1"); if (b.status !== 200) fail("billing"); how(); } else { await deliver({ type: "customer.updated", object: { object: "customer", id: sub().customer, metadata: { uid } }, was: { invoice_settings: { default_payment_method: "pm_old" } }, made: Math.floor(T / 1000), eid: "evt_c" + (++S.n) }); how(); } if (cardOf() !== pm.id) fail("the new card is not the plan's");
    },
    async backup() { if (M.st === "none") return false; if (M.spare && yes(0.3)) { const r = await api("/backup", { remove: true }); if (r.status !== 200) fail("backup off"); M.spare = null; say("no backup card"); return; } const r = await api("/backup", {}); if (r.status !== 200) fail("backup", r); const pm = S.pay(r.d.url); if (yes(0.3)) S.bad.add(pm.id); M.spare = pm.id; say("a backup card", S.bad.has(pm.id) ? "(bad)" : ""); await deliver({ type: "checkout.session.completed", object: { object: "checkout.session", customer: sub().customer }, eid: "evt_b" + (++S.n), made: Math.floor(T / 1000) }); },
    async payBill() { if (M.st !== "past_due" || M.due.bill.status !== "open") return false; const s = sub(); S.payBill(M.due.bill.id); s.status = "active"; say("pays the open bill"); renewed(); M.due.bill.asks = false; news("invoice.paid", { object: "invoice", customer: s.customer }); unheard.push("bill"); },
    async refund() { const l = M.money.filter((x) => x.charge && !x.back && !x.fight && x.cents > 0); if (!l.length) return false; const x = yes(0.7) ? l.at(-1) : pick(l); x.back = true; x.charge.refunded = true; x.charge.amount_refunded = x.charge.amount; say("given back:", x.pack ? "a pack" : x.what, x.cents); given(x); news("charge.refunded", { object: "charge", id: x.charge.id, customer: x.charge.customer }); unheard.push("refund"); },
    async fight() { const o = M.money.find((x) => x.fight === "open"); if (o) { const won = yes(0.5); S.fight(o.charge, won ? "won" : "lost"); o.fight = won ? "won" : "lost"; say("the bank says", o.fight); if (!won) { o.back = o.back || "lost"; given(o, true); } } else { const l = M.money.filter((x) => x.charge && !x.back && !x.fight && x.cents > 0); if (!l.length) return false; const x = yes(0.7) ? l.at(-1) : pick(l); x.fight = "open"; S.fight(x.charge, "needs_response"); say("the bank looks into", x.pack ? "a pack" : x.what); } const x = o || M.money.find((y) => y.fight === "open"); news("charge.dispute." + (o ? "closed" : "created"), { object: "dispute", charge: x.charge.id }); unheard.push("dispute"); },
  };
  /** A payment of this time given back: all of them, and the plan is over; a move's alone, and that move is. */
  const given = (x, lost) => {
    if (x.pack || M.st === "none" || M.st === "refunded") return; const mine = ofTime(); if (!mine.includes(x)) return;
    if (mine.every((y) => y.back)) { if (M.st === "ended") return; M.st = "refunded"; M.cancel = false; M.next = null; M.waiting = false; M.pend = null; return; }
    const ups = M.ups0 = mine.filter((y) => y.up && !y.turned); if (!ups.some((y) => y.back)) return;
    const worth = PRICE[ups[0].up.from] + ups.reduce((s, y) => s + (y.back ? 0 : PRICE[y.up.to] - PRICE[y.up.from]), 0), to = ORDER.filter((p) => PRICE[p] <= worth).at(-1); M.back = true; if (to === M.plan) return;
    // (What the month holds then: what it held before the move that took it past that plan.)
    const k = M.ups.findIndex((u) => u.from === to), was = M.cap; M.cap = Math.min(M.cap, k < 0 ? FULL[to] : M.ups[k].cap); M.ups = M.ups.slice(0, Math.max(0, k)); M.plan = to; if (M.next && M.next.plan === to && M.next.every === M.every) M.next = null; say("back to", to, was / CENT, M.cap / CENT);
  };
  /** Before the news: what the app counted is taken over, and how much that is remembered. */
  const compareSoft = async (cost, quiet) => { const rec = env.PLAN_ACCOUNT.of(uid) || {}, was = M.used; if (["active", "ending", "past_due"].includes(shown()) && rec.month && rec.month.start === M.m0) M.used = rec.month.used; else if (!quiet && cost) { count("AI for nobody's money, cents", cost / CENT); if (rec.month && rec.month.start === M.m0) M.used = rec.month.used; } else if (quiet && cost) { const now0 = M.packs.reduce((x, p) => x + p.left, 0), at = new Map((rec.packs || []).map((y) => [y.at, y.left])), pack = now0 - M.packs.reduce((x, p) => x + (at.has(p.at) ? at.get(p.at) : p.left), 0); const c = cost - Math.max(0, pack), t = unheard.at(-1) === "move" && M.every === "year" ? M.turned : null; if (t) { t.used += c; M.used = t.short ? 0 : Math.max(0, t.used - t.gone); } else if (c > 0) spendIt(c); } // (and an answer just after the year is paid still counts in the month before it) // (what the app took from a pack, not knowing the new plan yet, is the pack's)
    const l = (rec.packs || []); for (const p of M.packs) { const x = l.find((y) => y.at === p.at); if (x) p.left = x.left; } };
  const WEIGHTS = [["use", 26], ["time", 22], ["move", 14], ["buy", 10], ["pack", 7], ["cancel", 3], ["resume", 5], ["stay", 3], ["confirm", 7], ["payMove", 9], ["card", 6], ["backup", 2], ["payBill", 3], ["refund", 2], ["fight", 2.5]], all = WEIGHTS.reduce((x, y) => x + y[1], 0);
  try {
    for (let i = 0; i < steps; i++) {
      let w = R() * all, act = ""; for (const [k, n] of WEIGHTS) if ((w -= n) < 0) { act = k; break; }
      if (yes(0.03)) { S.down = true; const n = S.charges.length, r = await api("/change", { plan: "max", every: "month" }); S.down = false; if (r.status !== 503 && r.status !== 409) fail("Stripe away, and it answered " + r.status, r.d); if (S.charges.length !== n) fail("charged while away"); }
      if ((await ACT[act]()) !== false) count("step " + act); await clock(T + 1000); if (yes(0.25)) { say("(not looked at)"); continue; } await compare(act);
    }
    await compare("bills");
  } finally { Date.now = realNow; }
  return { stats, money: M.money.reduce((x, y) => x + (y.back ? 0 : y.cents), 0) };
}
if (process.argv[1] && process.argv[1].endsWith("money-own-life.mjs")) {
  const [from, n, steps] = process.argv.slice(2).map(Number), stats = {}; let bad = 0; const seen = new Map(); console.log = ((l) => (...x) => { if (process.env.APP === "1" || !/^(plan|billing)[ :]/.test(String(x[0]))) l(...x); })(console.log);
  for (let s = from; s < from + n; s++) { try { await life(s, steps, { stats, log: process.env.LOG === "1" }); } catch (e) { Date.now = realNow; bad++; const k = String(e.message).replace(/seed \d+: /, "").replace(/[\d.]+/g, "#").slice(0, 90); if (!seen.has(k)) { seen.set(k, s); console.log("\n✗ " + e.message.slice(0, 900) + "\n" + (e.trace ? e.trace.slice(-(Number(process.env.TAIL) || 14)).join("\n") : e.stack)); } else count2(k); } }
  function count2(k) { stats["again: " + k] = (stats["again: " + k] || 0) + 1; }
  console.log("\n" + n + " lives, " + bad + " stopped", JSON.stringify(stats, (k, v) => (typeof v === "number" ? Math.round(v) : v), 1));
}
