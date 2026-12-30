// ONE CHAT LOOK ON PHONES (2026-12-30; public/chat-look.css, chat-look.js): Coder's chat has the Mates' top and bubbles, the Mates have small
// logos beside their messages. The real page at a phone's width; the server is a stand-in. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";

const skip = { ...noPw, timeout: 90000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const u = (text, x) => ({ type: "user", text, at: T, ...x }), a = (text, x) => ({ type: "text", text, at: T + 5, ...x }), end = (text) => ({ type: "done", text, at: T + 9 });
const RICH = "## Found\n\nIt is **wrong**, see `total()`.\n\n> A quote\n\n| File | Now |\n|---|---|\n| a.ts | 3 |\n\nThis is the change:\n\n```js\nconst a = 1;\n```\n\n- one\n- two";
const open = async (who, ev, o) => openChat(await browser(), who, ev, o);

test("CL1 Coder's top is a Mate's: two round buttons and a pill between them, over the messages", skip, async () => {
  const m = await open("mate", [u("Hi"), end("Hello")]), mb = await m.box("#cdMenu"), mp = await m.box(".gls-chip"), ml = await m.css(".cd-log", "paddingTop"); await m.end();
  const c = await open("coder", [u("Hi"), end("Hello")], { title: "A very long name of a chat that can never fit in the pill at the top" });
  const back = await c.box("#cdMenu"), pill = await c.box(".cl-chip"), dots = await c.box("#cdPhMore");
  assert.deepEqual([back.x, back.y, back.h], [mb.x, mb.y, mb.h]); assert.deepEqual([pill.y, pill.h], [mp.y, mp.h]); assert.equal(await c.css(".cd-log", "paddingTop"), ml);
  assert.deepEqual([dots.w, dots.h, dots.right], [38, 38, 374]); assert.ok(pill.x >= back.right + 8 && pill.right <= dots.x - 8, JSON.stringify([back, pill, dots]));
  assert.equal(await c.css(".cd-head", "borderBottomWidth"), "0px"); assert.equal(await c.css(".cl-chip b", "textOverflow"), "ellipsis");
  assert.equal(await c.p.textContent(c.A + ".cl-chip small"), "Ready");
  await c.p.click(c.A + "#cdMenu"); await c.p.waitForFunction(() => window.gfPhoneUI.listOpen()); await c.end();
});
test("CL2 what the top says, its menu, and the name changed in the pill", skip, async () => {
  const w = await open("coder", [u("Clean up")], { running: true }); assert.equal(await w.p.textContent(w.A + ".cl-chip small"), "Working on it…"); await w.end();
  const q = await open("coder", [u("Clean up"), { type: "bash", id: "x1", command: "rm -r old", at: T }, { type: "permission", pid: "pp", id: "x1", at: T, tool: "bash", command: "rm -r old", desc: "Remove it" }], { running: true });
  assert.equal(await q.p.textContent(q.A + ".cl-chip small"), "Waiting for you"); await q.end();
  const c = await open("coder", [u("Hi"), end("Hello")]); await c.p.click(c.A + "#cdPhMore"); await c.p.locator(".ph-sheet button", { hasText: "Rename" }).click();
  await c.p.waitForSelector(c.A + ".cl-chip #cdTitleIn"); assert.equal(await c.p.evaluate(() => document.activeElement.id), "cdTitleIn"); assert.equal(await c.css("#cdTitleIn", "fontSize"), "16px", "smaller, and an iPhone zooms the page in");
  await c.p.fill(c.A + "#cdTitleIn", "New name"); await c.p.press(c.A + "#cdTitleIn", "Enter"); await c.p.waitForFunction(() => /New name/.test(document.querySelector("#gfApp .cl-chip").textContent) && !document.querySelector("#cdTitleIn")); await c.end();
});
test("CL3 an answer's words are in bubbles; code and tables between them have the whole width", skip, async () => {
  const c = await open("coder", [u("Look"), end(RICH)]);
  const k = await c.p.evaluate(() => [...document.querySelector("#gfApp .cd-thread > .cd-ai").children].map((e) => e.className.split(" ")[0])); assert.deepEqual(k, ["cl-say", "cd-table", "cl-say", "cd-pre", "cl-say"]);
  const full = await c.box(".cd-ai"), t = await c.box(".cd-ai > .cd-table"), pre = await c.box(".cd-ai > .cd-pre"), say = await c.box(".cd-ai > .cl-say"); assert.deepEqual([t.w, pre.w], [full.w, full.w]); assert.ok(say.w < full.w);
  assert.equal(await c.css(".cl-say", "backgroundColor"), "rgb(239, 239, 239)"); assert.equal(await c.css(".cd-user > .cd-bubble", "backgroundColor"), "rgb(21, 21, 21)"); assert.equal(await c.css(".cl-say", "borderTopLeftRadius"), "19px"); await c.end();
  const d = await open("coder", [u("Look"), end(RICH)], { site: { dark: true } }); assert.equal(await d.css(".cl-say", "backgroundColor"), "rgb(49, 49, 49)"); assert.equal(await d.css(".cd-user > .cd-bubble", "backgroundColor"), "rgb(239, 239, 239)"); await d.end();
});
test("CL4 an answer that is coming has its bubble from the start and keeps the same one as it grows", skip, async () => {
  const c = await open("coder", [u("Look")], { running: true, drafting: { text: "Here is the first part" } }); await c.p.waitForSelector("#gfApp #cdDraft > .cl-say");
  await c.p.evaluate(() => { document.querySelector("#cdDraft > .cl-say").kept = 1; }); c.st.drafting = { text: "Here is the first part, and here is the rest of it.\n\nA second one." };
  await c.p.waitForFunction(() => /A second one\./.test(document.querySelector("#cdDraft").textContent), null, { timeout: 20000 }); assert.deepEqual(await c.p.evaluate(() => [document.querySelectorAll("#cdDraft > .cl-say").length, document.querySelector("#cdDraft > .cl-say").kept]), [1, 1]); await c.end();
});
test("CL5 the splitter: nothing in, words, a picture between words", skip, async () => {
  const c = await open("coder", [u("Hi"), end("Hello")]);
  const r = await c.p.evaluate(() => { const s = window.gfChatLook.say; return [s(""), s("", true), s("<p>a</p><p>b</p>"), s('<p>a</p><p><img alt="x"></p><ul><li>b</li></ul>'), s("just words")]; });
  assert.deepEqual(r, ["", '<div class="cl-say"></div>', '<div class="cl-say"><p>a</p><p>b</p></div>', '<div class="cl-say"><p>a</p></div><p><img alt="x"></p><div class="cl-say"><ul><li>b</li></ul></div>', '<div class="cl-say">just words</div>']); await c.end();
});
test("CL6 a Mate's chat has the small logos, at each message; names once a turn, and times, stay", skip, async () => {
  const c = await open("mate", [u("One"), u("Two"), a("First"), a("Second"), u("Three"), end("Last")]);
  const n = await c.p.evaluate(() => { const q = (s) => document.querySelectorAll("#gfGloopyApp .cd-thread " + s).length; return { you: q(".cd-uav"), it: q(".gls-aav svg"), names: q(".gls-nm"), time: q(".gls-time") }; });
  assert.deepEqual(n, { you: 3, it: 3, names: 4, time: 1 });
  const v = await c.box(".cd-uav"), g = await c.box(".gls-aav > .gls-g"), b = await c.box(".cd-user > .cd-bubble"), ai = await c.box(".cd-ai"), t = await c.box(".gls-time");
  assert.deepEqual([v.w, v.h, v.right], [24, 24, 374]); assert.deepEqual([g.w, g.h, g.x], [24, 24, 16]); assert.ok(b.right <= v.x - 6 && ai.x >= g.right + 6); assert.ok(Math.abs(t.x + t.right - 390) <= 1, "the time stays in the middle of the screen (whole pixels: its width goes with the minute): " + (t.x + t.right)); await c.end();
  const k = await open("coder", [u("One"), end("Last")]), kv = await k.box(".cd-uav"), kg = await k.box(".cd-aav svg"); assert.deepEqual([kv.w, kv.right, kg.w, kg.x], [24, 374, 24, 16]); await k.end();
});
test("CL7 the narrowest phone: nothing runs past the side, long words and other scripts too", skip, async () => {
  const ev = [u("https://example.com/" + "a".repeat(90)), a("مرحبا، هذه رسالة طويلة قليلا"), end("See https://example.com/" + "b".repeat(90) + "\n\n```\n" + "x".repeat(120) + "\n```")];
  for (const who of ["coder", "mate"]) { const c = await open(who, ev, { site: { width: 320, height: 640 } });
    const r = await c.p.evaluate((A) => { const l = document.querySelector(A + ".cd-log"); return [l.scrollWidth - l.clientWidth, document.documentElement.scrollWidth, [...document.querySelectorAll(A + ".cd-bubble," + A + ".cl-say," + A + ".cd-head > *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && (b.left < 0 || b.right > 320); }).length]; }, c.A); assert.deepEqual(r, [0, 320, 0], who); await c.end(); }
});
test("CL8 on a computer Coder's words are in bubbles (chat-logos-1230) and its top is the computer's own pill (chat-top-1230), not the phone's", skip, async () => {
  const c = await open("coder", [u("Hi"), end(RICH)], { site: { width: 1280, height: 800, touch: false, ua: undefined } }); assert.deepEqual(await c.p.evaluate(() => [document.documentElement.classList.contains("ph"), document.querySelectorAll(".cl-chip").length, document.querySelectorAll("#gfApp .cl-say").length > 0]), [false, 0, true]); await c.end();
});
