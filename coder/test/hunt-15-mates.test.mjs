// THE MATES' PAGE, WHAT THE DEEP CHECK FOUND (2026-12-26): words and files of a group kept when a message fails, the main Mate's menu,
// what is new on a phone whose clock is slow, files and memory in Settings. A real browser, made-up answers; no network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean), skip = pw ? false : "no browser here";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const TR = "gloopy-chat-travel000001", IN = "gloopy-chat-inbox0000001", PHONE = { width: 390, height: 844, on: false };
async function open(o = {}, g = gloopys(o.g)) {
  browser = browser || await pw.chromium.launch(); const x = await oneSite(browser, { dark: false, gloopy: {}, ...o }), { p } = x; p.setDefaultTimeout(10_000);
  if (o.before) o.before(g); await g.route(p); await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm");
  const side = async () => { if (o.on === false && !(await p.evaluate(() => window.gfPhoneUI.listOpen()))) await p.click((await p.locator(".mg").count()) ? ".mg-back" : "#gfGloopyApp #cdMenu"); };
  const group = async (...who) => { await side(); await p.click(o.on === false ? "#phAdd" : "#glsNew"); await p.click('[data-new="group"]'); for (const n of who) await p.click('.mg-pick label:has-text("' + n + '")'); await p.click('.mg-form [type="submit"]'); await p.waitForSelector("#mgIn"); };
  // (Another chat, and back in the group.)
  const away = async () => { await side(); await p.click('[data-gl="' + TR + '"]'); await p.waitForSelector(".mg", { state: "detached" }); }, back = async () => { await side(); await p.click('[data-gl^="group-"]'); await p.waitForSelector("#mgIn"); };
  // (The next request to this address waits until it is let go.)
  const hold = async (re, body, status = 200) => { let go; const gate = new Promise((r) => { go = r; }); await p.route(re, async (r) => { await gate; await r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {}); }); return go; };
  return { ...x, g, side, group, away, back, hold, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const SAY = /\/gloopy\/groups\/[^/]+\/message$/, PUT = /\/projects\/gloopy-main\/files$/, txt = (...n) => n.map((name) => ({ name, mimeType: "text/plain", buffer: Buffer.from("x") })), box = (p) => p.inputValue("#mgIn");
for (const [where, o] of [["desktop", {}], ["phone", PHONE]]) {
  test("H15-1 " + where + ": a group message that fails keeps its words, whatever was written or opened meanwhile", { skip }, async () => {
    const { p, group, away, back, hold, end } = await open(o); await group("Travel", "Money"); const no = { error: "Mate is busy. Try again." };
    let go = await hold(SAY, no, 503); await p.fill("#mgIn", "first words"); await p.click(".mg-go"); await p.fill("#mgIn", "second"); go();
    await p.waitForSelector(".mg .gls-err"); assert.equal(await box(p), "first words\nsecond", "both are in the box");
    // Away and back before it fails: the words and why are there.
    await p.unroute(SAY); go = await hold(SAY, no, 503); await p.fill("#mgIn", "third"); await p.click(".mg-go"); await away(); await back(); go();
    await p.waitForFunction(() => document.querySelector("#mgIn").value === "third"); assert.match(await p.innerText(".mg .gls-err"), /Mate is busy/);
    // Away, with something else written there first.
    await p.unroute(SAY); go = await hold(SAY, no, 503); await p.fill("#mgIn", "fourth"); await p.click(".mg-go"); await p.fill("#mgIn", "fifth"); await away(); go(); await p.waitForTimeout(400); await back();
    assert.equal(await box(p), "fourth\nfifth"); await end();
  });
  test("H15-2 " + where + ": files being attached to a group go on when another chat is looked at", { skip }, async () => {
    const { p, group, away, back, end } = await open(o); await group("Travel", "Money"); let n = 0;
    let go; const gate = new Promise((r) => { go = r; });
    await p.route(PUT, async (r) => { await gate; n++; await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, file: { id: "f" + n, name: n + ".txt" } }) }).catch(() => {}); });
    await p.setInputFiles('.mg input[type="file"]', txt("1.txt", "2.txt")); await p.waitForSelector(".mg-files .is-up"); await away(); await back(); go();
    await p.waitForFunction(() => document.querySelectorAll(".mg-files span:not(.is-up)").length === 2, null, { timeout: 5000 }); assert.equal(await p.isDisabled(".mg-go"), false); assert.equal(n, 2); await end();
  });
}
test("H15-3: the main Mate's menu says what it does, and by its own name", { skip }, async () => {
  const { p, end } = await open({ before: (g) => Object.assign(g.chats[0], { name: "Rosa", title: "Rosa", last: "Hello" }) });
  await p.click('[data-more="gloopy-main"]'); assert.deepEqual(await p.$$eval(".gls-menu button", (l) => l.map((b) => b.textContent)), ["Edit", "Clear chat"]);
  await p.click('.gls-menu [data-do="delete"]'); assert.match(await p.innerText(".gls-dlg.is-small"), /Clear this chat\?[\s\S]*Your messages with Rosa/); await p.keyboard.press("Escape");
  await p.click('[data-more="' + TR + '"]'); assert.deepEqual(await p.$$eval(".gls-menu button", (l) => l.map((b) => b.textContent)), ["Edit", "Delete"]); await end();
});
test("H15-4: on a phone whose clock is slow, a chat that was looked at is not new any more", { skip }, async () => {
  const { p, g, side, end } = await open({ ...PHONE, init: "(() => { const N = Date.now.bind(Date); Date.now = () => N() - 600000; })()" });
  const fresh = () => p.$$eval(".ph-row:has(.ph-new) b", (l) => l.map((e) => e.textContent)); await side(); await p.waitForSelector(".ph-row");
  Object.assign(g.chats.find((c) => c.id === IN), { at: Date.now(), last: "New thing" }); await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:list", { detail: true })));
  await p.waitForFunction(() => [...document.querySelectorAll(".ph-row:has(.ph-new) b")].some((e) => e.textContent === "Inbox"));
  await p.click('[data-gl="' + IN + '"]'); await p.waitForTimeout(400); await side(); await p.waitForTimeout(500); assert.equal((await fresh()).includes("Inbox"), false); await end();
});
test("H15-5: a memory over the limit is refused with a word, never cut", { skip }, async () => {
  const { p, g, end } = await open(); g.answer = (m, path, b) => (path === "/gloopy/notes" && b.notes.length > 25000 ? { status: 400, body: { error: "That is more than Mate can remember. Take some lines off." } } : null);
  await settings(p, "memory"); await p.waitForSelector("#gls-notes");
  await p.locator("#gls-notes").evaluate((t) => { t.focus(); t.select(); document.execCommand("insertText", false, "a".repeat(26000)); });
  assert.equal((await p.inputValue("#gls-notes")).length, 26000, "nothing is cut off a paste"); await p.click('form[data-kind="notes"] [type="submit"]');
  await p.waitForFunction(() => /more than Mate can remember/.test(document.querySelector('form[data-kind="notes"] [role="status"]').textContent)); assert.equal(g.notes, "Lives in Austin."); await end();
});
test("H15-6: files that can't be read say so, with no Loading left", { skip }, async () => {
  const { p, g, end } = await open(); g.answer = (m, path) => (path === "/projects/gloopy-main/files" ? { status: 500, body: { error: "Down for a moment." } } : null);
  await settings(p, "files"); await p.waitForSelector(".gls-set .gls-err:not([hidden])"); assert.doesNotMatch(await p.innerText(".gls-set"), /Loading/); assert.match(await p.innerText(".gls-set"), /Down for a moment/); await end();
});
test("H15-7: a group named after its Mates never ends in half an emoji", { skip }, async () => {
  const { p, end } = await open({ before: (g) => { g.chats[1].name = "a".repeat(34); g.chats[2].name = "😀".repeat(6); } }); await p.click("#glsNew"); await p.click('[data-new="group"]'); await p.click('.mg-pick label:has-text("aaaa")'); await p.click('.mg-pick label:has-text("😀")');
  assert.equal(await p.$eval("#mgName", (e) => e.placeholder.isWellFormed()), true); await end();
});
for (const [where, o] of [["desktop", {}], ["phone", PHONE]]) test("H15-8 " + where + ": a file given to a page keeps its ending, however long its name is", { skip }, async () => {
  const { p, g, side, end } = await open(o), sent = []; await side(); await p.click('[data-gl="' + TR + '"]'); await p.waitForTimeout(400);
  g.answer = (m, path, b) => { if (!/\/(?:browser|web|screen)$/.test(path)) return null; if (b.input) sent.push(b.input); return { status: 200, body: { ok: true, control: true, working: false, chooser: { multiple: false }, url: "https://example.com/", title: "Example", view: "screen" } }; };
  await p.click("#cdPc"); if (where === "phone") await p.click("#cdWebTake"); await p.waitForSelector("#cdWebFile", { state: "attached" });
  for (const [name, want] of [["cv.pdf", "cv.pdf"], ["a".repeat(116) + ".pdf", "a".repeat(116) + ".pdf"], ["a".repeat(200) + ".pdf", "a".repeat(116) + ".pdf"], ["b".repeat(130), "b".repeat(120)]]) { const n = sent.length; await p.setInputFiles("#cdWebFile", txt(name)); for (let i = 0; i < 100 && sent.length === n; i++) await p.waitForTimeout(50); assert.equal(sent.at(-1).name, want); }
  await end();
});
test("H15-9: files for a group: 25 MB and 4 of them are taken; one that is not is said, whatever comes after it", { skip }, async () => {
  const { p, group, end } = await open(), up = []; await group("Travel", "Money"); await p.route(PUT, (r) => { const n = up.push(r.request().postDataBuffer().length); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, file: { id: "f" + n, name: n + ".txt" } }) }); });
  const pick = (l) => p.setInputFiles('.mg input[type="file"]', l, { timeout: 40_000 }), chips = (n) => p.waitForFunction((k) => document.querySelectorAll(".mg-files span:not(.is-up)").length === k && !document.querySelector(".mg-files .is-up"), n), big = (name, n) => ({ name, mimeType: "text/plain", buffer: Buffer.alloc(n) });
  await pick([big("big.txt", 25 * 1048576 + 1), ...txt("small.txt")]); await chips(1); assert.match(await p.innerText(".mg .gls-err"), /big\.txt is over 25 MB/, "said, though the next one went well"); assert.deepEqual(up, [1]);
  await pick([big("just.txt", 25 * 1048576)]); await chips(2); assert.equal(await p.locator(".mg .gls-err").count(), 0);
  await pick(txt("3", "4", "5", "6")); await chips(4); assert.match(await p.innerText(".mg .gls-err"), /At most 4 files with one message/); await end();
});
test("H15-10: a memory brought from another assistant: a line that was shortened is said before anything is kept", { skip }, async () => {
  const { p, g, end } = await open(); await settings(p, "memory"); await p.click("[data-bring]"); await p.fill("#msIn", "- " + "a".repeat(500) + "\n- Has a cat"); await p.click('.msh-dlg [type="submit"]');
  await p.waitForSelector(".msh-facts"); assert.match(await p.innerText(".msh-dlg"), /1 line was shortened: each can be 400 characters\./); assert.equal(g.notes, "Lives in Austin."); await end();
});
async function settings(p, page) { await p.click('[data-gl="' + TR + '"]'); await p.waitForFunction(() => document.querySelector(".gls-me b, .gls-head b")?.textContent === "Travel"); await p.click("#gfGear"); await p.click('.ac-row[data-ac="mate-settings"]'); await p.click('[data-gs-page="' + page + '"]'); await p.waitForSelector(".gls-set"); }

