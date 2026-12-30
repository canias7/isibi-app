// PULL DOWN TO READ A LIST AGAIN (2026-12-30): coder/public/phone-pull.js and .css, with real touches: Coder's chats, the Mates, a team's messages,
// Schedule and Pages; and what it must leave alone. (Messages' own list: messages-page.test.mjs has its world; here only its hook is checked.)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip, site, settled } from "./phone-site.mjs";
import { phoneApi, GROUPS, MATES, CHATS } from "./fixtures/phone-list.mjs";
import { shell, IOS_UA } from "./fixtures/phone-shell.mjs";

const browser = chromium ? await chromium.launch({ args: ["--no-sandbox"] }) : null; after(() => browser && browser.close());
const WEB = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const NOTES = `window.__buzz = []; try { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (x) => { window.__buzz.push(x); return true; } }); } catch (e) {}
  window.__took = []; addEventListener('touchmove', (e) => { window.__took.push(e.defaultPrevented); }, { passive: true });`;
const many = (n) => Array.from({ length: n }, (_, i) => ({ id: "m" + i, title: "Chat number " + i, repo: "ana/shop", branch: "main", base: "main", status: "idle", turn: 1, at: Date.now() - (i + 2) * 7e6 }));

/** The page on a phone; `st.asked`: what was asked of the server since the last look; `st.hold`: a promise an answer waits for; `st.bad`: no answer. */
async function phone(t, o = {}) {
  const st = { asked: [], hold: null, bad: false, chats: o.chats || CHATS(), mates: MATES(), ...o.st };
  const { api } = phoneApi({ groups: GROUPS, chats: () => st.chats, mates: () => st.mates, answer: (k) => { if (/^GET \/(projects|gloopy\/chats|gloopy\/groups|schedules|triggers|pages)$/.test(k)) st.asked.push(k.slice(4)); if (o.answer) return o.answer(k, st); } });
  const s = await site(browser, { width: 393, height: 852, start: o.start || "/", list: true, ready: false, ua: o.ua || WEB, init: (o.init || "") + NOTES, reduced: o.reduced, dark: o.dark, ...(o.site || {}), api: async (k, b, u) => { if (st.hold && /^GET .*\/(projects|gloopy\/chats|schedules|pages)$/.test(k)) await st.hold; if (st.bad && /^GET .*\/(projects|gloopy\/chats|schedules|pages)$/.test(k)) return "offline"; return api(k, b, u); } }), p = s.page;
  t.after(() => s.ctx.close()); await p.waitForFunction(() => !!window.gfPhoneUI); await p.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await p.waitForSelector("#gfRecents .ph-row", { timeout: 60000 });
  await p.tap('.gf-tab[data-agent="' + (o.start === "/gloopy" ? "gloopy" : "coder") + '"]'); await p.waitForSelector(o.start === "/gloopy" ? "#gfRecents [data-gl]" : "#gfRecents [data-chat]", { timeout: 60000 }); await p.waitForTimeout(300); await settled(p);
  const c = await s.ctx.newCDPSession(p), touch = (type, ...pts) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : pts.map(([x, y], id) => ({ x, y, id })) });
  const x = { p, s, st, touch,
    /** A finger from (x, y) down by `by`, left on the glass. */
    down: async (by, px = 200, y = 200, dx = 0) => { await touch("touchStart", [px, y]); const n = Math.max(1, Math.round(Math.abs(by) / 12)); for (let i = 1; i <= n; i++) { await touch("touchMove", [px + dx * i / n, y + by * i / n]); await p.waitForTimeout(8); } await p.waitForTimeout(60); },
    pull: async (by = 170, px, y, dx) => { await x.down(by, px, y, dx); await touch("touchEnd"); },
    /** The ring and how far the list is down. */
    at: () => p.evaluate(() => { const r = document.querySelector(".php"), s = r && r.firstChild, C = window.CoderPage.cur, m = C ? C.wrap : document.querySelector("#gfSideWrap .gf-col"), b = s && s.getBoundingClientRect(); return { ring: !!r, on: !!r && r.classList.contains("is-on"), seen: s ? Number(getComputedStyle(s).opacity) : 0, y: b ? Math.round(b.top + b.height / 2) : 0, cut: r ? Math.round(r.getBoundingClientRect().top) : 0, by: Math.round(new DOMMatrix(getComputedStyle(m).transform).f), line: (document.querySelector(".gf-ph-toast") || {}).textContent || "", say: (document.querySelector(".php-say") || {}).textContent || "" }; }),
    over: async () => { await p.waitForFunction(() => !document.querySelector(".php"), null, { timeout: 5000 }); await p.evaluate(() => new Promise((ok) => { let n = 4; const f = () => (n-- ? requestAnimationFrame(f) : ok()); f(); })); /* (with less motion asked for, the page gives every change a frame of its own) */ return x.at(); },
    open: async (k) => { await p.evaluate((k) => window.CoderPage.open(k), k); await p.waitForFunction((k) => window.CoderPage.cur && window.CoderPage.cur.hash === k && window.CoderPage.cur.wrap.gfAgain, k); await p.waitForTimeout(400); await settled(p); st.asked.length = 0; },
    names: () => p.$$eval("#gfRecents .ph-row b", (l) => l.map((e) => e.textContent)) };
  st.asked.length = 0; await p.evaluate(() => { window.__buzz.length = 0; window.__took.length = 0; if (window.__native) window.__native.calls.length = 0; }); return x;
}

