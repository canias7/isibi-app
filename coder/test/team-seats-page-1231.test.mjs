// HOW MANY SEATS A TEAM HAS, AS ITS PAGES SHOW IT (2026-12-31): People, Billing, "Change seats", the invite's window and the account card; what is on a button is
// what the server charges, and the phone apps say nothing of money. The rules themselves: team-chosen-1231.test.mjs. Pictures: TEAM_SHOTS=<folder>.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { done, open, shot, skip } from "./team-page-kit.mjs";
after(done);

const DAY = 86400000, FIT = (x) => x.wide().then((l) => assert.deepEqual(l, []));
/** Sunny Shop: Ana's, with Mia and Sam on Standard seats, and `spare` more Standard ones that are empty. */
async function sunny(spare = 2, { premium = 1, every = "month", days = 0 } = {}) {
  const w = world({ mail: true, more: { APP_ORIGIN: "https://gofarther.test" } }), [ana, mia, sam] = ["ana", "mia", "sam"].map((k) => w.as(k)); for (const [p, name] of [[ana, "Ana"], [mia, "Mia"], [sam, "Sam"]]) await p.post("/profile", { name });
  const t = await w.team(ana, "Sunny Shop", { every, seats: { standard: 2 + spare, premium } }), at = { ana: t, mia: await w.join(t, ana, mia), sam: await w.join(t, ana, sam) }; if (days) w.forward(days * DAY);
  return { w, ana, mia, sam, t, at, url: "/team/" + t.id, v: async () => (await ana.get("/team/" + t.id)).d };
}
const people = (s, o = {}) => open(s.w, s.ana, { team: s.t, at: "/team/people", ...o });
const run = (name, fn) => test(name, skip, async () => { const s = []; const make = async (...a) => { const x = await sunny(...a); s.push(x); return x; }; try { await fn(make); } finally { for (const x of s) x.w.end(); } });
/** The window's words and its main button; `n`: a kind's number. */
const win = async (x) => (await x.text(".tm-win")), main = (x) => x.p.locator(".tm-win .is-main"), more = (x, k) => x.p.click('[data-more="' + k + '"]'), less = (x, k) => x.p.click('[data-less="' + k + '"]'), n = (x, k) => x.p.inputValue("#tmN_" + k);
const post = (x, end) => JSON.parse(x.calls.filter((c) => c[0] === "POST" && c[1].endsWith(end)).at(-1)[3]);

