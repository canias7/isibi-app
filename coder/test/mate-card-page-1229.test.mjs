// AFTER ALLOW, ON THE PAGE (2026-12-29): the server goes on with the Mate's work and the page follows; the answer belongs to the chat its card is
// in, so one opened meanwhile keeps its box and its files; while the step runs the card says so, with no buttons. The real page, a made-up server.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
let browser = null; after(() => browser && browser.close());
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 60_000 }, f);
const TR = "gloopy-chat-travel000001", MO = "gloopy-chat-money0000001", J = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }), SHOT = process.env.CARD_SHOT || "";
async function open(more = {}, opts = {}) {
  browser ||= await chromium.launch();
  const g = gloopys(), c = g.chats.find((x) => x.id === TR); Object.assign(c, { name: "Travel", pending: { id: "a1", kind: "connector", step: "Use Gmail: Send email", ...more } });
  g.events[TR].splice(-1, 1, { type: "approval", id: "a1", at: Date.now(), kind: "connector", request: true, step: "Use Gmail: Send email", detail: "to: ana@x.y" });
  const x = await oneSite(browser, { dark: false, gloopy: {}, ...opts }), { p } = x; p.setDefaultTimeout(10_000); await g.route(p);
  Object.assign(x, { g, c, posts: [], fail: false, gate: null });
  p.on("request", (q) => { if (q.method() === "POST" && /projects\/gloopy-/.test(q.url())) x.posts.push([new URL(q.url()).pathname.split("/").slice(-2).join(" "), JSON.parse(q.postData() || "{}")]); });
  await p.route(/approve$/, async (r) => { if (x.gate) await x.gate; if (x.fail) return r.abort(); c.pending = null; c.waiting = null; if (!x.old) { g.events[TR].push({ type: "user", text: "Allowed: Use Gmail: Send email", card: true }, { type: "text", text: "Sent it to Ana." }); } return J(r, { ok: true, said: "Allowed: Use Gmail: Send email", ...(x.old ? {} : { went: true }), project: { ...c } }); });
  x.pick = async (id) => { await p.$eval('[data-gl="' + id + '"]', (e) => e.click()); await p.waitForSelector('[data-gl="' + id + '"][aria-current]', { state: "attached" }); };
  await p.evaluate(() => window.GloopyView.attention()); await p.click('.gf-place[data-place="assistant"]').catch(() => {}); await p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); await x.pick(TR); await p.waitForSelector("#gfGloopyApp .cd-approve"); return x;
}
const box = (p) => p.inputValue("#gfGloopyApp #cdIn"), log = (p) => p.innerText("#gfGloopyApp .cd-log");

T("CP1 the page follows: it sends the answer with what to go on with, and no message of its own", async () => {
  const x = await open(), { p } = x; await p.fill("#gfGloopyApp #cdIn", "half typed"); await p.click('[data-approve="once"]'); await p.waitForFunction(() => /Sent it to Ana/.test(document.querySelector("#gfGloopyApp .cd-log").innerText));
  assert.deepEqual(x.posts.filter(([k]) => / message$/.test(k)), []); const [, b] = x.posts.find(([k]) => / approve$/.test(k)); assert.deepEqual([b.id, b.decision, typeof b.go], ["a1", "once", "object"]);
  assert.equal(await box(p), "half typed", "what is typed stays"); assert.deepEqual(x.errors, []); await x.ctx.close();
});

for (const old of [false, true]) T("CP2 another Mate opened while the step runs" + (old ? " (a server from before)" : "") + ": nothing is sent there, and its words stay in its box", async () => {
  const x = await open(), { p } = x; let free; x.old = old; x.gate = new Promise((ok) => { free = ok; });
  await p.click('[data-approve="once"]'); await x.pick(MO); await p.fill("#gfGloopyApp #cdIn", "for Money only"); free(); await p.waitForTimeout(700);
  assert.deepEqual(x.posts.filter(([k]) => / message$/.test(k)), []); assert.equal(await box(p), "for Money only"); assert.equal(await p.$eval("[data-gl][aria-current]", (e) => e.dataset.gl), MO);
  assert.doesNotMatch(await log(p), /Allowed: Use Gmail/); assert.deepEqual(x.errors, []); await x.ctx.close();
});

