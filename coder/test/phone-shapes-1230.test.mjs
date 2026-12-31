// GRAY SHAPES WHILE THINGS LOAD ON A PHONE (2026-12-30): coder/public/phone-shapes.css. Each place is held back by a slow stand-in server, its picture
// taken, let come, and what came is looked for where the shapes were.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip, settled } from "./phone-site.mjs";
import { slow } from "./fixtures/phone-slow.mjs";

const browser = chromium ? await chromium.launch({ args: ["--no-sandbox"] }) : null; after(() => browser && browser.close());
/** Where each place is, what waits there, and what comes: [selector, how far into it a point is looked at (its middle, or its start for words)]. */
const row = (side) => async ({ p }) => { await p.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await settled(p); if (side === "coder") { await p.tap('.gf-tab[data-agent="coder"]'); await settled(p); } };
const page = (side, hash) => async (x) => { await row(side)(x); await x.p.waitForSelector("#gfRecents .ph-row"); await x.p.evaluate((h) => window.CoderPage.open(h), hash); await settled(x.p); };
const chat = (side, sel) => async (x) => { await row(side)(x); await x.p.waitForSelector(sel); await x.p.tap(sel); await settled(x.p); };
const PLACES = [
  { name: "the Mates", hold: "mates", go: row("mates"), wait: "#gfRecents > .gls-none", came: "#gfRecents .ph-row", at: [["#gfRecents .ph-av > *", 0.5], ["#gfRecents .ph-row b", 4], ["#gfRecents .ph-m > span", 4], ["#glsMain", 0.5]], says: /Loading your Mates/ },
  { name: "Coder's chats", hold: "coder", go: row("coder"), wait: "#gfRecents > .gf-none", came: "#gfRecents .ph-row", at: [["#gfRecents .ph-row svg", 0.5], ["#gfRecents .ph-row b", 4], ["#gfRecents .ph-m > span", 4]], says: /Loading your chats/ },
  { name: "Coder's Schedule", hold: "schedule", go: page("coder", "schedule"), wait: ".mts-wait", came: ".mts-list li", at: [[".mts-days button > span", 0.5], [".mts-days b", 0.5], [".mts-list b", 4], [".mts-list small", 4], [".mts-list .mts-sw", 0.5]], says: /Loading/ },
  { name: "the Mates' Schedule", hold: "schedule", go: page("mates", "schedule"), wait: ".mts-wait", came: ".mts-list li", at: [[".mts-list .mts-f", 0.5], [".mts-list b", 4], [".mts-list small", 4], [".mts-list .mts-sw", 0.5]], says: /Loading/ },
  { name: "Pages", hold: "pages", go: page("coder", "pages"), wait: ".cd-list-wait", came: ".cd-pgc", at: [[".cd-sure-text", 4, 10], [".cd-pg-find", 0.5], [".cd-pgc-frame", 0.5], [".cd-pgc:first-child b", 4]], says: /Loading/ },
  { name: "the Mates' Skills", hold: "skills", go: page("mates", "skills"), wait: ".mks-none", came: ".mks-row", at: [[".mks-row .mks-ic", 0.5], [".mks-row b", 4], [".mks-row small", 4], [".mks-row .mks-sw", 0.5]], says: /Loading/ },
  { name: "Coder's Skills", hold: "skills", go: page("coder", "skills"), wait: ".mks-none", came: ".mks-row", at: [[".mks-row .mks-ic", 0.5], [".mks-row b", 4], [".mks-row .mks-sw", 0.5]], says: /Loading/ },
  { name: "the Mates' Connectors", hold: "connectors", go: page("mates", "pconnectors"), wait: ".mcx-none", came: ".mcx-row:not(.mcx-head)", at: [[".mcx-head > :first-child", 4], [".mcx-row .cx-badge", 0.5], [".mcx-row .mcx-ty", 4], [".mcx-row .cx-btn", 0.5]], says: /Loading/ },
  { name: "Coder's Connectors", hold: "connectors", go: page("coder", "pconnectors"), wait: ".mcx-none", came: ".mcx-row:not(.mcx-head)", at: [[".mcx-row .cx-badge", 0.5], [".mcx-n > span:last-child", 4], [".mcx-row .cx-btn", 0.5]], says: /Loading/ },
  { name: "a chat of Coder's", hold: "chat", go: chat("coder", '#gfRecents [data-chat="c2"]'), wait: "#gfApp .cd-loading-chat", came: "#gfApp .cd-ai", at: [], says: /Loading chat/ },
  { name: "a Mate's chat", hold: "matechat", go: chat("mates", '#gfRecents [data-gl="gloopy-rosa"]'), wait: "#gfGloopyApp .cd-loading-chat", came: "#gfGloopyApp .cd-ai", at: [], says: /Loading/ },
];
const START = "/gloopy";
async function phone(t, hold, o = {}) { const x = await slow(browser, { start: START, hold: [hold], ...o }); t.after(() => x.ctx.close()); await x.p.waitForFunction(() => window.gfPhoneUI && window.CoderPage && document.querySelector("#gfTabYou")?.getClientRects().length, null, { timeout: 60000 }); await x.p.waitForTimeout(400); return x; }
/** The shapes full on, and still. */
const full = (p, sel) => p.evaluate((sel) => { for (const a of document.getAnimations()) if (/^phs-/.test(a.animationName)) { a.pause(); a.currentTime = a.animationName === "phs-in" ? 400 : 0; } return !!document.querySelector(sel); }, sel);

