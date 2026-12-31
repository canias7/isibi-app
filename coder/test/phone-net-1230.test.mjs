// "NO INTERNET", AT THE TOP OF A PHONE (2026-12-30): coder/public/phone-net.js and .css. The phone's own word (`setOffline`) and what really goes
// through (`st.dead`) are two things here, as they are on a phone.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip, site, settled, ORIGIN } from "./phone-site.mjs";
import { phoneApi, GROUPS, MATES, CHATS } from "./fixtures/phone-list.mjs";

const browser = chromium ? await chromium.launch({ args: ["--no-sandbox"] }) : null; after(() => browser && browser.close());
const TOP = 47;
/** The page on a phone with a status bar of 47 points. `st.dead`: nothing goes through; `st.asked`: what was asked of the server; `st.checks`: the small question. */
async function phone(t, o = {}) {
  const st = { dead: false, asked: [], checks: 0, chats: CHATS(), mates: MATES(), ...o.st }, { api } = phoneApi({ groups: GROUPS, chats: () => st.chats, mates: () => st.mates, answer: o.answer });
  const s = await site(browser, { width: 393, height: 852, start: o.start || "/gloopy", list: true, ready: false, dark: o.dark, reduced: o.reduced, ...(o.site || {}), api: (k, b, u) => { st.asked.push(k); return st.dead ? "offline" : api(k, b, u); } }), p = s.page; t.after(() => s.ctx.close());
  await s.ctx.route(ORIGIN + "/sw.js*", (r) => { st.checks++; return st.dead ? r.abort() : r.fulfill({ status: o.code || 200, contentType: "text/javascript", body: "" }); });
  const c = await s.ctx.newCDPSession(p); if (!o.flat) await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: TOP, bottom: 34 } });
  await p.waitForSelector("#gfRecents .ph-row", { state: "attached", timeout: 60000 }); await p.waitForTimeout(600);
  const x = { p, s, st, c, word: (on) => s.ctx.setOffline(!on),
    bar: () => p.evaluate(() => { const e = document.querySelector("#phNet"), s = e && e.firstChild, r = s && s.getBoundingClientRect(); return { text: e ? e.textContent : null, role: e && e.getAttribute("role"), on: document.documentElement.classList.contains("ph-net"), top: r ? Math.round(r.top) : 0, bottom: r ? Math.round(r.bottom) : 0, h: parseFloat(document.documentElement.style.getPropertyValue("--ph-net")) || 0 }; }),
    says: (text, timeout = 15000) => p.waitForFunction((t) => (document.querySelector("#phNet") || {}).textContent === t, text, { timeout }), quiet: () => p.waitForFunction(() => !document.documentElement.classList.contains("ph-net") && !document.querySelector("#phNet").textContent, null, { timeout: 15000 }),
    /** Every button that shows and lies under the line. */
    under: () => p.evaluate(() => { const b = document.querySelector("#phNet").getBoundingClientRect(); return [...document.querySelectorAll('button, a[href], input, textarea, [role="button"], [role="tab"]')].filter((e) => e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })).map((e) => [e.id || e.className || e.tagName, e.getBoundingClientRect()]).filter(([, r]) => r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < b.bottom - 0.5).map(([n, r]) => n + " " + Math.round(r.top)); }) };
  return x;
}

test("PN1 offline: a small line under the status bar, over no button on any screen; back online, checked first, for two seconds; then everything is where it was", skip, async (t) => {
  const x = await phone(t), { p, st } = x; await p.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await settled(p); const row = () => p.$eval("#gfSideBtn", (e) => Math.round(e.getBoundingClientRect().top)), was = await row(); assert.deepEqual([(await x.bar()).text, (await x.bar()).on], ["", false]);
  st.dead = true; await x.word(false); await x.says("No internet"); await p.waitForTimeout(400); const b = await x.bar(); assert.equal(b.role, "status"); assert.ok(b.top >= TOP && b.bottom <= TOP + b.h && b.h <= 34, JSON.stringify(b)); assert.equal(await row(), was + b.h, "the page starts lower"); assert.deepEqual(await x.under(), [], "the list");
  for (const [why, go] of [["Coder's list", () => p.tap('.gf-tab[data-agent="coder"]')], ["the profile", () => p.tap("#gfTabYou")], ["Settings", () => p.evaluate(() => window.CoderPage.open("general"))], ["Schedule", async () => { await p.evaluate(() => window.CoderPage.open("schedule")); }], ["a chat", async () => { await p.evaluate(() => { window.CoderPage.close(); window.gfPhoneUI.toList(); }); await settled(p); await p.tap('.gf-tab[data-agent="gloopy"]'); await p.waitForSelector("#gfRecents .ph-row"); await settled(p); await p.tap("#gfRecents .ph-row"); }]]) { await go(); await settled(p); await p.waitForTimeout(150); assert.deepEqual(await x.under(), [], why); }
  await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p);
  // The phone says it is back, and nothing goes through yet: not said. Then it does.
  await x.word(true); await p.waitForTimeout(700); assert.equal((await x.bar()).text, "No internet", "the phone's word alone is not enough"); st.dead = false; await x.says("Back online"); const at = Date.now(); await x.quiet(); assert.ok(Date.now() - at > 1300 && Date.now() - at < 6000, "two seconds: " + (Date.now() - at)); await p.waitForTimeout(400); assert.equal(await row(), was); assert.deepEqual(x.s.errors, []);
});

