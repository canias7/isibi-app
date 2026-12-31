// OUR OWN PAYMENT PAGE, THE SERVER'S SIDE (2026-12-29; src/pay-form.mjs): which way somebody pays, what Stripe is asked for, the seats and the
// month or year changed while the page is open, whose page it is, two tabs, a page open too long, what is granted, and the safety headers.
// The real Worker and routes with a pretend Stripe. No network, no key, no payment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { payForm, payCsp } from "../src/pay-form.mjs";
import { picked, TEAM } from "../src/team-config.mjs";
import { servePage } from "../src/coder-page.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
import { world } from "./team-fakes.mjs";

const ON = { STRIPE_PUBLISHABLE_KEY: "pk_test_fake", STRIPE_MANAGED: "off" }, DESK = { "user-agent": "Mozilla GoFartherDesktop/1.0" }, PHONE = { "user-agent": "Mozilla GoFartherApp/1.0" };
const lines = (s) => Object.values(s.asked.line_items).map((l) => l.price.replace("price_", "") + " x" + l.quantity);
const seats = (standard, premium) => ({ standard, premium });

test("the form is only for a publishable key of the same mode, and while Stripe is not the seller", () => {
  const e = (pk, sk = "sk_test_a", managed = "off") => payForm({ STRIPE_PUBLISHABLE_KEY: pk, STRIPE_SECRET_KEY: sk, STRIPE_MANAGED: managed });
  assert.equal(e("pk_test_b"), "pk_test_b"); assert.equal(e(" pk_live_b ", "rk_live_a"), "pk_live_b");
  for (const x of [e(""), e("pk_live_b"), e("pk_test_b", "sk_live_a"), e("sk_test_a"), e("pk_test_b", ""), e("pk_test_b", "sk_test_a", ""), e("pk_test_b", "sk_test_a", "on"), payForm({}), payForm(null)]) assert.equal(x, "");
});

test("the seats a browser sends: whole numbers, the smallest team at least, the most people at most, and nothing else", () => {
  assert.deepEqual(picked(seats(4, 1)), { standard: 4, premium: 1, premium_plus: 0 }); assert.ok(picked(seats(TEAM.max - 1, 1)));
  for (const x of [seats(0, 1), seats(1, 0), seats(-1, 1), seats(TEAM.max, 1), seats(1, TEAM.max), seats(1.5, 1), seats("4", 1), seats(NaN, 1), seats(1e9, 1), { standard: 4 }, { ...seats(1, 1), premium_plus: 1 }, { ...seats(1, 1), price: 1 }, [1, 1], null, "4", undefined]) assert.equal(picked(x), null, JSON.stringify(x));
});

