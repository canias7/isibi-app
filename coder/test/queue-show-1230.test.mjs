// WHAT A PERSON SEES AND HEARS OF WHAT WAITS (2026-12-30): never gone or twice on the screen, all of it in sight, said for a screen reader; pictures and
// files while it works; long words and every script. The real page in a real browser with a small stand-in server (fixtures/queue-server.mjs).
// No AI, no network. `QUEUE_SHOTS`: a folder for pictures of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip } from "./phone-site.mjs";
import { PLACES, queueChat, sleep, until } from "./fixtures/queue-server.mjs";
let B = null; test.after(async () => { if (B) await B.close(); });
const opt = { ...skip, timeout: 240000 }, PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const each = async (f, o = {}, only = /./) => { B = B || await chromium.launch(); for (const [who, where, site] of PLACES) { if (!only.test(who + " " + where)) continue; const c = await queueChat(B, who, { ...site, ...o.site }, { delay: 80, ...o }); c.name = who + ", " + where; c.who = who; try { await f(c); assert.deepEqual(c.errors, [], c.name); } catch (e) { e.message = c.name + ": " + e.message; throw e; } finally { await c.ctx.close(); } } };
const box = (c, v) => c.p.fill(c.A + "#cdIn", v);
/** Watches every frame: how often each of `list` is in the chat. */
const watch = (c, list) => c.p.evaluate(([a, list]) => { const w = (window.__w = { on: true, seen: {} }), f = () => { const l = [...document.querySelectorAll(a + ".cd-user .cd-bubble")].map((e) => e.textContent.trim()); for (const t of list) { const n = l.filter((x) => x === t).length; (w.seen[t] = w.seen[t] || {})[n] = (w.seen[t][n] || 0) + 1; } if (w.on) requestAnimationFrame(f); }; f(); }, [c.A, list]);
const watched = (c) => c.p.evaluate(() => { window.__w.on = false; return Object.fromEntries(Object.entries(window.__w.seen).map(([t, x]) => [t, Object.keys(x).join()])); });

test("from the press on, through being read and the next job's start, each message is on the screen once at every moment", opt, () => each(async (c) => {
  await c.say("first"); await watch(c, ["first"]); await c.say("second"); await watch(c, ["first", "second"]); await until(() => c.s.got.length === 2, "sent"); await sleep(1200);
  c.s.read(); await c.until((l) => l.said.join() === "first,second" && !l.waits.length, "read in the middle of the job"); await c.say("third"); await watch(c, ["first", "second", "third"]); await until(() => c.s.got.length === 3, "sent"); await sleep(1200);
  c.s.end(); await c.until((l) => l.said.join() === "first,second,third" && !l.waits.length, "the next job"); c.s.end(); await c.p.waitForSelector(c.A + "#cdStop", { state: "detached" }); await sleep(800);
  assert.deepEqual(await watched(c), { first: "1", second: "1", third: "1" });
}));

test("a screen reader hears what waits, what went, what is back in the box, and why one could not go", opt, () => each(async (c) => {
  const heard = () => c.p.evaluate(() => { const e = document.getElementById("gfHear"); return e ? [e.getAttribute("role"), e.textContent, e.closest("[aria-hidden=true]") ? "hidden" : ""] : []; }), hears = (t) => until(async () => (await heard())[1] === t, t, heard);
  await c.say("one"); await hears("Queued: one"); await until(() => c.s.got.length === 1, "sent"); await c.say("two"); await hears("Queued: two"); await until(() => c.s.got.length === 2, "sent"); await sleep(400);
  await c.p.click(c.A + ".cd-queued:has-text('two') .cd-queued-x"); await hears("Back in the message box: two"); await box(c, ""); c.s.read(); await hears("Sent: one");
  c.s.refuse = [429, "20 messages are already waiting. Wait for it to read them."]; await c.say("three"); await until(async () => /already waiting/.test((await heard())[1]), "why", heard); assert.deepEqual([(await heard())[0], (await heard())[2]], ["status", ""]);
}, {}, /coder website|mate phone/));

