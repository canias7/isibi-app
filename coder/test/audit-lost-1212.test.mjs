// FRONT-END AUDIT, AREAS 1-3 (owner, 2026-12-12: "the front end drops a lot of messages"). A stress harness
// (audit-lost-harness.mjs): a fake runner in Node emits numbered events, and every one must show on the page exactly once, in
// order, and be saved on Coder's server exactly once. Found and fixed: the message you sent saved twice when the turn took
// more than a few seconds (shown twice after a reload); Stop dropped the steps since the last look; a message queued just as
// the turn ended waited for some later turn; a queued message that found the chat busy again was dropped. No model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { site, CHATS, onceInOrder } from "./audit-lost-harness.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const [A, B] = CHATS;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const send = async (H, t) => { await H.p.fill("#cdIn", t); await H.p.press("#cdIn", "Enter"); };
const started = async (H, id, k) => { for (let i = 0; i < 200 && H.R[id].turns.length < k; i++) await wait(25); assert.ok(H.R[id].turns.length >= k, "turn " + k + " reached the runner"); };
const Ts = (from, to, by = 1) => { const o = []; for (let k = from; k <= to; k += by) o.push("T" + k); return o; };
const drawnTs = async (H) => (await H.drawn()).flatMap((x) => [...x.matchAll(/Note T-(\d+)\./g)].map((m) => "T" + m[1]));
// (Every numbered note drawn once and in order; every event of the runner saved once and in order.)
async function check(H, id, want) {
  await wait(1500);
  assert.deepEqual(onceInOrder(await drawnTs(H), want), [], "drawn");
  assert.deepEqual(onceInOrder(H.savedNs(id), H.runnerNs(id)), [], "saved");
  assert.deepEqual(H.errors, []);
}
const run = (name, fn) => test(name, skip, async () => { const H = await site(chromium); try { await fn(H); } finally { await H.browser.close(); } });

run("AL1 a fast burst of 40 notes and 40 steps: each drawn and saved once, in order", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  for (let k = 1; k <= 40; k++) { H.text(A, k); H.step(A, k); }
  await wait(800); H.finish(A, "Done.");
  await check(H, A, Ts(1, 40));
});

run("AL2 a long turn, 120 steps over several seconds: your message is saved once (it was saved twice: by the steps saved as they come and again at the end) and shows once after a reload", async (H) => {
  await send(H, "go long"); await started(H, A, 1);
  for (let k = 1; k <= 120; k++) { H.step(A, k); if (k % 10 === 0) H.text(A, k); await wait(35); }
  H.finish(A, "Done.");
  await check(H, A, Ts(10, 120, 10));
  assert.equal(H.saved[A].filter((e) => e.type === "user").length, 1, "your message saved once");
  await H.reload(false); await H.open(A);
  assert.equal((await H.drawn()).filter((x) => /^go long\b/.test(x)).length, 1, "shown once after a reload");
});

run("AL3 leaving the chat mid-turn and coming back, twice: nothing lost or doubled", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  for (let k = 1; k <= 10; k++) { H.text(A, k); H.step(A, k); await wait(100); if (k === 3) await H.open(B); if (k === 7) await H.open(A); }
  H.finish(A, "Done.");
  await check(H, A, Ts(1, 10));
});

run("AL4 the turn ends while another chat is on screen: all of it is there when you come back", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.text(A, 1); await wait(600); await H.open(B);
  for (let k = 2; k <= 6; k++) { H.text(A, k); await wait(300); }
  H.finish(A, "Done."); await wait(1200); await H.open(A);
  await check(H, A, Ts(1, 6));
});

run("AL5 two chats running at once, switching between them: each keeps its own notes", async (H) => {
  await send(H, "go a"); await started(H, A, 1);
  await H.open(B); await send(H, "go b"); await started(H, B, 1);
  for (let k = 1; k <= 10; k++) { H.text(A, k); H.text(B, 100 + k); await wait(150); if (k === 5) await H.open(A); }
  H.finish(A, "Done A."); H.finish(B, "Done B.");
  await check(H, A, Ts(1, 10));
  assert.deepEqual((await drawnTs(H)).filter((t) => Number(t.slice(1)) > 100), [], "no note of the other chat");
  await H.open(B);
  await check(H, B, Ts(101, 110));
});

run("AL6 the network drops mid-turn (8 looks fail) and comes back: the notes of that time all come", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.text(A, 1); await wait(600); H.R[A].fail = 8;
  for (let k = 2; k <= 6; k++) { H.text(A, k); await wait(200); }
  await wait(2500); H.finish(A, "Done.");
  await check(H, A, Ts(1, 6));
});

