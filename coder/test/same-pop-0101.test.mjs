// WHAT POPS UP LOOKS THE SAME IN CODER AND WITH THE MATES (2027-01-01): the small menus, the list over the message box, the black notes that go by
// themselves. In a real browser, with the page's own code and a stand-in server; no account, no AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { site } from "./phone-site.mjs";
import { phoneApi, GROUPS } from "./fixtures/phone-list.mjs";
import { pushesFor } from "../src/coder-push.mjs";

let chromium = null; try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
if (!chromium && process.env.CODER_TESTS_NEED_BROWSER) throw new Error("the browser is needed");
const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
let B = null; const browser = async () => (B = B || (await chromium.launch({ args: ["--no-sandbox"] }))); test.after(async () => { if (B) await B.close(); });
const T = Date.now(), CHATS = Array.from({ length: 30 }, (_, i) => ({ id: "x" + i, title: "Older chat number " + i, repo: "ana/shop", at: T - i * 7e6, status: "idle" }));
async function page(o = {}) {
  const f = phoneApi({ groups: o.groups ? GROUPS : null, chats: o.chats || CHATS, state: {} }), phone = !!o.phone;
  const s = await site(await browser(), { width: phone ? 390 : 1280, height: phone ? 844 : 800, touch: phone, dark: !!o.dark, api: async (k, y, q) => (o.api && (await o.api(k, y, q))) || f.api(k, y, q), list: true, ready: false, start: o.start || "/pages", init: o.init || "" }), p = s.page;
  await p.waitForSelector("#gfShell:not([hidden])", { state: "attached" }); return { p, end: async () => { assert.deepEqual(s.errors, []); await s.ctx.close(); } };
}
/** How a menu and its rows are drawn. */
const look = (p, sel) => p.evaluate((q) => { const m = [...document.querySelectorAll(q)].find((e) => e.getClientRects().length), c = getComputedStyle(m), rows = [...m.querySelectorAll('[role^="menuitem"]')], r = getComputedStyle(rows.find((x) => x !== document.activeElement && x.getAttribute("aria-checked") !== "true" && !x.matches(":hover"))), b = m.getBoundingClientRect(), del = rows.find((x) => /^Delete/.test(x.textContent));
  return { box: [c.borderRadius, c.padding, c.borderTopWidth, c.backgroundColor, c.color, c.boxShadow].join(" | "), row: [r.minHeight, r.padding, r.borderRadius, r.fontSize, r.fontWeight, r.fontFamily, r.backgroundColor].join(" | "), del: del && getComputedStyle(del).color, rows: rows.map((x) => x.textContent.trim()), signs: rows.map((x) => !!x.querySelector("svg")), inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, at: [b.right, b.top, b.bottom] }; }, sel);

test("SP1 a chat's ⋯ and a Mate's ⋯ are one menu: box, rows, signs and red Delete, light and dark; Pages' ⋯ too; each opens by its button and whole inside the window, also from the last row of a long list", skip, async () => {
  for (const dark of [false, true]) {
    const { p, end } = await page({ dark }); await p.waitForSelector("#gfRecents .gf-item");
    const row = (last) => p.evaluate((l) => { const b = document.querySelector("#gfRecents").getBoundingClientRect().bottom, all = [...document.querySelectorAll("#gfRecents .gf-item")].filter((x) => x.getBoundingClientRect().bottom <= b); return (l ? all.pop() : all[1]).dataset.chat; }, last);
    const open = async (id) => { await p.hover('.gf-item[data-chat="' + id + '"]'); await p.click('[data-rowmenu="' + id + '"]'); await p.waitForSelector(".gf-rowmenu"); return look(p, ".gf-rowmenu"); };
    const c = await open(await row(false)); assert.deepEqual(c.rows, ["Rename", "Pin", "Edit environment", "Archive", "Delete"]); assert.deepEqual(c.signs, c.rows.map(() => true)); assert.equal(c.inside, true);
    // (Opened with the mouse, the first arrow goes into it; Esc closes it and gives the button back.)
    const at = () => p.evaluate(() => document.activeElement.textContent.slice(0, 40)); await p.waitForTimeout(120); await p.keyboard.press("ArrowDown"); assert.equal(await at(), "Rename"); await p.keyboard.press("ArrowUp"); assert.equal(await at(), "Delete"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".gf-rowmenu") && document.activeElement.matches("[data-rowmenu]"), null, { timeout: 3000 });
    const low = await row(true), l = await open(low), b = await p.evaluate((id) => document.querySelector('[data-rowmenu="' + id + '"]').getBoundingClientRect().top, low); assert.equal(l.inside, true, "cut off at the end of the list"); assert.ok(l.at[2] <= b, "over its button");
    // (The row's own label, the chat's whole name, stays away while its menu is open: it lay over the first rows.)
    await p.hover(".gf-rowmenu [data-pin]"); await p.waitForTimeout(900); assert.equal(await p.locator(".cd-tipbox.show").count(), 0);
    await p.mouse.click(900, 700); await p.waitForSelector(".gf-rowmenu", { state: "detached", timeout: 3000 });
    await p.click(".cd-pgc-more"); const g = await look(p, ".cd-pgc-menu"); assert.deepEqual(g.rows.slice(0, 3), ["Open in new tab", "Share", "Copy link"]);
    // (Deleting a page is said as the Mates' Storage says it.)
    await p.click(".cd-pgc-menu [data-pg-del]"); assert.equal(await p.innerText(".cd-sure-ask .cd-sure-text"), "The page and its link go away for good."); await p.click(".cd-sure-ask .cd-sure-no"); await p.keyboard.press("Escape");
    await p.click('.gf-place[data-place="assistant"], .gf-tab[data-agent="gloopy"]'); await p.waitForSelector(".gls-more", { state: "attached" }); await p.hover('.gls-bot[data-gl="gloopy-rosa"]'); await p.click('.gls-more[data-more="gloopy-rosa"]'); const m = await look(p, ".gls-menu");
    for (const k of ["box", "row", "del"]) { assert.equal(c[k], m[k], k + ": a chat's and a Mate's"); assert.equal(g[k], m[k], k + ": a page's and a Mate's"); } assert.deepEqual(m.signs, [true, true]); assert.ok(/^22px \| 7px \| 0px/.test(m.box), m.box);
    await end();
  }
});

