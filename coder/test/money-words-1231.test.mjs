// THE WORDS AROUND MONEY, SMALL THINGS (2026-12-31): a person who pays another way than by card isn't told of a card; "Monthly" comes first wherever the
// two are chosen; what the server says of a used-up month names no day (it doesn't know the person's), and the page says it; Settings has the Team row
// of a team's admin from its first moment; the plan's line in a chat stands at the words' edge. The real pages and routes with a pretend Stripe. No network.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { browser, chromium, world, page, end, wait } from "./money-page-kit.mjs";
import { open, done, shop } from "./team-page-kit.mjs";
import { openChat, T as AT } from "./fixtures/phone-chat.mjs";
import { gate, stopWords } from "../src/plan-meter.mjs";
import { account } from "../src/plan-ledger.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 90000 };
after(async () => { await end(); await done(); });
const has = async (x, words, q = ".pl-page") => { await x.p.waitForFunction(([w, s]) => { const e = document.querySelector(s); return !!e && e.innerText.replace(/\s+/g, " ").includes(w); }, [words, q], { timeout: 8000 }).catch(async () => assert.fail("not there: " + words + "\n" + (await x.text(q)))); };
const go = async (x, at) => { await x.p.goto("https://gofarther.test" + at); await x.p.waitForSelector(".pl-page"); };
const run = (name, state, o, f) => test(name, skip, async () => { const k = await world(state, o), x = await page(k, o); try { await f(x, k); assert.deepEqual(await x.wide(), []); assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); } });
const cashApp = async (k) => { for (const c of k.S.charges) c.payment_method_details = { type: "cashapp", cashapp: {} }; for (const p of Object.values(k.S.pms)) { p.type = "cashapp"; p.cashapp = {}; delete p.card; } await k.ask("?fresh=1"); };

for (const where of ["web", "small"]) run("paid with Cash App and declined, " + where + ": every place says payment method, none says card", "past_due", { where }, async (x, k) => {
  await cashApp(k); assert.equal((await account(k.env, "u1", "view")).view.other, true);
  await go(x, "/settings/plan"); await has(x, "Check your payment method before then."); assert.doesNotMatch(await x.text(), /\bcard\b/i);
  await x.chatOpen(); await has(x, "Your last payment didn’t go through. Check your payment method before", ".pl-strip"); assert.doesNotMatch(await x.text(".pl-strip"), /\bcard\b/i);
  await go(x, "/settings/billing"); await has(x, "Update your payment method"); await has(x, "Cash App"); const t = await x.text(); assert.doesNotMatch(t, /(your|this|main) card/i);
  await x.p.click('[data-pl="ask"], [data-pl="sure"], [data-pl="cancel?"]').catch(() => {}); assert.doesNotMatch(await x.text(), /your card isn/);
});
run("…and by card it is still a card", "past_due", {}, async (x, k) => {
  for (const c of k.S.charges) c.payment_method_details = { type: "card", card: { wallet: { type: "apple_pay" } } }; await k.ask("?fresh=1");
  assert.equal((await account(k.env, "u1", "view")).view.other, undefined); await go(x, "/settings/plan"); await has(x, "Check your card before then."); await go(x, "/settings/billing"); await has(x, "Update your card");
});
run("how a declined renewal went with the new way to pay, in its own words", "active", {}, async (x) => {
  const say = (owed, other) => x.p.evaluate(([o, y]) => window.gfBilling.how(o, y), [owed, other]);
  assert.equal(await say("paid", false), "Paid. The payment that was declined went through with this card."); assert.equal(await say("paid", true), "Paid. The payment that was declined went through with it.");
  assert.equal(await say("no", false), "This card was declined too. Try another card."); assert.equal(await say("no", true), "This payment method was declined too. Try another one."); assert.equal(await say("", true), ""); assert.equal(await say(undefined, false), "");
});

run("Monthly comes first on the Plans page and on the page to pay", "none", { form: true }, async (x) => {
  await go(x, "/plans"); assert.match((await x.p.innerText(".pl-every")).replace(/\s+/g, " ").trim(), /^Monthly Yearly/);
  await x.p.goto("https://gofarther.test/plans/pay?plan=pro&every=month"); await x.p.waitForSelector(".pay-ways"); assert.match((await x.p.innerText(".pay-ways")).replace(/\s+/g, " ").trim(), /^Monthly Yearly/);
  assert.equal(await x.p.$eval('.pay-way input[value="month"]', (e) => e.checked), true);
});

run("a used-up month: the server names no day, the page says the person's own", "active+gone", { tz: "Pacific/Kiritimati" }, async (x, k) => {
  const v = (await account(k.env, "u1", "view")).view; assert.ok(v.stopped.resetsAt > 0); assert.equal(stopWords(v.stopped), "You've used all of this month's plan.");
  const no = await gate(k.env, "u1", k.email()), j = await no.json(); assert.equal(no.status, 402); assert.doesNotMatch(JSON.stringify(j.error), /day,|starts again/);
  const day = await x.p.evaluate((t) => new Date(t).toLocaleDateString("en-US", { month: "long", day: "numeric" }), v.stopped.resetsAt);
  await x.chatOpen(); await has(x, "You've used all of this month's plan. It starts again on " + day + ".", ".pl-strip"); assert.equal((await x.text(".pl-strip")).match(/starts again/g).length, 1);
});

