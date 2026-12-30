// EACH CHAT ITS OWN BOX, AND SMALL SCREENS (2026-12-25): what is typed or attached stays with its chat, New chat included, for Coder and
// Mate, on a phone and wide; the new chat's two tabs whole on a small phone; the row to type into Mate's screen in sight with the phone
// on its side. A real browser; the server is a stand-in, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw, misfits } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";

const skip = { ...noPw, timeout: 180000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const SIZES = [[393, 852, true], [1280, 800, false]];
async function open({ start = "/", w = 393, h = 852, touch = true, dark = false, init = "", answer } = {}) {
  const { api, st } = phoneApi({ answer: (k, b, u, s) => (answer ? answer(k, b, u, s) : undefined) }), x = await site(await browser(), { width: w, height: h, touch, dark, start, api, ready: false, init: (start === "/" ? "localStorage.gf_last_place || localStorage.setItem('gf_last_place', 'coder');" : "") + init, who: "u1" }), p = x.page;
  p.setDefaultTimeout(20000); await p.waitForSelector(start === "/" ? '.gf-item[data-chat="c3"]' : '[data-gl="gloopy-rosa"]', { state: "attached" });
  const here = () => p.evaluate(() => { if (window.gfPhoneUI && window.gfPhoneUI.listOpen()) window.dispatchEvent(new CustomEvent("gf:side", { detail: false })); });
  // (By the page's own buttons, from the list on a phone.)
  const go = async (sel, seen) => { await p.evaluate((s) => document.querySelector(s).click(), sel); await here(); await p.waitForFunction(seen); await p.waitForTimeout(150); };
  const box = () => p.evaluate(() => { const r = document.querySelector("#gfGloopyApp:not([hidden]) #cdIn") ? document.querySelector("#gfGloopyApp") : document.querySelector("#gfApp"); const b = r.querySelector("#cdNlIn, #cdIn"); return [b.value, r.querySelectorAll(".cd-compose img").length]; });
  const pic = async (root) => { const f = p.locator(root + " #cdFile, " + root + " input[type=file]").first(); const n = await p.locator(root + " .cd-compose img").count(); await f.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG }); await p.waitForFunction(([r, k]) => document.querySelectorAll(r + " .cd-compose img").length > k, [root, n]); };
  return { ...x, p, st, go, box, pic, here, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const inChat = (t) => `(() => { const o = document.querySelector("#gfApp"); return !!o.querySelector("#cdIn") && o.innerText.includes(${JSON.stringify(t)}); })()`;
const C3 = ['.gf-item[data-chat="c3"]', inChat("Please do it: Make the contact form")], C4 = ['.gf-item[data-chat="c4"]', inChat("Please do it: Speed up")], NEW = ["#cdSideNew", '!!document.querySelector("#cdNlIn")'];

test("PX1 Coder: words and a picture not sent stay with their chat; New chat starts empty and keeps its own; both are back, over a reload too (words)", skip, async () => {
  for (const [w, h, touch] of SIZES) {
    const x = await open({ w, h, touch }), { p, go, box } = x;
    await go(...C3); await p.fill("#cdIn", "for the form"); await x.pic("#gfApp"); assert.deepEqual(await box(), ["for the form", 1]);
    await go(...NEW); assert.deepEqual(await box(), ["", 0], w + " New chat starts empty");
    await p.fill("#cdNlIn", "a new idea"); await x.pic("#gfApp");
    await go(...C4); assert.deepEqual(await box(), ["", 0], "nor does another chat get New chat's");
    await go(...C3); assert.deepEqual(await box(), ["for the form", 1]);
    await go(...NEW); assert.deepEqual(await box(), ["a new idea", 1]); await go(...NEW); assert.deepEqual(await box(), ["a new idea", 1], "pressed twice");
    await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector('.gf-item[data-chat="c3"]', { state: "attached" }); await p.waitForTimeout(600);
    await go(...C3); assert.equal((await box())[0], "for the form"); await go(...NEW); assert.equal((await box())[0], "a new idea"); await x.end();
  }
});

test("PX2 Coder: a new chat's first message leaves no copy behind, and the open chat's draft stays; one that can't start comes back to New chat, whatever was opened meanwhile", skip, async () => {
  let fail = true, wait = null, said = 0; const made = { id: "n1", title: "", repo: "", scratch: true, status: "idle", mode: "default", turn: 1, at: Date.now() };
  const x = await open({ answer: (k) => { if (k === "POST /projects") return Promise.resolve(wait).then(() => (fail ? [500, { error: "No room right now." }] : { ok: true, project: made })); if (k === "GET /projects/n1") return { project: made, events: [], messages: [], queue: [] }; if (/^POST \/projects\/n1\/message/.test(k)) return said++, { ok: true, project: { ...made, status: "running" } }; if (k === "GET /projects/n1/state") return { running: false, events: [], next: 0, project: made }; } }), { p, go, box } = x;
  await go(...C3); await p.fill("#cdIn", "draft of c3"); await go(...NEW); await p.fill("#cdNlIn", "first words"); await p.press("#cdNlIn", "Enter"); await p.click("#cdNlForm [type=submit]").catch(() => {});
  await p.waitForSelector("#cdNlErr"); assert.equal((await box())[0], "first words");
  // Another chat opened while it is being made: that chat's words stay, the first message goes in the chat it made (2026-12-26; it waited in its box).
  let on; wait = new Promise((r) => { on = r; }); fail = false; await p.click("#cdNlForm [type=submit]"); await p.waitForTimeout(200); await go(...C3); assert.equal((await box())[0], "draft of c3");
  on(); await p.waitForSelector('.gf-item[data-chat="n1"]', { state: "attached" }); await p.waitForTimeout(300); assert.equal((await box())[0], "draft of c3");
  await go(...NEW); assert.equal((await box())[0], "", "no second copy in New chat"); await go('.gf-item[data-chat="n1"]', '!!document.querySelector("#gfApp #cdIn")'); assert.deepEqual([(await box())[0], said], ["", 1]);
  await go(...C3); assert.equal((await box())[0], "draft of c3"); await x.end();
});

test("PX3 Mate: each one keeps its words and picture; the words are back after a reload", skip, async () => {
  const at = (n) => `(document.querySelector("#gfGloopyApp .gls-me b, #gfGloopyApp .gls-head .ph-who b") || {}).textContent === "${n}" && !!document.querySelector("#gfGloopyApp #cdIn")`;
  for (const [w, h, touch] of SIZES) {
    const x = await open({ start: "/gloopy", w, h, touch }), { p, go, box } = x, R = ['[data-gl="gloopy-rosa"]', at("Rosa")], I = ['[data-gl="gloopy-inbox"]', at("Inbox")];
    await go(...R); await p.fill("#gfGloopyApp #cdIn", "ask the shop"); await x.pic("#gfGloopyApp"); await go(...I); assert.deepEqual(await box(), ["", 0]); await p.fill("#gfGloopyApp #cdIn", "read mail");
    await go(...R); assert.deepEqual(await box(), ["ask the shop", 1]); await go(...I); assert.deepEqual(await box(), ["read mail", 0]);
    await p.waitForTimeout(100); await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector('[data-gl="gloopy-rosa"]', { state: "attached" }); await p.waitForTimeout(500);
    await go(...R); assert.equal((await box())[0], "ask the shop"); await go(...I); assert.equal((await box())[0], "read mail"); await x.end();
  }
});

test("PX4 a new Coder chat's two tabs are whole on a small phone and with large words, light and dark; Cloud under the box is a label", skip, async () => {
  for (const [w, h, big, dark] of [[320, 568, "", false], [320, 568, "", true], [320, 640, "#gfApp .cd-nl-ptab{font-size:21px!important}", false], [393, 852, "", false], [393, 852, "#gfApp .cd-nl-ptab{font-size:21px!important}", true], [1280, 800, "", false]]) {
    const x = await open({ w, h, dark, touch: w < 800 }), { p } = x; if (big) await p.addStyleTag({ content: big }); await x.go(...NEW);
    const t = await p.$$eval(".cd-nl-ptab .cd-ell", (l) => l.map((e) => [e.textContent, e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1])); assert.deepEqual(t, [["GitHub repository", true], ["Start from scratch", true]], w + big); assert.deepEqual((await misfits(p)).out, []);
    if (w < 800) { assert.equal(await p.locator('#gfApp [data-ro="coder"]').count(), 0, "nothing under the box on a phone (2026-12-30)"); await x.end(); continue; }
    const l = p.locator('#gfApp [data-ro="coder"]'); assert.equal((await l.innerText()).trim(), "Cloud"); assert.equal(await l.locator("button").count(), 0); await x.end();
  }
});

test("PX5 the phone on its side with control of Mate's screen: the typing row, its keys and Hand it back are in sight without scrolling, a big phone, a small one and the keyboard up included", skip, async () => {
  for (const [w, h, dark] of [[740, 360, false], [740, 360, true], [568, 320, false], [740, 230, false], [852, 393, false], [852, 393, true], [393, 852, false], [320, 568, false]]) {
    const x = await open({ start: "/gloopy", w, h, dark }), { p } = x; await x.go('[data-gl="gloopy-travel"]', '!!document.querySelector("#gfGloopyApp #cdIn")');
    if (w <= 760) await p.click("#cdMini"); else await p.click("#cdPc"); await p.click("#cdWebTake"); await p.waitForSelector("#cdWebGive");
    const m = await p.evaluate(() => { const on = (e) => { const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight + 1 && !!a && (a === e || e.contains(a)); }; return [...document.querySelectorAll("#cdWebType, .cd-scr-touch button")].map((e) => [e.id || e.textContent, on(e)]); });
    assert.equal(m.length, 7); assert.deepEqual(m.filter((y) => !y[1]), [], w + "x" + h); assert.ok(await p.locator("#cdWebGive").evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), w + "x" + h + " Hand it back");
    assert.deepEqual((await misfits(p)).out, []); assert.equal(await p.locator(".cd-scr-touch").count(), 1); assert.ok(await p.locator("#cdWebType").evaluate((e) => e.getBoundingClientRect().left >= 8), "not against the edge"); await x.end();
  }
});