test("PP1 Coder's chats: the ring follows the finger, one tick when it is far enough, letting go asks once, the new chat is there and nothing else changed", skip, async (t) => {
  const x = await phone(t), { p, st } = x; await p.fill("#cdRecentsSearch input", "a"); await p.evaluate(() => { document.activeElement.blur(); window.__same = document.querySelector("#cdRecentsSearch input"); }); await p.waitForTimeout(100); st.asked.length = 0;
  let go; st.hold = new Promise((ok) => { go = ok; }); await x.down(50); const near = await x.at(); await x.touch("touchMove", [200, 330]); await p.waitForTimeout(60); const mid = await x.at(); await x.touch("touchMove", [200, 380]); await p.waitForTimeout(60); const far = await x.at();
  assert.ok(near.ring && near.by > 5 && near.by < mid.by && mid.by < far.by, [near.by, mid.by, far.by].join()); assert.ok(near.seen < far.seen && far.seen === 1); assert.ok(near.y < far.y && far.y > far.cut, "over the list, under the bar"); assert.deepEqual(await p.evaluate(() => window.__buzz), [8], "one light tick");
  assert.deepEqual(st.asked, [], "nothing asked while it is held"); assert.ok((await p.evaluate(() => window.__took)).every(Boolean), "each move is taken: the browser's own pull to refresh has none");
  await x.touch("touchEnd"); await p.waitForTimeout(500); const on = await x.at(); assert.deepEqual([on.on, on.by, on.say, st.asked.join()], [true, 54, "Loading", ""], "it waits a little down, turning, while the answer is on its way");
  st.chats = [{ ...CHATS()[1], id: "new", title: "A chat made on the computer", at: Date.now() }, ...st.chats]; go(); st.hold = null; const end = await x.over();
  assert.deepEqual([end.by, end.line, end.say], [0, "", "Up to date"]); assert.equal(st.asked.filter((k) => k === "/projects").length, 1); assert.ok((await x.names()).includes("A chat made on the computer"));
  assert.ok(await p.evaluate(() => window.__same.isConnected && window.__same.value === "a"), "what was typed stays, in the same box"); assert.deepEqual(x.s.errors, []);
});

test("PP2 not far enough, turned back, or a second finger: nothing is asked and the list is where it was; no row opens", skip, async (t) => {
  const x = await phone(t), { p, st } = x;
  await x.pull(60); assert.equal((await x.over()).by, 0); await x.down(170); await x.touch("touchMove", [200, 215]); await p.waitForTimeout(40); await x.touch("touchEnd"); assert.equal((await x.over()).by, 0);
  await x.down(170); await x.touch("touchMove", [200, 370], [260, 400]); await p.waitForTimeout(40); await x.touch("touchEnd"); assert.equal((await x.over()).by, 0); await x.down(170); await x.touch("touchCancel"); assert.equal((await x.over()).by, 0);
  assert.deepEqual(st.asked, []); assert.ok(await p.evaluate(() => window.gfPhoneUI.listOpen()), "the row under the finger did not open"); await p.tap('#gfRecents [data-chat="c2"]'); await p.waitForFunction(() => !window.gfPhoneUI.listOpen()); assert.deepEqual(x.s.errors, []);
});

test("PP3 a list that is not at its top scrolls, and coming to the top while scrolling is no pull; up scrolls at once", skip, async (t) => {
  const x = await phone(t, { chats: many(40) }), { p, st } = x, top = () => p.evaluate(() => document.querySelector("#gfSideWrap .gf-col").scrollTop);
  await x.pull(-300, 200, 600); await p.waitForTimeout(300); const a = await top(); assert.ok(a > 100, "it scrolled " + a); await x.down(120, 200, 300); assert.equal((await x.at()).ring, false); await x.touch("touchEnd"); await p.waitForTimeout(400); assert.ok(await top() < a);
  await p.evaluate(() => { document.querySelector("#gfSideWrap .gf-col").scrollTop = 40; }); await x.down(300, 200, 250); assert.equal((await x.at()).ring, false, "through the top"); await x.touch("touchEnd"); assert.deepEqual(st.asked, []); assert.deepEqual(x.s.errors, []);
});

