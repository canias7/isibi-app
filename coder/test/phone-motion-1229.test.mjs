// THE PAGE MOVES LIKE AN APP ON A PHONE (2026-12-29): coder/public/phone-motion.js and .css, and the small vibrations.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, skip, site, settled } from "./phone-site.mjs";
import { phoneApi, GROUPS, MATES } from "./fixtures/phone-list.mjs";
import { FIRST_ROWS, TOOL_PERMISSIONS, cleanPermissions, onPage } from "../container/gloopy-permissions.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";

const browser = chromium ? await chromium.launch({ args: ["--no-sandbox"] }) : null; after(() => browser && browser.close());
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const HAPTICS = shell().replace("Plugins: {", "Plugins: { Haptics: plugin('Haptics', 'impact', 'notification'),"); assert.ok(HAPTICS !== shell());
// (navigator.vibrate, noted; and each frame's screens while `window.__watch` is on.)
const NOTES = `window.__buzz = []; try { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (x) => { window.__buzz.push(x); return true; } }); } catch (e) {}`;
const WEB = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"; // (the website in a phone's browser; PHONE_UA is the app as first installed)
const base = process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname;

/** The Mates' list on a phone. `st` is Rosa's chat: { ev, running, pending }. */
async function phone(t, o = {}) {
  const now = Date.now(), st = { ev: [{ type: "user", text: "Find a hotel", at: now - 9e5 }, { type: "done", text: "I found three.", at: now - 8e5 }], running: false, pending: "", ...o.st };
  const project = () => ({ id: "gloopy-rosa", name: "Rosa", title: "Rosa", look: { shape: "cat" }, kind: "gloopy", agent: "gloopy", turn: 2, status: st.running ? "running" : "idle", ...(st.pending ? { pending: { id: st.pending } } : {}) });
  const { api } = phoneApi({ groups: GROUPS, ...(o.mates ? { mates: o.mates } : {}), answer: (k, body, u) => {
    if (k === "GET /projects/gloopy-rosa") return { project: project(), events: st.ev, messages: [], queue: [] };
    if (k === "GET /projects/gloopy-rosa/state") return { running: st.running, events: st.ev.slice(Number(u.searchParams.get("since")) || 0), next: st.ev.length, project: project() };
    if (k === "POST /projects/gloopy-rosa/message") { st.ev.push({ type: "user", text: body.text, at: Date.now() }); st.running = true; return { ok: true, project: project() }; }
    if (/^POST \/projects\/gloopy-rosa\/approve/.test(k)) { st.pending = ""; return { ok: true, said: "Allowed: book this room", project: project() }; }
    if (/\/permissions$/.test(k)) { if (body && body.set) Object.assign(st.perms = st.perms || {}, body.set); return { ok: true, permissions: cleanPermissions(st.perms || {}), list: FIRST_ROWS.filter((t) => onPage(t.key)), tools: TOOL_PERMISSIONS.filter((t) => !t.first && onPage(t.key)), locked: [], earlier: [], plugins: [], on: {} }; }
    if (/^GET \/(mate-)?skills/.test(k)) return { ok: true, skills: [{ id: "s1", name: "Trip notes", when: "When a trip is planned", at: now, files: [] }], market: [] };
  } });
  const s = await site(browser, { start: "/gloopy", api, ready: false, ua: o.ua || WEB, init: (o.init || "") + NOTES, reduced: o.reduced, dark: o.dark, ...(o.site || {}) }), p = s.page; t.after(() => s.ctx.close());
  await p.waitForSelector(".gf-app:not([hidden]) #cdMenu", { state: "attached" }); await p.waitForTimeout(400);
  const c = await s.ctx.newCDPSession(p), touch = (type, x, y) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const x = { p, st, s, touch,
    /** What is on the screen, and what a move left behind. */
    at: () => p.evaluate(() => { const vis = (e) => !!e && e.checkVisibility({ checkVisibilityCSS: true }), $ = (q) => document.querySelector(q), C = window.CoderPage.cur; return { list: vis($("#gfSideWrap")), you: vis($("#phYou")), page: C ? C.hash : "", pages: document.querySelectorAll(".cd-page").length, apps: ["gfApp", "gfGloopyApp"].filter((i) => vis(document.getElementById(i))), left: document.querySelectorAll(".phm-keep, .phm-run").length, moving: document.getAnimations().filter((a) => a.constructor.name === "Animation" && a.effect.target && a.effect.target.closest("#gfShell") && !a.effect.target.closest(".gf-rail")).length }; }),
    rest: async () => { await settled(p); return x.at(); },
    list: async () => { await p.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await p.waitForTimeout(100); return x.rest(); },
    rosa: async () => { await x.list(); await p.tap('#gfRecents [data-gl="gloopy-rosa"]'); await p.waitForFunction(() => /I found three/.test(document.querySelector("#gfGloopyApp .cd-thread")?.innerText || "")); await x.rest(); },
    /** The finger from the left edge to `to`, held there a moment. */
    pull: async (to) => { await touch("touchStart", 5, 400); for (let i = 12; i <= to; i += 14) { await touch("touchMove", i, 402); await p.waitForTimeout(12); } await p.waitForTimeout(140); },
    felt: () => p.evaluate(() => [...(window.__native ? window.__native.calls.filter((c) => /^Haptics/.test(c[0])).map((c) => c[1].style || c[1].type) : []), ...window.__buzz.map((b) => (b === 8 ? "light" : "more"))]) };
  return x;
}
const tab = (a) => (a === "you" ? "#gfTabYou" : '.gf-tab[data-agent="' + a + '"]');
/** Notes, for every frame from now, which of the screens' boxes are seen and what moves. */
const film = (p) => p.evaluate(() => { window.__film = []; const go = () => { const an = document.getAnimations().filter((a) => a.constructor.name === "Animation" && a.effect.target); window.__film.push({ over: document.querySelectorAll(".phm-run").length, on: an.map((a) => a.effect.target.id || a.effect.target.className || a.effect.target.tagName).slice(0, 12), wide: document.documentElement.scrollWidth }); if (window.__film) requestAnimationFrame(go); }; requestAnimationFrame(go); });
const cut = (p) => p.evaluate(() => { const f = window.__film; window.__film = { push: () => {} }; return f; });

