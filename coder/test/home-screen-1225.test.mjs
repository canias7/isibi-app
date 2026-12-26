// THE EMPTY MATE SCREEN AND THE ONE MENU (2026-12-25): its figure, a line that changes and the box; the round buttons and the places'
// tabs, the same on the website, Mac, Windows and a phone; where an account opens; Screen control greyed out on the website
// (a team's Messages tab: messages-page.test.mjs). The real page in a real browser; the server is a stand-in, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { site, chromium, skip as noPw, misfits } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";

const skip = { ...noPw, timeout: 120000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const ONE = { id: "gloopy-main", name: "Mate", look: { shape: "drip" }, status: "idle", at: 0, last: "" }, ROSA = { id: "gloopy-rosa", name: "Rosa", look: { shape: "cat" }, status: "idle", at: 1, last: "" };
const empty = (g) => ({ project: { ...g, title: g.name, kind: "gloopy", agent: "gloopy", turn: 0 }, events: [], messages: [], queue: [] });
const api = (mates = [ONE], more = {}) => phoneApi({ mates: () => mates, answer: (k) => { const g = mates.find((m) => k === "GET /projects/" + m.id); return g ? empty(g) : undefined; }, ...more }).api;
async function at(o = {}) {
  const x = await site(await browser(), { width: 1280, height: 800, touch: false, ready: false, start: "/", api: o.api || api(o.mates), ...o }), p = x.page; p.setDefaultTimeout(12000);
  return { ...x, p, box: (s) => p.locator(s).first().boundingBox(), line: () => p.innerText("#gfGloopyApp .gls-line"), end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const PHONE = { width: 390, height: 844, touch: true }, HOME = "#gfGloopyApp .gls-line", home = async (p) => { await openFirst(p); await p.waitForSelector(HOME); };
const place = (v) => `try{if(!localStorage.getItem('gf_last_place'))localStorage.setItem('gf_last_place','${v}')}catch(e){};`;

// ── THE LINE (hello-lines.js), without a browser ──
const LINES = ["What’s on your mind?", "What can I help with?", "Where should we start?", "What’s the plan today?", "Ready when you are", "Nice to see you", "How can I help?"];
function lines({ hour = 9, min = 0, name = "Ana Silva", email = "ana@example.com", rand = Math.random, kept = new Map() } = {}) {
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [2026, 11, 25, hour, min])); } }
  const window = { Auth: { name: () => name, email: () => email } }, m = Object.create(Math, { random: { value: rand } });
  new Function("window", "localStorage", "document", "Date", "Math", readFileSync(new URL("../public/hello-lines.js", import.meta.url), "utf8"))(window, { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, {}, Clock, m);
  return window.gfHello;
}
test("HS1 the greeting goes by the person's own clock, at each edge, with the first name of a real name only: never an email address or a part of one", () => {
  for (const [h, m, want] of [[4, 59, "evening"], [5, 0, "morning"], [11, 59, "morning"], [12, 0, "afternoon"], [17, 59, "afternoon"], [18, 0, "evening"], [0, 0, "evening"], [23, 59, "evening"]]) assert.equal(lines({ hour: h, min: m, rand: () => 0 }).line("mate").text(), "Good " + want + ", Ana", h + ":" + m);
  for (const [name, email] of [["", "ana@example.com"], ["ana@example.com", "ana@example.com"], ["ana.silva", "ana.silva@example.com"], ["ana", "ana@example.com"], ["user_12", "x@example.com"]]) assert.equal(lines({ name, email, rand: () => 0 }).line("mate").text(), "Good morning", JSON.stringify(name));
  assert.equal(lines({ name: "Ana", email: "ana@example.com", rand: () => 0 }).line("mate").text(), "Good morning, Ana", "a name written as one, though the email address begins the same");
  assert.equal(lines({ name: "josé díaz", rand: () => 0 }).line("mate").text(), "Good morning, José");
});
test("HS2 every line comes, a greeting too, never the same twice in a row, also when the page is opened again; it stays until it is asked for another", () => {
  assert.deepEqual(lines().LINES.mate, LINES); const kept = new Map(), seen = new Set(); let was = "";
  for (let i = 0; i < 400; i++) { const l = lines({ kept }).line("mate"), t = l.text(); assert.equal(l.text(), t); assert.notEqual(t, was); seen.add(t); l.next(); assert.notEqual(l.text(), t); was = l.text(); seen.add(was); }
  assert.deepEqual([...seen].sort(), [...LINES, "Good morning, Ana"].sort());
});

