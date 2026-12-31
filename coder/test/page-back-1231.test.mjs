// A PAGE OPENED FROM SETTINGS, AND HOW IT IS LEFT (2026-12-31): Plans from Billing closes to Billing by its own way back (Back, Escape); whatever
// else is pressed, a chat in the sidebar say, is what opens. In Coder, from a Mate, and at a phone's width. The whole Worker, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filled, chromium, WHO, sleep } from "./fixtures/no-plan-world.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
let J = null, B = null;
test.after(async () => { if (B) await B.close(); if (J) await J.end(); });

/** Settings, Billing, then Plans from it, all by pressing. */
const run = (name, o, f) => test(name, skip, async () => {
  J = J || (await filled()); B = B || (await J.browser()); const x = await J.open(B, { as: WHO, ...o }), { p } = x, press = (l) => (o.phone ? l.tap() : l.click());
  const at = () => p.evaluate(() => [location.pathname, (document.querySelector(".cd-page") || { dataset: {} }).dataset.page || "", document.getElementById("gfGloopyApp").hidden ? "coder" : "mate"].join(" "));
  const is = async (want) => { for (let i = 0; i < 60 && (await at()) !== want; i++) await sleep(100); assert.equal(await at(), want); await sleep(500); assert.equal(await at(), want, "and it stays"); };
  const plans = async () => {
    if (o.phone) { await press(p.locator("#gfTabYou")); await press(p.locator("#phYou .ph-gear")); await press(p.locator('.ac-row[data-ac="billing"]')); } else { await press(p.locator("#gfGear")); await press(p.locator('[data-set="billing"]')); }
    await p.waitForSelector(".pl-page.pl-billing"); await is("/settings/billing billing coder"); await more();
  };
  const more = async () => { if (!(await p.locator('.pl-page [data-pl="plans"]:visible').count())) await press(p.locator('[data-pl="row:plan"]')); await press(p.locator('.pl-page [data-pl="plans"]').first()); await p.waitForSelector(".pl-page.pl-plans"); await is("/plans plans coder"); };
  try { await p.waitForFunction(() => window.gfPlan && window.gfPlan.seen()); await sleep(900); await f({ ...x, at, is, plans, more, press }); assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); }
});
const chat = (p) => p.locator('#gfApp [data-chat="' + J.chat.id + '"]:visible, .gf-item[data-chat="' + J.chat.id + '"]:visible').first();

run("Coder: a chat pressed in the sidebar over Plans is what opens, also the one that was open; New chat too", { at: "/plugins" }, async ({ p, is, plans, press, see }) => {
  for (let i = 0; i < 2; i++) { await plans(); await press(chat(p)); await is("/  coder"); await see("Done, all good."); assert.ok(await p.isVisible("#cdIn")); }
  await plans(); await press(p.getByRole("button", { name: "New chat" }).first()); await is("/  coder");
});
run("Coder: Back and Escape lead to Billing, and from there out of Settings to where they were opened from; the browser's back too", { at: "/plugins" }, async ({ p, is, plans, more, press }) => {
  await plans(); await press(p.locator(".cd-page-back")); await is("/settings/billing billing coder"); await press(p.locator(".cd-set-back")); await is("/plugins plugins coder");
  await plans(); await p.keyboard.press("Escape"); await is("/settings/billing billing coder"); await press(p.locator(".cd-set-back")); await is("/plugins plugins coder");
  await plans(); await p.goBack(); await is("/settings/billing billing coder");
  // (After a chat was pressed over Plans nothing of Settings is left behind: opened again, it leads back to that chat.)
  await more(); await press(chat(p)); await is("/  coder"); await press(p.locator("#gfGear")); await is("/settings/general general coder"); await press(p.locator(".cd-set-back")); await is("/  coder");
});
run("from a Mate: Mates pressed over Plans shows the Mate again, a chat pressed there opens it, and Back leads to Billing", { at: "/gloopy" }, async ({ p, is, plans, press }) => {
  const mates = p.locator('.gf-tab[data-agent="gloopy"]:visible, .gf-place[data-place="assistant"]:visible').first(), rosa = p.locator(".gls-bot:visible", { hasText: "Rosa" }).first();
  await press(rosa); await is("/gloopy  mate"); await plans(); await press(mates); await is("/gloopy  mate"); await press(rosa); await is("/gloopy  mate");
  await plans(); await press(chat(p)); await is("/  coder"); await press(mates); await is("/gloopy  mate");
  await plans(); await press(p.locator(".cd-page-back")); await is("/settings/billing billing coder"); await press(p.locator(".cd-set-back")); await is("/gloopy  mate");
});
run("a phone's width: Coder and Mates pressed over Plans show what is there, a chat opens from its list, and Back leads to Billing", { at: "/", phone: true, size: [390, 844] }, async ({ p, is, plans, more, press, see }) => {
  const tab = (a) => p.locator('.gf-tab[data-agent="' + a + '"]');
  await plans(); await press(p.locator(".cd-page-back")); await is("/settings/billing billing coder"); await more();
  await press(tab("coder")); await is("/  coder"); await press(tab("coder")); await press(chat(p)); await is("/  coder"); await see("Done, all good.");
  await plans(); await press(tab("gloopy")); await is("/gloopy  mate"); await sleep(600); if (!(await p.locator(".gls-bot:visible").count())) await press(tab("gloopy")); await press(p.locator(".gls-bot:visible", { hasText: "Rosa" }).first()); await is("/gloopy  mate"); await see("Hello Rosa");
});
// THE APP OPENED AT A PAGE'S ADDRESS, and a chat pressed before that page is there (a slow line): the page came over the chat later, took the keyboard
// away, and what was typed was not sent.
for (const [name, at, row, there] of [["Coder", "/plugins", () => '.gf-item[data-chat="' + J.chat.id + '"]', "/  coder"], ["Mates", "/gloopy/schedule", () => '.gls-bot:has-text("Tom")', "/gloopy  mate"]]) test("opened at " + at + ", a chat pressed before the page is there: the chat stays, with what is typed in it (" + name + ")", skip, async () => {
  J = J || (await filled()); B = B || (await J.browser()); const x = await J.open(B, { as: WHO, at: "/docs" }), { p } = x, hold = { n: 0 };
  try {
    await p.route(/\/api\/coder\/(gloopy\/)?(projects|chats)\/[^/?]+(\?|$)/, async (r) => { if (r.request().method() !== "GET") return r.continue(); hold.n++; await sleep(1500); await r.continue().catch(() => {}); });
    await p.goto(new URL(p.url()).origin + at); await p.locator(row()).first().click(); await p.waitForSelector("#cdIn:visible"); await sleep(3600); assert.ok(hold.n, "the answer was held back");
    const now = () => p.evaluate(() => [location.pathname, (document.querySelector(".cd-page") || { dataset: {} }).dataset.page || "", document.getElementById("gfGloopyApp").hidden ? "coder" : "mate"].join(" ")); assert.equal(await now(), there);
    await p.fill("#cdIn:visible", "Not sent yet"); await sleep(800); assert.equal(await now(), there); assert.equal(await p.inputValue("#cdIn:visible"), "Not sent yet");
    // (Nothing pressed: the page of the address comes, as ever.)
    await p.fill("#cdIn:visible", ""); await p.goto(new URL(p.url()).origin + at); await p.waitForSelector(".cd-page"); assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); }
});
