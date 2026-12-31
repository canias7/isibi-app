// OUR OWN PAYMENT PAGE IN A BROWSER (2026-12-29; public/pay.js): the team's page and a plan's, what they say and add up, seats pressed fast, the
// year, a refused card, paid and not paid, two tabs, a page open too long, Stripe's script missing, and who still goes to Stripe's page. The real
// page with its real safety headers and the real Worker; Stripe and its form are stand-ins (pay-page-kit.mjs). No network, no key, no payment.
//
//   TEAM_SHOTS=<folder> node --test test/pay-page-1229.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { open, done, skip, shot } from "./team-page-kit.mjs";
import { stripeInBrowser } from "./pay-page-kit.mjs";
import { world, PRICES } from "./team-fakes.mjs";

test.after(done);
const ON = { STRIPE_PUBLISHABLE_KEY: "pk_test_fake", STRIPE_MANAGED: "off", APP_ORIGIN: "https://gofarther.test" }, cents = (id) => PRICES[id.replace("price_", "")];
const lines = (s) => Object.values(s.asked.line_items).map((l) => l.price.replace("price_", "") + " x" + l.quantity);
const run = (name, o, fn) => test(name, skip, async () => {
  const w = world({ mail: true, more: { ...ON, ...o.more }, ...(o.free ? { free: "ana@shop.test" } : {}) }), pretend = { ...o.stripe }, ana = w.as("ana"), opened = [];
  const go = async (more = {}) => { const x = await open(w, ana, { ...o, ...more, before: async (ctx) => { await stripeInBrowser(ctx, w.stripe, cents, pretend); if (o.clock) await ctx.addInitScript("{ const n = Date.now; Date.now = () => n() + " + o.clock + "; }"); if (o.desktop) await ctx.addInitScript("window.opened = []; window.open = (u) => { window.opened.push(u); return null; }; window.gofartherDesktop = {};"); } }); x.csp = []; x.p.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) x.csp.push(m.text()); }); opened.push(x); return x; };
  try { const x = await go(); await fn({ ...x, w, S: w.stripe, ana, pretend, go, sum: async () => (await x.p.innerText(".pay-sum")).replace(/\s+/g, " "), ready: () => x.p.waitForFunction(() => { const f = document.querySelector("#payStripe"); return f && f.querySelector("[data-pay]") && !f.inert; }, null, { timeout: 15000 }) }); assert.deepEqual(await x.wide(), []); assert.deepEqual(x.errors, []); assert.deepEqual(x.csp.filter((t) => !/fonts\.googleapis/.test(t)), []); }
  finally { for (const x of opened) await x.ctx.close(); w.end(); }
});
/** A picture of the whole page, however long it is. */
const snap = async (p, name) => { if (!process.env.TEAM_SHOTS) return; const v = p.viewportSize(); await p.setViewportSize({ width: v.width, height: await p.evaluate(() => Math.ceil(document.querySelector(".pay-wrap").getBoundingClientRect().height)) }); await p.waitForTimeout(400); await shot(p, name); await p.setViewportSize(v); };
const more = (p, k, n = 1) => p.evaluate(([q, i]) => { for (; i > 0; i--) document.querySelector(q).click(); }, ['[data-more="' + k + '"]', n]);

