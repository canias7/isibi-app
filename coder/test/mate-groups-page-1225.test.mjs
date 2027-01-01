// GROUP CHATS, REPLIES, REACTIONS AND SUGGESTED ROUTINES ON THE PAGE (2026-12-25; mate-groups.js, mate-touch.js), in a real browser
// against made-up answers (fixtures/gloopys-site.mjs, by the real rules). No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean), skip = pw ? false : "no browser here";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const TR = "gloopy-chat-travel000001", MO = "gloopy-chat-money0000001", PHONE = { width: 390, height: 844, on: false };
async function open(o = {}, g = gloopys(o.g)) {
  browser = browser || await pw.chromium.launch(); const x = await oneSite(browser, { dark: false, gloopy: {}, ...o }), { p } = x; p.setDefaultTimeout(10_000);
  await g.route(p); await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm");
  const side = async () => { if (o.on === false && !(await p.evaluate(() => window.gfPhoneUI.listOpen()))) await p.click((await p.locator(".mg").count()) ? ".mg-back" : "#gfGloopyApp #cdMenu"); }, see = (t) => p.waitForFunction((w) => document.querySelector(".mg") && document.querySelector(".mg").innerText.includes(w), t);
  const make = async (...who) => { await side(); await p.click(o.on === false ? "#phAdd" : "#glsNew"); await p.click(o.on === false ? '[data-new="group"]' : '[data-new="group"]'); for (const n of who) await p.click('.mg-pick label:has-text("' + n + '")'); };
  return { ...x, g, side, see, make, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
for (const [where, o] of [["desktop", {}], ["phone", PHONE]]) test("GP1 " + where + ": a group made from the +, a message, who answers, a hand-over, @, an OK pointed to, Stop, renamed and deleted", { skip }, async () => {
  const { p, g, side, see, make, end } = await open(o);
  await make("Travel"); assert.equal(await p.isDisabled('.mg-form [type="submit"]'), true, "one is no group"); await p.click('.mg-pick label:has-text("Money")'); assert.equal(await p.innerText("#mgCount"), "2 of 6");
  await p.click('.mg-form [type="submit"]'); await see("Travel, Money and you"); assert.equal(await p.innerText(".mg-t b"), "Travel and Money", "named after its Mates when no name is given");
  await p.fill("#mgIn", "Find flights to Miami\nin January"); await p.click(".mg-go"); await see("Find flights to Miami"); await p.waitForSelector(".is-typing"); assert.equal(await p.innerText(".is-typing .mg-name"), "Travel"); assert.equal(await p.inputValue("#mgIn"), "");
  g.says(0, "It is **$183**. @Money, does it fit?", { hands: [{ to: MO, ask: "Does $183 fit?" }] }); await see("Travel handed this to Money"); assert.equal(await p.innerText(".mg .cd-ai b:has-text('@Money')"), "@Money"); assert.equal(await p.innerText(".is-typing .mg-name"), "Money");
  g.says(0, "Yes, $317 is left."); await see("$317 is left"); await p.waitForSelector(".is-typing", { state: "detached" });
  // @ and a pick; then a card of its own waits in its chat.
  await p.fill("#mgIn", ""); await p.locator("#mgIn").pressSequentially("@"); await p.waitForSelector('.mg-at [data-n="all"] .mg-stack');
  assert.ok(await p.$$eval('.mg-at [data-n="all"] :is(svg, b)', (l) => { const [a, b, word] = l.map((e) => e.getBoundingClientRect()); return a.width <= 19 && b.left >= a.left + 8 && word.left >= b.right + 6; }), "Everyone's two figures are told apart, clear of the word"); await p.fill("#mgIn", "");
  await p.locator("#mgIn").pressSequentially("@mo"); await p.waitForSelector(".mg-at:not([hidden]) button"); await p.waitForTimeout(400); assert.equal(await p.evaluate(() => document.activeElement.id), "mgIn", "the list leaves the cursor in the box"); await p.keyboard.press("Enter"); assert.equal(await p.inputValue("#mgIn"), "@Money "); await p.locator("#mgIn").pressSequentially("pay it"); await p.click(".mg-go"); await p.waitForSelector(".is-typing");
  g.says(0, "", { need: "approval" }); await see("Money asks you something"); const go = p.locator(".mg-need .gf-askc-yes"); assert.equal(await go.innerText(), "Answer in Money’s chat"); await go.click(); await p.waitForSelector(".mg", { state: "detached" }); assert.equal(await p.innerText(".gls-me b, .gls-head .ph-who b"), "Money");
  await side(); await p.click('[data-gl^="group-"]'); await see("Money asks you something"); await p.fill("#mgIn", "@Travel go on"); await p.click(".mg-go"); await p.waitForSelector(".is-typing"); await p.waitForTimeout(600); /* (sooner, it is Send pressed twice: queue-group-1230) */ await p.click('.mg-go[aria-label="Stop"]'); await see("You stopped it."); assert.equal(await p.locator(".is-typing").count(), 0);
  assert.ok(await p.evaluate(() => [...document.querySelectorAll(".mg *")].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.right <= innerWidth + 1; })), "nothing past the edge");
  await p.click(".mg-dots"); await p.fill("#mgName", "Miami"); await p.click('.mg-pick label:has-text("Inbox")'); await p.click('.mg-form [type="submit"]'); await see("Inbox joined."); assert.equal(await p.innerText(".mg-t b"), "Miami");
  await p.click(".mg-dots"); await p.click(".gls-dlg .is-bin"); await p.click('.gls-dlg.is-ask [type="submit"]'); await p.waitForSelector(".mg", { state: "detached" }); assert.equal(g.groups.length, 0); assert.equal(await p.locator('[data-gl^="group-"]').count(), 0); await end();
});
test("GP2 what goes wrong: no connection keeps the words and their id; the computer off is said; a group deleted elsewhere; fewer than two Mates", { skip }, async () => {
  const { p, g, see, make, end } = await open(); await make("Travel", "Money"); await p.click('.mg-form [type="submit"]'); await see("you");
  g.answer = (m, path) => (m === "POST" && path.endsWith("/message") ? { body: { error: "Try again in a minute." }, status: 503 } : null); await p.fill("#mgIn", "hello"); await p.keyboard.press("Enter"); await see("Try again in a minute."); assert.equal(await p.inputValue("#mgIn"), "hello"); assert.equal(await p.locator(".mg .cd-user").count(), 0);
  g.answer = null; await p.keyboard.press("Enter"); await p.waitForSelector(".is-typing"); const mids = g.posts.filter(([, x]) => x.endsWith("/message")).map((x) => x[2].mid); assert.equal(mids[0], mids[1], "the same id both times");
  g.groups[0].held = "offline"; await see("Its computer is off right now"); assert.equal(await p.locator(".is-typing").count(), 0);
  g.groups.length = 0; await see("That group was deleted."); assert.equal(await p.isDisabled(".mg-go"), true); await end();
  const y = await open({}, gloopys({ empty: true })); await y.p.click("#glsNew"); await y.p.click('[data-new="group"]'); assert.match(await y.p.innerText(".gls-dlg"), /at least 2 Mates/); await y.p.click('.gls-dlg [type="submit"]'); await y.p.waitForSelector("#glsName"); await y.end();
});
test("GP3 reply and react in a Mate's chat and in a group: the buttons on a computer, press and hold on a phone; Mate's own reaction; a suggested routine added", { skip }, async () => {
  const now = Date.now(), ev = () => [{ type: "user", at: now - 9e4, text: "Find flights" }, { type: "react", emoji: "🎉" }, { type: "done", at: now - 8e4, text: "It is **$183**." }, { type: "handed", at: now - 7e4, to: MO, name: "Money" }, { type: "routine", at: now - 6e4, id: "rabcdefghij", name: "Prices", task: "Look up prices.", when: "every Monday at 9:00 AM" }];
  const a = await open(); { const { p, g, end } = a; g.events[TR] = ev(); await p.click('[data-gl="' + TR + '"]'); await p.waitForSelector(".mg-routine"); assert.match(await p.innerText(".mg-routine"), /Do this every Monday at 9:00 AM\?/);
    assert.equal(await p.innerText("#gfGloopyApp .mg-re.is-you"), "🎉"); await p.hover("#gfGloopyApp .cd-ai[data-mm]"); await p.click('.mg-bar [data-do="react"]'); await p.click('[data-emo="👍"]'); await p.waitForSelector("#gfGloopyApp .mg-re:not(.is-you)"); assert.deepEqual(g.posts.at(-1)[2], { at: now - 8e4, emoji: "👍" });
    await p.hover("#gfGloopyApp .cd-ai[data-mm]"); await p.click('.mg-bar [data-do="reply"]'); assert.match(await p.innerText(".mg-rep"), /Travel\s+It is \$183\./); await p.fill("#gfGloopyApp #cdIn", "Too much"); await p.press("#gfGloopyApp #cdIn", "Enter"); await p.waitForSelector("#gfGloopyApp .mg-q.is-you"); const sent = g.posts.filter(([, x]) => x.endsWith("/message")).at(-1)[2]; assert.deepEqual(sent.reply, { who: "Travel", text: "It is $183." }); assert.equal(await p.locator(".mg-rep").count(), 0); await end(); }
  const b = await open(PHONE); { const { p, g, end } = b; g.events[TR] = ev(); await p.$eval('[data-gl="' + TR + '"]', (e) => e.click()); await p.waitForSelector(".mg-routine"); await p.waitForTimeout(500); const r = await p.locator("#gfGloopyApp .cd-ai[data-mm]").boundingBox();
    await p.evaluate(([x, y]) => document.elementFromPoint(x, y).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch", clientX: x, clientY: y })), [r.x + 20, r.y + 10]); await p.waitForSelector(".mg-menu"); assert.deepEqual(await p.$$eval(".mg-menu > button", (l) => l.map((x) => x.innerText)), ["Reply", "Copy"]); await p.click('[data-emo="❤️"]'); await p.waitForSelector("#gfGloopyApp .mg-re:not(.is-you)");
    await p.click('[data-mg-routine="add"]'); await p.waitForFunction(() => /Added to Schedule/.test(document.querySelector(".mg-routine").innerText)); assert.equal(g.posts.at(-1)[2].do, "add"); await end(); }
});
