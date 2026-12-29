// MATES: THE BAR OF TABS, THE + PANEL, NEW GROUP, WHAT OPENS FIRST, A MATE'S SETTINGS AND SHARE (2026-12-26). The real page over a
// stand-in server, at a computer's and a phone's size. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
import { IOS_UA } from "./fixtures/phone-shell.mjs";
import { oneSite } from "./fixtures/one-site.mjs";

const NOW = Date.now(), H = 36e5;
const main = (o = {}) => ({ id: "gloopy-main", name: "Mate", look: { shape: "drip", color: "yellow" }, status: "idle", at: NOW, last: "", turn: 0, job: "", ...o });
const mate = (id, name, shape, color, h, o = {}) => ({ id: "gloopy-" + id, name, look: { shape, color: "pick-" + color }, status: "idle", at: NOW - h * H, last: "A word from " + name, turn: 1, job: "", ...o });
const THREE = () => [mate("rosa", "Rosa", "bunny", "pink", 2, { sound: { voice: "eve", lang: "pt", speed: 1.2 } }), mate("money", "Money", "robot", "teal", 1), mate("inbox", "Inbox", "cat", "blue", 3), main()];
const GROUP = (h) => ({ id: "group-0123456789ab", group: true, name: "Miami trip", at: NOW - h * H, status: "idle", members: [{ id: "gloopy-rosa", name: "Rosa", look: { shape: "bunny" } }, { id: "gloopy-money", name: "Money", look: { shape: "robot" } }], working: "", needs: "", last: "Money: all set" });
/** The page on Mates. `mates`: a list that the test may change; `posts`: what was sent. */
async function open(b, { phone = false, mates = THREE(), groups = [], start = "/gloopy", answer = () => undefined, ...o } = {}) {
  const posts = [];
  const { api } = phoneApi({ mates: () => (mates.length ? mates : [main()]), chats: () => [], groups: () => groups, answer: (k, body, u, st) => {
    if (!k.startsWith("GET")) posts.push([k, body]);
    const a = answer(k, body, u, st); if (a !== undefined) return a;
    if (/^DELETE \/projects\/gloopy-/.test(k)) { const id = k.split("/")[2], i = mates.findIndex((m) => m.id === id); if (id === "gloopy-main") mates[i] = main({ name: mates[i].name, job: mates[i].job }); else mates.splice(i, 1); return { ok: true }; }
    if (/^GET \/projects\/gloopy-main$/.test(k)) { const g = mates.find((m) => m.id === "gloopy-main") || main(); return { project: { ...g, title: g.name, kind: "gloopy", agent: "gloopy" }, events: g.last ? [{ type: "user", text: "Hi", at: g.at }, { type: "done", text: g.last, at: g.at }] : [], messages: [], queue: [] }; }
    return undefined;
  } });
  const x = await site(b, { ...(phone ? { width: 393, height: 852, ua: IOS_UA } : { width: 1280, height: 800, touch: false }), start, api, ready: false, reduced: true, ...o });
  await x.page.waitForSelector("#gfGloopyApp.gls :is(#cdForm, .gls-start)", { state: "attached" }); await x.page.waitForTimeout(500);
  return { ...x, p: x.page, posts, mates };
}
const at = (p) => p.evaluate(() => (window.gfMateGroups && document.querySelector(".mg .mg-t b, .mg .mg-t") && document.querySelector(".mg") ? "group:" + document.querySelector(".mg").getAttribute("aria-label") : window.GloopyView._state.project ? window.GloopyView._state.project.id : ""));
const names = (p) => p.$$eval("#gfRecents .gls-bot", (l) => l.map((e) => e.querySelector("b").textContent));
const box = (p, s) => p.$eval(s, (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
const css = (p, s, k) => p.$eval(s, (e, k) => getComputedStyle(e)[k], k);
const run = (name, f) => test(name, { ...skip, timeout: 240_000 }, async () => { const b = await chromium.launch(); try { await f(b); } finally { await b.close(); } });

run("1. on the website the tabs are one grey bar with the + outside it, the same in Coder; Screen control is a cursor, for the desktop apps only", async (b) => {
  const x = await open(b), { p } = x;
  assert.deepEqual(await box(p, ".gf-rail"), [16, 16, 188, 44]); assert.equal(await css(p, ".gf-rail", "backgroundColor"), "rgb(233, 233, 233)");
  assert.equal(await css(p, ".gf-tab.on", "backgroundColor"), "rgb(255, 255, 255)"); assert.notEqual(await css(p, ".gf-tab.on", "boxShadow"), "none");
  const w = await p.$$eval(".gf-tab", (l) => l.filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().width))); assert.ok(w.length === 3 && Math.max(...w) - Math.min(...w) <= 1, w.join());
  assert.deepEqual(await box(p, "#glsNew"), [227, 22, 32, 32]);
  assert.equal(await p.$eval("#gfTabScreen path", (e) => e.getAttribute("d")), "M5 3.5l14.2 7.1-6.1 2-2.3 6.2z"); assert.equal(await p.getAttribute("#gfTabScreen", "aria-disabled"), "true");
  assert.match(await p.getAttribute("#gfTabScreen", "aria-label"), /only in the desktop apps/);
  await p.click('.gf-tab[data-agent="coder"]'); await p.waitForTimeout(300);
  assert.deepEqual(await box(p, ".gf-rail"), [16, 16, 188, 44]); assert.equal(await css(p, '.gf-tab[data-agent="coder"]', "backgroundColor"), "rgb(255, 255, 255)");
  assert.deepEqual(x.errors, []); await x.ctx.close();
  // Dark: the picked one is lighter than the bar.
  const d = await open(b, { dark: true }); const lum = async (s) => Number((await css(d.p, s, "backgroundColor")).match(/\d+/)[0]);
  assert.ok((await lum(".gf-tab.on")) > (await lum(".gf-rail")) + 10); await d.ctx.close();
});

