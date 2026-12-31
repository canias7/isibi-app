// THE LEFT SIDE STANDS IN THE SAME PLACES WITH CODER AND WITH THE MATES (owner's design, 2026-12-31): the icons, the words, More's arrow and menu, the
// picked row and the + at the top right, so nothing jumps when you go from one to the other. In a real browser, with made-up answers; no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here", SHOTS = process.env.SIDE_SHOTS || "";
let browser = null;
test.after(async () => { if (browser) await browser.close(); });

/** The app in Coder, with a pinned chat, and `go` to change between the two. */
async function open(o = {}) {
  browser = browser || await require(pw).chromium.launch();
  const x = await oneSite(browser, { dark: false, gloopy: {}, open: "c1", ...o }), { p } = x, g = gloopys();
  p.setDefaultTimeout(10_000);
  await g.route(p); await p.evaluate(() => window.GloopyView.attention());
  const go = async (to) => {
    const tab = o.web ? '.gf-tab[data-agent="' + (to === "mates" ? "gloopy" : "coder") + '"]' : '.gf-place[data-place="' + (to === "mates" ? "assistant" : "coder") + '"]';
    await p.waitForFunction((s) => { const t = document.querySelector(s); return t && !t.hidden; }, tab); await p.$eval(tab, (e) => e.click());
    await p.waitForSelector(to === "mates" ? "#glsSched" : "#cdSidePages", { state: "attached" }); await p.waitForSelector(to === "mates" ? "#gfRecents .gls-bot" : "#gfRecents .gf-item", { state: "attached" });
  };
  return { ...x, go, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
/** Where everything of the side stands: { plus, menu: [each row's box, its icon, where its words start], arrow, title, list: [the same of the chats] }. */
const places = (p) => p.evaluate(() => {
  const n = (v) => Math.round(v * 2) / 2, b = (e) => { const r = e.getBoundingClientRect(); return [n(r.x), n(r.width)]; };
  const words = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), r = document.createRange(); for (let t; (t = w.nextNode());) if (t.data.trim()) { r.selectNodeContents(t); return n(r.getBoundingClientRect().x); } return -1; };
  const all = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length), y = (e) => { const r = e.getBoundingClientRect(); return [n(r.y), n(r.height)]; };
  const plus = all("#gfTopRight > button"), rows = all("#gfColTools .gf-nav, #gfColTools .gls-nv > button, #gfColTools .gf-more-nav");
  return {
    plus: plus.map((e) => [...b(e), ...y(e), ...b(e.querySelector("svg")), e.getAttribute("aria-label")]), rows: rows.length,
    menu: rows.map((e) => ({ x: b(e), y: y(e), icon: b(e.querySelector("svg")), words: words(e), size: getComputedStyle(e).fontSize })),
    arrow: b(document.querySelector("#gfColTools .gf-more-chev svg")), title: words(all(".gf-rec").find((e) => !e.closest(".gf-pinned"))),
    list: all("#gfRecents .gls-bot, .gf-item").map((e) => ({ x: b(e), words: words(e), end: n(e.getBoundingClientRect().right - parseFloat(getComputedStyle(e).paddingRight)) })),
  };
});
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, name + ".png"), clip: { x: 0, y: 0, width: 276, height: 620 } }); };

for (const [name, o] of [["the desktop app", {}], ["the desktop app, dark", { dark: true }], ["the website", { on: false, web: true }]]) test("SP1 " + name + ": the +, the menu's icons and words, More's arrow, the title and the chats' names stand in the same places", { skip }, async () => {
  const { p, go, end } = await open(o); await p.mouse.move(900, 500);
  await go("coder"); const c = await places(p); await shot(p, name.replace(/\W+/g, "-") + "-coder");
  await go("mates"); const m = await places(p); await shot(p, name.replace(/\W+/g, "-") + "-mates");
  assert.deepEqual([c.plus.length, m.plus.length, c.plus[0].slice(0, 6), c.plus[0][6], m.plus[0][6]], [1, 1, m.plus[0].slice(0, 6), "New chat", "New Mate or group"]);
  assert.deepEqual([c.rows, m.rows], [5, 4]);
  for (let i = 0; i < m.menu.length; i++) assert.deepEqual(c.menu[i], m.menu[i], "row " + (i + 1));
  assert.equal(c.menu[4].words, m.menu[3].words); assert.deepEqual(c.arrow, m.arrow); assert.equal(c.title, m.title);
  const W = c.menu[0].words; assert.deepEqual([...new Set([...c.list, ...m.list].map((r) => r.words))], [W], "the chats' names start under the menu's words");
  assert.deepEqual([...new Set([...c.list, ...m.list].map((r) => String(r.x)))].length, 1); assert.deepEqual([...new Set([...c.list, ...m.list].map((r) => r.end))].length, 1); assert.deepEqual(c.list[0].x, c.menu[0].x);
  assert.equal(c.menu[0].icon[0], c.title, "the icons start under the title");
  await go("coder"); assert.deepEqual(await places(p), c, "and back");
  await end();
});