for (const [size, dark] of [[{ width: 393, height: 852 }, false], [{ width: 320, height: 568 }, true]]) test("PS1 at " + size.width + (dark ? ", dark" : "") + ": each place shows gray shapes where its things come, says Loading to a screen reader, and nothing jumps", { ...skip, timeout: 600000 }, async (t) => {
  for (const q of PLACES) {
    const x = await phone(t, q.hold, { ...size, dark }), { p } = x; await q.go(x); const el = p.locator(q.wait + " >> visible=true").first(); await el.waitFor({ timeout: 20000 });
    const a = await el.evaluate((e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return { text: e.textContent, role: e.getAttribute("role") || (e.querySelector("[role]") || e).getAttribute("role"), color: c.color, mask: (c.maskImage || c.webkitMaskImage).startsWith("url("), top: r.top, right: r.right, w: document.documentElement.scrollWidth }; });
    assert.match(a.text, q.says, q.name); assert.equal(a.role, "status", q.name); assert.equal(a.color, "rgba(0, 0, 0, 0)", q.name); assert.ok(a.mask, q.name); assert.ok(a.right <= size.width && a.w === size.width, q.name + ": it fits");
    await full(p, q.wait); const shot = await p.screenshot(), was = async (pts) => p.evaluate(async ([png, pts]) => { const i = new Image(); i.src = "data:image/png;base64," + png; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0); return pts.map(([x, y]) => g.getImageData(Math.round(x), Math.round(y), 1, 1).data[0]); }, [shot.toString("base64"), pts]);
    x.free(); await p.waitForSelector(q.came); await p.waitForTimeout(300); await settled(p); assert.equal(await p.locator(q.wait + " >> visible=true").count(), 0, q.name + ": gone");
    const gray = dark ? 49 : 238, ground = dark ? 27 : 255;
    for (const [sel, far, down] of q.at) {
      const pts = await p.evaluate(([sel, far, down]) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.top > 0 && r.bottom < innerHeight - 90).slice(0, 3).map((r) => [far < 1 ? r.left + r.width / 2 : r.left + far + 2, down ? r.top + down : r.top + r.height / 2]), [sel, far, down]); if (!pts.length && size.height < 600) continue; assert.ok(pts.length, q.name + " " + sel);
      const c = await was(pts); assert.ok(c.every((v) => Math.abs(v - gray) <= 3), q.name + " " + sel + ": " + JSON.stringify([pts, c]));
    }
    if (q.at.length > 1) { const [edge] = await was([[size.width - 4, 300]]); assert.ok(Math.abs(edge - ground) <= 3, q.name + ": the ground is the page's own " + edge); }
    assert.deepEqual(x.errors, [], q.name); await x.ctx.close();
  }
});

