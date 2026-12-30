// CODER'S TOP ON A COMPUTER IS A MATE'S PILL (2026-12-30; `.cl-bar` and `.cl-pill` in public/chat-look.css, headHTML in coder.js): its logo, the chat's
// name and how it is; no line under the bar, the messages go under a soft fade. The phone's own pill: chat-look-1230. The real page; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";

const skip = { ...noPw, timeout: 120000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = (o) => ({ width: 1280, height: 800, touch: false, ua: undefined, ...o }), NAME = "Make the checkout page remember the cart between visits and days";
const HI = [{ type: "user", text: "Hi", at: T }, { type: "done", text: "Hello", at: T + 9 }], LONG = Array.from({ length: 14 }, (_, k) => [{ type: "user", text: "Question " + k, at: T + k * 20 }, { type: "done", text: "The total was rounded twice. ".repeat(20), at: T + k * 20 + 9 }]).flat();
const open = async (who, ev, o = {}) => { const c = await openChat(await browser(), who, ev, { ...o, site: PC(o.site) }); c.p.setDefaultTimeout(8000); return c; };
const say = (c) => c.p.$eval("#gfApp .cl-pill small", (e) => [e.textContent, e.getAttribute("role")]);
const look = (c, q) => c.p.evaluate((s) => { const e = document.querySelector(s), k = getComputedStyle(e), t = (x) => { const y = getComputedStyle(e.querySelector(x)); return [y.fontSize, y.fontWeight, y.color, y.lineHeight]; }; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height, line: k.borderTopWidth + " " + k.borderTopColor, round: k.borderRadius, bg: k.backgroundColor, shadow: k.boxShadow, pad: k.padding, b: t("b"), small: t("small") }; }, c.A + q);