test("PM1 a tab: the highlight glides to it, one screen moves over the other for a moment, and one is left, no wider than the phone", skip, async (t) => {
  const x = await phone(t), { p } = x; await x.list();
  const spot = () => p.$eval(".phm-pill", (e) => Math.round(e.getBoundingClientRect().left)), a = await spot(); await film(p); await p.tap(tab("coder")); const s = await x.rest(), f = await cut(p);
  assert.ok(f.some((q) => q.over && q.on.length), "it moves"); assert.ok(f.every((q) => q.wide <= 390), "never wider"); assert.deepEqual([s.list, s.you, s.left, s.moving], [true, false, 0, 0]);
  await p.waitForTimeout(350); const b = await spot(), to = await p.$eval(tab("coder"), (e) => Math.round(e.getBoundingClientRect().left)); assert.ok(b > a && Math.abs(b - to) <= 1, a + " to " + b); assert.equal(await p.$$eval(".phm-pill", (l) => l.length), 1);
  await p.tap(tab("you")); assert.deepEqual([(await x.rest()).you, (await x.at()).left], [true, 0]); assert.deepEqual(x.s.errors, []);
});

test("PM2 many quick presses: the last one counts, no two screens stay, none is lost", skip, async (t) => {
  const x = await phone(t), { p } = x; await x.list();
  for (const l of [["coder", "you", "gloopy", "coder", "you", "coder"], ["gloopy", "you", "coder", "you"], ["gloopy"]]) {
    for (const a of l) { await p.tap(tab(a), { noWaitAfter: true }); await p.waitForTimeout(25); }
    const s = await x.rest(), last = l.at(-1); assert.deepEqual([s.you, s.left, s.moving], [last === "you", 0, 0], l.join()); assert.equal(await p.getAttribute(tab(last), "aria-current"), "page"); if (last !== "you") assert.equal(s.apps.length <= 1, true);
  }
  // A row pressed while the list is still coming in opens that very chat.
  await x.rosa(); await p.tap("#gfGloopyApp #cdMenu"); const r = await p.$eval('#gfRecents [data-gl="gloopy-money"]', (e) => { const o = e.offsetTop - e.offsetParent.scrollTop; return [195, e.offsetHeight / 2 + o]; }).catch(() => null); assert.ok(r);
  const row = await p.evaluate(() => { document.getAnimations().forEach((a) => a.constructor.name === "Animation" && a.effect.target.id === "gfSideWrap" && 0); const L = document.querySelector("#gfSideWrap"), m = new DOMMatrix(getComputedStyle(L).transform), b = document.querySelector('#gfRecents [data-gl="gloopy-money"]').getBoundingClientRect(); return [b.left - m.e + b.width / 2, b.top + b.height / 2]; });
  await p.touchscreen.tap(row[0], row[1]); await p.waitForFunction(() => /You spent \$42/.test(document.querySelector("#gfGloopyApp .cd-thread")?.innerText || "")); assert.deepEqual([(await x.rest()).list, (await x.at()).left], [false, 0]);
});

