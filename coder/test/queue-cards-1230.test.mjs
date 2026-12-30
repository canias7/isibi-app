// A CARD THAT COMES UP WHILE A MESSAGE IS BEING TYPED OR SENT IS NEVER ANSWERED BY IT (2026-12-30): Enter pressed twice, a number in the words, words typed
// on as a question comes. The real page in a real browser with a small stand-in server (fixtures/queue-server.mjs). No AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip } from "./phone-site.mjs";
import { PLACES, queueChat, sleep, until } from "./fixtures/queue-server.mjs";
import { CODER, MATE } from "./fixtures/ask-cards.mjs";
let B = null; test.after(async () => { if (B) await B.close(); });
const opt = { ...skip, timeout: 240000 };
const each = async (f, only = /./) => { B = B || await chromium.launch(); for (const [who, where, site] of PLACES) { if (!only.test(who + " " + where)) continue; const c = await queueChat(B, who, site, { delay: 80 }); c.name = who + ", " + where; c.who = who; try { await c.p.focus(c.A + "#cdIn"); await f(c); assert.deepEqual(c.errors, [], c.name); } catch (e) { e.message = c.name + ": " + e.message; throw e; } finally { await c.ctx.close(); } } };
const type = async (c, t) => { for (const ch of t) { await c.p.keyboard.press(ch === "\n" ? "Enter" : ch === " " ? "Space" : ch); await sleep(40); } };
const answers = (c) => c.st.sent.filter(([k]) => /\/(answer|approve)/.test(k)).map((x) => x[1]);
/** The card, as the server has it: Coder's in its running job, a Mate's when its job has ended on it. */
const card = async (c, name = "command") => {
  const e = structuredClone((c.who === "mate" ? MATE : CODER).find((x) => x[0] === name)[2]); e.at = Date.now();
  if (c.who === "mate") { c.st.running = false; c.st.project = { ...c.st.project, pending: { id: e.id, kind: "approval", step: e.step }, waiting: "approval" }; c.st.ev = [...c.st.ev, { type: "done", text: "One thing first.", at: Date.now() }, e]; } else c.st.ev = [...c.st.ev, e];
  await c.p.waitForSelector(c.A + ".gf-askc.is-live", { timeout: 20000 }); await sleep(60);
};
const QS = [{ text: "Which one?", header: "One", options: ["Red", "Blue", "Green"].map((label) => ({ label, description: "x" })) }], QUESTION = { type: "question", pid: "q1abcdef", ...QS[0], questions: QS };
const asked = async (c) => { c.st.ev = [...c.st.ev, { ...QUESTION, at: Date.now() }]; await c.p.waitForSelector(c.A + ".cd-ask.is-live", { timeout: 20000 }); };
const picked = (c) => c.p.$$eval(c.A + ".cd-ask input:checked", (l) => l.length);

test("Enter pressed twice to send a message, with a permission card up: the second one is no Yes; a later Enter in the empty box is", opt, () => each(async (c) => {
  await type(c, "not tha"); await card(c); await type(c, "t\n\n"); await until(() => c.s.got.length === 1, "it went", async () => c.s.asks); await sleep(500); assert.deepEqual([c.s.texts(), answers(c)], [["not that"], []]);
  if (c.who === "coder") { await sleep(500); await c.p.keyboard.press("Enter"); await until(() => answers(c).length === 1, "Enter is Allow"); assert.equal(answers(c)[0].choice, "yes"); }
}));
test("a card that comes between two messages takes no key: the next one is typed whole and is sent", opt, () => each(async (c) => {
  await type(c, "wait\n"); await card(c); await type(c, "not that one\n"); await until(() => c.s.got.length === 2, "both went", async () => c.s.asks); await sleep(300); assert.deepEqual([c.s.texts(), answers(c)], [["wait", "not that one"], []]);
}));
test("a question that comes while a message is being typed: the box stays, no number in it picks an answer, and it waits in line; then the card has the keys again", opt, () => each(async (c) => {
  await type(c, "i want "); await asked(c); await type(c, "2 of those"); assert.equal((await c.look()).box, "i want 2 of those"); assert.equal(await picked(c), 0);
  await type(c, "\n"); await until(() => c.s.got.length === 1, "it went", async () => c.s.asks); assert.deepEqual(c.s.got.map((g) => [g.text, g.waits]), [["i want 2 of those", true]]); await c.until((l) => l.waits.join() === "i want 2 of those", "it waits"); assert.deepEqual(answers(c), []);
  await c.p.waitForSelector(c.A + "#cdIn:disabled", { timeout: 9000 }); assert.equal(await picked(c), 0); await c.p.keyboard.press("2"); await sleep(200); assert.equal(await picked(c), 1, "the card's own keys");
}, /coder/));
test("the job pauses on that question before the message is sent: it still waits, and is not the answer", opt, () => each(async (c) => {
  await type(c, "wait "); await asked(c); c.st.running = false; c.st.project = { ...c.st.project, status: "idle", parked: { pid: QUESTION.pid, kind: "question" }, waiting: "question" }; await c.p.waitForFunction(() => !window.CoderView._state.running, null, { timeout: 20000 });
  await type(c, "for me\n"); await until(() => c.s.asks.length === 1, "it went"); assert.deepEqual(c.s.asks.map((g) => [g.text, g.waits]), [["wait for me", true]]);
}, /coder website/));
test("“Add a note instead” with another message waiting and words in the box: the note alone is the card's answer, the one that waits stays in line and the words stay in the box", opt, () => each(async (c) => {
  await type(c, "later\n"); await until(() => c.s.got.length === 1, "it waits"); await card(c); await c.p.focus(c.A + "#cdIn"); await type(c, "half"); await c.p.click(c.A + ".gf-askc.is-live [data-ask-add]"); await c.p.waitForSelector(c.A + "[data-ask-note]:focus"); await type(c, "use the blue one"); await c.p.click(c.A + "[data-ask-send]");
  await until(() => c.st.sent.some(([, b]) => JSON.stringify(b || {}).includes("use the blue one")), "the note went", async () => c.st.sent.slice(-3)); await sleep(300);
  const l = await c.look(), said = c.st.sent.filter(([, b]) => /use the blue one|later/.test(JSON.stringify(b || {}))); assert.equal(said.length, 2, JSON.stringify(said)); assert.match(said[1][0], /answer|approv|permission|pending/); assert.equal(l.box, "half"); assert.deepEqual(c.s.texts().filter((t) => t !== "Answered."), ["later"]); /* (a Mate's card is answered by a message of its own, with the note in it) */
}, /coder website|mate phone/));
test("a Mate's computer taken over with a message waiting: one press is enough, the Mate stays stopped, and the message is in the chat once; handed back, nothing of it is lost", opt, () => each(async (c) => {
  await type(c, "wait, not that one\n"); await c.until((l) => l.waits.length === 1, "it waits");
  await c.p.click(c.A + "#cdPc"); await c.p.waitForSelector(c.A + "#cdWebTake"); await c.p.click(c.A + "#cdWebTake"); await c.p.waitForSelector(c.A + "#cdWebGive", { timeout: 20000 });
  assert.equal(c.st.running, false, "stopped"); assert.equal(c.s.taken, true); const l = await c.look(); assert.deepEqual([l.waits, l.said, l.box], [[], ["wait, not that one"], ""]);
}, /mate/));
