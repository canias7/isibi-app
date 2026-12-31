// CARDS THAT LOOKED DIFFERENT IN CODER AND WITH A MATE (2026-12-31, evening; the numbers are those of the page with every card): the same rows, places, sizes,
// fonts and colours in both, on a computer, a phone and in the dark, and every button still does what it did. On the real page with made-up answers; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { level } from "./fixtures/logo-level.mjs";

const skip = { ...noPw, timeout: 180000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1280, height: 860, touch: false, ua: undefined }, WHO = ["coder", "mate"];
const WAYS = [["a computer", { site: PC }], ["a phone", {}], ["a phone, dark", { site: { dark: true } }], ["a computer, dark", { site: { ...PC, dark: true } }]];
let at = T - 9e5; const X = (e) => ({ at: (at += 1000), ...e }), u = (text) => X({ type: "user", text }), a = (text) => X({ type: "text", text }), end = (text) => X({ type: "done", text });
const open = async (who, ev, o = {}) => openChat(await browser(), who, ev, o);
/** The same chat in Coder and with a Mate; `read` runs on the page in both, with the selector of the chat's app. */
async function both(ev, o, read, arg) { const out = {}; for (const who of WHO) { const c = await open(who, ev(who), o); out[who] = await c.p.evaluate(read, [c.A, arg]); await c.end(); } return out; }
/** A card's own rows, against the left and the top of the words' bubble over it and of itself: [name, says, left, top, width, height, font, colour, ground, corners, inside]. */
const rowsOf = ([A, [card, parts]]) => {
  const k = [...document.querySelectorAll(A + card)].at(-1), o = k.getBoundingClientRect(), say = [...document.querySelectorAll(A + ".cd-thread > .cd-ai")].at(-1), b = (say.querySelector(".cl-say") || say).getBoundingClientRect();
  return { left: Math.round(o.left - b.left), rows: [k, ...k.querySelectorAll(parts)].filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [e === k ? "card" : e.tagName + "." + [...e.classList].filter((c) => !/^cd-card-/.test(c)).sort().join("."), e === k ? "" : e.innerText.trim(), Math.round(r.left - o.left), Math.round(r.top - o.top), Math.round(r.width), Math.round(r.height), s.font, s.color, s.backgroundColor, s.borderRadius, s.borderTopWidth, s.padding, s.textDecorationLine]; }),
    fits: o.right <= innerWidth && k.scrollWidth <= k.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth };
};

for (const [where, o] of WAYS) test("CS70 what went wrong: with a Mate its face stands beside the red line, as Coder's logo does: " + where, skip, async () => {
  const ev = (who) => [u("Hi"), end("Hello"), u("What time is it?"), X({ type: "error", text: (who === "mate" ? "Mate" : "Coder") + "’s server could not be reached. Try again." }), u("And now?"), a("I will look."), X({ type: "error", text: "The connection was lost." })];
  const got = {}; for (const who of WHO) {
    const c = await open(who, ev(who), o), r = await level(c.p, c.A), its = r.filter((x) => x.who === "it"); assert.deepEqual(its.map((x) => x.first.replace("cl-say", "words").replace(/^(?:cd-ai|P)$/, "words")), ["words", "cd-err", "words"], who + ": beside the line that starts an answer; one after its words has theirs"); assert.deepEqual(r.filter((x) => Math.abs(x.off) > 1), [], who + ": level");
    got[who] = await c.p.evaluate((A) => {
      const first = (e) => { const w = document.createTreeWalker(e, 4); let n; while ((n = w.nextNode()) && !n.data.trim()); const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect().left; };
      const all = [...document.querySelectorAll(A + ".cd-thread > .cd-err")], face = (e) => { const l = e.previousElementSibling; return l && l.matches(".cd-aav") ? (l.querySelector(".gls-g, svg") || l).getBoundingClientRect() : null; }, say = document.querySelector(A + ".cd-thread > .cd-ai"), s = getComputedStyle(all[0]), f = face(all[0]), g = face(say);
      return { words: all.map((e) => Math.round(first(e) - first(say.querySelector(".cl-say") || say))), look: [s.font, s.color, s.padding], place: [Math.round(f.left - g.left), f.width === g.width], name: [...document.querySelectorAll(A + ".gls-nm:not(.is-you)")].map((e) => e.innerText) };
    }, c.A); await c.end();
  }
  assert.deepEqual(got.mate.words, [0, 0]); assert.deepEqual([got.mate.words, got.mate.look, got.mate.place], [got.coder.words, got.coder.look, got.coder.place]); assert.deepEqual(got.mate.place, [0, true], "where the face beside a bubble stands");
  assert.deepEqual(got.mate.name, /phone/.test(where) ? ["Travel", "Travel", "Travel"] : [], "on a phone its name is over each answer, one that is only this line too");
});
