// THE MESSAGE QUEUE, WHAT A PERSON SEES AND DOES (2026-12-30): messages sent while Coder or a Mate works, on the website and on a phone. The real page
// in a real browser with a small stand-in server (fixtures/queue-server.mjs). No AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip } from "./phone-site.mjs";
import { PLACES, queueChat, sleep } from "./fixtures/queue-server.mjs";
let B = null; test.after(async () => { if (B) await B.close(); });
const opt = { ...skip, timeout: 240000 }, TEN = Array.from({ length: 10 }, (_, i) => "message " + (i + 1));
/** `f` in each place; `only`: some of them. */
const each = async (f, o = {}, only = /./) => { B = B || await chromium.launch(); for (const [who, where, site] of PLACES) { if (!only.test(who + " " + where)) continue; const c = await queueChat(B, who, site, typeof o === "function" ? o(who) : o); c.name = who + ", " + where; try { await f(c, who, where); assert.deepEqual(c.errors, [], c.name); } catch (e) { e.message = c.name + ": " + e.message; throw e; } finally { await c.ctx.close(); } } };

test("ten messages sent fast are ten messages, in order, once each", opt, () => each(async (c) => {
  for (const t of TEN) await c.say(t);
  const at = await c.look(); assert.deepEqual([at.waits, at.box], [TEN, ""], "each is in its place at once");
  await c.until(() => c.s.got.length >= 10, "all there"); await sleep(300);
  assert.deepEqual(c.s.texts(), TEN); assert.equal(new Set(c.s.got.map((x) => x.mid)).size, 10); assert.deepEqual((await c.look()).waits, TEN); assert.equal(c.s.stops, 0);
  c.s.read(); await c.until((l) => l.said.length === 10 && !l.waits.length, "read"); assert.deepEqual((await c.look()).said, TEN);
}));

test("a double press on Send sends once and stops nothing", opt, () => each(async (c) => {
  // (The first starts the work, the others go in line behind it.)
  for (const [n, gap] of [[1, 30], [2, 30], [3, 220]]) {
    await c.p.fill(c.A + "#cdIn", "hello " + n); const go = await c.press("#cdForm button[type=submit]"); await go(); await sleep(gap); await go(); await sleep(700);
    assert.deepEqual([c.s.got.length, c.s.stops], [n, 0], n + ", " + gap + " ms apart");
  }
}, { delay: 60, running: false }));

test("Stop is Stop again half a second later, and a keyboard's Stop always is", opt, () => each(async (c) => {
  await c.p.fill(c.A + "#cdIn", "hello there"); await (await c.press("#cdForm button[type=submit]"))(); await sleep(650);
  await (await c.press("#cdStop"))(); await c.until(() => c.s.stops === 1, "stopped");
}, { delay: 60 }));

test("a message taken back is in its own chat's box, also when another chat was opened meanwhile", opt, () => each(async (c) => {
  await c.p.click(c.A + "[data-unqueue]"); await sleep(60); await c.go(c.other); await c.until((l) => !l.waits.length, "the other chat");
  await sleep(900); assert.equal((await c.look()).box, "", "not in the other chat's box");
  await c.go(c.row); await c.until((l) => l.box === "keep me", "back in its box"); assert.deepEqual((await c.look()).waits, []);
}, { chats: true, delay: 500, queue: [{ qid: "q91", text: "keep me", at: Date.now() }] }));

test("the Up key takes back all that waits, one under the other, also one still on its way", opt, () => each(async (c) => {
  await c.say("three"); await c.p.keyboard.press("ArrowUp");
  await c.until((l) => l.box === "one\ntwo\nthree" && !l.waits.length, "all in the box"); assert.deepEqual(c.s.st.queue, []);
  // (Then the key moves in the text again.)
  await c.p.keyboard.press("ArrowUp"); await sleep(200); assert.equal((await c.look()).box, "one\ntwo\nthree");
}, { delay: 200, queue: [{ qid: "q91", text: "one", at: Date.now() }, { qid: "q92", text: "two", at: Date.now() }] }, /website/));

test("✕ on one that has not left yet takes it back at once, and it never goes", opt, () => each(async (c) => {
  for (const t of ["first", "second", "third"]) await c.say(t);
  await c.p.evaluate((q) => [...document.querySelectorAll(q)].find((e) => /second/.test(e.textContent)).querySelector("button").click(), c.A + ".cd-queued");
  await c.until((l) => l.box === "second" && l.waits.join() === "first,third", "taken back"); await c.until(() => c.s.got.length === 2, "the others"); await sleep(300);
  assert.deepEqual(c.s.texts(), ["first", "third"]);
}, { delay: 2500 }));

test("the connection drops with three on their way: they are back in the box, in order, and it says so; sent again they are three, once each", opt, () => each(async (c) => {
  for (const lost of [false, true]) {
    c.s.got = []; c.st.queue = []; await c.until((l) => !l.waits.length, "nothing waits");
    c.s.cut = !lost; c.s.lose = lost;
    for (const t of ["a one", "b two", "c three"]) await c.say(t);
    await c.until((l) => /a one\nb two\nc three/.test(l.box) || (lost && /b two\nc three/.test(l.box)), "back in the box");
    const l = await c.look(); assert.match(l.why, /connection|reached/i); assert.match(l.why, /back in the box/); if (!lost) assert.deepEqual(l.waits, []);
    c.s.cut = c.s.lose = false;
    // (Where it had arrived all the same, a look at the chat brings it, and it leaves the box by itself.)
    if (lost) await c.until((x) => x.box === "b two\nc three" && x.waits.join() === "a one", "the one that arrived");
    await c.p.focus(c.A + "#cdIn"); await c.p.keyboard.press("Enter"); await c.until(() => c.s.got.length === 3, "sent again"); await sleep(400);
    assert.deepEqual(c.s.texts(), ["a one", "b two", "c three"]); const n = await c.look(); assert.deepEqual([n.waits, n.box, n.why], [["a one", "b two", "c three"], "", ""]);
  }
}, { delay: 120 }));

test("the same words sent twice on purpose are two messages", opt, () => each(async (c) => {
  await c.say("yes"); await c.say("yes"); assert.deepEqual((await c.look()).waits, ["yes", "yes"]);
  await c.until(() => c.s.got.length === 2, "both"); await sleep(300); assert.deepEqual((await c.look()).waits, ["yes", "yes"]);
}));

test("empty, or only spaces: nothing is sent", opt, () => each(async (c) => { await c.p.focus(c.A + "#cdIn"); await c.p.keyboard.press("Enter"); await c.say("   "); await sleep(400); assert.equal(c.s.asks.length, 0); }));

test("a look at the chat from before the message was there does not take it off the screen", opt, () => each(async (c) => {
  c.s.old = 700; await sleep(900);
  await c.p.evaluate((a) => { window.__gone = 0; let had = false; const f = () => { const n = [...document.querySelectorAll(a + ".cd-queued .cd-bubble")].filter((e) => e.textContent.trim() === "stay here").length; if (n) had = true; if (had && n !== 1) window.__gone++; window.__f = requestAnimationFrame(f); }; f(); }, c.A);
  await c.say("stay here"); await sleep(3000); assert.equal(await c.p.evaluate(() => window.__gone), 0);
  // (And one taken back is not shown again by such a look.)
  await c.p.click(c.A + "[data-unqueue]"); await c.until((l) => l.box === "stay here", "taken back");
  for (let i = 0; i < 20; i++) { assert.deepEqual((await c.look()).waits, []); await sleep(60); }
}, { delay: 80 }));