run("2. in the desktop app the bar is the same one, and the picked place is white in it", async (b) => {
  const x = await oneSite(b, { dark: false, gloopy: {}, platform: "darwin", width: 1280, height: 800 }), { p } = x;
  assert.deepEqual(await box(p, ".gf-places"), [16, 16, 188, 44]); assert.equal(await css(p, ".gf-places", "backgroundColor"), "rgb(233, 233, 233)");
  assert.equal(await css(p, ".gf-place[aria-current]", "backgroundColor"), "rgb(255, 255, 255)");
  assert.equal(await p.$eval('.gf-place[data-place="screen"] path', (e) => e.getAttribute("d")), "M5 3.5l14.2 7.1-6.1 2-2.3 6.2z");
  await x.ctx.close();
});

run("3. the + opens a panel under it: grey while open, arrows, Escape gives the focus back, pressed again it closes", async (b) => {
  const x = await open(b), { p } = x; assert.equal(await p.getAttribute("#glsNew", "aria-expanded"), "false", "a closed menu says it is closed, from the start and after"); await p.click("#glsNew");
  const m = await box(p, ".mg-new"); assert.deepEqual(m.slice(0, 2), [227, 64]); assert.equal(await p.getAttribute("#glsNew", "aria-expanded"), "true"); await p.waitForFunction(() => getComputedStyle(document.querySelector("#glsNew")).backgroundColor === "rgb(236, 236, 236)", null, { timeout: 5000 }); // (it fades to grey)
  assert.deepEqual(await p.$$eval(".mg-new button", (l) => l.map((e) => e.innerText.replace(/\n+/g, " / "))), ["New Mate / Its own name and job", "New group / 2 to 6 Mates in one chat"]);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.new), "mate"); await p.keyboard.press("ArrowDown"); assert.equal(await p.evaluate(() => document.activeElement.dataset.new), "group");
  await p.keyboard.press("Escape"); assert.equal(await p.locator(".mg-new").count(), 0); assert.equal(await p.evaluate(() => document.activeElement.id), "glsNew");
  await p.click("#glsNew"); await p.click("#glsNew"); assert.equal(await p.locator(".mg-new").count(), 0); assert.equal(await p.getAttribute("#glsNew", "aria-expanded"), "false");
  await p.click("#glsNew"); await p.mouse.click(800, 700); assert.equal(await p.locator(".mg-new").count(), 0);
  await p.click("#glsNew"); await p.click('[data-new="mate"]'); await p.waitForSelector("#glsName"); assert.deepEqual(x.errors, []); await x.ctx.close();
});