T("CP3 a server from before gets the follow-up from the page, without what is in the box", async () => {
  const x = await open(), { p } = x; x.old = true; await p.route(new RegExp(TR + "/message$"), (r) => J(r, { ok: true, project: x.c })); await p.fill("#gfGloopyApp #cdIn", "half typed"); await p.click('[data-approve="once"]'); await p.waitForTimeout(700);
  assert.deepEqual(x.posts.filter(([k]) => / message$/.test(k)).map(([, b]) => [b.text, b.card, (b.images || []).length]), [["Allowed: Use Gmail: Send email", true, 0]]); assert.equal(await box(p), "half typed"); await x.ctx.close();
});

T("CP4 the line drops after Allow: the page says it goes on by itself and shows how the chat is; a step still running has no buttons and never says it was closed", async () => {
  const x = await open(), { p } = x; x.fail = true; await p.click('[data-approve="once"]'); await p.waitForFunction(() => /The connection dropped/.test(document.querySelector("#gfGloopyApp .cd-log").innerText));
  Object.assign(x.c, { pending: { ...x.c.pending, sent: true, answering: Date.now() } }); await p.waitForFunction(() => /You allowed this\. Travel is doing it now\./.test(document.querySelector("#gfGloopyApp .cd-log").innerText), null, { timeout: 8000 });
  assert.equal(await p.locator("[data-approve]").count(), 0); assert.doesNotMatch(await log(p), /Closed: you sent|before answering/);
  // (Nor does its name say it waits for you.)
  assert.equal(await p.getByText("Waiting for you", { exact: true }).count(), 0);
  if (SHOT) await p.screenshot({ path: SHOT + "/doing.png" });
  x.c.pending = null; x.g.events[TR].push({ type: "text", text: "Sent it to Ana." }); await p.waitForFunction(() => /Sent it to Ana/.test(document.querySelector("#gfGloopyApp .cd-log").innerText), null, { timeout: 9000 }); assert.deepEqual(x.errors, []); await x.ctx.close();
});

T("CP5 the page you press Allow on says at once that it is being done, as your other devices do; an answer that isn't taken gives the card its buttons back", async () => {
  const x = await open(), { p } = x; let free; x.gate = new Promise((ok) => { free = ok; }); const has = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector("#gfGloopyApp .cd-log").innerText), re.source);
  await p.click('[data-approve="once"]'); await has(/You allowed this\. Travel is doing it now\./); assert.equal(await p.locator("[data-approve]").count(), 0); assert.equal(await p.getByText("Waiting for you", { exact: true }).count(), 0);
  free(); await has(/Sent it to Ana/); assert.deepEqual(x.errors, []); await x.ctx.close();
  const y = await open(); await y.p.route(/approve$/, (r) => J(r, { error: "Try again in a minute." }, 503)); await y.p.click('[data-approve="once"]'); await y.p.waitForFunction(() => /Try again in a minute/.test(document.querySelector("#gfGloopyApp .cd-log").innerText));
  assert.equal(await y.p.locator('[data-approve="once"]').count(), 1); assert.doesNotMatch(await log(y.p), /You allowed this/); await y.ctx.close();
});

T("CP6 a step you allowed whose answer never came is not said to be undone when its card's time is up", async () => {
  const old = Date.now() - 3 * 3600_000, x = await open({ sent: old, answering: old }), { p } = x; const e = x.g.events[TR].find((y) => y.id === "a1"); e.expires = old + 1800_000;
  await x.pick(MO); await x.pick(TR); await p.waitForFunction(() => /no answer came back\. It may have gone through/.test(document.querySelector("#gfGloopyApp .cd-log").innerText)); assert.doesNotMatch(await log(p), /Nothing was done/); await x.ctx.close();
});
