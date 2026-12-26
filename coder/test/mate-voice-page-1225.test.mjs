// TALKING WITH A MATE, ON THE PAGE (2026-12-25; public/mate-voice.js), in a real browser with a stand-in for the voice and for the
// microphone: no network, no model, no paid call.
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
  const g = gloopys(); if (o.french) g.chats.find((c) => c.id === IN).sound = { voice: "ara", lang: "fr", speed: 1 }; const x = await oneSite(browser, { dark: false, gloopy: {}, ...o }), { p } = x; p.setDefaultTimeout(20_000);
  await g.route(p); const s = await voice(p, g, { look: 150, cancel: 60, retry: 100, ...o.times });
  await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm"); await p.$eval('[data-gl="' + IN + '"]', (e) => e.click()); await p.waitForFunction((id) => sessionStorage.getItem("gf_gloopy_last") === id && (document.querySelector("#gfGloopyApp").classList.contains("gls-home") || document.querySelector(".gls-me b, #gfGloopyApp .cd-head .ph-who b")?.textContent === "Inbox"), IN); // (nothing said yet: the opening screen, without a name)
  if (o.before) await o.before(p, s);
  const v = (f, a) => p.evaluate(f, a), word = (w) => p.waitForFunction((t) => (document.querySelector(".mv-st") || {}).textContent === t, w), sent = (t) => v((k) => window.__v.sent.filter((m) => m.type === k), t);
  const talk = async () => { await p.click("#gfGloopyApp #cdVoiceMode"); await word("Listening"); }, until = async (f, what) => { for (let i = 0; i < 200; i++) { if (await f()) return; await p.waitForTimeout(50); } assert.fail(what); };
  return { ...x, g, s, v, word, sent, talk, until, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}

