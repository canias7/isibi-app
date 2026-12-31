// A TEAM'S MONEY, looked over once more (2026-12-31): what a team is charged after a declined card, a seat left empty, news that comes late,
// another admin. A pretend Stripe that charges and gives back as the real one does (team-fakes.mjs), the real Worker in front.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { account } from "../src/plan-ledger.mjs";

const DAY = 86400000;
const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
/** Stripe's news, signed as Stripe signs it. */
let told = 0;
const news = async (w, type = "customer.subscription.updated", object = {}, was) => {
  const body = JSON.stringify({ id: "evt_m" + ++told, type, created: Math.floor(Date.now() / 1000) + 5, data: { object: { object: "subscription", customer: w.stripe.subs.at(-1).customer, ...object }, ...(was ? { previous_attributes: was } : {}) } }), t = Math.floor(Date.now() / 1000);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_fake"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), v = Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t + "." + body))).toString("hex");
  return (await w.fetch(new Request("https://coder.test/api/coder/plan/webhook", { method: "POST", body, headers: { "stripe-signature": "t=" + t + ",v1=" + v } }))).status;
};
const seats = (standard, premium) => ({ standard, premium });
const out = (w, t, ana, p) => ana.post("/team/" + t.id + "/remove", { uid: p.id });
/** How many seats the team has from the next bill on, said by its admin. */
const change = (ana, t, standard, premium, more = {}) => ana.post("/team/" + t.id + "/seats", { seats: seats(standard, premium), ...more });

