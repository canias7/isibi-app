// ONE APP, TWO PLACES (2026-12-22; public/one-view.js, desktop/one-view.js): the page in the desktop app, in a real browser: the
// places' tabs, the sidebar under and around them, the Mates' empty side, the one Settings place, small windows, light and dark.
// And in a browser or an older desktop app: nothing of it.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
const site = async (o) => { browser = browser || await require(pw).chromium.launch(); return oneSite(browser, o); };
test.after(async () => { if (browser) await browser.close(); });

const box = (p, s) => p.$eval(s, (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; });
const meets = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
const sq = (id) => '.gf-place[data-place="' + id + '"]';
/** The buttons in `s` that something else covers. */
const covered = (p, s) => p.$$eval(s + " button", (bs) => bs.filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== "hidden").filter((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (y > innerHeight || y < 0) return false; const e = document.elementFromPoint(x, y); return !(e && b.contains(e)); }).map((b) => b.getAttribute("aria-label") || b.textContent));

test("O1 nothing overlaps at 1440x900, 1280x720, 1920x1080 and small: the squares, the sidebar, the chat, the box", { skip }, async () => {
  for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [1024, 640], [800, 600]]) for (const open of ["c1", "new"]) {
    const { p, ctx, errors } = await site({ width, height, open }), tag = width + "x" + height + " " + open;
    const side = await box(p, "#gfSideWrap"), all = await Promise.all(["assistant", "coder"].map((i) => box(p, sq(i)))), app = await box(p, "#gfApp"), form = await box(p, open === "new" ? "#cdNlForm" : "#cdForm");
    assert.deepEqual(all.map((b) => [b.l, b.t, b.w, b.h].map(Math.round)), [[16, 16, 63, 44], [79, 16, 63, 44]], tag + ": the same place at every size");
    assert.deepEqual([side.l, side.t, side.w, side.b], [0, 0, 276, height], tag + ": the sidebar behind them");
    assert.ok(app.l >= side.r - 0.5 && app.r <= width && form.b <= height && form.r <= width && form.l >= app.l, tag + ": all in the window");
    const pill = await box(p, "#gfPlaces"); assert.deepEqual([pill.l, pill.t, Math.round(pill.w), pill.h].map(Math.round), [16, 16, 125, 44], tag + ": as wide as its two icons, with no gap");
    for (const b of all) { assert.ok(b.l >= side.l && b.r <= side.r && !meets(b, app), tag); for (const s of ["#gfColTools", "#gfTopRight"]) assert.ok(!meets(b, await box(p, s)), tag + " " + s); }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), true, tag + ": the page doesn't scroll");
    for (const s of ["#gfPlaces", "#gfColTools", ".gf-me", open === "new" ? "#cdNlForm" : "#cdForm"]) assert.deepEqual(await covered(p, s), [], tag + " " + s);
    assert.deepEqual(errors, [], tag);
    await ctx.close();
  }
});

test("O2 the squares: Mates and Coder; icons only, each in the middle of its own, named, with tooltips; not in the sidebar; the same list as the app's", { skip }, async () => {
  const { p, ctx } = await site({});
  const seen = await p.$$eval(".gf-place", (bs) => bs.map((b) => [b.dataset.place, b.getAttribute("aria-label"), b.dataset.tip, b.textContent.trim(), b.getAttribute("aria-current")]));
  assert.deepEqual(seen, [["assistant", "Mates", "Mates", "", null], ["coder", "Coder", "Coder", "", "page"]]);
  assert.deepEqual(require("../desktop/one-view.js").PLACES, seen.map((x) => x[0]));
  assert.ok((await p.$$eval(".gf-place", (l) => l.map((b) => { const o = b.getBoundingClientRect(), i = b.firstElementChild.getBoundingClientRect(); return Math.abs(o.left + o.width / 2 - i.left - i.width / 2); }))).every((d) => d <= 0.5));
  assert.equal(await p.$eval("#gfPlaces", (b) => !document.getElementById("gfSideWrap").contains(b)), true);
  assert.deepEqual(await p.evaluate(() => window.__one.at), { dark: true }, "the app knows the page's colours");
  await ctx.close();
});