run("4. on a phone it is at the right under the +, over the faded page; a tap beside it closes it and presses nothing", async (b) => {
  const x = await open(b, { phone: true }), { p } = x; await p.evaluate(() => window.gfPhoneUI.toList()); await p.waitForTimeout(500);
  const plus = await box(p, "#phAdd"), was = await at(p); await p.tap("#phAdd"); const m = await box(p, ".mg-new");
  assert.equal(m[0] + m[2], plus[0] + plus[2]); assert.equal(m[1], plus[1] + plus[3] + 10); assert.match(await css(p, ".mg-veil", "backgroundColor"), /rgba\(255, 255, 255, 0\.7/);
  assert.equal(await css(p, ".mg-plus", "backgroundColor"), "rgb(21, 21, 21)");
  const row = await box(p, '#gfRecents [data-gl="gloopy-inbox"]'); await p.touchscreen.tap(20, Math.max(row[1] + 10, m[1] + m[3] + 20)); await p.waitForTimeout(300);
  assert.equal(await p.locator(".mg-veil").count(), 0); assert.equal(await at(p), was); assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), true);
  await p.tap("#phAdd"); await p.tap(".mg-plus"); assert.equal(await p.locator(".mg-veil").count(), 0); assert.deepEqual(x.errors, []); await x.ctx.close();
});

for (const phone of [false, true]) run("5. New group" + (phone ? " on a phone" : "") + ": the Mates picked show big on top, 2 at least, and only Mates that were made", async (b) => {
  const x = await open(b, { phone, answer: (k, body) => (k === "POST /gloopy/groups" ? { ok: true, group: { ...GROUP(0), name: body.name } } : undefined) }), { p } = x;
  if (phone) { await p.evaluate(() => window.gfPhoneUI.toList()); await p.waitForTimeout(500); }
  await p.click(phone ? "#phAdd" : "#glsNew"); await p.click('[data-new="group"]'); await p.waitForSelector(".mg-form");
  assert.deepEqual(await p.$$eval(".mg-pick b", (l) => l.map((e) => e.textContent)), ["Rosa", "Money", "Inbox"]); assert.equal(await p.isDisabled('.mg-form [type="submit"]'), true);
  await p.click('.mg-pick label:has-text("Rosa")'); assert.equal(await p.isDisabled('.mg-form [type="submit"]'), true); await p.click('.mg-pick label:has-text("Money")');
  assert.equal(await p.locator(".mg-big .gls-g").count(), 2); assert.equal(await p.textContent("#mgCount"), "2 of 6"); assert.equal(await p.locator(".mg-c i:visible").count(), 2);
  assert.notEqual(await css(p, ".mg-pick input:checked + .mg-c", "backgroundColor"), "rgba(0, 0, 0, 0)");
  if (phone) { const d = await box(p, ".mg-form"), g = await box(p, '.mg-form [type="submit"]'); assert.deepEqual(d.slice(0, 3), [0, 0, 393]); assert.ok(g[1] + g[3] > 852 - 40, g.join()); }
  await p.fill("#mgName", "Sunday dinner"); await p.click('.mg-form [type="submit"]'); await p.waitForSelector(".mg");
  assert.deepEqual(x.posts.find((y) => y[0] === "POST /gloopy/groups")[1], { name: "Sunday dinner", members: ["gloopy-rosa", "gloopy-money"] }); await x.ctx.close();
});

run("6. with fewer than 2 Mates the group window says so and offers New Mate", async (b) => {
  const x = await open(b, { mates: [mate("rosa", "Rosa", "bunny", "pink", 1), main()] }), { p } = x; await p.click("#glsNew"); await p.click('[data-new="group"]');
  assert.match(await p.innerText(".gls-dlg"), /A group needs at least 2 Mates/); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector("#glsName"); assert.deepEqual(x.errors, []); await x.ctx.close();
});

