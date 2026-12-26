// MEMBERSHIPS, FROM THE BUG HUNT (2026-12-26), against the pretend Stripe: one test for each bug found in paying, and limits not tried before.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePlan } from "../src/plan-routes.mjs";
import { closePlan, teamPaid, truth } from "../src/plan-stripe.mjs";
import { teamTruth } from "../src/team-stripe.mjs";
import { lineDue, lineStart, lineOver } from "../src/plan-lines.mjs";
import { account, fresh, running, addMonths, open, close, spend, sweep, apply, LOST_MS, LATE_NEWS_MS } from "../src/plan-ledger.mjs";
import { PLAN, TICKS, dollars, monthOf, tokensCost, LONG_FROM } from "../src/plan-config.mjs";
import { callKind, stopWords } from "../src/plan-meter.mjs";
import { voicePass, readPass, VOICE_PASS_MS } from "../src/plan-voice.mjs";
import { planEnv, member } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const DAY = 86400000;
function setup() {
  const env = planEnv(), S = fakeStripe(), kept = new Map(); env.CODER_BUCKET = { get: async (k) => (kept.has(k) ? { text: async () => kept.get(k) } : null), put: async (k, v) => { kept.set(k, v); } };
  const me = async (what, body) => { const r = await handlePlan(new Request("https://gofarther.dev/api/coder/plan" + what, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "a@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch }); return { status: r.status, d: await r.json() }; };
  return { env, S, me, kept };
}
const PRO = { kind: "plan", plan: "pro", every: "month" }, plan = (p, every = "month") => ({ kind: "plan", plan: p, every });
const buy = async (t, what = PRO) => { const r = await t.me("/checkout", what); assert.equal(r.status, 200, JSON.stringify(r.d)); const c = t.S.pay(r.d.url); await t.me("?fresh=1"); return c; };

test("Buy more: a monthly limit that is refused leaves the switch as it was", async () => {
  const t = setup(); await buy(t);
  assert.equal((await t.me("/more", { on: true, cap: 5 })).status, 400); assert.equal((await t.me("")).d.more.on, false);
  await t.me("/more", { on: true, cap: 2000 }); assert.equal((await t.me("/more", { on: false, cap: 20001 })).status, 400); assert.deepEqual((await t.me("")).d.more, { on: true, cap: 2000, spent: 0 });
});

test("cancelled before the news came: what is true at the payment service now decides", async () => {
  // Its renewal failed and nobody said: it ends now, so the card is not tried again.
  const t = setup(); await buy(t); const s = t.S.subs[0]; t.S.renew(false);
  assert.equal((await t.me("/cancel", {})).status, 200); assert.equal(s.status, "canceled");
  // It ended there and nobody said: plain words, and the page is right afterwards.
  for (const what of ["/cancel", "/resume", "/stay"]) { const u = setup(); await buy(u); u.S.subs[0].status = "canceled"; const r = await u.me(what, {}); assert.equal(r.status, 409, what); assert.match(r.d.error, /nothing to change/); assert.equal((await u.me("")).d.state, "ended"); }
});

test("a customer the payment service has deleted: a plan can be bought again, and the account can be deleted", async () => {
  const gone = (t) => { const id = t.S.subs[0].customer; t.S.customers[id] = { id, object: "customer", deleted: true }; t.S.subs[0].status = "canceled"; const f = t.S.fetch; t.S.fetch = async (u, i = {}) => (new URLSearchParams(i.method === "POST" ? i.body : new URL(u).search).get("customer") === id ? Response.json({ error: { code: "resource_missing" } }, { status: 400 }) : f(u, i)); return id; };
  const t = setup(); await buy(t); const old = gone(t); await buy(t, plan("max")); const v = (await t.me("")).d; assert.deepEqual([v.state, v.plan.id], ["active", "max"]); assert.notEqual(t.S.subs.at(-1).customer, old);
  const u = setup(); await buy(u); gone(u); await closePlan(u.env, "u1", { fetchFn: u.S.fetch }); assert.equal((await account(u.env, "u1", "who")).customer, "");
});

test("credit moved to a team is what the entries add up to, for each currency, and once when cut off half way", async () => {
  const t = setup(); await buy(t, plan("max")); const mine = t.S.subs[0].customer, rows = { [mine]: [], cus_team: [] }, keys = new Set(); let cut = true;
  const f = async (u, i = {}) => {
    const m = /\/customers\/(\w+)\/balance_transactions/.exec(u), credit = t.S.credit || 0;
    // (An amount owed is above nothing, a credit below it; the total a customer shows for each currency is the other way round.)
    if (m && i.method === "GET") return Response.json({ data: [...rows[m[1]]].reverse(), has_more: false });
    if (m) { if (m[1] === mine && cut) throw new Error("cut"); const b = new URLSearchParams(i.body), k = i.headers["idempotency-key"]; if (!keys.has(k)) { keys.add(k); rows[m[1]].push({ id: "t" + keys.size, amount: Number(b.get("amount")), currency: b.get("currency") }); } return Response.json({ id: "x" }); }
    const r = await t.S.fetch(u, i); if ((t.S.credit || 0) > credit) rows[mine].push({ id: "a", amount: -(t.S.credit - credit), currency: "usd" }, { id: "b", amount: 300, currency: "eur" });
    if (/\/customers\/\w+\?expand/.test(u)) return Response.json({ ...(await r.json()), invoice_credit_balance: { usd: t.S.credit, eur: -300 } }); return r;
  };
  const o = { to: "cus_team", fetchFn: f }; await assert.rejects(teamPaid(t.env, "u1", o)); cut = false;
  assert.equal((await teamPaid(t.env, "u1", o)).moved, true); assert.equal((await teamPaid(t.env, "u1", o)).moved, false);
  assert.deepEqual(rows.cus_team.map((x) => [x.currency, x.amount]), [["usd", -t.S.credit]]); assert.equal(rows[mine].filter((x) => x.currency === "usd").reduce((a, x) => a + x.amount, 0), 0);
});

test("a payment the bank took back and that is being appealed is still fought over: its pack holds nothing", async () => {
  const t = setup(); await buy(t); await t.me("/more", { on: true, cap: 2000 }); const c = await buy(t, { kind: "pack" }); assert.equal((await t.me("")).d.packs.count, 1);
  for (const st of ["needs_response", "under_review", "lost", "appeal_needs_response", "appeal_under_review"]) { t.S.fight(c, st); assert.equal((await t.me("?fresh=1")).d.packs.count, 0, st); }
  for (const st of ["won", "warning_needs_response", "warning_under_review", "warning_closed"]) { t.S.fight(c, st); assert.equal((await t.me("?fresh=1")).d.packs.count, 1, st); }
  const first = t.S.charges[0]; t.S.fight(first, "appeal_under_review"); assert.equal((await truth(t.env, first.customer, { fetchFn: t.S.fetch })).sub.status, "disputed");
  Object.assign(t.S.sessions[1].metadata, { kind: "teampack", person: "p", count: "1" }); t.S.fight(c, "appeal_needs_response"); assert.equal((await teamTruth(t.env, c.customer, { fetchFn: t.S.fetch })).packs[0].gone, true);
});

test("a meeting booked for later begins only when what it can cost is left, and holds that from then", async () => {
  const env = await member(planEnv()), now = Date.now(), m = { uid: "u1", id: "m1", kind: "meeting", email: "a@x.test", joinAt: now + 3600_000 }, week = monthOf("pro") * PLAN.weekShare, rec = () => env.PLAN_ACCOUNT.of("u1");
  const use = async (n) => { await account(env, "u1", "open", { id: "z" + n, est: 1 }); await account(env, "u1", "close", { id: "z" + n, ticks: n }); };
  assert.equal(await lineStart(env, m, 10_800, now), ""); assert.equal(rec().open["line-m1"].est, 0);
  await use(week - dollars(0.65)); assert.equal(await lineDue(env, m), "", "exactly enough"); assert.equal(rec().open["line-m1"].est, dollars(0.65));
  assert.equal((await account(env, "u1", "may")).ok, false, "its place is held"); await lineOver(env, { ...m, cost: 0 });
  await lineStart(env, { ...m, id: "m2" }, 10_800, now); await use(1); assert.match(await lineDue(env, { ...m, id: "m2" }), /^This needs more than what is left of this week's part/); assert.equal(rec().month.used, week - dollars(0.65) + 1);
  // (One not known of is asked about as before; one that can't be asked about goes on.)
  assert.equal(await lineDue(env, { ...m, id: "m3" }), ""); env.PLAN_ACCOUNT.fail = true; assert.equal(await lineDue(env, { ...m, id: "m2" }), "");
});

test("Contact sales: every box takes its limit whole, and one over is said, never cut", async () => {
  const max = { name: 100, company: 120, people: 40, message: 4000 }, full = Object.fromEntries(Object.entries(max).map(([k, n]) => [k, "x".repeat(n - 1) + "Z"]));
  const t = setup(); assert.equal((await t.me("/contact", { ...full, email: "a@" + "b".repeat(196) + ".cd" })).status, 400);
  const ok = await t.me("/contact", { ...full, email: "a@" + "b".repeat(195) + ".cd" }); assert.equal(ok.status, 200, ok.d.error); const kept = [...t.kept.values()].join("\n"); for (const v of Object.values(full)) assert.ok(kept.includes(v), v.length + " kept whole");
  for (const [k, n] of Object.entries(max)) { const r = await t.me("/contact", { message: "hi", [k]: "x".repeat(n + 1) }); assert.equal(r.status, 400, k); assert.match(r.d.error, new RegExp("at most " + n.toLocaleString("en-US") + " characters")); }
  for (const message of [null, 7, "", " \n "]) assert.equal((await t.me("/contact", { message })).status, message === 7 ? 200 : 400, String(message));
});

test("the ledger at its limits: late news, lost calls, work that may finish, what is kept", () => {
  const now = Date.UTC(2027, 0, 31, 12), sub = (x = {}) => ({ id: "s", status: "active", plan: "pro", every: "month", start: now, end: now + 30 * DAY, ...x }), mk = (x) => { const s = { ...fresh(), customer: "c" }; apply(s, { seq: 1, customer: "c", sub: sub(x) }, now); return s; };
  let s = mk(); assert.equal(running(s, s.sub.end + LATE_NEWS_MS - 1), "active"); assert.equal(running(s, s.sub.end + LATE_NEWS_MS), "");
  s = mk({ status: "ending" }); assert.equal(running(s, s.sub.end - 1), "ending"); assert.equal(running(s, s.sub.end), "");
  s = mk(); open(s, { id: "a", est: 70 }, now); sweep(s, now + LOST_MS); assert.ok(s.open.a); sweep(s, now + LOST_MS + 1); assert.equal(s.open.a, undefined); assert.equal(s.month.used, 70); close(s, { id: "a", ticks: 9 }, now + LOST_MS + 2); assert.equal(s.month.used, 70, "never twice");
  const full = (over) => { const x = mk(); open(x, { id: "w", est: 1, turn: "t" }, now); close(x, { id: "w", ticks: monthOf("pro") * PLAN.weekShare + over }, now); return x; };
  assert.equal(open(full(PLAN.finishOver - 1), { id: "b", est: 1, turn: "t" }, now + 1).ok, true); assert.equal(open(full(PLAN.finishOver), { id: "b", est: 1, turn: "t" }, now + 1).ok, false);
  assert.equal(open(full(0), { id: "b", est: 1, turn: "t" }, now + PLAN.finishMs - 1).ok, true); assert.equal(open(full(0), { id: "b", est: 1, turn: "t" }, now + PLAN.finishMs).ok, false); assert.equal(open(full(0), { id: "b", est: 1, turn: "other" }, now + 1).ok, false);
  s = mk(); for (let i = 0; i < 70; i++) spend(s, 1, now + i * DAY); assert.equal(Object.keys(s.days).length, 62);
  for (let i = 0; i < 65; i++) open(s, { id: "o" + i, est: 1, turn: "t" + i }, now + i); sweep(s, now + 70); assert.equal(Object.keys(s.turns).length, 60); assert.ok(s.turns.t64 && !s.turns.t0);
  for (const bad of [-5, "x", NaN, Infinity, undefined]) { const x = mk(); open(x, { id: "q", est: bad }, now); close(x, { id: "q", ticks: bad }, now); assert.equal(x.month.used, 0, String(bad)); }
  assert.deepEqual([1, 2, 12, 13].map((k) => new Date(addMonths(now, k)).toISOString().slice(0, 10)), ["2027-02-28", "2027-03-31", "2028-01-31", "2028-02-29"]);
});

test("a guess at its edges: the long price, how many pictures, how long a video", () => {
  assert.equal(tokensCost("grok-4.7", { input: LONG_FROM - 1 }), Math.round((LONG_FROM - 1) * 2 * TICKS / 1e6)); assert.equal(tokensCost("grok-4.7", { input: LONG_FROM }), LONG_FROM * 4 * TICKS / 1e6);
  const of = (path, b) => callKind("https://api.x.ai/v1" + path, { method: "POST", body: JSON.stringify(b) }).est;
  for (const [n, k] of [[undefined, 1], [0, 1], [1, 1], [10, 10], [11, 10], ["x", 1]]) assert.equal(of("/images/generations", { n }), dollars(0.04) * k, String(n));
  for (const [d, k] of [[undefined, 8], [1, 1], [30, 30], [31, 30], ["x", 8]]) assert.equal(of("/videos/generations", { duration: d }), dollars(0.08) * k, String(d));
  for (const which of ["none", "week", "month", "past_due", "stopped", "ended", undefined]) { const w = stopWords({ which, resetsAt: which === "week" ? Date.UTC(2027, 0, 8) : 0 }); assert.ok(w.length > 20 && !/undefined|NaN|\$/.test(w), w); }
});

test("a voice pass: good to its last moment, not after, and not with a letter changed", async () => {
  const env = { ...planEnv(), CODER_TOKEN_KEY: "k".repeat(32) }, now = Date.now(), { token } = await voicePass(env, "u1", "grok-voice", now);
  assert.deepEqual(await readPass(env, token, now + VOICE_PASS_MS - 1), { uid: "u1", model: "grok-voice" }); assert.equal(await readPass(env, token, now + VOICE_PASS_MS), null);
  for (const bad of ["", null, "x", token + "a", "A" + token.slice(1), token.slice(0, -1) + (token.endsWith("A") ? "Q" : "A")]) assert.equal(await readPass(env, bad, now), null); assert.equal(await voicePass({ ...env, CODER_TOKEN_KEY: "k".repeat(31) }, "u1", "m"), null);
});
