// THE MATES' SCHEDULE PAGE (2026-12-27; public/mate-schedule.js), in a real browser against made-up answers: no network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { still } from "./fixtures/window-look.mjs";
test.after(done);
const D = 864e5, H = 36e5, now = Date.now(), mid = (n = 0) => { const t = new Date(now); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); }, tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const T = (id, o) => ({ id, name: id, task: "Do " + id, since: 1, tz, every: "day", time: "08:00", next: +mid(1) + 8 * H, chat: "gloopy-inbox", ...o });
const W = (id, o) => ({ id, at: now - D, until: now + 30 * D, again: true, kind: "page", url: "https://shop.example.com/a", title: "Jacket", name: "Jacket", when: "It’s back in stock", words: "When it’s back in stock", on: ["changed"], minutes: 15, chat: "gloopy-rosa", task: "", ...o });
/** The page, with these; `s`: what it answers next (changed by the page's own presses), `s.sent`: what was asked. */
async function page({ tasks = [], alerts = [], log = [], cons = [], devices, size, paused, ...o } = {}) {
  const s = { schedules: tasks, watches: alerts, log, paused, sent: [], fail: null };
  const x = await open({ at: "/gloopy/schedule", wait: false, ...o, answer: (k, b, u) => {
    const w = /\/watches$/.test(u.pathname); if (!w && !/gloopy-main\/schedules$/.test(u.pathname)) return undefined;
    if (b && Object.keys(b).length) { s.sent.push(b); if (s.fail) return s.fail; if (w && b.action === "pause") s.watches = s.watches.map((y) => (y.id === b.id ? { ...y, paused: true } : y)); if (b.pause) s.schedules = s.schedules.map((y) => (y.id === b.pause ? { ...y, paused: true } : y)); if (b.paused === false) s.paused = false; if (b.add) s.schedules = [...s.schedules, T("new", { ...b.add, name: b.add.task, next: b.next || +mid(9) + 8 * H })]; }
    return w ? { ok: true, watches: s.watches, apps: {}, connectors: cons, devices } : { ok: true, schedules: s.schedules, log: s.log, paused: s.paused };
  } }), p = x.p; if (size) await p.setViewportSize({ width: size[0], height: size[1] });
  await p.waitForSelector(".mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); return { ...x, s, fits: () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) };
}
const many = Array.from({ length: 12 }, (_, i) => T("t" + i, { name: "Task number " + i, time: String(7 + i).padStart(2, "0") + ":00" }));

test("MS1 a week: seven days, today marked, the arrows move it by a week and back, and it says which days", async () => {
  const { p, end } = await page({ tasks: [T("a")] }); assert.equal(await p.locator(".mts-col").count(), 7); assert.equal(await p.innerText(".mts-col h3.is-now b"), String(mid().getDate())); assert.equal(await p.locator('[aria-current="date"]').count(), 1);
  const was = await p.innerText(".mts-h h2"); assert.match(was, /^\w+ \d+ – (\w+ )?\d+/); await p.focus("#mtsNext"); await p.keyboard.press("Enter"); assert.notEqual(await p.innerText(".mts-h h2"), was); assert.equal(await p.locator(".mts-it").count(), 7); assert.equal(await p.evaluate(() => document.activeElement.id), "mtsNext", "the keyboard stays on the arrow"); await p.click("#mtsPrev"); assert.equal(await p.innerText(".mts-h h2"), was); await end();
});

test("MS2 a day with more than fits scrolls by itself: no bar, a fade where more is, all of it by keyboard; the page and the other days stay", async () => {
  const { p, end } = await page({ tasks: many }); await p.click("#mtsNext"); const d = p.locator(".mts-day").nth(2), g = () => d.evaluate((e) => ({ more: e.scrollHeight > e.clientHeight, bar: e.offsetWidth - e.clientWidth, up: e.classList.contains("is-up"), down: e.classList.contains("is-down"), mask: getComputedStyle(e).maskImage, top: e.scrollTop }));
  let a = await g(); assert.deepEqual([a.more, a.bar, a.up, a.down], [true, 0, false, true]); assert.match(a.mask, /gradient/); await d.evaluate((e) => { e.scrollTop = e.scrollHeight; }); await p.waitForTimeout(120); a = await g(); assert.deepEqual([a.up, a.down], [true, false]); assert.equal(await p.locator(".mts-day").nth(3).evaluate((e) => e.scrollTop), 0);
  await d.evaluate((e) => { e.scrollTop = 0; }); await d.locator(".mts-it").first().focus(); for (let i = 0; i < 11; i++) await p.keyboard.press("Tab"); assert.match(await p.evaluate(() => document.activeElement.getAttribute("aria-label")), /^Task number 11, /); assert.equal(await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), q = document.activeElement.closest(".mts-day").getBoundingClientRect(); return r.top >= q.top - 1 && r.bottom <= q.bottom + 1; }), true, "the one with the keyboard is in sight");
  const top = (await g()).top; assert.ok(top > 0); await p.keyboard.press("Enter"); await p.waitForSelector(".mts-open"); await p.keyboard.press("Escape"); await p.waitForFunction(() => /^Task number 11/.test(document.activeElement.getAttribute("aria-label") || "")); assert.equal((await g()).top, top, "back where it was"); await end();
});