test("SP2 More opens at the same place in both, its row's icon and words too", { skip }, async () => {
  const { p, go, end } = await open(), menu = () => p.evaluate(() => { const m = document.querySelector("#gfColTools .gf-moremenu"), b = m.querySelector("button"), s = b.querySelector("svg"), r = document.createRange(), q = (e) => { const k = e.getBoundingClientRect(); return [k.x, k.width].map(Math.round); }; const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode()) && !t.data.trim()); r.selectNodeContents(t); return { menu: q(m), row: [...q(b), Math.round(b.getBoundingClientRect().height)], icon: q(s), words: Math.round(r.getBoundingClientRect().x), under: Math.round(m.getBoundingClientRect().y - m.parentElement.getBoundingClientRect().bottom) }; });
  await go("coder"); await p.click("#cdSideMore"); await p.waitForSelector("#gfColTools .gf-moremenu"); const c = await menu(); await shot(p, "more-coder"); await p.keyboard.press("Escape");
  await go("mates"); await p.click("#glsMore"); await p.waitForSelector("#gfColTools .gf-moremenu"); const m = await menu(); await shot(p, "more-mates");
  assert.deepEqual(c, m); await end();
});

test("SP3 Coder's + starts a new chat, by hand and by keyboard; it says so when pointed at; the Mates' + takes its place there and gives it back", { skip }, async () => {
  const { p, go, end } = await open(); await go("coder");
  assert.equal(await p.getAttribute("#cdSideNew", "data-tip"), "New chat"); assert.equal(await p.getAttribute("#cdSideNew", "title"), null);
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
  await p.click('.gf-item[data-chat="c1"]'); await p.waitForSelector("#cdForm"); await p.focus("#cdSideNew"); await p.keyboard.press("Enter"); await p.waitForSelector("#cdNlForm");
  await go("mates"); assert.deepEqual(await p.$$eval("#gfTopRight button", (l) => l.map((e) => e.id)), ["glsNew"]); await go("coder"); assert.deepEqual(await p.$$eval("#gfTopRight button", (l) => l.map((e) => e.id)), ["cdSideNew"]);
  assert.equal(await p.locator("#gfColTools").getByText("New chat").count(), 0); await end();
});

test("SP4 on a tablet, with a finger, the menu stands in the same places too", { skip }, async () => {
  const { p, go, end } = await open({ on: false, web: true, touch: true, width: 1180, height: 820 });
  await go("coder"); const c = await places(p); await go("mates"); const m = await places(p);
  assert.deepEqual(c.plus[0].slice(0, 6), m.plus[0].slice(0, 6)); for (let i = 0; i < m.menu.length; i++) assert.deepEqual(c.menu[i], m.menu[i], "row " + (i + 1)); assert.deepEqual(c.arrow, m.arrow); await end();
});

test("SP5 on a phone the top right + of the side is not shown: the phone's own + starts the new chat", { skip }, async () => {
  const { p, ctx, errors } = await open({ on: false, web: true, touch: true, width: 390, height: 844, open: "" });
  await p.evaluate(() => window.gfPhoneUI.toList()); await p.waitForSelector("#phAdd", { state: "visible" }); await p.waitForTimeout(400); assert.equal(await p.locator("#cdSideNew:visible").count(), 0); await p.tap("#phAdd"); await p.waitForSelector("#cdNlForm, .cd-center .cd-title"); assert.deepEqual(errors, []); await ctx.close();
});
