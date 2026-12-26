// DICTATION, WHEN THINGS GO WRONG (bug hunt, 2026-12-26; public/coder-voice.js and coder.js): a stand-in voice and microphone in a real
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
const BOX = "#gfGloopyApp #cdIn", ROW = "#gfGloopyApp #cdVoiceRow";
async function ready(o = {}) { const t = await open(), sent = []; await t.p.route("**/api/coder/transcribe**", (r) => { sent.push(r.request().url()); return r.fulfill({ status: o.status || 200, contentType: "application/json", body: JSON.stringify(o.body || { text: "check the readme please" }) }); }); await t.v((m) => { window.CoderVoice.save({ enabled: true, mode: m }); window.CoderVoice.setLive(false); }, o.mode || "hold"); await t.p.fill(BOX, ""); await t.p.focus(BOX); return { ...t, heard: sent, box: () => t.p.inputValue(BOX) }; }
const hold = async (t) => { for (let i = 0; i < 8; i++) { await t.p.keyboard.down(" "); await t.p.waitForTimeout(30); } };

test("H17-v1 the microphone unplugged while dictating: what was said until then is kept in the box, unsent, and it says why it stopped", { skip }, async () => {
  const t = await ready(); await t.p.click("#gfGloopyApp #cdMic"); await t.p.waitForSelector(ROW); await t.v(() => window.__v.mic(true)); await t.p.waitForTimeout(1500);
  await t.v(() => window.__v.tracks.at(-1).stop()); await t.p.waitForFunction((b) => /readme/.test(document.querySelector(b).value), BOX); assert.equal(await t.p.locator(ROW).count(), 0);
  assert.match(await t.p.innerText("#gfGloopyApp .cd-voiceline"), /microphone was disconnected/); assert.equal(t.heard.length, 1); assert.equal(t.s.messages.length, 0); await t.end();
});
test("H17-v2 Space held and another window comes to the front: the recording ends, and its words stay in the box", { skip }, async () => {
  const t = await ready(); await hold(t); await t.p.waitForSelector(ROW); await t.p.waitForTimeout(300); await t.v(() => window.__v.mic(true)); await t.p.waitForTimeout(1200); await t.v(() => window.dispatchEvent(new Event("blur")));
  await t.p.waitForFunction((b) => /readme/.test(document.querySelector(b).value), BOX); assert.equal(await t.v(() => window.__v.tracks.every((x) => x.readyState === "ended")), true, "no microphone left on"); assert.equal(t.s.messages.length, 0); await t.p.keyboard.up(" "); await t.end();
});
test("H17-v3 Space let go before the microphone opened: nothing was said, so nothing is said to be wrong", { skip }, async () => {
  const t = await ready(); await t.v(() => { const g = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async (o) => { await new Promise((ok) => setTimeout(ok, 500)); return g(o); }; });
  await hold(t); await t.p.waitForSelector(ROW); await t.p.keyboard.up(" "); await t.p.waitForSelector(ROW, { state: "detached" }); await t.p.waitForTimeout(700); assert.equal(await t.p.locator("#gfGloopyApp .cd-voiceline.is-err").count(), 0); assert.equal(t.heard.length, 0); assert.equal(await t.v(() => window.__v.tracks.every((x) => x.readyState === "ended")), true); await t.end();
});
test("H17-v4 every refusal is said in words and leaves the box as it was: no microphone, not allowed, too long, no words, the service down", { skip }, async () => {
  for (const [o, words] of [[{ status: 413, body: { error: "That recording is too long (10 minutes at most)." } }, /10 minutes at most/], [{ body: { text: "" } }, /No speech detected/], [{ status: 502, body: {} }, /Voice connection failed/]]) { const t = await ready(o); await t.p.fill(BOX, "Hello"); await t.p.click("#gfGloopyApp #cdMic"); await t.p.waitForSelector(ROW); await t.v(() => window.__v.mic(true)); await t.p.waitForTimeout(1200); await t.p.click("#gfGloopyApp #cdMic"); await t.p.waitForSelector("#gfGloopyApp .cd-voiceline.is-err"); assert.match(await t.p.innerText("#gfGloopyApp .cd-voiceline"), words); assert.equal(await t.box(), "Hello"); await t.end(); }
  for (const [n, words] of [["NotAllowedError", /denied/], ["NotFoundError", /none was found/], ["NotReadableError", /couldn’t open one/]]) { const t = await ready(); await t.v((x) => { window.__v.noMic = x; }, n); await t.p.click("#gfGloopyApp #cdMic"); await t.p.waitForSelector("#gfGloopyApp .cd-voiceline.is-err"); assert.match(await t.p.innerText("#gfGloopyApp .cd-voiceline"), words); await t.end(); }
});
