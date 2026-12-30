// CODER'S CHAT BOX ON A COMPUTER IS A MATE'S ONE LINE (2026-12-30; the end of public/chat-box.css): +, the words, the microphone, then voice, send or
// stop. And what it says while it is empty, a suggested message too, on a computer and on a phone. The real page; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";

const skip = { ...noPw, timeout: 120000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const HI = [{ type: "user", text: "Hi", at: T }, { type: "done", text: "Hello", at: T + 9 }], WORDS = "Please look at the cart total again, because with a discount and a gift card together it takes the discount off twice. ".repeat(3).trim();
const PIC = { name: "photo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
const open = async (who, o = {}, ev = HI) => { const c = await openChat(await browser(), who, ev, { ...o, site: o.phone ? {} : { width: 1280, height: 800, touch: false, ua: undefined, ...o.site } }); c.p.setDefaultTimeout(8000); return c; };
/** Every part of the box, from the box's own corner (its width is its own), with its colours. */
const parts = (c) => c.p.evaluate((A) => { const f = document.querySelector(A + "#cdForm"), k = f.getBoundingClientRect(), one = (q) => { const e = f.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width ? { left: q === "#cdIn" || q === "#cdAttach" ? r.x - k.x : null, right: q === "#cdAttach" ? null : k.right - r.right, y: Math.round(r.y - k.y), h: Math.round(r.height), w: q === "#cdIn" ? null : r.width, bg: s.backgroundColor, ink: s.color } : null; };
  const s = getComputedStyle(f); return { box: [k.height, s.borderRadius, s.borderTopWidth, s.borderTopColor, s.backgroundColor, s.boxShadow, s.paddingTop, s.paddingLeft], font: ["fontSize", "lineHeight", "color"].map((n) => getComputedStyle(f.querySelector("#cdIn"))[n]), add: one("#cdAttach"), words: one("#cdIn"), mic: one(".cd-mic"), voice: one(".cd-vmode"), send: one(".cd-send:not(.cd-stop)"), stop: one(".cd-stop") }; }, c.A);

test("BP1 every part of it is where a Mate's is, light and dark: empty, working, long words, a picture", skip, async () => {
  for (const dark of [false, true]) for (const [name, o, go] of [["empty", {}, null], ["working", { running: true }, null], ["long", {}, (c) => c.p.fill(c.A + "#cdIn", WORDS)], ["picture", {}, async (c) => { await c.p.setInputFiles(c.A + "#cdFile", PIC); await c.p.waitForSelector(c.A + ".cd-boxatt .cd-pic"); }]]) {
    const got = []; for (const who of ["mate", "coder"]) { const c = await open(who, { ...o, site: { dark } }); if (go) { await go(c); await c.p.evaluate(() => document.activeElement.blur()); } await c.p.waitForTimeout(500); got.push(await parts(c)); await c.end(); }
    const [m, c] = got; if (name === "long") for (const x of got) { assert.ok(x.box[0] > 70, "it grew"); delete x.box[0]; for (const k of ["add", "words", "mic", "send"]) { x[k].y = null; if (k === "words") x[k].h = null; } } // (Coder's is wider: its words take fewer lines)
    assert.deepEqual(c, m, name + (dark ? " dark" : "")); if (name === "empty") assert.deepEqual([c.box[0], !!c.voice, c.send], [50, true, null]); if (name === "working") assert.deepEqual([c.box[0], c.voice, c.send, c.stop.bg], [50, null, null, dark ? "rgb(239, 239, 239)" : "rgb(30, 30, 30)"]); if (name === "picture" || name === "long") assert.ok(c.send && !c.voice);
  }
});
test("BP2 as wide as the messages; the running line over it and its row under it stay", skip, async () => {
  const c = await open("coder"), k = await c.box("#cdForm"), t = await c.box(".cd-thread"), r = await c.box(".cd-picks"); assert.deepEqual([k.x, k.w], [t.x, t.w]); assert.ok(r.y >= k.bottom);
  for (const q of ["#cdModelEff", "#cdPlanSw", "#cdCtxChip", ".cd-ghline"]) assert.equal(await c.p.locator("#gfApp .cd-picks " + q).count(), 1, q); assert.equal(await c.p.locator("#gfApp .cb-open").count(), 0, "a phone's button isn't here"); await c.end();
});
test("BP3 its words: Ask Coder, also while it works; what says something real stays", skip, async () => {
  const say = (c) => c.p.getAttribute("#gfApp #cdIn", "placeholder"), perm = [...HI, { type: "user", text: "Clean up", at: T + 20 }, { type: "bash", id: "x1", command: "rm -r old", at: T + 21 }, { type: "permission", pid: "pp", id: "x1", at: T + 22, tool: "bash", command: "rm -r old" }];
  for (const phone of [false, true]) { let c = await open("coder", { phone }); assert.equal(await say(c), "Ask Coder"); await c.end(); c = await open("coder", { phone, running: true }); assert.equal(await say(c), "Ask Coder"); await c.end();
    c = await open("coder", { phone, project: { parked: { pid: "pp" } } }, perm); assert.equal(await say(c), "Tell Coder what to do instead"); await c.end(); }
});
test("BP4 a suggested message: gray and one line with … in the closed box; Tab takes it and the box shows all of it; typed over, then empty, Ask Coder", skip, async () => {
  const LONG = "Now run the tests for the cart, fix whatever still fails, then check the receipt page with a discount and a gift card together, and write down what changed for the team before the release", ev = [...HI, { type: "suggest", text: LONG, at: T + 20 }];
  for (const phone of [false, true]) {
    const c = await open("coder", { phone }, ev), p = c.p, IN = "#gfApp #cdIn"; const k = await c.p.$eval(IN, (e) => { const s = getComputedStyle(e), q = getComputedStyle(e, "::placeholder"); return [e.placeholder, e.dataset.suggest, s.whiteSpace, s.textOverflow, q.whiteSpace, q.color]; });
    assert.deepEqual(k.slice(0, 2), [LONG, LONG]); assert.deepEqual(k.slice(2, 5), ["nowrap", "ellipsis", "nowrap"]); assert.equal((await c.box("#cdForm")).h, 50, "one line");
    await p.focus(IN); await p.waitForTimeout(300); await p.keyboard.press("Tab"); await p.waitForTimeout(300); assert.equal(await p.inputValue(IN), LONG); assert.equal(await p.$eval(IN, (e) => e.scrollHeight <= e.clientHeight && e.clientHeight > 60 && getComputedStyle(e).whiteSpace !== "nowrap"), true, "all of it shows"); assert.equal(await p.isVisible("#gfApp .cd-send"), true, "it can be sent");
    await p.fill(IN, ""); assert.equal(await p.getAttribute(IN, "placeholder"), "Ask Coder"); await c.end();
    const d = await open("coder", { phone }, ev); await d.p.focus(IN); await d.p.keyboard.type("No"); await d.p.fill(IN, ""); assert.equal(await d.p.getAttribute(IN, "placeholder"), "Ask Coder"); assert.equal(await d.p.locator("#gfApp #cdIn[data-suggest]").count(), 0); await d.end();
  }
});
test("BP5 the @ word's ground is behind its letters, ! is in its own letters, / opens over the box; a Mate's box stays as it is with an @", skip, async () => {
  const c = await open("coder"), p = c.p; await p.fill("#cdIn", "Fix the @README.md title"); await p.waitForTimeout(300);
  const g = await p.evaluate(() => { const a = document.querySelector("#gfApp #cdIn"), h = document.querySelector("#gfApp .cd-in-hl:not(.cd-in-ut)"), s = getComputedStyle(a), z = getComputedStyle(h), r = a.getBoundingClientRect(), q = h.getBoundingClientRect(); return [h.querySelector("mark").textContent, s.font === z.font, s.padding === z.padding, r.x - q.x, r.y - q.y]; }); assert.deepEqual(g, ["@README.md", true, true, 0, 0]);
  await p.fill("#cdIn", "! npm test"); assert.match(await c.css("#cdIn", "fontFamily"), /Mono/); assert.equal((await c.box("#cdForm")).h, 50); assert.equal(await p.isVisible("#gfApp .cd-shellhint"), true);
  await p.fill("#cdIn", ""); await p.keyboard.type("/"); await p.waitForSelector("#gfApp .cd-slash"); assert.ok((await c.box(".cd-slash")).bottom <= (await c.box("#cdForm")).y); await c.end();
  const m = await open("mate"); await m.p.fill(m.A + "#cdIn", "Write to @ana about it"); await m.p.waitForTimeout(200); assert.equal((await m.box("#cdForm")).h, 50); await m.end();
});
test("BP6 a narrow window and a pane open: one line, nothing runs out; a queued message shows over it", skip, async () => {
  const c = await open("coder", { site: { width: 1000 }, running: true, queue: [{ qid: "q1", text: "And a contact page", at: T }] }); assert.equal(await c.p.locator("#gfApp .cd-queued").count(), 1); await c.p.click('#gfApp .cd-head [aria-label="Files"]'); await c.p.waitForSelector("#cfPane"); await c.p.waitForTimeout(500);
  const k = await c.box("#cdForm"), i = await c.box("#cdIn"), s = await c.box(".cd-stop"), pane = await c.p.$eval("#cfPane", (e) => e.getBoundingClientRect().left); assert.equal(k.h, 50); assert.ok(i.w > 60 && s.right < k.right && k.right <= pane, JSON.stringify([k, i, s, pane]));
  await c.p.fill("#cdIn", "Then this"); assert.equal(await c.p.isVisible("#gfApp .cd-queue-send"), true); assert.equal(await c.p.isVisible("#cdStop"), false); assert.match(await c.p.getAttribute("#gfApp .cd-queue-send", "data-tip"), /^Queue it/); await c.end();
});

test("BP7 \"0 running tasks\" starts where the box's words do, and on a computer the bubble's: wide, narrow, long words, a phone at rest and while you write", skip, async () => {
  const at = (c) => c.p.evaluate(() => { const x = (q) => { const r = document.createRange(); r.selectNodeContents(document.querySelector("#gfApp " + q)); return r.getClientRects()[0].left; }, t = document.querySelector("#gfApp #cdIn"); return { task: x(".cd-bglink"), said: x(".cd-ai p"), words: t.getBoundingClientRect().left + parseFloat(getComputedStyle(t).paddingLeft) }; });
  const near = (a, b, k) => assert.ok(Math.abs(a - b) <= 1, k + ": " + a + " " + b);
  for (const width of [1440, 800]) {
    const c = await open("coder", { site: { width } }); let r = await at(c); near(r.task, r.words, width); near(r.task, r.said, width + " bubble");
    await c.p.fill("#gfApp #cdIn", WORDS); await c.p.waitForTimeout(200); r = await at(c); near(r.task, r.words, width + " long"); await c.end();
  }
  const c = await open("coder", { phone: true }); let r = await at(c); near(r.task, r.words, "phone");
  await c.p.locator("#gfApp #cdIn").click(); await c.p.waitForSelector("#gfApp #cdForm.is-wide"); await c.p.waitForTimeout(250); r = await at(c); near(r.task, r.words, "phone, two rows"); await c.end();
});

test("BP8 the list of the files it changed starts where the bubble's words do, and ends inside the messages", skip, async () => {
  const ev = [{ type: "user", text: "Make it", at: T }, { type: "bash", id: "w", tool: "write", verb: "Wrote", command: "shop.html", at: T + 1 }, { type: "result", id: "w", code: 0, output: "Wrote", change: { kind: "create", add: 1, del: 0, lines: ["+<h1>Shop</h1>"] }, at: T + 2 }, { type: "done", text: "Done.", at: T + 9 }];
  for (const o of [{}, { phone: true }]) {
    const c = await open("coder", o, ev), r = await c.p.evaluate(() => { const x = (q) => { const g = document.createRange(); g.selectNodeContents(document.querySelector("#gfApp " + q)); return g.getClientRects()[0].left; }; return { head: x(".cd-sf-fhead span"), said: x(".cl-say p"), end: document.querySelector("#gfApp .cd-sf-files").getBoundingClientRect().right, wide: document.querySelector("#gfApp .cd-thread").getBoundingClientRect().right }; });
    assert.ok(Math.abs(r.head - r.said) <= 1, r.head + " " + r.said); assert.ok(r.end <= r.wide + 1, r.end + " " + r.wide); await c.end();
  }
});
