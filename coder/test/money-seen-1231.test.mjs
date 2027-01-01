// WHAT A PERSON SEES OF THE MONEY (2026-12-31): the words are true in every state, the same on Plans, Billing, Usage, the bar and in a chat; what fails
// can be tried again; the page follows what happened in another tab; by keys the focus is never lost; a phone app never shows a price or a way to buy.
// The real page and routes with a pretend Stripe (money-page-kit.mjs). No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, world, page, end, wait } from "./money-page-kit.mjs";
import * as L from "../src/plan-ledger.mjs";
import { stopWords } from "../src/plan-meter.mjs";
import { PLAN, PLANS, TEAM, money, teamStart, monthOf } from "../src/plan-config.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 90000 }, DAY = 86_400_000, T = Date.UTC(2027, 0, 5, 12);
const run = (name, state, o, f) => test(name, skip, async () => { const k = await world(state, o), x = await page(k, o); try { await f(x, k); assert.deepEqual(await x.wide(), []); assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); } });
const has = async (x, words, q) => { await x.p.waitForFunction(([w, s]) => { const e = document.querySelector(s); return !!e && e.innerText.replace(/\s+/g, " ").includes(w); }, [words, q || ".pl-page"], { timeout: 8000 }).catch(async () => assert.fail("not there: " + words + "\n" + (await x.text(q)))); };
const go = async (x, at) => { await x.p.goto("https://gofarther.test" + at); await x.p.waitForSelector(".pl-page"); };
const focus = (x) => x.p.evaluate(() => { const f = document.activeElement; return f === document.body ? "nothing" : f.id || f.dataset.pl || f.dataset.plsw || f.className; });
const back = (x) => x.p.evaluate(() => window.dispatchEvent(new Event("focus")));

test.after(end);

// ── WHAT THE SERVER SAYS ──
const sub = (more) => ({ id: "sub_1", status: "active", plan: "pro", every: "month", start: T - 20 * DAY, end: T + 11 * DAY, next: null, ...more });
const own = (s, use) => { const a = L.fresh(); a.customer = "cus_1"; L.apply(a, { seq: 1, customer: "cus_1", sub: sub(s) }, T); if (use) { L.open(a, { id: "a", est: 1 }, T); L.close(a, { id: "a", ticks: Math.round(monthOf("pro") * use) }, T); } return a; };
test("used up: a month starts again only where it does", () => {
  const stop = (a) => { const v = L.view(a, T); assert.equal(v.month.used, 100); return v.stopped; };
  let w = stop(own({}, 1)); assert.equal(w.resetsAt, T + 11 * DAY); assert.match(stopWords(w), /^You've used all of this month's plan\.$/);
  // cancelled: its last month doesn't come back; a year's other months do
  w = stop(own({ status: "ending" }, 1)); assert.equal(w.resetsAt, 0); assert.equal(stopWords(w), "You've used all of this month's plan.");
  w = stop(own({ status: "ending", every: "year", end: T + 300 * DAY }, 1)); assert.ok(w.resetsAt > T && w.resetsAt < T + 32 * DAY);
  // not paid for yet: only the little it may still use is gone, and the day of the month changes nothing
  w = stop(own({ status: "past_due", start: T - 2 * DAY, end: T + 28 * DAY }, PLAN.graceMost / monthOf("pro"))); assert.deepEqual([w.which, w.due, w.resetsAt], ["month", true, 0]);
  assert.equal(stopWords(w), "Your last payment didn't go through. You've used all your plan has until it's paid.");
});
test("a pack's payment page still open is told apart from what was paid", () => {
  const a = own({}); L.setMore(a, { on: true, cap: 1000 }); assert.deepEqual(L.view(a, T).more, { on: true, cap: 1000, spent: 0 });
  L.tryBuy(a, { kind: "pack", until: T + 1_800_000 }, T); assert.deepEqual(L.view(a, T).more, { on: true, cap: 1000, spent: 1000, open: 1000 });
});
test("the invoices: one given back says so, whole or in part, as a pack does", async () => {
  const k = await world("active"), list = async () => (await (await k.ask("/billing")).json()).invoices.map((i) => i.what + ": " + i.status), c = k.S.charges[0];
  assert.deepEqual(await list(), ["Pro plan: "]);
  c.amount_refunded = 500; assert.deepEqual(await list(), ["Pro plan: Partly refunded"]);
  c.amount_refunded = c.amount; c.refunded = true; assert.deepEqual(await list(), ["Pro plan: Refunded"]);
});