for (const phone of [false, true]) run("7. Mates opens on the latest chat" + (phone ? " on a phone" : "") + ", a Mate's or a group's; the starting Mate nothing was said to is not there", async (b) => {
  const x = await open(b, { phone, groups: [GROUP(5)] }); assert.equal(await at(x.p), "gloopy-money"); assert.ok(!(await names(x.p)).includes("Mate"));
  if (phone) assert.equal(await x.p.evaluate(() => window.gfPhoneUI.listOpen()), false);
  else { await x.p.click('[data-gl="gloopy-inbox"]'); await x.p.waitForTimeout(400); assert.equal(await at(x.p), "gloopy-inbox"); await x.p.click("#glsSched"); await x.p.waitForTimeout(300); await x.p.click('.gf-tab[data-agent="gloopy"]'); await x.p.waitForTimeout(500); assert.equal(await at(x.p), "gloopy-money"); assert.equal(await x.p.evaluate(() => !!window.CoderPage.cur), false); }
  assert.deepEqual(x.errors, []); await x.ctx.close();
  const y = await open(b, { phone, groups: [GROUP(0)] }); await y.p.waitForSelector(".mg"); assert.equal(await at(y.p), "group:Miami trip"); assert.ok(!(await names(y.p)).includes("Mate")); assert.deepEqual(y.errors, []); await y.ctx.close();
  // A notification's address still opens the chat it names.
  const z = await open(b, { phone, start: "/gloopy?chat=gloopy-inbox" }); assert.equal(await at(z.p), "gloopy-inbox"); await z.ctx.close();
});

