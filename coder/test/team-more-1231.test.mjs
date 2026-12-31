// MORE USE IN A TEAM, AND WHAT ITS BILLING SAYS (2026-12-31). While the team's payment is missing, "Buy more usage" and "Give more" led to a button to pay that
// was then refused; now they aren't there. In a plan's last month the window said "You can work again when it starts again", though it doesn't. An admin in a
// phone app had "Get more", with nothing behind it. And with fewer seats from the next bill, Settings > Billing had the seats of now beside the price of then.
import { test } from "node:test";
import assert from "node:assert/strict";
import { shop, open, skip, done } from "./team-page-kit.mjs";

test.after(done);
const BTN = '.pl-page [data-pl="askmore"]', line = (p, q) => p.evaluate((s) => document.querySelector(s).innerText.replace(/\s+/g, " "), q);
const usage = async (o, where) => { const g = await open(o.w, o.ana, { team: o.t, where, at: "/settings/plan" }); await g.see("Your usage this month"); await g.see("Usage by person"); return g; };
/** The payment for the month that began two days ago was declined. */
async function late(o) {
  const s = o.w.stripe.subs[0], n = Math.floor(o.w.clock() / 1000), start = n - 2 * 86400; s.status = "past_due";
  for (const i of s.items.data) { i.current_period_start = start; i.current_period_end = start + 30 * 86400; } s.p = { start, end: start + 30 * 86400 }; await o.ana.get("/team/" + o.t.id + "?fresh=1");
}