for (const restart of [false, true]) run(`AL7 ${restart ? "the app started again" : "a reload"} mid-turn: the runner goes on, the page takes the turn up with nothing lost or doubled`, async (H) => {
  await send(H, "go"); await started(H, A, 1);
  for (let k = 1; k <= 4; k++) { H.text(A, k); await wait(1100); }
  await H.reload(restart); await H.open(A);
  for (let k = 5; k <= 8; k++) { H.text(A, k); await wait(300); }
  H.finish(A, "Done.");
  await check(H, A, Ts(1, 8));
});

run("AL8 Stop keeps the steps since the last look (they were read for their rules and then dropped)", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.text(A, 1); await wait(700);
  H.R[A].fail = 1e9; await wait(500);
  H.text(A, 2); H.text(A, 3); H.R[A].fail = 0;
  await H.p.click("#cdStop");
  await check(H, A, Ts(1, 3));
});

run("AL9 Stop while a look is on its way, then send again: nothing doubled, the next turn runs", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.text(A, 1); await wait(600); H.text(A, 2); H.R[A].slow = 300; H.text(A, 3);
  await H.p.click("#cdStop"); H.R[A].slow = 0; await wait(800);
  await send(H, "again"); await started(H, A, 2);
  H.text(A, 4); H.finish(A, "Done.");
  await check(H, A, Ts(1, 4));
});

run("AL10 two messages sent while Coder works go out together next, once; a double send never starts two turns", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.text(A, 1); await wait(400);
  await send(H, "second"); await send(H, "third"); await wait(500);
  H.finish(A, "Done."); await started(H, A, 2);
  assert.equal(H.R[A].turns[1].text, "second\n\nthird");
  H.text(A, 2); H.finish(A, "Done 2."); await wait(1500);
  assert.equal(H.R[A].turns.length, 2);
  await check(H, A, Ts(1, 2));
});

run("AL11 a message queued just as the turn ends goes out at once (it waited for some later turn)", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.text(A, 1); await wait(500);
  H.R[A].delay["/queue"] = 1200;
  await send(H, "late one"); await wait(200);
  H.finish(A, "Done.");
  await started(H, A, 2);
  assert.equal(H.R[A].turns[1].text, "late one");
});

run("AL12 an ask answered, then another chat opened at once: the answer reaches the right runner and is kept", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.ask(A, "p1"); await H.p.waitForSelector('[data-perm-pid="p1"][data-perm-choice="yes"]', { timeout: 5000 });
  await H.p.click('[data-perm-pid="p1"][data-perm-choice="yes"]');
  await H.open(B); await wait(600);
  assert.deepEqual(H.R[A].answers.map((a) => [a.pid, a.choice]), [["p1", "yes"]]);
  assert.deepEqual(H.R[B].answers, []);
  H.text(A, 1); H.finish(A, "Done."); await wait(1200); await H.open(A);
  await check(H, A, ["T1"]);
});

run("AL13 the window hidden and not in front mid-turn: nothing lost; the timer only counts up, through leaving, coming back and a reload", async (H) => {
  await send(H, "go"); await started(H, A, 1);
  H.step(A, 1); await wait(1200);
  await H.p.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.hasFocus = () => false; document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("blur")); });
  for (let k = 1; k <= 5; k++) { H.text(A, k); await wait(250); }
  await H.p.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); document.hasFocus = () => true; document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  await wait(1500);
  const t1 = await H.p.evaluate(() => window.__log.timer.slice(-1)[0]);
  await H.open(B); await H.open(A); await wait(1200);
  const t2 = await H.p.evaluate(() => window.__log.timer.slice(-1)[0]);
  assert.ok(t2 >= t1, "the timer did not go back on coming back: " + t1 + " -> " + t2);
  const log = await H.p.evaluate(() => window.__log);
  assert.equal(log.jumps.length, 0, "no scroll jump");
  H.finish(A, "Done.");
  await check(H, A, Ts(1, 5));
});

test("AL14 the fixes are in the page's code", () => {
  assert.match(JS, /LT_SHOWN_AS\.set\(S\.events\[k\], u\)/, "the copy on screen leads to the runner's copy");
  assert.match(JS, /S\.events\.slice\(S\.localTurnFrom \|\| 0\)\.map\(\(e\) => LT_SHOWN_AS\.get\(e\) \|\| e\)/, "the turn's end saves the runner's copy");
  assert.match(JS, /if \(st && Array\.isArray\(st\.events\) && run\.next > since\) st\.events = st\.events\.slice\(run\.next - since\)/, "a look never takes steps twice");
  assert.match(JS, /THE STEPS SINCE THE LAST LOOK ARE KEPT/, "Stop keeps the last steps");
  assert.match(JS, /THE TURN ENDED WHILE THE MESSAGE WAS ON ITS WAY/, "a late queued message goes out");
  assert.match(JS, /const waited = !!\(opts && opts\.auto && opts\.typed\);[\s\S]*if \(text && S\.running && waited && p\) return requeue\(\);/, "a queued message that found the chat busy waits again");
});