test("PM3 deeper comes from the right over the old screen, Back turns it round: a chat, a page, Settings two deep, a skill in its page", skip, async (t) => {
  const x = await phone(t), { p } = x; await x.list();
  /** How the screen on top moved: from the right (in) or to it (out). `el`: which box. */
  const way = async (act, el) => { await p.evaluate((q) => { const my = window.__x = []; const go = () => { if (window.__x !== my) return; const e = document.querySelector(q); if (e && document.querySelector(".phm-run")) window.__x.push(Math.round(new DOMMatrix(getComputedStyle(e).transform).e)); requestAnimationFrame(go); }; requestAnimationFrame(go); }, el); await act(); await p.waitForFunction(() => window.__x.length); await x.rest(); return p.evaluate(() => { const l = window.__x; window.__x = null; return l; }); };
  const comes = (l, why) => assert.ok(l.length > 1 && l[0] > 0 && l.at(-1) < l[0] && l.every((v, i) => !i || v <= l[i - 1] + 1), why + " " + l), under = (l, why) => assert.ok(l.length > 1 && l[0] < 0 && l.at(-1) > l[0], why + " " + l);
  comes(await way(() => p.tap('#gfRecents [data-gl="gloopy-rosa"]'), "#gfGloopyApp"), "a chat"); under(await way(() => p.tap("#gfGloopyApp #cdMenu"), "#gfSideWrap"), "its list again");
  await p.tap("#gfSideBtn"); comes(await way(() => p.tap('.ph-pop [data-go="skills"]'), ".cd-page"), "Plugins"); await p.waitForSelector(".mks-n");
  comes(await way(() => p.tap(".mks-n"), ".cd-page"), "a skill"); assert.equal((await x.at()).pages, 1); under(await way(() => p.tap(".cd-page-back"), ".cd-page"), "the skills again"); under(await way(() => p.goBack(), "#gfSideWrap"), "out of Plugins");
  await p.tap(tab("you")); await x.rest(); comes(await way(() => p.tap("#phYou .ph-gear"), ".cd-page"), "Settings"); comes(await way(() => p.locator(".cd-set-page .ac-row", { hasText: "General" }).tap(), ".cd-page"), "General"); under(await way(() => p.tap(".cd-set-back"), ".cd-page"), "Settings again"); under(await way(() => p.tap(".cd-set-back"), "#phYou"), "the profile again");
  const s = await x.at(); assert.deepEqual([s.you, s.pages, s.left], [true, 0, 0]); assert.deepEqual(x.s.errors, []);
});

test("PM4 the iPhone's app: a pull from the left edge follows the finger; let go halfway it stays, further it goes back; the website and Android have their own", skip, async (t) => {
  const x = await phone(t, { ua: IOS_UA, init: HAPTICS }), { p } = x; await x.rosa(); const off = (q) => p.$eval(q, (e) => new DOMMatrix(getComputedStyle(e).transform).e);
  await x.pull(120); const d = await off("#gfGloopyApp"); assert.ok(d > 80 && d < 125, "under the finger: " + d); assert.equal((await x.at()).list, true, "the list shows under it"); assert.ok((await off("#gfSideWrap")) < 0);
  await x.touch("touchEnd"); let s = await x.rest(); assert.deepEqual([s.list, s.apps, s.left], [false, ["gfGloopyApp"], 0], "halfway: the chat stays");
  await x.pull(270); await x.touch("touchEnd"); s = await x.rest(); assert.deepEqual([s.list, s.left], [true, 0], "the list"); assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), true);
  await p.tap(tab("you")); await x.rest(); await p.tap("#phYou .ph-gear"); await x.rest(); await p.locator(".cd-set-page .ac-row", { hasText: "General" }).tap(); await x.rest();
  await x.pull(110); await x.touch("touchEnd"); assert.equal((await x.rest()).page, "general"); await x.pull(270); await x.touch("touchEnd"); await p.waitForFunction(() => window.CoderPage.cur.hash === "set"); s = await x.rest(); assert.deepEqual([s.pages, s.left], [1, 0]);
  // Pressed before it is out: it is back all the same, and once.
  await x.pull(270); await x.touch("touchEnd"); await p.touchscreen.tap(200, 600); await p.waitForFunction(() => !window.CoderPage.cur); s = await x.rest(); assert.deepEqual([s.you, s.pages, s.left], [true, 0, 0]);
  for (const ua of [WEB, ANDROID_UA]) { const w = await phone(t, ua === WEB ? {} : { ua, init: HAPTICS }); await w.rosa(); await w.pull(270); assert.equal(await w.p.$eval("#gfGloopyApp", (e) => getComputedStyle(e).transform), "none"); await w.touch("touchEnd"); assert.equal((await w.rest()).list, false); assert.deepEqual(w.s.errors, []); } assert.deepEqual(x.s.errors, []);
});