for (const pick of [IN, TR]) test("H15-11 " + pick + ": a Mate opened while the page is still finding out where you were stays open; the latest one doesn't take its place", { skip }, async () => {
  browser = browser || await pw.chromium.launch(); const g = gloopys(), x = await oneSite(browser, { dark: false, gloopy: {} }), { p } = x; p.setDefaultTimeout(10_000);
  await g.route(p); let go, asked; const gate = new Promise((r) => { go = r; }), waits = new Promise((r) => { asked = r; });
  await p.route(/\/gloopy\/groups$/, async (r) => { asked(); await gate; await r.fallback(); });
  await p.evaluate(() => window.GloopyView.attention()); await p.click('.gf-place[data-place="assistant"]'); await waits;
  const now = () => p.evaluate(() => (window.GloopyView._state.project || {}).id);
  await p.evaluate((id) => window.GloopyView.show(id), pick); await p.waitForFunction((id) => (window.GloopyView._state.project || {}).id === id, pick);
  go(); await p.waitForTimeout(1200); assert.equal(await now(), pick); await p.waitForSelector("#gfGloopyApp #cdForm");
  assert.deepEqual(x.errors, []); await x.ctx.close();
});
// A Mate on this computer: the page's own code for it (gloopy-here.js) with its files kept in the page.
const LOCAL = (files) => { const X = { folder: "/g", files, saved: [] }; window.__mem = X; const H = window.makeGloopyHere({ S: { projects: [] }, LT: new Map(), ENDING: new Map(), GH: { on: true, may: true, folder: X.folder, allowed: [] }, esc: (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;"), LOCAL: { memory: async () => ({ ok: true, files: { ...X.files } }), memorySave: async (o) => { X.saved.push(o.name); X.files[o.name] = o.text; return { ok: true }; } } }); window.gfLocalGloopys = { create() {}, files() {}, memory: H.memory, notes: H.notes, notesSave: H.notesSave }; };
async function localMemory(files) {
  const x = await open({ g: { local: true }, before: (g) => { g.chats.find((c) => c.name === "Money").here = true; } }), { p } = x; await p.click('[data-gl="gloopy-chat-money0000001"]'); await p.waitForFunction(() => document.querySelector(".gls-me b")?.textContent === "Money"); await p.evaluate(LOCAL, files);
  await p.click("#gfGear"); await p.click('.ac-row[data-ac="mate-settings"]'); await p.click('.cd-gset-navb:has-text("Memory")'); await p.waitForSelector(".gls-set [data-bring]"); return { ...x, mem: () => p.evaluate(() => window.__mem) };
}
test("H15-12: on this computer a memory over 25,000 bytes is refused with a word and nothing is written; exactly 25,000 is kept", { skip }, async () => {
  const { p, mem, end } = await localMemory({ "MEMORY.md": "Lives in Austin." });
  for (const i of [0, 1]) {
    const f = p.locator('.gls-set form[data-i="' + i + '"]'), said = (re) => p.waitForFunction(([n, t]) => new RegExp(t).test(document.querySelector('.gls-set form[data-i="' + n + '"] [role="status"]').textContent), [i, re]), was = (await mem()).saved.length;
    // (Fewer than 25,000 characters, more than 25,000 bytes; then plain letters.)
    for (const t of ["é".repeat(12501), "a".repeat(25001)]) { await f.locator("textarea").fill(t); await f.locator("button").click(); await said("more than Mate can remember"); assert.equal((await f.locator("textarea").inputValue()).length, t.length, "what was written stays"); assert.equal(await f.locator("button").isDisabled(), false); assert.equal((await mem()).saved.length, was); await f.locator('[role="status"]').evaluate((e) => { e.textContent = ""; }); }
    await f.locator("textarea").fill("é".repeat(12500)); await f.locator("button").click(); await said("^Saved$"); assert.equal((await mem()).saved.length, was + 1);
  }
  assert.deepEqual(Object.values((await mem()).files), ["é".repeat(12500), "é".repeat(12500)]); await end();
});
test("H15-13: a memory brought over to the Mates on this computer is measured in bytes: one that would not fit is refused, and what they know stays", { skip }, async () => {
  const full = "é".repeat(12400), { p, mem, end } = await localMemory({ "MEMORY.md": full });
  const bring = async (t) => { await p.click("[data-bring]"); await p.fill("#msIn", t); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector(".msh-facts"); await p.click('.msh-dlg [type="submit"]'); };
  await bring("- " + "é".repeat(100)); await p.waitForFunction(() => /more than your Mates can remember/.test(document.querySelector(".msh-dlg [role=alert]").textContent)); assert.deepEqual([(await mem()).files["MEMORY.md"] === full, (await mem()).saved], [true, []]);
  await p.keyboard.press("Escape"); await p.waitForSelector(".msh-dlg", { state: "detached" }); await bring("- Has a cat"); await p.waitForSelector(".msh-dlg", { state: "detached" }); assert.match((await mem()).files["MEMORY.md"], /\n- Has a cat\n$/); await end();
});
// Files in answers.
const T0 = Date.now() - 6e4, FILE = (id, name) => ({ type: "file", id, name, size: 48200, at: T0 + 1 });
const withFiles = (g) => { g.events[TR] = [{ type: "user", at: T0, text: "Make my itinerary" }, FILE("f1", "Itinerary.pdf"), { type: "done", at: T0 + 2, text: "Here is your trip, day by day." }, { type: "user", at: T0 + 3, text: "And the costs?" }, { type: "text", at: T0 + 4, text: "One moment." }, FILE("f2", "Costs.xlsx")]; g.chats.find((c) => c.id === TR).pending = null; };
for (const [where, o] of [["desktop", {}], ["phone", PHONE], ["small phone", { ...PHONE, width: 320 }]]) for (const dark of [false, true]) test("H15-14 " + where + (dark ? ", dark" : "") + ": an answer that starts with a file has the Mate's figure beside it, and beside its words" + (o.width ? ", its name once" : "") + "; Preview has Download's shape and letters", { skip }, async () => {
  const { p, side, end } = await open({ ...o, dark, before: withFiles, ...(process.env.H15_SHOTS ? { scale: 2 } : {}) }); await side(); await p.click('[data-gl="' + TR + '"]'); await p.waitForSelector(".cd-filecard"); await p.waitForTimeout(600);
  if (process.env.H15_SHOTS) await p.screenshot({ path: process.env.H15_SHOTS + "/mates-" + where.replace(" ", "-") + (dark ? "-dark" : "-light") + ".png" });
  assert.deepEqual(await p.$$eval("#gfGloopyApp .cd-thread > *", (l) => l.map((e) => (e.matches(".gls-aav, .gls-nm:not(.is-you)") ? "who" : e.matches(".cd-user") ? "you" : e.matches(".cd-filecard") ? "file" : e.matches(".cd-ai") ? "words" : "")).filter(Boolean)), o.width ? ["you", "who", "who", "file", "who", "words", "you", "who", "who", "words", "who", "file"] : ["you", "who", "file", "who", "words", "you", "who", "words", "who", "file"]); // (its logo beside each, a file too, 2026-12-30; on a phone its name over the first)
  const looks = await p.$$eval("#gfGloopyApp .cd-filecard:has(.cd-filecard-view) button", (l) => l.map((b) => { const s = getComputedStyle(b); return [s.fontFamily, s.fontSize, s.fontWeight, s.borderRadius, s.padding, s.borderWidth, b.getBoundingClientRect().height]; })); assert.equal(looks.length, 2); assert.deepEqual(looks[0], looks[1]);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await end();
});

test("H15-15 what goes with a message to a Mate or a group: square tiles in one row; a picture fills its tile, a file has its name without the ending, a ring turns until it is there", { skip }, async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), PIC = { name: "a.png", mimeType: "image/png", buffer: png }, doc = (n) => ({ name: n, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  for (const o of [{}, PHONE]) {
    const { p, group, end } = await open(o); let n = 0, hold = null, names = ["Trip.pdf", "Budget.v2.xlsx", "Passport.pdf"];
    await p.route(/\/projects\/[^/]+\/files$/, async (r) => { if (r.request().method() !== "PUT") return r.fallback(); const k = n++; if (k === 2) await new Promise((ok) => { hold = ok; }); return r.fulfill({ json: { ok: true, file: { id: "f" + k, name: names[k] || "a.png", size: 9 } } }); });
    const box = "#gfGloopyApp .cd-boxatt", row = () => p.evaluate((q) => { const el = document.querySelector(q); return { at: el.scrollLeft, room: el.scrollWidth - el.clientWidth }; }, box), left = () => p.waitForFunction((q) => !document.querySelector(q + " .is-up"), box);
    await p.setInputFiles("#gfGloopyApp #cdFile", [PIC, PIC, ...names.map(doc)]);
    await p.waitForFunction((q) => document.querySelectorAll(q + " .cd-pic").length === 2 && document.querySelectorAll(q + " .cd-file-chip").length === 3 && document.querySelectorAll(q + " .is-up").length === 1, box);
    const tiles = await p.evaluate((q) => [...document.querySelectorAll(q + " .cd-pic, " + q + " .cd-file-chip")].map((x) => { const r = x.getBoundingClientRect(); return { t: r.top, w: r.width, h: r.height, l: r.left, r: r.right }; }), box);
    for (const [k, t] of tiles.entries()) { assert.equal(t.w, 84); assert.equal(t.h, 84); assert.ok(Math.abs(t.t - tiles[0].t) < 1, "one row"); if (k) assert.equal(Math.round(t.l - tiles[k - 1].r), 8); }
    assert.deepEqual(await p.locator(box + " .cd-file-n").allInnerTexts(), ["Trip", "Budget.v2", "Passport"]);
    if (o === PHONE) {
      let r = await row(); assert.ok(r.room > 50); assert.ok(r.at > r.room - 3, "the newest is in view: " + JSON.stringify(r));
      await p.evaluate((q) => { document.querySelector(q).scrollLeft = 0; }, box); await p.type("#gfGloopyApp #cdIn", "hi"); await p.evaluate(() => window.GloopyView.attention());
      hold(); await left(); r = await row(); assert.equal(r.at, 0, "it stays where it was moved to");
    } else { hold(); await left(); }
    await p.click(box + ' [aria-label="Remove Trip.pdf"]'); assert.deepEqual(await p.locator(box + " .cd-file-n").allInnerTexts(), ["Budget.v2", "Passport"]);
    n = 0; names = ["a.png", "Plan.docx"]; await group("Travel", "Money"); await p.setInputFiles('.mg input[type="file"]', [PIC, doc("Plan.docx")]);
    await p.waitForFunction(() => document.querySelectorAll(".mg-files > span:not(.is-up)").length === 2);
    assert.equal(await p.locator(".mg-files > .is-pic img").evaluate((i) => i.complete && i.naturalWidth > 0), true); assert.deepEqual(await p.locator(".mg-files em").allInnerTexts(), ["Plan"]);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".mg-files > span")].map((x) => x.offsetWidth + "x" + x.offsetHeight)), ["84x84", "84x84"]);
    if (process.env.GSHOT) await p.locator(".mg-box").screenshot({ path: process.env.GSHOT + (o === PHONE ? "-p.png" : "-w.png") }); await end();
  }
});

