// ON THE PAGE, AT THE LIMITS (2026-12-25): stopping to pay when a payment is being looked into, or for an account that is free; what a
// team's Cancel says when a card failed; many messages written offline; the first page and Plans at every width between the usual ones.
//   TEAM_SHOTS=<folder> saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { open, shop, shot, skip, done } from "./team-page-kit.mjs";
import { world } from "./team-fakes.mjs";
import { talk } from "./messages-fakes.mjs";

test.after(done);
const run = (name, make, f) => test(name, skip, async () => { const s = await make(), pages = [], page = async (...a) => { const x = await open(s.w, ...a); pages.push(x); return x; }; try { await f(s, page); for (const x of pages) assert.deepEqual(x.errors, []); } finally { for (const x of pages) await x.ctx.close().catch(() => {}); s.w.end(); } });
const until = async (f, what) => { for (let i = 0; i < 150; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 100)); } throw new Error("never: " + what); };
const alone = async () => { const w = world({ more: { APP_ORIGIN: "https://gofarther.test" } }), zed = w.as("zed"); w.stripe.pay((await zed.post("/plan/checkout", { kind: "plan", plan: "pro", every: "month" })).d.url); await zed.get("/plan?fresh=1"); return { w, zed }; };

for (const [where, dark] of [["web", false], ["small", true]]) run("a payment the bank is looking into: the plan can be cancelled, and then says so: " + where, alone, async ({ w, zed }, page) => {
  w.stripe.fight(w.stripe.charges[0], "needs_response"); await zed.get("/plan?fresh=1"); const { p, see } = await page(zed, { at: "/settings/billing", where, dark }); await see("Your plan is paused while a payment is being looked into"); await p.click("text=Cancel plan"); await see("Your plan won’t renew, and you won’t be charged for it again."); await shot(p, "disputed-sure-" + where);
  await p.click(".pl-sure button:has-text('Cancel plan')"); await see("It’s cancelled and won’t renew."); assert.equal(w.stripe.subs[0].cancel_at_period_end, true); assert.equal(await p.locator("button:has-text('Cancel plan')").count(), 0); await shot(p, "disputed-" + where);
});
run("a free account that still pays for a plan of its own is told, and stops it there", alone, async ({ w, zed }, page) => {
  w.env.CODER_FREE_USERS = zed.email; const { p, see } = await page(zed, { at: "/settings/billing" }); await see("You still pay for Pro"); await p.click("text=Cancel plan"); await shot(p, "free-pays"); await p.click("text=Keep paying"); await see("You still pay for Pro"); await p.click("text=Cancel plan"); await p.locator("button:has-text('Cancel plan')").last().click();
  await p.waitForFunction(() => !document.body.innerText.includes("You still pay")); assert.equal(w.stripe.subs[0].cancel_at_period_end, true); await see("This account doesn’t need a plan");
});
run("a team's plan: what Cancel says is what happens, when the card failed and when a payment is looked into", shop, async ({ w, ana, t }, page) => {
  w.stripe.fight(w.stripe.charges[0], "needs_response"); await ana.get("/team/" + t.id + "?fresh=1"); const x = await page(ana, { at: "/team/billing", team: t }); await x.see("The team is paused while a payment is being looked into"); await x.see("It won’t renew, and you won’t be charged for it again."); await shot(x.p, "team-disputed"); await x.p.click("button:has-text('Cancel plan')"); await x.see("Cancel the plan?"); await x.p.locator("button:has-text('Cancel plan')").last().click(); await x.see("The plan is cancelled and won’t renew."); assert.ok(!(await x.text()).includes("next bill")); assert.equal(w.stripe.subs[0].cancel_at_period_end, true);
});
run("a team whose card failed: Cancel says that it ends now, and it does", shop, async ({ w, ana, t }, page) => {
  w.stripe.renew(false); await ana.get("/team/" + t.id + "?fresh=1"); const x = await page(ana, { at: "/team/billing", team: t }); await x.see("It ends now, and the card isn’t tried again."); await x.p.click("button:has-text('Cancel plan')"); await x.see("The team is read only from now on"); await shot(x.p, "team-late-cancel"); await x.p.locator("button:has-text('Cancel plan')").last().click(); await x.see("The team’s plan has ended."); assert.equal(w.stripe.subs[0].status, "canceled");
});