test("PM5 a sheet comes up, follows the finger down, springs back from a small pull and closes with a long one", skip, async (t) => {
  const x = await phone(t), { p } = x; await x.list(); const r = await p.locator('#gfRecents [data-gl="gloopy-rosa"]').boundingBox(); await x.touch("touchStart", r.x + 60, r.y + 20); await p.waitForSelector(".ph-sheet"); assert.equal(await p.$eval(".ph-sheet", (e) => getComputedStyle(e).animationName), "phm-up");
  await p.evaluate(() => { const e = document.querySelector('#gfRecents [data-gl="gloopy-rosa"]'); e.replaceWith(e.cloneNode(true)); }); await x.touch("touchEnd"); await p.waitForTimeout(450); assert.equal(await p.locator(".ph-sheet").count(), 1, "the list drawn again under the finger: the lift closes nothing");
  const top = () => p.$eval(".ph-sheet", (e) => Math.round(e.getBoundingClientRect().top)), at = await top(), pull = async (dy) => { await x.touch("touchStart", 195, at + 12); for (let i = 4; i <= dy; i += 6) { await x.touch("touchMove", 195, at + 12 + i); await p.waitForTimeout(10); } await p.waitForTimeout(140); };
  await pull(46); const m = await top(); assert.ok(m > at + 25 && m <= at + 47, at + " to " + m); await x.touch("touchEnd"); await p.waitForTimeout(400); assert.equal(await top(), at, "back in its place"); await pull(150); await x.touch("touchEnd"); await p.waitForSelector(".ph-sheet", { state: "detached" }); assert.deepEqual(x.s.errors, []);
});

