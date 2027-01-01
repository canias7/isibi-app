// THE PAGE ON A PHONE (2026-12-22): every screen upright (320 and 390 wide) and on its side, light and dark: nothing sticks out of
// the sides, nothing breaks; the sidebar, the menus, the keyboard, turning the phone, the notch; and the phone app's offline page.
// Chromium with a phone's size and touch, a stand-in server. What only a real phone shows is listed in docs/features/remote-phone.md.
// PHONE_SHOTS=<folder> also saves screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { site, misfits, chromium, skip, PHONE_UA } from "./phone-site.mjs";
import { still } from "./fixtures/window-look.mjs";

const SHOTS = process.env.PHONE_SHOTS || "";
const shot = async (p, n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + ".png") }); } };
const inBrowser = (fn) => async () => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };
const SCREENS = ["/", "/settings/profile", "/settings/general", "/settings/activity", "/permissions", "/pages", "/schedule", "/plugins/skills", "/plugins/connectors", "/memory", "/docs"];
const fits = async (p, what) => { const m = await misfits(p); assert.deepEqual({ wide: m.wide, out: m.out }, { wide: 0, out: [] }, what); assert.deepEqual(m.small, [], what + ": a typing box under 16px makes an iPhone zoom in"); };
// (2026-12-25: the list is the app's first screen, and what the sidebar had is under its three lines; phone-list-1225.test.mjs has the rest.)
const burger = (p) => p.tap("#cdMenu");
const sideOpen = (p) => p.evaluate(() => document.body.classList.contains("gf-side-open"));
// (The phone's status bar and home bar, as an iPhone reports them.)
const notch = async (s, insets) => { const c = await s.ctx.newCDPSession(s.page); await c.send("Emulation.setSafeAreaInsetsOverride", { insets }); };
const box = (p, q) => p.evaluate((x) => { const r = document.querySelector(x).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height }; }, q);

for (const [w, h, dark] of [[320, 640, false], [390, 844, true], [844, 390, false]]) {
  test("PH1 every screen fits at " + w + "x" + h + (dark ? ", dark" : ""), skip, inBrowser(async (b) => {
    for (const start of SCREENS) {
      const s = await site(b, { width: w, height: h, dark, start, ua: PHONE_UA }); await s.page.waitForTimeout(400);
      await fits(s.page, start); assert.deepEqual(s.errors, [], start);
      if (dark && start !== "/docs") assert.equal(await s.page.evaluate(() => document.documentElement.dataset.theme), "dark");
      await s.ctx.close();
    }
  }));
}

test("PH2 signed out: the front page and the sign-in card fit; on its side no download button lies over the card; the email's code step", skip, inBrowser(async (b) => {
  for (const [w, h] of [[320, 640], [390, 844], [844, 390], [932, 430]]) {
    const s = await site(b, { width: w, height: h, signedOut: true }), p = s.page;
    await p.waitForSelector("#lpSignin:visible"); await fits(p, "front " + w); await p.tap("#lpSignin"); await p.waitForSelector("#gfMail"); await fits(p, "card " + w);
    await shot(p, "signin-" + w);
    const over = await p.evaluate(() => { const c = document.querySelector("#gfForm").getBoundingClientRect(); return [...document.querySelectorAll(".dl-app")].filter((n) => n.checkVisibility()).map((n) => n.getBoundingClientRect()).filter((r) => r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top).length; });
    assert.equal(over, 0, "a download button over the sign-in card at " + w);
    await p.fill("#gfMail", "ana@test.dev"); await p.keyboard.press("Enter"); await p.waitForFunction(() => /Check your email|code/i.test(document.querySelector("#gfForm").innerText)); await fits(p, "code " + w);
    assert.deepEqual(s.errors, []); await s.ctx.close();
  }
}));