for (const phone of [false, true]) run("8. with no Mates yet" + (phone ? " on a phone" : "") + " the page says how to make the first one, and has no box", async (b) => {
  const mates = [main()], x = await open(b, { phone, mates, answer: (k, body) => { if (k !== "POST /gloopy/chats") return undefined; const g = mate("new", body.name, "cat", "blue", 0, { job: body.job }); mates.unshift(g); return { ok: true, project: g }; } }), { p } = x;
  assert.equal((await p.innerText(".gls-start")).replace(/\s*\n\s*/g, " | "), "Create your first Mate | Give it a name and a job. | Then just talk to it. | New Mate"); assert.equal(await p.locator(".gls-trio .gls-g").count(), 3);
  assert.equal(await p.locator("#gfGloopyApp #cdForm").count(), 0); assert.deepEqual(await names(p), []);
  if (phone) assert.equal(await p.locator(".gls-top .gf-rb:visible").count(), 2);
  else for (const s of ["#glsSched", "#glsPlug", "#glsPerm"]) { await p.click(s); await p.waitForTimeout(300); } // (the pages open with no chat behind them)
  if (!phone) { await p.click('.gf-tab[data-agent="gloopy"]'); await p.waitForSelector(".gls-start"); }
  await p.click("[data-gl-new]"); await p.fill("#glsName", "Rosa"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector("#gfGloopyApp #cdForm"); assert.equal(await at(p), "gloopy-new");
  // Deleted again: back to the first screen.
  await p.click("#gfGloopyApp [data-gl-edit]"); await p.click("[data-del]"); await p.click('.is-small [type="submit"]'); await p.waitForSelector(".gls-start", { state: "attached" }); assert.equal(await p.locator("#gfGloopyApp #cdForm").count(), 0);
  assert.deepEqual(x.errors, []); await x.ctx.close();
});

run("9. a person who has messages with the starting Mate keeps it, in the list like the others, until its chat is cleared", async (b) => {
  const mates = [mate("rosa", "Rosa", "bunny", "pink", 2), main({ last: "Done", turn: 2, at: NOW - H })], x = await open(b, { mates }), { p } = x;
  assert.equal(await at(p), "gloopy-main"); assert.deepEqual(await names(p), ["Mate", "Rosa"]);
  await p.click("#gfGloopyApp [data-gl-edit]"); assert.equal(await p.getAttribute("[data-del]", "aria-label"), "Clear this chat"); await p.click("[data-del]"); await p.click('.is-small [type="submit"]'); await p.waitForTimeout(700);
  assert.equal(await at(p), "gloopy-rosa"); assert.deepEqual(await names(p), ["Rosa"]); await x.ctx.close();
  // One that was given a name or a job is the person's own, before anything is said to it.
  const y = await open(b, { mates: [main({ name: "Sol", job: "Plan my week" })] }); assert.deepEqual(await names(y.p), ["Sol"]); assert.equal(await y.p.locator("#gfGloopyApp #cdForm").count(), 1); await y.ctx.close();
});

for (const phone of [false, true]) run("10. a Mate's settings" + (phone ? " on a phone" : "") + " open from its name; its look opens when asked, and saving leaves its voice as it is", async (b) => {
  const mates = THREE(), x = await open(b, { phone, mates, start: "/gloopy?chat=gloopy-rosa", answer: (k) => (k === "POST /gloopy/chats/gloopy-rosa" ? { ok: true } : undefined) }), { p } = x;
  await p.click("#gfGloopyApp [data-gl-edit]"); await p.waitForSelector(".gls-acts"); assert.equal(await p.textContent(".gls-dh b"), "Change Rosa");
  assert.deepEqual(await p.$$eval(".gls-act", (l) => l.map((e) => e.getAttribute("aria-label") || e.textContent)), ["Share Rosa", "Change its look", "Delete Rosa"]);
  assert.equal(await p.locator("#glsLook").isVisible(), false); assert.equal(await p.locator(".gls-dlg .mv-ed").count(), 0);
  await p.click(".is-look"); assert.equal(await p.getAttribute(".is-look", "aria-expanded"), "true"); await p.locator('#glsLook [value="owl"]').check(); await p.locator('#glsLook [value="green"]').check();
  await p.click(".is-look"); assert.equal(await p.locator("#glsLook").isVisible(), false); await p.fill("#glsJob", "Book my trips"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" });
  assert.deepEqual(x.posts.find((y) => y[0] === "POST /gloopy/chats/gloopy-rosa")[1], { name: "Rosa", job: "Book my trips", look: { shape: "owl", color: "pick-green" } }); // (no `sound`: the server keeps it)
  // The trash asks first; Cancel deletes nothing.
  await p.click("#gfGloopyApp [data-gl-edit]"); await p.click("[data-del]"); await p.click("[data-no]"); assert.ok(!x.posts.some((y) => y[0].startsWith("DELETE"))); assert.deepEqual(x.errors, []); await x.ctx.close();
});

run("11. Share: what goes along with its switches, then the link with Copy, Delete link and Update link", async (b) => {
  let link = null; const S = { id: "s1", name: "Morning flight deals", when: "every day at 8:00 AM", task: "Look for flights" }, K = { name: "Trip planner", description: "Plans a trip", body: "All of it", used: true };
  const x = await open(b, { start: "/gloopy?chat=gloopy-rosa", answer: (k, body) => { if (!/ \/gloopy\/share$/.test(k)) return undefined; if (k.startsWith("DELETE")) { link = null; return { ok: true }; } if (k.startsWith("POST")) { link = { url: "https://gofarther.dev/?mate=mate-1", mate: { schedules: body.schedules.length ? [S] : [], skills: body.skills.length ? [K] : [] } }; return { ok: true, link }; } return { schedules: [S], skills: [K], link }; } }), { p } = x;
  await p.click("#gfGloopyApp [data-gl-edit]"); await p.click("[data-share]"); await p.waitForSelector(".msh-l"); const t = await p.innerText(".msh-body");
  for (const s of [/Whoever has the link gets a copy of Rosa/, /Every day at 8:00 AM/, /Never shared: your chats, its memory, your files and passwords\./]) assert.match(t, s);
  assert.deepEqual(await p.$eval(".msh-l .cd-switch", (e) => [e.offsetWidth, e.offsetHeight, e.getAttribute("role")]), [44, 26, "switch"]);
  await p.click('.msh-l [value="Trip planner"]'); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector(".msh-link"); assert.deepEqual(x.posts.at(-1)[1], { chat: "gloopy-rosa", skills: [], schedules: ["s1"] });
  assert.equal(await p.inputValue(".msh-link input"), "https://gofarther.dev/?mate=mate-1"); assert.equal(await p.locator('.msh-dlg [type="submit"]').count(), 0);
  // (Enter in the link sends nothing.)
  const n = x.posts.length; await p.focus(".msh-link input"); await p.keyboard.press("Enter"); assert.equal(x.posts.length, n);
  await p.click("[data-change]"); assert.deepEqual(await p.$$eval(".msh-l .cd-switch", (l) => l.map((e) => e.checked)), [true, false]); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector(".msh-link"); assert.match(await p.innerText(".msh-acts"), /Updated/);
  await p.click("[data-del]"); await p.click('.is-small [type="submit"]'); await p.waitForSelector('.msh-dlg [type="submit"]'); assert.equal(link, null); assert.deepEqual(x.errors, []); await x.ctx.close();
});