test("PN2 a phone that says it is connected and is not: failed calls are believed after a second look; one lost call is not; a server in trouble is not", skip, async (t) => {
  const x = await phone(t, { start: "/" }), { p, st } = x; st.checks = 0; await p.evaluate(() => window.gfNet.failed(new TypeError("Failed to fetch"))); await p.waitForTimeout(1800); assert.equal((await x.bar()).text, ""); assert.equal(st.checks, 1, "asked once: it answers");
  await p.evaluate(() => window.gfNet.failed(Object.assign(new Error("x"), { name: "AbortError" }))); await p.waitForTimeout(200); assert.equal(st.checks, 1, "one the page stopped itself says nothing");
  st.dead = true; const t0 = Date.now(); await p.evaluate(() => window.CoderView.reread()); await x.says("No internet"); assert.ok(Date.now() - t0 > 1000, "looked twice"); assert.equal(await p.evaluate(() => navigator.onLine), true);
  st.dead = false; await p.evaluate(() => window.CoderView.reread()); await x.says("Back online", 2500); await x.quiet(); assert.deepEqual(x.s.errors, []);
  const y = await phone(t, { start: "/", code: 503 }); await y.p.evaluate(() => window.gfNet.failed()); await y.p.waitForTimeout(1800); assert.equal((await y.bar()).text, "", "an answer is an answer");
});

test("PN3 back again, what was missed is fetched: the Mates, the chats, the page that is open, a chat that could not be opened", skip, async (t) => {
  let tasks = [{ id: "t1", name: "Morning report", enabled: true, has_schedule: true, cron_expression: "59 23 * * *", schedule: "every day", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone /* (still to come, whatever the hour of the test) */, prompt: "Say good morning", runs: [] }];
  const x = await phone(t, { answer: (k) => (/^GET \/(schedules|triggers)$/.test(k) ? { ok: true, triggers: tasks, alerts: [], alerts_ready: true, max: 10 } : undefined) }), { p, st } = x; await p.evaluate(() => { window.__on = 0; addEventListener("online", () => window.__on++); window.gfPhoneUI.toList(); }); await settled(p);
  st.dead = true; await x.word(false); await x.says("No internet"); st.mates = [{ id: "gloopy-new", name: "Garden", look: { shape: "owl" }, status: "idle", at: Date.now(), last: "Watered" }, ...st.mates]; st.dead = false; await x.word(true); await p.waitForFunction(() => /Garden/.test(document.querySelector("#gfRecents").textContent)); assert.equal(await p.evaluate(() => window.__on), 1, "the page's own listeners hear it once"); await x.quiet();
  // It never said a word: the listeners are told by the line.
  await p.tap('.gf-tab[data-agent="coder"]'); await p.waitForSelector("#gfRecents [data-chat]"); await settled(p); st.dead = true; await p.evaluate(() => window.gfNet.failed()); await x.says("No internet"); st.chats = [{ ...CHATS()[1], id: "n1", title: "Made while away", at: Date.now() }, ...st.chats]; await p.evaluate(() => window.CoderPage.open("schedule")); await p.waitForTimeout(500); tasks = [...tasks, { ...tasks[0], id: "t2", name: "Morning walk" }];
  st.dead = false; await x.says("Back online"); await p.waitForFunction(() => /Morning walk/.test(document.querySelector(".cd-page").textContent)); assert.equal(await p.evaluate(() => window.__on), 2); await p.evaluate(() => { window.CoderPage.close(); window.gfPhoneUI.toList(); }); await p.waitForFunction(() => /Made while away/.test(document.querySelector("#gfRecents").textContent)); await x.quiet(); await settled(p);
  st.dead = true; await p.evaluate(() => document.querySelector('#gfRecents [data-chat="c3"]').click()); await p.waitForSelector("#cdOpenRetry", { timeout: 20000 }); await x.says("No internet"); st.dead = false; await x.says("Back online"); await p.waitForFunction(() => /All tests pass/.test(document.querySelector("#gfApp .cd-log")?.innerText || "")); await x.quiet();
  // A Mate that could not be opened, not the newest one: that one, not the newest. And from the list nothing opens by itself.
  await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p); await p.tap('.gf-tab[data-agent="gloopy"]'); await p.waitForSelector('#gfRecents [data-gl="gloopy-rosa"]'); await settled(p); const fail = async () => { st.dead = true; await p.tap('#gfRecents [data-gl="gloopy-rosa"]'); await p.waitForFunction(() => window.GloopyView._state.openFailed === "gloopy-rosa"); await x.says("No internet"); };
  await fail(); st.dead = false; await x.says("Back online"); await p.waitForFunction(() => /arrives Friday/.test(document.querySelector("#gfGloopyApp .cd-log").innerText)); await x.quiet(); await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p); await p.tap('#gfRecents [data-gl="gloopy-inbox"]'); await settled(p); await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p);
  await fail(); await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p); st.dead = false; await x.says("Back online"); st.asked.length = 0; await p.waitForFunction(() => window.GloopyView._state.gloopys.length); for (let i = 0; i < 250 && st.asked.filter((k) => /gloopy\/chats$/.test(k)).length < 1; i++) await p.waitForTimeout(100); /* (its own look every 5 to 20 seconds) */ await p.waitForTimeout(500); assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), true, "the list stays"); assert.deepEqual(x.s.errors, []);
});