test("PH3 the list: the arrow shows it, a chat picked opens over it, each page of its menu fits and goes back, no shadow on the chat", skip, inBrowser(async (b) => {
  const s = await site(b, { ua: PHONE_UA }), p = s.page; await p.waitForSelector("#cdLog");
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("#gfSideWrap")).boxShadow), "none", "closed: no shadow over the chat's edge");
  await burger(p); await p.waitForTimeout(300); assert.equal(await sideOpen(p), true); await fits(p, "sidebar open"); await shot(p, "side");
  await p.tap('#gfRecents .gf-item[data-chat="c1"]'); await p.waitForTimeout(300); assert.equal(await sideOpen(p), false);
  await burger(p);
  for (const go of ["pages", "schedule", "skills", "memory", "permissions"]) {
    const q = go; await p.tap("#gfSideBtn"); await p.tap('.ph-pop [data-go="' + go + '"]'); await p.waitForSelector(".cd-page"); await p.waitForTimeout(200);
    assert.equal(await sideOpen(p), false, q); await fits(p, q);
    await p.locator(".cd-page-back, .cd-set-back, .cd-set-page button:has-text('Back')").first().tap(); await p.waitForFunction(() => window.gfPhoneUI.listOpen());
  }
  assert.deepEqual(s.errors, []);
}));

test("PH4 on its side the chats can be reached and opened (none showed), the account too", skip, inBrowser(async (b) => {
  for (const [w, h] of [[844, 390], [740, 360], [667, 375]]) {
    const s = await site(b, { width: w, height: h, ua: PHONE_UA }), p = s.page; await p.waitForSelector("#cdLog");
    if (w <= 760) { await burger(p); await p.waitForTimeout(300); }
    await shot(p, "side-" + w);
    const it = p.locator('#gfRecents .gf-item[data-chat="x5"]'); await it.scrollIntoViewIfNeeded();
    const r = await box(p, '#gfRecents .gf-item[data-chat="x5"]'); assert.ok(r.top >= 0 && r.bottom <= h && r.h > 20);
    if (w <= 760) { await p.tap("#gfTabYou"); await p.waitForSelector("#phYou .ph-edit"); await fits(p, "the profile"); await shot(p, "profile-" + w); await p.tap("#phYou .ph-edit"); } else { await p.locator("#gfGear").scrollIntoViewIfNeeded(); await p.tap("#gfGear"); } await p.waitForSelector(".cd-set-page");
    assert.deepEqual(s.errors, []); await s.ctx.close();
  }
}));

test("PH5 the notch and the home bar: the sidebar and a page's window keep clear of them (they lay under)", skip, inBrowser(async (b) => {
  const s = await site(b, { ua: PHONE_UA }), p = s.page; await p.waitForSelector("#cdLog"); await notch(s, { top: 59, bottom: 34, topMax: 59, bottomMax: 34 });
  assert.ok((await box(p, "#cdMenu")).top >= 59);
  await burger(p); await p.waitForTimeout(300);
  assert.ok((await box(p, "#phAdd")).top >= 59 && (await box(p, "#phTitle")).top >= 59, "the menu's top"); const tab = '.gf-tab[data-agent="coder"]'; if (await p.locator(tab).isVisible()) assert.ok((await box(p, tab)).bottom <= 826, "the tabs, clear of the home bar itself"); // (an account without Mate has no tabs there; phone-list-1225 has them)
  assert.ok((await box(p, ".gf-me")).bottom <= 811, "the person");
  const t = await site(b, { ua: PHONE_UA, start: "/pages" }), q = t.page; await notch(t, { top: 59, bottom: 34, topMax: 59, bottomMax: 34 });
  await q.waitForSelector(".cd-pgc-prev"); await q.locator(".cd-pgc-prev").first().click({ force: true }); await q.waitForSelector("#cdPageWin"); await still(q);
  const w = await box(q, "#cdPageWin"); assert.ok(w.top >= 59 && w.bottom === 844 && w.h > 600, JSON.stringify(w)); assert.equal(await q.$eval(".cd-pwin-frame", (e) => getComputedStyle(e).paddingBottom), "34px", "it stands at the bottom; the page in it stays clear of the home bar");
  // On its side the notch is at the left.
  const l = await site(b, { width: 740, height: 360, ua: PHONE_UA }); await l.page.waitForSelector("#cdLog"); await notch(l, { left: 59, right: 59, bottom: 21, leftMax: 59, rightMax: 59, bottomMax: 21 });
  assert.ok((await box(l.page, "#cdMenu")).left >= 59); await burger(l.page); await l.page.waitForTimeout(300); assert.ok((await box(l.page, "#gfSideBtn")).left >= 59);
}));