test("CT1 its size, line, shadow, letters and place are a Mate's, light and dark", skip, async () => {
  for (const dark of [false, true]) {
    const m = await open("mate", HI, { site: { dark } }), a = await look(m, ".gls-chip"); await m.end();
    const c = await open("coder", HI, { site: { dark } }), b = await look(c, ".cl-pill"); assert.deepEqual(b, a); assert.equal(b.h, 42);
    const h = await c.p.evaluate(() => { const e = document.querySelector("#gfApp .cd-head"), k = getComputedStyle(e), f = getComputedStyle(e, "::before"); return [k.borderBottomWidth, f.backgroundImage, getComputedStyle(document.querySelector("#gfApp .cd")).backgroundColor]; });
    assert.equal(h[0], "0px", "no line under it"); assert.ok(h[1].startsWith("linear-gradient(") && h[1].includes(h[2]), "the fade is the page's own colour: " + h[1]); await c.end();
  }
});
test("CT2 the words: ready, working, waiting for you; said as they change", skip, async () => {
  const c = await open("coder", HI, { api: (k, body, q, st, pj) => { if (k === "POST /api/coder/projects/c1/message") { st.ev.push({ type: "user", text: body.text, at: Date.now() }); st.running = true; return { ok: true, project: pj() }; } } }); assert.deepEqual(await say(c), ["Ready", "status"]); await c.p.$eval("#gfApp .cl-pill small", (e) => { e.kept = 1; });
  await c.p.fill("#cdIn", "And this"); await c.p.keyboard.press("Enter"); await c.p.waitForFunction(() => document.querySelector("#gfApp .cl-pill small").textContent === "Working on it…"); assert.equal(await c.p.$eval("#gfApp .cl-pill small", (e) => e.kept), 1, "the same line, so a screen reader hears the change"); await c.end();
  const q = await open("coder", [...HI, { type: "user", text: "Clean up", at: T + 20 }, { type: "bash", id: "x1", command: "rm -r old", at: T + 21 }, { type: "permission", pid: "pp", id: "x1", at: T + 22, tool: "bash", command: "rm -r old", desc: "Remove it" }], { running: true }); assert.deepEqual(await say(q), ["Waiting for you", "status"]); await q.end();
});
test("CT3 the first message is under it, not behind it; the others go behind it as you scroll; the bar's buttons stay pressable", skip, async () => {
  const c = await open("coder", LONG); await c.p.evaluate(() => { document.querySelector("#cdLog").scrollTop = 0; }); await c.p.waitForTimeout(200);
  const pill = await c.box(".cl-pill"), first = await c.box(".cd-thread > .cd-user"); assert.ok(first.y >= pill.bottom + 14, first.y + " under " + pill.bottom);
  await c.p.evaluate(() => { document.querySelector("#cdLog").scrollTop = 200; }); await c.p.waitForTimeout(200); assert.equal((await c.box(".cd-log")).y, 0, "the messages start at the window's top");
  const top = await c.p.evaluate(() => ["#cdTitleBar", "#cdShare", "#cdChanges", "#cdChatMore", '.cd-head [aria-label="Files"]'].map((q) => { const e = document.querySelector("#gfApp " + q), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e === t || e.contains(t); })); assert.deepEqual(top, [true, true, true, true, true]);
  await c.p.click("#cdChatMore"); await c.p.waitForSelector("#gfApp .cd-title-menu"); assert.equal(await c.p.evaluate(() => { const m = document.querySelector("#gfApp .cd-title-menu"), r = m.getBoundingClientRect(); return m.contains(document.elementFromPoint(r.x + 20, r.y + 20)); }), true, "its menu is over the messages"); await c.p.keyboard.press("Escape");
  await c.p.click("#cdChanges"); await c.p.waitForSelector("#gfApp .cd-changes"); const [g, l] = [await c.box(".cd-changes"), await c.box(".cd-log")]; assert.ok(g.y >= pill.bottom && l.y >= g.bottom, "See changes stands between them"); await c.end();
});
test("CT4 a press anywhere on it renames, in the same place; Enter saves, Esc leaves; Share is right after it", skip, async () => {
  const c = await open("coder", HI), a = await c.box(".cl-pill"), s = await c.box("#cdShare"); assert.ok(s.x > a.right && s.x - a.right < 12);
  await c.p.mouse.click(a.x + 20, a.y + 30); await c.p.waitForSelector("#gfApp .cl-pill #cdTitleIn"); assert.equal(await c.p.evaluate(() => document.activeElement.id), "cdTitleIn");
  const e = await c.box(".cl-pill"); assert.deepEqual([e.x, e.y, e.h], [a.x, a.y, 42]); assert.equal(await c.p.textContent("#gfApp .cl-pill .cd-title-hint"), "Enter to save · Esc to cancel"); const [i, h] = [await c.box("#cdTitleIn"), await c.box(".cd-title-hint")]; assert.ok(i.bottom <= h.y + 1 && h.bottom <= e.bottom);
  await c.p.keyboard.press("Escape"); await c.p.waitForSelector("#cdTitleBar"); assert.equal(await c.p.textContent("#cdTitleBar"), "My shop");
  await c.p.focus("#cdMenu").catch(() => {}); await c.p.focus("#cdTitleBar"); await c.p.keyboard.press("Tab"); await c.p.keyboard.press("Shift+Tab"); assert.equal(await c.p.evaluate(() => document.activeElement.id), "cdTitleBar"); assert.match(await c.p.evaluate(() => getComputedStyle(document.activeElement, "::after").outline), /2px/, "the keyboard's line is round the pill"); assert.equal(await c.css("#cdTitleBar", "outlineStyle"), "none");
  await c.p.keyboard.press("Enter"); await c.p.fill("#cdTitleIn", "The new shop"); await c.p.keyboard.press("Enter"); await c.p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "The new shop"); await c.end();
});
test("CT5 a long name is cut with … and said whole in its tip; a narrow window, a pane open: one row, nothing runs out", skip, async () => {
  for (const [width, pane] of [[1280, false], [1280, true], [1000, true], [800, false]]) {
    const c = await open("coder", LONG, { title: NAME, site: { width } }); if (pane) { await c.p.click('#gfApp .cd-head [aria-label="Files"]'); await c.p.waitForSelector("#cfPane"); await c.p.waitForTimeout(500); }
    assert.match(await c.p.textContent("#cdTitleBar"), /…$/); assert.equal(await c.p.getAttribute("#cdTitleBar", "data-tip"), NAME);
    const r = await c.p.evaluate(() => { const h = document.querySelector("#gfApp .cd-head"), k = [...h.children].filter((e) => !e.matches(".gf-sr") && e.getBoundingClientRect().width > 1).map((e) => e.getBoundingClientRect()), b = h.getBoundingClientRect(), p = document.querySelector("#cfPane"); return { over: k.some((x, i) => i && x.left < k[i - 1].right - 3), out: k.at(-1).right > b.right || k[0].left < b.left, row: Math.max(...k.map((x) => x.top + x.height / 2)) - Math.min(...k.map((x) => x.top + x.height / 2)), h: b.height, pane: p && p.getBoundingClientRect().top - b.bottom }; });
    assert.deepEqual([r.over, r.out, r.h], [false, false, 62], width + JSON.stringify(r)); assert.ok(r.row <= 1.5); if (pane) assert.ok(r.pane >= 0 && r.pane < 20, "the pane starts under the bar"); await c.end();
  }
});
test("CT6 a new chat keeps its own top", skip, async () => {
  const c = await open("coder", HI); await c.p.click("#cdSideNew"); await c.p.waitForSelector("#cdNlForm"); assert.equal(await c.p.locator("#gfApp :is(.cl-pill, .cl-bar)").count(), 0); await c.end();
});