test("PN4 what is being written stays, with the cursor in it; dark, small and still; gone when the window is a computer's; a computer has none", skip, async (t) => {
  const x = await phone(t, { start: "/", dark: true, reduced: true, site: { width: 320, height: 568 } }), { p, st } = x; await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p); await p.tap('.gf-tab[data-agent="coder"]'); await p.waitForSelector('#gfRecents [data-chat="c2"]'); await settled(p); await p.tap('#gfRecents [data-chat="c2"]'); await p.waitForFunction(() => /All tests pass/.test(document.querySelector("#gfApp .cd-log")?.innerText || "")); await settled(p);
  await p.tap("#gfApp #cdIn"); await p.keyboard.type("half a thought"); st.dead = true; await x.word(false); await x.says("No internet"); assert.deepEqual(await p.evaluate(() => [document.activeElement.id, document.activeElement.value]), ["cdIn", "half a thought"]); assert.deepEqual(await x.under(), []); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320);
  const [bg, fg] = await p.evaluate(() => { const s = getComputedStyle(document.querySelector("#phNet > span")); return [s.backgroundColor, s.color]; }); assert.deepEqual([bg, fg], ["rgb(49, 49, 49)", "rgb(239, 239, 239)"]); assert.equal(await p.evaluate(() => document.getAnimations().filter((a) => a.effect.target && a.effect.target.id === "phNet" && a.effect.getTiming().duration > 1).length), 0); /* (the page itself gives every change .01 ms then) */
  await p.setViewportSize({ width: 1100, height: 700 }); await p.waitForFunction(() => !document.documentElement.classList.contains("ph")); assert.equal((await x.bar()).on, false); assert.deepEqual(x.s.errors, []);
  const s = await site(browser, { width: 1280, height: 800, touch: false }); t.after(() => s.ctx.close()); await s.ctx.setOffline(true); await s.page.waitForTimeout(1800); assert.equal(await s.page.$("#phNet"), null); assert.equal(await s.page.evaluate(() => document.documentElement.classList.contains("ph-net")), false);
});

test("PN5 a chat that could not be opened, left for the list: back online, the list stays, with Coder and with a Mate; its row opens it", skip, async (t) => {
  const got = {};
  for (const [who, start, row, view] of [["coder", "/", '[data-chat="c2"]', "CoderView"], ["mate", "/gloopy", '[data-gl="gloopy-rosa"]', "GloopyView"]]) {
    const x = await phone(t, { start }), { p, st } = x; await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p); await p.tap(`.gf-tab[data-agent="${who === "coder" ? "coder" : "gloopy"}"]`); await p.waitForSelector("#gfRecents " + row); await settled(p);
    st.dead = true; await p.tap("#gfRecents " + row); await p.waitForFunction((v) => !!window[v]._state.openFailed, view, { timeout: 20000 }); await x.says("No internet"); await p.evaluate(() => window.gfPhoneUI.toList()); await settled(p);
    st.dead = false; await x.says("Back online"); await x.quiet(); await settled(p); got[who] = await p.evaluate(() => window.gfPhoneUI.listOpen());
    if (got[who]) { await p.tap("#gfRecents " + row); await p.waitForFunction((v) => !window.gfPhoneUI.listOpen() && !!window[v]._state.project && !window[v]._state.openFailed, view, { timeout: 15000 }); }
    assert.deepEqual(x.s.errors, []);
  }
  assert.deepEqual(got, { coder: true, mate: true });
});