test("the first page of the website says the prices that are charged", () => {
  const part = /<template data-part="plans">([\s\S]*?)<\/template>/.exec(readFileSync(new URL("../public/index.html", import.meta.url), "utf8"))[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const p of PLANS.filter((x) => part.includes(" " + x.name + " "))) { assert.ok(part.includes(p.name + " " + money(p.cents) + " a month"), p.name); if (p.times > 1) assert.ok(part.includes(p.times + "x the usage of Pro")); else assert.ok(part.includes(p.head)); }
  assert.ok(part.includes("Team from " + money(teamStart("month")) + " a month " + TEAM.seats.map((x) => money(x.cents)).join(" or ") + " a seat, up to " + TEAM.maxPeople), part);
});

// ── THE WORDS, IN EVERY PLACE ──
run("a pack's payment page left with Back: nothing was spent, and it can be bought again", "active+gone", {}, async (x, k) => {
  await k.post("/more", { on: true, cap: 1000 }); await go(x, "/settings/billing?open=extra"); await has(x, "$0 of $10 spent this month");
  await x.p.click('[data-pl="pack"]'); await x.p.waitForURL(/checkout\.stripe\.com/); await x.p.goBack(); await x.p.waitForSelector("#bl_extra"); if (!(await x.p.locator("#blp_extra").count())) await x.p.click("#bl_extra");
  await has(x, "$0 of $10 spent this month"); assert.doesNotMatch(await x.text(), /reached the limit/); assert.ok(await x.p.locator('[data-pl="pack"]').isEnabled());
  await x.p.click('[data-pl="pack"]'); await x.p.waitForURL(/checkout\.stripe\.com/);
});
run("a declined renewal, its little use gone: every place says the payment is what it waits for", "past_due+late+gone", {}, async (x) => {
  await go(x, "/settings/plan"); await has(x, "Your last payment didn’t go through. You’ve used all your plan has until it’s paid. Check your card before"); let t = await x.text();
  assert.doesNotMatch(t, /starts again on|keeps running|Resets|Buy more/); assert.match(t, /Starts again when it’s paid/); assert.equal(t.match(/didn.t go through/g).length, 1);
  await go(x, "/settings/billing"); await has(x, "Update your card"); assert.doesNotMatch(await x.text(), /starts again on|keeps running/);
  await x.p.click("#bl_extra"); await has(x, "You can buy more once your last payment is in.");
  await x.chatOpen(); assert.equal(await x.text(".pl-strip"), "(none)"); await x.send("Go on"); await has(x, "Your last payment didn’t go through. You’ve used all your plan has until it’s paid. Billing", ".pl-strip"); assert.equal(await x.p.inputValue("#cdIn"), "Go on");
  await x.p.click('.pl-strip [data-pl="billing"]'); await has(x, "Update your card");
});
run("a declined renewal: Billing says until when it runs and has the way to pay, the plan's page too, and no chat has a word of it", "past_due", {}, async (x) => {
  await x.chatOpen(); assert.equal(await x.text(".pl-strip"), "(none)");
  await go(x, "/settings/billing"); await has(x, "Your last payment didn’t go through. Your plan keeps running, with less use, until"); await has(x, "Update your card");
  await go(x, "/settings/plan"); await has(x, "Runs until"); assert.doesNotMatch(await x.text(), /Resets on|Buy more/);
});
run("a cancelled plan's last month ends; it doesn't start again", "ending+used", {}, async (x, k) => {
  await go(x, "/settings/plan"); await has(x, "Ends on "); assert.doesNotMatch(await x.text(), /Resets|again/); await x.chatOpen(); await has(x, "You’ve used 83% of this month’s plan. It ends on ", ".pl-strip");
  await k.use(0.3); await go(x, "/settings/plan"); await has(x, "You’ve used all of this month’s plan."); assert.doesNotMatch(await x.text(), /again/);
});
run("the day it starts again is the same day everywhere, wherever the person is", "active+gone", { tz: "Pacific/Honolulu" }, async (x) => {
  for (const tz of ["Pacific/Honolulu", "Pacific/Kiritimati"]) {
    const y = tz === "Pacific/Honolulu" ? x : await page(await world("active+gone"), { tz });
    await go(y, "/settings/plan"); await has(y, "Resets on "); const t = await y.text(), day = /Resets on (\w+ \d+)/.exec(t)[1]; assert.match(t, new RegExp("It starts again on " + day + "\\.")); await y.chatOpen(); await has(y, "It starts again on " + day + ".", ".pl-strip"); if (y !== x) await y.ctx.close();
  }
});
run("free now, and still paying: Plans says so too, with the way to Billing", "active+free", { at: "/plans" }, async (x) => { await has(x, "This account is free to use. It doesn’t need a plan. You still pay for Pro. It renews until you cancel it."); await x.p.click('.pl-fix [data-pl="billing"]'); await has(x, "You still pay for Pro"); });
for (const state of ["unpaid", "disputed"]) run("paused is the word for it everywhere: " + state, state, {}, async (x) => { await go(x, "/settings/billing"); await has(x, "Paused"); assert.equal(await x.p.evaluate(() => window.gfPlan.name()), "Paused"); });