test("MS3 a long name is two lines, then …; an off one is grey and says Off; every few hours comes last", async () => {
  const { p, end } = await page({ tasks: [T("h", { every: "hours", hours: 3, anchor: now - 9 * D, name: "Prices" }), T("a", { name: "A very long name for a task that will never fit in one narrow column of a week " + "x".repeat(60) }), T("o", { paused: true, time: "09:00", name: "Water" })] }); await p.click("#mtsNext"); const c = p.locator(".mts-day").first();
  assert.deepEqual(await c.locator(".mts-it > span:last-child").allInnerTexts(), ["8:00 AM", "Off", "Every 3 hours"]); assert.ok(await c.locator(".mts-it b").first().evaluate((e) => e.clientHeight <= 36 && e.scrollHeight > e.clientHeight)); assert.ok(await c.locator(".is-off").evaluate((e) => Number(getComputedStyle(e).opacity) < 0.6)); assert.match(await c.locator(".is-off").getAttribute("aria-label"), /^Water, Inbox, off|^Water, Inbox, 9:00 AM, off$/); await end();
});

for (const [name, o] of [["a phone", { phone: true }], ["a narrow window", { size: [860, 700] }]]) test("MS4 " + name + ": a row of days, open on today; the chosen one's tasks in a list with switches; the week arrows keep the day", async () => {
  const { p, s, fits, end } = await page({ tasks: [T("a", { name: "Emails", time: "23:59" }), T("k", { name: "Only then", every: "week", days: [["sun", "mon", "tue", "wed", "thu", "fri", "sat"][mid(7).getDay()]], time: "10:00" })], ...o }); assert.equal(await p.locator(".mts-week").count(), 0); assert.equal(await p.innerText('.mts-days [aria-pressed="true"] b'), String(mid().getDate())); await fits();
  await p.click("#mtsNext"); assert.deepEqual(await p.$$eval(".mts-list b", (l) => l.map((e) => e.textContent)), ["Only then", "Emails"]); assert.equal(await p.innerText('.mts-days [aria-pressed="true"] b'), String(mid(7).getDate())); await p.click('.mts-list [data-id="a"] .mts-sw'); await p.waitForSelector('.mts-list .is-off [aria-checked="false"]'); assert.deepEqual(s.sent, [{ pause: "a" }]);
  await p.click(".mts-days button:not([aria-pressed=true]) >> nth=0"); assert.deepEqual(await p.$$eval(".mts-list b", (l) => l.map((e) => e.textContent)), ["Emails"]); assert.equal(await p.evaluate(() => /^mtsD/.test(document.activeElement.id)), true); await end();
});

test("MS5 Tasks and Alerts: Back and Forward go between them, a reload keeps the one open, the arrow keys move, and the sidebar opens Tasks", async () => {
  const { p, end } = await page({ tasks: [T("a")], alerts: [W("w1")] }), on = () => p.innerText('.mks-top [aria-selected="true"]'); assert.equal(await on(), "Tasks"); await p.focus('[data-mts-top="tasks"]'); await p.keyboard.press("ArrowRight"); assert.equal(await on(), "Alerts"); assert.equal(await p.evaluate(() => document.activeElement.textContent), "Alerts"); assert.equal(await p.innerText(".mts-h h2"), "1 alert");
  await p.goBack(); await p.waitForSelector(".mts-week"); assert.equal(await on(), "Tasks"); await p.goForward(); await p.waitForSelector(".mts-list"); await p.reload(); await p.waitForSelector(".mts-list li"); assert.equal(await on(), "Alerts");
  await p.click(".mts-row"); await p.waitForSelector(".mts-open"); await p.goBack(); await p.waitForSelector(".mts-week"); assert.equal(await p.locator(".gls-dlg").count(), 0, "a window left open goes with its page"); await p.goForward(); await p.waitForSelector(".mts-list"); await p.click("#glsSched"); await p.waitForSelector(".mts-week"); assert.equal(await on(), "Tasks"); await end();
});

