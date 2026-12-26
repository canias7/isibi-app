// A VOICE CHAT'S LAST WORDS (2026-12-25; public/mate-voice.js), in a real browser with a stand-in for the voice and the microphone: ended
// with no connection, ended while words are on their way, and more words than one request takes. No network, no model, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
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
  await p.waitForSelector("#gfGloopyApp.gls #cdForm"); await p.$eval('[data-gl="' + IN + '"]', (e) => e.click()); await p.waitForFunction((id) => sessionStorage.getItem("gf_gloopy_last") === id && (document.querySelector("#gfGloopyApp").classList.contains("gls-home") || document.querySelector(".gls-me b, #gfGloopyApp .cd-head .ph-who b")?.textContent === "Inbox"), IN); // (nothing said yet: the opening screen, without a name)
  if (o.before) await o.before(p, s);
  const v = (f, a) => p.evaluate(f, a), word = (w) => p.waitForFunction((t) => (document.querySelector(".mv-st") || {}).textContent === t, w), sent = (t) => v((k) => window.__v.sent.filter((m) => m.type === k), t);
  const talk = async () => { await p.click("#gfGloopyApp #cdVoiceMode"); await word("Listening"); }, until = async (f, what) => { for (let i = 0; i < 200; i++) { if (await f()) return; await p.waitForTimeout(50); } assert.fail(what); };
  return { ...x, g, s, v, word, sent, talk, until, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}

/** The voice route of the page as this test wants it: `how(body)` → { status, body }, "cut", or nothing (answered as usual). */
const answers = (p, how) => p.route("**/api/coder/projects/*/voice", async (r) => { const a = r.request().method() === "POST" ? await how(r.request().postDataJSON(), r.request().url()) : null; if (a === "cut") return r.abort("connectionreset"); if (a) return r.fulfill({ status: a.status, contentType: "application/json", body: JSON.stringify(a.body || {}) }); return r.fallback(); });

test("VL1 ended with no connection: its last words are kept and reach the chat once it is back, in the Mate's own chat, each once", { skip }, async () => {
  const { p, s, v, word, talk, until, end } = await open({ times: { later: 300 } }); let cut = true, tried = 0, where = ""; await answers(p, (_b, u) => { where = u; if (cut) { tried++; return "cut"; } return null; }); await talk();
  await v(() => { window.__v.say("Remember the blue door"); window.__v.reply("I will.", { ms: 200 }); }); await word("Talking"); await word("Listening"); await p.click('[data-mv="end"]'); await p.waitForSelector(".mv", { state: "detached" }); await until(() => tried >= 4, "tried"); assert.equal(s.lines.length, 0);
  // Another Mate is opened meanwhile.
  await p.$eval('[data-gl="gloopy-chat-money0000001"]', (e) => e.click()); await p.waitForFunction(() => sessionStorage.getItem("gf_gloopy_last") === "gloopy-chat-money0000001" && (document.querySelector("#gfGloopyApp").classList.contains("gls-home") || document.querySelector(".gls-me b")?.textContent === "Money")); cut = false; await until(() => s.lines.length === 2, "kept in the end");
  assert.deepEqual(s.lines.map((l) => l.text), ["Remember the blue door", "I will."]); assert.ok(where.includes(IN), "in the chat it was said in"); await p.waitForTimeout(1000); assert.equal(s.lines.length, 2, "once");
  await end();
});
test("VL2 ended while words are on their way: the ones said since go too, and nothing breaks on the page", { skip }, async () => {
  const { p, s, v, word, talk, until, end } = await open({ times: { later: 300 } }); let open1; const gate = new Promise((ok) => { open1 = ok; }); let n = 0; await answers(p, async () => { if (++n === 1) await gate; return null; }); await talk();
  await v(() => { window.__v.say("One"); window.__v.reply("First.", { ms: 100 }); }); await until(() => n === 1, "the first is on its way"); await v(() => { window.__v.say("Two"); window.__v.reply("Second.", { ms: 100 }); }); await word("Talking"); await word("Listening");
  await p.click('[data-mv="end"]'); await p.waitForSelector(".mv", { state: "detached" }); open1(); await until(() => s.lines.length === 4, "all four"); assert.deepEqual(s.lines.map((l) => l.text), ["One", "First.", "Two", "Second."]); assert.equal(s.ops.at(-1).op, "end"); await end();
});
test("VL3 more was said than one request takes: every word goes, in order; a Mate deleted meanwhile is not asked for ever", { skip }, async () => {
  const { p, s, v, talk, until, end } = await open({ times: { later: 100 } }); let cut = true, n = 0; await answers(p, () => { n++; return cut ? "cut" : null; }); await talk();
  await v(async () => { for (let i = 0; i < 45; i++) { window.__v.say("Word " + i); window.__v.reply("Yes " + i + ".", { ms: 20 }); await new Promise((ok) => setTimeout(ok, 60)); } }); await p.waitForTimeout(500); cut = false; await p.click('[data-mv="end"]'); await until(() => s.lines.length === 90, "all: " + s.lines.length);
  assert.deepEqual(s.lines.filter((l) => l.who === "you").map((l) => l.text), Array.from({ length: 45 }, (_, i) => "Word " + i)); await end();
  const y = await open({ times: { later: 100 } }); let m = 0; await answers(y.p, () => { m++; return { status: 404, body: { error: "That Mate was deleted." } }; }); await y.talk(); await y.v(() => { window.__v.say("Hello"); window.__v.reply("Hi.", { ms: 50 }); }); await y.word("Talking"); await y.word("Listening"); await y.p.click('[data-mv="end"]'); await y.until(() => y.s.ops.at(-1).op === "end" && m > 0, "ended"); let same = 0, at = m; for (let i = 0; i < 80 && same < 20; i++) { await y.p.waitForTimeout(150); same = m === at ? same + 1 : 0; at = m; } assert.equal(same, 20, "given up"); await y.end();
});
test("VL4 somebody else signs in on this page before the last words went: they never go into that person's chat", { skip }, async () => {
  const { p, s, v, word, talk, until, end } = await open({ times: { later: 100 }, before: (p) => p.evaluate(() => { window.__who = "u1"; window.Auth.userId = () => window.__who; }) }); let cut = true, n = 0; await answers(p, () => { n++; return cut ? "cut" : null; }); await talk();
  await v(() => { window.__v.say("A secret of mine"); window.__v.reply("Kept.", { ms: 100 }); }); await word("Talking"); await word("Listening"); await until(() => n > 0, "tried"); await p.click('[data-mv="end"]'); await v(() => { window.__who = "u2"; }); await p.waitForTimeout(300); cut = false; const at = n; await p.waitForTimeout(6000);
  assert.equal(n, at, "not asked again"); assert.equal(s.lines.length, 0); await end();
});
