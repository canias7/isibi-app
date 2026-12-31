// HOW MANY SEATS A TEAM HAS IS ITS ADMIN'S TO SAY (owner, 2026-12-31): an empty seat stays until it is taken off, an invite holds one from the moment it is
// sent, more are paid for first and fewer count from the next bill. The real Worker, a pretend Stripe (team-fakes.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { team } from "../src/team-ledger.mjs";
import { paySeats } from "../src/team-stripe.mjs";
import { seatMonthOf } from "../src/plan-config.mjs";
import { handleLegal } from "../src/coder-legal.mjs";
import { readFileSync } from "node:fs";

const DAY = 86400000, app = { headers: { "user-agent": "Mozilla/5.0 GoFartherApp/1.0" } };
const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
const N = (standard, premium) => ({ standard, premium }), two = (c) => [c.standard, c.premium], secretOf = (r) => r.d.sent[0].link.split(".").at(-1);
/** A team of Ana's with these seats: { ana, t, url, v() what she sees, S() its record, seats(n, more), invite(emails, more) }. */
const shop = async (w, seats = N(1, 1), o = {}) => {
  const ana = w.as("ana"), t = await w.team(ana, "Sunny Shop", { seats, ...o }), url = "/team/" + t.id;
  return { ana, t, url, v: async (q = "") => (await ana.get(url + q)).d, S: () => w.env.TEAM.all.get(t.id).it.s, seats: (n, more = {}, h) => ana.post(url + "/seats", { seats: n, ...more }, h), invite: (emails, more = {}, h) => ana.post(url + "/invite", { emails, kind: "standard", ...more }, h) };
};