test("HS3 the empty screen on a computer: no bar, the figure, the line and the box in the middle; the line stays while typing and on a redraw; a message is the normal chat", skip, async () => {
  for (const dark of [false, true]) {
    const x = await at({ dark, start: "/gloopy" }), { p } = x; await home(p);
    const said = await x.line(), app = await x.box("#gfGloopyApp"), hi = await x.box(".gls-hi"), form = await x.box("#gfGloopyApp #cdForm"), under = await x.box("#gfGloopyApp .gls-wh");
    assert.equal(await p.locator("#gfGloopyApp .cd-head:visible, #gfGloopyApp .gls-fun").count(), 0); assert.equal(await p.getAttribute("#gfGloopyApp #cdIn", "placeholder"), "Ask your Mate");
    assert.ok(Math.abs((hi.y + under.y + under.height) / 2 - app.y - app.height / 2) < 32 && form.y - hi.y - hi.height < 60, "together in the middle"); assert.equal(Math.round(form.width), 640);
    const inBox = await p.$$eval("#gfGloopyApp #cdForm button", (l) => l.filter((b) => b.checkVisibility()).map((b) => b.getAttribute("aria-label"))); assert.equal(inBox.length, 3, inBox.join());
    await p.fill("#gfGloopyApp #cdIn", "half a word"); await p.evaluate(() => window.GloopyView.attention()); await p.waitForTimeout(400); assert.equal(await x.line(), said); await p.fill("#gfGloopyApp #cdIn", "");
    await p.click("#gfTabCoder, .gf-tab[data-agent=\"coder\"]"); await p.click('.gf-tab[data-agent="gloopy"]'); await home(p); assert.notEqual(await x.line(), said, "opened again: another line"); await x.end();
  }
  const r = await at({ start: "/gloopy", mates: [ONE, ROSA] }); await home(r.p); await r.p.click('[data-gl="gloopy-rosa"]'); await r.p.waitForFunction(() => document.querySelector("#gfGloopyApp #cdIn").placeholder === "Ask Rosa"); await r.end();
  const n = await at({ start: "/gloopy", api: phoneApi().api }); await n.p.click('[data-gl="gloopy-inbox"]'); await n.p.waitForSelector("#gfGloopyApp .gls-head .gls-me"); assert.equal(await n.p.locator(HOME).count(), 0); await n.end();
});
test("HS3b a Mate with messages never shows the greeting while they load", skip, async () => {
  const A = phoneApi().api, n = await at({ start: "/gloopy", api: async (k, b, u) => { const r = A(k, b, u); if (k === "GET /projects/gloopy-inbox") await new Promise((ok) => setTimeout(ok, 700)); return r; } });
  await n.p.waitForSelector("#gfGloopyApp .cd-bubble"); await n.p.click('[data-gl="gloopy-main"]'); await n.p.waitForFunction(() => document.querySelector("#gfGloopyApp .gls-me b")?.textContent === "Mate" && document.querySelector("#gfGloopyApp .cd-bubble"));
  await n.p.evaluate(() => { window.SEEN = []; const f = () => { for (const [q, w] of [[".gls-line", "greeting"], [".cd-loading-chat", "loading"]]) if (document.querySelector("#gfGloopyApp " + q) && !SEEN.includes(w)) SEEN.push(w); }; new MutationObserver(f).observe(document.body, { subtree: true, childList: true }); });
  await n.p.click('[data-gl="gloopy-inbox"]'); await n.p.waitForFunction(() => document.querySelector("#gfGloopyApp .gls-me b").textContent === "Inbox" && document.querySelector("#gfGloopyApp .cd-bubble"));
  assert.deepEqual(await n.p.evaluate(() => SEEN), ["loading"]); await n.end();
});
test("HS4 a long name: on a phone the greeting drops it when it does not fit on one line; nothing past the edge", skip, async () => {
  for (const [name, want] of [["Ana", /^Good (morning|afternoon|evening), Ana$/], ["Wolfeschlegelsteinhausenbergerdorff", /^Good (morning|afternoon|evening)$/]]) {
    const x = await at({ ...PHONE, width: 320, height: 568, start: "/gloopy", init: "Math.random = () => 0; window.addEventListener('DOMContentLoaded', () => { window.gfProfile = Object.assign(window.gfProfile || {}, { realName: () => '" + name + "' }); }, true);" });
    await home(x.p); await x.p.waitForFunction((r) => new RegExp(r).test(document.querySelector("#gfGloopyApp .gls-line").textContent), want.source); assert.ok(await x.p.$eval(HOME, (e) => e.scrollWidth <= e.clientWidth && e.getClientRects().length === 1 && e.offsetHeight < 40)); await x.end();
  }
});

