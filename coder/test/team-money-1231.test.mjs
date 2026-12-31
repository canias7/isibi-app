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
const news = async (w, type = "customer.subscription.updated", object = {}) => {
  const body = JSON.stringify({ id: "evt_m" + ++told, type, data: { object: { object: "subscription", customer: w.stripe.subs.at(-1).customer, ...object } } }), t = Math.floor(Date.now() / 1000);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_fake"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), v = Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t + "." + body))).toString("hex");
  return (await w.fetch(new Request("https://coder.test/api/coder/plan/webhook", { method: "POST", body, headers: { "stripe-signature": "t=" + t + ",v1=" + v } }))).status;
};
const seats = (standard, premium) => ({ standard, premium });
const out = (w, t, ana, p) => ana.post("/team/" + t.id + "/remove", { uid: p.id });

run("a card declined for somebody who joins leaves the next bill as it was", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana); for (const n of ["leo", "mia"]) await w.join(t, ana, w.as(n));
  await out(w, t, ana, w.as("mia")); assert.equal(w.stripe.bill(), 15000);
  w.stripe.refuse = true;
  assert.equal((await w.join(t, ana, w.as("bob"), { kind: "premium" })).status, 409);
  assert.equal(w.stripe.bill(), 15000, "the seat nobody sits in isn't on it again");
  const uid = w.as("leo").id; assert.equal((await ana.post("/team/" + t.id + "/seat", { uid, kind: "premium", pay: true })).status, 402);
  assert.equal(w.stripe.bill(), 15000);
});
run("a seat of a kind nobody sat in for a while is paid for once", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana, "Shop", { seats: seats(1, 2) }), mia = w.as("mia"); await w.join(t, ana, w.as("leo"), { kind: "premium" }); await w.join(t, ana, mia);
  assert.equal(w.stripe.total(), 27500);
  await out(w, t, ana, mia); assert.equal(w.stripe.bill(), 25000);
  w.forward(15 * DAY);
  await w.join(t, ana, w.as("zoe")); assert.equal(w.stripe.total(), 27500, "the seat Mia left is paid for till the month ends"); assert.equal(w.stripe.bill(), 27500);
  await w.join(t, ana, w.as("kim")); assert.equal(w.stripe.total(), 27500 + 1250, "one more seat, for half a month"); assert.equal(w.stripe.bill(), 30000);
});
run("by the year: the year starts today, and all that is left of the month paid for comes off its price, empty seats too", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana, "Shop", { seats: seats(3, 2) }); await w.join(t, ana, w.as("leo"), { kind: "premium" });
  w.forward(15 * DAY); await ana.get("/team/" + t.id); assert.equal(w.stripe.bill(), 25000);
  const y = await ana.post("/team/" + t.id + "/yearly"); assert.equal(y.status, 200);
  assert.equal(w.stripe.total(), 32500 + 250000 - 16250);
  assert.ok(Math.abs(y.d.bill.end - (Date.now() + 365 * DAY)) < 5000);
});
run("somebody leaves after a renewal whose news hasn't come: their seat is still the team's till the month ends", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana); for (const n of ["leo", "mia"]) await w.join(t, ana, w.as(n));
  w.forward(30 * DAY + 1000); w.stripe.renew(); const had = w.stripe.total();
  await out(w, t, ana, w.as("mia")); assert.equal(w.stripe.bill(), 15000); w.forward(10 * DAY);
  assert.equal((await ana.get("/team/" + t.id)).d.spare.standard, 1, "said to be free, and it is");
  await w.join(t, ana, w.as("zoe")); assert.equal(w.stripe.total(), had, "paid for already"); assert.equal(w.stripe.bill(), 17500);
});
for (const how of ["cancel", "delete"]) run("a declined renewal, then " + how + ", before its news: the card is not tried again", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), sub = w.stripe.subs.at(-1);
  w.forward(30 * DAY + 1000); w.stripe.renew(false);
  assert.equal((await ana.post("/team/" + t.id + "/" + how, { confirm: "Sunny Shop" })).status, 200);
  assert.equal(sub.status, "canceled");
});
run("seats bought and not used are off the next bill, though nobody opened the team since", async (w) => {
  const ana = w.as("ana"), r = await ana.post("/team", { name: "Shop", every: "month", seats: seats(5, 1) });
  w.stripe.pay(r.d.url); assert.equal(await news(w), 200);
  assert.equal(w.stripe.bill(), 15000); assert.equal(w.stripe.total(), 25000);
  const t = (await ana.get("/team")).d.teams[0]; await w.join(t, ana, w.as("leo")); await w.join(t, ana, w.as("mia"));
  assert.equal(w.stripe.total(), 25000, "and they are paid for till the month ends"); assert.equal(w.stripe.bill(), 17500);
});
run("Stripe's news puts right a bill that could not be changed when somebody left", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana); for (const n of ["leo", "mia"]) await w.join(t, ana, w.as(n));
  w.stripe.down = true; assert.equal((await out(w, t, ana, w.as("mia"))).status, 200); w.stripe.down = false;
  assert.equal(w.stripe.bill(), 17500); assert.equal(await news(w, "invoice.upcoming", { object: "invoice" }), 200); assert.equal(w.stripe.bill(), 15000);
});
run("somebody joins while another is made Premium: two things, each paid once", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, leo);
  const i = await ana.post("/team/" + t.id + "/invite", { emails: [mia.email], kind: "standard" }), secret = i.d.sent[0].link.split(".").at(-1), up = () => ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", pay: true });
  const [a, b] = await Promise.all([mia.post("/team/join", { team: t.id, secret }), up()]);
  assert.equal(a.status, 200); if (b.status !== 200) assert.equal((await up()).status, 200);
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
run("a paid seat that is free costs nothing now, and what it adds to the next bill is said", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana, "Shop", { seats: seats(1, 2) }); await w.join(t, ana, leo);
  const x = (await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", look: true })).d;
  assert.equal(x.pay, ""); assert.equal(x.next, "$250"); assert.equal(x.every, "month"); assert.ok(x.until > Date.now());
  assert.equal((await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", pay: true })).status, 200);
  assert.equal(w.stripe.total(), 27500); assert.equal(w.stripe.bill(), 25000);
  // (Down, and up again before the month ends: nothing now, and the bill is as it was.)
  await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "standard" }); assert.equal(w.stripe.bill(), 15000);
  assert.equal((await ana.post("/team/" + t.id + "/seat", { uid: leo.id, kind: "premium", look: true })).d.next, "$250");
});
run("the phone app is told no price: not of the bill, the packs or what was given", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/set", { more: { on: true, cap: 10000, each: 5000 } });
  w.stripe.pay((await ana.post("/team/" + t.id + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 })).d.url); await ana.get("/team/" + t.id + "?fresh=1");
  const app = { headers: { "user-agent": "Mozilla/5.0 GoFartherApp/1.0" } };
  for (const p of ["/team", "/team/" + t.id, "/team/" + t.id + "/usage", "/team/" + t.id + "/bills"]) { const s = JSON.stringify((await ana.get(p, app)).d); assert.doesNotMatch(s, /\$\d|"(?:cents|price|prices|bill)":/, p); assert.doesNotMatch(s, /"(?:spent|packs)":(?!0\b)/, p); }
  assert.match(JSON.stringify((await ana.get("/team/" + t.id)).d), /gave more/);
  for (const [p, b] of [["checkout", { kind: "pack", uid: leo.id, cents: 1000 }], ["portal", {}], ["yearly", {}]]) assert.equal((await ana.post("/team/" + t.id + "/" + p, b, app)).status, 403, p);
});