run("more seats, with nobody for them yet: said first, charged at once for the days left, and on every bill from then", async (w) => {
  const { url, v, seats, ana } = await shop(w); w.forward(15 * DAY);
  const look = (await seats(N(3, 1), { look: true })).d; assert.deepEqual([look.pay, look.next, look.was, look.buy], ["$25", "$200", "$150", { standard: 2 }]); assert.equal(w.stripe.total(), 15000);
  const no = await seats(N(3, 1)); assert.equal(no.status, 409); assert.equal(no.d.why, "pay"); assert.equal(w.stripe.total(), 15000, "without a yes to the price nothing is bought");
  const r = await seats(N(3, 1), { pay: true, most: look.most }); assert.equal(r.status, 200); assert.equal(w.stripe.total(), 17500); assert.equal(w.stripe.bill(), 20000);
  assert.deepEqual([two(r.d.seats.have), two(r.d.seats.spare), two(r.d.seats.next)], [[3, 1], [3, 0], [3, 1]]); assert.equal(r.d.log[0].what, "seats"); assert.equal(r.d.log[0].detail, "3 Standard, 1 Premium");
  // (Said twice, or two at the same moment: paid once.)
  await Promise.all([seats(N(3, 1), { pay: true }), seats(N(3, 1), { pay: true })]); assert.equal(w.stripe.total(), 17500);
  w.forward(16 * DAY); assert.equal(w.stripe.renew(), 20000); assert.deepEqual(two((await v("?fresh=1")).seats.spare), [3, 0]); assert.ok(url && ana);
});
run("a card refused: nothing is changed, not even what was taken off before", async (w) => {
  const { v, seats, invite } = await shop(w, N(5, 1)); await seats(N(2, 1)); assert.equal(w.stripe.bill(), 17500); const had = await v(); w.stripe.refuse = true;
  const r = await seats(N(6, 2), { pay: true }); assert.equal(r.status, 402); assert.equal(r.d.why, "card"); assert.deepEqual((await v()).seats, had.seats); assert.equal(w.stripe.bill(), 17500); assert.deepEqual((await v()).log, had.log);
  assert.equal((await invite(["leo@shop.test"], { kind: "premium", pay: true })).status, 402); assert.deepEqual((await v()).invites, []); assert.equal(w.stripe.bill(), 17500); assert.equal(w.stripe.total(), 25000);
});
run("fewer seats: from the next bill, nothing given back, and until then they can all be kept for nothing", async (w) => {
  const { v, seats } = await shop(w, N(4, 1)); w.forward(10 * DAY);
  const r = await seats(N(2, 1)); assert.equal(r.status, 200); assert.equal(w.stripe.total(), 22500); assert.equal(w.stripe.bill(), 17500); assert.equal(r.d.bill.nextPrice, "$175"); assert.deepEqual([two(r.d.seats.have), two(r.d.seats.keep), r.d.seats.at], [[4, 1], [4, 1], r.d.bill.end]); assert.equal(r.d.log[0].what, "seats later");
  // One of them back, then all: paid for already.
  assert.equal((await seats(N(3, 1), { look: true })).d.pay, ""); await seats(N(3, 1)); assert.equal(w.stripe.bill(), 20000); const all = await seats(N(...two(r.d.seats.keep))); assert.equal(w.stripe.bill(), 22500); assert.equal(all.d.seats.at, undefined); assert.equal(w.stripe.total(), 22500);
  // Lowered again; then one more than there are: only that one is paid for.
  await seats(N(1, 1)); w.forward(5 * DAY); assert.equal((await seats(N(5, 1), { pay: true })).status, 200); assert.equal(w.stripe.total(), 22500 + 1250); assert.equal(w.stripe.bill(), 25000);
  await seats(N(1, 1)); w.forward(16 * DAY); assert.equal(w.stripe.renew(), 15000); const x = await v("?fresh=1"); assert.deepEqual([two(x.seats.have), two(x.seats.spare), x.seats.at], [[1, 1], [1, 0], undefined]);
});
run("one kind more and the other fewer in one go: what is added is paid for now, what is taken off counts from the next bill", async (w) => {
  const { seats, S } = await shop(w, N(2, 3)); w.forward(15 * DAY); const r = await seats(N(3, 1), { pay: true }); assert.equal(r.status, 200); assert.equal(w.stripe.total(), 42500 + 1250);
  assert.deepEqual([two(r.d.seats.have), two(r.d.seats.next)], [[3, 3], [3, 1]]); assert.equal(w.stripe.bill(), 20000); assert.equal(r.d.log.filter((x) => /^seats/.test(x.what)).length, 1); assert.deepEqual(S().chosen, { standard: 3, premium: 1, premium_plus: 0 });
});
run("never fewer than the people and the invites, nor than the smallest team; at most 100; nonsense is refused", async (w) => {
  const { ana, t, v, seats, invite } = await shop(w, N(3, 2)); await w.join(t, ana, w.as("leo")); await invite(["mia@shop.test"]); assert.deepEqual(two((await v()).seats.least), [2, 1]);
  for (const [n, why] of [[N(1, 2), "used"], [N(3, 0), "used"], [N(2, 100), "seats"], [N(-1, 1), "seats"], [N(2.5, 1), "seats"], [N("3", 1), "seats"], [{ standard: 3 }, "seats"], [null, "seats"]]) { const r = await seats(n, { pay: true }); assert.equal(r.d.why, why, JSON.stringify(n)); }
  assert.equal(w.stripe.total(), 32500); assert.match((await seats(N(1, 2))).d.error, /Remove a person or take back an invite first/);
  await ana.post("/team/" + t.id + "/remove", { uid: w.as("leo").id }); await ana.post("/team/" + t.id + "/uninvite", { id: (await v()).invites[0].id }); assert.equal((await seats(N(0, 2))).d.why, "seats"); assert.equal((await seats(N(1, 1))).status, 200); assert.equal(w.stripe.bill(), 15000);
});
run("only the admin, and not in the phone apps", async (w) => {
  const { ana, t, url, seats, invite } = await shop(w, N(2, 1)), leo = w.as("leo"); await w.join(t, ana, leo);
  assert.equal((await leo.post(url + "/seats", { seats: N(5, 1), pay: true })).status, 403); const m = (await leo.get(url)).d; assert.equal(m.seats, undefined); assert.equal(m.bill, undefined); assert.equal(m.prices, undefined);
  const p = await seats(N(5, 1), { pay: true }, app); assert.equal(p.status, 403); assert.equal((await seats(N(1, 1), {}, app)).status, 403);
  // Inviting there takes an empty seat; with none left it says that and nothing of money.
  assert.equal((await invite(["mia@shop.test"], {}, app)).status, 200); const none = await invite(["sam@shop.test"], { pay: true }, app); assert.equal(none.status, 409); assert.deepEqual(none.d, { error: "All seats are taken.", why: "taken" });
  assert.deepEqual((await ana.post(url + "/seat", { uid: leo.id, kind: "premium", pay: true }, app)).d, { error: "All seats are taken.", why: "taken" }); assert.equal(w.stripe.total(), 17500);
  await seats(N(3, 2), { pay: true }); await seats(N(2, 1)); const s = JSON.stringify((await ana.get(url, app)).d); assert.doesNotMatch(s, /\$|"(cents|price|bill|keep)":/); assert.match(s, /"have":\{"standard":3/);
});
run("an invite holds a seat from the moment it is sent; taken back, or its days over, the seat is empty again", async (w) => {
  const { ana, url, v, invite } = await shop(w, N(2, 1)), spare = async () => (await v()).seats.spare.standard;
  const look = (await invite(["leo@shop.test"], { look: true })).d; assert.deepEqual([look.pay, look.next, look.was], ["", "$175", "$175"]); assert.equal((await v()).invites.length, 0, "only looked");
  await invite(["leo@shop.test", "mia@shop.test"]); assert.equal(await spare(), 0); await invite(["leo@shop.test"]); assert.equal(await spare(), 0, "sent anew: still one seat");
  const id = async (e) => (await v()).invites.find((i) => i.email === e).id; await ana.post(url + "/uninvite", { id: await id("mia@shop.test") }); assert.equal(await spare(), 1);
  await invite(["leo@shop.test"], { kind: "premium", pay: true }); assert.equal(await spare(), 2, "now for a Premium seat: the Standard one is empty"); assert.equal(w.stripe.bill(), 30000);
  const leo = await id("leo@shop.test"); w.forward(21 * DAY + 1000); assert.deepEqual(two((await v()).seats.spare), [2, 1]); assert.equal(w.stripe.total(), 17500 + 12500);
  // Sent again after its days: it holds a seat again; none left, it is bought first.
  assert.equal((await ana.post(url + "/resend", { id: leo })).status, 200); assert.deepEqual(two((await v()).seats.spare), [2, 0]); await invite(["eva@shop.test"], { kind: "premium", pay: true }); w.forward(21 * DAY + 1000); w.stripe.renew(); await v("?fresh=1");
  await invite(["sam@shop.test", "zoe@shop.test"], { kind: "premium" }); const paid = w.stripe.total(), no = await ana.post(url + "/resend", { id: leo }); assert.equal(no.status, 409); assert.equal(no.d.why, "pay"); assert.equal(w.stripe.total(), paid);
  assert.equal((await ana.post(url + "/resend", { id: leo, pay: true, most: no.d.most })).d.sent.length, 1); assert.equal(w.stripe.total(), paid + no.d.most);
});
run("a yes to one price is not a yes to a higher one; pressed twice, one seat is bought", async (w) => {
  const { ana, t, v, seats, invite } = await shop(w); await w.join(t, ana, w.as("leo")); w.forward(28 * DAY);
  const q = (await invite(["mia@shop.test"])).d; assert.equal(q.why, "pay"); w.forward(2 * DAY + 1000); w.stripe.renew(); const had = w.stripe.total();
  const r = await invite(["mia@shop.test"], { pay: true, most: q.most }); assert.equal(r.status, 409); assert.equal(r.d.why, "pay"); assert.ok(r.d.most > q.most); assert.equal(w.stripe.total(), had, "a new month has begun: asked again, with its price"); assert.equal((await v()).invites.length, 0);
  assert.equal((await seats(N(4, 1), { pay: true, most: 100 })).d.why, "pay"); assert.equal(w.stripe.total(), had);
  const both = await Promise.all([1, 2].map(() => invite(["mia@shop.test"], { pay: true, most: r.d.most }))); assert.ok(both.some((x) => x.status === 200)); assert.equal(w.stripe.total(), had + r.d.most); assert.equal((await v()).invites.length, 1); assert.equal((await v()).seats.have.standard, 2);
});
run("inviting into a seat that was to go at the next bill: nothing now, and that bill is for it again", async (w) => {
  const { v, seats, invite } = await shop(w, N(3, 1)); await seats(N(1, 1)); await invite(["leo@shop.test"]); assert.equal(w.stripe.bill(), 15000);
  const look = (await invite(["mia@shop.test"], { look: true })).d; assert.deepEqual([look.pay, look.was, look.next], ["", "$150", "$175"]); assert.equal((await invite(["mia@shop.test"])).status, 200); assert.equal(w.stripe.bill(), 17500); assert.equal(w.stripe.total(), 20000); assert.deepEqual(two((await v()).seats.next), [2, 1]);
});
run("a team and invites from before: it begins with the seats it has paid for; an invite takes an empty one, else the person and the admin are told, and nobody is charged", async (w) => {
  const { ana, t, url, v, S, invite } = await shop(w, N(3, 1)), [leo, mia, sam] = ["leo", "mia", "sam"].map((n) => w.as(n)), l = {};
  for (const p of [leo, mia, sam]) l[p.name] = secretOf(await invite([p.email])); const zoe = w.as("zoe"); l.zoe = secretOf(await invite([zoe.email], { pay: true })); await ana.post(url + "/seats", { seats: N(4, 1) });
  // As it was kept until now: no number chosen, no invite holding a seat, and the next bill for the people only.
  const s = S(), paid = w.stripe.total(); s.chosen = null; for (const i of s.invites) delete i.seat; w.stripe.subs[0].items.data[0].quantity = 1; Object.assign(s.bill.sub.seats, { standard: 1 }); s.invites.push({ ...s.invites[0], id: "old-5", email: "eva@shop.test", hash: "x", at: 1 });
  let x = await v(); assert.deepEqual([two(x.seats.have), two(x.seats.spare), two(x.seats.next)], [[4, 1], [0, 0], [4, 1]]); assert.equal(w.stripe.bill(), 22500); assert.deepEqual(x.invites.map((i) => !!i.seatless), [false, false, false, false, true]);
  s.invites.pop(); const z = s.invites.find((i) => i.email === zoe.email); delete z.seat; const kim = w.as("kim"); assert.equal((await invite([kim.email])).status, 200, "one was empty");
  const no = await zoe.post("/team/join", { team: t.id, secret: l.zoe }); assert.equal(no.status, 409); assert.equal(no.d.why, "seat"); assert.match(no.d.error, /Ask its admin for one: they have been told/); assert.equal(no.d.tell, undefined); assert.equal(w.stripe.total(), paid);
  const told = () => w.sent.filter((m) => m.to === ana.email); assert.equal(told().length, 1); assert.match(told()[0].subject, /^zoe@shop\.test can’t join Sunny Shop yet$/); assert.match(told()[0].text, /no Standard seat is empty/); await zoe.post("/team/join", { team: t.id, secret: l.zoe }); assert.equal(told().length, 1, "once a day");
  x = await v(); const row = x.invites.find((i) => i.email === zoe.email); assert.ok(row.came > 0 && row.seatless); assert.equal(x.log[0].what, "no seat"); assert.equal(x.log[0].to, zoe.email);
  // The others have theirs; and Zoe once somebody has gone, or the admin sends hers again and pays for a seat.
  for (const p of [leo, mia, sam]) assert.equal((await p.post("/team/join", { team: t.id, secret: l[p.name] })).status, 200, p.name); const q = await ana.post(url + "/resend", { id: row.id }); assert.equal(q.d.why, "pay");
  await ana.post(url + "/remove", { uid: sam.id }); assert.equal((await zoe.post("/team/join", { team: t.id, secret: l.zoe })).status, 200); assert.equal(w.stripe.total(), paid); assert.equal(w.stripe.bill(), 22500);
}, { mail: true });
run("an old team that has ended begins again with its people, not with all it once paid for", async (w) => {
  const { ana, t, url, S, v } = await shop(w, N(5, 1)); await w.join(t, ana, w.as("leo")); await ana.post(url + "/cancel"); w.forward(31 * DAY); w.stripe.renew(); await v("?fresh=1"); S().chosen = null; assert.deepEqual(two((await v()).seats.next), [1, 1]);
});
run("ended and paid for again: for the number of seats chosen, which can be changed before", async (w) => {
  const { ana, t, url, seats, v } = await shop(w, N(4, 1)); await w.join(t, ana, w.as("leo")); await ana.post(url + "/cancel"); w.forward(31 * DAY); w.stripe.renew(); let x = await v("?fresh=1"); assert.equal(x.state, "ended"); assert.deepEqual([two(x.seats.have), two(x.seats.spare), x.bill.nextPrice], [[4, 1], [3, 0], "$225"]);
  const paid = w.stripe.total(); for (const [n, ok] of [[N(6, 1), 200], [N(0, 1), 409], [N(2, 1), 200]]) assert.equal((await seats(n)).status, ok); assert.equal(w.stripe.total(), paid, "nothing is paid by choosing"); assert.equal((await v()).bill.nextPrice, "$175");
  w.stripe.pay((await ana.post(url + "/checkout", { kind: "team", every: "month" })).d.url); x = await v("?fresh=1"); assert.equal(w.stripe.total(), paid + 17500); assert.deepEqual([x.state, two(x.seats.have), two(x.seats.spare), two(x.seats.next)], ["active", [2, 1], [1, 0], [2, 1]]); assert.equal(w.stripe.bill(), 17500);
});
run("a renewal the card refused: no seat can be bought till it is paid, and taking one off still counts on the bill after", async (w) => {
  const { v, seats, invite } = await shop(w, N(3, 1)); w.forward(30 * DAY + 1000); w.stripe.renew(false); assert.equal((await v("?fresh=1")).state, "past_due"); const n = w.stripe.total();
  const r = await seats(N(4, 1), { pay: true }); assert.equal(r.d.why, "owed"); assert.match(r.d.error, /See Billing/); await invite(["a@x.test", "b@x.test"]); assert.equal((await invite(["c@x.test", "d@x.test"], { pay: true })).d.why, "owed"); assert.equal(w.stripe.total(), n);
  assert.equal((await seats(N(2, 1))).status, 200); assert.equal(w.stripe.bill(), 17500, "the bill after this one"); assert.equal(w.stripe.invoices.at(-1).total, 20000, "the one that waits is as it was");
  w.stripe.subs[0].status = "active"; const x = await v("?fresh=1"); assert.deepEqual([x.state, two(x.seats.have), two(x.seats.next)], ["active", [3, 1], [2, 1]]);
});
run("a renewal the card refused: a seat's price isn't said first, only that the bill comes first", async (w) => {
  const { ana, t, url, v, invite } = await shop(w, N(2, 1)), leo = w.as("leo"); await w.join(t, ana, leo); w.forward(30 * DAY + 1000); w.stripe.renew(false); assert.equal((await v("?fresh=1")).state, "past_due"); const n = w.stripe.total();
  for (const r of [await ana.post(url + "/seat", { uid: leo.id, kind: "premium", look: true }), await ana.post(url + "/seat", { uid: leo.id, kind: "premium" }), await invite(["a@x.test", "b@x.test", "c@x.test"])]) { assert.deepEqual([r.status, r.d.why, r.d.pay, r.d.most], [409, "owed", undefined, undefined]); assert.match(r.d.error, /See Billing/); }
  assert.equal((await invite(["a@x.test"])).status, 200, "an empty seat costs nothing"); assert.equal(w.stripe.total(), n);
  w.stripe.subs[0].status = "active"; await v("?fresh=1"); const q = await ana.post(url + "/seat", { uid: leo.id, kind: "premium", look: true }); assert.equal(q.status, 200); assert.equal(q.d.pay, "$100");
});
run("taken off while the plan is cancelled, kept again, handed over, deleted and brought back: always the number chosen", async (w) => {
  const { ana, t, url, seats, v } = await shop(w, N(4, 2)), leo = w.as("leo"); await w.join(t, ana, leo, { kind: "premium" }); await ana.post(url + "/cancel"); assert.equal((await seats(N(2, 2))).status, 200); await ana.post(url + "/resume"); assert.equal(w.stripe.bill(), 30000); assert.equal((await v()).state, "active");
  assert.equal((await ana.post(url + "/hand", { uid: leo.id })).status, 200); assert.equal(w.stripe.bill(), 30000); assert.equal((await ana.post(url + "/seats", { seats: N(1, 2) })).status, 403); assert.equal((await leo.post(url + "/seats", { seats: N(1, 2) })).status, 200); assert.equal(w.stripe.bill(), 27500);
  assert.equal((await leo.post(url + "/delete", { confirm: "Sunny Shop" })).status, 200); assert.equal((await leo.post(url + "/undo")).status, 200); assert.deepEqual(two((await leo.get(url)).d.seats.next), [1, 2]); w.forward(31 * DAY); assert.equal(w.stripe.renew(), 27500);
});
run("paid for, and the rest of it never done: the seats are there, and on the next bill", async (w) => {
  const { t, seats, v } = await shop(w, N(3, 1)); await seats(N(1, 1)); await paySeats(w.env, t.id, (p) => ({ ...p, standard: 5 })); assert.equal(w.stripe.total(), 20000 + 5000); const x = await v(); assert.deepEqual([two(x.seats.have), two(x.seats.next)], [[5, 1], [5, 1]]); assert.equal(w.stripe.bill(), 25000);
});
run("taken off, but Stripe could not be told before it renewed: the seats are there that month, and still not on the bill after", async (w) => {
  const { seats, v } = await shop(w, N(4, 1)); w.stripe.down = true; assert.equal((await seats(N(1, 1))).status, 200); w.stripe.down = false; w.forward(30 * DAY + 1000); assert.equal(w.stripe.renew(), 22500);
  const x = await v("?fresh=1"); assert.deepEqual([two(x.seats.have), two(x.seats.next)], [[4, 1], [1, 1]]); assert.equal(w.stripe.bill(), 15000);
});
run("another kind of seat with an empty one there: taken at once and nothing paid, up or down; the one they leave stays, empty, with what is left in it", async (w) => {
  const { ana, t, url, v } = await shop(w, N(2, 2)), leo = w.as("leo"), a = await w.join(t, ana, leo), kind = (k, more = {}) => ana.post(url + "/seat", { uid: leo.id, kind: k, ...more }), use = async (n) => { const id = "u" + n; await account(w.env, a.place, "open", { id, est: 1 }); await account(w.env, a.place, "close", { id, ticks: n }); }, left = async () => { const m = (await account(w.env, a.place, "view")).view.month; return m.used; };
  const std = seatMonthOf("standard"); await use(Math.floor(std / 2)); assert.equal((await kind("premium", { look: true })).d.empty, "standard"); const up = await kind("premium"); assert.equal(up.status, 200); assert.deepEqual(two(up.d.seats.spare), [2, 0]); assert.equal(w.stripe.total(), 30000); assert.equal(w.stripe.bill(), 30000);
  const down = await kind("standard"); assert.equal(down.d.people.find((p) => p.uid === leo.id).kind, "standard", "at once"); assert.equal(down.d.people.find((p) => p.uid === leo.id).next, undefined); assert.deepEqual(two(down.d.seats.spare), [1, 1]); assert.equal(w.stripe.bill(), 30000);
  // (To and fro: the seats hold what they held, less what was used.)
  for (let i = 0; i < 6; i++) await kind(i % 2 ? "standard" : "premium"); const s = w.env.TEAM.of(t.id), all = Object.values(s.month.spare).flat().reduce((x, y) => x + y, 0) + w.env.PLAN_ACCOUNT.of(a.place).month.max + w.env.PLAN_ACCOUNT.of(t.place).month.max; assert.ok(all <= 2 * std + 2 * seatMonthOf("premium"), all + ""); assert.ok(await left() > 0); assert.ok((await v()).ok);
});
run("no empty one: the seat itself changes. In one that was to go, nothing is paid now and the next bill is for the change", async (w) => {
  const { ana, t, url, seats } = await shop(w, N(1, 2)), leo = w.as("leo"); await w.join(t, ana, leo); await seats(N(1, 1)); assert.equal(w.stripe.bill(), 15000);
  const x = (await ana.post(url + "/seat", { uid: leo.id, kind: "premium", look: true })).d; assert.deepEqual([x.pay, x.next, x.empty], ["", "$250", undefined]); const r = await ana.post(url + "/seat", { uid: leo.id, kind: "premium" }); assert.equal(w.stripe.total(), 27500); assert.equal(w.stripe.bill(), 25000); assert.deepEqual(two(r.d.seats.next), [0, 2]);
});
run("a new team's first invites hold seats that were paid for with it", async (w) => {
  const ana = w.as("ana"), r = await ana.post("/team", { name: "Shop", every: "month", emails: ["leo@shop.test", "mia@shop.test"], kind: "standard" }); w.stripe.pay(r.d.url); assert.equal(w.stripe.total(), 17500); const m = (await ana.get("/team?paid=1")).d.made; assert.equal(m.sent.length, 2); assert.deepEqual(two((await ana.get("/team/" + m.id)).d.seats.spare), [0, 0]);
  assert.equal((await w.as("bob").post("/team", { name: "B", every: "month", emails: ["x@b.test", "y@b.test"], seats: N(1, 1) })).d.why, "seats");
});
run("by the year: a seat for the days left of the year, fewer from the yearly renewal", async (w) => {
  const { seats, v } = await shop(w, N(2, 1), { every: "year" }); w.forward(73 * DAY); const r = await seats(N(3, 1), { pay: true }); assert.equal(r.status, 200); assert.equal(w.stripe.total(), 175000 + 20000); await seats(N(1, 1)); const x = await v(); assert.equal(x.bill.nextPrice, "$1,500"); assert.ok(x.seats.at - Date.now() > 290 * DAY); w.forward(293 * DAY); assert.equal(w.stripe.renew(), 150000);
});
run("an empty seat gives nobody anything: who takes it has what is left of it, and one bought in the middle holds the days left", async (w) => {
  const { ana, t, url, seats } = await shop(w, N(1, 1)), max = (p) => w.env.PLAN_ACCOUNT.of(p).month.max, std = seatMonthOf("standard"); w.forward(15 * DAY); await seats(N(2, 1), { pay: true }); assert.equal(max(t.place), seatMonthOf("premium"));
  const a = await w.join(t, ana, w.as("leo")), b = await w.join(t, ana, w.as("mia")); assert.equal(max(a.place), std); assert.ok(Math.abs(max(b.place) - std / 2) < std / 1000);
  await account(w.env, a.place, "open", { id: "u", est: 1 }); await account(w.env, a.place, "close", { id: "u", ticks: std }); await ana.post(url + "/remove", { uid: w.as("leo").id }); const c = await w.join(t, ana, w.as("sam")); assert.equal(max(c.place), 0, "used up this month"); assert.equal(w.stripe.total(), 15000 + 1250);
});
run("free teams have no seats to count", async (w) => {
  const ana = w.as("ana", "free@x.test"), t = await w.team(ana), url = "/team/" + t.id; assert.equal((await ana.post(url + "/invite", { emails: ["a@x.test", "b@x.test", "c@x.test"], kind: "premium" })).status, 200); const v = (await ana.get(url)).d; assert.equal(v.seats, undefined); assert.ok(v.invites.every((i) => !i.seatless)); assert.equal((await ana.post(url + "/seats", { seats: N(3, 1) })).status, 409); assert.equal((await team(w.env, t.id, "who")).sub, null);
}, { free: "free@x.test" });
test("the terms, the guide and making a team say it as it is", async () => {
  const terms = (await handleLegal(new Request("https://gofarther.test/terms"), "/terms", { plans: true, teams: true }).text()).replace(/\s+/g, " "), read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.match(terms, /The admin decides how many seats the team has, and each bill is for that number, whether somebody has the seat or it is empty: \$25 a month for a Standard seat or \$125 a month for a Premium seat\./); assert.match(terms, /Fewer count from the next bill; only empty seats can be taken off, and nothing is paid back\./);
  for (const s of [terms, read("public/team.js"), read("public/docs.html"), read("container/coder-docs.txt")]) assert.doesNotMatch(s, /added to the bill when they join|Each person who joins is added to the bill/);
  assert.match(read("container/coder-docs.txt"), /## A team's seats\n[\s\S]*an empty seat stays until the admin takes it off\./); assert.doesNotMatch(/<section id="team-seats">[\s\S]*?<\/section>/.exec(read("public/docs.html"))[0], /\$/, "the guide shows in the phone apps too: no price");
});
run("paid by the year: what the button said is what is taken; another price by now is said again first", async (w) => {
  const { ana, url, v, seats } = await shop(w, N(1, 1)), said = (await v()).bill.yearlyCents; assert.equal(said, 150000); await seats(N(5, 1), { pay: true }); const paid = w.stripe.total();
  const r = await ana.post(url + "/yearly", { bill: said }); assert.deepEqual([r.status, r.d.why, r.d.bill], [409, "pay", 250000]); assert.equal(w.stripe.total(), paid); assert.equal((await v()).bill.every, "month");
  const y = await ana.post(url + "/yearly", { bill: 250000 }); assert.equal(y.status, 200); assert.equal(y.d.bill.every, "year"); assert.equal(w.stripe.total() - paid, 250000 - 25000);
});
run("paid by the year while some seats end with this month: what is left of those comes off too, but not once their usage is used", async (w) => {
  const { ana, t, url, v, seats } = await shop(w, N(5, 1)), leo = w.as("leo"), a = await w.join(t, ana, leo); await account(w.env, a.place, "open", { id: "u1", est: 1 }); await account(w.env, a.place, "close", { id: "u1", ticks: seatMonthOf("standard") });
  await ana.post(url + "/remove", { uid: leo.id }); assert.equal((await seats(N(1, 1))).status, 200); const paid = w.stripe.total(), r = await ana.post(url + "/yearly"); assert.deepEqual([r.status, r.d.why], [409, "spent"]); assert.match(r.d.error, /Keep them as they are first, or pay yearly after that bill/); assert.equal(w.stripe.total(), paid); assert.equal((await v()).bill.every, "month");
  // Kept: it is one of the year's, and what was used of it comes along.
  await seats(N(5, 1)); assert.equal((await ana.post(url + "/yearly")).status, 200); assert.equal(w.stripe.total() - paid, 250000 - 25000);
});
run("the same with somebody who goes to a smaller seat at the next bill", async (w) => {
  const { ana, t, url } = await shop(w, N(1, 2)), leo = w.as("leo"); await w.join(t, ana, leo, { kind: "premium" }); await w.join(t, ana, w.as("mia")); assert.equal((await ana.post(url + "/seat", { uid: leo.id, kind: "standard" })).status, 200); const paid = w.stripe.total();
  assert.equal((await ana.post(url + "/yearly")).d.why, "spent"); assert.equal((await ana.post(url + "/seat", { uid: leo.id, kind: "premium" })).status, 200); assert.equal((await ana.post(url + "/yearly")).status, 200); assert.equal(w.stripe.total() - paid, 275000 - 27500);
});
run("after the bill the year is for the seats there are then", async (w) => {
  const { ana, url, v, seats } = await shop(w, N(5, 1)); await seats(N(1, 1)); w.forward(30 * DAY + 1000); assert.equal(w.stripe.renew(), 15000); await v("?fresh=1"); const paid = w.stripe.total();
  const y = await ana.post(url + "/yearly"); assert.equal(y.status, 200); assert.equal(w.stripe.total() - paid, 150000 - 15000);
});
run("a year begun in the middle of a month: what was used of a seat since left empty comes along, as a person's own does", async (w) => {
  const { ana, t, url, S } = await shop(w, N(3, 1)), leo = w.as("leo"), a = await w.join(t, ana, leo), std = seatMonthOf("standard"); await account(w.env, a.place, "open", { id: "u1", est: 1 }); await account(w.env, a.place, "close", { id: "u1", ticks: std });
  w.forward(15 * DAY); assert.equal((await ana.post(url + "/remove", { uid: leo.id })).status, 200); assert.equal((await ana.post(url + "/yearly")).status, 200);
  const l = [...S().month.spare.standard].sort((x, y) => x - y); assert.equal(l.length, 3); assert.ok(Math.abs(l[0] - std / 2) < std / 1000, "half of the month was still to come, and it was used: " + l[0] / std); assert.deepEqual(l.slice(1), [std, std]);
  w.forward(31 * DAY); await ana.get(url + "?fresh=1"); assert.deepEqual(S().month.spare.standard, [std, std, std], "the next month is whole");
});