test("PM6 pressed: what is under the finger shrinks at once and is its own size again after; no grey flash and no wait", skip, async (t) => {
  const x = await phone(t), { p } = x; await x.list(); const size = (q) => p.$eval(q, (e) => { const s = getComputedStyle(e).scale; return s === "none" ? 1 : parseFloat(s); });
  for (const [q, lo] of [['#gfRecents [data-gl="gloopy-money"]', 0.97], ["#phAdd", 0.8]]) { const r = await p.locator(q).boundingBox(); await x.touch("touchStart", r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(170); const s = await size(q); assert.ok(s < 1 && s >= lo, q + " " + s); await x.touch("touchMove", r.x + r.width / 2, r.y + r.height / 2 + 60); await x.touch("touchEnd"); await p.waitForTimeout(500); assert.equal(await size(q), 1, q); }
  assert.deepEqual(await p.$eval("#phAdd", (e) => { const c = getComputedStyle(e); return [c.webkitTapHighlightColor, c.touchAction]; }), ["rgba(0, 0, 0, 0)", "manipulation"]);
});

test("PM7 a new message rises once; opening the chat, a redraw and an answer that goes on move nothing; Send becomes Stop softly", skip, async (t) => {
  const x = await phone(t), { p, st } = x; await p.evaluate(() => { window.__rise = []; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { if (this.closest(".cd-thread")) window.__rise.push(this.textContent.trim().slice(0, 30)); if (this.matches(".cd-send")) window.__send = (window.__send || 0) + 1; return a.call(this, k, o); }; });
  const rose = () => p.evaluate(() => window.__rise.splice(0)); await x.rosa(); await p.waitForTimeout(300); assert.deepEqual(await rose(), [], "the chat opened");
  await p.fill("#gfGloopyApp #cdIn", "Book the second"); await p.evaluate(() => { window.__send = 0; }); await p.tap("#gfGloopyApp .cd-send:not(.cd-stop)"); await p.waitForFunction(() => document.querySelectorAll("#gfGloopyApp .cd-user").length === 2); await p.waitForTimeout(700); assert.deepEqual(await rose(), ["ABook the second"], "with the picture beside it (2026-12-30)"); assert.ok(await p.evaluate(() => window.__send > 0), "Send and Stop"); assert.deepEqual(await x.felt(), ["light"], "the message is felt, once");
  st.ev.push({ type: "text", text: "On it now.", at: Date.now() }); await p.waitForFunction(() => /On it now/.test(document.querySelector("#gfGloopyApp .cd-thread").innerText), null, { timeout: 15000 }); await p.waitForTimeout(300); assert.deepEqual(await rose(), ["On it now."]);
  await p.evaluate(() => window.dispatchEvent(new Event("resize"))); await p.waitForTimeout(300); await p.tap("#gfGloopyApp #cdMenu"); await x.rest(); await p.tap('#gfRecents [data-gl="gloopy-money"]'); await x.rest(); await p.tap("#gfGloopyApp #cdMenu"); await x.rest(); await p.tap('#gfRecents [data-gl="gloopy-rosa"]'); await p.waitForFunction(() => /On it now/.test(document.querySelector("#gfGloopyApp .cd-thread").innerText)); await p.waitForTimeout(500); assert.deepEqual(await rose(), [], "nothing again when it is opened again");
});

test("PM8 vibrations in the app: one light for a tab, a held row and none for scrolling or keys; an answered card says so; an app without the plugin stays silent and well", skip, async (t) => {
  const card = () => ({ ev: [{ type: "user", text: "Find a hotel", at: Date.now() - 9e5 }, { type: "text", text: "I found three.", at: Date.now() - 8e5 }, { type: "approval", id: "k1", tool: "browser", step: "book this room", detail: "$140", at: Date.now() - 7e4 }], pending: "k1" });
  const x = await phone(t, { ua: IOS_UA, init: HAPTICS, st: card() }), { p } = x; await x.list(); assert.deepEqual(await x.felt(), []);
  await p.tap(tab("coder")); await x.rest(); assert.deepEqual(await x.felt(), ["LIGHT"]); await p.tap(tab("coder")); await p.waitForTimeout(150); assert.equal((await x.felt()).length, 1, "the tab one is on already"); await p.tap(tab("gloopy")); await x.rest(); assert.equal((await x.felt()).length, 2);
  await x.touch("touchStart", 200, 420); for (let y = 410; y > 250; y -= 20) await x.touch("touchMove", 200, y); await x.touch("touchEnd"); await p.fill("#glsQ", "ro"); await p.fill("#glsQ", ""); assert.equal((await x.felt()).length, 2, "scrolling and typing");
  await x.rosa(); await p.tap("#gfGloopyApp .gf-askc-yes"); await p.waitForFunction(() => /Allowed/.test(document.querySelector("#gfGloopyApp .cd-thread").innerText)); await p.waitForTimeout(400); assert.deepEqual((await x.felt()).slice(2), ["SUCCESS"], "the answer alone, not its message too");
  const o = await phone(t, { ua: IOS_UA, init: shell(), st: card() }); await o.list(); await o.p.tap(tab("coder")); await o.rest(); await o.p.tap(tab("gloopy")); await o.rest(); await o.rosa(); await o.p.tap("#gfGloopyApp .gf-askc-no"); await o.p.waitForTimeout(150); assert.deepEqual(await o.felt(), [], "no plugin: silent, and not by the browser either"); assert.deepEqual([...x.s.errors, ...o.s.errors], []);
  const w = await phone(t, { st: card() }); await w.list(); await w.p.tap(tab("coder")); await w.rest(); assert.deepEqual(await w.felt(), ["light"], "the website: the browser's own"); await w.p.tap(tab("gloopy")); await w.rest(); await w.rosa(); await w.p.tap("#gfGloopyApp [data-ask-add]"); await w.p.fill("#gfGloopyApp [data-ask-note]", "The cheaper one"); await w.p.tap("#gfGloopyApp [data-ask-send]"); await w.p.waitForTimeout(150); assert.deepEqual(await w.felt(), ["light", "light", "more"]);
});

test("PM9 reduced motion: every screen is simply there, nothing moves, and the vibrations stay", skip, async (t) => {
  const x = await phone(t, { reduced: true, ua: IOS_UA, init: HAPTICS }), { p } = x; await p.evaluate(() => { window.__n = 0; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { window.__n++; return a.call(this, k, o); }; });
  await x.list(); await p.tap(tab("coder")); assert.deepEqual([(await x.at()).left, (await x.at()).moving], [0, 0]); await p.tap(tab("you")); assert.equal((await x.at()).you, true); await p.tap("#phYou .ph-gear"); assert.equal((await x.at()).page, "set"); await p.tap(".cd-set-back"); assert.equal((await x.at()).you, true); await p.tap(tab("gloopy")); await x.rosa(); await x.pull(270); await x.touch("touchEnd"); await p.waitForFunction(() => window.gfPhoneUI.listOpen());
  assert.equal(await p.evaluate(() => window.__n), 0); assert.equal(await p.locator(".phm-pill").count(), 0); assert.ok((await x.felt()).includes("LIGHT")); assert.deepEqual(x.s.errors, []);
});

test("PM20 while a chat slides over the list, the strip under the phone's status bar keeps its color", skip, async (t) => {
  const x = await phone(t), { p } = x, c = await x.s.ctx.newCDPSession(p); await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34, topMax: 59, bottomMax: 34 } }); await x.rosa(); await x.pull(150);
  const [dim, chat] = await p.evaluate(() => [".phm-dim", "#gfGloopyApp"].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top))); assert.deepEqual([dim, chat], [59, 59]); await x.touch("touchEnd");
});

