// MATE IN THE CLOUD, USED AS A PERSON WOULD, SECOND ROUND (2026-12-25): the real page over the real Worker, host and machine service
// (fixtures/mate-page.mjs), with a stand-in model. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { matePage } from "./fixtures/mate-page.mjs";
import { say } from "./fixtures/mate-rig.mjs";

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ok = () => say('{"decision":"allow","kind":"none","why":""}');
const walk = (name, o, f) => test(name, { timeout: 120_000 }, async (t) => {
  if (!pw) return t.skip("no browser"); const b = await pw.chromium.launch();
  const x = await matePage(b, o), { p, r } = x;
  x.phone = o.on === false;
  x.side = async () => { if (x.phone) await p.click("#gfGloopyApp #cdMenu"); };
  x.send = async (s) => { await p.fill("#gfGloopyApp #cdIn", s); await p.press("#gfGloopyApp #cdIn", "Enter"); };
  x.see = (s, ms = 30000) => p.waitForFunction((w) => document.querySelector("#gfGloopyApp").innerText.includes(w), s, { timeout: ms });
  // (A reload on the desktop opens the app's own first place: Mate's is one press away, as for a person.)
  x.reload = async () => { await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForFunction(() => window.GloopyView && document.querySelector(".gf-place, .gf-tab")); await p.waitForTimeout(800); if (!(await p.locator("#gfGloopyApp.gls #cdForm").isVisible())) { await p.evaluate(() => window.GloopyView.attention()); await p.evaluate((ph) => document.querySelector(ph ? '.gf-tab[data-agent="gloopy"]' : '.gf-place[data-place="assistant"]').click(), x.phone); } };
  x.steps = (l) => { let i = 0; r.answer = (q) => ((q.tools || []).length ? l[Math.min(i++, l.length - 1)] : ok()); };
  x.make = async (n, job) => { await x.side(); await p.click(x.phone ? "#phAdd" : "#glsNew"); await p.click(x.phone ? '[data-new="mate"]' : '[data-new="mate"]'); await p.fill("#glsName", n); await p.fill("#glsJob", job); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction((w) => document.querySelector(".gls-me b, .gls-head .ph-who b")?.textContent === w, n); };
  try { await f(x, t).catch(async (e) => { console.log((await p.innerText("body")).slice(-900).replace(/\n+/g, " | ")); throw e; }); assert.deepEqual(x.errors.filter((e) => !/sandboxed/.test(e)), []); } finally { await x.end(); await b.close(); }
});
const DESK = {};

walk("MP1: the same card open in two windows is one answer, and the other window shows the chat as it is now", DESK, async (x) => {
  const { p, r } = x, b = p.context().browser(); await x.make("Rosa", "Tidy up");
  await r.json("projects/gloopy-main/permissions", { method: "POST", body: { set: { t_bash: "ask" } } });
  const c = { command: "echo hi > made.txt" }; x.steps([say("", [call("bash", c, "b1")]), say("", [call("bash", c, "b2")]), say("It is made.")]);
  await x.send("Make it"); await p.waitForSelector('#gfGloopyApp [data-approve="once"]'); await r.settle();
  const y = await matePage(b, { rig: r }); try {
    await y.p.click('.gls-bot:has-text("Rosa")'); await y.p.waitForSelector('#gfGloopyApp [data-approve="deny"]');
    await p.click('#gfGloopyApp [data-approve="once"]'); await x.see("It is made."); await r.settle();
    await y.p.evaluate(() => document.querySelector('#gfGloopyApp [data-approve="deny"]')?.click());
    await y.p.waitForFunction(() => document.querySelector("#gfGloopyApp").innerText.includes("It is made.") && !document.querySelector("#gfGloopyApp [data-approve]"));
    assert.doesNotMatch(await y.p.innerText("#gfGloopyApp"), /waiting for your OK|being answered already/); assert.deepEqual(y.errors, []);
  } finally { await y.end(); }
  assert.equal((await p.innerText("#gfGloopyApp")).split("It is made.").length - 1 <= 2, true, "one answer (and its line in the sidebar)");
});