test("MS6 a task opened: what, when and the last times in words; one pressed opens that Mate's chat; none: no heading", async () => {
  const log = [{ at: +mid(-3) + 8 * H, id: "a", result: "skipped", why: "Inbox was busy" }, { at: +mid(-2) + 8 * H, id: "a", result: "ran", outcome: "failed" }, { at: +mid(-1) + 8 * H, id: "a", result: "ran", outcome: "succeeded" }, { at: +mid(-1) + 9 * H, id: "a", result: "test", outcome: "succeeded" }];
  const { p, end } = await page({ tasks: [T("a", { name: "Email summary", every: "weekday", task: "Read my email." }), T("b", { name: "Other", every: "month", day: 3 }), T("d", { every: "week", days: ["tue", "mon", "sun"] })], log }); await p.click("#mtsNext"); await p.click('.mts-it[data-id="a"]'); const t = await p.innerText(".mts-open");
  assert.match(t, /Email summary\s+Inbox\s+On\s+What to do\s+Read my email\.\s+When\s+Weekdays at 8:00 AM\s+Recents/); assert.deepEqual(await p.$$eval(".mts-rec :is(small, .mts-fail)", (l) => l.map((e) => e.textContent)), ["Done", "Failed", "Skipped"]); assert.match(await p.innerText(".mts-rec button:last-child"), /Inbox was busy/); await p.click(".mts-rec button"); await p.waitForFunction(() => document.querySelector(".gls-me b")?.textContent === "Inbox"); assert.equal(await p.locator(".mts, .gls-dlg").count(), 0);
  await p.click("#glsSched"); await p.click("#mtsNext"); await p.click('.mts-it[data-id="d"]'); assert.match(await p.innerText(".mts-open"), /Sundays, Mondays and Tuesdays at 8:00 AM/); assert.equal(await p.locator(".mts-rec").count(), 0); assert.doesNotMatch(await p.innerText(".mts-open"), /Recents/); await end();
});

test("MS7 an alert opened: only the times it alerted; its trouble and today's limit are said in the row and in it", async () => {
  const { p, end } = await page({ alerts: [W("w1", { alerts: [{ at: now - 9 * D, what: "Back in stock" }, { at: now - D, what: "Two left" }] }), W("w2", { title: "Tickets", trouble: "The page needs a sign-in." }), W("w3", { title: "News", rest: now + 9 * H })], log: [{ at: now - 2 * D, id: "w1", result: "skipped" }] }); await p.click('[data-mts-top="alerts"]');
  assert.match(await p.innerText('[data-id="w2"]'), /needs a sign-in/); assert.match(await p.innerText('[data-id="w3"]'), /as often as it can be today/); await p.click("#mts-w1"); assert.deepEqual(await p.$$eval(".mts-rec small", (l) => l.map((e) => e.textContent)), ["Two left", "Back in stock"]); assert.match(await p.innerText(".mts-open"), /What to watch\s+shop\.example\.com\/a\s+Alert me when\s+It’s back in stock/); await p.keyboard.press("Escape"); await p.click("#mts-w2"); assert.match(await p.innerText(".mts-note"), /needs a sign-in/); await end();
});

test("MS8 a new task is in sight once made, also when its first time is another week; words on the page are only words", async () => {
  const { p, s, end } = await page({ tasks: [T("x", { name: '<img src=x onerror="window.__bad=1">', task: "<b>hi</b>" })] }); await p.click("#mtsNew"); await p.fill("#glsTask", "Pay rent"); await p.selectOption("#glsEvery", "month"); await p.selectOption("#glsDay", String(mid(9).getDate() > 28 ? 1 : mid(9).getDate())); await p.evaluate(() => 0); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => [...document.querySelectorAll(".mts-it b")].some((e) => e.textContent === "Pay rent") || !document.querySelector(".gls-dlg")); assert.equal(s.sent[0].add.every, "month"); if (mid(9).getDate() <= 28) assert.ok((await p.$$eval(".mts-it b", (l) => l.map((e) => e.textContent))).includes("Pay rent"));
  await p.click("#mtsNext"); assert.equal(await p.locator(".mts-it img").count(), 0); await p.click('.mts-it[data-id="x"] >> nth=0'); assert.equal(await p.innerText(".mts-open .mts-v >> nth=0"), "<b>hi</b>"); assert.equal(await p.evaluate(() => window.__bad), undefined); await end();
});