test("Settings has the Team row from its first moment for a team's admin, and never for a member", skip, async () => {
  const s = await shop(), x = await open(s.w, s.ana, { team: s.at.ana, at: "/settings/general" }), y = await open(s.w, s.leo, { team: s.at.leo, at: "/settings/general" });
  try {
    const rows = (z) => z.p.evaluate(() => [...document.querySelectorAll(".cd-set-page .cd-set-item, .cd-set-page [data-set], .cd-set-page nav button, .ac-group button")].map((e) => e.innerText.trim()).join("|") + "|" + document.querySelector(".cd-set-page").innerText);
    await x.p.waitForFunction(() => window.gfTeam.list && window.gfTeam.boss()); await y.p.waitForFunction(() => window.gfTeam.list); assert.equal(await y.p.evaluate(() => window.gfTeam.boss()), false);
    // …and the next time, before the server has said a word
    for (const [z, is] of [[x, true], [y, false]]) {
      z.ctl.map = (p) => (p === "/api/coder/team" ? { status: 503, body: { error: "Try again in a minute." } } : null); await z.p.goto("https://gofarther.test/settings/general"); await z.p.waitForSelector(".cd-set-page"); await wait(300);
      assert.equal(await z.p.evaluate(() => !!window.gfTeam.list), false, "nothing is known yet"); assert.equal(/(^|\W)Team(\W|$)/.test(await rows(z)), is);
    }
    // No longer the admin: the row is gone as soon as that is known, and stays away.
    x.ctl.map = (p) => (p === "/api/coder/team" ? { body: { ok: true, on: true, teams: [{ id: s.t.id, name: "Sunny Shop", role: "member", kind: "premium", uid: s.at.ana.place }] } } : null);
    await x.p.goto("https://gofarther.test/settings/general"); await x.p.waitForFunction(() => window.gfTeam.list); assert.equal(await x.p.evaluate(() => window.gfTeam.boss()), false); assert.equal(await x.p.evaluate(() => localStorage.getItem("gf_team_boss")), null);
  } finally { await x.ctx.close(); await y.ctx.close(); s.w.end && s.w.end(); }
});

// The plan's line above the message box stands outside the bubbles: it starts where the words inside them do and its ✕ ends where yours end, in Coder's
// and in a Mate's chat, on a computer (wide and narrow) and on a phone; the same for every such line, and while something is being written.
const LINES = [["past_due+late", "didn’t go through"], ["active+used", "You’ve used 83%"], ["active+gone", "You've used all of this month's plan."]];
for (const who of ["coder", "mate"]) for (const [where, site] of [["a computer", { width: 1280 }], ["a narrow window", { width: 900 }], ["a phone", null]]) test("the line above the box starts and ends where the words do, " + who + ", " + where, skip, async () => {
  const long = "Words that are so long that they fill the bubble from one side to the other and need a second line, and on a phone a third and a fourth one too, before all of them have been read by anybody";
  for (const [state, words] of LINES) {
    const v = await (await (await world(state)).ask("")).json(), c = await openChat(await browser(), who, [{ type: "user", text: long, at: AT }, { type: "done", text: long, at: AT + 9 }], { site: site ? { height: 900, touch: false, ua: undefined, ...site } : {}, api: (k) => (/^GET \/api\/coder\/plan(\?|$)/.test(k) ? v : undefined) });
    try {
      await c.p.waitForSelector(c.A + ".pl-strip");
      for (const typed of ["", "Hello"]) {
        if (typed) { await c.p.fill(c.A + "textarea", typed); await wait(300); }
        const m = await c.p.evaluate((A) => { const q = (s) => document.querySelector(A + s), at = (e) => { const r = document.createRange(); r.selectNodeContents(e); const b = [...r.getClientRects()].filter((x) => x.width > 1); return [Math.min(...b.map((x) => x.left)), Math.max(...b.map((x) => x.right))]; }, you = q(".cd-user > .cd-bubble"), x = q(".pl-strip > .pl-x"), strip = q(".pl-strip");
          return { text: strip.innerText, start: at(q(".cd-ai p") || q(".cd-ai"))[0], end: you.getBoundingClientRect().right - parseFloat(getComputedStyle(you).paddingRight), kids: [...strip.children].map((e) => at(e)), x: x && at(x)[1] }; }, c.A);
        assert.ok(m.text.includes(words), m.text); assert.ok(Math.abs(m.kids[0][0] - m.start) <= 1, state + ": starts at " + m.kids[0][0] + ", the words at " + m.start); assert.ok(m.kids.every(([l, r]) => l >= m.start - 1 && r <= m.end + 1), state + ": inside the words' edges " + JSON.stringify(m)); if (state !== "active+gone") assert.ok(Math.abs(m.x - m.end) <= 1, state + ": ✕ ends at " + m.x + ", the words at " + m.end);
      }
    } finally { await c.end(); }
  }
});