// ── THE CARD AND THE INVOICES ──
run("each way to pay is called by its name, and a card past its month says so", "active", {}, async (x, k) => {
  const pm = k.S.pms[k.S.subs[0].default_payment_method], card = pm.card, see = async (type, own, words) => { delete pm.card; Object.assign(pm, { type, ...(own ? { [type]: own } : {}) }); await go(x, "/settings/billing?open=card"); await has(x, words, "#blp_card"); await has(x, words.split(" ••••")[0], "#bl_card"); };
  await see("cashapp", null, "Cash App"); await see("amazon_pay", null, "Amazon Pay"); await see("klarna", null, "Klarna"); await see("link", { email: "someone@x.test" }, "Link"); assert.doesNotMatch(await x.p.content(), /someone@x\.test/); await see("us_bank_account", { last4: "6789" }, "Bank account •••• ending in 6789");
  Object.assign(pm, { type: "card", card: { ...card, exp_month: 4, exp_year: 2024 } }); await go(x, "/settings/billing?open=card"); await has(x, "Expired 04/2024", "#blp_card");
  Object.assign(pm.card, { exp_month: new Date().getMonth() + 1, exp_year: new Date().getFullYear() }); await go(x, "/settings/billing?open=card"); await has(x, "Expires ", "#blp_card");
});
run("the last four digits are never cut off on a small phone, nor anything else", "past_due+late", { where: "small", width: 320 }, async (x, k) => {
  k.S.pms[k.S.subs[0].default_payment_method].card.brand = "amex"; await go(x, "/settings/billing"); await has(x, "4242");
  const cut = await x.p.evaluate(() => [...document.querySelectorAll(".pl-page :is(.bl-v, .bl-n, .pl-btn, .pl-warn)")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className + ": " + e.innerText)); assert.deepEqual(cut, []);
});
for (const [state, first] of [["past_due", "Your last payment didn’t go through. Your plan keeps running, with less use, until "], ["past_due+late+gone", "Your last payment didn’t go through. You’ve used all your plan has until it’s paid."], ["unpaid", "Your last payment didn’t go through, so your plan is paused."]])
  for (const where of ["web", "small"]) run("a renewal the bank only wants to check: Billing says that first, with the way to it, and asks for no other card: " + state + ", " + where, state, { where }, async (x, k) => {
    k.S.invoices[0].asks = true; await go(x, "/settings/billing"); const top = ".bl-alarm"; await has(x, first, top); await has(x, "Your bank wants to check that it’s you before it pays.", top); await wait(300);
    const said = await x.text(top); assert.doesNotMatch(said, /Check your card|Update your card/); assert.match(said, /Check and pay$/); assert.match(await x.p.getAttribute(top + " a", "href"), /^https:\/\/invoice\.stripe\.com\//); assert.equal(await x.p.getAttribute(top + " a", "target"), "_blank");
    if (process.env.MONEY_SHOTS) await x.p.screenshot({ path: process.env.MONEY_SHOTS + "/bank-" + state.replace(/\W/g, "-") + "-" + where + ".png" });
    // (The payment method's row, opened, says it itself: the page doesn't say it twice.)
    await x.p.click('[data-pl="row:card"]'); await x.p.waitForSelector("#blp_card a[data-pay]"); assert.equal((await x.text()).split("Your bank wants to check").length, 2);
    // (Said yes there, and back here: paid, and nothing is asked for any more.)
    const i = k.S.invoices[0]; i.status = "paid"; i.amount_remaining = 0; k.S.subs[0].status = "active"; await x.p.click('[data-pl="row:card"]'); await x.p.evaluate(() => document.querySelector(".bl-alarm a[data-pay]").addEventListener("click", (e) => e.preventDefault())); await x.p.click(top + " a"); await k.ask("?fresh=1"); await wait(3100); await back(x); await x.p.waitForFunction(() => !document.querySelector(".bl-alarm"));
  });
run("an invoice paid in another tab: this page knows when it is looked at again", "past_due+late", {}, async (x, k) => {
  await go(x, "/settings/billing?open=bills"); await has(x, "Not paid"); const [tab] = await Promise.all([x.ctx.waitForEvent("page"), x.p.click('a[data-pay]')]);
  Object.assign(k.S.invoices[0], { status: "paid", amount_remaining: 0 }); k.S.subs[0].status = "active"; await tab.close(); await back(x);
  await x.p.waitForFunction(() => !/Not paid|didn’t go through/.test(document.querySelector(".pl-page").innerText), null, { timeout: 8000 });
});

// ── WHAT FAILS ──
run("a button that failed says so under it, where it was pressed", "none", { where: "small", at: "/plans" }, async (x) => {
  await has(x, "Get Ultra Max"); x.ctl.down = true; const b = x.p.locator('[data-pl="get:ultramax"], [data-pl="get:ultra_max"], [data-pl^="get:ultra"]').last(); await b.scrollIntoViewIfNeeded(); await b.click(); await x.p.waitForSelector(".pl-err");
  assert.equal(await x.p.locator(".pl-err").count(), 1); const r = await x.p.locator(".pl-err").boundingBox(); assert.ok(r.y > 0 && r.y + r.height < 844, JSON.stringify(r)); assert.equal(await x.p.locator(".pl-card .pl-err").count(), 1);
});
run("Try again answers at once, and works", "active", {}, async (x) => {
  x.ctl.down = true; await x.p.goto("https://gofarther.test/settings/billing"); await has(x, "Try again"); x.ctl.down = false; x.ctl.delay = 600; await x.p.click('[data-pl="again"]'); await has(x, "Loading…"); await has(x, "Pro, $20 a month");
  await x.p.click("#bl_card"); x.ctl.delay = 0;
  await has(x, "4242"); await x.p.evaluate(() => window.gfBilling.take({ card: false, backup: null, canBackup: false, invoices: false })); await x.p.evaluate(() => window.gfPlan.look()); await has(x, "Your card couldn’t be loaded just now."); x.ctl.delay = 500; await x.p.click('[data-pl="billing-again"]'); await has(x, "Loading…"); await has(x, "4242");
});
run("refused because of what another tab did: said, and the page is as things are now", "active", { plan: "max", at: "/plans" }, async (x, k) => {
  await has(x, "Go to Pro"); await k.post("/cancel"); await x.p.click('[data-pl="down:pro"]'); await x.p.click('[data-pl="move"]'); await has(x, "Your plan is cancelled. Keep it first"); await x.p.click('[data-pl="nomove"]'); await has(x, "Your Max plan is cancelled and runs until");
});

for (const [at, first, then] of [["/plans", "Get Max", "Your plan"], ["/settings/billing?open=bills", "No plan", "Pro plan"]]) run("a page left open for days, looked at again: as things are now, " + at.split("?")[0], "none", { before: (ctx) => ctx.clock.install() }, async (x, k) => {
  await go(x, at); await x.ctx.clock.runFor(1000); await has(x, first); k.S.pay((await k.post("/checkout", { kind: "plan", plan: "pro", every: "month" })).url); await k.ask("?fresh=1");
  await x.ctx.clock.fastForward("50:00:00"); await back(x); await wait(300); await x.ctx.clock.runFor(1000); await has(x, then);
  if (/bills/.test(at)) { k.S.renew(); await k.ask("?fresh=1"); await x.ctx.clock.fastForward("50:00:00"); await back(x); await wait(300); await x.ctx.clock.runFor(1000); await x.p.waitForFunction(() => document.querySelectorAll(".bl-i").length === 2); }
});
run("a team's seat, its team's payment declined: whose payment it is, and nothing to ask for that wouldn't help", "none", {}, async (x, k) => {
  const at = Date.now() + 9 * DAY, seat = (o) => { k.ask = async () => Response.json({ ok: true, on: true, notice: 80, parts: {}, state: "past_due", graceUntil: at, split: { mates: 0, coder: 85 }, stopped: null, team: { id: "t1", name: "Acme", role: "member", owner: "Ana", kind: "standard", seat: "Standard" }, ...o }); };
  seat({ month: { used: 85, resetsAt: at + 20 * DAY } }); await go(x, "/settings/plan"); await has(x, "Runs until"); assert.doesNotMatch(await x.text(), /Ask for more|Resets/);
  seat({ month: { used: 100, resetsAt: at + 20 * DAY }, stopped: { which: "month", due: true, resetsAt: 0, words: stopWords({ which: "month", due: true }) } }); await go(x, "/settings/plan"); await has(x, "Your team’s last payment didn’t go through. You’ve used all your seat has until it’s paid."); assert.doesNotMatch(await x.text(), /Ask for more|Resets/);
  await x.chatOpen(); assert.equal(await x.text(".pl-strip"), "(none)"); // (what a send is answered with there: money-words-1231)
});
run("from 320 to 1600 wide: no sideways scroll, nothing cut", "active+used+packs", {}, async (x, k) => {
  k.S.pay((await k.post("/backup")).url); k.S.pms[k.S.subs[0].default_payment_method].card.brand = "amex";
  for (const at of ["/plans", "/plans?for=business", "/settings/plan", "/settings/billing"]) { await go(x, at); if (/billing/.test(at)) await has(x, "4242"); for (const row of /billing/.test(at) ? ["plan", "card", "extra", "bills", "cancel"] : [""]) { if (row) await x.p.click("#bl_" + row); for (const width of [320, 360, 430, 600, 768, 1024, 1280, 1600]) {
    await x.p.setViewportSize({ width, height: 900 }); assert.deepEqual(await x.wide(), [], at + " " + row + " " + width); assert.deepEqual(await x.p.evaluate(() => [...document.querySelectorAll(".pl-page :is(.bl-v, .bl-n, .pl-btn, .pl-name, .pl-price, .bl-r > div)")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className + ": " + e.innerText)), [], at + " " + row + " " + width);
  } } }
});

// ── BY KEYS ──
run("the focus is never lost: on a button that waits, a switch, and one that goes away", "active+used", {}, async (x) => {
  const press = async (q, key = "Enter") => { await x.p.focus(q); await x.p.keyboard.press(key); };
  await go(x, "/settings/billing"); await has(x, "4242"); await press("#bl_extra"); assert.equal(await focus(x), "bl_extra");
  x.ctl.delay = 150; await press('[data-plsw="on"]', "Space"); await x.p.waitForSelector('[data-plsw="cap"]:not([disabled])'); assert.equal(await focus(x), "on");
  await press("#bl_cancel"); await press('.pl-page [data-pl="cancel"]'); await has(x, "Cancelled. It runs until"); await wait(100); assert.equal(await focus(x), "bl_plan");
  await press('[data-pl="resume"]'); await has(x, "Renews on"); await wait(100); assert.equal(await focus(x), "bl_plan");
  await press("#bl_cancel"); await press('[data-pl="keep"]'); await wait(100); assert.notEqual(await focus(x), "nothing");
  await go(x, "/plans"); await has(x, "Get Max"); await press('[data-pl="every:year"]'); assert.equal(await focus(x), "every:year");
  x.ctl.down = true; await press('[data-pl="up:max"]'); await x.p.waitForSelector(".pl-err"); assert.equal(await focus(x), "up:max");
});
run("what opens in the page's place has the focus, and the way back too", "active", { plan: "max", at: "/plans" }, async (x) => {
  await has(x, "Go to Pro"); await x.p.focus('[data-pl="down:pro"]'); await x.p.keyboard.press("Enter"); assert.match(await focus(x), /pl-ask/); await x.p.keyboard.press("Tab"); assert.equal(await focus(x), "nomove"); await x.p.keyboard.press("Enter"); assert.notEqual(await focus(x), "nothing");
});

// ── THE FIRST SECOND ──
run("Settings has Billing and Usage from its first moment, once the page has known plans", "active", {}, async (x) => {
  await x.p.waitForFunction(() => window.gfPlan.on()); let free; x.ctl.hold = new Promise((r) => { free = r; });
  await x.p.goto("https://gofarther.test/settings/general"); await x.p.waitForSelector(".cd-set-page"); await wait(200); const list = () => x.p.evaluate(() => document.querySelector(".cd-set-page").innerText), t = await list(); assert.match(t, /Billing/); assert.match(t, /Usage/);
  free(); x.ctl.hold = null; await wait(400); assert.equal((await list()).includes("Billing"), true);
});

// ── THE PHONE APPS ──
const PAY = /\$|€|\/ ?month|a month\b|a year\b|See plans|Buy|Update your card|Choose your plan|Get (Pro|Max|Ultra)|Upgrade|Check your card/;
for (const [state, plans, use] of [["none", "No plan on this account", "No plan"], ["free", "This account is free to use", "Free account"], ["active+used", "You have the Pro plan", "Renews on"], ["ending", "You have the Pro plan", "Cancelled. It runs until"], ["past_due+late", "You have the Pro plan", "Your last payment didn’t go through."], ["past_due+late+gone", "until it’s paid", "until it’s paid"], ["unpaid", "Your plan is paused", "so your plan is paused"], ["disputed", "Your plan is paused", "looked into with your bank"], ["refunded", "No plan on this account", "was refunded"], ["ended+packs", "Your chats, files and settings are all here.", "Your plan has ended"], ["active+gone+packs", "You have the Pro plan", "100%"]])
  run("the phone app, " + state + ": true words, no price and no way to buy, at every address", state, { where: "app" }, async (x) => {
    for (const [at, words] of [["/plans", plans], ["/plans/pay?plan=pro&every=month", plans], ["/plans?for=business", plans], ["/settings/plan", use], ["/settings/billing", use]]) {
      await go(x, at); await has(x, words); const t = await x.p.evaluate(() => document.body.innerText); assert.doesNotMatch(t, PAY, at); assert.doesNotMatch(t, /undefined|NaN|null/, at);
      assert.deepEqual(await x.p.evaluate(() => [...document.querySelectorAll(".pl-page a, .pl-page button")].map((e) => e.getAttribute("href") || e.dataset.pl).filter((k) => /stripe|terms|^(plans|billing|get|up|down|pack|card|backup|portal|buymore|team|sales)/.test(k || ""))), [], at);
    }
    await x.p.goto("https://gofarther.test/"); await x.p.waitForSelector(".gf-item[data-chat]", { state: "attached" }); await x.chatOpen(); const s = await x.text(".pl-strip"); assert.doesNotMatch(s, PAY); assert.doesNotMatch(s, /100%/); // (on a pack: nothing is stopped)
  });