test("MS9 all of them off: said, each one Off, and turned on again from here; nothing yet: the drawing's words", async () => {
  const { p, s, end } = await page({ tasks: [T("a")], paused: true }); await p.click("#mtsNext"); assert.equal(await p.locator(".mts-it.is-off").count(), 7); await p.click("#glsAllOn"); await p.waitForFunction(() => !document.querySelector(".mts-it.is-off")); assert.deepEqual(s.sent, [{ paused: false }]); await end();
  const e = await page({ phone: true }); assert.match(await e.p.innerText(".mts-none"), /No tasks yet\s+Your Mates can do things for you at the time you choose\./); assert.ok(await e.fits()); await e.p.click('[data-mts-top="alerts"]'); assert.match(await e.p.innerText(".mts-none"), /No alerts yet/); assert.equal(await e.p.innerText(".mts-h h2"), ""); await e.end();
});

const CONS = [["notion", "Notion"], ["stripe", "Stripe"], ["linear", "Linear"]].map(([id, name]) => ({ id, name })), newAlert = async (o) => { const x = await page({ cons: CONS, ...o }); await x.p.click('[data-mts-top="alerts"]'); await x.p.click("#mtsNew"); await x.p.waitForSelector(".mts-form"); return x; };
const send = (p) => p.click('.gls-dlg [type="submit"]'), sent = async (x, n) => { for (let i = 0; i < 60 && x.s.sent.length < n; i++) await x.p.waitForTimeout(40); return x.s.sent[n - 1]; };

test("MS10 What to watch is a list in the open, one at a time: arrow keys, one stop of the Tab key, and a check on the picked one", async () => {
  const x = await newAlert(), { p, end } = x, on = () => p.$$eval(".mts-what .mts-p", (l) => l.filter((e) => getComputedStyle(e.querySelector("i")).visibility === "visible").map((e) => e.innerText.trim())); assert.equal(await p.locator(".mts-what .mts-cb").count(), 0); assert.deepEqual(await on(), ["A web page"]);
  assert.deepEqual(await p.$eval(".mts-what fieldset", (e) => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).backgroundColor, e.querySelector("legend").textContent]), ["0px", "rgba(0, 0, 0, 0)", "What to watch"]);
  await p.focus(".mts-form .mts-cb"); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.type), "radio"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); assert.deepEqual(await on(), ["Notion"]); assert.equal(await p.isVisible("#glwUrl"), false); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.id), "mtsWhen"); await p.click('.mts-what .mts-p:has-text("A web page")'); assert.deepEqual(await on(), ["A web page"]); assert.equal(await p.isVisible("#glwUrl"), true); await end();
});

test("MS11 Notify me: on at first; off, its box goes and its words are kept until the window closes; too long is said", async () => {
  const x = await newAlert(), { p, end } = x, b = "#mtsNotify"; assert.equal(await p.getAttribute("#mtsNotifyOn", "aria-checked"), "true"); assert.equal(await p.getAttribute(b, "placeholder"), "When it’s done"); await p.fill(b, "When you buy it"); await p.click("#mtsNotifyOn"); assert.equal(await p.isVisible(b), false); assert.equal(await p.innerText("#mtsNotifyOn"), "Off"); await p.click("#mtsNotifyOn"); assert.equal(await p.inputValue(b), "When you buy it");
  await p.fill("#glwUrl", "shop.example.com/a"); await p.fill("#mtsWhen", "When it is $5, buy it."); await p.fill(b, "y".repeat(301)); await send(p); assert.match(await p.innerText(".gls-dlg > .gls-err"), /300 characters, and it has 301/); await p.fill(b, "When you buy it"); await p.click("#mtsNotifyOn"); await send(p); const o = await sent(x, 1); assert.deepEqual([o.notifyOn, o.notify, o.instructions, o.minutes], [false, "When you buy it", "When it is $5, buy it.", 15]); await end();
});

test("MS12 words that don't say enough: the question is under the box, all that was typed stays, and typing takes it away", async () => {
  const x = await newAlert(), { p, s, end } = x; await p.fill("#glwUrl", "shop.example.com/a"); await p.fill("#mtsWhen", "Buy it"); await p.fill("#mtsNotify", "Then"); s.fail = [400, { error: "When should it be bought?", question: true }]; await send(p); await p.waitForSelector(".mts-ask"); assert.equal(await p.innerText(".mts-ask"), "When should it be bought?"); assert.equal(await p.$eval("#mtsWhen", (e) => e.nextElementSibling.className), "mts-bad mts-ask"); assert.equal(await p.evaluate(() => document.activeElement.id), "mtsWhen"); assert.deepEqual([await p.inputValue("#glwUrl"), await p.inputValue("#mtsWhen"), await p.inputValue("#mtsNotify")], ["shop.example.com/a", "Buy it", "Then"]);
  await p.keyboard.type(" at $5"); assert.equal(await p.locator(".mts-ask").count(), 0); s.fail = null; await send(p); await p.waitForFunction(() => !document.querySelector(".gls-dlg")); await end();
});

