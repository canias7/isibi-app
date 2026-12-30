// THE QUEUE'S LAST TEST (2026-12-30): ten messages sent fast, the connection dropping and coming back, the page hidden and shown again, Stop pressed
// once. All ten are in the chat, in order, once each, and Coder (or the Mate) got each of them once. The real page over the server's real routes,
// the real host and the real machine service, on the website and on a phone; and a local chat with the desktop app's own runner. Only the
// model is a stand-in. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world, openPage, chromium } from "./fixtures/cloud-page.mjs";
import { matePage } from "./fixtures/mate-page.mjs";
import { withChat, openChat, send, gate as wait0, waitFor } from "./chat-harness.mjs";
import { sleep, until } from "./fixtures/queue-server.mjs";
const opt = { skip: !chromium && "playwright not installed", timeout: 240000 };
const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } }), works = (q) => (q.tools || []).length > 0;
const TEN = ["apple", "bread", "cheese", "dates", "eggs", "flour", "grapes", "honey", "ice", "juice"].map((x) => "buy " + x);
let B = null; test.after(async () => { if (B) await B.close(); });
/** Each of the ten once in `t`, one after the other. */
const inOrder = (t, what) => { let at = -1; for (const x of TEN) { const i = t.indexOf(x); assert.ok(i > at, what + ": " + x + " in its place in " + JSON.stringify(t).slice(0, 700)); assert.equal(t.split(x).length, 2, what + ": " + x + " once"); at = i; } };
const PHONE = "Mozilla/5.0 (Linux; Android 16; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 GoFartherApp/0.1.0";

