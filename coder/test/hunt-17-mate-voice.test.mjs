// TALKING WITH A MATE, WHEN THINGS GO WRONG (bug hunt, 2026-12-26; public/mate-voice.js): a stand-in voice and microphone in a real
// browser, no network, no model, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { voice } from "./fixtures/fake-voice.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
await import("../public/mate-voice-logic.js"); const L = globalThis.MateVoiceLogic;
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
test.after(async () => { if (browser) await browser.close(); });
const IN = "gloopy-chat-inbox0000001";
async function open(o = {}) {
  browser = browser || await require(pw).chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const g = gloopys(), x = await oneSite(browser, { dark: false, gloopy: {}, ...o }), { p } = x; p.setDefaultTimeout(20_000);
  await g.route(p); const s = await voice(p, g, { look: 150, cancel: 60, retry: 100, ...o.times });
  await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm"); await p.$eval('[data-gl="' + IN + '"]', (e) => e.click()); await p.waitForFunction((id) => sessionStorage.getItem("gf_gloopy_last") === id, IN);
  if (o.before) await o.before(p, s);
  const v = (f, a) => p.evaluate(f, a), word = (w) => p.waitForFunction((t) => (document.querySelector(".mv-st") || {}).textContent === t, w), sent = (t) => v((k) => window.__v.sent.filter((m) => m.type === k), t);
  const talk = async () => { await p.click("#gfGloopyApp #cdVoiceMode"); await word("Listening"); }, until = async (f, what) => { for (let i = 0; i < 200; i++) { if (await f()) return; await p.waitForTimeout(50); } assert.fail(what); };
  return { ...x, g, s, v, word, sent, talk, until, lines: () => s.ops.filter((q) => q.op === "line").length, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const PHONE = { on: false, width: 390, height: 844, before: async (p) => { await p.evaluate(() => { delete window.gofartherDesktop; window.Capacitor = {}; }); } };
const hide = (x) => `Object.defineProperty(document, 'hidden', { value: ${x}, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))`;
const net = (on) => `Object.defineProperty(navigator, 'onLine', { value: ${on}, configurable: true }); window.dispatchEvent(new Event('${on ? "online" : "offline"}'))`;
const work = async (t) => { await t.v(() => { window.__v.say("Check my mail"); window.__v.reply("On it.", { calls: [["give_work", { task: "Check my mail" }]] }); }); await t.until(() => t.s.messages.length === 1, "sent"); };
const news = async (t) => (await t.sent("conversation.item.create")).filter((m) => /Two new emails/.test(JSON.stringify(m))).length;

test("H17-1 offline while nobody talks: the note about it goes once the internet is back, without opening a line", { skip }, async () => {
  const t = await open(); await t.talk(); await t.v(net(false));
  assert.match(await t.p.innerText(".mv-sub"), /You’re offline/);
  await t.v(net(true)); await t.p.waitForTimeout(500);
  assert.equal((await t.p.innerText(".mv-sub")).trim(), ""); assert.equal(t.lines(), 1, "no line for nothing"); await t.end();
});
test("H17-2 a phone put away while it still connects: back in the app, it connects", { skip }, async () => {
  const t = await open(PHONE); await t.v(() => { window.__v.stuck = true; });
  await t.p.click("#gfGloopyApp #cdVoiceMode"); await t.until(() => t.v(() => window.__v.live()), "a line");
  await t.v(hide(true)); assert.equal(await t.v(() => window.__v.live()), false); await t.v(() => { window.__v.stuck = false; });
  await t.p.waitForTimeout(200); await t.v(hide(false)); await t.word("Listening"); await t.end();
});
test("H17-3 a phone put away while the pass is on its way: no line opens in the background", { skip }, async () => {
  let go = null; const t = await open(PHONE); await t.talk(); const n = await t.v(() => window.__v.socks.length);
  await t.p.route("**/api/coder/voice/mate", async (r) => { if (r.request().postDataJSON().op === "line") await new Promise((ok) => { go = ok; }); return r.fallback(); });
  await t.v(() => { window.__v.say("Hello"); window.__v.reply("", { open: true }); window.__v.kill(); }); await t.until(() => go, "asked for a pass");
  await t.v(hide(true)); go(); await t.p.waitForTimeout(500);
  assert.equal(await t.v(() => window.__v.socks.length), n, "nothing opened while away"); await t.p.unroute("**/api/coder/voice/mate");
  await t.v(hide(false)); await t.until(() => t.v(() => window.__v.live()), "opened when back"); await t.until(async () => (await t.sent("response.create")).length === 1, "and answered"); await t.end();
});
test("H17-4 news cut off by putting the phone away, or by another voice being picked, is told again", { skip }, async () => {
  { const t = await open(PHONE); await t.talk(); await work(t); t.s.ends(IN, [{ type: "done", text: "Two new emails." }]); await t.until(async () => (await news(t)) === 1, "told");
    await t.v(() => { window.__v.reply("Two new", { ms: 3000, open: true }); }); await t.v(hide(true)); await t.p.waitForTimeout(200); await t.v(hide(false)); await t.until(async () => (await news(t)) === 2, "told again"); await t.end(); }
  const t = await open(); await t.talk(); await work(t); t.s.ends(IN, [{ type: "done", text: "Two new emails." }]); await t.until(async () => (await news(t)) === 1, "told");
  await t.v(() => { window.__v.reply("Two new", { ms: 3000, open: true }); }); await t.p.click('[data-mv="opt"]'); await t.p.selectOption('.mv-pop [data-s="voice"]', "leo"); await t.until(async () => (await news(t)) === 2, "told again in the new voice"); await t.end();
});
test("H17-5 another speed or voice picked while an answer is made: the answer still comes", { skip }, async () => {
  const t = await open(); await t.talk(); await t.v(() => { window.__v.say("Tell me about whales"); window.__v.reply("", { open: true }); });
  await t.p.click('[data-mv="opt"]'); await t.p.selectOption('.mv-pop [data-s="voice"]', "leo");
  await t.until(async () => (await t.sent("response.create")).some((m) => /whales/.test(m.response.instructions)), "asked again"); await t.end();
});
test("H17-6 what was said can't be kept just now: it is tried again after a while, not several times a second; it is kept in the end", { skip }, async () => {
  const t = await open({ times: { again: 1500 } }); await t.talk(); let n = 0; const bad = (r) => { n++; return r.fulfill({ status: 503, contentType: "application/json", body: "{}" }); };
  await t.p.route("**/projects/*/voice", bad); await t.v(() => { window.__v.say("Hello there"); window.__v.reply("Hi."); });
  await t.until(() => n > 0, "tried"); await t.p.waitForTimeout(1200); assert.ok(n <= 2, "tried " + n + " times in about a second");
  await t.p.unroute("**/projects/*/voice", bad); await t.until(() => t.s.lines.length === 2, "kept"); await t.end();
});
test("H17-10 the line drops after the person's words and before the answer began: they are answered on the next one; words already answered are not", { skip }, async () => {
  const t = await open(); await t.talk(); await t.v(() => { window.__v.say("Where is the blue door?"); window.__v.kill(); });
  await t.until(async () => (await t.sent("response.create")).some((m) => /blue door/.test(m.response.instructions)), "answered after all");
  await t.v(() => window.__v.reply("At the back.")); await t.word("Listening"); const n = (await t.sent("response.create")).length;
  await t.v(() => { window.__v.start(); window.__v.kill(); }); await t.until(() => t.v(() => window.__v.live()), "back"); await t.p.waitForTimeout(300); assert.equal((await t.sent("response.create")).length, n, "not answered twice"); await t.end();
});
test("H17-7 a line that connects and drops, over and over: a few tries, then the talk ends with a reason", { skip }, async () => {
  const t = await open(); await t.talk(); await t.v(() => { window.__v.say("Hello"); window.__v.auto = () => window.__v.kill(); window.__v.kill(); });
  await t.p.waitForSelector(".mv-note", { timeout: 8000 }); assert.match(await t.p.innerText(".mv-note"), /connection was lost/); assert.ok(t.lines() <= 9, "lines: " + t.lines()); await t.end();
});
test("H17-8 a clear yes in two words of a language written without spaces is a yes; with a but or a no it is not", () => {
  for (const w of ["はい、お願いします", "네, 좋아요", "好的,可以", "是的。好", "はい", "네 네"]) assert.equal(L.yesNo(w), "yes", w);
  for (const w of ["はい、でも後で", "네, 하지만 나중에", "好的,但是等一下", "明日はい", "不,可以"]) assert.notEqual(L.yesNo(w), "yes", w);
});
test("H17-9 a dictation whose words take long doesn't hold the talk back", { skip }, async () => {
  const t = await open(); let asked = 0; await t.p.route("**/api/coder/transcribe**", () => { asked++; }); // (never answers)
  await t.p.click("#gfGloopyApp #cdMic"); await t.p.waitForSelector("#gfGloopyApp #cdVoiceRow"); await t.v(() => window.__v.mic(true)); await t.p.waitForTimeout(1300);
  await t.v(() => { window.gfMateVoice.start(window.GloopyView._state.project); }); await t.p.waitForFunction(() => (document.querySelector(".mv-st") || {}).textContent === "Listening", null, { timeout: 8000 }); assert.ok(asked > 0, "its words were on the way"); await t.end();
});