test("PM10 a computer: no highlight, no vibration, nothing of this moves and no box or color is another", skip, async (t) => {
  const x = await phone(t, { ua: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", site: { width: 1280, height: 800, touch: false } }), { p } = x;
  await p.evaluate(() => { window.__n = 0; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { window.__n++; return a.call(this, k, o); }; });
  await p.click(tab("coder")); await p.waitForTimeout(300); await p.click(tab("gloopy")); await p.waitForTimeout(300); await p.click('[data-gl="gloopy-rosa"]'); await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(() => [window.__n, window.__buzz.length, document.querySelectorAll(".phm-pill, .phm-stage, .phm-keep, .phm-dim").length, document.documentElement.classList.contains("phm"), getComputedStyle(document.querySelector(".gls-bot")).contentVisibility]), [0, 0, 0, false, "visible"]);
  // Without this file and its styles, every box is where it is with them.
  const [a, b] = await p.evaluate(() => { // (both in one go: the figures on the page move by themselves)
    const boxes = () => [...document.querySelectorAll("#gfShell *")].filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [e.tagName, r.x, r.y, r.width, r.height, c.color, c.backgroundColor, c.touchAction].join(" "); }).join("\n");
    const l = boxes(); document.querySelector('link[href="/phone-motion.css"]').remove(); return [l, boxes()];
  }); assert.equal(b, a); assert.deepEqual(x.s.errors, []);
});

test("PM13 what leaves is a picture nothing on the page finds, in the look of the moment, dark once dark is on, and gone after", skip, async (t) => {
  const x = await phone(t, { init: "{ const a = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { const r = a.call(this, o); if (this.className === 'phm-stage' || !this.className) window.__room = r; return r; }; }" }), { p } = x; await x.list(); await p.waitForFunction(() => window.__room, null, { timeout: 8000 }); await p.waitForTimeout(500);
  const seen = async (act) => { await p.evaluate(() => { const my = window.__s = []; const go = () => { if (window.__s !== my) return; const d = window.__room.querySelector('link[href="/coder-dark.css"]'), g = window.__room.querySelector(".cd-page"); if (g) my.push([getComputedStyle(g).backgroundColor, d.media, document.querySelectorAll(".cd-page").length, document.querySelectorAll('[id="phTitle"]').length]); requestAnimationFrame(go); }; requestAnimationFrame(go); }); await act(); await x.rest(); await p.waitForTimeout(100); const s = await p.evaluate(() => { const l = window.__s; window.__s = null; return l; }); assert.ok(s.length > 1, "a picture"); assert.equal(await p.evaluate(() => window.__room.querySelectorAll("html").length), 0, "gone"); return s; };
  await p.tap(tab("you")); await x.rest(); const back = async () => { await p.tap("#phYou .ph-gear"); await x.rest(); return seen(() => p.tap(".cd-set-back")); };
  const l = await back(); assert.ok(l.every((s) => s[2] === 0 && s[3] <= 1)); await p.evaluate(() => window.gfTheme.set("dark")); await p.waitForTimeout(400);
  const d = await back(), on = await p.evaluate(() => document.querySelector("#gfDarkCss").media); assert.notEqual(on, "not all", "the page went dark"); assert.equal(d[0][1], on); assert.notEqual(d[0][0], l[0][0]); assert.deepEqual(x.s.errors, []);
});

