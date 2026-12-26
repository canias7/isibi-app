// MEMBERSHIPS AT THEIR LIMITS (2026-12-25): every price and change, both sides of each limit, news of payments in every order, and
// that nobody is charged for what they can't stop. Against the pretend payment service; no network, no key.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { reconcile } from "../src/plan-stripe.mjs";
import { gate } from "../src/plan-meter.mjs";
import { account } from "../src/plan-ledger.mjs";
import { PLANS, EVERY, PLAN, priceOf, moveOf, canSell, plansOn, freeEmail } from "../src/plan-config.mjs";
import { planEnv, KEYS } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const DAY = 86400000;
function setup(mode = "on", more = {}) {
  const env = planEnv(mode, more), S = fakeStripe(), kept = new Map();
  env.CODER_BUCKET = { get: async (k) => (kept.has(k) ? { text: async () => kept.get(k) } : null), put: async (k, v) => { kept.set(k, v); }, delete: async (k) => { kept.delete(k); } };
  const as = (id = "u1", email = "a@x.test") => async (what, body, { ua = "Chrome", method, raw } = {}) => {
    const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: method || (body !== undefined || raw ? "POST" : "GET"), ...(raw ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}), headers: { "user-agent": ua } }), env, null, { authUser: async () => (id ? { id, email } : null), coderAllowed: () => true }, { fetchFn: S.fetch });
    return { status: r.status, d: await r.json() };
  };
  const news = async (o, x) => (await handlePlan(await S.news(o, x), env, null, {}, { fetchFn: S.fetch })).status;
  const later = (uid = "u1") => { const t = env.PLAN_ACCOUNT.all.get(uid).it.s.tries; for (const x of t) x.at -= 20_000; };
  return { env, S, me: as(), as, news, kept, later };
}
const plan = (p, every = "month", more = {}) => ({ kind: "plan", plan: p, every, ...more });
async function buy(t, what = plan("pro"), me = t.me) { const r = await me("/checkout", what); assert.equal(r.status, 200, JSON.stringify(r.d)); const c = t.S.pay(r.d.url); assert.ok(c, "paid"); assert.equal(await t.news(t.S.sessions.at(-1)), 200); return c; }
const use = async (t, share, plan_ = "pro", uid = "u1") => { const cents = PLANS.find((p) => p.id === plan_).cents, id = "x" + Math.random(); await account(t.env, uid, "open", { id, est: 1 }); await account(t.env, uid, "close", { id, ticks: cents * 1e8 * share }); };

test("every price, by the month and the year; a year is ten months; each sold at the price the page shows", async () => {
  const want = { pro: ["$20", "$200", 2000, 20000], max: ["$100", "$1,000", 10000, 100000], ultra: ["$200", "$2,000", 20000, 200000] };
  const t = setup(), v = (await t.me("")).d; assert.equal(v.save, 17); assert.deepEqual(v.plans.map((p) => p.id), Object.keys(want));
  for (const p of v.plans) { assert.deepEqual([p.price.month, p.price.year], want[p.id].slice(0, 2)); assert.deepEqual(EVERY.map((e) => priceOf(p.id, e)), want[p.id].slice(2)); }
  assert.deepEqual([v.team.price.month, v.team.price.year, v.team.most], ["$100", "$1,000", 100]);
  let i = 0;
  for (const p of PLANS) for (const e of EVERY) { const uid = "b" + i++, me = t.as(uid, uid + "@x.test"), c = await buy(t, plan(p.id, e), me); assert.equal(c.amount, priceOf(p.id, e)); const m = (await me("")).d; assert.equal(m.state, "active"); assert.deepEqual([m.plan.id, m.plan.every], [p.id, e]); }
});