test("PS5 a page read from the right: the shapes are turned round too", skip, async (t) => {
  const s = await slow(browser, { hold: ["mates"], start: "/gloopy", init: 'addEventListener("DOMContentLoaded", () => { document.documentElement.dir = "rtl"; });' }), { p } = s; t.after(() => s.ctx.close()); await p.waitForSelector("#gfRecents .phs", { state: "attached" }); assert.equal(await p.$eval("#gfRecents .phs", (e) => getComputedStyle(e).transform), "matrix(-1, 0, 0, 1, 0, 0)");
});

test("PS2 not for the first 150 ms; then a soft opacity and nothing else; still with less motion asked for", skip, async (t) => {
  for (const reduced of [false, true]) {
    const x = await phone(t, "mates", { reduced }), { p } = x; await row("mates")(x); await p.waitForSelector("#gfRecents > .gls-none.phs");
    const r = await p.evaluate(() => { const e = document.querySelector("#gfRecents > .gls-none.phs"), l = e.getAnimations(), at = (n) => { l.forEach((a) => { a.pause(); a.currentTime = n; }); return Number(getComputedStyle(e).opacity); }; return { names: l.map((a) => a.animationName), props: [...new Set(l.flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k).filter((n) => !/^(offset|easing|composite|computedOffset)$/.test(n)))))], first: at(149), full: at(351), mid: at(350 + 850), later: at(5000) }; });
    assert.equal(r.first, 0); assert.ok(r.full > 0.98, String(r.full)); assert.deepEqual(r.props, ["opacity"]); assert.deepEqual(r.names, reduced ? ["phs-in"] : ["phs-in", "phs-soft"]); assert.equal(Math.round(r.mid * 100) / 100, reduced ? 1 : 0.5); if (reduced) assert.equal(r.later, 1);
    await x.ctx.close();
  }
});

test("PS3 a computer keeps its words: no shape, no movement", skip, async (t) => {
  const x = await slow(browser, { start: "/", hold: ["coder", "chat", "pages", "skills", "schedule"], width: 1280, height: 800, touch: false }), { p } = x; t.after(() => x.ctx.close()); await p.waitForFunction(() => window.CoderPage && [...document.querySelectorAll('.gf-tab[data-agent="coder"]')].some((b) => b.getClientRects().length), null, { timeout: 60000 }); await p.click('.gf-tab[data-agent="coder"]'); await p.waitForSelector("#gfRecents .gf-loading", { timeout: 20000 });
  const look = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const c = getComputedStyle(e); return [c.maskImage || c.webkitMaskImage, c.color === "rgba(0, 0, 0, 0)", e.getAnimations().length, /Loading/.test(e.textContent)]; }, sel);
  assert.deepEqual(await look("#gfRecents .gf-none"), ["none", false, 0, true]); await p.evaluate(() => window.CoderPage.open("pages")); await p.waitForTimeout(300); const w = await look(".cd-list-wait"); if (w) assert.deepEqual(w, ["none", false, 0, true]); await p.evaluate(() => window.CoderPage.open("skills")); await p.waitForSelector(".mks-none.phs", { timeout: 20000 }); assert.deepEqual(await look(".mks-none.phs"), ["none", false, 0, true]); assert.deepEqual(x.errors, []);
});

test("PS4 a Mate opened from one at work: its own shapes, not the other's dots and Stop; one that does not come says so, with Try again", skip, async (t) => {
  const x = await phone(t, "matechat"), { p } = x; await row("mates")(x); await p.waitForSelector('#gfRecents [data-gl="gloopy-travel"]'); await p.tap('#gfRecents [data-gl="gloopy-travel"]'); await p.waitForSelector("#gfGloopyApp .cd-thinkline, #gfGloopyApp .cd-stop, #gfGloopyApp [aria-label='Stop']"); await settled(p);
  await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p); await p.tap('#gfRecents [data-gl="gloopy-rosa"]'); await p.waitForSelector("#gfGloopyApp .cd-loading-chat"); await settled(p); assert.equal(await p.locator("#gfGloopyApp .cd-thinkline >> visible=true").count(), 0); assert.equal(await p.evaluate(() => window.GloopyView._state.running), false);
  x.free(); await p.waitForFunction(() => /arrives Friday/.test(document.querySelector("#gfGloopyApp .cd-log").innerText)); assert.deepEqual(x.errors, []);
});