function plan(more = ON) {
  const c = { t: Date.now() }, env = planEnv("on", { APP_ORIGIN: "https://gofarther.test", ...more }), S = fakeStripe({ now: () => c.t });
  const as = (id) => async (what, body, headers = {}) => { const r = await handlePlan(new Request("https://gofarther.test/api/coder/plan" + what, { method: body ? "POST" : "GET", headers, ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id, email: id + "@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch, now: c.t }); return { status: r.status, d: await r.json() }; };
  return { env, S, c, me: as("u1"), other: as("u2") };
}
const PRO = { kind: "plan", plan: "pro", every: "month", form: true };

test("a plan on our own page: the form's page at Stripe, the year instead of the month, paid, and granted only by what Stripe says", async () => {
  const t = plan(); let r = await t.me("", null); assert.equal(r.d.form, true); assert.deepEqual(r.d.plans[0].cents, { month: 2000, year: 20000 });
  r = await t.me("/checkout", PRO); assert.equal(r.status, 200); const f = r.d.form, s = t.S.sessions[0];
  assert.deepEqual([f.id, f.secret, f.key], [s.id, s.client_secret, "pk_test_fake"]); assert.equal(r.d.url, undefined);
  assert.equal(s.asked.ui_mode, "form"); assert.equal(s.asked.return_url, "https://gofarther.test/plans?paid=plan"); assert.equal(s.asked.success_url, undefined); assert.equal(s.asked.customer, s.customer); assert.deepEqual(lines(s), ["pro_month x1"]);
  assert.equal(s.asked.billing_address_collection, "required"); assert.equal(s.asked.automatic_tax, undefined);
  assert.equal((await t.me("/recheckout", { session: f.id, every: "year" })).status, 200); assert.deepEqual(lines(s), ["pro_year x1"]);
  assert.equal((await t.me("?fresh=1")).d.state, "none", "nothing is given for a page that is open");
  t.S.pay(f.id); r = await t.me("?fresh=1"); assert.equal(r.d.state, "active"); assert.deepEqual([r.d.plan.id, r.d.plan.every], ["pro", "year"]); assert.equal(t.S.charges.length, 1); assert.equal(t.S.charges[0].amount, 20000);
  r = await t.me("/recheckout", { session: f.id, every: "month" }); assert.equal(r.status, 409); assert.equal(r.d.why, "have");
  assert.equal((await t.me("/checkout", PRO)).d.why, "have"); assert.equal(t.S.charges.length, 1);
});

test("somebody else's page is never changed, nor one that isn't a page's name", async () => {
  const t = plan(), f = (await t.me("/checkout", PRO)).d.form; await t.other("/checkout", { ...PRO, plan: "max" });
  const n = t.S.asked.length; let r = await t.other("/recheckout", { session: f.id, every: "year" }); assert.equal(r.status, 409); assert.equal(r.d.why, "old");
  for (const session of ["", "cs_1/expire", "../customers", 5, null, { a: 1 }, "sub_1", ["cs_1"].concat("x")]) { r = await t.me("/recheckout", { session, every: "year" }); assert.equal(r.status, 400, JSON.stringify(session)); }
  assert.equal((await t.me("/recheckout", { session: f.id, every: "week" })).status, 400);
  assert.equal(t.S.asked.length, n, "Stripe was not asked"); assert.deepEqual(lines(t.S.sessions[0]), ["pro_month x1"]);
});

test("two tabs: the one opened last can be paid on; the other can't be changed or paid", async () => {
  const t = plan(), a = (await t.me("/checkout", PRO)).d.form, b = (await t.me("/checkout", PRO)).d.form; assert.notEqual(a.id, b.id, "each tab has its own, also in the same second");
  assert.equal(t.S.sessions.filter((s) => s.status === "open").length, 1); assert.equal(t.S.pay(a.id), false);
  assert.equal((await t.me("/recheckout", { session: a.id, every: "year" })).d.why, "old"); assert.equal((await t.me("/recheckout", { session: b.id, every: "year" })).status, 200);
  // At the very same moment: one page at most is left open.
  const u = plan(), rs = await Promise.all([u.me("/checkout", PRO), u.me("/checkout", { ...PRO, plan: "max" })]); assert.ok(u.S.sessions.filter((s) => s.status === "open").length <= 1); assert.ok(rs.every((r) => r.status === 200 || r.d.why === "newer"));
  for (const s of u.S.sessions) u.S.pay(s.id); assert.ok(u.S.charges.length <= 1);
});

test("paid in one tab while another opens: not sold twice", async () => {
  const t = plan(), a = (await t.me("/checkout", PRO)).d.form; t.S.pay(a.id);
  const r = await t.me("/checkout", { ...PRO, plan: "max" }); assert.equal(r.status, 409); assert.equal(r.d.why, "have"); assert.equal(t.S.charges.length, 1);
  const u = plan(), b = (await u.me("/checkout", PRO)).d.form; u.S.pay(b.id); assert.equal((await u.me("/recheckout", { session: b.id, every: "year" })).d.why, "have", "paid a moment ago, and not known here yet"); assert.equal(u.S.subs.length, 1);
});

test("open too long: it can't be changed any more, and a new one can be opened", async () => {
  const t = plan(), a = (await t.me("/checkout", PRO)).d.form; assert.ok(a.until - t.c.t <= 31 * 60000); t.c.t += 32 * 60000;
  assert.equal((await t.me("/recheckout", { session: a.id, every: "year" })).d.why, "old"); assert.equal(t.S.pay(a.id), false); assert.equal((await t.me("/checkout", PRO)).status, 200); assert.equal(t.S.charges.length, 0);
});

test("Stripe's page as before: without the key, with Stripe as the seller, from the desktop app, for a pack, and when it isn't asked for", async () => {
  for (const [more, body] of [[{ STRIPE_MANAGED: "off" }, PRO], [{ STRIPE_PUBLISHABLE_KEY: "pk_test_fake" }, PRO], [{ ...ON, STRIPE_PUBLISHABLE_KEY: "pk_live_fake" }, PRO], [ON, { ...PRO, app: true }], [ON, { ...PRO, form: undefined }], [ON, { ...PRO, form: "yes" }]]) {
    const t = plan(more), r = await t.me("/checkout", body); assert.match(r.d.url, /^https:\/\/checkout\.stripe\.com\//); assert.equal(r.d.form, undefined); assert.equal(t.S.sessions[0].asked.ui_mode, undefined); assert.ok(t.S.sessions[0].asked.success_url);
    assert.equal((await t.me("/recheckout", { session: t.S.sessions[0].id, every: "year" })).d.why, "old", "a hosted page is not changed from here");
  }
  const t = plan(); await t.me("/checkout", PRO); t.S.pay(t.S.sessions[0].id); await t.me("?fresh=1"); await t.me("/more", { on: true, cap: 5000 }); assert.match((await t.me("/checkout", { kind: "pack", form: true })).d.url, /checkout\.stripe\.com/);
  assert.equal((await plan({ STRIPE_MANAGED: "off" }).me("")).d.form, undefined);
});

test("the phone apps: no price, no form, no key, no page to pay on", async () => {
  const t = plan(), v = await t.me("", null, PHONE); assert.equal(v.d.form, undefined); assert.equal(v.d.plans, undefined); assert.ok(!/pk_test|\$/.test(JSON.stringify(v.d)));
  assert.equal((await t.me("/checkout", PRO, PHONE)).status, 403); assert.equal((await t.me("/recheckout", { session: "cs_1", every: "year" }, PHONE)).status, 403);
  const w = world({ more: ON }); try { const l = await w.as("ana").get("/team", { headers: PHONE }); assert.equal(l.d.prices, undefined); for (const [p, b] of [["/team", { every: "month", seats: seats(1, 1), form: true }], ["/team/recheckout", { session: "cs_1", every: "month", seats: seats(1, 1) }]]) assert.equal((await w.as("ana").post(p, b, { headers: PHONE })).status, 403); assert.equal(w.stripe.sessions.length, 0); } finally { w.end(); }
});

const team = async (fn, more = {}) => { const w = world({ more: { ...ON, ...more }, mail: true }); try { await fn(w, w.as("ana"), w.stripe); } finally { w.end(); } };
const NEW = (n, m, every = "month") => ({ every, seats: seats(n, m), form: true });

test("a team on our own page: the seats bought, changed, paid for at once; people take them for nothing more; empty ones stay on the bill", () => team(async (w, ana, S) => {
  const P = (await ana.get("/team")).d.prices; assert.equal(P.form, true); assert.deepEqual(P.seats.map((s) => [s.least, s.use, s.year]), [[1, "For everyday work", 25000], [1, "5x the usage of Standard.", 125000]]);
  let r = await ana.post("/team", NEW(1, 1)); assert.equal(r.status, 200); const f = r.d.form, s = S.sessions[0]; assert.deepEqual(lines(s), ["team_standard_month x1", "team_premium_month x1"]); assert.equal(s.asked.return_url, "https://gofarther.dev/team/new?paid=1"); assert.equal(f.secret, s.client_secret);
  const to = (standard, premium, every = "month") => ana.post("/team/recheckout", { session: f.id, every, seats: seats(standard, premium) });
  assert.equal((await to(3, 2, "year")).status, 200); assert.deepEqual(lines(s), ["team_standard_year x3", "team_premium_year x2"]); assert.equal((await to(4, 1)).status, 200); assert.deepEqual(lines(s), ["team_standard_month x4", "team_premium_month x1"]);
  for (const x of [seats(0, 1), seats(1, 0), seats(-3, 1), seats(100, 1), seats("four", 1)]) assert.equal((await ana.post("/team/recheckout", { session: f.id, every: "month", seats: x })).d.why, "seats");
  assert.deepEqual(lines(s), ["team_standard_month x4", "team_premium_month x1"]); assert.equal((await ana.get("/team?paid=1")).d.teams.length, 0, "back without paying: no team");
  S.pay(f.id); assert.equal(S.total(), 22500); const t = (await ana.get("/team?paid=1")).d.made; assert.ok(t && t.setup);
  let v = (await ana.get("/team/" + t.id)).d; assert.deepEqual([v.seats.spare.standard, v.seats.spare.premium], [4, 0]); assert.equal(S.total(), 22500); assert.equal(S.charges.some((c) => c.refunded), false);
  for (const n of ["leo", "mia", "sam", "eva"]) { const j = await w.join(t, ana, w.as(n)); assert.equal(j.id, t.id); }
  assert.equal(S.total(), 22500, "four people came into four paid seats: nothing more is charged"); v = (await ana.get("/team/" + t.id)).d; assert.equal(v.seats.spare.standard, 0); assert.equal(S.bill(), 22500);
  await w.join(t, ana, w.as("tom")); assert.ok(S.total() > 22500, "the fifth needs a seat of their own");
}));

test("seats nobody sits in: looked at again and again they stay, on the next bill too, till the admin takes them off", () => team(async (w, ana, S) => {
  const f = (await ana.post("/team", NEW(6, 2))).d.form; S.pay(f.id); const t = (await ana.get("/team?paid=1")).d.made, paid = S.total(); assert.equal(paid, 6 * 2500 + 2 * 12500);
  for (let i = 0; i < 3; i++) await ana.get("/team/" + t.id + "?fresh=1"); let v = (await ana.get("/team/" + t.id)).d; assert.deepEqual([v.seats.spare.standard, v.seats.spare.premium], [6, 1]); assert.equal(S.total(), paid); assert.equal(S.bill(), paid);
  w.forward(20 * 86400000); await w.join(t, ana, w.as("leo"), { kind: "premium" }); await w.join(t, ana, w.as("mia")); assert.equal(S.total(), paid); assert.equal(S.bill(), paid);
  assert.equal((await ana.post("/team/" + t.id + "/seats", { seats: seats(1, 2) })).status, 200); assert.equal(S.bill(), 27500);
  w.forward(11 * 86400000); S.renew(); assert.equal(S.total(), paid + 27500); v = (await ana.get("/team/" + t.id + "?fresh=1")).d; assert.deepEqual([v.seats.spare.standard, v.seats.spare.premium], [0, 0]);
}));

test("by the year, and the most people", () => team(async (w, ana, S) => {
  const f = (await ana.post("/team", NEW(TEAM.max - 2, 2, "year"))).d.form; assert.deepEqual(lines(S.sessions[0]), ["team_standard_year x98", "team_premium_year x2"]); S.pay(f.id); assert.equal(S.total(), 98 * 25000 + 2 * 125000);
  for (const x of [seats(100, 1), seats(0, 1), seats(1, -1), seats(1, "x"), {}, "9", null]) assert.equal((await ana.post("/team", { every: "month", seats: x, form: true })).status, 400, JSON.stringify(x)); assert.equal(S.sessions.length, 1);
}));

test("a team's page: whose it is, two tabs, open too long, a payment that was just made", () => team(async (w, ana, S) => {
  const bob = w.as("bob"), a = (await ana.post("/team", NEW(2, 1))).d.form, his = (await bob.post("/team", NEW(1, 1))).d.form, ch = (p, f, n = 5) => p.post("/team/recheckout", { session: f.id, every: "month", seats: seats(n, 1) });
  let r = await ch(bob, a); assert.equal(r.status, 409); assert.equal(r.d.why, "old"); assert.equal((await ch(w.as("eva"), a)).d.why, "old"); assert.equal((await ch(ana, his)).d.why, "old"); assert.equal((await ch(ana, { id: "cs_9/expire" })).d.why, "old");
  assert.deepEqual(lines(S.sessions[0]), ["team_standard_month x2", "team_premium_month x1"]); assert.deepEqual(lines(S.sessions[1]), ["team_standard_month x1", "team_premium_month x1"]);
  const b = (await ana.post("/team", NEW(2, 1))).d.form; assert.notEqual(a.id, b.id); assert.equal(S.pay(a.id), false); assert.equal((await ch(ana, a)).d.why, "old"); assert.equal((await ch(ana, b)).status, 200);
  w.forward(32 * 60000); assert.equal((await ch(ana, b)).d.why, "old"); const c = (await ana.post("/team", NEW(1, 1))).d.form; S.pay(c.id);
  assert.equal((await ch(ana, c)).d.why, "have"); r = await ana.post("/team", NEW(9, 1)); assert.equal(r.status, 409); assert.equal(r.d.why, "made"); assert.equal(S.subs.length, 1); assert.equal(S.total(), 15000);
}));

test("Stripe can't be reached: said, nothing charged, and the next try works", () => team(async (w, ana, S) => {
  S.down = true; assert.equal((await ana.post("/team", NEW(1, 1))).status, 503); S.down = false; const f = (await ana.post("/team", NEW(1, 1))).d.form; assert.ok(f.id);
  S.down = true; assert.equal((await ana.post("/team/recheckout", { session: f.id, every: "month", seats: seats(3, 1) })).status, 503); S.down = false;
  assert.equal((await ana.post("/team/recheckout", { session: f.id, every: "month", seats: seats(3, 1) })).status, 200); assert.deepEqual(lines(S.sessions.at(-1)), ["team_standard_month x3", "team_premium_month x1"]); assert.equal(S.total(), 0);
}));

test("a team on Stripe's page: without the key, from the desktop app, and with the seats chosen", async () => {
  await team(async (w, ana, S) => { assert.equal((await ana.get("/team")).d.prices.form, undefined); const r = await ana.post("/team", NEW(3, 1)); assert.match(r.d.url, /checkout\.stripe\.com/); assert.deepEqual(lines(S.sessions[0]), ["team_standard_month x3", "team_premium_month x1"]); }, { STRIPE_PUBLISHABLE_KEY: "" });
  await team(async (w, ana) => { assert.match((await ana.post("/team", { every: "month", form: true, app: true })).d.url, /checkout\.stripe\.com/); });
  await team(async (w, ana) => { assert.match((await ana.post("/team", { every: "month" })).d.url, /checkout\.stripe\.com/); });
});

test("the safety headers let Stripe in at the two payment addresses only, in a browser only, and only while the form is used", async () => {
  const env = { ...planEnv("on", ON), ASSETS: { fetch: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) } }, csp = async (path, e = env, headers = {}) => (await servePage(new Request("https://gofarther.dev" + path, { headers }), e)).headers.get("content-security-policy");
  const plain = await csp("/plans"); assert.ok(!/stripe/.test(plain)); assert.match(plain, /script-src 'self';/);
  for (const p of ["/plans/pay", "/plans/pay?plan=pro", "/team/new", "/team/new/", "/team/new?paid=1"]) {
    const c = await csp(p), d = Object.fromEntries(c.split("; ").map((x) => [x.split(" ")[0], x.split(" ").slice(1)]));
    assert.deepEqual(d["script-src"], ["'self'", "https://js.stripe.com", "https://*.js.stripe.com"]); assert.deepEqual(d["frame-src"], ["'self'", "https://js.stripe.com", "https://*.js.stripe.com", "https://hooks.stripe.com"]); assert.deepEqual(d["connect-src"], ["'self'", "https://api.stripe.com", "wss://api.x.ai"]);
    assert.equal(c.split("; ").length, Object.keys(d).length, "nothing said twice"); for (const k of ["frame-ancestors", "object-src", "base-uri", "form-action", "img-src", "default-src"]) assert.ok(plain.includes(k + " " + d[k].join(" ")), k);
  }
  for (const p of ["/", "/plans", "/team", "/team/billing", "/settings/plan", "/gloopy/team/new", "/coder.js", "/plans/pay/x"]) assert.equal(await csp(p), plain, p);
  assert.equal(await csp("/team/new", env, DESK), plain); assert.equal(await csp("/team/new", env, PHONE), plain); assert.equal(await csp("/team/new", { ...env, STRIPE_PUBLISHABLE_KEY: "" }), plain); assert.equal(await csp("/team/new", { ...env, STRIPE_MANAGED: "on" }), plain);
  assert.ok(!/stripe/.test(await csp("/pane"))); assert.match(payCsp(plain), /js\.stripe\.com/);
});