/** `c`: { p, r, id, A, net(on) }: a chat whose job is held at the model. */
async function tenOf(c) {
  const { p, r, id, A } = c, box = () => p.inputValue(A + "#cdIn"), type = async (t) => { await p.focus(A + "#cdIn"); await p.keyboard.type(t); await p.keyboard.press("Enter"); };
  const waits = () => p.$$eval(A + ".cd-queued .cd-bubble", (l) => l.map((e) => e.textContent.trim()));
  for (const t of TEN.slice(0, 4)) await type(t);
  assert.deepEqual(await waits(), TEN.slice(0, 4), "in their place at once, in order"); await until(async () => r.queue(id).length === 4, "on the server", async () => r.queue(id).map((q) => q.text));
  c.net(false); for (const t of TEN.slice(4, 6)) await type(t);
  await until(async () => (await box()) === TEN.slice(4, 6).join("\n"), "the words are back in the box", box); assert.match(await p.innerText(A + ".cd-errbar"), /back in the box/);
  // The page is hidden, the connection comes back, the page is shown again.
  const look = (v) => p.evaluate((s) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s }); Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" }); document.dispatchEvent(new Event("visibilitychange")); }, v);
  await look("hidden"); await sleep(700); c.net(true); await look("visible"); await p.evaluate(() => window.dispatchEvent(new Event("online"))); await sleep(500);
  assert.equal(await box(), TEN.slice(4, 6).join("\n"), "still there"); await p.focus(A + "#cdIn"); await p.keyboard.press("Enter");
  for (const t of TEN.slice(6)) await type(t);
  await until(async () => r.queue(id).length === 10, "all ten wait", async () => r.queue(id).map((q) => q.text)); assert.deepEqual(r.queue(id).map((q) => q.text), TEN); await until(async () => (await waits()).join() === TEN.join(), "and show", waits); assert.equal(await box(), "");
  // Stop, once: this work ends, and what waits goes next.
  await sleep(600); await p.click(A + "#cdStop"); r.open(); await until(async () => !r.queue(id).length && (await r.until(id)), "read", async () => [r.queue(id).map((q) => q.text), r.meta(id).status], 60000);
  const users = r.events(id).filter((e) => e.type === "user").map((e) => String(e.text || "")).join("\n"); inOrder(users, "the chat's record");
  const last = r.seen.filter(works).at(-1).messages.filter((m) => m.role === "user").map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n"); inOrder(last, "what the AI got");
  await until(async () => !(await waits()).length && !(await p.locator(A + "#cdStop").count()), "the page has ended too", waits); const shown = (await p.$$eval(A + ".cd-user:not(.cd-queued) .cd-bubble", (l) => l.map((e) => e.textContent))).join("\n"); inOrder(shown, "the page");
}
for (const phone of [false, true]) test("Coder, " + (phone ? "a phone" : "the website") + ": all ten, in order, once each", opt, async () => {
  B = B || await chromium.launch(); const r = await world(); let on = true;
  try {
    r.answer = (q) => say(works(q) ? "Done." : "Shopping"); const id = await r.scratch(); r.hold = (chat) => chat === id; await r.send(id, "start", { body: { mode: "auto" } }); await r.gate();
    const x = await openPage(B, r, { phone, at: "/?chat=" + id }), { p } = x; await x.ctx.route(/\/api\//, (q) => (on ? q.fallback() : q.abort())); await p.waitForSelector("#gfApp #cdStop", { state: "attached" }); await sleep(500);
    await tenOf({ p, r, id, A: "#gfApp ", net: (v) => { on = v; } }); assert.deepEqual(x.errors, []); await x.ctx.close();
  } finally { r.stop(); }
});
for (const phone of [false, true]) test("a Mate, " + (phone ? "a phone" : "the website") + ": all ten, in order, once each", opt, async () => {
  B = B || await chromium.launch(); let on = true; const x = await matePage(B, phone ? { width: 390, height: 844, on: false, touch: true, ua: PHONE } : {}), { p, r } = x, A = "#gfGloopyApp ";
  try {
    r.answer = (q) => (works(q) ? say("Done.") : say('{"decision":"allow","kind":"none","why":""}')); await p.route(/\/api\/coder\//, (q) => (on ? q.fallback() : q.abort()));
    r.hold = works; await p.focus(A + "#cdIn"); await p.keyboard.type("start"); await p.keyboard.press("Enter"); await r.gate(); await p.waitForSelector(A + "#cdStop", { state: "attached" }); await sleep(500);
    await tenOf({ p, r, id: "gloopy-main", A, net: (v) => { on = v; } }); assert.deepEqual(x.errors, []);
  } finally { r.open(); await x.end(); }
});
test("a local chat in the desktop app: ten sent fast, the page hidden and shown, Stop pressed once: all ten, in order, once each", opt, async () => {
  const g = wait0(); await withChat(async (req, n) => { if (n === 1) await g.wait; return say("Answer " + n + "."); }, async ({ p, D, errors }) => {
    await openChat(p, "shop", "Fixed the cart total."); await send(p, "start"); await waitFor(() => D.seen.length > 0); await p.focus("#cdIn");
    for (const [i, t] of TEN.entries()) { await p.keyboard.type(t); await p.keyboard.press("Enter"); if (i === 5) await p.evaluate(() => { for (const s of ["hidden", "visible"]) { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s }); Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" }); document.dispatchEvent(new Event("visibilitychange")); } }); }
    const waits = () => p.$$eval("#cdLog .cd-queued .cd-bubble", (l) => l.map((e) => e.textContent.trim())); await until(async () => (await waits()).join() === TEN.join(), "all ten wait", waits);
    await sleep(600); await p.click("#cdStop"); g.open(); const mine = () => p.$$eval("#cdLog .cd-user:not(.cd-queued) .cd-bubble", (l) => l.map((e) => e.textContent).join("\n"));
    await until(async () => !(await waits()).length && !(await p.locator("#cdStop").count()), "all went", waits, 60000); inOrder(await mine(), "the page");
    inOrder(D.seen.at(-1).req.messages.filter((m) => m.role === "user").map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n"), "what the AI got"); assert.deepEqual(errors, []);
  });
});
