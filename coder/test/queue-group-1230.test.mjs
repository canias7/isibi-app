// THE MESSAGE QUEUE IN A GROUP OF MATES, ON THE PAGE (2026-12-30; mate-groups.js), in a real browser against made-up answers. No network, no model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { sleep, until } from "./fixtures/queue-server.mjs";
let chromium = null; try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const opt = { skip: !chromium && "playwright not installed", timeout: 120000 }, TEN = Array.from({ length: 10 }, (_, i) => "message " + (i + 1));
let B = null; test.after(async () => { if (B) await B.close(); });
async function open(o) {
  B = B || await chromium.launch(); const x = await oneSite(B, { dark: false, gloopy: {}, who: "u1", ...o }), g = gloopys(), { p } = x; p.setDefaultTimeout(15000); await g.route(p);
  await p.evaluate(() => window.GloopyView.attention());
  const tab = async () => { if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]'); await p.waitForSelector("#gfGloopyApp.gls #cdForm"); };
  await tab(); if (o.on === false) await p.click("#gfGloopyApp #cdMenu");
  await p.click(o.on === false ? "#phAdd" : "#glsNew"); await p.click('[data-new="group"]'); for (const n of ["Travel", "Money"]) await p.click('.mg-pick label:has-text("' + n + '")'); await p.click('.mg-form [type="submit"]'); await p.waitForSelector(".mg #mgIn");
  x.g = g; x.wait = 300; x.cut = false;
  await p.route(/\/gloopy\/groups\/[^/]+\/message/, async (r) => { x.tries = (x.tries || 0) + 1; await (x.stuck || sleep(x.wait)); return x.cut ? r.abort() : r.fallback(); });
  x.said = () => (g.groups[0] ? g.groups[0].events.filter((e) => e.type === "user").map((e) => e.text) : []);
  x.shown = () => p.$$eval(".mg .cd-user .cd-bubble", (l) => l.map((e) => e.textContent)); x.box = () => p.inputValue("#mgIn"); x.stops = () => g.posts.filter(([, u]) => u.endsWith("/stop")).length;
  x.say = async (t) => { await p.focus("#mgIn"); await p.keyboard.type(t); if (o.on === false) await p.click(".mg-go"); else await p.keyboard.press("Enter"); }; x.tab = tab;
  return x;
}
for (const [where, o] of [["website", {}], ["phone", { width: 390, height: 844, on: false, touch: true }]]) {
  test(where + ": ten messages to a group sent fast are ten, in order, once each; a double press on Send stops nobody", opt, async () => {
    const x = await open(o), { p } = x;
    // (A press on Send each, on a phone: the button is Send again as soon as the next words are typed.)
    for (const t of TEN) await x.say(t);
    assert.deepEqual(await x.shown(), TEN, "each in its place at once"); assert.equal(await x.box(), "");
    await until(async () => x.said().length === 10, "all there", async () => x.said()); await sleep(2000); assert.deepEqual(x.said(), TEN); assert.deepEqual(await x.shown(), TEN);
    x.wait = 20; await p.fill("#mgIn", "twice pressed"); const r = await p.locator(".mg-go").boundingBox(), go = () => (o.touch ? p.touchscreen.tap(r.x + 10, r.y + 10) : p.mouse.click(r.x + 10, r.y + 10)); await go(); await sleep(200); await go(); await sleep(800);
    assert.deepEqual([x.said().length, x.stops()], [11, 0]); await go(); await until(async () => x.stops() === 1, "Stop, pressed on its own"); assert.deepEqual(x.errors, []); await x.ctx.close();
  });
}
test("the connection drops: the words are back in the group's box in order, and go once each when sent again; over a page loaded again too", opt, async () => {
  const x = await open({}), { p } = x; x.cut = true;
  for (const t of ["one", "two"]) await x.say(t); await until(async () => (await x.box()) === "one\ntwo", "back in the box", x.box); assert.match(await p.innerText(".mg-above"), /Connection lost/); assert.deepEqual(x.said(), []);
  x.cut = false; await p.focus("#mgIn"); await p.keyboard.press("Enter"); await until(async () => x.said().length > 0, "sent"); await sleep(900); assert.equal(x.said().join("\n"), "one\ntwo");
  // Loaded again with one on its way that never arrived, and words not sent.
  let free; x.stuck = new Promise((ok) => { free = ok; }); await x.say("on its way"); await p.keyboard.type("not sent yet"); await sleep(1100); const id = x.g.groups[0].id; x.cut = true; await p.reload(); free(); await sleep(300); x.cut = false; x.stuck = null; await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector('[data-gl="' + id + '"]', { state: "attached" }); await sleep(500); if (!(await p.locator(".mg").count())) await p.evaluate((q) => document.querySelector(q).click(), '[data-gl="' + id + '"]');
  await until(async () => (await x.box()) === "on its way\nnot sent yet", "back in the box", x.box); await until(async () => /closed before your message was sent/.test(await p.innerText(".mg-above")), "and why"); assert.ok(!x.said().includes("on its way")); assert.deepEqual(x.errors, []); await x.ctx.close();
});
