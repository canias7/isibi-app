// TEAM > BILLING, and every place the team's pages say an amount (2026-12-31): what is said is what Stripe charges. The real files, the real
// Worker and a pretend Stripe (team-page-kit.mjs), in a real browser.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { open, done, shot, shop, skip } from "./team-page-kit.mjs";
import { world } from "./team-fakes.mjs";

const DAY = 86400000, HOME = "https://gofarther.test";
after(done);
const run = (name, fn) => test(name, skip, async () => { const w = world({ more: { APP_ORIGIN: HOME } }), all = []; try { await fn(w, async (...a) => { const x = await open(w, ...a); all.push(x); return x; }); for (const x of all) assert.deepEqual(x.errors, []); } finally { for (const x of all) await x.ctx.close(); w.end(); } });
const usd = (c) => "$" + (c / 100).toLocaleString("en-US");
/** Every amount in the rows above the first bill, added up, is the next bill. */
const adds = async (x) => { const t = await x.text(), next = /\$([\d,]+) next bill/.exec(t)[1].replace(/,/g, ""), rows = await x.p.$$eval(".tm-page .tm-row", (l) => l.map((r) => r.innerText.replace(/\s+/g, " ")).filter((r) => / \$[\d,]+$/.test(r)).map((r) => Number(/\$([\d,]+)$/.exec(r)[1].replace(/,/g, "")))); assert.equal(rows.reduce((a, b) => a + b, 0), Number(next), t); return Number(next) * 100; };