test("every change from every plan: nothing sold twice, more is paid at once, less waits", async () => {
  for (const a of PLANS) for (const ae of EVERY) for (const b of PLANS) for (const be of EVERY) {
    const t = setup(); await buy(t, plan(a.id, ae)); const n = t.S.charges.length, move = moveOf({ plan: a.id, every: ae }, { plan: b.id, every: be }), r = await t.me("/change", { plan: b.id, every: be }), say = [a.id, ae, b.id, be, move].join(" ");
    if (move === "same") assert.equal(r.status, 409, say);
    else if (move === "now") { assert.match(r.d.url, /^https:\/\/billing\.stripe\.com\//, say); assert.equal(t.S.charges.length, n); assert.ok(t.S.confirm(r.d.url) >= 0); await reconcile(t.env, "u1", { fetchFn: t.S.fetch }); const v = (await t.me("")).d; assert.deepEqual([v.plan.id, v.plan.every], [b.id, be], say); }
    else { assert.equal(r.status, 200, say); assert.equal(t.S.charges.length, n, "nothing charged now: " + say); assert.deepEqual([r.d.plan.id, r.d.next.id, r.d.next.every], [a.id, b.id, be], say); }
    assert.equal(t.S.subs.length, 1, say);
  }
});

test("asked for with nonsense: plain words, nothing made at the payment service", async () => {
  const t = setup();
  for (const b of [{}, null, [], "x", 7, plan(""), plan("PRO"), plan("free"), plan("team"), plan("__proto__"), plan("pro", "week"), plan("pro", ""), plan(["pro"]), { kind: "plan", plan: "pro" }, { kind: "x" }, plan("pro ".repeat(5000)), plan("💥"), plan("שלום")]) for (const at of ["/checkout", "/change"]) { const r = await t.me(at, b); assert.equal(r.status, 400, at + JSON.stringify(b).slice(0, 40)); assert.equal(r.d.error, "Pick a plan."); }
  assert.equal((await t.me("/checkout", undefined, { raw: "{not json" })).status, 400);
  assert.equal((await t.me("/checkout", undefined, { method: "GET" })).status, 405); assert.equal((await t.me("/nothing", {})).status, 404);
  assert.equal(t.S.asked.length, 0); assert.equal((await t.as("")("")).status, 401);
  for (const at of ["/change", "/stay", "/cancel", "/resume"]) assert.equal((await t.me(at, plan("max"))).status, 409, at);
  assert.equal((await t.me("/portal", {})).d.error, "There are no receipts yet.");
});

test("packs: the most a month from $10 to $200, to the cent, and never one more than it", async () => {
  const t = setup(); await buy(t);
  for (const cap of [999, 20001, 0, -1000, 1000.5, "many", NaN, 1e12, {}, [1000, 2000]]) assert.equal((await t.me("/more", { cap })).status, 400, String(cap));
  for (const cap of [1000, 1001, 19999, 20000]) assert.equal((await t.me("/more", { on: true, cap })).d.more.cap, cap);
  assert.equal((await t.me("/more", { on: "yes" })).d.more.on, true, "only a real yes or no counts");
  await t.me("/more", { cap: 2999 });
  await buy(t, { kind: "pack" }); t.later(); await buy(t, { kind: "pack" }); t.later();
  assert.equal((await t.me("/checkout", { kind: "pack" })).d.why, "cap"); await t.me("/more", { cap: 3000 }); assert.equal((await t.me("/checkout", { kind: "pack" })).status, 200);
  assert.equal(t.S.charges.filter((c) => c.amount === 1000).length, 2);
});

test("80% says so, 100% stops new work, a week's part stops at two fifths; what is running is not cut", async () => {
  const t = setup(); await buy(t); const v = async () => (await t.me("")).d, stop = () => gate(t.env, "u1", "a@x.test");
  await use(t, PLAN.weekShare * 0.79); assert.equal((await v()).week.used, 79); assert.equal((await v()).notice, 80);
  await use(t, PLAN.weekShare * 0.015); assert.equal((await v()).week.used, 80); assert.equal(await stop(), null);
  await use(t, PLAN.weekShare * 0.19); assert.equal((await v()).week.used, 99); assert.equal(await stop(), null);
  await use(t, PLAN.weekShare * 0.006); const x = await v(); assert.equal(x.week.used, 100); assert.equal(x.stopped.which, "week"); assert.equal((await stop()).status, 402);
  assert.ok(x.month.used >= 39 && x.month.used <= 41, "the month is not gone: " + x.month.used);
  assert.ok(!/\$|token|cost/i.test(x.stopped.words.replace(/\$\d+/g, "")), x.stopped.words);
});

test("300 calls ended at the same moment, each told twice, are counted once each", async () => {
  const t = setup(); await buy(t); const one = 2000e8 / 1000;
  await Promise.all(Array.from({ length: 300 }, (_, i) => account(t.env, "u1", "open", { id: "c" + i, est: 1 })));
  await Promise.all(Array.from({ length: 600 }, (_, i) => account(t.env, "u1", "close", { id: "c" + (i % 300), ticks: one })));
  assert.equal(t.env.PLAN_ACCOUNT.of("u1").month.used, 300 * one); assert.equal((await t.me("")).d.month.used, 30);
});

test("two weeks of grace after a card that failed: to the last second, and paid late it goes on", async () => {
  const t = setup(); await buy(t); const end = t.S.subs[0].items.data[0].current_period_end * 1000; t.S.renew(false); await t.news(t.S.subs[0]);
  const at = async (ms) => (await account(t.env, "u1", "view", {}, end + ms)).view.state;
  assert.equal(await at(14 * DAY - 1000), "past_due"); assert.equal(await at(14 * DAY), "unpaid"); assert.equal((await t.me("/checkout", plan("pro"))).status, 409, "no second plan beside one being sorted out");
  t.S.subs[0].status = "active"; await t.news(t.S.subs[0]); assert.equal(await at(15 * DAY), "active");
});

test("news of a payment: twice at once, late, out of order, forged, broken, enormous", async () => {
  const t = setup(); await buy(t); const s = t.S.subs[0], post = async (body, sig) => (await handlePlan(new Request("https://gofarther.dev/api/coder/plan/webhook", { method: "POST", body, headers: sig ? { "stripe-signature": sig } : {} }), t.env, null, {}, { fetchFn: t.S.fetch })).status;
  const good = await t.S.news(s), body = await good.text(), sig = good.headers.get("stripe-signature");
  assert.equal(await post(body, sig), 200); assert.equal(await post(body.replace("sub_", "sub-"), sig), 400);
  for (const bad of ["", "t=1", "v1=" + "0".repeat(64), "t=x,v1=y", sig.replace(/v1=./, "v1=g"), sig.replace(/t=\d+/, "t=" + Math.floor(Date.now() / 1000 + 5)), "a".repeat(5000)]) assert.equal(await post(body, bad), 400, bad.slice(0, 30));
  assert.equal(await t.news(s, { at: Date.now() - 299_000 }), 200); assert.equal(await t.news(s, { at: Date.now() - 302_000 }), 400); assert.equal(await t.news(s, { at: Date.now() + 303_000 }), 400);
  assert.equal(await post("x".repeat(1_000_001), sig), 413);
  await Promise.all(Array.from({ length: 20 }, () => t.news(s, { eid: "evt_same" }))); const v = (await t.me("")).d; assert.equal(v.state, "active"); assert.equal(v.packs.count, 0); assert.equal(t.S.subs.length, 1);
  assert.equal(await t.news({ object: "subscription", customer: "../x" }), 200); assert.equal(await t.news({ object: "subscription", customer: "cus_nobody" }), 200); assert.equal(await t.news({}), 200);
  // (Somebody else's customer that claims to be this account's says nothing about it.)
  t.S.customers.cus_evil = { id: "cus_evil", object: "customer", metadata: { uid: "u1" } }; assert.equal(await t.news({ object: "subscription", customer: "cus_evil", status: "canceled" }), 200); assert.equal((await t.me("")).d.state, "active");
});

test("a payment the bank is looking into: the plan can still be cancelled, so it is never charged again", async () => {
  const t = setup(), c = await buy(t); t.S.fight(c, "needs_response"); await t.news(c);
  let v = (await t.me("")).d; assert.equal(v.state, "disputed"); assert.equal(v.stops, undefined);
  assert.equal((await t.me("/resume", {})).status, 409);
  const r = await t.me("/cancel", {}); assert.equal(r.status, 200, r.d.error); assert.equal(t.S.subs[0].cancel_at_period_end, true); assert.equal(r.d.state, "disputed"); assert.equal(r.d.stops, true);
  t.S.fight(c, "won"); await t.news(c); v = (await t.me("")).d; assert.equal(v.state, "ending", "won back: what was paid for is there until its end"); assert.equal(v.stops, undefined);
  // (Its renewal failed as well: ended now, so the card isn't tried again.)
  const u = setup(), d = await buy(u); u.S.renew(false); u.S.fight(d, "needs_response"); await u.news(d); assert.equal((await u.me("")).d.state, "disputed"); await u.me("/cancel", {}); assert.equal(u.S.subs[0].status, "canceled");
});

test("an account made free while it still pays is told, and can stop paying", async () => {
  const t = setup("on", { CODER_FREE_USERS: "free@x.test" }), me = t.as("u1", "a@x.test"), free = t.as("u1", "free@x.test"); await buy(t, plan("pro"), me);
  let v = (await free("")).d; assert.equal(v.state, "free"); assert.equal(v.pays, true); assert.equal(v.plan.name, "Pro"); assert.equal(await gate(t.env, "u1", "free@x.test"), null);
  v = (await free("/cancel", {})).d; assert.equal(v.state, "free"); assert.equal(v.pays, undefined); assert.equal(t.S.subs[0].cancel_at_period_end, true);
  assert.equal((await t.as("u2", "free@x.test")("")).d.pays, undefined);
});

test("the pay button pressed in the app and on the website in the same moment: both get a page, and one is left to pay on", async () => {
  const t = setup(), a = await t.me("/checkout", plan("pro", "month", { app: true })), b = await t.me("/checkout", plan("pro"));
  assert.equal(a.status, 200); assert.equal(b.status, 200, b.d.error); assert.equal(t.S.pay(a.d.url), false); assert.ok(t.S.pay(b.d.url)); assert.equal(t.S.subs.length, 1);
  const again = await t.me("/checkout", plan("pro")); assert.equal(again.status, 409);
});

test("two different plans asked for in the very same moment, on a slow line: never two pages that can both be paid", async () => {
  for (let i = 0; i < 25; i++) {
    const t = setup(), slow = async (u, o) => { await new Promise((ok) => setTimeout(ok, Math.random() * 3)); const r = await t.S.fetch(u, o); await new Promise((ok) => setTimeout(ok, Math.random() * 3)); return r; };
    const ask = async (b) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan/checkout", { method: "POST", body: JSON.stringify(b) }), t.env, null, { authUser: async () => ({ id: "u1", email: "a@x.test" }), coderAllowed: () => true }, { fetchFn: slow }); return { status: r.status, d: await r.json() }; };
    const r = await Promise.all([ask(plan("pro")), ask(plan("max", "year")), ask(plan("ultra"))]), open = t.S.sessions.filter((s) => s.status === "open");
    assert.equal(open.length, 1); assert.ok(r.some((x) => x.d.url === open[0].url), "whoever has the page that is left was given it"); for (const x of r) if (x.status !== 200) assert.match(x.d.error, /Another payment page was opened/);
  }
});

test("the exempt list is the emails written out, whatever their letters; never a word that means everybody", () => {
  const env = { CODER_USERS: "Owner@X.test, everyone", CODER_FREE_USERS: "a@x.test,  b@x.test ,," };
  for (const e of ["owner@x.test", "OWNER@x.test", "a@x.test"]) assert.equal(freeEmail(env, e), true, e);
  for (const e of ["", null, undefined, "everyone", "x@x.test", "a@x.test.evil", "xa@x.test"]) assert.equal(freeEmail(env, e), false, String(e));
});

test("off: shut on every address, whatever is sent; the payment service's news alone is still taken", async () => {
  for (const mode of ["off", "", "ON!", "true"]) { const t = setup(mode); assert.deepEqual((await t.me("")).d, { ok: true, on: false }); for (const at of ["/checkout", "/change", "/stay", "/cancel", "/resume", "/portal", "/more", "/contact"]) assert.equal((await t.me(at, plan("pro"))).status, 404, mode + at); assert.equal(t.S.asked.length, 0); assert.equal(await gate(t.env, "u1", "a@x.test"), null); }
  for (const k of Object.keys(KEYS)) { const env = planEnv("on", { [k]: "" }); assert.equal(plansOn(env) && canSell(env), false, "on without " + k); }
  const t = setup("off"); assert.equal(await t.news({}), 200);
});

test("Contact sales: every box at its limit and past it", async () => {
  const t = setup(); assert.equal((await t.me("/contact", {})).status, 400); assert.equal((await t.me("/contact", { message: "   " })).status, 400); assert.equal((await t.me("/contact", { message: "hi", email: "nope" })).status, 400);
  const over = await t.me("/contact", { message: "é".repeat(4000) + "THE END" }); assert.equal(over.status, 400, "said, never cut"); assert.equal(t.kept.size, 0);
  const r = await t.me("/contact", { message: "é".repeat(4000), name: "Ana\n\nAnswer to: evil@x.test", company: "שלום 🎂", people: "150" }); assert.equal(r.status, 200, r.d.error);
  const kept = [...t.kept.values()].join("\n"); assert.ok(kept.includes("שלום 🎂")); assert.ok(kept.includes("é".repeat(4000))); assert.ok(!/\\nAnswer to: evil/.test(kept), "a name can't write a line of its own");
});