test("PP4 the Mates: their list and groups come again, no chat opens; it did not come: one line, the list stays, and the next pull works", skip, async (t) => {
  const x = await phone(t, { start: "/gloopy" }), { p, st } = x; await p.waitForSelector("#gfRecents [data-gl]"); await p.waitForTimeout(300); st.asked.length = 0;
  st.mates = [{ id: "gloopy-new", name: "Garden", look: { shape: "owl" }, status: "idle", at: Date.now(), last: "Water the roses" }, ...st.mates]; await x.pull(); await x.over(); assert.ok(st.asked.includes("/gloopy/chats") && st.asked.includes("/gloopy/groups")); assert.ok((await x.names()).includes("Garden")); assert.ok(await p.evaluate(() => window.gfPhoneUI.listOpen()));
  st.bad = true; const n = (await x.names()).length; await x.pull(); const s = await x.over(); assert.match(s.line, /^Couldn’t reload\. Check your connection and try again\.$/); assert.equal((await x.names()).length, n);
  st.bad = false; await x.pull(); assert.equal((await x.over()).line, "", "the line goes with the next one that worked"); assert.deepEqual(x.s.errors, []);
});

test("PP5 Schedule and Pages: read again in their place; a form or a menu over them, and a box that scrolls sideways, keep the finger", skip, async (t) => {
  const tasks = [{ id: "t1", name: "Morning report", enabled: true, has_schedule: true, cron_expression: "59 23 * * *", schedule: "every day", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone /* (still to come, whatever the hour of the test) */, prompt: "Say good morning", runs: [] }], pages = [{ id: "p1", title: "Numbers of the week", type: "slides", version: 1, at: Date.now(), updated: Date.now(), link: "https://gofarther.test/page/" + "a".repeat(22) }];
  const x = await phone(t, { answer: (k) => (/^GET \/(schedules|triggers)/.test(k) ? { ok: true, triggers: tasks, alerts: [], alerts_ready: true, tasks: [], chats: [], items: [], max: 10 } : k === "GET /pages" ? { ok: true, pages, shared: [], types: [{ id: "slides", name: "Slides", description: "A deck" }] } : undefined) }), { p, st } = x;
  await x.open("pages"); await p.fill("#cdPgFind", "e"); await p.evaluate(() => document.activeElement.blur()); pages.unshift({ ...pages[0], id: "p2", title: "Made elsewhere" }); await x.down(170, 200, 90); const s = await x.at(); assert.ok(s.by > 58 && s.cut >= 55, "under the page's bar"); await x.touch("touchEnd"); assert.equal((await x.over()).by, 0);
  assert.equal(st.asked.filter((k) => k === "/pages").length, 1); assert.ok(await p.isVisible("text=Made elsewhere")); assert.equal(await p.inputValue("#cdPgFind"), "e"); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".cd-page")).overscrollBehaviorY), "contain");
  st.bad = true; await x.pull(170, 200, 90); await x.over(); assert.ok(await p.isVisible(".cd-list-err")); assert.ok(await p.isVisible("text=Made elsewhere"), "what was there stays"); st.bad = false; await x.pull(170, 200, 90); await x.over(); assert.equal(await p.$(".cd-list-err"), null);
  await p.evaluate(() => window.CoderPage.close()); await x.open("schedule"); await p.fill("#cdsFind", "mor"); await p.evaluate(() => document.activeElement.blur()); tasks.push({ ...tasks[0], id: "t2", name: "Morning walk" }); await x.pull(170, 200, 400); await x.over(); assert.ok(st.asked.length >= 1, "asked"); assert.ok(await p.isVisible("text=Morning walk")); assert.equal(await p.inputValue("#cdsFind"), "mor");
  st.asked.length = 0; await p.tap("#mtsNew"); await p.waitForSelector(".gls-veil"); await x.pull(170, 200, 300); assert.equal((await x.at()).ring, false, "the form has the finger"); assert.ok(!st.asked.some((k) => /schedules|triggers/.test(k))); assert.deepEqual(x.s.errors, []);
});