for (const [where, dark] of [["web", false], ["small", false], ["web", true], ["small", true]]) {
  const tag = where + (dark ? "-dark" : "");
  run("the team's page: " + tag, { where, dark, at: "/team/new", height: 1000, stripe: { tax: true } }, async ({ p, S, sum, ready, see, pretend }) => {
    await ready(); assert.equal((await p.innerText(".pay-pick")).replace(/\s+/g, " ").trim(), "Yearly Save 17% Monthly Standard seats $25 / month For everyday work Premium seats $125 / month 5x the usage of Standard. The first one is yours, as admin.");
    assert.equal(await sum(), "Go Farther Team Everything in Personal for each person Secure workspace with SAML SSO and MFA See who is working and on what Invite and remove people Shared plugins, skills and permissions 1 Standard seat $25.00 1 Premium seat $125.00 Tax From your address Due today $150.00");
    assert.equal(await p.innerText(".pay-card li b"), "Secure workspace with SAML SSO and MFA");
    for (const k of ["standard", "premium"]) assert.equal(await p.isDisabled('[data-less="' + k + '"]'), true, "never below the smallest team");
    await more(p, "standard", 3); await see("Due today $225.00", ".pay-sum"); await ready(); assert.deepEqual(lines(S.sessions[0]), ["team_standard_month x4", "team_premium_month x1"]); assert.equal(await p.isDisabled('[data-less="standard"]'), false);
    assert.equal(pretend.asked.filter((x) => x === "address").length, 0); assert.match(await p.innerText(".pay-fine"), /You invite your people after paying\. Renews every month until you cancel\.\s+Payments by Stripe\. By paying, you agree to the Terms\./);
    const seen = await p.evaluate(() => { const c = document.querySelector(".pay-page"), box = (q) => document.querySelector(q).getBoundingClientRect(); return { look: window.stripeSeen.looks[0], keys: window.stripeSeen.keys, tops: [".pay-ways", ".pay-seats", ".pay-sum", ".pay-form"].map((q) => box(q).top), side: getComputedStyle(document.querySelector("#gfSideWrap")).display, bar: getComputedStyle(document.querySelector(".cd-page-bar")).display, rail: [...document.querySelectorAll(".gf-rail")].filter((e) => e.getClientRects().length).length, edges: [box(".pay-sum").left, innerWidth - box(".pay-sum").right], ink: getComputedStyle(c).color }; });
    assert.deepEqual(seen.keys, ["pk_test_fake"]); assert.equal(seen.look.theme, dark ? "night" : "stripe"); assert.equal(seen.look.variables.colorText, dark ? "#efefef" : "#1e1e1e"); assert.equal(seen.ink, dark ? "rgb(239, 239, 239)" : "rgb(30, 30, 30)"); assert.deepEqual([seen.side, seen.bar], ["none", "none"]); if (where === "small") { assert.equal(seen.rail, 0, "the bar at the bottom would lie over the form"); assert.deepEqual(seen.edges, [18, 18]); } for (const v of Object.values(seen.look.variables)) assert.ok(v, "every value is there");
    if (where === "small") assert.deepEqual(seen.tops, [...seen.tops].sort((a, b) => a - b), "one column: choices, seats, what it comes to, paying"); else assert.equal(seen.tops[2], seen.tops[0]);
    await snap(p, "pay-team-" + tag);
    await p.click(".pay-back"); await p.waitForURL("**/plans?for=business").catch(() => {}); await see("Create a team"); assert.equal(S.charges.length, 0);
  });
  run("a plan's page: " + tag, { where, dark, at: "/plans", height: 1000 }, async ({ p, S, sum, ready, see }) => {
    await see("Get Pro"); await p.click('[data-pl="get:pro"]'); await p.waitForURL("**/plans/pay?plan=pro&every=month"); await ready();
    assert.equal(await sum(), "Go Farther Pro Coder builds and fixes your apps Mates do tasks for you Usage for everyday work Pro, monthly $20.00 Tax $0.00 Due today $20.00", "with tax switched off, what Stripe says of it");
    assert.equal(await p.locator(".pay-seats").count(), 0); assert.match(await p.innerText(".pay-fine"), /^Renews every month/); await snap(p, "pay-pro-" + tag);
    await p.click(".pay-way:first-child"); await see("Pro, yearly $200.00", ".pay-sum"); await ready(); assert.deepEqual(lines(S.sessions[0]), ["pro_year x1"]);
    await p.click("[data-pay]"); await see("Your Pro plan is on"); assert.equal(S.charges.length, 1); assert.equal(S.charges[0].amount, 20000);
  });
}

run("many presses are few changes, the last one wins, and nobody pays for old seats", { at: "/team/new?every=year" }, async ({ p, S, ready, see, sum }) => {
  await ready(); assert.match(await sum(), /1 Standard seat \$250\.00 1 Premium seat \$1,250\.00 .*Due today \$1,500\.00/); let let_ = null; S.slow = () => new Promise((ok) => { let_ = ok; });
  await more(p, "standard", 5); assert.equal(await p.evaluate(() => document.querySelector("#payStripe").inert), true, "held still from the first press"); await p.waitForTimeout(700); assert.ok(let_, "asked once");
  await more(p, "standard", 4); await more(p, "premium", 1); await p.evaluate(() => { window.stripeSeen.press(); }); await p.waitForTimeout(700); assert.equal(await p.evaluate(() => window.stripeSeen.confirms), 0, "Pay pressed while the seats change waits for them");
  assert.equal(S.asked.filter((a) => a.m === "POST" && /sessions\/cs_\w+$/.test(a.path)).length, 1, "one change at a time");
  S.slow = null; let_(); await p.waitForURL((u) => u.pathname !== "/team/new" || u.search.includes("paid")).catch(() => {}); await see("Set up your team");
  assert.deepEqual(lines(S.sessions[0]), ["team_standard_year x10", "team_premium_year x2"]); assert.equal(S.total(), 10 * 25000 + 2 * 125000, "what was on the page is what was paid"); assert.equal(S.asked.filter((a) => a.m === "POST" && /sessions\/cs_\w+$/.test(a.path)).length, 2);
});