run("People and Billing say how many seats there are and how many are empty; the lines come to the next bill", async (make) => {
  for (const where of ["web", "small"]) {
    const s = await make(), x = await people(s, { where }); await x.see("5 seats, 2 empty"); const t = await x.text(); assert.match(t, / 3 people · 5 seats, 2 empty · \$225 a month Change seats/); await FIT(x); await shot(x.p, "people-" + where);
    await s.ana.post(s.url + "/invite", { emails: ["kim@shop.test"], kind: "standard" }); await x.p.goto("https://gofarther.test/team/billing"); await x.see("Ends in"); const b = await x.text(); assert.match(b, /\$225 next bill/); assert.match(b, /5 seats, 1 empty Change seats/);
    assert.match(b, /Your seat Premium \$125/); assert.match(b, /2 Standard seats Mia, Sam \$50/); assert.match(b, /1 Standard seat Invited: kim@shop\.test \$25/); assert.match(b, /1 empty Standard seat \$25/); await FIT(x);
    assert.equal([...b.split("Pay yearly")[0].matchAll(/ \$(\d+)(?! next)/g)].map((m) => Number(m[1])).slice(1).reduce((a, y) => a + y, 0), 225); assert.deepEqual(x.errors, []); await x.ctx.close();
  }
  // Both kinds have empty ones: which is said.
  const s = await make(2, { premium: 2 }), x = await people(s); await x.see("6 seats, 3 empty (2 Standard, 1 Premium)"); await x.ctx.close();
});
run("Change seats, up: what is paid now is on the button, and that is what is charged", async (make) => {
  for (const where of ["web", "small"]) {
    const s = await make(2, { days: 15 }), x = await people(s, { where }); await x.see("Change seats"); await x.p.click('[data-do="seats"]'); await x.see("The team has 5 seats for $225 a month."); assert.equal(await main(x).isDisabled(), true); assert.match(await win(x), /Standard \$25 2 taken, 2 empty .*Premium \$125 Yours, as admin/); assert.equal(await x.p.isDisabled('[data-less="premium"]'), true);
    await more(x, "standard"); await more(x, "standard"); const t = await win(x); assert.match(t, /You pay \$25 now, for the days left until .+\. From then on the team has 7 seats for \$275 a month\. Plus tax where it applies\./); assert.equal(await main(x).innerText(), "Pay $25 now"); await FIT(x); await shot(x.p, "up-" + where);
    const paid = s.w.stripe.total(); await main(x).click(); await x.see("7 seats, 4 empty · $275 a month", ".tm-page"); assert.equal(s.w.stripe.total() - paid, 2500); assert.equal(s.w.stripe.bill(), 27500); assert.equal(await x.p.locator(".tm-win").count(), 0); assert.deepEqual(x.errors, []); await x.ctx.close();
  }
});
run("Change seats, down: from the next bill, only empty ones; then it is said, with the way back", async (make) => {
  for (const where of ["web", "small"]) {
    const s = await make(), x = await people(s, { where }); await x.see("Change seats"); await x.p.click('[data-do="seats"]'); await less(x, "standard"); await less(x, "standard"); assert.equal(await x.p.isDisabled('[data-less="standard"]'), true); const t = await win(x);
    assert.match(t, /All taken\. To have fewer, remove somebody or cancel an invite first\./); assert.match(t, /Until (.+) the team keeps the 5 seats it has\. From then on the team has 3 seats for \$175 a month\. Nothing is paid back\./); assert.equal(await main(x).innerText(), "Save"); await FIT(x); await shot(x.p, "down-" + where);
    await main(x).click(); await x.see("Keep 5 seats"); assert.match(await x.text(), /3 people · 5 seats, 2 empty Change seats .*From .+: 3 seats, \$175 a month Keep 5 seats/); await shot(x.p, "after-" + where); assert.equal(s.w.stripe.bill(), 17500); await FIT(x);
    await x.p.click('.gf-nav[data-do="go:team"]').catch(() => {}); await x.p.goto("https://gofarther.test/team/billing"); await x.see("Keep 5 seats"); await x.see("Ends in"); assert.match(await x.text(), /\$175 next bill/); assert.doesNotMatch(await x.text(), /empty Standard/); await x.p.click('[data-do="keepseats"]'); await x.see("2 empty Standard seats"); assert.equal(s.w.stripe.bill(), 22500); assert.equal(s.w.stripe.total(), 22500); assert.deepEqual(x.errors, []); await x.ctx.close();
  }
});
run("typed in, with the arrows, up and down in one go; in the yearly plan; and never past 100", async (make) => {
  const s = await make(2, { every: "year", days: 73, premium: 2 }), x = await people(s); await x.see("Change seats"); await x.p.click('[data-do="seats"]'); await x.p.fill("#tmN_standard", "6"); await x.p.press("#tmN_premium", "ArrowDown"); assert.equal(await n(x, "premium"), "1");
  assert.match(await win(x), /You pay \$400 now, .+ From then on the team has 7 seats for \$2,750 a year\./); await x.p.fill("#tmN_standard", "250"); assert.match(await win(x), /From then on the team has 99 seats/); assert.equal(await x.p.isDisabled('[data-more="premium"]'), true); await x.p.focus("#tmN_premium"); assert.equal(await n(x, "standard"), "98");
  await x.p.fill("#tmN_standard", "1"); await x.p.focus("#tmN_premium"); assert.equal(await n(x, "standard"), "2", "the people there"); await x.p.fill("#tmN_standard", "6"); const paid = s.w.stripe.total(); await main(x).click(); await x.see("8 seats", ".tm-page"); assert.equal(s.w.stripe.total() - paid, 40000); assert.equal(s.w.stripe.bill(), 275000); await x.ctx.close();
});
run("a card refused is said in the window; another price by now is shown first and asked again", async (make) => {
  const s = await make(0, { days: 15 }), x = await people(s); await x.see("Change seats"); await x.p.click('[data-do="seats"]'); await more(x, "standard"); s.w.stripe.refuse = true; await main(x).click(); await x.see("The card was refused, so nothing was changed.", ".tm-win"); assert.equal(await main(x).innerText(), "Pay $12.50 now"); assert.equal(s.w.stripe.bill(), 17500); s.w.stripe.refuse = false;
  // (The window stood open into the next month.)
  s.w.forward(16 * DAY); s.w.stripe.renew(); const paid = s.w.stripe.total(); await main(x).click(); await x.see("The price has changed. Read it again first.", ".tm-win"); assert.equal(s.w.stripe.total(), paid); assert.match(await main(x).innerText(), /^Pay \$2[45](\.\d\d)? now$/); const now = Math.round(Number((await main(x).innerText()).match(/\$([\d.]+)/)[1]) * 100); await main(x).click(); await x.see("4 seats, 1 empty", ".tm-page"); assert.equal(s.w.stripe.total(), paid + now); await x.ctx.close();
});
run("a seat that was there for nothing when the window opened, and is taken by now: its price is shown first, from both windows", async (make) => {
  for (const from of ["people", "usage"]) {
    const s = await make(0, { premium: 2 }), x = await people(s); await x.see("4 seats, 1 empty");
    if (from === "people") { await x.p.selectOption('[data-pick="seat:' + s.mia.id + '"]', "premium"); await x.see("Mia takes the empty Premium seat now."); }
    else { await x.p.click('[data-do="menu:' + s.mia.id + '"]'); await x.p.click('.tm-pop button:has-text("Usage")'); await x.see("An empty one is there, so there is nothing to pay"); }
    await s.ana.post(s.url + "/invite", { emails: ["kim@shop.test"], kind: "premium" }); const paid = s.w.stripe.total(); await main(x).click();
    await x.see(from === "people" ? "You pay $100 now, for the days left until" : "$100 now, for the days left", ".tm-win"); assert.equal(s.w.stripe.total(), paid, "nothing was taken before its price was shown");
    assert.equal(await x.p.locator(".tm-win").count(), 1); assert.equal(await main(x).innerText(), "Pay $100 now"); await main(x).click(); await x.p.waitForFunction(() => !document.querySelector(".tm-win")); assert.equal(s.w.stripe.total() - paid, 10000); assert.deepEqual(x.errors, []); await x.ctx.close();
  }
});
run("by the year: the window says the year's price; seats bought elsewhere since, and the new one is shown and asked again", async (make) => {
  const s = await make(0), x = await open(s.w, s.ana, { team: s.t, at: "/team/billing" }); await x.see("Pay yearly"); await x.p.click('[data-do="yearly"]'); assert.match(await win(x), /You pay \$1,750 for a year, less what is left of this month, now\./);
  await s.ana.post(s.url + "/seats", { seats: { standard: 6, premium: 1 }, pay: true }); const paid = s.w.stripe.total(); await main(x).click(); await x.see("The price has changed. Read it again first.", ".tm-win"); assert.equal(s.w.stripe.total(), paid); assert.match(await win(x), /You pay \$2,750 for a year/);
  await main(x).click(); await x.see("You pay yearly now.", ".tm-page"); assert.equal(s.w.stripe.total() - paid, 275000 - 27500); assert.deepEqual(x.errors, []); await x.ctx.close();
});
run("the same number said in two windows is bought once", async (make) => {
  const s = await make(0), x = await people(s); await x.see("Change seats"); await x.p.click('[data-do="seats"]'); await more(x, "standard"); await s.ana.post(s.url + "/seats", { seats: { standard: 3, premium: 1 }, pay: true }); const paid = s.w.stripe.total(); await main(x).click(); await x.see("4 seats, 1 empty", ".tm-page"); assert.equal(s.w.stripe.total(), paid); assert.equal(s.w.stripe.bill(), 20000); await x.ctx.close();
});
run("inviting: an empty seat is used and the bill stays; none left, how many are bought, for how much, and the button says so", async (make) => {
  for (const where of ["web", "small"]) {
    const s = await make(2, { days: 15 }), x = await people(s, { where }); await x.see("Invite"); await x.p.click('.tm-head [data-do="invite"]'); await x.see("Uses an empty seat. Your bill stays $225 a month."); await x.p.fill("#tmInv", "kim@shop.test"); assert.equal(await main(x).innerText(), "Send invite"); assert.match(await win(x), /For everyday work · 2 empty/); await FIT(x); await shot(x.p, "invite-empty-" + where);
    await x.p.fill("#tmInv", "kim@shop.test, lee@shop.test"); assert.match(await win(x), /Uses 2 empty seats\. Your bill stays \$225 a month\./); await x.p.fill("#tmInv", "kim@shop.test lee@shop.test joe@shop.test"); assert.match(await win(x), /Uses 2 empty seats\. You pay \$12\.50 now for 1 more, for the days left until .+\. From then on your bill is \$250 a month\. Plus tax/); assert.equal(await main(x).innerText(), "Buy 1 seat and invite");
    await x.p.fill("#tmInv", "kim@shop.test lee@shop.test"); await main(x).click(); await x.see("Invites sent"); await x.p.click(".tm-win .is-main"); assert.equal(s.w.stripe.total(), 22500); await x.see("5 seats · $225 a month");
    await x.p.click('.tm-head [data-do="invite"]'); await x.p.fill("#tmInv", "joe@shop.test"); assert.match(await win(x), /No Standard seat is empty\. You pay \$12\.50 now for 1 more, for the days left until .+\. From then on your bill is \$250 a month\. Plus tax where it applies\./); assert.equal(await main(x).innerText(), "Buy 1 seat and invite"); await FIT(x); await shot(x.p, "invite-none-" + where);
    s.w.stripe.refuse = true; await main(x).click(); await x.see("The card was refused, so nothing was changed.", ".tm-win"); assert.equal((await s.v()).invites.length, 2); s.w.stripe.refuse = false; await x.p.click('[data-kind="premium"]'); assert.match(await win(x), /No Premium seat is empty\. You pay \$62\.50 now for 1 more, .+ your bill is \$350 a month/); await main(x).click(); await x.see("Invite sent"); assert.equal(s.w.stripe.total(), 22500 + 6250); assert.equal(s.w.stripe.bill(), 35000); assert.deepEqual(x.errors, []); await x.ctx.close();
  }
});
run("what the windows say is what the server does: seats that were to go, somebody who moves at the next bill, an invite again", async (make) => {
  const s = await make(1, { premium: 2 }), leo = s.w.as("leo"); await s.w.join(s.t, s.ana, leo, { kind: "premium" }); await s.ana.post(s.url + "/seats", { seats: { standard: 2, premium: 2 } }); assert.equal(s.w.stripe.bill(), 30000);
  const x = await people(s); await x.see("Keep 5 seats"); await x.p.click('.tm-head [data-do="invite"]'); await x.p.fill("#tmInv", "kim@shop.test"); assert.match(await win(x), /Uses an empty seat, paid until .+\. From then on your bill is \$325 a month, not \$300\./); await main(x).click(); await x.see("Invite sent"); await main(x).click(); assert.equal(s.w.stripe.bill(), 32500); assert.equal(s.w.stripe.total(), 32500);
  // Leo to a Standard seat from the next bill (none is empty), then one more Premium seat and an invite on Standard.
  await x.p.selectOption('[data-pick="seat:' + leo.id + '"]', "standard"); await x.see("From then on the team’s bill is $225 a month."); await main(x).click(); await x.see("from", ".tm-page"); await x.see("$225 a month", ".tm-page"); assert.equal(s.w.stripe.bill(), 22500);
  await x.p.click('[data-do="seats"]'); await x.see("The team has 5 seats for $225 a month.", ".tm-win"); await more(x, "premium"); assert.match(await win(x), /You pay \$125 now, .+ From then on the team has 6 seats for \$350 a month/); await main(x).click(); await x.see("$350 a month", ".tm-page"); assert.equal(s.w.stripe.bill(), 35000); assert.equal(s.w.stripe.total(), 32500 + 12500);
  await x.p.click('.tm-head [data-do="invite"]'); await x.p.fill("#tmInv", "joe@shop.test"); assert.match(await win(x), /You pay \$25 now for 1 more, .+ From then on your bill is \$375 a month/); await main(x).click(); await x.see("Invite sent"); await main(x).click(); assert.equal(s.w.stripe.bill(), 37500); assert.equal(s.w.stripe.total(), 32500 + 12500 + 2500);
  // Kim's invite runs out; sent again with none empty, its price is asked first.
  s.w.forward(21 * DAY + 5000); const kim = (await s.v()).late.find((i) => i.email === "kim@shop.test"); await s.ana.post(s.url + "/seats", { seats: { standard: 3, premium: 2 } }); s.w.forward(10 * DAY); s.w.stripe.renew(); await s.ana.get(s.url + "?fresh=1"); const paid = s.w.stripe.total(); await x.p.reload(); await x.see("This invite ran out"); await x.p.click('[data-do="again:' + kim.id + '"]');
  await x.see("Send the invite again?"); assert.match(await win(x), /No Standard seat is empty\. You pay \$24\.17 now for 1 more, for the days left/); assert.equal(s.w.stripe.total(), paid); assert.equal(await main(x).innerText(), "Buy 1 seat and invite"); await main(x).click(); await x.see("Invite sent"); assert.equal(s.w.stripe.total(), paid + 2417); assert.deepEqual(x.errors, []); await x.ctx.close();
});
run("somebody's seat, with an empty one of that kind: taken now, nothing paid, and the one they leave stays empty; removing somebody leaves it empty too", async (make) => {
  const s = await make(0, { premium: 2 }), x = await people(s); await x.see("4 seats, 1 empty · $300 a month"); await x.p.selectOption('[data-pick="seat:' + s.mia.id + '"]', "premium"); await x.see("Mia takes the empty Premium seat now. The Standard seat stays, empty. Nothing to pay: your bill stays $300 a month."); await main(x).click(); await x.see("4 seats, 1 empty · $300 a month", ".tm-page"); assert.equal((await s.v()).seats.spare.standard, 1); assert.equal(s.w.stripe.total(), 30000);
  await x.p.click('[data-do="menu:' + s.sam.id + '"]'); await x.p.click('.tm-pop button:has-text("Remove from")'); await x.see("The seat stays, empty, for somebody else, and your bill stays the same. To have fewer seats, use “Change seats”."); await x.p.click(".tm-win .is-k"); await x.see("4 seats, 2 empty · $300 a month", ".tm-page"); assert.equal(s.w.stripe.bill(), 30000);
  await x.p.click('[data-do="seats"]'); await more(x, "standard"); await main(x).click(); await x.see("5 seats", ".tm-page"); await x.p.goto("https://gofarther.test/team/activity"); await x.see("Ana set the team to 3 Standard, 2 Premium seats"); await x.ctx.close();
});
run("an invite from before that holds no seat says so, and that the person came", async (make) => {
  const s = await make(1), link = (await s.ana.post(s.url + "/invite", { emails: ["kim@shop.test"], kind: "standard" })).d.sent[0].link, S = s.w.env.TEAM.all.get(s.t.id).it.s; delete S.invites.at(-1).seat; await s.ana.post(s.url + "/invite", { emails: ["lee@shop.test"], kind: "standard" }); const x = await people(s); await x.see("Standard, no empty seat yet · invited"); assert.equal((await s.w.as("kim").post("/team/join", { team: s.t.id, secret: link.split(".").at(-1) })).d.why, "seat");
  await x.p.reload(); await x.see("Standard, no empty seat when they came just now"); await x.p.goto("https://gofarther.test/team/activity"); await x.see("kim@shop.test could not join: no Standard seat was empty"); await x.ctx.close();
});
run("“Add a seat” in the account card opens Change seats", async (make) => {
  const s = await make(), x = await open(s.w, s.ana, { team: s.t }); await x.p.click("#gfMe, .gf-me"); await x.see("Add a seat"); await x.p.click('[data-sw^="add:"]'); await x.see("Change seats", ".tm-win"); assert.equal(new URL(x.p.url()).pathname, "/team/people"); await x.ctx.close();
});
run("an ended team chooses its seats before it pays again; nothing is charged by choosing", async (make) => {
  const s = await make(); await s.ana.post(s.url + "/cancel"); s.w.forward(31 * DAY); s.w.stripe.renew(); await s.ana.get(s.url + "?fresh=1"); const x = await people(s, { at: "/team/billing" }); await x.see("Start the plan again"); await x.p.click('[data-do="seats"]'); await less(x, "standard"); assert.match(await win(x), /When you start the plan again, the team has 4 seats for \$200 a month\./); assert.equal(await main(x).innerText(), "Save"); const paid = s.w.stripe.total(); await main(x).click(); await x.see("4 seats, 1 empty", ".tm-page"); assert.equal(s.w.stripe.total(), paid); await x.ctx.close();
});
run("a cancelled one says what it would be if the plan is kept", async (make) => {
  const s = await make(); await s.ana.post(s.url + "/cancel"); const x = await people(s, { at: "/team/billing" }); await x.see("Keep the plan"); await x.p.click('[data-do="seats"]'); await less(x, "standard"); assert.match(await win(x), /If you keep the plan, from then on the team has 4 seats for \$200 a month\./); await main(x).click(); await x.see("If you keep the plan, from", ".tm-page"); await x.see("4 seats, $200 a month", ".tm-page"); await x.ctx.close();
});
run("the phone app: how many are empty, no amount and no way to buy; an empty seat can be given, and without one it says so", async (make) => {
  const s = await make(1), x = await people(s, { where: "phone" }); await x.see("4 seats, 1 empty"); const t = await x.text(); assert.match(t, /3 people · 4 seats, 1 empty/); assert.doesNotMatch(t, /\$|Change seats|a month/); assert.equal(await x.p.locator('[data-do="seats"]').count(), 0); await FIT(x); await shot(x.p, "people-app");
  await x.p.click('.tm-head [data-do="invite"]'); await x.see("Uses an empty seat."); assert.doesNotMatch(await win(x), /\$|bill/); await x.p.fill("#tmInv", "kim@shop.test"); await shot(x.p, "invite-empty-app"); await main(x).click(); await x.see("Invite sent"); await main(x).click(); await x.see("4 seats", ".tm-page");
  await x.p.click('.tm-head [data-do="invite"]'); await x.p.fill("#tmInv", "lee@shop.test"); await x.see("All seats are taken."); assert.equal(await main(x).isDisabled(), true); assert.equal(await main(x).innerText(), "Send invite"); assert.doesNotMatch(await win(x), /\$|bill|buy/i); await shot(x.p, "invite-none-app"); assert.equal(s.w.stripe.total(), 20000); await x.p.keyboard.press("Escape");
  // Taken off on the website: from when, and no amount.
  await s.ana.post(s.url + "/uninvite", { id: (await s.v()).invites[0].id }); await s.ana.post(s.url + "/seats", { seats: { standard: 2, premium: 1 } }); await x.p.reload(); await x.see("From "); const a = await x.text(); assert.match(a, /From .+: 3 seats /); assert.doesNotMatch(a, /\$|Keep 4/); await shot(x.p, "after-app"); assert.deepEqual(x.errors, []); await x.ctx.close();
  const y = await open(s.w, s.ana, { team: s.t, where: "phone", at: "/" }); await y.p.click("#gfTabYou"); await y.p.click("button.ph-name"); await y.see("Mia", ".ac-sheet"); assert.doesNotMatch(await y.p.innerText(".ac-sheet"), /Add a seat|\$/); await y.ctx.close();
});
run("somebody who isn't the admin sees no seats and no amounts", async (make) => {
  const s = await make(2, { premium: 2 }), leo = s.w.as("leo"); await leo.post("/profile", { name: "Leo" }); const at = await s.w.join(s.t, s.ana, leo, { kind: "premium" }); await leo.post(s.url + "/agree", { ver: (await leo.get("/team")).d.teams[0].askVer });
  const x = await open(s.w, leo, { team: at, at: "/team/people" }); await x.see("4 people"); const t = await x.text(); assert.doesNotMatch(t, /\$|empty|Change seats|Invite/); await x.ctx.close();
});
