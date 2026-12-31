// THE LOCK WITHOUT A PLAN (plan-lock.mjs, plan-lock.js) BESIDE EVERY OTHER STATE OF THE MONEY (2026-12-31): who it is for and who it isn't, for one
// person and in a team; what opens it up again; and that a team's seats and invites are never caught by it. The real page and routes, a pretend Stripe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world, page, end, wait, chromium } from "./money-page-kit.mjs";
import { shop, open, done } from "./team-page-kit.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 150000 }, DAY = 86400000, CARD = ".gf-lock-card";
test.after(async () => { await end(); await done(); });
const locked = (p) => p.evaluate(() => window.gfPlanLock.on()), cards = (p) => p.locator(CARD).count(), box = (p) => p.inputValue("#cdIn");
const strip = async (p) => ((await p.locator(".pl-strip").count()) ? (await p.locator(".pl-strip").first().innerText()).replace(/\s+/g, " ") : "");

for (const [state, words] of [["past_due", null], ["past_due+late+gone", "Your last payment didn't go through."], ["unpaid", "Your last payment didn't go through, so your plan is paused."], ["disputed", "Your plan is paused while a payment is being looked into"], ["active+gone", "You've used all of this month's plan."], ["ending+used", null], ["free", null]])
  test("not locked, with its own words and never the card: " + state, skip, async () => {
    const x = await page(await world(state)), { p } = x; try {
      await x.chatOpen(); assert.equal(await locked(p), false); await x.send("Make it blue"); await wait(400); assert.equal(await cards(p), 0); assert.equal(x.posts.filter(([a]) => /\/message$/.test(a)).length, 1, "it was sent");
      if (words) { assert.ok((await strip(p)).startsWith(words), await strip(p)); assert.equal(await box(p), "Make it blue"); }
      await p.keyboard.press("Control+Shift+M"); await wait(200); assert.equal(await cards(p), 0); assert.deepEqual(x.errors, []);
    } finally { await x.ctx.close(); }
  });

for (const state of ["none", "ended", "refunded"]) test("locked: " + state + "; Plans, Billing and paying are open, and once there is a plan everything is, with no reload", skip, async () => {
  const k = await world(state), x = await page(k), { p } = x; try {
    await x.chatOpen(); assert.equal(await locked(p), true); await p.evaluate(() => { window.same = 1; }); await x.send("Make it blue"); await p.waitForSelector(CARD); assert.equal(await box(p), "Make it blue"); assert.equal(x.posts.length, 0, "nothing was asked for");
    assert.doesNotMatch(await strip(p), /payment|card/i); await p.keyboard.press("Escape"); await p.waitForSelector(CARD, { state: "detached" });
    // (Pages of money: each opens, and what is pressed there works.)
    await p.evaluate(() => window.gfPlan.show("plans")); await p.waitForSelector(".pl-page"); await p.click('.pl-every button:has-text("Yearly")'); assert.equal(await cards(p), 0);
    await p.keyboard.press("Escape"); await p.waitForSelector(".pl-page", { state: "detached" }); await p.evaluate(() => window.gfPlan.show("billing")); await p.waitForFunction(() => /No plan|Ended/.test(document.querySelector(".pl-page").innerText)); assert.equal(await cards(p), 0);
    // (Paid somewhere else, another plan than the one before: looked at again, the lock is gone in the same page.)
    k.S.pay((await k.post("/checkout", { kind: "plan", plan: "max", every: "month" })).url); await k.ask("?fresh=1"); await wait(3100); await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await p.waitForFunction(() => !window.gfPlanLock.on());
    await p.evaluate(() => document.querySelector(".gf-item[data-chat]").click()); await p.waitForSelector("#cdIn"); await wait(300); await x.send("Make it blue"); await wait(1500); assert.equal(await cards(p), 0); assert.equal(await p.evaluate(() => window.same), 1); assert.equal(x.posts.filter(([a]) => /\/message$/.test(a)).length, 1); assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); }
});

test("in a team, Personal without a plan: locked there, free in the team; the admin's seats and invites are never caught; a team that ended has its own words", skip, async () => {
  const s = await shop(); try {
    for (const k of ["ana", "mia"]) { if ((await s[k].get("/team")).d.teams[0].askVer) await s.agree(k); await s.chat(k, "shop-" + k + "11", "Menu page", [["Make a menu page", "It is there."]]); }
    const sit = async (who, into, f) => { const x = await open(s.w, s[who], { team: into && s.at[who], at: "/" }); try { await x.p.waitForFunction(() => window.gfPlan && window.gfPlan.seen() && window.gfTeam.list); await f(x, x.p); assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); } };
    const talk = async (p) => { await p.waitForSelector(".gf-item[data-chat]", { state: "attached" }); await p.evaluate(() => document.querySelector(".gf-item[data-chat]").click()); await p.waitForSelector("#cdIn"); await wait(500); await p.fill("#cdIn", "Go on"); await p.press("#cdIn", "Enter"); await wait(900); };
    await sit("mia", false, async (x, p) => { assert.equal(await locked(p), true); });
    await sit("mia", true, async (x, p) => { assert.equal(await locked(p), false); await talk(p); assert.equal(await cards(p), 0); });
    await sit("ana", true, async (x, p) => {
      assert.equal(await locked(p), false); await p.evaluate(() => window.gfTeam.show("team-billing")); await x.see("Change seats", ".tm-page"); await p.click('.tm-page >> text="Change seats"'); await p.waitForSelector(".tm-win"); await p.click("#tmMore_standard"); await x.see("You pay", ".tm-win");
      await p.click('.tm-win >> text=/^Pay \\$/'); await p.waitForSelector(".tm-win", { state: "detached" }); await x.see("1 empty", ".tm-page"); assert.equal(await cards(p), 0);
      await s.ana.post("/team/" + s.t.id + "/invite", { emails: ["zed@shop.test"], kind: "standard" }); await p.evaluate(() => window.gfTeam.show("team-people")); await x.see("zed@shop.test", ".tm-page"); await p.click('.tm-page >> text="Invite"'); await p.fill("#tmInv", "new@shop.test"); await p.click('.tm-win >> text="Buy 1 seat and invite"'); await x.see("new@shop.test", ".tm-win"); assert.equal(await cards(p), 0);
    });
    s.w.stripe.subs.at(-1).status = "canceled"; await s.ana.get("/team/" + s.t.id + "?fresh=1");
    for (const who of ["mia", "ana"]) await sit(who, true, async (x, p) => { assert.equal(await locked(p), false); await talk(p); assert.equal(await cards(p), 0); assert.match(await strip(p), /^This team is read only until /); assert.equal(await box(p), "Go on"); });
  } finally { s.w.end && s.w.end(); }
});