test("a picture or a file while it works in the cloud: said plainly, and the words and the picture stay in the box", opt, () => each(async (c) => {
  await box(c, "like this one"); await c.p.setInputFiles(c.A + 'input[type="file"]', { name: "dot.png", mimeType: "image/png", buffer: PNG }); await until(() => c.p.evaluate((g) => (g ? window.GloopyView : window.CoderView)._state.pics.length === 1, c.who === "mate"), "the picture is there");
  await c.p.focus(c.A + "#cdIn"); await c.p.keyboard.press("Enter"); await c.until((l) => /is still working: send pictures/.test(l.why), "said"); await sleep(300);
  assert.deepEqual([c.s.asks.length, (await c.look()).box, await c.p.evaluate((g) => (g ? window.GloopyView : window.CoderView)._state.pics.length, c.who === "mate")], [0, "like this one", 1]);
}));

test("long, many lines, emoji and other scripts wait and arrive as they were written; a very long one keeps the chat in its width; Shift+Enter is a new line", opt, () => each(async (c) => {
  const ALL = ["👩‍👩‍👧 خبز وجبن 面包 хлеб क्षि e\u0301", "x".repeat(6000), "<b>bold</b> &amp; \"quotes\" \\n $1"]; for (const t of ALL) { await box(c, t); await c.p.focus(c.A + "#cdIn"); await c.p.keyboard.press("Enter"); }
  await c.p.keyboard.type("a"); await c.p.keyboard.press("Shift+Enter"); await c.p.keyboard.type("b"); assert.equal((await c.look()).box, "a\nb"); await c.p.keyboard.press("Enter");
  await until(() => c.s.got.length === 4, "all", async () => c.s.asks.length); assert.deepEqual(c.s.texts(), [...ALL, "a\nb"]); assert.ok(await c.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing runs out"); assert.equal(await c.p.$eval(c.A + ".cd-log", (e) => e.scrollWidth <= e.clientWidth + 1), true);
}));

test("eighteen waiting: all are listed, the newest is in sight over the box, on a small phone with the keyboard up too", opt, () => each(async (c) => {
  for (let i = 1; i <= 18; i++) await c.say("number " + i); await until(() => c.s.got.length === 18, "all", async () => c.s.asks.length); assert.deepEqual((await c.look()).waits, Array.from({ length: 18 }, (_, i) => "number " + (i + 1)));
  if (c.phone) { await c.p.setViewportSize({ width: 360, height: 380 }); await sleep(500); }
  const at = await c.p.evaluate((a) => { const r = [...document.querySelectorAll(a + ".cd-queued")].at(-1).getBoundingClientRect(), f = document.querySelector(a + "#cdForm").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, box: f.top, end: f.bottom, h: innerHeight }; }, c.A); assert.ok(at.top >= 0 && at.bottom <= at.box + 1 && at.end <= at.h, JSON.stringify(at));
}));

test("chats switched fast with messages on their way: they go to their own chat, in order, and none shows or is typed in another", opt, () => each(async (c) => {
  await c.say("one"); await c.say("two"); await c.say("three"); await c.p.keyboard.type("not sent"); for (const q of [c.other, c.row, c.other]) { await c.go(q); await sleep(120); } await sleep(900);
  let l = await c.look(); assert.deepEqual([l.waits, l.box], [[], ""]); assert.ok(!/one|two|three/.test(l.said.join())); await until(() => c.s.got.length === 3, "all went", async () => c.s.asks.length); assert.deepEqual(c.s.texts(), ["one", "two", "three"]);
  await c.go(c.row); await c.until((x) => x.waits.join() === "one,two,three" && x.box === "not sent", "in its own chat");
}, { delay: 400, chats: true }));

test("pictures of it", { ...opt, skip: opt.skip || (!process.env.QUEUE_SHOTS && "no folder given") }, async () => { for (const dark of [false, true]) await each(async (c) => {
  await c.say("Use the smaller logo"); await c.say("And tell me when the page is done, please: I want to look at it on my phone before it goes out"); await until(() => c.s.got.length === 2, "sent"); await sleep(700); await c.p.screenshot({ path: process.env.QUEUE_SHOTS + "/" + c.name.replace(", ", "-") + (dark ? "-dark" : "") + ".png" });
}, { site: { dark } }); });