test("HS5 the side menu: one row of the tabs in order and + at its end, no round menu button, the pages, Your Mates, the person; nothing moves when Coder is opened, which has no second +", skip, async () => {
  const x = await at({ start: "/gloopy" }), { p } = x; await home(p);
  const tabs = () => p.$$eval(".gf-rail .gf-tab", (l) => l.filter((b) => b.checkVisibility()).map((b) => [b.getAttribute("aria-label"), Math.round(b.getBoundingClientRect().left), Math.round(b.getBoundingClientRect().top), b.innerText.trim(), b.getAttribute("aria-current")]));
  const a = await tabs(); assert.deepEqual(a.map((t) => t[0]), ["Mates", "Screen control: only in the desktop apps", "Coder"]); assert.ok(a.every((t) => t[3] === "" && t[2] === 16)); assert.equal(a[0][4], "page");
  assert.deepEqual(await p.$$eval(".gls-nv button", (l) => l.map((b) => b.innerText.trim())), ["Schedule", "Plugins", "Permissions"]); assert.equal(await p.innerText(".gf-rec"), "Your Mates"); assert.equal(await p.locator("#gfSideWrap input:visible").count(), 0, "no search");
  await p.click("#glsNew"); assert.deepEqual(await p.$$eval('[data-new] b, [data-new]', (l) => l.map((b) => b.dataset.new).filter(Boolean)), ["mate", "group"]); await p.keyboard.press("Escape");
  await p.click('.gf-tab[data-agent="coder"]'); await p.waitForSelector("#cdSideNew:visible"); const c = await tabs(); assert.deepEqual(c.map((t) => [t[1], t[2]]), a.map((t) => [t[1], t[2]])); assert.equal(await p.locator("#gfTopRight button:visible").count(), 0); assert.equal(await p.innerText(".gf-rec"), "Recents");
  assert.equal(await p.locator("#gfSideBtn:visible").count(), 0); await p.click('.gf-tab[data-agent="gloopy"]'); const plus = await x.box("#glsNew"), last = await x.box('.gf-tab[data-agent="coder"]'), side = await x.box("#gfSideWrap"); assert.ok(plus.x >= last.x + last.width && plus.x + plus.width <= side.x + side.width - 12 && Math.abs(plus.y + plus.height / 2 - last.y - last.height / 2) <= 1, "one row"); await x.end();
});
test("HS6 a narrow and a short window: the menu slides over and goes back, nothing overlaps or sticks out", skip, async () => {
  for (const [width, height] of [[800, 600], [1024, 420], [1920, 1080]]) {
    const x = await at({ start: "/gloopy", width, height }), { p } = x; await home(p); const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []], width + "x" + height);
    const hi = await x.box(".gls-hi"), form = await x.box("#gfGloopyApp #cdForm"); assert.ok(hi.y >= 0 && form.y >= hi.y + hi.height && form.y + form.height <= height, width + "x" + height); await x.end();
  }
});

