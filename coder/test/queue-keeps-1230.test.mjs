// WHAT IS SENT OR TYPED IS NEVER LOST (2026-12-30): a page loaded again, an app the phone closed, a chat still loading, a second device, a chat that is
// gone, a line that is full. The real page in a real browser with a small stand-in server (fixtures/queue-server.mjs). No AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip } from "./phone-site.mjs";
import { PLACES, queueChat, sleep, until } from "./fixtures/queue-server.mjs";
let B = null; test.after(async () => { if (B) await B.close(); });
const opt = { ...skip, timeout: 240000 };
/** `f` in each place; `only`: some of them. */
const each = async (f, o = {}, only = /./) => { B = B || await chromium.launch(); for (const [who, where, site] of PLACES) { if (!only.test(who + " " + where)) continue; const c = await queueChat(B, who, site, o); c.name = who + ", " + where; try { await f(c, who, where); assert.deepEqual(c.errors, [], c.name); } catch (e) { e.message = c.name + ": " + e.message; throw e; } finally { await c.ctx.close(); } } };

test("a page loaded again while a message is on its way: it is in the chat if it arrived, else back in the box and it says so", opt, () => each(async (c) => {
  for (const running of [false, true]) for (const arrives of [false, true]) {
    c.st.running = running; c.st.queue = []; c.s.got = []; c.s.asks = []; c.st.ev = c.st.ev.slice(0, 2); c.s.delay = 0; c.s.late = arrives ? 60000 : 0;
    const open = async () => { await c.p.waitForSelector(c.row, { state: "attached" }); await sleep(600); if (!(await c.p.locator(c.A + ".cd-thread .cd-user").count())) await c.go(c.row); await c.p.waitForSelector(c.A + ".cd-thread .cd-user"); };
    await c.p.reload(); await open();
    let free; c.s.stuck = arrives ? null : new Promise((ok) => { free = ok; });
    await c.say("on its way"); await c.say("and this one"); await until(() => (arrives ? c.s.got : c.s.asks).length === 1, "it left"); await sleep(1100);
    await c.p.reload(); if (free) free(); c.s.stuck = null; c.s.late = 0; await open();
    // (Once each: in the chat what arrived, in the box what did not. Behind a first one the server has already, the second one arrived too.)
    const once = (l) => { const got = c.s.texts(), box = l.box.split("\n").filter(Boolean); return [...l.said, ...l.waits].join() === got.join() && [...got, ...box].join() === "on its way,and this one"; };
    await sleep(2200); await c.until(once, "once each, running " + running + ", arrives " + arrives); assert.equal(c.s.got.length > 0, arrives);
    const l = await c.look(); if (l.box) assert.match(l.why, /back in the box/); await c.p.fill(c.A + "#cdIn", ""); await sleep(1200);
  }
}, {}, /coder website|mate phone/));

test("the phone closed the app: the words typed in each chat are in its box again, and what was on its way too; signed out, nothing is kept", opt, () => each(async (c) => {
  let free; c.s.stuck = new Promise((ok) => { free = ok; }); await c.say("on its way"); await c.p.keyboard.type("half a thou"); await sleep(1300);
  // (Closed: what a window keeps for itself is gone, what the app keeps on the device stays.)
  const kill = async () => { await c.p.evaluate(() => { window.addEventListener("pagehide", () => sessionStorage.clear()); }); await c.p.goto("about:blank"); await c.p.goto("https://gofarther.test" + (/^mate/.test(c.name) ? "/gloopy" : "/"), { waitUntil: "domcontentloaded" }); await c.p.waitForSelector(c.row, { state: "attached" }); await sleep(600); };
  await kill(); free(); c.s.stuck = null;
  if (/^coder/.test(c.name)) assert.equal(await c.p.evaluate(() => (document.querySelector("#cdNlIn") || {}).value), "", "it opens on New chat, whose box is empty");
  await c.go(c.row); await c.until((l) => l.box === "on its way\nhalf a thou" && /closed before your message was sent/.test(l.why), "back in its box"); assert.deepEqual(c.s.got, []);
  await sleep(1200); assert.ok(await c.p.evaluate(() => Object.keys(localStorage).some((k) => /^gf_place.*_app$/.test(k))));
  await c.p.fill(c.A + "#cdIn", ""); await sleep(1300); assert.equal(await c.p.evaluate(() => Object.keys(localStorage).filter((k) => /^gf_place.*_app$/.test(k)).map((k) => localStorage.getItem(k)).join("")).then((t) => /on its way|half a/.test(t)), false, "nothing left, nothing kept");
}, {}, /phone/));