test("H15-16 the + in a Mate's box and in a group's: Camera (phones only), Photos and Files, each asking for its own kind; the box's own list comes back", { skip }, async () => {
  const names = (p) => p.locator(".plus-menu button").allInnerTexts(), PIC = [{ name: "a.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }];
  const phone = await open({ ...PHONE, touch: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1" }), wide = await open();
  // (What the picker is asked for, as the page presses it: half a second later the box has its own list back, sooner than a busy computer looks.)
  for (const { p } of [phone, wide]) await p.evaluate(() => addEventListener("click", (e) => { const i = e.target; if (i.id === "cdFile") window.asked = { accept: i.getAttribute("accept"), camera: i.getAttribute("capture"), many: i.multiple }; }, true));
  try {
    for (const [p, rows] of [[phone.p, ["Camera", "Photos", "Files"]], [wide.p, ["Photos", "Files"]]]) {
      const was = await p.getAttribute("#gfGloopyApp #cdFile", "accept");
      for (const name of rows) {
        await p.click("#gfGloopyApp #cdAttach"); assert.deepEqual(await names(p), rows);
        const [m, b] = await p.evaluate(() => [".plus-menu", "#gfGloopyApp #cdAttach"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left }; }));
        assert.ok(m.b <= b.t && m.t >= 0 && m.l >= 0, "over the +, on the screen");
        const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click('.plus-menu button:has-text("' + name + '")')]);
        const now = await p.evaluate(() => { const a = window.asked; window.asked = null; return a; });
        if (name === "Camera") assert.deepEqual(now, { accept: "image/*", camera: "environment", many: false });
        if (name === "Photos") { assert.match(now.accept, /^image\/\*,video\//); assert.equal(now.camera, null); assert.equal(now.many, true); }
        if (name === "Files") { assert.match(now.accept, /\.pdf/); if (p === phone.p) assert.doesNotMatch(now.accept, /image|\.mp4|\.heic/); else assert.equal(now.accept, was); }
        assert.equal(await p.locator(".plus-menu").count(), 0, "it closes");
        await fc.setFiles(name === "Files" ? [] : PIC);
        await p.waitForFunction((w) => { const i = document.querySelector("#gfGloopyApp #cdFile"); return i.getAttribute("accept") === w && i.multiple && !i.hasAttribute("capture") && !i.dataset.plus; }, was);
      }
      assert.equal(await p.locator("#gfGloopyApp .cd-boxatt .cd-pic").count(), rows.length - 1);
    }
    const { p } = wide;
    await p.click("#gfGloopyApp #cdAttach"); await p.keyboard.press("Escape"); assert.equal(await p.locator(".plus-menu").count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement.id), "cdAttach");
    await p.click("#gfGloopyApp #cdAttach"); await p.keyboard.press("ArrowDown"); assert.equal(await p.evaluate(() => document.activeElement.textContent), "Files");
    await p.mouse.click(900, 60); assert.equal(await p.locator(".plus-menu").count(), 0);
    await wide.group("Travel", "Money"); await p.click('.mg [data-b="file"]'); assert.deepEqual(await names(p), ["Photos", "Files"]);
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click(".plus-menu button")]); assert.ok(fc.isMultiple());
  } finally { await phone.end(); await wide.end(); }
});
test("H15-17 the +: a row pressed soon after another asks for its own kinds, and the box has its own list back at the end", { skip }, async () => {
  const { p, end } = await open();
  // (All in one go in the page: half a second is short on a busy computer.)
  const x = await p.evaluate(async () => {
    const i = () => document.querySelector("#gfGloopyApp #cdFile"), now = () => ({ accept: i().getAttribute("accept"), many: i().multiple, plus: i().dataset.plus || "" }), was = now(), asked = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
    addEventListener("click", (e) => { if (e.target.id === "cdFile") { asked.push(now()); e.preventDefault(); } }, true);
    const press = (k) => { document.querySelector("#gfGloopyApp #cdAttach").click(); document.querySelector('.plus-menu [data-k="' + k + '"]').click(); };
    press("photos"); press("files"); press("photos"); press("photos"); await wait(900); const first = now(); press("files"); await wait(900); return { was, asked, first, last: now() };
  });
  const photos = { accept: "image/*,video/mp4,video/quicktime,video/webm", many: true, plus: "photos" }, files = { ...x.was, plus: "files" };
  assert.match(x.was.accept, /\.pdf/); assert.deepEqual(x.asked, [photos, files, photos, photos, files]); assert.deepEqual(x.first, x.was); assert.deepEqual(x.last, x.was); await end();
});