test("MS13 an older alert opened to change: when and what in one box, its 10 minutes kept, and nothing sent that was not touched", async () => {
  const x = await page({ cons: CONS, alerts: [W("w1", { kind: "app", connector: "gone", app: "Trello", url: undefined, when: "a card is added", task: "add it to my list.", minutes: 10, again: false })] }), { p, end } = x; await p.click('[data-mts-top="alerts"]'); await p.click("#mts-w1"); assert.match(await p.innerText(".mts-open"), /Alert me when\s+a card is added\s+Also do\s+add it to my list\.\s+Notify me\s+When it’s done/); await p.click("[data-edit]");
  assert.equal(await p.inputValue("#mtsWhen"), "When a card is added, add it to my list."); assert.equal((await p.innerText(".mts-what .mts-p:has(input:checked)")).trim().split("\n").pop(), "Trello"); assert.equal(await p.$eval("#glwEvery", (e) => e.selectedOptions[0].textContent), "10 minutes"); await send(p); const a = await sent(x, 1); assert.deepEqual([a.action, a.id, a.instructions, a.minutes, a.again, a.connector, a.notifyOn, a.days], ["edit", "w1", undefined, 10, false, "gone", true, undefined]);
  await p.waitForFunction(() => !document.querySelector(".gls-dlg")); await p.click("#mts-w1"); await p.click("[data-edit]"); await p.fill("#mtsWhen", "When a card is added, read it to me."); await p.selectOption("#glwEvery", "15"); await send(p); const b = await sent(x, 2); assert.deepEqual([b.instructions, b.minutes], ["When a card is added, read it to me.", 15]); await end();
});

for (const [name, o] of [["a small phone", { phone: true, size: [360, 640] }], ["a short window", { size: [1280, 560] }]]) test("MS14 " + name + ": twelve connectors and long words: the middle scrolls, the title and Create stay, the box is as tall as its words", async () => {
  const x = await newAlert({ ...o, cons: Array.from({ length: 12 }, (_, i) => ({ id: "c" + i, name: i ? "Connector " + i : "A connector with a name that is far too long for one line of a small phone" })) }), { p, end } = x, inside = () => p.evaluate(() => { const d = document.querySelector(".gls-dlg").getBoundingClientRect(), b = document.querySelector('.gls-dlg [type="submit"]').getBoundingClientRect(), t = document.querySelector(".gls-dlg .mks-dh").getBoundingClientRect(), m = document.querySelector(".gls-dlg .mks-form"); return [d.top >= 0 && d.bottom <= innerHeight, b.bottom <= innerHeight, t.top >= 0, m.scrollHeight > m.clientHeight, m.scrollWidth <= m.clientWidth, document.documentElement.scrollWidth <= innerWidth]; });
  await still(p); assert.deepEqual(await inside(), [true, true, true, true, true, true]); const h = () => p.$eval("#mtsWhen", (e) => e.offsetHeight), was = await h(); await p.fill("#mtsWhen", "When the price goes down, tell me about it and add it to my list. ".repeat(4)); assert.ok(await h() > was + 40); assert.ok(await p.$eval("#mtsWhen", (e) => e.scrollHeight <= e.clientHeight + 1)); await p.focus("#mtsNotify"); assert.deepEqual(await inside(), [true, true, true, true, true, true]); await end();
});

test("MS15 a new alert: a connector whose reading tools are all on Ask is there, grey, and says what to change; the alert that already uses it keeps it", async () => {
  const why = "Set one of its reading tools to Always allow in Permissions first.", cons = [...CONS, { id: "mail", name: "Mail", why }], row = '.mts-what .mts-p:has(input[value="mail"])';
  const { p, end } = await newAlert({ cons }); assert.equal(await p.locator(row + " input").isDisabled(), true); assert.equal((await p.innerText(row + " span:has(small)")).replace(/\s+/g, " ").trim(), "Mail " + why); assert.equal(await p.locator(".mts-what input:disabled").count(), 1); await end();
  const y = await page({ cons, alerts: [W("m", { kind: "app", connector: "mail", app: "Mail", name: "Bills", url: undefined })] }); await y.p.click('[data-mts-top="alerts"]'); await y.p.click("#mts-m"); await y.p.click("[data-edit]"); await y.p.waitForSelector(".mts-form"); assert.equal(await y.p.locator(row + " input").isChecked(), true); assert.equal(await y.p.locator(row + " input").isDisabled(), false); await y.end();
});
