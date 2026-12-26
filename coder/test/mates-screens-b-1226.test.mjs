// THE MATES' SCREENS, b (2026-12-26): the phone's side menu, a chat with a Mate and a group chat. A real browser, a stand-in for the
// server, no AI call. New Mate and its colours: mates-screens-1226.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw, misfits } from "./phone-site.mjs";
import { phoneApi, GROUPS } from "./fixtures/phone-list.mjs";
import { IOS_UA } from "./fixtures/phone-shell.mjs";

const skip = { ...noPw, timeout: 120000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const TEAM = { ok: true, on: true, make: true, teams: [{ id: "t1", name: "Sunny Shop", role: "member", kind: "standard", people: 3, works: true, agreed: true, readers: ["Ana"], asks: 0, owner: "Ana" }] };
const inTeam = "(()=>{let A;Object.defineProperty(window,'Auth',{configurable:true,get:()=>A,set:(v)=>{A=v;v.team=()=>'t1';v.goTo=async()=>{};}})})();";
async function open(o = {}) {
  const x = await site(await browser(), { width: 393, height: 852, ua: IOS_UA, start: "/gloopy", api: phoneApi({ groups: GROUPS, ...o.api }).api, ready: false, ...o }), p = x.page; p.setDefaultTimeout(15000);
  await p.waitForSelector("#gfGloopyApp #cdMenu, #gfGloopyApp #cdIn");
  const box = (s) => p.locator(s).first().boundingBox(), on = (want) => p.waitForFunction((w) => window.gfPhoneUI.listOpen() === w, want);
  return { p, box, on, x, side: async () => { await p.click("#gfGloopyApp #cdMenu"); await on(true); await p.waitForTimeout(360); }, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
/** A finger drawn from one point to another. */
const swipe = async (x, a, b) => { const c = await x.x.ctx.newCDPSession(x.p); await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a[0], y: a[1] }] }); await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: b[0], y: b[1] }] }); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };

test("SB1 the phone's menu: the page slides right, rounded and faded; a tap on it, a swipe, and Escape close it; nothing in it can be reached meanwhile", skip, async () => {
  const x = await open(), { p, box } = x; await x.side();
  const page = await box("#gfGloopyApp"); assert.equal(Math.round(page.x), Math.round(393 * .87)); assert.equal(page.height, 852);
  assert.deepEqual(await p.evaluate(() => { const a = document.querySelector("#gfGloopyApp"), c = getComputedStyle(a); return [c.borderTopLeftRadius, getComputedStyle(a.firstElementChild).opacity, a.inert, document.querySelector(".gf-rail").inert]; }), ["44px", "0.4", true, true]);
  assert.equal(await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth].join()), "393,393", "the phone does not zoom out");
  await p.touchscreen.tap(375, 400); await x.on(false); await p.waitForTimeout(400); assert.equal((await box("#gfGloopyApp")).x, 0); assert.equal(await p.isVisible(".ph-logo"), false); assert.equal(await p.evaluate(() => document.querySelector("#gfGloopyApp").inert), false);
  await x.side(); await swipe(x, [300, 500], [120, 510]); await x.on(false); await p.waitForTimeout(400);
  await x.side(); await swipe(x, [200, 300], [190, 600]); assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), true, "a scroll of the list does not"); await p.keyboard.press("Escape"); await x.on(false); await x.end(); // (Back: home-screen-1225.test.mjs, HS9)
});

test("SB2 what is in it, as drawn: the logo and +, the main Mate left of the search, the list, the account at the bottom; the main Mate opens its chat", skip, async () => {
  const x = await open(), { p, box } = x; await x.side();
  const logo = await box(".ph-logo"), plus = await box("#phAdd"), main = await box("#glsMain"), find = await box("#glsFind label"), row = await box(".gls-bot"), me = await box("#phMe button");
  assert.ok(logo.x < 30 && plus.x + plus.width < 342 && Math.round(plus.width) === 46 && Math.abs(plus.y + 23 - logo.y - logo.height / 2) < 4);
  assert.ok(main.x + main.width <= find.x && find.y > plus.y && Math.round(find.height) === 52 && row.y > find.y + 52 && row.y - find.y - 52 < 24 && me.y > row.y && Math.round(me.x) === 16);
  assert.equal(await p.$eval("#glsMain svg", (e) => e.dataset.tint), "black"); assert.equal(await p.locator('.gls-bot[data-gl="gloopy-main"]').count(), 0, "not twice");
  const t = await p.innerText("#gfSideWrap"); for (const w of ["Schedule", "Plugins", "Permissions", "Team", "Settings", "Your Mates", "Show more"]) assert.ok(!t.includes(w), w);
  // (Searched for, the main one is a row too.)
  await p.fill("#glsQ", "mate"); await p.waitForSelector('.gls-bot[data-gl="gloopy-main"]'); await p.fill("#glsQ", "");
  await p.click("#glsMain"); await x.on(false); await p.waitForFunction(() => /The file is in this chat/.test(document.querySelector("#gfGloopyApp").innerText)); await x.end();
});

test("SB3 the account: a team's first letter and name with the person's own under it; it holds Schedule, Plugins, Permissions, Settings and the way to another account; long names, dark, small", skip, async () => {
  for (const o of [{}, { dark: true, width: 320, height: 568 }]) {
    const x = await open({ ...o, init: inTeam, api: { answer: (k) => (k === "GET /team" ? { ...TEAM, teams: [{ ...TEAM.teams[0], name: o.dark ? "The Very Long Name Of A Shop By The Sea" : "Sunny Shop" }] } : undefined) } }), { p } = x; await x.side();
    await p.waitForFunction((n) => (document.querySelector("#phMe b") || {}).textContent === n, o.dark ? "The Very Long Name Of A Shop By The Sea" : "Sunny Shop"); assert.deepEqual([await p.innerText("#phMe .is-team"), await p.innerText("#phMe small")], [o.dark ? "T" : "S", "Ana Silva"]);
    const m = await misfits(p); assert.deepEqual([m.wide, m.out, m.small], [0, [], []]);
    await p.click("#phMe button"); const l = await p.$$eval(".ph-sheet b", (l) => l.map((e) => e.textContent)); assert.deepEqual(l.slice(0, 3), ["Schedule", "Plugins", "Permissions"]); assert.equal(l.at(-1), "Settings"); assert.ok(l.includes("Personal and teams"));
    await p.click('.ph-sheet button:has-text("Personal and teams")'); await p.waitForSelector(".tm-menu"); const b = await x.box(".tm-menu"); assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= (o.width || 393) && b.y + b.height <= (o.height || 852), JSON.stringify(b));
    await p.keyboard.press("Escape"); assert.equal(await p.locator(".tm-menu").count(), 0); await x.end();
  }
});

test("SB4 reduced motion: the page is simply there", skip, async () => {
  const x = await open({ reduced: true }), { p } = x; await p.click("#gfGloopyApp #cdMenu"); await x.on(true); assert.equal(Math.round((await x.box("#gfGloopyApp")).x), 342); await x.end();
});
