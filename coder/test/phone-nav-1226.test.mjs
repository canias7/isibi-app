// GETTING AROUND ON A PHONE (2026-12-26; public/phone-view.js): the tabs at the bottom, a chat's arrow with its count, the profile, and
// where each Back leads. The team's rows and the switch between teams: team-page.test.mjs. A real browser; the server is a stand-in, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw, misfits } from "./phone-site.mjs";
import { phoneApi, GROUPS } from "./fixtures/phone-list.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";

const skip = { ...noPw, timeout: 120000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
async function phone({ api: o = {}, start = "/gloopy", seen = null, init = "", ...rest } = {}) {
  const { api, st } = phoneApi({ groups: GROUPS, ...o }), x = await site(await browser(), { width: 393, height: 852, start, api, ready: false, init: (seen ? "try{if(!localStorage.getItem('gf_mate_seen'))localStorage.setItem('gf_mate_seen'," + JSON.stringify(JSON.stringify(seen)) + ")}catch(e){};" : "") + init, ...rest }), p = x.page;
  p.setDefaultTimeout(15000); await p.waitForSelector(".gf-app:not([hidden]) #cdMenu, .gf-app:not([hidden]) .cd-page");
  const is = (want) => p.waitForFunction((w) => { const c = document.body.classList, P = window.CoderPage; return w === (c.contains("ph-you") ? "you" : P && P.cur ? "page" : c.contains("gf-side-open") ? "list" : "chat"); }, want);
  const lit = () => p.$$eval('.gf-rail .gf-tab[aria-current="page"]', (l) => l.map((e) => e.id === "gfTabYou" ? "you" : e.dataset.agent)), tab = (a) => p.tap(a === "you" ? "#gfTabYou" : '.gf-tab[data-agent="' + a + '"]');
  const row = (t) => p.locator(".cd-set-page .ac-row", { hasText: new RegExp("^" + t + "$") }), set = () => p.tap("#phYou .ph-gear"), native = () => p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true }));
  return { ...x, p, st, is, lit, tab, row, set, native, tabs: () => p.isVisible("#gfTabYou"), end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const fits = async (p, what) => { const m = await misfits(p); assert.deepEqual({ wide: m.wide, out: m.out, small: m.small }, { wide: 0, out: [], small: [] }, what); };

test("PN1 a chat's arrow: how many other chats have something new, none of its own, no number when there is none; it is read out, and leads to the list", skip, async () => {
  const now = Date.now(), x = await phone({ seen: { "gloopy-inbox": 1, "gloopy-rosa": 1, "gloopy-money": now, "gloopy-main": now, "group-0123456789ab": now } }), { p } = x, n = () => p.locator("#gfGloopyApp .ph-bk .ph-n").allInnerTexts();
  await x.is("chat"); await p.waitForFunction(() => { const e = document.querySelector("#gfGloopyApp .ph-bk .ph-n"); return e && e.textContent === "2"; }); assert.match(await p.getAttribute("#gfGloopyApp .ph-bk", "aria-label"), /2/);
  await p.tap("#gfGloopyApp #cdMenu"); await x.is("list"); await p.tap('[data-gl="gloopy-inbox"]'); await x.is("chat"); await p.waitForFunction(() => { const e = document.querySelector("#gfGloopyApp .ph-bk .ph-n"); return e && e.textContent === "1"; });
  await p.tap("#gfGloopyApp #cdMenu"); await x.is("list"); await p.tap('[data-gl="gloopy-rosa"]'); await x.is("chat"); await p.waitForFunction(() => !document.querySelector("#gfGloopyApp .ph-bk .ph-n")); assert.deepEqual(await n(), []); assert.equal(await p.getAttribute("#gfGloopyApp .ph-bk", "aria-label"), "Back");
  await p.tap("#gfGloopyApp #cdMenu"); await x.is("list"); await x.end();
});

test("PN2 the tabs are on the list, in a chat, on a page and on the profile, with the right one lit; the lit tab leads back to its list; gone for the keyboard and while talking", skip, async () => {
  const x = await phone(), { p } = x; assert.equal(await x.tabs(), true); assert.deepEqual(await x.lit(), ["gloopy"]);
  await x.tab("gloopy"); await x.is("list"); assert.equal(await x.tabs(), true); await p.tap("#gfSideBtn"); await p.tap('.ph-pop [data-go="schedule"]'); await x.is("page"); assert.equal(await x.tabs(), true); assert.deepEqual(await x.lit(), ["gloopy"]);
  await x.tab("gloopy"); await x.is("list"); await p.tap('[data-gl="gloopy-inbox"]'); await x.is("chat"); assert.equal(await x.tabs(), true);
  await x.tab("you"); await x.is("you"); assert.deepEqual(await x.lit(), ["you"]); await x.tab("gloopy"); await x.is("chat"); assert.deepEqual(await x.lit(), ["gloopy"]);
  await x.tab("coder"); await x.is("chat"); assert.deepEqual(await x.lit(), ["coder"]); await x.tab("coder"); await x.is("list"); await p.waitForSelector(".gf-item.ph-row"); await x.tab("gloopy"); await x.is("list"); await p.tap('[data-gl="gloopy-inbox"]'); await x.is("chat");
  await p.tap("#gfGloopyApp #cdIn"); await p.setViewportSize({ width: 393, height: 520 }); await p.waitForFunction(() => getComputedStyle(document.querySelector("#gfTabYou")).visibility === "hidden"); await p.evaluate(() => document.activeElement.blur()); await p.setViewportSize({ width: 393, height: 852 }); await p.waitForSelector("#gfTabYou:visible");
  await p.evaluate(() => document.querySelector("#gfGloopyApp").classList.add("mv-on")); await p.waitForFunction(() => !document.querySelector("#gfTabYou").checkVisibility({ checkVisibilityCSS: true })); await x.end();
});

test("PN3 the profile: who one is, Edit profile and the gear; Settings has General, Help and Sign out; nothing of a team or a plan that is off; each page closes to the one it was opened from, by its arrow and by Back", skip, async () => {
  const x = await phone(), { p } = x; await x.tab("you"); await x.is("you");
  assert.equal(await p.locator("#phYou h1").innerText(), "Ana Silva"); assert.deepEqual((await p.locator("#phYou button").allInnerTexts()).map((t) => t.trim()), ["", "Edit profile"]); assert.equal(await p.getAttribute("#phYou .ph-gear", "aria-label"), "Settings"); await fits(p, "profile");
  assert.deepEqual(await p.evaluate(() => ["gfApp", "gfGloopyApp"].map((i) => document.getElementById(i).inert)), [true, true], "what is under it is not read out");
  const at = (k) => p.waitForFunction((q) => window.CoderPage.cur && window.CoderPage.cur.hash === q && !window.CoderPage.cur.wait, k), up = async (how) => { if (how === "back") await p.goBack(); else await p.locator(".cd-set-back:visible").tap(); };
  for (const how of ["arrow", "back"]) {
    await p.tap("#phYou .ph-edit"); await at("profile"); assert.equal(new URL(p.url()).pathname, "/settings/profile"); assert.deepEqual(await x.lit(), ["you"]); await up(how); await x.is("you");
    await x.set(); await at("set"); assert.equal(new URL(p.url()).pathname, "/settings"); assert.deepEqual((await p.locator(".cd-set-page .ac-row").allInnerTexts()).map((t) => t.trim()), ["General", "Help", "Sign out"]); assert.deepEqual(await x.lit(), ["you"]);
    await x.row("General").tap(); await at("general"); await x.row("Mate settings").tap(); await at("mate-settings"); assert.deepEqual(await x.lit(), ["you"]); await up(how); await at("general"); await up(how); await at("set"); await up(how); await x.is("you");
  }
  await p.goBack(); await x.is("chat"); assert.deepEqual(await x.lit(), ["gloopy"]);
  await x.tab("you"); await x.is("you"); await p.evaluate(() => { window.__out = 0; window.gfSignOut = () => { window.__out++; }; }); await x.set(); await x.row("Sign out").tap(); assert.equal(await p.evaluate(() => window.__out), 1); await x.end();
});

test("PN4 the phone's own Back: page to profile, profile to list, chat to list, and the list leaves the app; loaded again, the list and the profile stay", skip, async () => {
  const x = await phone({ ua: ANDROID_UA, init: shell() }), { p } = x, away = () => p.evaluate(() => window.__native.of("App.minimizeApp").length);
  await x.tab("gloopy"); await x.is("list"); await x.tab("you"); await x.is("you"); await x.set(); await x.row("General").tap(); await p.waitForSelector('.cd-set-page[data-page="general"]'); await x.native(); await p.waitForSelector('.cd-set-page[data-page="set"]'); await x.native(); await x.is("you"); await x.native(); await x.is("list"); assert.equal(await away(), 0);
  await p.tap('[data-gl="gloopy-inbox"]'); await x.is("chat"); await x.native(); await x.is("list"); await p.waitForTimeout(200); await x.native(); await p.waitForFunction(() => window.__native.of("App.minimizeApp").length === 1);
  await p.reload(); await p.waitForSelector("#gfTabYou"); await x.is("list"); await x.tab("you"); await x.is("you"); await p.reload(); await p.waitForSelector("#phYou .ph-edit"); await x.is("you"); await p.goBack(); await x.is("list"); await x.end();
});

test("PN5 the browser's Back: a chat opened by a link leads to the list; from a chat after a change of place, to that place's own list; a menu opened and closed leaves no dead step", skip, async () => {
  const x = await phone({ start: "/gloopy?chat=gloopy-inbox" }), { p } = x; await x.is("chat"); await p.waitForFunction(() => /Inbox/.test(document.querySelector("#gfGloopyApp .ph-who, #gfGloopyApp .cd-head").innerText)); await p.tap("#gfGloopyApp #cdMenu"); await x.is("list"); await x.end();
  const y = await phone(), q = y.p; await y.tab("coder"); await q.waitForSelector("#gfApp .ph-home, #gfApp.ph-home"); await q.goBack(); await y.is("list"); assert.equal(await q.locator("#phTitle").innerText(), "Coder");
  await q.tap("#gfSideBtn"); await q.waitForSelector(".ph-pop"); await q.keyboard.press("Escape"); await q.tap('.gf-item[data-chat="c3"]'); await y.is("chat"); await q.goBack(); await y.is("list"); await y.end();
});

test("PN6 no Mates yet: the list's own bar over their page, its popup and the tabs; there is no list to go back to", skip, async () => {
  const main = { id: "gloopy-main", name: "Mate", status: "idle", at: 0, last: "", turn: 0 }; // (a new account: the starting Mate, never written to)
  const x = await phone({ ua: ANDROID_UA, init: shell(), api: { groups: [], mates: [main], answer: (k) => (k === "GET /gloopy" ? { ok: true, gloopy: { ...main, kind: "gloopy" }, chats: [main], browser: true, screen: true, cards: [], logins: [] } : k === "GET /projects/gloopy-main" ? { project: { ...main, title: "Mate", kind: "gloopy", agent: "gloopy" }, events: [], messages: [], queue: [] } : undefined) } }), { p } = x;
  await p.waitForSelector(".gls-start"); const bar = "#gfGloopyApp .cd-head.is-none";
  assert.deepEqual(await p.$$eval(bar + " > *", (l) => l.map((e) => e.getAttribute("aria-label") || e.textContent)), ["Pages", "gofarther", "New Mate or group"]); await fits(p, "bar");
  await p.tap(bar + " [data-ph-two]"); assert.deepEqual((await p.locator(".ph-pop button").allInnerTexts()).map((t) => t.trim()), ["Schedule", "Plugins", "Permissions", "Vault", "Storage"]); await x.native(); assert.equal(await p.locator(".ph-pop").count(), 0);
  await x.tab("gloopy"); await x.is("chat"); await x.tab("you"); await x.is("you"); await x.native(); await x.is("chat"); await x.native(); await p.waitForFunction(() => window.__native.of("App.minimizeApp").length === 1); await x.end();
});

test("PN7 list, popup and profile fit a small phone, one on its side, big words, and the dark look with a notch", skip, async () => {
  for (const [n, o] of [["small", { width: 320, height: 568 }], ["sideways", { width: 740, height: 360 }], ["dark", { dark: true, ua: IOS_UA, init: shell() }], ["big words", { width: 360, height: 740, init: "document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.zoom=1.3});" }]]) {
    const x = await phone({ reduced: true, ...o }), { p } = x; await x.tab("gloopy"); await x.is("list"); await p.tap("#gfSideBtn"); await p.waitForSelector(".ph-pop"); if (n !== "big words") await fits(p, n + " popup"); await p.keyboard.press("Escape"); await x.tab("you"); await x.is("you"); if (n !== "big words") await fits(p, n + " profile");
    await x.set(); await x.row("Sign out").scrollIntoViewIfNeeded(); assert.ok(await p.evaluate(() => { const b = [...document.querySelectorAll(".cd-set-page .ac-row")].pop().getBoundingClientRect(), t = document.querySelector("#gfTabYou").getBoundingClientRect(); return b.bottom <= t.top + 1; }), n + ": Sign out can be scrolled clear of the tabs"); await x.end();
  }
});
