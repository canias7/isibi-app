// A TEAM'S BILL (2026-12-25): a pretend Stripe that charges by the day, the real Worker in front.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { ONE, teamCents } from "../src/team-config.mjs";
import { dollars } from "../src/plan-config.mjs";
import { account } from "../src/plan-ledger.mjs";

const DAY = 86400000;
const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
const used = async (w, place, usd) => { const k = "c" + Math.random(); await account(w.env, place, "open", { id: k, est: 1 }); await account(w.env, place, "close", { id: k, ticks: dollars(usd) }); };
const part = (w, place) => { const m = w.env.PLAN_ACCOUNT.of(place).month; return Math.round((m.max / dollars(1)) * 100) / 100; };

test("what a team costs: the owner's own Premium seat, then each seat by its kind", () => {
  assert.equal(teamCents(ONE), 10000);
  assert.equal(teamCents({ standard: 3, premium: 2 }), 29000);
  assert.equal(teamCents({ standard: 99, premium: 1 }), 307000);
  assert.equal(teamCents({ standard: 1, premium: 1, premium_plus: 1 }, "year"), 330000);
  assert.equal(teamCents({ standard: 1, premium: 1 }, "year"), 130000);
});

run("a team is made by being paid for: before that, and when the payment is stopped, there is none", async (w) => {
  const ana = w.as("ana");
  const r = await ana.post("/team", { name: "Sunny Shop", every: "month", emails: ["leo@shop.test"] });
  assert.match(r.d.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.deepEqual((await ana.get("/team?paid=1")).d.teams, []);
  const id = [...w.env.TEAM.all.keys()][0];
  assert.equal((await ana.get("/projects", { team: id })).status, 403, "a draft is no place to be in");
  // Begun again with another name: the same draft, and only the newest page can be paid on.
  const again = await ana.post("/team", { name: "Sunny Shop 2", every: "year", emails: ["leo@shop.test"] });
  assert.equal(w.env.TEAM.all.size, 1);
  assert.equal(w.stripe.pay(r.d.url), false);
  w.stripe.pay(again.d.url);
  const made = (await ana.get("/team?paid=1")).d;
  assert.equal(made.made.name, "Sunny Shop 2");
  assert.equal(made.made.sent.length, 1, "the first invites go out when the team starts");
  assert.equal(made.teams.length, 1);
  assert.equal(w.stripe.total(), 100000);
  assert.equal((await ana.get("/team?paid=1")).d.made, undefined, "once");
});
run("Stripe's news alone starts the team, for somebody who never came back from the payment page", async (w) => {
  const ana = w.as("ana"), r = await ana.post("/team", { name: "Shop", every: "month" });
  w.stripe.pay(r.d.url);
  const body = JSON.stringify({ id: "evt_1", type: "x", data: { object: { object: "subscription", customer: w.stripe.subs[0].customer } } }), t = Math.floor(Date.now() / 1000);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_fake"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), v = Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t + "." + body))).toString("hex");
  const news = await w.fetch(new Request("https://coder.test/api/coder/plan/webhook", { method: "POST", body, headers: { "stripe-signature": "t=" + t + ",v1=" + v } }));
  assert.equal(news.status, 200);
  assert.equal((await ana.get("/team")).d.teams.length, 1);
});

run("a seat is charged when the person joins, not when they are invited, for the days left", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana);
  assert.equal(w.stripe.total(), 10000);
  w.forward(15 * DAY);
  const i = await ana.post("/team/" + t.id + "/invite", { emails: [leo.email, mia.email], kind: "standard" });
  assert.equal(i.status, 200); assert.equal(w.stripe.total(), 10000);
  const link = (n) => i.d.sent[n].link.split(".").at(-1);
  // Both at the same moment: each pays for one seat.
  const js = await Promise.all([leo, mia].map((p, n) => p.post("/team/join", { team: t.id, secret: link(n) })));
  assert.deepEqual(js.map((x) => x.status), [200, 200]);
  assert.equal(w.stripe.total(), 10000 + 1500 + 1500);
  assert.equal(w.stripe.bill(), 16000);
  const places = js.map((x) => x.d.team.place);
  for (const p of places) assert.ok(Math.abs(part(w, p) - 15) < 0.1, "half a month's use for half its price");
  assert.equal(part(w, t.place), 100);
  w.forward(16 * DAY); w.stripe.renew(); await ana.get("/team/" + t.id + "?fresh=1");
  for (const p of places) assert.equal(part(w, p), 30, "a whole month from the next");
});
run("a refused card: nobody gets in, nothing is changed", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana);
  w.stripe.refuse = true;
  const j = await w.join(t, ana, leo);
  assert.equal(j.status, 409); assert.match(j.d.error, /Ask its owner/);
  assert.equal(w.stripe.bill(), 10000); assert.equal((await leo.get("/team")).d.teams.length, 0);
  w.stripe.refuse = false;
  assert.equal((await w.join(t, ana, leo)).role, "member");
});
run("somebody leaves: no money back, the seat is free for the next person till the month ends, and its use is not given twice", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), a = await w.join(t, ana, leo);
  const paid = w.stripe.total();
  await used(w, a.place, 20);
  assert.equal((await ana.post("/team/" + t.id + "/remove", { uid: leo.id })).status, 200);
  assert.equal(w.stripe.bill(), 10000, "the next bill is for one");
  const b = await w.join(t, ana, mia);
  assert.equal(w.stripe.total(), paid, "the seat was paid for already");
  assert.ok(Math.abs(part(w, b.place) - 10) < 0.1, "what was left in it: " + part(w, b.place));
  assert.equal(w.stripe.bill(), 13000);
  w.forward(31 * DAY); w.stripe.renew(); await ana.get("/team/" + t.id + "?fresh=1");
  assert.equal(part(w, b.place), 30);
});
run("Standard to Premium: only the difference, at once, after the owner said yes to the price; back again from the next month", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), a = await w.join(t, ana, leo), url = "/team/" + t.id;
  w.forward(15 * DAY); await used(w, a.place, 30);
  const before = w.stripe.total(), q = await ana.post(url + "/seat", { uid: leo.id, kind: "premium" });
  assert.equal(q.status, 409); assert.equal(q.d.why, "pay"); assert.equal(q.d.now, "$35"); assert.equal(q.d.next, "$200");
  assert.equal(w.stripe.total(), before);
  const r = await ana.post(url + "/seat", { uid: leo.id, kind: "premium", pay: true });
  assert.equal(r.status, 200); assert.equal(r.d.people.find((p) => p.uid === leo.id).kind, "premium");
  assert.equal(w.stripe.total(), before + 3500);
  assert.ok(Math.abs(part(w, a.place) - 65) < 0.1, "their 30 and half of the 70 more, no use for free");
  assert.equal(w.stripe.bill(), 20000);
  const d = await ana.post(url + "/seat", { uid: leo.id, kind: "standard" });
  assert.equal(d.d.people.find((p) => p.uid === leo.id).kind, "premium");
  assert.equal(d.d.people.find((p) => p.uid === leo.id).next.kind, "standard");
  assert.equal(w.stripe.bill(), 13000);
  // Up again before the month ends: it is still paid for.
  assert.equal((await ana.post(url + "/seat", { uid: leo.id, kind: "premium" })).status, 200);
  await ana.post(url + "/seat", { uid: leo.id, kind: "standard" });
  assert.equal(w.stripe.total(), before + 3500);
  w.forward(16 * DAY); w.stripe.renew(); await ana.get(url + "?fresh=1");
  assert.equal(part(w, a.place), 30);
  assert.equal((await ana.get(url)).d.people.find((p) => p.uid === leo.id).kind, "standard");
});
run("the owner's seat is always Premium, and handing over changes nothing on the bill", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo, { kind: "premium" });
  assert.equal((await ana.post("/team/" + t.id + "/seat", { uid: ana.id, kind: "standard" })).d.why, "fixed");
  const h = await ana.post("/team/" + t.id + "/hand", { uid: leo.id });
  assert.deepEqual(h.d.people.map((p) => [p.role, p.kind]), [["member", "premium"], ["owner", "premium"]]);
  assert.equal(w.stripe.bill(), 20000);
});
run("by the year: ten months' price, the days left of the year for a new person, a month's use each month", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana, "Shop", { every: "year" });
  assert.equal(w.stripe.total(), 100000);
  w.forward(73 * DAY); await ana.get("/team/" + t.id + "?fresh=1");
  const a = await w.join(t, ana, leo);
  assert.equal(w.stripe.total(), 100000 + 24000, "four fifths of 300");
  assert.ok(part(w, a.place) < 30, "this month's part of a month");
  await used(w, t.place, 90);
  // Removed: their seat stays free for somebody else for the rest of the year.
  await ana.post("/team/" + t.id + "/remove", { uid: leo.id }); w.forward(200 * DAY);
  await ana.get("/team/" + t.id + "?fresh=1");
  const b = await w.join(t, ana, mia);
  assert.equal(w.stripe.total(), 124000); assert.equal(part(w, b.place), 30);
  assert.equal((await account(w.env, t.place, "view")).view.month.used, 0, "a new month in the same year");
});
run("from the month to the year: the days left are taken off, and used use is not given back", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana);
  w.forward(6 * DAY); await used(w, t.place, 90);
  const r = await ana.post("/team/" + t.id + "/yearly");
  assert.equal(r.status, 200); assert.equal(r.d.bill.every, "year");
  assert.equal(w.stripe.total(), 10000 + 100000 - 8000);
  assert.ok((await account(w.env, t.place, "view")).view.month.used >= 69);
});
run("a card that fails: days of grace, then read only with everything kept; paid again, all goes on", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), a = await w.join(t, ana, leo), ask = (p) => p.post("/projects", { title: "x" }, { team: t.id });
  w.forward(30 * DAY + 1000); w.stripe.renew(false); await ana.get("/team/" + t.id + "?fresh=1");
  assert.equal((await ana.get("/team/" + t.id)).d.state, "past_due"); assert.notEqual((await ask(leo)).d.place, "unpaid");
  w.forward(13 * DAY); assert.notEqual((await ask(leo)).d.place, "unpaid");
  w.forward(DAY);
  const no = await ask(leo); assert.equal(no.status, 403); assert.equal(no.d.place, "unpaid");
  assert.equal((await leo.get("/projects", { team: t.id })).status, 200, "still there to read");
  assert.equal((await leo.get("/team/" + t.id + "/export")).status, 200);
  assert.equal((await ana.post("/team/" + t.id + "/invite", { emails: ["x@y.test"] })).d.why, "unpaid");
  w.stripe.subs.at(-1).status = "active"; await ana.get("/team/" + t.id + "?fresh=1");
  assert.notEqual((await ask(leo)).d.place, "unpaid"); assert.ok(a.place);
});
run("cancelled: it runs to its paid end, then it is read only, and nobody is charged again", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), n = w.stripe.total();
  assert.equal((await ana.post("/team/" + t.id + "/cancel")).d.state, "ending");
  w.forward(31 * DAY); w.stripe.renew(); await ana.get("/team/" + t.id + "?fresh=1");
  assert.equal((await ana.get("/team/" + t.id)).d.state, "ended"); assert.equal(w.stripe.total(), n);
  // Begun again: the same team.
  const c = await ana.post("/team/" + t.id + "/checkout", { kind: "team", every: "month" }); w.stripe.pay(c.d.url); assert.match(w.stripe.sessions.at(-1).asked.success_url, /\/team\/billing$/, "back to the team, not to making one");
  assert.equal((await ana.get("/team/" + t.id + "?fresh=1")).d.state, "active");
});
run("ran out: ask for more, once a day; a bigger seat, more once, or wait; the person sees the answer", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), a = await w.join(t, ana, leo), url = "/team/" + t.id, o = { team: t.id }, buy = (cents, p = leo) => ana.post(url + "/checkout", { kind: "pack", uid: p.id, cents }); await w.join(t, ana, mia);
  await used(w, a.place, 30);
  const out = (await leo.get("/plan", o)).d; assert.ok(out.stopped); assert.ok((await ana.get("/plan", o)).d.stopped === null, "only for them");
  const q = await leo.post(url + "/ask"); assert.equal(q.d.sent, true); assert.equal(w.sent.length, 3, "two invites and this"); assert.match(w.sent.at(-1).subject, /leo ran out/);
  assert.equal((await leo.post(url + "/ask")).d.sent, false); assert.equal(w.sent.length, 3);
  assert.ok((await ana.get(url)).d.people.find((p) => p.uid === leo.id).ask > 0);
  await ana.post(url + "/wait", { uid: leo.id, until: out.stopped.resetsAt }); assert.equal((await leo.get(url)).d.me.ask.answer, "wait"); assert.equal((await ana.get(url)).d.people.find((p) => p.uid === leo.id).ask, 0);
  // More, once: only when the owner turned it on, inside both limits, for that person, this month.
  assert.equal((await buy(2000)).d.why, "off"); await ana.post(url + "/set", { more: { on: true, cap: 3000, each: 2000 } });
  for (const [p, b] of [[leo, { kind: "pack", uid: leo.id, cents: 1000 }], [mia, { kind: "pack", uid: leo.id, cents: 1000 }]]) assert.equal((await p.post(url + "/checkout", b)).status, 403);
  assert.equal((await buy(1234)).d.why, "amount"); assert.equal((await buy(5000)).d.why, "cap");
  w.forward(DAY + 1000); await leo.post(url + "/ask"); assert.equal(w.sent.length, 4, "a day later it is told again");
  const c = await buy(2000), c2 = await buy(2000); w.stripe.pay(c.d.url); w.stripe.pay(c2.d.url); await ana.get(url + "?fresh=1");
  assert.equal(w.stripe.charges.filter((x) => x.amount === 2000).length, 1, "pressed twice, paid once"); assert.equal((await leo.get(url)).d.me.ask.answer, "more"); assert.equal((await leo.get("/plan", o)).d.stopped, null);
  await used(w, a.place, 5); assert.equal((await buy(1000)).d.why, "cap");
  assert.deepEqual(w.env.PLAN_ACCOUNT.of(t.place).extras, {});
  // What is not used goes away as the month starts again, and the seat is full again.
  w.forward(30 * DAY); w.stripe.renew(); await ana.get(url + "?fresh=1"); assert.equal(part(w, a.place), 30); assert.equal((await account(w.env, a.place, "view")).view.month.used, 0);
  await used(w, a.place, 30); assert.ok((await leo.get("/plan", o)).d.stopped, "nothing is left of what was given");
}, { mail: true });
run("a payment that fails gives nothing; a bigger seat said yes to twice is paid once; the $200 Premium", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), a = await w.join(t, ana, leo), url = "/team/" + t.id, up = (p, kind) => ana.post(url + "/seat", { uid: p.id, kind, pay: true }), n = w.stripe.total();
  await used(w, a.place, 30); await leo.post(url + "/ask"); w.stripe.refuse = true;
  assert.equal((await up(leo, "premium_plus")).d.why, "card"); assert.equal(part(w, a.place), 30); assert.equal((await ana.get(url)).d.people[1].kind, "standard"); w.stripe.refuse = false;
  const two = await Promise.all([up(leo, "premium_plus"), up(leo, "premium_plus")]); assert.ok(two.some((x) => x.status === 200));
  assert.equal(w.stripe.total(), n + 17000); assert.equal(w.stripe.bill(), 30000); assert.ok(Math.abs(part(w, a.place) - 200) < 0.1);
  assert.ok((await account(w.env, a.place, "view")).view.month.used >= 14, "what was used is still counted"); assert.equal((await leo.get(url)).d.me.ask.answer, "seat");
  // The owner's own seat: either size of Premium, by themselves.
  assert.equal((await up(ana, "standard")).d.why, "fixed"); assert.equal((await up(ana, "premium_plus")).status, 200); assert.equal(w.stripe.bill(), 40000);
  assert.equal((await ana.post(url + "/seat", { uid: ana.id, kind: "premium" })).status, 200); assert.equal(w.stripe.bill(), 30000); assert.ok(part(w, t.place) > 199, "smaller from the next month");
});
run("a person's own plan and the team's are two things", async (w) => {
  const ana = w.as("ana"), c = await ana.post("/plan/checkout", { kind: "plan", plan: "pro", every: "month" });
  w.stripe.pay(c.d.url); await ana.get("/plan?fresh=1");
  w.forward(15 * DAY);
  const t = await w.team(ana);
  // It ends as the team starts, and what is left of it comes off the team's next bill, once.
  assert.equal((await ana.get("/plan")).d.state, "ended");
  const held = Object.values(w.stripe.customers).filter((x) => x.balance).map((x) => [x.metadata.team || "", x.balance]);
  assert.deepEqual(held, [[t.id, -1000]]);
  await ana.get("/team?paid=1"); assert.equal(Object.values(w.stripe.customers).reduce((a, x) => a + (x.balance || 0), 0), -1000);
  const inTeam = (await ana.get("/plan", { team: t.id })).d;
  assert.equal(inTeam.team.name, "Sunny Shop"); assert.equal(inTeam.plan, undefined); assert.equal(inTeam.plans, undefined);
  assert.equal((await ana.post("/plan/checkout", { kind: "plan", plan: "max", every: "month" }, { team: t.id })).status, 403);
  assert.equal((await ana.post("/plan/cancel", {}, { team: t.id })).status, 403);
  await used(w, t.place, 50);
  assert.ok(!((await ana.get("/plan")).d.month || {}).used);
});