const CHAT = (T) => [{ type: "user", text: "The total in the cart looks wrong", at: T, turn: 1 }, { type: "done", text: "You’re right.", at: T, turn: 1 }];
/** Coder's chat, open, with a stand-in for the files an @ finds. */
async function chat(o = {}) {
  const project = { id: "c1", title: "My shop", repo: "ana/shop", branch: "coder/x", base: "main", status: "idle", createdAt: T, at: T }, events = CHAT(T);
  const s = await site(await browser(), { width: o.phone ? 390 : 1280, height: o.phone ? 844 : 800, touch: !!o.phone, dark: !!o.dark, project, events, api: async (k, y, q) => (/\/files\b/.test(k) ? { files: ["src/cards/", "src/cart.js", "src/cards/list.js"], folders: [] } : o.api ? o.api(k, y, q) : undefined), init: o.init || "" }), p = s.page;
  await p.waitForSelector("#gfApp #cdIn"); return { p, end: async () => { assert.deepEqual(s.errors, []); await s.ctx.close(); } };
}
test("SP2 the list over the box (/ and @) is the group's: box, rows, letters and the one you are on, as wide as the box and just over it", skip, async () => {
  for (const o of [{}, { dark: true }, { phone: true }]) {
    const how = (sel, row, on, box) => p.evaluate(([sel, row, on, box]) => { const m = document.querySelector(sel), c = getComputedStyle(m), a = m.getBoundingClientRect(), b = document.querySelector(box).getBoundingClientRect(), r = getComputedStyle([...m.querySelectorAll(row)].find((x) => !x.matches(on))), n = getComputedStyle(m.querySelector(on)), t = getComputedStyle(m.querySelector(on + " > b") || m.querySelector(on));
      return { box: [c.padding, c.borderRadius, c.border, c.backgroundColor, c.boxShadow].join(" | "), row: [r.padding, r.borderRadius, r.fontSize, r.fontFamily, r.color, r.backgroundColor].join(" | "), on: n.backgroundColor, bold: Number(t.fontWeight) >= 600, left: Math.round(a.left - b.left), gap: Math.round(b.top - a.bottom), right: Math.round(b.right - a.right) }; }, [sel, row, on, box]);
    let { p, end } = await chat(o); await p.focus("#gfApp #cdIn"); await p.keyboard.type("@ca"); await p.waitForSelector(".cd-mention-i.on"); await p.waitForTimeout(350); const at = await how(".cd-mention", ".cd-mention-i", ".on", "#gfApp #cdForm");
    await p.fill("#gfApp #cdIn", ""); await p.keyboard.type("/re"); await p.waitForSelector(".cd-slash .cd-mention-i.on"); await p.waitForTimeout(350); const sl = await how(".cd-mention", ".cd-mention-i", ".on", "#gfApp #cdForm"); await end();
    ({ p, end } = await page({ ...o, groups: true, start: "/gloopy" })); await p.waitForSelector('[data-group^="group-"], [data-gl^="group-"]', { state: "attached" }); await p.evaluate(() => document.querySelector('[data-group^="group-"], [data-gl^="group-"]').click()); await p.waitForSelector("#mgIn"); await p.focus("#mgIn"); await p.keyboard.type("@"); await p.waitForSelector(".mg-at:not([hidden])"); await p.waitForTimeout(350);
    const g = await how(".mg-at", "button", '[aria-selected="true"]', ".mg-box"); await end();
    for (const k of ["box", "row", "on", "bold", "left", "gap"]) { assert.equal(at[k], g[k], JSON.stringify(o) + " @ " + k); assert.equal(sl[k], g[k], JSON.stringify(o) + " / " + k); } assert.equal(at.right, 0); assert.equal(sl.right, 0);
  }
});
test("SP3 on a phone the gray behind an @name lies behind its words, also while the box opens, grows and closes", skip, async () => {
  const { p, end } = await chat({ phone: true }), off = () => p.evaluate(() => { const i = document.querySelector("#gfApp #cdIn").getBoundingClientRect(), h = document.querySelector("#gfApp .cd-in-hl:not(.cd-in-ut)").getBoundingClientRect(); return [Math.round(h.left - i.left), Math.round(h.top - i.top), Math.round(h.height - i.height)]; });
  await p.focus("#gfApp #cdIn"); await p.keyboard.type("@ca"); await p.waitForTimeout(700); assert.deepEqual(await off(), [0, 0, 0]);
  await p.keyboard.type("rt.js and a few more words, so that the box needs a second line for them"); await p.waitForTimeout(500); assert.deepEqual(await off(), [0, 0, 0]);
  await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(500); assert.deepEqual(await off(), [0, 0, 0]); await end();
});
test("SP4 the short black note is one: what voice mode and a shortcut say in Coder, Storage's, a payment account's and the phone apps': one look, over the box where there is one, one at a time, and gone by itself", skip, async () => {
  const note = (p) => p.evaluate(() => { const l = document.querySelectorAll(".mks-toast"), e = l[l.length - 1], c = getComputedStyle(e), r = e.getBoundingClientRect(), f = [...document.querySelectorAll(".cd-compose")].find((x) => x.getClientRects().length), b = f && f.getBoundingClientRect(), line = f && [...f.parentNode.querySelectorAll(":scope > :is(.cd-bgline, .cd-goalbar, .cd-loopline)")].map((x) => x.getBoundingClientRect()).filter((x) => x.height > 1).map((x) => x.top), top = b && Math.min(b.top, ...line); return { n: l.length, look: [c.borderRadius, c.padding, c.backgroundColor, c.color, c.fontSize, c.fontWeight, c.boxShadow].join(" | "), text: e.innerText.trim(), tick: !!e.querySelector("svg"), in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, over: b && Math.round(top - r.bottom), mid: b && Math.abs(r.left + r.width / 2 - b.left - b.width / 2) < 2, side: Math.round(r.left + r.right - innerWidth) }; });
  for (const o of [{}, { dark: true }, { phone: true }]) {
    const { p, end } = await chat(o), say = (t, no) => p.evaluate(([t, no]) => { window.MateSkills.ui.toast(t, no); }, [t, no]);
    await say("Deleted"); const m = await note(p); assert.deepEqual([m.text, m.tick, m.n, m.in, m.over, m.mid], ["Deleted", true, 1, true, 10, true]); assert.match(m.look, /^22px \| 11px 18px \|/); await p.waitForFunction(() => !document.querySelector(".mks-toast"), null, { timeout: 3000 });
    if (!o.phone) { await p.click("#gfApp #cdVoiceMode"); const v = await note(p); assert.deepEqual([v.text, v.tick, v.look, v.over, v.mid, v.n], ["Voice mode is coming soon", false, m.look, 10, true, 1]);
      await p.keyboard.press("Control+o"); await p.waitForSelector(".cd-keyhint"); const k = await note(p); assert.deepEqual([k.look, k.over, k.mid, k.n], [m.look, 10, true, 1]); assert.match(k.text, /Ctrl\+O/); }
    await p.evaluate(() => window.MateShop.told("link")); const s = await note(p); assert.deepEqual([s.text, s.tick, s.look, s.n, s.in, s.over], ["Link is connected. Your Mates can use it for your orders.", true, m.look, 1, true, 10]); await p.waitForTimeout(2600); assert.equal(await p.locator(".mks-toast").count(), 1, "a whole sentence stays longer"); await end();
  }
  // (On a page with no box it stands at the bottom; a long one keeps to the window, at 320 px too.)
  const { p, end } = await page({ phone: true }); await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(() => window.MateSkills.ui.toast("The payment account wasn’t connected. Try again from the Vault, Cards.", true)); const w = await note(p); assert.equal(w.in, true); assert.ok(Math.abs(w.side) <= 2); await end();
});
test("SP5 a notification says the same of the same moment: a Mate and Coder that wait for a yes both need your OK", () => {
  const ok = (events, meta) => pushesFor(events, meta, T)[0].title;
  assert.equal(ok([{ type: "approval", step: "Send the email" }], { kind: "gloopy", name: "Rosa" }), "Rosa needs your OK");
  for (const e of [{ type: "permission", tool: "bash", lines: ["npm test"] }, { type: "approval", step: "Linear: create_issue", kind: "connector" }]) assert.equal(ok([e], { title: "Fix the cart" }), "Coder needs your OK · Fix the cart");
});