walk("MP2: with the keyboard alone: a Mate made, a message, Stop, an OK given, its page of permissions and back", DESK, async (x) => {
  const { p, r } = x, to = async (sel) => { for (let i = 0; i < 200; i++) { if (await p.evaluate((s) => !!document.activeElement?.matches(s), sel)) return; await p.keyboard.press("Tab"); } assert.fail("not reached by Tab: " + sel); };
  await to("#glsNew"); await p.keyboard.press("Enter"); await to('[data-new="mate"]'); await p.keyboard.press("Enter"); await to("#glsName"); await p.keyboard.type("Kay"); await to("#glsJob"); await p.keyboard.type("Keys"); await to('.gls-dlg [type="submit"]'); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelector(".gls-me b")?.textContent === "Kay");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("never")]); await to("#cdIn"); await p.keyboard.type("long job"); await p.keyboard.press("Enter"); await r.gate(); await to("#cdStop"); await p.keyboard.press("Enter"); await p.waitForFunction(() => !document.querySelector("#gfGloopyApp #cdStop:not([hidden])")); r.open(); await r.settle();
  await to("#glsPerm"); await p.keyboard.press("Enter"); await p.waitForSelector(".gls-perm"); await to('[name="t_bash"]'); await p.keyboard.press("ArrowRight"); await p.waitForFunction(() => document.querySelector('[name="t_bash"][value="ask"]').checked && !document.querySelector('[name="t_bash"]').closest("fieldset").disabled);
  await to(".cd-page-back"); await p.keyboard.press("Enter"); const c = { command: "echo k" }; x.steps([say("", [call("bash", c, "b1")]), say("", [call("bash", c, "b2")]), say("Pressed.")]);
  await to("#cdIn"); await p.keyboard.type("go"); await p.keyboard.press("Enter"); await p.waitForSelector('#gfGloopyApp [data-approve="once"]'); await to('[data-approve="once"]'); await p.keyboard.press("Enter"); await x.see("Pressed.");
});

walk("MP3: three Mates busy, the person in Coder in the middle and back: each has its own answer, once", DESK, async (x) => {
  const { p, r } = x; for (const n of ["Ann", "Ben", "Cy"]) await x.make(n, "Job " + n);
  r.hold = (q) => (q.tools || []).length > 0; r.answer = (q) => { const all = JSON.stringify(q.messages || q.input); return (q.tools || []).length ? say("Done for " + (all.match(/ask-(Ann|Ben|Cy)/g) || ["?"]).at(-1)) : ok(); };
  for (const n of ["Ann", "Ben", "Cy"]) { await p.click('.gls-bot:has-text("' + n + '")'); await p.waitForFunction((w) => document.querySelector(".gls-me b")?.textContent === w, n); await x.send("ask-" + n); }
  await p.click('.gf-place:not([data-place="assistant"])'); await p.waitForTimeout(500); r.open(); await r.settle(); await p.click('.gf-place[data-place="assistant"]');
  for (const n of ["Ben", "Ann", "Cy"]) { await p.click('.gls-bot:has-text("' + n + '")'); await x.see("Done for ask-" + n, 40000); assert.equal((await p.innerText("#gfGloopyApp")).split("Done for ask-" + n).length - 1 <= 2, true); }
});

walk("MP4: Stop while Mate thinks ends it at once and its late answer never comes; an answer with no words says so; a file it makes arrives", DESK, async (x) => {
  await x.r.json("projects/gloopy-main/permissions", { method: "POST", body: { set: { t_write: "allow" } } });
  const { p, r } = x; await x.make("Rosa", "Reports"); const box = () => p.innerText("#gfGloopyApp");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("A late answer.")]); await x.send("Do a long thing"); await r.gate(); await p.click("#gfGloopyApp #cdStop");
  await x.see("Ready"); r.open(); await r.settle(); await p.waitForTimeout(1500); assert.doesNotMatch(await box(), /A late answer/);
  r.answer = () => say(""); await x.send("say nothing"); await x.see("No answer came back. Send it again."); assert.equal(await p.locator("#gfGloopyApp .cd-ai").evaluateAll((l) => l.filter((e) => !e.textContent.trim()).length), 0);
  x.steps([say("", [call("bash", { command: "echo a,b > report.csv" }, "f1")]), say("", [call("files", { action: "send", path: "report.csv", name: "Report.csv" }, "f2")]), say("Here it is.")]);
  await x.send("Make the report"); await x.see("Here it is."); await r.settle(); const sent = (await r.json("gloopy/chats")).chats.map((c) => c.id).flatMap((id) => r.events(id)).filter((e) => e.type === "result" && e.id === "f2"); assert.equal(sent[0].code, 0, sent[0].output); await p.waitForSelector("#gfGloopyApp :text('Report.csv')"); assert.ok(await p.$eval("#gfGloopyApp .cd-filecard-icon b", (b) => b.offsetHeight < 20 && b.offsetWidth > b.offsetHeight), "its kind is one line on the picture");
});