for (const every of ["month", "year"]) run("a team with only its admin, by the " + every + ": the lines add up, and an invite says what the bill becomes", async (w, page) => {
  const ana = w.as("ana"), t = await w.team(ana, "Sunny Shop", { every }), k = every === "year" ? 10 : 1, x = await page(ana, { team: t, at: "/team/billing" });
  await x.see("next bill", ".tm-page"); assert.equal(await adds(x), w.stripe.bill()); assert.match(await x.text(), /2 seats, 1 empty Change seats .*1 empty Standard seat \$/); await shot(x.p, "one-" + every);
  await x.p.evaluate(() => window.gfTeam.show("team-people")); await x.see("1 person", ".tm-page"); await x.p.click('.tm-head [data-do="invite"]');
  await x.p.waitForSelector("#tmInv"); await x.p.fill("#tmInv", "leo@shop.test"); await x.see("Uses an empty seat. Your bill stays " + usd(15000 * k) + " a " + every + ".");
  await x.p.click('[data-kind="premium"]'); await x.see("No Premium seat is empty. You pay " + usd(12500 * k) + " now for 1 more, "); await x.see("From then on your bill is " + usd(27500 * k) + " a " + every + "."); await shot(x.p, "one-invite-" + every);
  await x.p.fill("#tmInv", "leo@shop.test, mia@shop.test"); await x.p.click('[data-kind="standard"]'); await x.see("Uses an empty seat. You pay " + usd(2500 * k) + " now for 1 more, "); await x.see("From then on your bill is " + usd(17500 * k) + " a " + every + ".");
  // …and so it is.
  await w.join(t, ana, w.as("leo"), { kind: "premium" }); assert.equal(w.stripe.bill(), 27500 * k, "the Standard seat stays, empty");
  await x.p.goto(HOME + "/team/billing"); await x.see("next bill", ".tm-page"); assert.equal(await adds(x), 27500 * k);
});
run("a Premium seat that was to go at the next bill: nothing now, and what the bill is after it", async (w, page) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana, "Shop", { seats: { standard: 1, premium: 2 } }); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/seats", { seats: { standard: 1, premium: 1 } }); assert.equal(w.stripe.bill(), 15000);
  const x = await page(ana, { team: t, at: "/team/people" }); await x.see("Keep 3 seats", ".tm-page"); await x.p.selectOption('[data-pick="seat:' + leo.id + '"]', "premium");
  await x.see("Nothing to pay now: this seat is paid until"); await x.see("From then on the team’s bill is $250 a month."); await shot(x.p, "free-premium"); await x.p.click(".tm-win .is-main"); await x.p.waitForFunction(() => !document.querySelector(".tm-win"));
  assert.equal(w.stripe.total(), 27500); assert.equal(w.stripe.bill(), 25000);
});
run("the list of what was paid: a pack with its receipt, a bill that waits to be paid with a way to pay it", async (w, page) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/set", { more: { on: true, cap: 10000, each: 5000 } });
  w.forward(DAY); w.stripe.pay((await ana.post("/team/" + t.id + "/checkout", { kind: "pack", uid: leo.id, cents: 2000 })).d.url); w.forward(29 * DAY + 1000); w.stripe.renew(false);
  const x = await page(ana, { team: t, at: "/team/billing" }); await x.see("$20, paid · Extra usage", ".tm-page"); await x.see("$150, not paid", ".tm-page"); await x.see("Your last payment didn’t go through", ".tm-page");
  assert.deepEqual(await x.p.$$eval(".tm-page a.tm-link", (l) => l.map((a) => a.innerText + " " + new URL(a.href).host)), ["Pay invoice.stripe.com", "Receipt pay.stripe.com", "Receipt invoice.stripe.com"]); await shot(x.p, "owed");
});
run("a renewal that waits for the bank's yes: said on Billing with the way to it, and gone once it is paid", async (w, page) => {
  const ana = w.as("ana"), t = await w.team(ana); w.forward(30 * DAY + 1000); w.stripe.renew(false); const x = await page(ana, { team: t, at: "/team/billing" });
  await x.see("$150, not paid", ".tm-page"); await x.see("Change the card before then.", ".tm-page"); assert.doesNotMatch(await x.text(), /bank wants/); w.stripe.invoices.find((i) => i.status === "open").asks = true;
  await x.p.goto(HOME + "/team/billing"); await x.see("Your bank wants to check that it’s you before it pays. Check and pay", ".tm-page"); assert.equal(await x.p.$eval(".tm-note a", (a) => new URL(a.href).host), "invoice.stripe.com"); await x.see("until it’s paid.", ".tm-page"); assert.doesNotMatch(await x.text(), /Change the card/, "another card is not what helps"); await shot(x.p, "bank-asks");
  // (On Stripe's page, in another tab. The team's page is looked at again.)
  await x.ctx.route("https://invoice.stripe.com/**", (r) => r.fulfill({ contentType: "text/html", body: "STRIPE'S PAGE" })); const [tab] = await Promise.all([x.ctx.waitForEvent("page"), x.p.click(".tm-note a")]);
  const i = w.stripe.invoices.find((y) => y.status === "open"); Object.assign(i, { status: "paid", amount_remaining: 0, asks: false }); w.stripe.subs.at(-1).status = "active"; await tab.close();
  await x.p.evaluate(() => window.dispatchEvent(new Event("focus"))); await x.p.waitForFunction(() => !/bank wants|not paid|didn’t go through/.test(document.querySelector(".tm-page").innerText), null, { timeout: 8000 });
});
run("back from Stripe's page with another card: what came of it is said once, and the address is clean again", async (w, page) => {
  const ana = w.as("ana"), t = await w.team(ana), said = [["paid", "active", "Paid. The payment that was declined went through with this card."], ["no", "past_due", "This card was declined too. Try another card."], ["ask", "past_due", "Your bank wants to check that it’s you before it pays."]];
  for (const [owed, state, words] of said) {
    const v = (await ana.get("/team/" + t.id)).d, asked = [], y = await page(ana, { team: t, at: "/plans" }); y.ctl.map = (p) => (p.endsWith("/team/" + t.id) ? (asked.push(y.calls.at(-1)[1]), { body: { ...v, state, ...(/card=1/.test(asked.at(-1)) ? { owed, ...(owed === "ask" ? { owedUrl: "https://invoice.stripe.com/i/1" } : {}) } : {}) } }) : null);
    await y.p.goto(HOME + "/team/billing?card=1"); await y.see(words, ".tm-page"); assert.equal(new URL(y.p.url()).search, ""); assert.equal(asked.filter((u) => /card=1/.test(u)).length, 1);
    assert.equal(await y.p.locator('.tm-page a[href="https://invoice.stripe.com/i/1"]').count(), owed === "ask" ? 1 : 0); await shot(y.p, "card-" + owed);
  }
});
run("the desktop app: Stripe's page for the card opens in the browser, and back in the app what came of it is said", async (w, page) => {
  const ana = w.as("ana"), t = await w.team(ana), v = (await ana.get("/team/" + t.id)).d, asked = [];
  const x = await page(ana, { team: t, at: "/plans" }); x.ctl.map = (p) => (p.endsWith("/team/" + t.id) ? (asked.push(x.calls.at(-1)[1]), { body: { ...v, state: "past_due", ...(/card=1/.test(asked.at(-1)) ? { owed: "no" } : {}) } }) : null);
  await x.ctx.addInitScript(([id, place, me]) => {
    if (!sessionStorage.getItem("d_s")) sessionStorage.setItem("d_s", localStorage.getItem("gf_session_v1"));
    const get = () => { const s = JSON.parse(sessionStorage.getItem("d_s")); return { ...s, proof: s.proof + "~" + id, user: { ...s.user, id: place }, place: { id, uid: place, person: me } }; };
    window.opened = []; window.open = (u) => { window.opened.push(u); return null; };
    window.gofartherDesktop = { account: { get: async () => get(), refresh: async () => get(), onChange() {}, signOut: async () => true, mfa: async () => true, setPlace: async () => ({ ok: true }) } };
  }, [t.id, t.place, ana.id]);
  await x.p.goto(HOME + "/team/billing"); await x.see("next bill", ".tm-page"); await x.p.click('[data-do="portal"]'); await x.p.waitForFunction(() => window.opened.length === 1); assert.match(await x.p.evaluate(() => window.opened[0]), /^https:\/\/billing\.stripe\.com\//);
  assert.match(w.stripe.asked.at(-1).b.return_url, /\/plan-done\?back=1$/); assert.ok(!asked.some((u) => /card=1/.test(u)));
  await x.p.waitForTimeout(200); await x.p.evaluate(() => window.dispatchEvent(new Event("focus"))); await x.see("This card was declined too. Try another card.", ".tm-page"); assert.equal(asked.filter((u) => /card=1/.test(u)).length, 1);
});
run("money given back is said beside its bill, and another way to pay by its name", async (w, page) => {
  const ana = w.as("ana"), t = await w.team(ana), c = w.stripe.charges[0], cus = w.stripe.customers[w.stripe.subs.at(-1).customer]; c.amount_refunded = 5000; w.stripe.card = null;
  cus.invoice_settings = { default_payment_method: { type: "card", card: { brand: "mastercard", last4: "4444" } } };
  const x = await page(ana, { team: t, at: "/team/billing" }); await x.see("Ends in 4444", ".tm-page"); await x.see("$150, partly refunded", ".tm-page"); await shot(x.p, "given-back");
  Object.assign(c, { refunded: true, amount_refunded: c.amount }); cus.invoice_settings.default_payment_method = { type: "cashapp", cashapp: {} };
  await x.p.goto(HOME + "/team/billing"); await x.see("$150, refunded", ".tm-page"); await x.see("Cash App", ".tm-page");
});
run("a team's last month, and one that isn't paid: Usage doesn't say that it starts again, and no bill is announced that won't come", async (w, page) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, leo); const day = (d) => new Date(d).toLocaleDateString("en-US", { day: "numeric", month: "long" }), end = (await ana.get(url)).d.bill.end;
  const x = await page(ana, { team: t, at: "/team/usage" }), out = async () => { await x.p.evaluate((u) => window.gfTeam.pages.ranOut(u), leo.id); await x.see("Leo", ".tm-win").catch(() => x.see("leo", ".tm-win")); const s = await x.text(".tm-win"); await x.p.keyboard.press("Escape"); return s; };
  await x.see("This month. Starts again on " + day(end) + ".", ".tm-page"); assert.match(await out(), new RegExp("fills up again on " + day(end)));
  assert.equal((await ana.post(url + "/cancel", {})).status, 200); await x.p.goto(HOME + "/team/usage"); await x.see("This month. Ends on " + day(end) + ".", ".tm-page"); let s = await out(); assert.doesNotMatch(s, /fills up again|can work again on/); assert.match(s, /If you keep the plan, your bill goes from \$150 to \$250 a month\. \$[\d.]+ now/);
  await x.p.evaluate(() => window.gfTeam.show("team-people")); await x.see("2 people", ".tm-page"); await x.p.selectOption('[data-pick="seat:' + leo.id + '"]', "premium"); await x.see("If you keep the plan, from then on the team’s bill is $250 a month.", ".tm-win"); await x.p.keyboard.press("Escape");
  const y = await page(ana, { team: t, at: "/team/usage", where: "phone" }); await y.see("% used", ".tm-page"); assert.doesNotMatch(await y.text(), /tarts again/); // (the phone app isn't told of the bill)
  await ana.post(url + "/resume", {}); w.forward(30 * DAY + 1000); w.stripe.renew(false); await ana.get(url + "?fresh=1"); await x.p.goto(HOME + "/team/usage"); await x.see("% used", ".tm-page"); assert.doesNotMatch(await x.text(), /[Ss]tarts again on/); assert.doesNotMatch(await out(), /fills up again|can work again on/);
});
run("Settings > Billing of a team whose payment was declined, is looked into, or that has ended: said there, and not that it is paid until some day", async (w, page) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, x = await page(ana, { team: t, at: "/settings/billing" }), at = async (words) => { await ana.get(url + "?fresh=1"); await x.p.goto(HOME + "/settings/billing"); await x.see(words, ".pl-page"); assert.doesNotMatch(await x.text(".pl-page"), /Paid until|Renews on/); };
  await x.see("Renews on", ".pl-page"); w.stripe.fight(w.stripe.charges[0], "needs_response"); await at("The team is paused while a payment is being looked into with your bank."); w.stripe.fight(w.stripe.charges[0], "won");
  w.forward(31 * DAY); w.stripe.renew(false); await at("Your last payment didn’t go through. The team works until "); await shot(x.p, "settings-owed"); w.forward(14 * DAY); await at("The team is read only, because the last payment didn’t go through.");
  assert.equal((await ana.post(url + "/cancel", {})).status, 200); await at("The team’s plan has ended.");
});