test("HS7 Screen control on the website: greyed out, reached by the keys, says it is only in the desktop apps on hover, focus and press, and opens nothing; not on a phone", skip, async () => {
  for (const dark of [false, true]) {
    const x = await at({ start: "/gloopy", dark }), { p } = x, t = "#gfTabScreen", SAY = "Screen control: only in the desktop apps"; await home(p);
    assert.deepEqual(await p.$eval(t, (e) => [e.getAttribute("aria-disabled"), e.disabled, e.getAttribute("aria-label"), e.tabIndex]), ["true", false, SAY, 0]);
    const look = (s) => p.$eval(s, (e) => [Number(getComputedStyle(e.firstElementChild).opacity), getComputedStyle(e).backgroundColor]), off = await look(t), plain = await look('.gf-tab[data-agent="coder"]'); assert.ok(off[0] < plain[0] - 0.1, off[0] + " against " + plain[0]);
    await p.hover(t); await p.waitForFunction((s) => [...document.querySelectorAll(".cd-tipbox")].some((e) => e.textContent.trim() === s && e.classList.contains("show")), SAY); assert.deepEqual(await look(t), off, "no hover look"); await p.mouse.move(700, 700);
    const url = p.url(); await p.focus(t); await p.keyboard.press("Enter"); await p.waitForFunction((s) => (document.querySelector('.gf-tabtip[role="status"]') || {}).textContent === s, SAY); await p.click(t, { force: true }); assert.equal(await p.locator(".gf-tabtip").count(), 1);
    assert.equal(p.url(), url); assert.equal(await p.getAttribute('.gf-tab[data-agent="gloopy"]', "aria-current"), "page"); assert.equal(await p.isVisible(HOME), true); await p.waitForSelector(".gf-tabtip", { state: "detached" }); await x.end();
  }
  const y = await at({ ...PHONE, start: "/gloopy" }); await home(y.p); assert.equal(await y.p.isVisible("#gfTabScreen"), false); await y.end();
});

test("HS8 where an account opens: the first time on Mates when they are on for it, else on Coder; then where it was last; an address that names a place wins; another account starts afresh", skip, async () => {
  for (const o of [{}, PHONE]) {
    const x = await at({ ...o, who: "u-one" }), { p } = x, tab = (n) => p.click((o === PHONE ? "" : "") + '.gf-tab[data-agent="' + n + '"]'); await home(p); assert.equal(new URL(p.url()).pathname, "/gloopy");
    await tab("coder"); await p.waitForFunction(() => !document.getElementById("gfApp").hidden); await p.goto(new URL("/", p.url()).href); await p.waitForSelector("#gfApp #cdIn, #gfApp #cdNlForm"); await p.waitForTimeout(500); assert.equal(await p.isVisible("#gfGloopyApp"), false, "Coder was last");
    await p.goto(new URL("/gloopy", p.url()).href); await home(p); await p.goto(new URL("/", p.url()).href); await home(p);
    await p.goto(new URL("/schedule", p.url()).href); await p.waitForSelector(".cd-page"); assert.equal(await p.isVisible("#gfGloopyApp"), false); await x.end();
  }
  const off = await at({ api: (k, b, u) => (/^GET \/api\/coder\/gloopy/.test(k) ? { ok: true, on: false } : undefined) }); await off.p.waitForSelector("#gfApp #cdForm:visible, #gfApp #cdNlForm:visible"); assert.equal(await off.p.isVisible("#gfGloopyApp"), false); await off.end();
});