run("fifty messages written offline: all go by themselves when back, each once, in order, though it is more than a minute may take", async () => { const w = talk({ more: { APP_ORIGIN: "https://gofarther.test" } }), ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana); await w.join(t, ana, leo); return { w, ana, leo, t, A: w.at(ana, t) }; }, async ({ w, ana, leo, t, A }, page) => {
  const all = await A.all(), x = await page(ana, { at: "/messages?team=" + t.id + "&c=" + all, team: t }), { p } = x; await p.waitForSelector("#msIn"); x.ctl.down = true; await x.ctx.setOffline(true);
  for (let i = 0; i < 50; i++) { await p.fill("#msIn", "line " + i); await p.press("#msIn", "Enter"); } await x.see("line 49"); assert.equal(await p.locator(".ms-fail").count(), 0); await shot(p, "offline"); const said = (l) => l.filter((m) => m.kind !== "note"), got = async () => said((await w.at(leo, t).get("/chat?id=" + all)).d.msgs); assert.equal((await got()).length, 0);
  x.ctl.down = false; await x.ctx.setOffline(false); await until(async () => (await got()).length >= 40, "the first forty"); await p.waitForTimeout(500); assert.equal(await p.locator(".ms-fail").count(), 0, "nothing refused for the person to press again"); await x.see("Not sent yet"); await shot(p, "offline-back");
  w.forward(61_000); await until(async () => (await got()).some((m) => m.text === "line 49"), "the rest"); const l = []; let before = 0; for (;;) { const r = (await w.at(leo, t).get("/chat?id=" + all + (before ? "&before=" + before : ""))).d; l.unshift(...said(r.msgs).map((m) => m.text)); if (!r.more) break; before = r.msgs[0].n; } assert.deepEqual(l, Array.from({ length: 50 }, (_, i) => "line " + i)); await p.waitForFunction(() => !document.body.innerText.includes("Not sent yet"));
});

run("the first page, the sign-in card and Plans, at each width from 280 to 1600: nothing runs off the side", alone, async ({ w, zed }, page) => {
  const off = (p) => p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("#gfLanding *, #gfForm *, .pl-page *")].filter((e) => e.checkVisibility() && !e.closest(".lp-sr,symbol,defs,svg,.lpm") && e.getBoundingClientRect().width && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 3)]);
  const first = await page(null, { at: "/" }), plans = await page(zed, { at: "/plans" }); await first.p.waitForSelector(".lp-hero"); await plans.see("Get Max"); const bad = [];
  for (const card of [0, 1]) { if (card) { await first.p.click("#lpSignin"); await first.p.waitForSelector("#gfMail:visible"); } for (let width = 280; width <= 1600; width += width < 1200 ? 20 : 80) for (const x of card ? [first] : [first, plans]) { await x.p.setViewportSize({ width, height: 700 }); await x.p.waitForTimeout(30); let r = await off(x.p); if (r[0] > 0 || r.length > 1) { await x.p.waitForTimeout(400); r = await off(x.p); } if (r[0] > 0 || r.length > 1) bad.push([x === plans ? "plans" : card ? "card" : "first", width, ...r].join(" ")); } } assert.deepEqual(bad, []);
  await plans.p.setViewportSize({ width: 280, height: 700 }); await shot(plans.p, "plans-280"); await plans.p.setViewportSize({ width: 760, height: 700 }); await shot(plans.p, "plans-760");
});

run("signing out while the page still asks for things: the first page, never “Sign in again.”", alone, async ({ zed }, page) => {
  const { p, see } = await page(zed, { at: "/" }); await p.waitForFunction(() => !document.getElementById("gfShell").hidden);
  const again = await p.evaluate(async () => { const out = window.Auth.signOut(); await new Promise((ok) => setTimeout(ok, 0)); for (let i = 0; i < 50 && window.Auth.isSignedIn(); i++) await new Promise((ok) => setTimeout(ok, 10)); window.Auth.end(); await out; return sessionStorage.getItem("gf_signin_again"); }); assert.equal(again, null);
  await p.goto("https://gofarther.test/"); await p.waitForSelector(".lp-hero"); await see("is ready."); assert.ok(!(await p.innerText("body")).includes("Sign in again."));
});