test("a payment is missing: nothing to buy is offered that would then be refused, on Usage and on the team's Usage", skip, async () => {
  const o = await shop(); await late(o); await o.spend("ana", .1); await o.spend("sam", .5);
  const g = await usage(o, "web"), { p } = g;
  try {
    assert.equal(await p.locator(BTN).count(), 0); await p.goto("https://gofarther.test/team/usage"); await g.see("Sam"); await g.see("100% used", ".tm-page"); assert.equal(await p.locator('.tm-page [data-do^="out:"]').count(), 0);
    assert.equal((await o.ana.post("/team/" + o.t.id + "/checkout", { kind: "pack", uid: o.ana.id, cents: 1000 })).status, 409, "and it is refused, as before"); assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test("the plan's last month: more can be had, and the window says when it ends, not that it starts again", skip, async () => {
  const o = await shop(); await o.ana.post("/team/" + o.t.id + "/cancel", {}); await o.spend("ana", .9);
  const g = await usage(o, "web"), { p } = g;
  try {
    await p.locator(BTN).first().click(); await p.waitForSelector(".tm-over"); const t = await line(p, ".tm-over"), end = await line(p, ".ac-use small");
    assert.match(end, /^Ends on /); assert.ok(t.includes("You can work again " + end.replace("Ends on", "after") + ", if you keep the plan"), t); assert.ok(t.includes("goes away when the month ends"), t); assert.doesNotMatch(t, /starts again/);
  } finally { await g.ctx.close(); }
});

test("a month that goes on: as before, with the day it starts again", skip, async () => {
  const o = await shop(); await o.spend("ana", .9); const g = await usage(o, "web"), { p } = g;
  try { await p.locator(BTN).first().click(); await p.waitForSelector(".tm-over"); const t = await line(p, ".tm-over"), at = (await line(p, ".ac-use small")).replace("Resets ", ""); assert.ok(t.includes("You can work again " + at) && t.includes("goes away when the month starts again"), t); } finally { await g.ctx.close(); }
});

test("a phone app: the admin has no button that leads nowhere; a member can still ask", skip, async () => {
  const o = await shop(); await o.agree("mia"); await o.spend("ana", 1.1); await o.spend("mia", 1.1); const g = await usage(o, "phone");
  try { assert.equal(await g.p.locator(BTN).count(), 0); assert.doesNotMatch(await line(g.p, ".pl-page"), /\$|Get more|Buy/); } finally { await g.ctx.close(); }
  const m = await open(o.w, o.mia, { team: o.at.mia, where: "phone", at: "/settings/plan" }); try { await m.see("Ask for more"); } finally { await m.ctx.close(); }
});

test("fewer seats from the next bill: Settings > Billing says how many the price is for", skip, async () => {
  const o = await shop(), look = async () => { const g = await open(o.w, o.ana, { team: o.t, at: "/settings/billing" }); await g.see("Renews on"); const t = await line(g.p, ".pl-head"); await g.ctx.close(); return t; };
  assert.match(await look(), /2 Premium seats, 2 Standard seats Renews on \w+ \d+ \$300 a month/);
  await o.ana.post("/team/" + o.t.id + "/remove", { uid: o.sam.id }); await o.ana.post("/team/" + o.t.id + "/seats", { seats: { standard: 1, premium: 2 } });
  assert.match(await look(), /2 Premium seats, 2 Standard seats, 1 empty Renews on \w+ \d+ with 3 seats \$275 a month/);
});

test("a smaller seat for somebody from the next bill: Settings > Billing says which seats the price is for", skip, async () => {
  const o = await shop(); await o.ana.post("/team/" + o.t.id + "/seat", { uid: o.leo.id, kind: "standard" }); const g = await open(o.w, o.ana, { team: o.t, at: "/settings/billing" });
  try { await g.see("Renews on"); assert.match(await line(g.p, ".pl-head"), /2 Premium seats, 2 Standard seats Renews on \w+ \d+ with 1 Premium seat, 3 Standard seats \$200 a month/); } finally { await g.ctx.close(); }
});

test("a team's plan that has ended, or is paused by the bank, is said of the team, not of a plan of one's own", skip, async () => {
  const o = await shop(), says = async (who, where, at, words) => { const g = await open(o.w, o[who], { team: who === "ana" ? o.t : o.at[who], where, at }); try { await g.see(words); } finally { await g.ctx.close(); } }, url = "/team/" + o.t.id, c = o.w.stripe.charges[0];
  o.w.stripe.fight(c, "needs_response"); await o.ana.get(url + "?fresh=1"); await says("mia", "web", "/settings/plan", "Your team’s plan is paused while a payment is being looked into with your bank."); for (const at of ["/team/usage", "/team/people"]) await says("ana", "web", at, "This team is paused while a payment is being looked into with your bank."); o.w.stripe.fight(c, "won"); await o.ana.get(url + "?fresh=1");
  await o.ana.post(url + "/cancel", {}); o.w.forward(31 * 86400e3); o.w.stripe.renew(); await o.ana.get(url + "?fresh=1");
  await says("ana", "web", "/team/usage", "This team is read only until its plan is paid.");
  for (const [who, where] of [["mia", "web"], ["leo", "phone"], ["ana", "web"]]) await says(who, where, "/settings/plan", "Your team’s plan has ended. Your chats and files are all still here to read.");
});

test("the team's Usage at a computer's width: a whole name is read beside its bar, and its line isn't broken into a column", skip, async () => {
  const o = await shop(); await o.mia.post("/profile", { name: "Alexandria Montgomery" }, { team: o.t.id }); await o.spend("mia", .5); const g = await open(o.w, o.ana, { team: o.t, at: "/team/usage" }), { p } = g;
  try {
    await g.see("Alexandria Montgomery"); await g.see("50% used"); const l = await p.$$eval(".tm-row.is-usage", (rows) => rows.map((r) => { const b = r.querySelector(".tm-two b"), s = r.querySelector(".tm-two small"), i = r.querySelector(".tm-use i").getBoundingClientRect(), box = r.querySelector(".tm-use i").parentNode.getBoundingClientRect(); return { cut: b.scrollWidth > b.clientWidth, lines: Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)), bar: Math.round((100 * i.width) / box.width), said: r.querySelector(".tm-used").textContent }; }));
    assert.equal(l.length, 4); for (const x of l) { assert.equal(x.cut, false); assert.ok(x.lines <= 2, JSON.stringify(x)); assert.ok(Math.abs(x.bar - parseInt(x.said, 10)) <= 1, "the bar is as long as the number: " + JSON.stringify(x)); }
  } finally { await g.ctx.close(); }
});
