// CODER'S SMALL WINDOWS AND THE PANELS OVER ITS MESSAGE BOX (2026-12-31; the numbers are those of the page with every card): one look with the Mates' windows
// (New skill, "Are you sure"), on a computer, a phone and in the dark, plain words, and every button still does what it did. On the real page with made-up
// answers; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, site, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
import { bridge } from "./fixtures/one-site.mjs";

const skip = { ...noPw, timeout: 180000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1280, height: 860, touch: false, ua: undefined };
const WAYS = [["a computer", { site: PC }], ["a phone", {}], ["a phone, dark", { site: { dark: true } }], ["a computer, dark", { site: { ...PC, dark: true } }]], SMALL = ["a small phone", { site: { width: 320, height: 568 } }];
let at = T - 9e5; const X = (e) => ({ at: (at += 1000), ...e }), u = (text, o) => X({ type: "user", text, ...o }), end = (text) => X({ type: "done", text });
const HI = () => [u("Fix the cart"), end("Fixed.")], open = async (o = {}, ev = HI()) => openChat(await browser(), "coder", ev, o);
const run = (c, text) => c.p.evaluate(async (t) => { const i = document.querySelector("#gfApp #cdIn"); i.focus(); i.value = t; i.dispatchEvent(new Event("input", { bubbles: true })); }, text).then(() => c.p.keyboard.press("Escape")).then(() => c.p.focus("#gfApp #cdIn")).then(() => c.p.keyboard.press("Enter")).then(() => c.p.waitForTimeout(500));
/** The look of what is there: each of `parts` in the last `box`, its size, letters, colours and corners; `out`: what sticks out of it or of the screen. */
const look = (p, box, parts) => p.evaluate(([box, parts]) => {
  const k = [...document.querySelectorAll(box)].filter((e) => e.getClientRects().length).at(-1), o = k.getBoundingClientRect(), S = (e) => { const s = getComputedStyle(e); return { font: [s.fontSize, s.fontWeight, s.fontFamily.split(",")[0]].join(" "), color: s.color, bg: s.backgroundColor, round: s.borderTopLeftRadius, line: s.borderTopWidth === "0px" ? "" : s.borderTopWidth + " " + s.borderTopColor, pad: s.padding, shadow: s.boxShadow }; };
  const one = (q) => { const e = k.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { ...S(e), h: Math.round(r.height), right: Math.round(o.right - r.right), left: Math.round(r.left - o.left), top: Math.round(r.top - o.top) }; };
  return { box: { ...S(k), w: Math.round(o.width) }, veil: getComputedStyle(k.parentElement).backgroundColor, ...Object.fromEntries(Object.entries(parts).map(([n, q]) => [n, one(q)])), out: [...(o.left >= 0 && o.right <= innerWidth && o.top >= 0 && o.bottom <= innerHeight + 1 ? [] : ["the box"]), ...[...k.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && !e.closest("svg") && (r.left < o.left - 1 || r.right > o.right + 1); }).map((e) => e.className || e.tagName)] };
}, [box, parts]);
const pick = (x, ...k) => x && Object.fromEntries(k.map((n) => [n, x[n]])), BTN = ["font", "color", "bg", "round", "line", "pad", "h"];

for (const [where, o] of [...WAYS, SMALL]) test("TW0 every small window of Coder's is the one of “Are you sure”: sharing a chat and a notice: " + where, skip, async () => {
  const c = await open(o); await c.p.evaluate(() => { window.MateSkills.ui.ask("Delete this chat?", "Its messages are deleted.", "Delete"); }); await c.p.waitForTimeout(400); const W = await look(c.p, ".mks-box", { title: "h2", text: "p", no: "[data-no]", yes: "[data-yes]" }); await c.p.keyboard.press("Escape");
  if (!(await c.p.evaluate(() => { const b = document.querySelector("#gfApp #cdShare"); if (!b || !b.getClientRects().length) return false; b.click(); return true; }))) { await c.p.evaluate(() => document.querySelector("#cdPhMore").click()); await c.p.waitForTimeout(450); await c.p.evaluate(() => [...document.querySelectorAll("button")].filter((e) => e.innerText.trim() === "Share" && e.getClientRects().length).pop().click()); }
  await c.p.waitForSelector(".cd-share"); await c.p.waitForTimeout(400); await c.p.mouse.move(2, 2);
  const L = await look(c.p, ".cd-share", { title: ".cd-sure-title", no: "#cdShareDone", choice: "[data-share-vis]" });
  assert.deepEqual([L.box, L.veil], [W.box, W.veil]); assert.deepEqual(pick(L.title, "font", "color", "left", "top"), pick(W.title, "font", "color", "left", "top")); assert.deepEqual(pick(L.no, ...BTN), pick(W.no, ...BTN)); assert.equal(L.choice.round, "18px"); assert.deepEqual(L.out, [], "nothing outside it");
  await c.p.click("#cdShareDone"); assert.equal(await c.p.locator(".cd-share").count(), 0); await c.end();
});