run("a number typed, and the most people in all", { at: "/team/new" }, async ({ p, S, ready, see }) => {
  await ready(); const i = p.locator('[data-n="standard"]'); await i.fill("250"); assert.equal(await i.inputValue(), "99"); await see("99 Standard seats $2,475.00", ".pay-sum"); for (const k of ["standard", "premium"]) assert.equal(await p.isDisabled('[data-more="' + k + '"]'), true); await ready(); assert.deepEqual(lines(S.sessions[0]), ["team_standard_month x99", "team_premium_month x1"]);
  await i.fill("0"); await i.blur(); assert.equal(await i.inputValue(), "99"); await i.fill("-3x"); assert.equal(await i.inputValue(), "3"); await see("3 Standard seats $75.00", ".pay-sum"); await ready();
});

run("tax only as Stripe says it, a refused card, then paid: the team opens and asks its name", { at: "/team/new", stripe: { tax: true } }, async ({ p, S, ready, see, sum, ana }) => {
  await ready(); assert.match(await sum(), /Tax From your address Due today \$150\.00/); await p.fill("[data-zip]", "10001"); await p.locator("[data-zip]").blur(); await see("Tax $15.00 Due today $165.00", ".pay-sum");
  await more(p, "standard"); assert.match(await sum(), /Tax … Due today \$175\.00/, "the old tax is not said of the new seats"); await see("Tax $17.50 Due today $192.50", ".pay-sum"); await ready();
  await p.fill("[data-card]", "4000 0000 0000 0002".replace(/ /g, "")); await p.click("[data-pay]"); await see("Your card was declined."); assert.equal(S.charges.length, 0); assert.equal(await p.isDisabled('[data-more="standard"]'), false, "the seats can be changed again");
  await p.fill("[data-card]", "4242424242424242"); await p.click("[data-pay]"); await see("Set up your team"); assert.equal(S.total(), 17500); assert.equal((await ana.get("/team")).d.teams.length, 1);
});

run("back without having paid: said so, and the page can be opened again", { at: "/team/new?paid=1" }, async ({ p, S, see, ready }) => {
  await see("Checking your payment"); await p.evaluate(() => { const n = Date.now; Date.now = () => n() + 120000; }); await see("No payment yet"); assert.equal(S.charges.length, 0); await p.click("#tmForm"); await ready(); await see("Due today $150.00", ".pay-sum");
});

run("two tabs: the older one says so, and can take over", { at: "/team/new" }, async ({ p, S, ready, see, go }) => {
  await ready(); const b = await go(); await b.p.waitForFunction(() => { const f = document.querySelector("#payStripe"); return f && f.querySelector("[data-pay]") && !f.inert; }); assert.equal(S.sessions.filter((s) => s.status === "open").length, 1);
  await more(p, "standard"); await see("can’t be used any more"); assert.equal(await p.locator("[data-pay]").count(), 0); await p.click(".pay-note .pay-btn"); await ready(); await see("Due today $175.00", ".pay-sum"); assert.deepEqual(lines(S.sessions.at(-1)), ["team_standard_month x2", "team_premium_month x1"]);
  await b.p.evaluate(() => window.stripeSeen.look()); await b.see("Another payment page was opened"); assert.equal(S.charges.length, 0);
});

run("paid in another tab: this one goes to what was bought instead of selling it twice", { at: "/plans/pay?plan=pro&every=month" }, async ({ p, S, ready, see, ana, go }) => {
  await ready(); S.pay(S.sessions[0].id); await p.click(".pay-way:first-child"); await p.waitForURL("**/plans"); await see("Your plan"); assert.equal(S.subs.length, 1);
});
run("a team paid in another tab: this one opens it", { at: "/team/new" }, async ({ p, S, ready, see }) => { await ready(); S.pay(S.sessions[0].id); await more(p, "standard"); await see("Set up your team"); assert.equal(S.subs.length, 1); });

run("open too long: said, and loaded again when asked", { at: "/plans/pay?plan=max&every=month" }, async ({ p, S, w, ready, see }) => {
  await ready(); await see("Go Farther Max"); w.forward(32 * 60000); await p.click(".pay-way:first-child"); await see("can’t be used any more"); await p.click(".pay-note .pay-btn"); await ready(); await see("Max, yearly $1,000.00", ".pay-sum"); assert.equal(S.charges.length, 0);
});