test("typed on while the chat was still loading: each is its own message, and words not sent stay in the box", opt, () => each(async (c) => {
  c.s.old = 2500; await c.go(c.other); await sleep(300); await c.go(c.row); await c.p.waitForSelector(c.A + "#cdIn"); await sleep(200);
  await c.say("first one"); await c.say("second one"); await c.p.keyboard.type("not yet");
  await until(() => c.s.got.length === 2, "both sent", async () => [c.s.texts(), await c.look()]); assert.deepEqual(c.s.texts(), ["first one", "second one"]); await sleep(400);
  const l = await c.look(); assert.deepEqual([l.waits, l.box.trim()], [["first one", "second one"], "not yet"]);
}, { chats: true, delay: 100 }, /website/));

test("the same chat on a second device: what waits shows there, in the same order; taken back on one it leaves the other", opt, () => each(async (c) => {
  await c.say("one"); await c.say("two"); await until(() => c.s.got.length === 2, "sent");
  // (The other device put a third in line, and took the first back.)
  c.st.queue = [...c.st.queue.slice(1), { qid: "z1", text: "from the phone", at: Date.now(), mid: "z1" }];
  await sleep(5200); await c.until((l) => l.waits.join() === "two,from the phone", "as the server has it");
}, { delay: 60 }, /website/));

test("it can't be sent: why is said, and the words are in the box (the line is full, the chat is gone, the account's limit)", opt, () => each(async (c) => {
  for (const [status, why] of [[429, "20 messages are already waiting for Coder. Wait for it to read them."], [404, "This chat was deleted."], [402, "You reached today’s limit."]]) {
    c.s.refuse = [status, why]; await c.say("keep these words"); await c.until((l) => l.box === "keep these words" && l.why.includes(why), "said: " + why); assert.deepEqual((await c.look()).waits, []); await c.p.fill(c.A + "#cdIn", "");
  }
  c.s.refuse = null; await c.say("keep these words"); await until(() => c.s.got.length === 1, "and it can be tried again");
}, { delay: 60 }, /coder website|mate phone/));

test("a press meant for Stop, as the work ends by itself, starts nothing else", opt, () => each(async (c) => {
  const go = await c.press("#cdStop"); await c.p.evaluate((a) => { window.__left = new Promise((ok) => { const f = () => (document.querySelector(a + "#cdStop") ? requestAnimationFrame(f) : ok()); f(); }); }, c.A);
  c.s.end(); await c.p.evaluate(() => window.__left); await go(); await sleep(700);
  assert.equal(await c.p.evaluate((a) => document.querySelectorAll(a + ".cd-vmode-tip, .vm-screen, .mv").length, c.A), 0); assert.equal(c.s.stops, 0);
}, { delay: 60 }));

test("the phone goes to another app the moment the words are typed: they are kept already (it may never come back)", opt, () => each(async (c) => {
  const kept = await c.p.evaluate((a) => { const i = document.querySelector(a + "#cdIn"); i.value = "last words"; i.dispatchEvent(new Event("input", { bubbles: true })); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); return Object.keys(localStorage).filter((k) => /^gf_place.*_app$/.test(k)).map((k) => localStorage.getItem(k)).join(); }, c.A);
  assert.match(kept, /last words/);
}, {}, /phone/));