walk("MP5: on a phone a long name stays in one line with the buttons in reach, a table's words stay whole, a long command is on its card once, Never is not an error, an answered question is one quiet line", { width: 390, height: 844, on: false }, async (x) => {
  const { p, r } = x, name = "A name forty characters long, exactly so"; await x.make(name, "Trips");
  await p.waitForTimeout(400); // (the page is back in its place)
  const h = await p.evaluate(() => { const y = (s) => document.querySelector("#gfGloopyApp " + s).getBoundingClientRect(); return [y(".gls-head").height, y("#cdMenu").top, y(".ph-who").bottom - y(".gls-head").bottom, Math.max(...[...document.querySelectorAll("#gfGloopyApp .gls-head button")].map((e) => e.getBoundingClientRect().right)) <= innerWidth]; });
  assert.ok(h[0] <= 60, String(h)); assert.ok(h[2] <= 0, String(h)); assert.equal(h[3], true);
  x.steps([say("| Day | Place | Cost | Notes |\n|---|---|---|---|\n| Mon | Lisbon | €120 | Take the early train, it is cheaper |")]); await x.send("Plan"); await p.waitForSelector("#gfGloopyApp .cd-table td");
  assert.deepEqual(await p.$$eval("#gfGloopyApp .cd-table td", (l) => l.slice(0, 3).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map((q) => q.top)).size; })), [1, 1, 1]);
  await r.settle(); const set = (m) => r.json("projects/gloopy-main/permissions", { method: "POST", body: { set: { t_bash: m } } }); await set("ask");
  x.steps([say("", [call("bash", { command: "echo start " + "word ".repeat(40) + "END" }, "b1")]), say("Left it.")]); await x.send("Tidy"); await p.waitForSelector('#gfGloopyApp [data-approve="deny"]');
  assert.equal((await p.innerText("#gfGloopyApp .gls-ok")).split("END").length, 2, "the whole command once"); await p.click('#gfGloopyApp [data-approve="deny"]'); await x.see("Left it."); await r.settle(); assert.ok((await p.$$eval("#gfGloopyApp .cd-user .cd-bubble", (l) => l.map((e) => e.innerText))).every((t) => t.length < 200));
  await set("deny"); x.steps([say("", [call("bash", { command: "ls" }, "n1")]), say("Commands are off.")]); await x.send("List"); await x.see("Commands are off."); assert.doesNotMatch(await p.innerText("#gfGloopyApp .cd-log"), /✕ error/); await r.settle();
  x.steps([say("", [call("ask_user", { questions: [{ question: "Which hotel?", header: "Hotel", options: [{ label: "Cheap", description: "far" }, { label: "Nice", description: "near" }] }] }, "q1")]), say("Nice, then.")]);
  await x.send("Book"); await p.click('#gfGloopyApp .cd-ask-row:has-text("Nice")'); await p.click("#gfGloopyApp .cd-ask-go"); await x.see("Nice, then."); assert.equal(await p.$eval("#gfGloopyApp .cd-qline-show", (e) => getComputedStyle(e).borderTopWidth), "0px");
});

walk("MP6: two more messages sent one right after the other while Mate works both wait, in order, and the words typed meanwhile stay; the line about a computer that is off is in view", DESK, async (x) => {
  const { p, r } = x; await x.make("Rosa", "Orders");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("One done."), say("All done.")]); await x.send("One"); await r.gate();
  // (A slow line: the second is still on its way when the third is sent.)
  let go; const slow = new Promise((ok) => { go = ok; }); let first = true;
  await p.route(/\/message$/, async (route) => { if (first) { first = false; await slow; } await route.fallback(); });
  await x.send("Two"); await p.press("#gfGloopyApp #cdIn", "Enter"); await x.send("Three"); await p.waitForTimeout(300); go();
  await p.waitForFunction(() => document.querySelectorAll("#gfGloopyApp .cd-queued").length === 2);
  assert.deepEqual(await p.$$eval("#gfGloopyApp .cd-queued", (l) => l.map((e) => (e.innerText.match(/Two|Three/) || [""])[0])), ["Two", "Three"]); assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "");
  first = true; let go2; const slow2 = new Promise((ok) => { go2 = ok; }); await p.unroute(/\/message$/); await p.route(/\/message$/, async (route) => { await slow2; await route.fallback(); });
  await x.send("Four"); await p.fill("#gfGloopyApp #cdIn", "Not sent yet"); go2(); await p.waitForFunction(() => document.querySelectorAll("#gfGloopyApp .cd-queued").length === 3);
  assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "Not sent yet"); await p.fill("#gfGloopyApp #cdIn", ""); r.hold = null; r.open(); await x.see("done."); await r.settle();
  x.steps([say("word ".repeat(900))]); await x.send("Long"); await x.see("word word"); await r.settle();
  r.up = false; await x.send("are you there?"); await x.see("goes out by itself when it is back"); await p.waitForTimeout(300);
  assert.ok(await p.evaluate(() => document.querySelector("#gfGloopyApp .wl").getBoundingClientRect().bottom <= document.querySelector("#gfGloopyApp #cdForm").getBoundingClientRect().top), "the line is in view");
});