test("O2b an app from before 2026-12-29, which still has a third place: its word for it changes nothing here, and nothing breaks", { skip }, async () => {
  const { p, ctx, errors } = await site({ place: "screen" });
  assert.deepEqual(await p.$$eval(".gf-place", (l) => l.map((b) => b.dataset.place)), ["assistant", "coder"]);
  await p.evaluate(() => window.__one.place("screen"));
  assert.equal(await p.getAttribute(sq("coder"), "aria-current"), "page"); assert.equal(await p.isVisible("#cdNlForm, #cdForm"), true);
  await p.click(sq("assistant")); assert.equal(await p.getAttribute(sq("assistant"), "aria-current"), "page");
  assert.deepEqual(errors, []); await ctx.close();
});

test("O3 the Assistant before the server has said whether Mate is on: an empty sidebar and Coming soon; Coder's chat stays as it was; the keys don't reach it", { skip }, async () => {
  for (const dark of [false, true]) {
    const { p, ctx, errors } = await site({ open: "c1", dark, gloopy: {} });
    await p.fill("#cdIn", "half a mess"); const foot = await box(p, ".gf-me");
    await p.click(sq("assistant"));
    assert.match(await p.innerText("#gfSoon"), /^Mates\s+Coming soon$/);
    assert.equal(await p.$eval("#gfColTools", (e) => getComputedStyle(e).visibility), "hidden");
    assert.equal(await p.$eval("#cdForm", (e) => getComputedStyle(e).visibility), "hidden");
    assert.deepEqual(await p.evaluate(() => window.__one.calls), [["go", "assistant"]]);
    // The profile and Settings are the whole app's: here too, same place, same behaviour; the rest of the sidebar is empty.
    assert.deepEqual(await box(p, ".gf-me"), foot); assert.deepEqual(await p.$$eval(".gf-col *", (l) => l.filter((e) => getComputedStyle(e).visibility === "visible" && !e.closest(".gf-me")).length), 0);
    for (const [press, page] of [["#gfGear", "general"]]) {
      await p.click(press); await p.waitForSelector('.cd-set-page'); await p.waitForFunction((x) => { const b = document.querySelector('.cd-set-nav .on'); return b && b.dataset.set === x; }, page);
      assert.equal(await p.isVisible(".cd-set-page"), true); assert.equal(await p.isVisible("#gfPlaces"), false, "Settings is the whole window");
      await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.body.classList.contains("cd-set-open")); assert.match(await p.innerText("#gfSoon"), /^Mates/);
    }
    await p.evaluate(() => { window.__one.calls.length = 0; });
    await p.keyboard.type("x");
    assert.deepEqual([await box(p, sq("assistant")).then((b) => b.l), await box(p, "#gfSideWrap").then((b) => b.t)], [16, 0]);
    // (The app sends the page back to Coder: a chat's notification, say.)
    await p.evaluate(() => window.__one.place("coder"));
    assert.equal(await p.isVisible("#cdForm"), true); assert.equal(await p.inputValue("#cdIn"), "half a mess");
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("O4 the sidebar has More, with Permissions; Settings has General and Help; it takes the whole window, and its arrow leads out", { skip }, async () => {
  const { p, ctx, errors } = await site({ open: "c1" });
  assert.deepEqual(await p.$$eval("#gfColTools .gf-nav", (b) => b.map((x) => x.textContent.trim())), ["New chat", "Pages", "Schedule", "Plugins", "Memory", "More"]); // (as on the website since 2026-12-26: Settings has no Permissions page any more)
  await p.click("#gfGear"); await p.waitForSelector(".cd-set-page");
  assert.deepEqual(await p.$$eval(".cd-set-item", (b) => b.map((x) => x.textContent.trim())), ["General", "Help", "Sign out"]);
  for (const k of ["help", "activity", "profile", "settings"]) {
    await p.evaluate((x) => window.CoderPage.open(x), k); await p.waitForSelector('.cd-set-page[data-page="' + k + '"]');
    assert.equal(await p.isVisible("#gfPlaces"), false, k); assert.deepEqual(await covered(p, ".cd-set-nav"), [], k);
    assert.equal((await box(p, ".cd-set-nav")).t, 0, k); assert.ok((await box(p, ".cd-set-nav button")).t < 40, k + ": the arrow is at the top");
  }
  await p.click(".cd-set-back"); await p.waitForSelector(".cd-set-page", { state: "detached" });
  assert.equal(await p.isVisible("#cdForm"), true, "back in the chat"); assert.equal(await p.isVisible("#gfPlaces"), true);
  await p.click(sq("assistant"));
  await p.waitForSelector("#gfGloopyApp #cdForm"); assert.equal(await p.isVisible("#gfSoon"), false); assert.equal(await p.$(".cd-set-page"), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O5 one Settings place: Appearance and Language are kept with the app; two-step sign-in and both deletions are each there once", { skip }, async () => {
  const { p, ctx, errors } = await site({ dark: false });
  await p.click("#gfGear"); await p.click('.ac-row[data-ac="appearance"]'); await p.waitForSelector("#cdSetTheme");
  assert.equal(await p.$$eval("#cdSetTheme", (x) => x.length), 1);
  await p.selectOption("#cdSetTheme", "dark");
  await p.click(".cd-set-up"); await p.click('.ac-row[data-ac="voice"]'); await p.waitForSelector('[data-voice-set="language"]');
  assert.equal(await p.$$eval('[data-voice-set="language"]', (x) => x.length), 1);
  assert.deepEqual((await p.evaluate(() => window.__one.calls)).filter((c) => c[0] === "look"), [["look", { theme: "dark" }]]);
  // (Each on its own page since 2026-12-26: Two-step sign-in and Delete account under General, this computer's data in Coder settings.)
  const to = async (k) => { await p.evaluate((x) => window.CoderPage.open(x), k); await p.waitForFunction((x) => window.CoderPage.cur.hash === x && !window.CoderPage.cur.wait, k); await p.waitForSelector(".gf-one-prof"); };
  await to("two-step");
  await p.click('.gf-one-prof [data-op="tf"]'); await p.waitForSelector(".gf-one-qr");
  await p.fill("#gfOneCode", "12"); await p.click('[data-go="tfon"]'); assert.match(await p.innerText(".gf-one-more"), /Enter the 6-digit code/);
  await p.fill("#gfOneCode", "123456"); await p.click('[data-go="tfon"]'); await p.waitForFunction(() => /Two-step sign-in\s*On/.test(document.querySelector(".gf-one-prof").innerText));
  await to("delete-account"); await p.click('.gf-one-prof [data-op="del"]'); assert.equal(await p.isDisabled('[data-go="del"]'), true);
  await p.fill("#gfOneDel", "DELETE"); await p.click('[data-go="del"]'); await p.waitForFunction(() => /Not now/.test(document.querySelector(".gf-one-prof").innerText));
  await to("settings"); await p.click('.gf-one-prof [data-op="wipe"]'); await p.fill("#gfOneDel", "delete"); assert.equal(await p.isDisabled('[data-go="wipe"]'), true);
  assert.deepEqual((await p.evaluate(() => window.__one.calls)).filter((c) => c[0] !== "look"), [["tf", "f1", "123456"], ["del", "DELETE"]]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O6 app updates are in the sidebar; the name opens its card, the gear Settings", { skip }, async () => {
  const { p, ctx } = await site({ update: true });
  await p.waitForSelector(".gf-upd"); assert.match(await p.innerText(".gf-upd"), /Restart to update/);
  await p.click(".gf-upd"); assert.deepEqual(await p.evaluate(() => window.__one.calls), [["update"]]);
  await p.click("#gfEmail"); await p.waitForSelector("#acCard"); assert.match(await p.innerText("#acCard"), /Edit profile/);
  await p.keyboard.press("Escape"); await p.click("#gfGear"); await p.waitForSelector('.cd-set-page[data-page="general"]');
  await ctx.close();
});

test("O7 a small window: the squares stay, the sidebar slides in under them", { skip }, async () => {
  const { p, ctx, errors } = await site({ width: 640, height: 560, open: "c1" });
  assert.deepEqual(await covered(p, "#gfPlaces"), []);
  assert.ok((await box(p, "#gfApp .cd-head")).t >= 62);
  assert.ok((await box(p, "#cdForm")).b <= 560);
  await p.evaluate(() => dispatchEvent(new CustomEvent("gf:side", { detail: true }))); await p.waitForTimeout(400);
  const s = await box(p, "#gfSideWrap"); assert.equal(s.l, 0); assert.ok(s.t >= 62);
  assert.deepEqual(await covered(p, "#gfPlaces"), []); assert.deepEqual(await covered(p, "#gfColTools"), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O7b the Assistant in a small window has the profile and Settings too; its arrow leads back, and on to Coder", { skip }, async () => {
  const { p, ctx, errors } = await site({ width: 640, height: 560, open: "c1", gloopy: {} });
  await p.click(sq("assistant")); assert.deepEqual(await covered(p, ".gf-me"), []); assert.ok((await box(p, ".gf-me")).t > 480);
  await p.click("#gfGear"); await p.waitForSelector(".cd-set-page"); assert.equal(await p.isVisible("#gfPlaces"), false); await p.click(".cd-set-back");
  await p.waitForFunction(() => !document.body.classList.contains("cd-set-open")); await p.click(sq("coder")); assert.equal(await p.isVisible("#cdForm"), true); assert.equal(await p.isVisible("#gfSoon"), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O7c a Mac's window filling the screen: the icons and the sidebar leave room for the menu bar, and go back", { skip }, async () => {
  const { p, ctx, errors } = await site({ open: "c1" });
  const at = async () => [(await box(p, sq("assistant"))).t, (await box(p, "#gfSideWrap")).t];
  assert.deepEqual(await at(), [16, 0]);
  await p.evaluate(() => window.__one.place("coder", 25)); assert.deepEqual(await at(), [41, 0]); assert.deepEqual(await covered(p, "#gfPlaces, .gf-me"), []);
  await p.evaluate(() => window.__one.place("coder", 0)); assert.deepEqual(await at(), [16, 0]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** What the app sends while Coder's voice is on. */
const live = (p, v) => p.evaluate((v) => window.__one.live({ on: true, word: "Listening", muted: false, bars: new Array(64).fill(20), who: "", text: "", note: "", ...v }), v);
const row = (p) => p.$$eval(".cd-compose.is-cvoice button", (b) => b.filter((x) => x.getClientRects().length && !x.closest(".gf-cv-pop")).map((x) => x.getAttribute("aria-label")));

test("O9 Coder's voice in the message box: +, wave, word, options, mute, ✕; the words being said above it; typing still works; Stop stays while Coder works", { skip }, async () => {
  for (const [width, open] of [[1440, "local-w"], [1024, "local-w"], [640, "local-w"], [1440, "c1"], [1440, "new"]]) {
    const { p, ctx, errors } = await site({ width, height: 800, open }), tag = width + " " + open, form = open === "new" ? "#cdNlForm" : "#cdForm", input = open === "new" ? "#cdNlIn" : "#cdIn";
    const before = await box(p, form);
    // (2026-12-30: while Coder works, Stop has voice's place in the box, as with a Mate: here the voice was on already when the work began.)
    if (open === "c1") { assert.equal(await p.isVisible("#cdVoiceMode"), false); assert.equal(await p.isVisible("#cdStop"), true); await p.evaluate(() => { window.gfOne.voice.start(); }); } else await p.click("#cdVoiceMode");
    await p.waitForSelector(".is-cvoice");
    assert.deepEqual((await p.evaluate(() => window.__one.calls)).filter((c) => c[0] === "voice"), [["voice", "start", undefined]], tag);
    const stop = open === "c1" ? ["Stop"] : [];
    assert.deepEqual(await row(p), ["Attach files", "Voice options", "Mute", ...stop, "End voice mode"], tag);
    assert.equal(await p.$("#cdMic"), null, tag + ": no dictation while it is on");
    assert.equal(await p.getAttribute(input, "placeholder"), open === "new" ? "Describe a task or ask a question" : "Talk, or type here");
    assert.ok(Math.abs((await box(p, form)).h - before.h) <= 40, tag + ": the one line (2026-12-30) grows to two rows, no more: " + before.h + " → " + (await box(p, form)).h);
    await live(p, { word: "Speaking", who: "ai", text: "Okay, I'm on it." });
    assert.equal(await p.innerText("#gfCvWord"), "Speaking"); assert.match(await p.innerText("#gfCvLine"), /^Coder\s+Okay, I'm on it\.$/);
    await live(p, { who: "person", text: "<b>make it bigger</b>" }); assert.match(await p.innerText("#gfCvLine"), /^You\s+<b>make it bigger<\/b>$/);
    { const plus = await box(p, form + " #cdAttach, " + form + " .cd-attach"), wave = await box(p, "#gfCvWave"), end = await box(p, "#gfCvEnd"); assert.ok(!meets(plus, wave), tag + ": the wave starts after the +"); assert.ok(Math.abs((plus.t + plus.b) / 2 - (end.t + end.b) / 2) <= 3, tag + ": the + is on the same line"); }
    // Every control can be reached, on one line, none on another.
    await p.fill(input, "typed too"); assert.deepEqual(await row(p), ["Attach files", "Voice options", "Mute", ...stop, "Send", "End voice mode"], tag);
    const bs = await p.$$eval(form + " button", (b) => b.filter((x) => x.getClientRects().length).map((x) => { const r = x.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, y: (r.top + r.bottom) / 2 }; }));
    bs.forEach((a, i) => bs.slice(i + 1).forEach((b) => assert.ok(!meets(a, b), tag))); assert.ok(Math.max(...bs.map((b) => b.y)) - Math.min(...bs.map((b) => b.y)) < 5, tag + ": one line " + JSON.stringify(bs.map((b) => b.y)));
    assert.deepEqual(await covered(p, form), [], tag);
    await p.click("#gfCvMute"); assert.equal(await p.getAttribute("#gfCvMute", "aria-label"), "Unmute");
    await p.click("#gfCvEnd"); await p.waitForSelector(form + ":not(.is-cvoice)"); assert.equal(await p.inputValue(input), "typed too"); if (open !== "new") assert.equal(await p.isVisible(".cd-queue-send, .cd-main-send"), true, tag + ": Send, as there are words"); await p.fill(input, ""); if (open !== "c1") assert.equal(await p.isVisible("#cdVoiceMode"), true, tag);
    assert.deepEqual((await p.evaluate(() => window.__one.calls)).filter((c) => c[0] === "voice").slice(1), [["voice", "mute", true], ["voice", "stop", undefined]], tag);
    assert.deepEqual(errors, [], tag);
    await ctx.close();
  }
});

test("O10 the voice's options: small pills over the box; every voice with its sample; the voice's own limits; changes at once; Escape or a click outside closes only them", { skip }, async () => {
  for (const [width, dark] of [[1440, false], [760, true]]) {
    const { p, ctx, errors } = await site({ width, height: 800, open: "local-w", dark });
    await p.click("#cdVoiceMode"); await live(p, {});
    await p.click("#gfCvOpt"); await p.waitForSelector(".gf-cv-tabs");
    assert.deepEqual(await p.$$eval("[data-cv-sub]", (b) => b.map((x) => x.innerText.replace(/\s+/g, " ").trim())), ["Voice Ara ‹", "Speed 1.5× ‹", "Volume 80% ‹"]);
    const form = await box(p, "#cdForm"), pop = await box(p, "#gfCvPop");
    assert.ok(pop.b <= form.t && Math.abs(pop.r - form.r) <= 2 && pop.l >= form.l, "above the box, at its right");
    await p.click('[data-cv-sub="voice"]');
    const { VOICES } = require("../desktop/voice-logic.js");
    assert.deepEqual(await p.$$eval('[data-cv-set="voice"] span', (b) => b.map((x) => x.textContent)), VOICES);
    assert.equal(await p.$$eval("[data-cv-play]", (b) => b.length), VOICES.length);
    const list = await box(p, "#gfCvList"), tabs = await box(p, ".gf-cv-tabs"); assert.ok(!meets(list, tabs) && list.t >= 0 && list.l >= 0);
    await p.click('[data-cv-play="eve"]'); await p.click('[data-cv-set="voice"][data-v="eve"]');
    await live(p, { word: "Speaking" }); // (an update from the app doesn't close it)
    assert.match(await p.innerText('[data-cv-sub="voice"]'), /Eve/);
    await p.click('[data-cv-sub="speed"]'); assert.deepEqual(await p.$eval("#gfCvR", (r) => [r.min, r.max, r.step]), ["0.7", "1.5", "0.1"]);
    await p.fill("#gfCvR", "0.9"); assert.match(await p.innerText('[data-cv-sub="speed"]'), /0\.9×/);
    await p.click('[data-cv-sub="volume"]'); await p.fill("#gfCvR", "35"); assert.match(await p.innerText('[data-cv-sub="volume"]'), /35%/);
    const calls = await p.evaluate(() => window.__one.calls);
    assert.deepEqual(calls.filter((c) => c[0] === "save").map((c) => c[1]), [{ voice: "eve" }, { speed: 0.9 }, { volume: 35 }]);
    assert.deepEqual(calls.filter((c) => c[1] === "sample"), [["voice", "sample", "eve"]]);
    await p.keyboard.press("Escape"); assert.equal(await p.$("#gfCvPop"), null); assert.ok(await p.$("#gfCvEnd"), "the voice stays on");
    await p.click("#gfCvOpt"); await p.waitForSelector("#gfCvPop"); await p.click("#cdIn"); assert.equal(await p.$("#gfCvPop"), null);
    // The same set in Coder's Settings.
    await p.evaluate(() => { Object.assign(window.__one.set, { voice: "leo", speed: 1.2 }); });
    if (width > 760) { await p.click("#gfGear"); await p.click('.ac-row[data-ac="voice"]'); await p.waitForFunction(() => { const s = document.querySelector("#cdSetVmVoice"); return s && s.value === "leo"; }); assert.equal(await p.inputValue("#cdSetVmSpeed"), "1.2"); assert.equal(await p.inputValue("#cdSetVmVolume"), "35"); await p.selectOption("#cdSetVmVoice", "rex"); assert.deepEqual((await p.evaluate(() => window.__one.calls)).pop(), ["save", { voice: "rex" }]); }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("O11 one user of the microphone at a time: the voice stops a dictation first and keeps its words; no dictation while it is on; leaving Coder ends a dictation", { skip }, async () => {
  const { p, ctx, errors } = await site({ open: "local-w" });
  await p.evaluate(() => { const real = window.gfDictation; window.__log = []; let on = true; window.gfDictation = { active: () => on, stop: async () => { await new Promise((ok) => setTimeout(ok, 200)); on = false; window.__log.push("dictation off"); } }; window.__again = () => { on = true; }; window.__real = real; const was = window.gofartherDesktop.one.voice; window.gofartherDesktop.one.voice = async (...a) => { window.__log.push("voice " + a[0]); return was(...a); }; });
  await p.click("#cdVoiceMode"); await p.waitForSelector(".is-cvoice");
  assert.deepEqual(await p.evaluate(() => window.__log), ["dictation off", "voice start"]);
  assert.equal(await p.evaluate(() => window.__real.active()), false);
  await p.focus("#cdIn"); await p.keyboard.down("Space"); await p.waitForTimeout(700); await p.keyboard.up("Space");
  assert.equal(await p.evaluate(() => window.__real.active()), false, "holding Space doesn't dictate");
  // The app ended it (another place, say).
  await p.evaluate(() => { window.__one.live({ on: false }); window.__again(); }); await p.waitForSelector("#cdVoiceMode");
  // The window closed, or the computer asleep: the app says so (2026-12-22).
  await p.evaluate(() => window.__one.quiet()); await p.waitForTimeout(300); assert.equal((await p.evaluate(() => window.__log)).pop(), "dictation off"); assert.equal(await p.evaluate(() => window.gfDictation.active()), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O12 the window coming to the front puts no keyboard ring on the Assistant's icon; Tab still does", { skip }, async () => {
  const { p, ctx, errors } = await site({ open: "local-w" });
  const ring = () => p.evaluate(() => document.querySelectorAll("#gfPlaces :focus-visible").length);
  await p.evaluate(() => { document.activeElement.blur(); window.dispatchEvent(new Event("focus")); document.querySelector("#gfPlaces button").focus({ focusVisible: true }); }); assert.equal(await ring(), 0);
  await p.waitForTimeout(400); await p.evaluate(() => { const b = document.querySelectorAll("#gfPlaces button"); b[1].focus({ focusVisible: true }); b[0].focus({ focusVisible: true }); }); assert.equal(await ring(), 1);
  await p.keyboard.press("Tab"); assert.equal(await ring(), 1); await p.evaluate(() => window.dispatchEvent(new Event("focus"))); assert.equal(await ring(), 1, "tabbed there: it stays");
  assert.deepEqual(errors, []); await ctx.close();
});

test("O8 a desktop app from before the places, and a browser: nothing of it", { skip }, async () => {
  const { p, ctx } = await site({ on: false, open: "c1" });
  assert.deepEqual(await p.evaluate(() => [document.documentElement.classList.contains("gf-one"), typeof window.gfOne, !!document.querySelector(".gf-places, .gf-soon")]), [false, "undefined", false]);
  assert.equal(await p.isVisible("#cdSideMore"), true); assert.equal((await box(p, "#gfSideWrap")).t, 0);
  assert.equal(await p.$("#cdVoiceMode"), null, "a running chat has no voice button today");
  await p.click(".gf-item[data-chat='local-w']"); await p.waitForSelector("#cdVoiceMode"); await p.click("#cdVoiceMode"); assert.equal(await p.innerText(".cd-vmode-tip"), "Voice mode is coming soon");
  await p.click("#gfGear"); await p.waitForSelector(".cd-set-page"); assert.equal(await p.$("#cdSetVmVoice"), null);
  assert.deepEqual(await p.$$eval(".cd-set-item", (b) => b.map((x) => x.textContent.trim())), ["General", "Help"]);
  await ctx.close();
});