run("a computer whose clock is hours ahead, or behind, pays like any other", { at: "/plans/pay?plan=pro&every=month", clock: 3 * 3600000 }, async ({ p, S, ready, see }) => {
  await ready(); await p.waitForTimeout(600); await ready(); assert.equal(await p.locator(".pay-note:not([hidden])").count(), 0, "not said to be open too long"); await p.click(".pay-way:first-child"); await see("Pro, yearly $200.00", ".pay-sum"); await ready(); await p.click("[data-pay]"); await see("Your Pro plan is on"); assert.equal(S.charges.length, 1);
});
run("the network goes right as somebody pays: said so, and trying again finds it paid, once", { at: "/plans/pay?plan=pro&every=month" }, async ({ p, S, ready, see }) => {
  await ready(); await p.evaluate(() => { window.stripeSeen.cut = true; }); await p.click("[data-pay]"); await see("Try again: nothing is paid twice."); assert.equal(S.charges.length, 1);
  await p.click("[data-pay]"); await see("Your Pro plan is on"); assert.equal(S.charges.length, 1); assert.equal(S.subs.length, 1);
});

run("Stripe's script can't be loaded: said, and Stripe's page is offered", { at: "/team/new", stripe: { gone: true } }, async ({ p, S, see }) => {
  await see("The payment form could not be loaded"); await more(p, "standard", 2); await p.click(".pay-note .pay-btn:nth-child(2)"); await p.waitForURL("https://checkout.stripe.com/**"); assert.deepEqual(lines(S.sessions.at(-1)), ["team_standard_month x3", "team_premium_month x1"]); await p.goBack(); await p.waitForSelector(".pay-page");
});

run("going to a payment page is a real page load, with its own safety headers; the others keep the strict ones", { at: "/plans?for=business" }, async ({ p, see, ready, S }) => {
  await see("Create a team"); await p.evaluate(() => { window.same = 1; }); assert.equal(await p.locator('script[src*="stripe"]').count(), 0); await p.click('[data-pl="team"]'); await ready(); assert.equal(await p.evaluate(() => window.same), undefined); assert.equal(await p.evaluate(() => document.querySelectorAll('script[src^="https://js.stripe.com/"]').length), 1);
  await p.click(".pay-back"); await see("Create a team"); assert.equal(await p.evaluate(() => typeof window.Stripe), "undefined"); assert.equal(S.charges.length, 0);
});

run("somebody with a plan, or no plan named, is taken to Plans", { at: "/plans/pay?plan=nothing" }, async ({ p, see, S, w, ana }) => {
  await p.waitForURL("**/plans"); await see("Get Pro"); assert.equal(S.sessions.length, 0);
  const r = await ana.post("/plan/checkout", { kind: "plan", plan: "pro", every: "month" }); S.pay(r.d.url); await ana.get("/plan?fresh=1"); await p.goto("https://gofarther.test/plans/pay?plan=max&every=month"); await p.waitForURL("**/plans"); await see("Your plan");
});

for (const [name, o] of [["without the key", { more: { STRIPE_PUBLISHABLE_KEY: "" } }], ["with Stripe as the seller", { more: { STRIPE_MANAGED: "" } }], ["in the desktop app", { desktop: true }]]) run("Stripe's page as before, " + name, { ...o, at: "/plans" }, async ({ p, S, see }) => {
  await see("Get Pro"); await p.click('[data-pl="get:pro"]'); if (o.desktop) { await see("Finish paying in your browser"); assert.match((await p.evaluate(() => window.opened))[0], /^https:\/\/checkout\.stripe\.com\//); await p.goto("https://gofarther.test/team/new"); } else { await p.waitForURL("https://checkout.stripe.com/**"); await p.goto("https://gofarther.test/team/new"); }
  await see("Create a team"); await see("Continue to payment"); assert.equal(await p.locator(".pay-page").count(), 0); assert.equal(S.sessions[0].asked.ui_mode, undefined);
});
run("a free account makes its team without paying", { at: "/team/new", free: true }, async ({ see, p }) => { await see("Your team is free."); assert.equal(await p.locator(".pay-page").count(), 0); });
run("the phone app shows no price and nothing to pay with", { at: "/plans/pay?plan=pro", where: "phone" }, async ({ p, see, S }) => { await see("No plan on this account"); assert.doesNotMatch(await p.innerText("body"), /\$|Pay with/); await p.goto("https://gofarther.test/team/new"); await see("Teams can’t be made here"); assert.equal(await p.locator(".pay-page").count(), 0); assert.equal(S.sessions.length, 0); });