run("a card declined for somebody invited leaves the next bill as it was", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana); for (const n of ["leo", "mia"]) await w.join(t, ana, w.as(n));
  await out(w, t, ana, w.as("mia")); assert.equal(w.stripe.bill(), 17500, "her seat stays, empty"); assert.equal((await change(ana, t, 1, 1)).status, 200); assert.equal(w.stripe.bill(), 15000);
  w.stripe.refuse = true;
  assert.equal((await w.join(t, ana, w.as("bob"), { kind: "premium" })).status, 402);
  assert.equal(w.stripe.bill(), 15000, "the seat taken off isn't on it again");
  const uid = w.as("leo").id; assert.equal((await ana.post("/team/" + t.id + "/seat", { uid, kind: "premium", pay: true })).status, 402);
  assert.equal(w.stripe.bill(), 15000);
});
run("a renewal that was paid and whose news never came: the team goes on when anybody of it looks, not only from its Billing", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), leo = w.as("leo"); await w.join(t, ana, leo); w.forward(30 * DAY + 1000); w.stripe.renew(); w.forward(3 * DAY); const paid = w.stripe.total(); assert.equal((await leo.get("/plan", { team: t.id })).d.stopped.which, "ended", "before anybody has looked");
  const v = (await leo.get("/team/" + t.id)).d; assert.equal(v.state, "active"); const mine = (await leo.get("/plan", { team: t.id })).d; assert.equal(mine.state, "active"); assert.equal(mine.stopped, null);
  assert.equal((await ana.get("/team/" + t.id)).d.state, "active"); assert.equal(w.stripe.total(), paid);
});
run("the bank wants to check first that it is them: that is said, not that the card was refused, and nothing is changed", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), leo = w.as("leo"); await w.join(t, ana, leo); assert.equal((await change(ana, t, 3, 1, { pay: true })).status, 200); assert.equal((await change(ana, t, 1, 1)).status, 200);
  const paid = w.stripe.total(), bill = w.stripe.bill(); w.stripe.refuse = "bank";
  for (const r of [await change(ana, t, 4, 1, { pay: true }), await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", pay: true }), await w.join(t, ana, w.as("bob"), { kind: "premium" }), await ana.post("/team/" + t.id + "/yearly", {})]) {
    assert.equal(r.status, 402); assert.equal(r.d.why, "bank"); assert.match(r.d.error, /^Your bank wants to check that it’s you before it pays, so nothing was changed\. Put in another card under Billing\.$/);
  }
  assert.equal(w.stripe.total(), paid); assert.equal(w.stripe.bill(), bill); assert.equal((await ana.get("/team/" + t.id)).d.invites.length, 0);
  w.stripe.refuse = true; assert.equal((await change(ana, t, 4, 1, { pay: true })).d.why, "card");
});
run("a seat of a kind nobody sat in for a while is paid for once", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana, "Shop", { seats: seats(1, 2) }), mia = w.as("mia"); await w.join(t, ana, w.as("leo"), { kind: "premium" }); await w.join(t, ana, mia);
  assert.equal(w.stripe.total(), 27500);
  await out(w, t, ana, mia); assert.equal(w.stripe.bill(), 27500);
  w.forward(15 * DAY);
  await w.join(t, ana, w.as("zoe")); assert.equal(w.stripe.total(), 27500, "the seat Mia left is paid for till the month ends"); assert.equal(w.stripe.bill(), 27500);
  // (Leo made smaller for the next bill: no Premium is needed but Ana's, and it was paid for already when he is made Premium again.)
  const uid = w.as("leo").id; await ana.post("/team/" + t.id + "/seat", { uid, kind: "standard" }); assert.equal(w.stripe.bill(), 17500); await ana.post("/team/" + t.id + "/seat", { uid, kind: "premium" }); assert.equal(w.stripe.bill(), 27500); assert.equal(w.stripe.total(), 27500);
  await w.join(t, ana, w.as("kim")); assert.equal(w.stripe.total(), 27500 + 1250, "one more seat, for half a month"); assert.equal(w.stripe.bill(), 30000);
});
run("by the year: the year starts today, and all that is left of the month paid for comes off its price, empty seats too", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana, "Shop", { seats: seats(3, 2) }); await w.join(t, ana, w.as("leo"), { kind: "premium" });
  w.forward(15 * DAY); await ana.get("/team/" + t.id); assert.equal(w.stripe.bill(), 32500); assert.equal((await change(ana, t, 1, 2)).status, 200); assert.equal(w.stripe.bill(), 27500);
  const y = await ana.post("/team/" + t.id + "/yearly"); assert.equal(y.status, 200);
  assert.equal(w.stripe.total(), 32500 + 275000 - 16250); assert.deepEqual(y.d.seats.have, { ...y.d.seats.have, standard: 1, premium: 2 }, "the year is for the seats chosen");
  assert.ok(Math.abs(y.d.bill.end - (Date.now() + 365 * DAY)) < 5000);
});
run("somebody leaves after a renewal whose news hasn't come: their seat is still the team's till the month ends", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana); for (const n of ["leo", "mia"]) await w.join(t, ana, w.as(n));
  w.forward(30 * DAY + 1000); w.stripe.renew(); const had = w.stripe.total();
  await out(w, t, ana, w.as("mia")); assert.equal(w.stripe.bill(), 17500); w.forward(10 * DAY);
  assert.equal((await ana.get("/team/" + t.id)).d.seats.spare.standard, 1, "said to be empty, and it is");
  await w.join(t, ana, w.as("zoe")); assert.equal(w.stripe.total(), had, "paid for already"); assert.equal(w.stripe.bill(), 17500);
});
for (const how of ["cancel", "delete"]) run("a declined renewal, then " + how + ", before its news: the card is not tried again", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), sub = w.stripe.subs.at(-1);
  w.forward(30 * DAY + 1000); w.stripe.renew(false);
  assert.equal((await ana.post("/team/" + t.id + "/" + how, { confirm: "Sunny Shop" })).status, 200);
  assert.equal(sub.status, "canceled");
});
run("seats bought and not used stay on every bill, though nobody opened the team since", async (w) => {
  const ana = w.as("ana"), r = await ana.post("/team", { name: "Shop", every: "month", seats: seats(5, 1) });
  w.stripe.pay(r.d.url); assert.equal(await news(w), 200);
  assert.equal(w.stripe.bill(), 25000); assert.equal(w.stripe.total(), 25000);
  const t = (await ana.get("/team")).d.teams[0]; await w.join(t, ana, w.as("leo")); await w.join(t, ana, w.as("mia"));
  assert.equal(w.stripe.total(), 25000); assert.equal(w.stripe.bill(), 25000); w.forward(31 * DAY); assert.equal(w.stripe.renew(), 25000);
  assert.deepEqual((await ana.get("/team/" + t.id + "?fresh=1")).d.seats.spare, { standard: 3, premium: 0, premium_plus: 0 });
});
run("Stripe's news puts right a bill that could not be changed when seats were taken off", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana); for (const n of ["leo", "mia"]) await w.join(t, ana, w.as(n));
  await out(w, t, ana, w.as("mia")); w.stripe.down = true; assert.equal((await change(ana, t, 1, 1)).status, 200); w.stripe.down = false;
  assert.equal(w.stripe.bill(), 17500); assert.equal(await news(w, "invoice.upcoming", { object: "invoice" }), 200); assert.equal(w.stripe.bill(), 15000);
});
run("a seat bought while another is made Premium: two things, each paid once", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, leo);
  const ask = () => ana.post("/team/" + t.id + "/invite", { emails: [mia.email], kind: "standard", pay: true }), up = () => ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", pay: true });
  const [a, b] = await Promise.all([ask(), up()]); assert.ok(a.status === 200 || b.status === 200);
  if (a.status !== 200) assert.equal((await ask()).status, 200); if (b.status !== 200) assert.equal((await up()).status, 200);
  assert.equal(w.stripe.total(), 15000 + 2500 + 10000); assert.equal(w.stripe.bill(), 27500);
});
run("the bills go to the admin's own address: one who changed it, and another admin", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana, "Shop", { seats: seats(1, 2) }), at = () => w.stripe.customers[w.stripe.subs.at(-1).customer].email;
  assert.equal(at(), "ana@shop.test"); await w.join(t, ana, leo, { kind: "premium" });
  const moved = w.as("ana", "ana@new.test"); await moved.get("/team/" + t.id); assert.equal(at(), "ana@new.test");
  const asked = () => w.stripe.asked.filter((x) => x.m === "POST" && /^\/customers\/\w+$/.test(x.path)).length, n = asked(); await moved.get("/team/" + t.id); assert.equal(asked(), n, "said once");
  await leo.get("/team/" + t.id); assert.equal(at(), "ana@new.test");
  assert.equal((await moved.post("/team/" + t.id + "/hand", { uid: leo.id })).status, 200); assert.equal(at(), "leo@shop.test");
  await moved.get("/team/" + t.id); assert.equal(at(), "leo@shop.test");
});
run("more use bought for somebody is in the list of what was paid, with its receipt", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/set", { more: { on: true, cap: 10000, each: 5000 } });
  w.forward(DAY); w.stripe.pay((await ana.post("/team/" + t.id + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 })).d.url);
  const r = (await ana.get("/team/" + t.id + "/bills")).d.bills;
  assert.deepEqual(r.map((x) => [x.cents, x.paid, x.price]), [[2000, true, "$20"], [15000, true, "$150"]]); assert.match(r[0].url, /^https:\/\/pay\.stripe\.com\/receipts\//);
});
run("a deleted team can't be paid for: its open payment pages are closed", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/set", { more: { on: true, cap: 10000, each: 5000 } });
  const p = (await ana.post("/team/" + t.id + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 })).d.url;
  assert.equal((await ana.post("/team/" + t.id + "/delete", { confirm: "Sunny Shop" })).status, 200); assert.equal(w.stripe.pay(p), false); assert.equal(w.stripe.total(), 15000);
});
run("a team paid for a moment ago is not thrown away when its admin says yes to another team's invite", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), r = await leo.post("/team", { name: "Leo's", every: "month" }), i = await ana.post("/team/" + t.id + "/invite", { emails: [leo.email], kind: "standard" }), secret = i.d.sent[0].link.split(".").at(-1);
  w.stripe.pay(r.d.url); // (…and its news is on the way)
  const j = await leo.post("/team/join", { team: t.id, secret }); assert.equal(j.status, 409); assert.equal(w.stripe.subs.at(-1).status, "active");
  const all = (await leo.get("/team")).d.teams; assert.equal(all.length, 1); assert.equal(all[0].name, "Leo's");
});
run("an empty seat costs nothing: whoever takes it leaves theirs, and the bill stays", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana, "Shop", { seats: seats(1, 2) }); await w.join(t, ana, leo);
  const x = (await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", look: true })).d;
  assert.equal(x.pay, ""); assert.equal(x.next, "$275"); assert.equal(x.was, "$275"); assert.equal(x.empty, "standard"); assert.equal(x.every, "month"); assert.ok(x.until > Date.now());
  assert.equal((await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", pay: true })).status, 200);
  assert.equal(w.stripe.total(), 27500); assert.equal(w.stripe.bill(), 27500);
  // (The empty Standard one taken off, then down: his seat itself changes, at the next bill. And up again before then: nothing now, and the bill is as it was.)
  assert.equal((await change(ana, t, 0, 2)).d.why, "seats", "a team has one Standard seat at least"); await w.join(t, ana, w.as("mia"));
  assert.equal((await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "standard", look: true })).d.next, "$175"); await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "standard" }); assert.equal(w.stripe.bill(), 17500);
  await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium" }); assert.equal(w.stripe.bill(), 27500); assert.equal(w.stripe.total(), 27500);
});
run("the phone app is told no price: not of the bill, the packs or what was given", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/set", { more: { on: true, cap: 10000, each: 5000 } });
  w.stripe.pay((await ana.post("/team/" + t.id + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 })).d.url); await ana.get("/team/" + t.id + "?fresh=1");
  const app = { headers: { "user-agent": "Mozilla/5.0 GoFartherApp/1.0" } };
  for (const p of ["/team", "/team/" + t.id, "/team/" + t.id + "/usage", "/team/" + t.id + "/bills"]) { const s = JSON.stringify((await ana.get(p, app)).d); assert.doesNotMatch(s, /\$\d|"(?:cents|price|prices|bill)":/, p); assert.doesNotMatch(s, /"(?:spent|packs)":(?!0\b)/, p); }
  assert.match(JSON.stringify((await ana.get("/team/" + t.id)).d), /gave more/);
  for (const [p, b] of [["checkout", { kind: "pack", uid: leo.id, cents: 1000 }], ["portal", {}], ["yearly", {}], ["seats", { seats: seats(3, 1), pay: true }]]) assert.equal((await ana.post("/team/" + t.id + "/" + p, b, app)).status, 403, p);
});
/** The admin put another card in on Stripe's page after a declined renewal: what Stripe has then, and what its bank `says`. (The teams' pretend Stripe knows no cards.) */
const newCard = async (w, says, age = -60) => {
  const sub = w.stripe.subs.at(-1), cus = sub.customer, real = w.stripe.fetch, now = Math.floor(Date.now() / 1000), card = (id, created) => ({ id, type: "card", customer: cus, created, card: { brand: "visa", last4: id.slice(-4) } }), old = card("pm_old1111", now - 9e6), fresh = card("pm_new2222", now - age), had = w.stripe.invoices.at(-1); let own = old;
  const inv = { ...had, billing_reason: "subscription_cycle", attempted: true, amount_remaining: had.total, status_transitions: { finalized_at: had.created } }, tries = [];
  w.stripe.fetch = async (url, init = {}) => {
    const p = new URL(url).pathname.replace("/v1", ""), m = init.method || "GET", b = new URLSearchParams(init.body || "");
    if (p === "/customers/" + cus && /expand/.test(decodeURIComponent(url))) return Response.json({ ...w.stripe.customers[cus], invoice_settings: { default_payment_method: fresh } });
    if (/payment_methods$/.test(p)) return Response.json({ data: [fresh, old], has_more: false });
    if (p === "/subscriptions/" + sub.id && m === "GET") return Response.json({ ...sub, default_payment_method: own, latest_invoice: inv });
    if (p === "/subscriptions/" + sub.id && b.get("default_payment_method")) { own = fresh; return Response.json(sub); }
    if (p === "/invoices/" + inv.id + "/pay") { tries.push(b.get("payment_method")); if (says === "paid") { inv.status = had.status = "paid"; sub.status = "active"; return Response.json(inv); } return Response.json({ error: { code: says === "ask" ? "invoice_payment_intent_requires_action" : "card_declined" } }, { status: 402 }); }
    return real(url, init);
  };
  return { tries, own: () => own.id };
};
for (const [says, state, owed] of [["paid", "active", "paid"], ["no", "past_due", "no"], ["ask", "past_due", "ask"]]) run("back from Stripe's page with another card after a declined renewal, its news not here: " + says, async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); w.forward(30 * DAY + 1000); w.stripe.renew(false);
  assert.match((await ana.post("/team/" + t.id + "/portal", {})).d.url, /^https:\/\/billing\.stripe\.com\//); assert.match(w.stripe.asked.at(-1).b.return_url, /\/team\/billing\?card=1$/);
  const c = await newCard(w, says), at = "/team/" + t.id + "?fresh=1";
  await leo.get(at + "&card=1"); assert.deepEqual(c.tries, [], "only the admin's page asks for it");
  const r = (await ana.get(at + "&card=1")).d; assert.equal(r.state, state); assert.equal(r.owed, owed); assert.equal(c.own(), "pm_new2222"); assert.deepEqual(c.tries, ["pm_new2222"]);
  if (says === "ask") assert.match(r.owedUrl, /^https:\/\/invoice\.stripe\.com\//); else assert.equal(r.owedUrl, undefined);
  assert.equal((await ana.get(at)).d.owed, undefined);
}, { more: { STRIPE_MANAGED: "off" } });
run("a card kept at Stripe from before and made the main one there pays for the team too, from the news of that choice", async (w) => {
  const ana = w.as("ana"); await w.team(ana); const c = await newCard(w, "paid", 1e7), it = { object: "customer", id: w.stripe.subs.at(-1).customer };
  assert.equal(await news(w, "customer.updated", it), 200); assert.equal(c.own(), "pm_old1111", "news of something else changes no card");
  assert.equal(await news(w, "customer.updated", it, { invoice_settings: { default_payment_method: "pm_old1111" } }), 200); assert.equal(c.own(), "pm_new2222"); assert.deepEqual(c.tries, [], "nothing is charged by it");
}, { more: { STRIPE_MANAGED: "off" } });
run("a team's days of grace are given once: a second month not paid gives no new ones", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), j = await w.join(t, ana, leo), at = "/team/" + t.id + "?fresh=1", { place } = j;
  w.forward(30 * DAY + 1000); w.stripe.renew(false); const first = (await ana.get(at)).d; assert.equal(first.state, "past_due");
  w.forward(20 * DAY); assert.equal((await ana.get(at)).d.state, "unpaid");
  w.forward(10 * DAY + 1000); w.stripe.renew(false); const next = (await ana.get(at)).d;
  assert.equal(next.state, "unpaid"); assert.equal(next.bill.graceUntil, first.bill.graceUntil);
  assert.notEqual((await account(w.env, place, "view")).view.state, "past_due", "and their seat is as shut as the team");
  w.stripe.subs.at(-1).status = "active"; assert.equal((await ana.get(at)).d.state, "active");
  w.forward(30 * DAY); w.stripe.renew(false); assert.equal((await ana.get(at)).d.state, "past_due", "paid in between, there are 14 days again");
});
run("a team is not deleted while somebody pays on its page at that very moment", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/set", { more: { on: true, cap: 10000, each: 5000 } });
  const p = (await ana.post("/team/" + t.id + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 })).d.url, del = () => ana.post("/team/" + t.id + "/delete", { confirm: "Sunny Shop" }), sub = w.stripe.subs.at(-1);
  w.stripe.paying = w.stripe.sessions.at(-1).id;
  const r = await del(); assert.equal(r.status, 502); assert.match(r.d.error, /nothing was deleted/); assert.equal(sub.cancel_at_period_end, false, "the plan goes on as it was"); assert.equal((await ana.get("/team/" + t.id)).d.state, "active");
  w.stripe.paying = ""; w.stripe.pay(p); assert.equal((await del()).status, 200); assert.equal(sub.cancel_at_period_end, true);
});
run("a team begun is not given up while it is being paid for at that very moment", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), r = await leo.post("/team", { name: "Leo's", every: "month" }), i = await ana.post("/team/" + t.id + "/invite", { emails: [leo.email], kind: "standard" }), secret = i.d.sent[0].link.split(".").at(-1);
  w.stripe.paying = w.stripe.sessions.at(-1).id;
  assert.ok((await leo.post("/team/join", { team: t.id, secret })).status >= 500);
  w.stripe.paying = ""; w.stripe.pay(r.d.url); assert.equal((await leo.get("/team?paid=1")).d.teams[0].name, "Leo's");
});
run("cancelled after a declined renewal: its bill is taken back too, so nobody pays it for nothing", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana); w.forward(30 * DAY + 1000); w.stripe.renew(false); const i = w.stripe.invoices.at(-1); assert.equal(i.status, "open");
  assert.equal((await ana.post("/team/" + t.id + "/cancel", {})).status, 200); assert.equal(i.status, "void");
  assert.deepEqual((await ana.get("/team/" + t.id + "/bills")).d.bills.map((x) => x.paid), [true]);
});
run("the bill's list says what was given back, and which card pays now", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), bills = async () => (await ana.get("/team/" + t.id + "/bills")).d, cus = w.stripe.customers[w.stripe.subs.at(-1).customer];
  await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/set", { more: { on: true, cap: 10000, each: 5000 } });
  w.forward(DAY); const pack = w.stripe.pay((await ana.post("/team/" + t.id + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 })).d.url), first = w.stripe.charges[0];
  assert.deepEqual((await bills()).bills.map((x) => x.back), [undefined, undefined]);
  Object.assign(pack, { refunded: true, amount_refunded: pack.amount }); first.amount_refunded = 5000;
  assert.deepEqual((await bills()).bills.map((x) => x.back), ["Refunded", "Partly refunded"]);
  Object.assign(first, { refunded: true, amount_refunded: first.amount }); assert.equal((await bills()).bills[1].back, "Refunded");
  // (A card put in on Stripe's page is the customer's; the plan has none of its own then.)
  assert.deepEqual((await bills()).card, { brand: "visa", last4: "4242" });
  w.stripe.card = null; assert.equal((await bills()).card, null);
  cus.invoice_settings = { default_payment_method: { type: "card", card: { brand: "mastercard", last4: "4444" } } }; assert.deepEqual((await bills()).card, { brand: "mastercard", last4: "4444" });
  cus.invoice_settings.default_payment_method = { type: "cashapp", cashapp: {} }; assert.deepEqual((await bills()).card, { brand: "cashapp", last4: "", other: true });
});