test("PH6 typing: the keyboard up with a long message keeps the box and its row on screen; menus open inside the screen; turning keeps the words", skip, inBrowser(async (b) => {
  const s = await site(b, { ua: PHONE_UA }), p = s.page; await p.waitForSelector("#cdIn"); await p.tap("#cdIn");
  await p.setViewportSize({ width: 390, height: 460 }); const long = "a line of text that is long\n".repeat(60);
  await p.fill("#cdIn", long); await p.waitForTimeout(300); await shot(p, "keyboard");
  const i = await box(p, "#cdIn"), m = await box(p, "[data-cb-open]"); // (its row is in the box since 2026-12-30)
  assert.ok(i.top > 0 && i.h > 60 && m.bottom <= 461, JSON.stringify({ i, m }));
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); assert.equal(await p.inputValue("#cdIn"), long, "turned: the words are kept"); await fits(p, "turned");
  await p.setViewportSize({ width: 390, height: 844 }); await p.fill("#cdIn", "");
  for (const [q, menu] of [["[data-cb-open]", ".cs"], [".cd-bglink", ".cd-bgp"]]) {
    if (q === "[data-cb-open]") await p.tap("#cdIn"); await p.tap(q); await p.waitForTimeout(500); const r = await p.evaluate((x) => { const n = [...document.querySelectorAll(x)].find((y) => y.checkVisibility()); const c = n && n.getBoundingClientRect(); return c && [c.left >= 0, c.right <= innerWidth, c.top >= 0, c.bottom <= innerHeight + 1]; }, menu);
    assert.deepEqual(r, [true, true, true, true], q); await fits(p, q); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  }
  await p.fill("#cdIn", "/"); await p.waitForTimeout(400); await fits(p, "the / list");
  await p.evaluate(() => { document.querySelector("#cdIn").value = "z".repeat(3000) + " \u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u0645\u0631\u062D\u0628\u0627"; document.querySelector("#cdIn").dispatchEvent(new Event("input", { bubbles: true })); }); await fits(p, "one long word");
  assert.deepEqual(s.errors, []);
}));

test("PH7 Settings, General and Coder settings open at their top, on a phone and on a computer (it opened half-way down)", skip, inBrowser(async (b) => {
  for (const o of [{ ua: PHONE_UA }, { width: 1280, height: 800, touch: false }]) {
    for (const [at, el] of [["general", ".ac-row"], ["coder", "#cdSetBg"]]) {
    const s = await site(b, { ...o, start: "/settings/" + at }); await s.page.waitForSelector(el); await s.page.waitForTimeout(400); await shot(s.page, at + "-" + (o.width || 390));
    assert.equal(await s.page.evaluate(() => Math.max(...[...document.querySelectorAll(".cd-page, .cd-page *")].map((n) => n.scrollTop))), 0, at); await s.ctx.close(); }
  }
}));

test("PH8 the phone app's offline page: phone-sized letters (it was drawn a computer's width wide), fits upright and on its side, Try again goes back", skip, inBrowser(async (b) => {
  const html = readFileSync(process.env.PAGE_OFFLINE || new URL("../mobile/www/offline.html", import.meta.url), "utf8");
  for (const [w, h] of [[320, 568], [390, 844], [844, 390]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true }), p = await ctx.newPage(); await p.setContent(html);
    assert.equal(await p.evaluate(() => innerWidth), w, "as wide as the phone"); assert.equal((await misfits(p)).wide, 0); await shot(p, "offline-" + w);
    assert.equal(await p.getAttribute("a", "href"), "https://gofarther.dev/"); await ctx.close();
  }
}));