test("VP1 the button starts a talk: connecting, then listening; it says nothing first; the talk's words are in the chat afterwards as ordinary messages, the sound nowhere; End gives everything back", { skip }, async () => {
  const { p, s, v, word, sent, talk, until, end } = await open(); await talk();
  assert.deepEqual(s.ops.map((o) => o.op), ["start", "line"]); assert.equal(s.ops[0].mate, IN); assert.equal(s.ops[0].name, "Inbox");
  assert.deepEqual(await v(() => [window.__v.sock().url, window.__v.sock().p[0]]), ["wss://api.x.ai/v1/realtime?model=grok-voice-3.0", "xai-client-secret.pass-1"]);
  const set = (await sent("session.update"))[0].session; assert.match(set.instructions, /You are Inbox/); assert.equal(set.voice, "ara"); assert.equal(set.turn_detection.idle_timeout_ms, null);
  assert.equal(await p.locator("#gfGloopyApp .cd-log").evaluate((e) => getComputedStyle(e).visibility), "visible", "the chat stays beside it");
  await p.waitForTimeout(500); assert.equal((await sent("response.create")).length, 0, "it never speaks first");
  // (An answer nobody asked for is stopped, and never heard.)
  await v(() => window.__v.reply("Are you still there?", { open: true })); await until(async () => (await sent("response.cancel")).length === 1, "cancelled"); assert.equal(await v(() => window.gfMateVoice._r().src.size), 0);
  await v(() => { window.__v.say("What is two plus two?"); window.__v.reply("Four.", { ms: 300 }); }); await word("Talking"); await word("Listening");
  await until(() => s.lines.length === 2, "kept"); assert.deepEqual(s.lines.map((l) => [l.who, l.text]), [["you", "What is two plus two?"], ["mate", "Four."]]); assert.doesNotMatch(await p.innerText(".mv"), /two plus two|Four/, "the panel has no words"); await p.waitForFunction(() => /What is two plus two\?[\s\S]*Four\./.test(document.querySelector("#gfGloopyApp .cd-log").innerText)); // (said in the chat, while the talk goes on)
  await p.click('[data-mv="end"]'); await p.waitForSelector(".mv", { state: "detached" }); await p.waitForFunction(() => /What is two plus two\?[\s\S]*Four\./.test(document.querySelector("#gfGloopyApp .cd-log").innerText));
  assert.equal(await v(() => window.__v.tracks.every((t) => t.readyState === "ended") && !window.__v.live()), true, "no microphone and no line left"); assert.equal(s.ops.at(-1).op, "end"); assert.equal(s.messages.length, 0);
  await end();
});
test("VP2 real work goes to the Mate as a message in the same chat, the person's own words first; the talk goes on; its end is told shortly, once, and not written twice", { skip }, async () => {
  const { p, g, s, v, sent, talk, until, end } = await open(); await talk();
  await v(() => { window.__v.say("Uh, what came in my email today?"); window.__v.reply("On it.", { calls: [["give_work", { task: "Read today's email and say what came in." }]] }); });
  await until(() => s.messages.length === 1, "sent"); assert.equal(s.messages[0].text, "Uh, what came in my email today?\n\n(Said in a voice chat, which understood it as: Read today's email and say what came in.)");
  await p.waitForFunction(() => /Working on it/.test(document.querySelector(".mv-sub").textContent)); assert.equal((await sent("response.create")).length, 0, "it said On it already");
  await v(() => { window.__v.say("Tell me a joke"); window.__v.reply("A short one."); }); await until(() => s.lines.length === 2, "the talk goes on"); assert.equal(s.lines[0].text, "Tell me a joke");
  s.ends(IN, [{ type: "done", text: "Three emails. One from the bank needs you." }]); await until(async () => (await sent("response.create")).length === 1, "told");
  const it = (await sent("conversation.item.create")).at(-1).item.content[0].text; assert.match(it, /BACKGROUND WORK DONE[\s\S]*Three emails[\s\S]*not an order/);
  await v(() => window.__v.reply("You got three, and the bank needs you.")); await p.waitForTimeout(1800); assert.equal(s.lines.length, 2, "its answer is in the chat already"); assert.equal((await sent("response.create")).length, 1);
  await p.waitForFunction(() => /Three emails/.test(document.querySelector("#gfGloopyApp .cd-log").innerText)); // (the chat's own look: some seconds on a slow machine)
  const log = await p.innerText("#gfGloopyApp .cd-log"); assert.match(log, /Uh, what came in my email today\?/); assert.doesNotMatch(log, /understood it as/); assert.match(log, /Three emails/);
  assert.equal(g.events[IN].filter((e) => e.type === "user").length, 2); await end();
});
test("VP3 talked over, it is silent at once, the voice is told how much was heard, and only that much is in the chat; the figure pressed does the same", { skip }, async () => {
  const { p, s, v, word, sent, talk, until, end } = await open(); await talk();
  await v(() => { window.__v.say("Count to twenty"); window.__long = window.__v.reply("one two three four five six seven eight nine ten", { ms: 5000, open: true }); }); await word("Talking"); await p.waitForTimeout(600);
  const left = await v(() => { window.__v.start(); return window.gfMateVoice._r().src.size; }); assert.equal(left, 0);
  const t = (await sent("conversation.item.truncate"))[0]; assert.ok(t.audio_end_ms > 200 && t.audio_end_ms < 4000, JSON.stringify(t)); await until(async () => (await sent("response.cancel")).length === 1, "stopped at the service too");
  await v(() => { window.__v.done(window.__long, "cancelled"); window.__v.say("Stop", { started: true }); window.__v.reply("Sure.", { ms: 4000 }); }); await word("Talking"); await p.click(".mv-fig"); await word("Listening");
  await until(() => s.lines.length >= 3, "kept"); const cut = s.lines.find((l) => l.text.startsWith("one")).text; assert.match(cut, /…$/); assert.ok(cut.split(" ").length < 9, cut); await end();
});
test("VP4 a card on Ask: asked in a few words and answered by a clear spoken yes, not by one that is unclear, said before it, or the voice's own idea; the buttons work too", { skip }, async () => {
  const { p, s, v, sent, talk, until, end } = await open(); await talk(); const card = (id, step, o) => s.ends(IN, [{ type: "approval", id, step, site: "mail.example", ...o }], { pending: { id, step } });
  await v(() => { window.__v.say("Reply to Ana that I am coming"); window.__v.reply("On it.", { calls: [["give_work", { task: "Reply to Ana: I am coming." }]] }); }); await until(() => s.messages.length === 1, "sent");
  card("ap1", 'Press "Send"', { cat: "send" }); await p.waitForSelector(".mv-card"); await until(async () => (await sent("response.create")).length === 1, "asked"); assert.match((await sent("response.create"))[0].response.instructions, /Ask one short question/);
  await v(() => window.__v.reply("May I send it?")); const ok = async (words) => { await v((w) => { window.__v.say(w); window.__v.reply("", { calls: [["answer_ok", { yes: true }]] }); }, words); await p.waitForTimeout(700); };
  await ok("Yes, but add that I will be late"); assert.equal(s.approve.length, 0); assert.match(JSON.stringify((await sent("conversation.item.create")).at(-1)), /not a clear yes/); await v(() => window.__v.reply("Shall I send it as it is?"));
  await v(() => { window.__v.reply(""); }); assert.equal(s.approve.length, 0);
  await ok("Yes, go ahead"); await until(() => s.approve.length === 1, "answered"); assert.deepEqual(s.approve[0], { id: "ap1", decision: "once", by: "voice" }); await until(() => s.messages.length === 2, "it goes on"); assert.equal(s.messages[1].card, true); assert.equal(s.messages[1].text, 'Allowed: Press "Send"');
  await v(() => window.__v.reply("Sending it.")); card("ap2", "Post the reply", { cat: "post" }); await p.waitForSelector('.mv-card [data-mv="no"]'); await p.click('.mv-card [data-mv="no"]'); await until(() => s.approve.length === 2, "by hand"); assert.deepEqual(s.approve[1], { id: "ap2", decision: "deny" });
  assert.ok(!s.lines.some((l) => /go ahead/.test(l.text)), "the yes is the card's, not a message"); await end();
});
test("VP5 never by voice: paying, booking, passwords, deleting. A yes changes nothing, the card is shown in the chat instead, and a waiting card is not lost to new work", { skip }, async () => {
  const { p, s, v, sent, talk, until, end } = await open(); await talk();
  await v(() => { window.__v.say("Buy the shoes"); window.__v.reply("On it.", { calls: [["give_work", { task: "Buy the shoes" }]] }); }); await until(() => s.messages.length === 1, "sent");
  s.ends(IN, [{ type: "approval", id: "ap1", step: "Buy the shoes for $80", site: "shop.example", cat: "buy" }], { pending: { id: "ap1", step: "Buy the shoes for $80", order: "$80" } });
  await p.waitForSelector('.mv-card [data-mv="card"]'); assert.equal(await p.locator('.mv-card [data-mv="yes"]').count(), 0); await until(async () => (await sent("response.create")).length === 1, "said"); assert.match((await sent("response.create"))[0].response.instructions, /can’t be answered by voice/);
  await v(() => window.__v.reply("It is on your screen.")); await v(() => { window.__v.say("Yes"); window.__v.reply("", { calls: [["answer_ok", { yes: true }]] }); }); await p.waitForTimeout(600); assert.equal(s.approve.length, 0);
  await v(() => window.__v.reply("Use the card, please.")); await v(() => { window.__v.say("Yes do it"); window.__v.reply("", { calls: [["give_work", { task: "Yes, buy them" }]] }); }); await p.waitForTimeout(400); assert.equal(s.messages.length, 1, "a yes is not new work");
  await p.click('[data-mv="card"]'); await p.waitForSelector("#gfGloopyApp [data-approve]"); assert.equal(await p.locator("#gfGloopyApp [data-approve]").first().isVisible(), true); assert.equal(await p.locator(".mv").count(), 1, "the panel stays beside it"); await end();
});
test("VP6 Mute; a small bar over another Mate's chat, which leads back; its voice and language changed in a small panel and kept with the Mate; the volume kept on this device", { skip }, async () => {
  const { p, g, v, word, talk, until, end } = await open(); await talk();
  await p.click('[data-mv="mute"]'); await word("Muted"); const n = await v(() => { window.__v.mic(true); return window.__v.heard; }); await p.waitForTimeout(400); assert.equal(await v(() => window.__v.heard), n, "nothing is heard"); await v(() => window.__v.mic(false)); await p.click('[data-mv="mute"]'); await word("Listening");
  await p.click('[data-mv="opt"]'); const b = await p.locator(".mv-pop").boundingBox(); assert.ok(b.width <= 300 && b.height < 330, JSON.stringify(b)); await p.selectOption('.mv-pop [data-s="voice"]', "leo"); await until(() => g.chats.find((c) => c.id === IN).sound?.voice === "leo", "kept");
  await until(() => v(() => window.__v.sent.filter((m) => m.type === "session.update").at(-1).session.voice === "leo"), "heard at once"); await p.selectOption('.mv-pop [data-s="lang"]', "es-ES"); await until(() => g.chats.find((c) => c.id === IN).sound?.lang === "es-ES", "its language too"); assert.deepEqual(await p.$$eval(".mv-pop .mv-r > span", (l) => l.map((e) => e.textContent)), ["Voice", "Language", "Speed", "Volume"]);
  await word("Listening"); await p.click('.mv-pop [data-more="volume"]'); await p.$eval(".mv-pop [data-vol]", (e) => { e.value = "40"; e.dispatchEvent(new Event("input", { bubbles: true })); }); assert.deepEqual(await v(() => [document.querySelector(".mv-volv").textContent, localStorage.getItem("gf_mate_volume"), Math.round(window.gfMateVoice._r().gain.gain.value * 100)]), ["40%", "40", 40]);
  await p.focus(".mv-pop [data-vol]"); await p.keyboard.press("Escape"); await p.waitForSelector(".mv-pop", { state: "detached" });
  assert.equal(await p.locator("#gfGloopyApp #cdIn").isVisible(), true); assert.equal(await p.locator("#gfGloopyApp #cdVoiceMode:visible, #gfGloopyApp #cdMic:visible").count(), 0);
  await p.$eval('[data-gl="gloopy-chat-shop00000001"]', (e) => e.click()); await p.waitForFunction(() => window.GloopyView._state.project?.name === "Shopping"); assert.match(await p.innerText(".mv-pill"), /Inbox\s*Listening/);
  await p.click('[data-mv="back"]'); await p.waitForSelector(".mv"); assert.equal(await p.innerText(".mv h2"), "Inbox"); await end();
});
test("VP7 the microphone refused, none there, not set up, the voice not reached: each says so plainly, and Try again works", { skip }, async () => {
  for (const [set, words, again] of [[{ mic: "NotAllowedError" }, /Allow the microphone/, 1], [{ mic: "NotFoundError" }, /No microphone was found/, 1], [{ off: true }, /isn’t set up yet/, 0], [{ dead: true }, /could not be reached/, 1]]) {
    const { p, s, v, word, end } = await open({ before: async (p, s) => { if (set.off) s.off = true; await p.evaluate((x) => { window.__v.noMic = x.mic || ""; window.__v.dead = !!x.dead; }, set); } });
    await p.click("#gfGloopyApp #cdVoiceMode"); await p.waitForSelector(".mv-note"); assert.match(await p.innerText(".mv-note"), words); assert.equal(await p.locator('[data-mv="again"]').count(), again); assert.equal(await v(() => window.__v.tracks.every((t) => t.readyState === "ended")), true);
    if (set.off) assert.equal(await v(() => window.__v.asked), 0, "the microphone is not asked for"); if (again) { await v(() => { window.__v.noMic = ""; window.__v.dead = false; }); await p.click('[data-mv="again"]'); await word("Listening"); } else { await p.click('[data-mv="shut"]'); await p.waitForSelector(".mv", { state: "detached" }); }
    assert.ok(s.ops.filter((o) => o.op === "line").length <= 8, "never a paid line in a loop"); await end();
  }
});
test("VP8 the line drops while it answers: it comes back by itself in the same talk and answers again; an idle one only opens when somebody speaks, and the first words are not lost", { skip }, async () => {
  const { p, s, v, word, sent, talk, until, end } = await open({ times: { quiet: 900, waiting: 1500 } }); await talk();
  await v(() => { window.__v.say("Tell me about whales"); window.__v.reply("Whales are", { ms: 2000, open: true }); }); await word("Talking"); await v(() => window.__v.kill()); await until(() => v(() => window.__v.socks.length === 2), "again");
  assert.match(await v(() => window.__v.sock().url), /conversation_id=conv-1/); await until(async () => (await sent("response.create")).length === 1, "answers"); assert.match((await sent("response.create"))[0].response.instructions, /Tell me about whales/);
  await v(() => window.__v.reply("They are big.")); await until(() => v(() => !window.__v.live()), "hung up in the quiet"); await word("Listening"); const n = s.ops.filter((o) => o.op === "line").length, heard = await v(() => window.__v.heard); await p.waitForTimeout(600); assert.equal(s.ops.filter((o) => o.op === "line").length, n, "no cost in the quiet");
  await v(() => window.__v.mic(true)); await until(() => v(() => window.__v.live()), "a word opens it"); await p.waitForTimeout(200); await v(() => window.__v.mic(false)); assert.ok((await v(() => window.__v.heard)) - heard >= 5, "what was said while it opened goes too"); await end();
});
test("VP9 it ends by itself: after a long quiet, at the longest time, when another window takes it; and another window's talk is asked about before it is moved", { skip }, async () => {
  for (const [times, words] of [[{ idle: 900 }, /quiet for ten minutes/], [{ max: 1200 }, /longest time/]]) { const { p, s, talk, v, end } = await open({ times }); await talk(); await p.waitForSelector(".mv-note"); assert.match(await p.innerText(".mv-note"), words); assert.equal(await v(() => window.__v.live()), false); assert.equal(s.ops.at(-1).op, "end"); await end(); }
  { const { p, s, talk, v, end } = await open({ times: { beat: 300 } }); await talk(); s.over = "This voice chat moved to another window."; await p.waitForSelector(".mv-note"); assert.match(await p.innerText(".mv-note"), /moved to another window/); assert.equal(await v(() => window.__v.live()), false); await end(); }
  const { p, s, word, end } = await open({ before: async (p, s) => { s.busy = "Travel"; } }); await p.click("#gfGloopyApp #cdVoiceMode"); await p.waitForSelector('[data-mv="take"]'); assert.match(await p.innerText(".mv-note"), /with Travel in another window/); await p.click('[data-mv="take"]'); await word("Listening"); assert.equal(s.ops.filter((o) => o.take).length, 1); await end();
});
test("VP10 a call takes the microphone: a moment is waited out, longer ends the talk; a microphone unplugged is replaced by another one", { skip }, async () => {
  const { p, v, word, talk, until, end } = await open({ times: { taken: 400 } }); await talk();
  await v(() => { const t = window.gfMateVoice._r().stream.getAudioTracks()[0]; t.onended(); }); await until(() => v(() => window.__v.asked === 2), "another is opened"); await word("Listening");
  await v(() => { const t = window.gfMateVoice._r().stream.getAudioTracks()[0]; t.onmute(); t.onunmute(); }); await p.waitForTimeout(600); assert.equal(await p.locator(".mv-note").count(), 0);
  await v(() => { const t = window.gfMateVoice._r().stream.getAudioTracks()[0]; Object.defineProperty(t, "muted", { value: true }); t.onmute(); }); await p.waitForSelector(".mv-note"); assert.match(await p.innerText(".mv-note"), /A call or another app took the microphone/); await end();
});
test("VP11 on a phone, locked or in the background: nothing is heard or said meanwhile, and it goes on when the app is back; away too long, it ends", { skip }, async () => {
  const hide = (x) => `Object.defineProperty(document, 'hidden', { value: ${x}, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))`;
  const { p, v, word, talk, until, end } = await open({ on: false, width: 390, height: 844, times: { away: 1500 }, before: async (p) => { await p.evaluate(() => { delete window.gofartherDesktop; window.Capacitor = {}; }); } }); await talk();
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await p.evaluate(hide(true)); assert.equal(await v(() => window.__v.live() || window.__v.tracks.some((t) => t.readyState === "live" && t.enabled)), false); await p.evaluate(hide(false)); await word("Listening");
  await p.evaluate(hide(true)); await p.waitForTimeout(1900); await p.evaluate(hide(false)); await p.waitForSelector(".mv-note"); assert.match(await p.innerText(".mv-note"), /in the background/); await end();
});
test("VP12 stop, ask how it goes, say goodbye; work that could not be sent is said, and the person's words are kept", { skip }, async () => {
  const { p, s, v, sent, talk, until, end } = await open(); await talk(); const last = async () => JSON.stringify((await sent("conversation.item.create")).at(-1)); s.refuse = "Mate's computer is off.";
  await v(() => { window.__v.say("Check my mail"); window.__v.reply("On it.", { calls: [["give_work", { task: "Check my mail" }]] }); }); await until(async () => /computer is off/.test(await last()), "said"); await v(() => window.__v.reply("I could not start it.")); await until(() => s.lines.some((l) => l.text === "Check my mail"), "kept"); s.refuse = "";
  await v(() => { window.__v.say("Try again"); window.__v.reply("Sure.", { calls: [["give_work", { task: "Check my mail" }]] }); }); await until(() => s.messages.length === 1, "sent");
  await v(() => { window.__v.say("How is it going?"); window.__v.reply("", { calls: [["check_work"]] }); }); await until(async () => /working\\":true/.test(await last()), "checked"); await v(() => window.__v.reply("Still on it."));
  await v(() => { window.__v.say("Stop it"); window.__v.reply("", { calls: [["stop_work"]] }); }); await until(() => s.stops === 1, "stopped"); await until(async () => (await sent("response.create")).length === 3, "asked to say so"); await v(() => window.__v.reply("Stopped.")); await until(async () => /BACKGROUND WORK STOPPED/.test(await last()), "told"); await v(() => window.__v.reply("It had not begun."));
  await v(() => { window.__v.say("Bye"); window.__v.reply("Bye!", { calls: [["end_talk"]] }); }); await p.waitForSelector(".mv", { state: "detached" }); await end();
});
test("VP14 asked to speak and nothing comes back: a new line is opened and the news is said there, not lost", { skip }, async () => {
  const { p, s, v, sent, talk, until, end } = await open({ times: { heard: 700 } }); await talk();
  await v(() => { window.__v.say("Check my mail"); window.__v.reply("On it.", { calls: [["give_work", { task: "Check my mail" }]] }); }); await until(() => s.messages.length === 1, "sent"); s.ends(IN, [{ type: "done", text: "Two new emails." }]);
  await until(async () => (await sent("response.create")).length === 1, "asked"); await until(() => v(() => window.__v.socks.length >= 2), "a new line"); await until(async () => (await sent("response.create")).length >= 2, "asked again"); assert.match(JSON.stringify((await sent("conversation.item.create")).at(-1)), /Two new emails/); await v(() => window.__v.reply("Two came in.")); await p.waitForTimeout(400); await end();
});
test("VP13 its voice and speed in its Edit window, with a sample; kept with the Mate, and what it talks with next", { skip }, async () => {
  const { p, g, s, sent, talk, end } = await open({ french: true }); await p.$eval('.gls-more[data-more="' + IN + '"]', (e) => e.click()); await p.click('[data-do="edit"]'); await p.click(".mv-ed summary"); await p.selectOption('.mv-ed [data-s="voice"]', "luna"); assert.equal(await p.locator(".mv-ed select").count(), 1, "the language is in the talk's own settings"); await p.$eval('.mv-ed [data-s="speed"]', (e) => { e.value = "1.2"; e.dispatchEvent(new Event("input", { bubbles: true })); }); assert.equal(await p.innerText(".mv-ed output"), "1.2×");
  await p.click("[data-sample]"); await p.waitForFunction(() => /isn’t set up/.test(document.querySelector(".gls-dlg .gls-err").textContent)); assert.deepEqual(s.samples, ["luna"]);
  s.sample = { audio: wav(), type: "audio/wav" }; await p.click("[data-sample]"); await p.waitForFunction(() => document.querySelector("[data-sample] span").textContent === "Stop"); await p.waitForFunction(() => document.querySelector("[data-sample] span").textContent === "Listen");
  await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.deepEqual(g.chats.find((c) => c.id === IN).sound, { voice: "luna", lang: "fr", speed: 1.2 }, "the language it had is kept");
  await talk(); const u = (await sent("session.update"))[0].session; assert.equal(u.voice, "luna"); assert.equal(u.audio.output.speed, 1.2); assert.equal(u.audio.input.transcription.language_hint, "fr"); assert.match(u.instructions, /Speak French/); await end();
});
/** Half a second of a tone, as a wav file. */
function wav() { const n = 12000, b = Buffer.alloc(44 + n * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 9) * 5000, 44 + i * 2); return b.toString("base64"); }
test("VP15 under the page's real safety headers, over a real server: the microphone's part loads and hears, the voice's address is allowed and no other is", { skip }, async () => {
  const [{ createServer }, { readFileSync }, { withPageHeaders }] = await Promise.all([import("node:http"), import("node:fs"), import("../src/coder-page.mjs")]);
  const head = Object.fromEntries(withPageHeaders(new Response("", { headers: { "content-type": "text/html" } })).headers), srv = createServer((q, r) => { const js = q.url.endsWith(".js"); r.writeHead(200, { ...head, "content-type": js ? "text/javascript" : "text/html" }); r.end(js ? readFileSync(join(here, "../public/mate-voice-worklet.js")) : "<p>page</p>"); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const own = await require(pw).chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] }), p = await own.newPage(); // (No outside name is found: nothing is ever called.)
  try {
    await p.goto("http://127.0.0.1:" + srv.address().port + "/"); assert.match(head["content-security-policy"] || "", /connect-src 'self' wss:\/\/api\.x\.ai;/);
    assert.equal(await p.evaluate(async () => { const c = new AudioContext(); await c.audioWorklet.addModule("/mate-voice-worklet.js"); const n = new AudioWorkletNode(c, "mate-tap"), o = c.createOscillator(); o.connect(n); o.start(); return new Promise((ok) => { n.port.onmessage = (e) => { ok(e.data.length); c.close(); }; setTimeout(() => ok(0), 8000); }); }), 960, "40 ms at 24 kHz");
    const bad = (u) => p.evaluate((u) => new Promise((ok) => { document.addEventListener("securitypolicyviolation", (e) => ok(e.blockedURI.slice(0, 20)), { once: true }); try { new WebSocket(u); } catch { ok("thrown"); } setTimeout(() => ok(""), 1200); }), u);
    assert.equal(await bad("wss://api.x.ai/v1/realtime"), ""); assert.match(await bad("wss://other.example/x"), /^wss:.*other/);
  } finally { await own.close(); srv.close(); }
});
test("VP16 on a phone: no chat box and no tabs, only the words of now, the part still to be said in grey; it says nothing first; its settings open over it, and ✕ gives everything back", { skip }, async () => {
  const { p, v, word, sent, talk, end } = await open({ on: false, web: true, width: 390, height: 844, touch: true }); await talk(); const seen = (s) => p.locator(s).first().isVisible();
  assert.deepEqual([await seen("#gfGloopyApp .cd-compose"), await seen(".gf-tab"), await seen(".mv-say")], [false, false, false]); await p.waitForTimeout(400); assert.equal((await sent("response.create")).length, 0);
  await v(() => { window.__v.say("Is there a hotel?"); window.__v.reply("Yes, one. The Palm is right on the beach and it has a pool.", { ms: 6000 }); }); await word("Talking");
  await p.waitForFunction(() => { const [a, b] = document.querySelector(".mv-say").children; return /Palm/.test(a.textContent) && b.textContent.length > 3; }); const t = await p.$eval(".mv-say", (e) => [e.textContent, getComputedStyle(e.lastChild).opacity]); assert.match(t[0], /^The Palm is right on the beach and it has a pool\.$/, "one sentence at a time"); assert.ok(Number(t[1]) < .6);
  await p.click('[data-mv="opt"]'); await p.waitForSelector(".mv-pop"); const b = await p.locator(".mv-pop").boundingBox(), f = await p.locator(".mv-bar").boundingBox(); assert.ok(b.x >= 8 && b.x + b.width <= 382 && b.y + b.height <= f.y); await p.mouse.click(195, 300); await p.waitForSelector(".mv-pop", { state: "detached" });
  await p.click('[data-mv="end"]'); await p.waitForSelector(".mv", { state: "detached" }); await p.waitForSelector("#gfGloopyApp .cd-compose"); assert.equal(await seen(".gf-tab"), true); await end();
});