test("PM14 Allow, Ask, Never: the chosen glides and is felt once, and what was chosen is kept; a row that goes leaves the others gliding up", skip, async (t) => {
  const x = await phone(t), { p, st } = x; await x.list(); await p.tap("#gfSideBtn"); await p.tap('.ph-pop [data-go="permissions"]'); await p.waitForSelector(".gls-perm"); await x.rest(); await p.evaluate(() => { window.__th = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.className === "phm-thumb") window.__th++; }))).observe(document.body, { subtree: true, childList: true }); });
  const label = p.locator('.gls-perm label:has([value="ask"]:not(:checked))').first(), name = await label.locator("input").getAttribute("name"); await label.scrollIntoViewIfNeeded(); const felt = (await x.felt()).length; await label.tap(); await p.waitForTimeout(700);
  assert.deepEqual(st.perms, { [name]: "ask" }); assert.equal(await p.evaluate(() => window.__th), 1, "it glided"); assert.equal(await p.locator(".phm-thumb, .phm-turn").count(), 0); assert.equal(await p.locator('[name="' + name + '"][value="ask"]').isChecked(), true); assert.equal((await x.felt()).length, felt + 1);
  await p.goBack(); await p.waitForFunction(() => window.gfPhoneUI.listOpen()); await x.rest(); await p.waitForTimeout(700); const n = await p.evaluate(async () => { const l = [...document.querySelectorAll("#gfRecents [data-gl]")]; l[1].remove(); await new Promise((r) => requestAnimationFrame(r)); return l.slice(2).filter((e) => e.getAnimations().some((a) => a.constructor.name === "Animation")).length; }); assert.ok(n > 0, "the ones under it glide"); assert.deepEqual(x.s.errors, []);
});

test("PM11 each place's list keeps where it was scrolled to", skip, async (t) => {
  const many = () => [...MATES(), ...Array.from({ length: 40 }, (_, i) => ({ id: "gloopy-m" + i, name: "Helper " + i, look: { shape: "cat" }, status: "idle", at: Date.now() - (i + 40) * 36e5, last: "Done" }))];
  const x = await phone(t, { mates: many }), { p } = x; await x.list(); await p.evaluate(() => { document.querySelector("#gfRecents").scrollTop = 700; }); await p.waitForTimeout(200); const was = await p.evaluate(() => document.querySelector("#gfRecents").scrollTop); assert.ok(was > 600);
  await p.tap(tab("coder")); await x.rest(); await p.tap(tab("gloopy")); await x.rest(); const now = await p.evaluate(() => document.querySelector("#gfRecents").scrollTop); assert.ok(Math.abs(now - was) < 30, was + " and " + now);
});

test("PM12 the phone apps have the plugin, at an exact version for Capacitor 8, on both sides", () => {
  const v = JSON.parse(read("mobile/package.json")).dependencies["@capacitor/haptics"]; assert.match(v || "", /^8\.\d+\.\d+$/); assert.equal(JSON.parse(read("mobile/package-lock.json")).packages["node_modules/@capacitor/haptics"].version, v);
  assert.match(read("mobile/android/capacitor.settings.gradle"), /capacitor-haptics/); assert.match(read("mobile/android/app/capacitor.build.gradle"), /capacitor-haptics/); assert.match(read("mobile/ios/App/CapApp-SPM/Package.swift"), /CapacitorHaptics/); assert.match(read("mobile/www/THIRD-PARTY-NOTICES.txt"), /@capacitor\/haptics/);
  const css = readFileSync(base + "phone-motion.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, ""); assert.doesNotMatch(css, /filter:|(?:^|[\s;{])(?:left|top|width|height) [\d.]+m?s/, "only transform and opacity move");
});