test("PP6 not in a chat, not on the profile, not from the left edge, not a sideways swipe; a row held for its menu keeps it", skip, async (t) => {
  const x = await phone(t), { p, st } = x; await x.down(170, 12); assert.equal((await x.at()).ring, false, "the edge"); await x.touch("touchEnd"); await x.down(40, 120, 200, 160); assert.equal((await x.at()).ring, false, "sideways"); await x.touch("touchEnd");
  await p.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await settled(p); await x.touch("touchStart", [200, 210]); await p.waitForSelector(".ph-sheet, .ph-veil", { timeout: 3000 }); for (let y = 220; y < 400; y += 20) await x.touch("touchMove", [200, y]); assert.equal((await x.at()).ring, false, "held"); await x.touch("touchEnd"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".ph-veil")); await settled(p);
  await p.tap("#gfTabYou"); await settled(p); await x.pull(170, 200, 300); assert.equal((await x.at()).ring, false, "the profile"); await p.tap('.gf-tab[data-agent="coder"]'); await settled(p); await p.tap('#gfRecents [data-chat="c2"]'); await p.waitForFunction(() => /All tests pass/.test(document.querySelector("#gfApp .cd-log")?.innerText || "")); await settled(p); st.asked.length = 0;
  await x.pull(200, 200, 300); assert.equal((await x.at()).ring, false, "a chat"); assert.ok(!st.asked.includes("/projects")); assert.deepEqual(x.s.errors, []);
});

test("PP7 a list drawn again under the finger, and a place left while it reads: nothing stays behind", skip, async (t) => {
  const x = await phone(t), { p, st } = x; await x.down(120); st.chats = [...st.chats, { ...CHATS()[1], id: "z", title: "Zebra" }]; await p.evaluate(() => { const l = document.querySelector("#gfRecents"); l.innerHTML = l.innerHTML; }); await x.touch("touchMove", [200, 385]); await p.waitForTimeout(60); assert.ok((await x.at()).by > 58, "it goes on"); await x.touch("touchEnd"); assert.equal((await x.over()).by, 0);
  let go; st.hold = new Promise((ok) => { go = ok; }); await x.pull(); await p.waitForTimeout(350); assert.equal((await x.at()).on, true); await p.tap('.gf-tab[data-agent="gloopy"]'); await settled(p); let s = await x.at(); assert.deepEqual([s.ring, s.by], [false, 0], "gone with its list"); go(); st.hold = null; await p.waitForTimeout(700); s = await x.at(); assert.deepEqual([s.ring, s.by, s.line], [false, 0, ""]);
  assert.equal(await p.evaluate(() => document.querySelector("#gfSideWrap .gf-col").style.cssText.replace(/\s/g, "")), ""); assert.deepEqual(x.s.errors, []);
});

test("PP8 dark, still, small, sideways; and on a computer nothing of it", skip, async (t) => {
  for (const o of [{ reduced: true }, { dark: true, site: { width: 320, height: 568 } }, { site: { width: 667, height: 375 } }]) {
    const x = await phone(t, o), { p, st } = x; await x.down(170, 160, 170); const s = await x.at(); assert.ok(s.ring && s.by > 58, JSON.stringify(o)); await x.touch("touchEnd"); await p.waitForTimeout(100); if (o.reduced) assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".php svg")).animationName), "php-fade"); assert.equal((await x.over()).by, 0); assert.equal(st.asked.filter((k) => k === "/projects").length, 1); assert.deepEqual(x.s.errors, []); await x.s.ctx.close();
  }
  const s = await site(browser, { width: 1280, height: 800 }), c = await s.ctx.newCDPSession(s.page), g = (type, y) => c.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 120, y }] : [] }); await s.page.waitForTimeout(300); await g("touchStart", 300); for (let y = 310; y < 520; y += 15) await g("touchMove", y); assert.equal(await s.page.$(".php"), null); await g("touchEnd"); assert.deepEqual(s.errors, []); await s.ctx.close();
});

test("PP9 the iPhone's app: its own pull from the edge goes on as it was, and the tick is the phone's", skip, async (t) => {
  const HAPTICS = shell().replace("Plugins: {", "Plugins: { Haptics: plugin('Haptics', 'impact', 'notification'),"), x = await phone(t, { ua: IOS_UA, init: HAPTICS }), { p, st } = x; await x.pull(); await x.over(); assert.equal(st.asked.filter((k) => k === "/projects").length, 1);
  assert.deepEqual(await p.evaluate(() => window.__native.calls.filter((c) => /^Haptics/.test(c[0])).map((c) => c[1].style)), ["LIGHT"]); assert.deepEqual(x.s.errors, []);
});