test("HS9 a phone opens ready to type, not on the list; the round button opens the menu and the page slides away with its tabs; the tabs show on the empty screen and under a running chat", skip, async () => {
  for (const [ua, top, bottom, dark] of [[IOS_UA, 59, 34, false], [ANDROID_UA, 36, 20, true]]) {
    const x = await at({ ...PHONE, ua, dark, start: "/gloopy", init: shell(), api: phoneApi({ mates: () => [ROSA, { id: "gloopy-inbox", name: "Inbox", look: { shape: "owl" }, status: "idle", at: 2, last: "hi" }, ONE], answer: (k) => { const g = [ONE, ROSA].find((m) => k === "GET /projects/" + m.id); return g ? empty(g) : undefined; } }).api }), { p } = x;
    const c = await x.ctx.newCDPSession(p); await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, bottom, topMax: top, bottomMax: bottom } }); await home(p); await p.waitForTimeout(300);
    const tabs = async () => p.$$eval(".gf-tab[data-agent]", (l) => l.filter((b) => getComputedStyle(b).visibility === "visible").map((b) => [b.getAttribute("aria-label"), b.innerText.trim()]));
    assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), false); assert.deepEqual(await tabs(), [["Mates", ""], ["Coder", ""]]);
    const menu = await x.box("#cdMenu"), plus = await x.box("[data-gl-plus]"), form = await x.box("#gfGloopyApp #cdForm"), tab = await x.box('.gf-tab[data-agent="gloopy"]'); assert.ok(menu.y >= top && Math.round(menu.x) === 16 && Math.round(plus.x + plus.width) === 374 && plus.y === menu.y);
    assert.ok(tab.y >= form.y + form.height && tab.y + tab.height <= 844 - bottom / 2, "the tabs under the box, over the home bar"); const m = await misfits(p); assert.deepEqual([m.wide, m.out, m.small], [0, [], []]);
    await p.tap("[data-gl-plus]"); assert.deepEqual(await p.$$eval(".mg-new b", (l) => l.map((e) => e.textContent)), ["New Mate", "New group"]); await p.keyboard.press("Escape");
    await p.tap("#gfGloopyApp #cdMenu"); await p.waitForFunction(() => window.gfPhoneUI.listOpen()); await p.waitForTimeout(300); const s = await x.box("#gfSideWrap"); assert.deepEqual([s.x, s.width], [0, 390]); assert.ok((await x.box("#gfGloopyApp")).x > 330 && (await x.box('.gf-tab[data-agent="gloopy"]')).x > 330, "the page and its tabs slid away");
    await p.goBack(); await p.waitForFunction(() => !window.gfPhoneUI.listOpen()); assert.equal(await p.isVisible(HOME), true, "Back closes the menu");
    await p.tap("#gfGloopyApp #cdMenu"); await p.tap('[data-gl="gloopy-inbox"]'); await p.waitForSelector("#gfGloopyApp .ph-who"); await p.waitForFunction(() => !window.gfPhoneUI.listOpen()); assert.equal((await tabs()).length, 2, "under a running chat too");
    await p.tap('.gf-tab[data-agent="coder"]'); await p.waitForSelector("#gfApp .ph-home, #gfApp.ph-home"); assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), false); assert.equal(await p.locator("#gfApp #cdForm").count() === 0 || !(await p.isVisible("#gfApp #cdLog")), true, "Coder opens on New chat"); assert.equal((await tabs()).length, 2); await x.end();
  }
});
test("HS10 the phone app's own Back: the menu over the empty screen closes, the empty screen leaves the app", skip, async () => {
  const x = await at({ ...PHONE, ua: ANDROID_UA, start: "/gloopy", init: shell() }), { p } = x, back = async () => { await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); await p.waitForTimeout(200); }, left = () => p.evaluate(() => window.__native.of("App.minimizeApp").length);
  await home(p); await p.tap("#gfGloopyApp #cdMenu"); await p.waitForFunction(() => window.gfPhoneUI.listOpen()); await back(); assert.deepEqual([await p.evaluate(() => window.gfPhoneUI.listOpen()), await left()], [false, 0]); await back(); assert.equal(await left(), 1); await x.end();
});
