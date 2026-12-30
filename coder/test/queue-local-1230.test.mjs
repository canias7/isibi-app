// WHAT WAITS IN A LOCAL CHAT (2026-12-30; the desktop app): two taken back at once, Enter pressed twice with a card up, a question that comes while a
// message is being typed. The page in the browser, the real local runner, a scripted model (chat-harness.mjs). No AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, say, callTool, sleep, waitFor, gate, withChat, openChat, send, running, idle, waiting, mine } from "./chat-harness.mjs";
const skip = chromium ? { timeout: 120000 } : { skip: "no browser here", timeout: 120000 };
const box = (p) => p.inputValue("#cdIn"), start = async (p, D) => { await openChat(p, "shop", "Fixed the cart total."); await send(p, "Start"); await running(p); await waitFor(() => D.seen.length > 0); };
const type = async (p, t) => { for (const ch of t) { await p.keyboard.press(ch === "\n" ? "Enter" : ch === " " ? "Space" : ch); await sleep(40); } };

test("✕ on a second one while the first is still coming back takes it too", skip, async () => {
  const g = gate(); await withChat(async (req, n) => { if (n === 1) await g.wait; return say("Answer " + n + "."); }, async ({ p, D, errors }) => {
    await start(p, D); for (const t of ["one", "two", "three"]) await send(p, t); await waitFor(async () => (await waiting(p)).length === 3); await sleep(600);
    await p.evaluate(() => { const x = (t) => [...document.querySelectorAll("#cdLog .cd-queued")].find((e) => e.textContent.includes(t)).querySelector(".cd-queued-x"); x("one").click(); x("two").click(); });
    await waitFor(async () => (await waiting(p)).length === 1, 5000); assert.deepEqual((await waiting(p)).map((x) => x[1]), ["three"]); assert.deepEqual((await box(p)).split("\n").sort(), ["one", "two"]);
    g.open(); await idle(p); assert.ok(!/\bone\b|\btwo\b/.test((await mine(p)).join())); assert.deepEqual(errors, []);
  });
});
test("Enter pressed twice to send a message with a permission card up says no Yes to it", skip, async () => {
  await withChat(async (req, n) => (n === 1 ? callTool("bash", { command: "npm publish", description: "Publish it" }) : say("Answer " + n + ".")), async ({ p, D, errors }) => {
    await start(p, D); await p.waitForSelector("#gfApp .gf-askc.is-live"); await p.focus("#cdIn"); await type(p, "not that\n\n"); await sleep(900);
    assert.equal(await p.locator("#gfApp .gf-askc.is-live").count(), 1, "still asked"); assert.deepEqual((await waiting(p)).map((x) => x[1]), ["not that"]); assert.equal(D.seen.length, 1);
    await p.click("#gfApp .gf-askc.is-live button:has-text('Decline')"); await idle(p); assert.deepEqual(errors, []);
  }, { mode: "default" });
});
test("a question that comes while a message is being typed: the box stays, no number in it is an answer, and the message waits", skip, async () => {
  const g = gate(); await withChat(async (req, n) => { if (n === 1) { await g.wait; return callTool("ask_user", { questions: [{ question: "Which one?", header: "One", options: ["Red", "Blue", "Green"].map((label) => ({ label, description: "x" })), multiSelect: false }] }); } return say("Answer " + n + "."); }, async ({ p, D, errors }) => {
    await start(p, D); await p.focus("#cdIn"); await type(p, "i want "); g.open(); await p.waitForSelector("#gfApp .cd-ask.is-live"); await type(p, "2 of those"); assert.equal(await box(p), "i want 2 of those"); assert.equal(await p.locator("#gfApp .cd-ask input:checked").count(), 0);
    await type(p, "\n"); await waitFor(async () => (await waiting(p)).length === 1); assert.deepEqual((await waiting(p)).map((x) => x[1]), ["i want 2 of those"]); await sleep(600); assert.equal(D.seen.length, 1, "not answered by it"); assert.equal(await p.locator("#gfApp .cd-ask.is-live").count(), 1);
    await p.click("#gfApp .cd-ask.is-live >> text=Blue"); await p.click("#gfApp .cd-ask.is-live button:has-text('Submit')"); await waitFor(() => D.seen.some((x) => JSON.stringify(x.req.messages).includes("i want 2 of those"))); await waitFor(async () => !(await waiting(p)).length && (await mine(p)).length > 1); await idle(p);
    const read = JSON.stringify(D.seen.map((x) => x.req.messages)); assert.ok(read.includes("Blue") && read.includes("i want 2 of those"), "the answer, and then the message"); assert.equal((await mine(p)).filter((t) => t === "i want 2 of those").length, 1); assert.deepEqual(errors, []);
  });
});
