// MATE ON THE PHONE, THE PAGE'S PART (2026-12-25; public/phone-tools.js): doing what was asked, once; the phone's own question; the
// cards; "This phone" in Settings; what comes from other apps. The real page in a real browser; the phone and the server are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw, misfits } from "./phone-site.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";
import { phonePlugin, phoneServer, ask } from "./fixtures/phone-tools.mjs";
import { phoneApi, MATES } from "./fixtures/phone-list.mjs";

const skip = { ...noPw, timeout: 90000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
async function app({ android = false, plugin = {}, server = {}, api = null, web = false, start = "/gloopy", ...o } = {}) {
  const s = phoneServer(server), g = phoneApi({ state: { running: false } });
  const x = await site(await browser(), { width: 393, height: 852, start, ready: false, ...(web ? {} : { ua: android ? ANDROID_UA : IOS_UA, init: shell() + (plugin ? phonePlugin(plugin) : "") }), api: async (k, b, u) => { const a = (api && api(k, b, u)) || s.api(k, b) || g.api(k, b, u); return a; }, ...o });
  const p = x.page; p.setDefaultTimeout(9000);
  const until = async (f, what) => { for (let i = 0; i < 120; i++) { if (await f()) return; await p.waitForTimeout(100); } throw new Error("never: " + what); };
  return { ...x, p, s, until, calls: (n) => p.evaluate((q) => window.__native.of("PhoneTools." + q), n) };
}
const FITS = { wide: 0, out: [], small: [] };
const CAL = ask(1, "calendar.add", { title: "Dentist", start: "2026-12-29T09:00" }, "add “Dentist” to your calendar");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test("PP1 asked of this phone: taken, the phone's own question the first time, done once, answered once", skip, async () => {
  const a = await app({ server: { asks: [CAL] } });
  await a.until(() => a.s.of("answer").length, "an answer");
  assert.deepEqual(a.s.posts.map((x) => x[0]).slice(0, 4), ["beat", "take", "more", "answer"]);
  assert.deepEqual(a.s.of("answer")[0].result, { id: "E1" }); assert.deepEqual(await a.calls("act"), [{ act: "calendar.add", args: CAL.args }]); assert.deepEqual(await a.calls("allow"), [{ thing: "calendar" }]);
  const b = a.s.of("beat")[0]; assert.match(b.id, /^[a-f0-9]{16}$/); assert.match(b.key, /^[a-f0-9]{64}$/); assert.equal(b.things.calendar, "ask");
  a.s.taken.clear(); await a.p.waitForTimeout(4600); assert.equal((await a.calls("act")).length, 1, "given again by mistake: not done twice"); assert.deepEqual(a.errors, []); await a.ctx.close();
});
test("PP2 refused by the person or by the phone: said to Mate, with the way to the phone's settings; switched off here: never touched", skip, async () => {
  const a = await app({ plugin: { says: "denied" }, server: { asks: [CAL] } });
  await a.until(() => a.s.of("answer").length, "an answer"); assert.equal(a.s.of("answer")[0].error, "denied"); assert.equal((await a.calls("act")).length, 0);
  await a.p.click(".gf-ph-toast button"); assert.equal((await a.calls("openSettings")).length, 1); await a.ctx.close();
  const b = await app({ plugin: { things: { calendar: "on" }, fail: "repeats" }, server: { asks: [CAL] } }); await b.until(() => b.s.of("answer").length, "an answer"); assert.equal(b.s.of("answer")[0].error, "repeats"); await b.ctx.close();
});
test("PP3 a photo: a card first; Not now is an answer; a picked one is made smaller and sent; taken back while it shows: the card goes", skip, async () => {
  const PH = ask(2, "photo.ask", { why: "the label on the back of the router" }, "get a photo");
  const a = await app({ server: { asks: [PH] } }); await a.p.waitForSelector(".gf-pt"); assert.match(await a.p.textContent(".gf-pt"), /Mate asks for a photo.*the label on the back of the router/); assert.deepEqual(await misfits(a.p), FITS);
  const [fc] = await Promise.all([a.p.waitForEvent("filechooser"), a.p.click('.gf-pt [data-k="yes"]')]); await fc.setFiles({ name: "IMG_1.png", mimeType: "image/png", buffer: PNG });
  await a.until(() => a.s.of("answer").length, "the photo"); assert.match(a.s.of("answer")[0].result.photo, /^data:image\/jpeg;base64,/); assert.equal(await a.p.locator(".gf-pt").count(), 0); await a.ctx.close();
  const b = await app({ server: { asks: [PH] } }); await b.p.click('.gf-pt [data-k="no"]'); await b.until(() => b.s.of("answer").length, "a no"); assert.equal(b.s.of("answer")[0].error, "declined"); await b.ctx.close();
  const c = await app({ server: { asks: [PH] } }); await c.p.waitForSelector(".gf-pt"); c.s.mine = []; await c.until(async () => !(await c.p.locator(".gf-pt").count()), "the card gone"); assert.equal(c.s.of("answer").length, 0); await c.ctx.close();
  // The phone closed the app under its camera: the card comes back.
  const d = await app({ server: { mine: [PH] } }); await d.p.waitForSelector(".gf-pt"); assert.equal(d.s.of("take").length, 0); await d.ctx.close();
});
test("PP4 what waited while the phone was away: nothing by itself; Do it now does it, Not now lets it go", skip, async () => {
  const a = await app({ plugin: { things: { calendar: "on" } }, server: { later: [CAL] } }); await a.p.waitForSelector(".gf-pt"); await a.p.waitForTimeout(500); assert.equal((await a.calls("act")).length, 0);
  await a.p.dblclick('.gf-pt [data-k="yes"]').catch(() => {}); await a.until(() => a.s.of("answer").length, "done"); assert.equal(a.s.of("take")[0].later, true); assert.equal(a.s.of("take").length, 1); assert.equal((await a.calls("act")).length, 1); await a.ctx.close();
  const b = await app({ server: { later: [CAL] } }); await b.p.click('.gf-pt [data-k="no"]'); await b.until(() => b.s.of("decline").length, "a no"); assert.equal((await b.calls("act")).length, 0); await b.ctx.close();
});
const openIt = async (a) => { await a.p.waitForFunction(() => window.GloopyView && window.GloopyView._state.project); await a.p.evaluate(() => window.CoderPage.open("mate-settings")); await a.p.click('[data-gs-page="phone"]'); await a.p.waitForSelector(".gls-set .cd-gset-row, .gls-set .gls-sub, .gls-set .gls-err"); };
const PHONES = [{ id: "b".repeat(16), platform: "android", name: "Old Pixel", things: { calendar: "on", contacts: "off" }, seen: Date.now() - 3 * 3600e3, open: false }];
test("PP5 This phone, in Settings: each thing with its switch and state; off is told to the server; Allow asks the phone; another phone can be removed", skip, async () => {
  const a = await app({ plugin: { things: { calendar: "on", contacts: "denied", reminders: "ask" } }, server: { phones: PHONES } }); await openIt(a); const t = () => a.p.textContent(".gls-set");
  await a.p.waitForSelector("[data-pt-gone]"); assert.equal(await a.p.locator("[data-pt]").count(), 7); assert.equal(await a.p.locator('[data-pt][role="switch"]:checked').count(), 7); assert.match(await t(), /Not allowed in this phone’s settings/); assert.match(await t(), /Old Pixel.*Last open 3 h ago · Calendar/);
  await a.p.click("[data-pt-open]"); assert.equal((await a.calls("openSettings")).length, 1); assert.equal(await a.p.locator('[data-pt="contacts"]').isChecked(), true, "the button beside a switch leaves it alone");
  await a.p.click('[data-pt-allow="reminders"]'); await a.p.waitForFunction(() => !document.querySelector('[data-pt-allow="reminders"]'));
  await a.p.click('[data-pt="calendar"]'); await a.until(() => a.s.of("beat").some((b) => b.things.calendar === "off"), "told the server"); assert.match(await t(), /Off for Mate/);
  await a.p.click("[data-pt-gone]"); await a.p.waitForFunction(() => !document.querySelector("[data-pt-gone]")); assert.deepEqual(await misfits(a.p), FITS); assert.deepEqual(a.errors, []); await a.ctx.close();
  const d = await app({ android: true }); await openIt(d); await d.p.waitForSelector("[data-pt]"); assert.match(await d.p.textContent(".gls-set"), /Android has no reminders list/); assert.equal(await d.p.locator('[data-pt="reminders"]').count(), 0); await d.ctx.close();
});
test("PP6 on the website: your phones, none yet, and one that can't be read; an app from before this says to update", skip, async () => {
  const a = await app({ web: true, server: { phones: PHONES } }); await openIt(a); await a.p.waitForSelector("[data-pt-gone]"); assert.match(await a.p.textContent(".cd-gset-pt"), /Your phone/); assert.equal(await a.p.locator("[data-pt]").count(), 0); assert.equal(a.s.posts.length, 0, "the website never asks as a phone"); await a.ctx.close();
  const b = await app({ web: true }); await openIt(b); await b.p.waitForFunction(() => /it shows here/.test(document.querySelector(".gls-set").textContent)); await b.ctx.close();
  let up = false; const c = await app({ web: true, api: (k) => (!up && /gloopy\/phone$/.test(k) ? [500, {}] : undefined) }); await openIt(c); await c.p.waitForSelector("[data-pt-again]"); assert.match(await c.p.textContent(".gls-set"), /could not be read/); up = true; await c.p.click("[data-pt-again]"); await c.p.waitForFunction(() => /it shows here/.test(document.querySelector(".gls-set").textContent)); await c.ctx.close();
  const d = await app({ plugin: null }); await openIt(d); assert.match(await d.p.textContent(".gls-set"), /Update Go Farther on this phone/); await d.ctx.close();
});
const box = (a) => a.p.evaluate(() => (document.querySelector("#gfGloopyApp #cdIn") || {}).value || "");
const sent = (a) => a.posts.filter((x) => /\/message$/.test(x[0]));
test("PP7 shared from another app: which Mate, then in its box, never sent by itself, whatever it says", skip, async () => {
  const a = await app({ plugin: { intake: [{ kind: "share", text: "https://a.example/recipe", files: [{ name: "note.txt", type: "text/plain", data: Buffer.from("hi").toString("base64") }], send: true }] } });
  await a.p.waitForSelector(".gf-pt-sheet"); assert.equal(await a.p.locator("[data-m]").count(), MATES().length); assert.deepEqual(await misfits(a.p), FITS); await a.p.click('[data-m="gloopy-rosa"]');
  await a.until(async () => (await box(a)) === "https://a.example/recipe", "in the box"); assert.equal(await a.p.evaluate(() => window.GloopyView.onScreen()), "gloopy-rosa"); await a.p.waitForTimeout(500); assert.equal(sent(a).length, 0); assert.equal((await a.calls("intake")).length >= 1, true); assert.deepEqual(a.errors, []); await a.ctx.close();
});
test("PP8 a question from the iPhone's own Siri or Shortcuts goes by itself; the same on an Android, or with something already typed, only fills the box", skip, async () => {
  const q = [{ kind: "ask", text: "What is on today?", mate: "gloopy-inbox", send: true }];
  const a = await app({ plugin: { intake: q } }); await a.until(() => sent(a).length, "sent"); assert.match(sent(a)[0][0], /gloopy-inbox/); assert.equal(sent(a)[0][1].text, "What is on today?"); assert.equal(sent(a).length, 1); await a.ctx.close();
  const b = await app({ android: true, plugin: { intake: q } }); await b.until(async () => (await box(b)) === "What is on today?", "in the box"); await b.p.waitForTimeout(500); assert.equal(sent(b).length, 0);
  await b.p.evaluate(() => window.__phone.give([{ kind: "ask", text: "And tomorrow?", mate: "gloopy-inbox", send: true }])); await b.until(async () => (await box(b)) === "What is on today?\nAnd tomorrow?", "added"); await b.ctx.close();
});
test("PP9 signing out: this phone leaves the account's list, and its id, switches and names go", skip, async () => {
  const a = await app({ start: "/gloopy" }); await a.until(() => a.s.of("beat").length, "a beat"); const id = a.s.of("beat")[0].id;
  await a.p.evaluate(async () => { localStorage.setItem("gf_phone_off", '["calendar"]'); await window.gfPhone.signingOut(); }); assert.equal(a.s.of("leave")[0].id, id); assert.deepEqual(await a.p.evaluate(() => [localStorage.getItem("gf_phone_me"), localStorage.getItem("gf_phone_off")]), [null, null]); assert.deepEqual((await a.calls("mates")).at(-1), { list: [] });
  const n = a.s.of("beat").length; await a.p.waitForTimeout(4500); assert.equal(a.s.of("beat").length, n, "silent afterwards"); await a.ctx.close();
});
test("PP10 no Mate for this account, or no network: asked less and less, and nothing breaks", skip, async () => {
  const a = await app({ server: { status: 503 } }); let n = 0; a.p.on("request", (r) => { if (/phone\/beat/.test(r.url())) n++; }); await a.p.waitForTimeout(6000); assert.ok(n <= 2, String(n)); assert.equal(await a.p.locator(".gf-pt").count(), 0); await a.ctx.close();
});

test("PP11 Settings on a phone: the whole screen under Back, one part that scrolls, no border and no second X; the chosen tab in view; the steps are one line of words at every width", skip, async () => {
  const at = Date.now(), JOB = [{ type: "user", text: "Add the dentist", at }, { type: "bash", id: "a1", tool: "phone_calendar", verb: "Phone", command: "add “Dentist” to your calendar", at }, { type: "result", id: "a1", code: 0, output: "Added.", at }, { type: "bash", id: "a2", tool: "bash", command: "ls", at }, { type: "result", id: "a2", code: 0, output: "a", at }, { type: "done", text: "Done.", at }];
  const api = (k) => (/^GET .*\/projects\/gloopy-rosa$/.test(k) ? { project: { id: "gloopy-rosa", title: "Rosa", name: "Rosa", kind: "gloopy", agent: "gloopy", turn: 1, status: "idle" }, events: JOB, messages: [], queue: [] } : undefined);
  for (const [w, h] of [[393, 852], [320, 568], [740, 360], [1280, 800]]) {
    const wide = w > 760, a = await app({ width: w, height: h, web: wide, api, plugin: { things: { calendar: "on", contacts: "denied" } }, server: { phones: PHONES } }), { p } = a;
    await p.waitForFunction(() => window.GloopyView && window.GloopyView._state.project); await p.evaluate(() => window.GloopyView.give("gloopy-rosa", { text: "", files: [], send: false }));
// (The tool line, 2026-12-30: words only in the chat; no icon of its own for a phone step.)
    await p.waitForFunction(() => document.querySelector("#gfGloopyApp .tl"), null, { polling: 100 }); assert.match(await p.locator("#gfGloopyApp .tl").first().innerText(), /ran 1 command/i); assert.equal(await p.locator("#gfGloopyApp .cd-sic").count(), 0);
    await openIt(a); await p.waitForTimeout(300);
    const m = await p.evaluate(() => { const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return [b.left, b.right, b.top, b.bottom].map(Math.round); }, box = document.querySelector(".cd-gset"), page = document.querySelector("#gfGloopyApp > .cd-page, .cd-page"), body = document.querySelector(".cd-gset-body");
      return { box: r(".cd-gset"), bar: r(".cd-set-hd"), list: document.querySelectorAll(".cd-set-nav").length, nav: r(".cd-gset-nav"), on: r(".cd-gset-navb.is-on"), line: getComputedStyle(box).borderTopWidth, x: document.querySelector(".cd-gset-x").getClientRects().length, page: page.scrollHeight - page.clientHeight, body: body.scrollHeight > body.clientHeight, w: innerWidth, h: innerHeight }; });
    if (wide) { assert.equal(m.list, 1); assert.equal(m.x, 0, "the arrow closes it"); await a.ctx.close(); continue; }
    assert.ok(m.box[0] >= 16 && Math.abs(m.box[0] - (m.w - m.box[1])) <= 1, w + " " + JSON.stringify(m)); assert.ok(m.box[2] >= m.bar[3], "under the title"); assert.equal(m.line, "0px"); assert.equal(m.x, 0); assert.ok(m.page > 0 && !m.body, "one part scrolls: the page");
    const seen = (t) => assert.ok(t.on[0] >= t.nav[0] && t.on[1] <= t.nav[1], w + " the chosen tab is in view " + JSON.stringify(t)); seen(m);
    // Scrolled down, a switch keeps the place; another page starts at its top, its tab in view.
    await p.$eval(".cd-set-page", (e) => { e.scrollTop = 60; }); await p.evaluate(() => document.querySelector('.cd-gset-navb[data-gs-page="memory"]').click()); await p.waitForSelector("#gls-memory"); await p.waitForTimeout(200);
    const v = await p.evaluate(() => { const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; }; return { on: r(".cd-gset-navb.is-on"), nav: r(".cd-gset-nav"), top: document.querySelector(".cd-set-page").scrollTop }; }); seen(v); assert.equal(v.top, 0);
    assert.deepEqual(await misfits(p), FITS); await p.click(".cd-set-back"); await p.waitForSelector(".cd-gset", { state: "detached" }); assert.deepEqual(a.errors, []); await a.ctx.close();
  }
});
