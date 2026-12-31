// CODER'S CHAT AND A MATE'S LOOK THE SAME (2026-12-31): what was decided for both is measured in both, on a phone and on a computer, light and dark, with
// the same events. On the real page with made-up answers; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";

const skip = { ...noPw, timeout: 120000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PC = { width: 1440, height: 900, touch: false, ua: undefined }, WHO = ["coder", "mate"];
let at = T - 9e5; const u = (text, x) => ({ type: "user", text, at: (at += 1000), ...x }), a = (text) => ({ type: "text", text, at: (at += 1000) }), end = (text) => ({ type: "done", text, at: (at += 1000) });
/** The same chat in Coder and with a Mate: `read` is run on the page in both, with the selector of the chat's app. */
async function both(ev, o, read) {
  const out = {}; for (const who of WHO) { const c = await openChat(await browser(), who, ev(who), typeof o === "function" ? o(who) : o); out[who] = await c.p.evaluate(read, c.A); await c.end(); }
  return out;
}
const WAYS = [["a phone", {}], ["a computer", { site: PC }], ["a computer, dark", { site: { ...PC, dark: true } }]];

for (const [where, o] of WAYS) test("SC1 a message that waits is gray and dashed, not black, with both: " + where, skip, async () => {
  const r = await both(() => [u("Go"), a("I am on it")], { ...o, running: true, queue: [{ qid: "q1", text: "And a footer", at: T }] }, (A) => {
    const look = (q) => { const e = document.querySelector(A + q), s = getComputedStyle(e); return { ground: s.backgroundColor, words: s.color, line: s.borderTopStyle, h: Math.round(e.getBoundingClientRect().height * 10) / 10, w: Math.round(e.getBoundingClientRect().width) }; };
    return { waits: look(".cd-queued > .cd-bubble"), sent: look(".cd-user:not(.cd-queued) > .cd-bubble"), its: getComputedStyle(document.querySelector(A + ".cd-thread > .cd-ai .cl-say") || document.querySelector(A + ".cd-thread > .cd-ai")).backgroundColor };
  });
  assert.deepEqual(r.mate.waits, r.coder.waits); assert.equal(r.mate.waits.line, "dashed");
  assert.equal(r.mate.waits.ground, r.mate.its, "as gray as its own words"); assert.notEqual(r.mate.waits.ground, r.mate.sent.ground); assert.equal(r.mate.waits.h, r.mate.sent.h, "no taller than one it has read");
});

for (const [where, o] of WAYS) test("SC2 `code` in the words has a ground you can see, and a quote is dark enough, with both: " + where, skip, async () => {
  const r = await both(() => [u("Go"), end("See `cart.js`.\n\n> a quote")], o, (A) => {
    const s = (q) => getComputedStyle(document.querySelector(A + ".cd-thread > .cd-ai " + q)); return { ground: s("code").backgroundColor, words: s("code").color, quote: s("blockquote").color };
  });
  assert.deepEqual(r.mate, r.coder); assert.match(r.mate.ground, /^rgba\(.*0?\.\d+\)$/, "a shade over the bubble's gray, whatever that is");
});
