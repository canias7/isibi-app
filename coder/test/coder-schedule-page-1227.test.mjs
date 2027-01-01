// CODER'S SCHEDULE PAGE ON THE WEBSITE AND THE PHONE (2026-12-27; public/coder-schedule.js), in a real browser against made-up answers:
// no network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { still } from "./fixtures/window-look.mjs";
test.after(done);
const D = 864e5, H = 36e5, now = Date.now(), mid = (n = 0) => { const t = new Date(now); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); }, tz = Intl.DateTimeFormat().resolvedOptions().timeZone, iso = (t) => new Date(+t).toISOString();
const T = (id, o) => ({ view: "task", id, name: id, prompt: "Do " + id, cron_expression: "0 9 * * *", run_once_at: null, timezone: tz, schedule: "", has_schedule: true, repo: null, enabled: true, model: null, effort: "low", connectors: "all", created_at: iso(now - 10 * D), next_run_at: iso(+mid(1) + 9 * H), last_run: null, hooks: [], runs: [], run_counts: { total: 0 }, ...o });
const A = (id, o) => ({ id, name: id, instructions: "When a pull request is opened, read it.", connectors: ["github"], minutes: 15, model: null, effort: "low", mode: "auto", repo: null, notifyOn: true, notify: "", enabled: true, words: "When a pull request is opened", source: "github", source_name: "GitHub", repos: [], instant: true, checked: 0, runs: [], at: now - D, ...o });
const CONS = [{ id: "github", name: "GitHub", ok: true }, { id: "c2", name: "Notion", ok: true }, { id: "c1", name: "Linear", ok: true }];
/** The page, with these. `s.sent`: what was asked of the server; `s.fail`: what it answers next. */
async function page({ tasks = [], alerts = [], cons = CONS, devices = { count: 1 }, chats = [], size, ready = true, hub = true, envs = [], ...o } = {}) {
  const s = { tasks, alerts, sent: [], fail: null, ready };
  const all = () => ({ ok: true, cloud: true, trigger_max: 50, triggers: s.tasks, alerts: s.alerts, alerts_ready: s.ready, alert_connectors: cons, devices, environments: envs, crons: [], wake: null });
  const x = await open({ at: "/schedule", wait: false, ...o, answer: (k, b, u) => {
    const p = u.pathname; if (/\/github$/.test(p)) return { connected: hub, login: "ana" }; if (/github\/repos$/.test(p)) return { repos: [{ repo: "ana/shop" }, { repo: "ana/site" }] };
    if (/\/schedules\/all$/.test(p)) return { ok: true, items: chats }; if (!/coder\/schedules$/.test(p)) return undefined; if (u.searchParams.get("runs")) return { ok: true, data: Array.from({ length: 4 }, (_, i) => ({ started_at: iso(now - (i + 1) * D), status: "started", session_id: "c" + i })), has_more: false };
    if (b && Object.keys(b).length) {
      s.sent.push(b); if (s.fail) return s.fail; const id = b.trigger || b.alert, l = b.alert ? "alerts" : "tasks";
      if (b.remove && !b.hook) s[l] = s[l].filter((y) => y.id !== id); else if (typeof b.enabled === "boolean") s[l] = s[l].map((y) => (y.id === id ? { ...y, enabled: b.enabled } : y));
      if (b.create) { s.tasks = [...s.tasks, T("new", { ...b.create, has_schedule: !!b.create.cron_expression })]; return { ...all(), created: "new" }; } if (b.createAlert) { s.alerts = [A("newa", { name: "Made", ...b.createAlert }), ...s.alerts]; return { ...all(), created: "newa" }; }
      if (b.duplicate) { s.tasks = [...s.tasks, T("copy", { name: "Copy" })]; return { ...all(), created: "copy" }; } if (b.token) return { ...all(), token: "tok-1" };
    } return all();
  } }), p = x.p; if (size) await p.setViewportSize({ width: size[0], height: size[1] });
  await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait"));
  return { ...x, s, last: () => s.sent[s.sent.length - 1], fits: () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), alertsTab: () => p.click('[data-mts-top="alerts"]'), names: () => p.$$eval(".mts-list li[data-id] b", (l) => l.map((e) => e.textContent)) };
}
const con = (p, n) => p.locator('.cds-cons .mts-p:has(span:text-is("' + n + '"))');

test("CS1 the week: a task on the days it runs, an off one grey, a failed one says Failed, a manual one under the days, and how many are used", async () => {
  const { p, end } = await page({ tasks: [T("Daily"), T("Mondays", { cron_expression: "0 8 * * 1", enabled: false }), T("Broken", { cron_expression: "0 23 * * *", last_run: { status: "FAILED" } }), T("By hand", { cron_expression: null, has_schedule: false, next_run_at: null })], alerts: [A("a1")] });
  assert.equal(await p.locator(".mts-col").count(), 7); assert.equal(await p.innerText(".cds-used"), "5 of 50 used"); await p.click("#mtsNext"); assert.equal(await p.locator('.mts-it[data-id="Daily"]').count(), 7); assert.equal(await p.locator('.mts-it[data-id="Mondays"]').count(), 1); assert.match(await p.innerText('.mts-it[data-id="Mondays"]'), /Off/);
  await p.click("#mtsPrev"); assert.equal(await p.locator(".mts-it .mts-fail").count(), 1); assert.equal(await p.innerText(".cds-h"), "No set day"); assert.match(await p.innerText('li[data-id="By hand"]'), /Only when you press Run now/); await end();
});

test("CS2 search, On, Off and Failed; what is on another week is listed under the days; the caret stays while typing", async () => {
  const { p, names, end } = await page({ tasks: [T("Daily", { cron_expression: "0 0 * * *" }), T("Later", { cron_expression: null, run_once_at: iso(+mid(30) + 9 * H), enabled: false })] });
  assert.deepEqual(await names(), []); await p.click('[data-only="off"]'); assert.deepEqual(await names(), ["Later"]); assert.equal(await p.innerText(".cds-h"), "Not this week"); await p.click('[data-only=""]'); await p.click("#cdsFind"); await p.keyboard.type("lat"); assert.equal(await p.inputValue("#cdsFind"), "lat"); assert.deepEqual(await names(), ["Later"]); await p.keyboard.type("zz"); assert.match(await p.innerText(".mts-body"), /No tasks match/); await end();
});

test("CS3 times: a task's own clock, both day fields, the first of the month, and what a cron can and can't be in the form", async () => {
  const { p, end } = await page(); const r = await p.evaluate(() => { const w = window.coderWeek, a = Date.UTC(2026, 0, 1), days = (c, z) => w.runsOf({ cron_expression: c, timezone: z || "UTC" }, a, a + 31 * 864e5, "UTC", 99).map((t) => new Date(t).toISOString().slice(5, 16)); return { ny: days("0 9 1 * *", "America/New_York"), both: days("0 0 13 * 5").length, bad: days("nope"), wk: w.formOf("30 9,17 * * 1-5"), odd: w.formOf("*/5 * * * *").preset, back: w.cronOf(w.formOf("30 9,17 * * 1-5")).cron, mix: !!w.cronOf({ preset: "daily", times: ["09:00", "10:30"] }).error }; });
  assert.deepEqual(r.ny, ["01-01T14:00"]); assert.equal(r.both, 6); assert.deepEqual(r.bad, []); assert.deepEqual([r.wk.preset, r.wk.times], ["weekdays", ["09:30", "17:30"]]); assert.equal(r.odd, "custom"); assert.equal(r.back, "30 9,17 * * 1-5"); assert.equal(r.mix, true); await end();
});

test("CS4 New task: Local is grey on the website and says why, All connectors is ticked, GitHub is first, the rest from A to Z; it is sent with no repository", async () => {
  const { p, last, end } = await page(); await p.click("#mtsNew"); assert.equal(await p.locator('.cds-seg input[value="local"]').isDisabled(), true); assert.equal(await p.innerText(".cds-nolocal"), "Local works only in the desktop app");
  assert.deepEqual(await p.$$eval(".cds-cons .mts-p > span:not(.mts-lg)", (l) => l.map((e) => e.textContent)), ["All connectors", "GitHub", "Linear", "Notion"]); assert.equal(await p.inputValue("#cdsMode"), "auto"); assert.equal(await p.locator(".cds-cons input:checked").count(), 4);
  await p.click('.gls-dlg [type="submit"]'); assert.equal(await p.innerText('.gls-dlg .gls-err[role="alert"]'), "Say what it should do."); await p.fill("#cdsName", "Morning"); await p.fill("#cdsWords", "Look at it"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" });
  const { create } = last(); assert.deepEqual(create, { name: "Morning", prompt: "Look at it", timezone: create.timezone, cron_expression: "0 9 * * *", connectors: "all", mode: "auto", effort: "low", notifyOn: true, notify: "" }); await end();
});

test("CS5 New task: one repository, some connectors, more times, a mode and what to notify; the repository is there only while GitHub is picked", async () => {
  const { p, last, end } = await page(); await p.click("#mtsNew"); await p.fill("#cdsWords", "Do it"); await p.waitForFunction(() => document.querySelectorAll("#cdsRepo option").length === 3); await p.selectOption("#cdsRepo", "ana/shop"); assert.equal(await con(p, "GitHub").locator("input").isChecked(), true);
  await con(p, "GitHub").click({ position: { x: 40, y: 10 } }); assert.equal(await p.locator("#cdsRepo").isVisible(), false); await con(p, "GitHub").click({ position: { x: 40, y: 10 } }); assert.equal(await p.inputValue("#cdsRepo"), "ana/shop"); await con(p, "Notion").click();
  await p.selectOption("#cdsMode", "plan"); await p.selectOption("#cdsOften", "weekdays"); await p.click("[data-more]"); await p.locator('.cds-when input[type="time"]').nth(1).fill("17:30"); await p.fill("#mtsNotify", "When one needs me"); await p.click('.gls-dlg [type="submit"]'); assert.match(await p.innerText('.gls-dlg .gls-err[role="alert"]'), /same minutes/);
  await p.fill("#cdsName", "Look"); await p.locator('.cds-when input[type="time"]').nth(1).fill("17:00"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); const c = last().create; assert.deepEqual([c.cron_expression, c.connectors, c.repo, c.mode, c.notify], ["0 9,17 * * 1-5", ["github", "Linear"], "ana/shop", "plan", "When one needs me"]); await end();
});

test("CS6 changing a task says only what changed: its repository, connectors, times and mode from before stay", async () => {
  const { p, last, end } = await page({ tasks: [T("Old", { repo: "ana/shop", connectors: ["Gone"], cron_expression: "*/20 9 * * *", hooks: [{ id: "h1", source: "github", events: ["issues.opened"], repo: "ana/shop" }] })] });
  await p.click("#mtsNext"); await p.click('.mts-it[data-id="Old"] >> nth=0'); assert.match(await p.innerText(".mts-open"), /ana\/shop · /); await p.click("[data-edit]"); assert.equal(await p.locator(".cds-seg").count(), 0); assert.equal(await p.inputValue("#cdsMode"), "default"); assert.equal(await p.inputValue("#cdsRepo"), "ana/shop"); assert.equal(await p.inputValue("#cdsOften"), "custom"); assert.equal(await con(p, "Gone").locator("input").isChecked(), true);
  await p.fill("#cdsName", "Newer"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.deepEqual(last(), { trigger: "Old", update: { name: "Newer", prompt: "Do Old", model: null, effort: "low" } });
  await p.click('.mts-it[data-id="Old"] >> nth=0'); await p.click("[data-edit]"); await p.selectOption("#cdsRepo", ""); await p.selectOption("#cdsMode", "auto"); await p.click(".mts-more"); await p.click("[data-off]"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.deepEqual(last(), { trigger: "Old", hook: "h1", remove: true }); await end();
});

test("CS7 an opened task: next, On/Off, Run now, its runs with Failed, all of them, duplicate and delete", async () => {
  const runs = [{ at: now - H, result: "failed", chat: "c1" }, { at: now - D, result: "started", chat: "c2" }], { p, s, last, end } = await page({ tasks: [T("Daily", { runs, run_counts: { total: 4 } })] });
  await p.click("#mtsNext"); await p.click('.mts-it[data-id="Daily"] >> nth=0'); assert.equal(await p.innerText(".cds-next"), "Next: tomorrow at 9:00 AM"); assert.match(await p.innerText(".mts-open"), /Every day at 9:00 AM/); assert.equal(await p.locator(".mts-rec .mts-fail").count(), 1); await p.click("[data-all]"); await p.waitForFunction(() => document.querySelectorAll(".mts-rec button").length === 4);
  assert.match(await p.innerText(".cds-made"), /^Created by ana, /); await p.click("[data-run]"); await p.waitForFunction(() => /has started/.test(document.querySelector(".cds").textContent)); assert.deepEqual(last(), { trigger: "Daily", run: true }); await p.click(".mts-open .mts-sw"); await p.waitForFunction(() => document.querySelector(".mts-open .mts-sw").getAttribute("aria-checked") === "false"); assert.deepEqual(last(), { trigger: "Daily", enabled: false });
  await p.click("[data-copy]"); await p.waitForFunction(() => document.querySelector(".mts-open h2").textContent === "Copy"); await p.click("[data-del]"); await p.click('.gls-dlg button:text-is("Delete")'); await p.waitForFunction(() => !document.querySelector(".gls-dlg")); assert.deepEqual(last(), { trigger: "copy", remove: true }); assert.equal(s.tasks.length, 1); await end();
});

test("CS8 Alerts: what starts each, off ones last and grey, ones from before are there; New alert starts with all of it on, every 15 minutes, no switch", async () => {
  const old = T("Hook", { view: "alert", cron_expression: null, has_schedule: false, enabled: false, hooks: [{ id: "h1", source: "github", events: ["pull_request.opened"], repo: "ana/shop" }] }), { p, last, alertsTab, names, end } = await page({ tasks: [T("Daily"), old], alerts: [A("Mine", { trouble: "Linear needs you to sign in again." })] });
  await alertsTab(); assert.equal(await p.innerText(".mts-h h2"), "2 alerts"); assert.deepEqual(await names(), ["Mine", "Hook"]); assert.match(await p.innerText('li[data-id="Hook"]'), /When a pull request is opened in ana\/shop/); assert.match(await p.innerText('li[data-id="Mine"]'), /sign in again/);
  await p.click("#mtsNew"); assert.equal(await p.locator(".cds-seg").count(), 0); assert.deepEqual(await p.$$eval("#cdsEvery option", (l) => l.map((e) => e.textContent)), ["15 minutes", "30 minutes", "1 hour", "3 hours", "1 day"]); await p.fill("#cdsWords", "When a bug is added, fix it."); await p.fill("#mtsNotify", "When it is fixed"); await p.selectOption("#cdsEvery", "60"); await p.waitForFunction(() => document.querySelectorAll("#cdsRepo option").length === 3); await p.selectOption("#cdsRepo", "ana/site");
  await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.deepEqual(last(), { createAlert: { instructions: "When a bug is added, fix it.", connectors: "all", minutes: 60, mode: "auto", effort: "low", repo: "ana/site", notifyOn: true, notify: "When it is fixed" } }); await end();
});

test("CS9 a question from the server is by the instructions and nothing typed is lost; no connector picked is said; only GitHub says it is right away", async () => {
  const { p, s, alertsTab, end } = await page(); await alertsTab(); await p.click("#mtsNew"); await p.fill("#cdsName", "Bugs"); await p.fill("#cdsWords", "Fix it"); s.fail = [400, { error: "What should start it?", question: true }]; await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".mts-ask"); assert.equal(await p.innerText(".mts-ask"), "What should start it?"); assert.equal(await p.inputValue("#cdsName"), "Bugs"); assert.equal(await p.inputValue("#cdsWords"), "Fix it");
  await con(p, "All connectors").click(); await p.click('.gls-dlg [type="submit"]'); assert.equal(await p.innerText('.gls-dlg .gls-err[role="alert"]'), "Choose at least one connector."); assert.equal(await p.locator(".cds-once").isVisible(), false); await con(p, "GitHub").click({ position: { x: 40, y: 10 } }); assert.equal(await p.locator(".cds-once").isVisible(), true); await end();
});

test("CS10 changing an alert sends only what changed; a duplicate is a new one with the same; an older 10 minutes is kept", async () => {
  const { p, last, s, alertsTab, end } = await page({ alerts: [A("Mine", { minutes: 10, connectors: ["c1"], source: "c1", source_name: "Linear", instant: false, notify: "When done" })] }); await alertsTab(); await p.click("[data-open]"); assert.match(await p.innerText(".mts-open"), /10 minutes/); assert.equal(await p.locator("[data-run]").count(), 0); await p.click("[data-edit]"); assert.equal(await p.inputValue("#cdsEvery"), "10"); await p.click("#mtsNotifyOn"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.deepEqual(last(), { alert: "Mine", update: { notifyOn: false } });
  const n = s.sent.length; await p.click("[data-open]"); await p.click("[data-edit]"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.equal(s.sent.length, n); await p.click("[data-open]"); await p.click("[data-copy]"); assert.equal(await p.inputValue("#cdsName"), "Mine copy"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.deepEqual(last().createAlert.connectors, ["c1"]); await end();
});

test("CS11 an alert from before with a web address: its token is made and shown once, or taken away", async () => {
  const { p, last, alertsTab, end } = await page({ tasks: [T("Hook", { view: "alert", cron_expression: null, has_schedule: false, hooks: [{ id: "h1", source: "webhook", url: "https://gofarther.dev/x", hasToken: true }] })] }); await alertsTab(); assert.match(await p.innerText("li[data-id]"), /When its web address is called/); await p.click("[data-open]"); await p.click("[data-edit]"); assert.match(await p.innerText(".cds-hook"), /gofarther\.dev\/x/);
  await p.click("[data-token]"); await p.click('.gls-dlg.is-ask button:text-is("New token"), .gls-dlg button.is-main:text-is("New token")'); await p.waitForFunction(() => [...document.querySelectorAll("input")].some((i) => i.value === "tok-1")); assert.deepEqual(last(), { trigger: "Hook", hook: "h1", token: true }); await end();
});

test("CS12 alerts not ready: no New there, Tasks still has it; GitHub off is grey and says why; no connectors at all points to Plugins", async () => {
  const { p, alertsTab, end } = await page({ ready: false, cons: [{ id: "github", name: "GitHub", ok: false, why: "Connect GitHub in Plugins first." }] }); await p.click("#mtsNew"); assert.equal(await con(p, "GitHub").count() ? await p.locator('.cds-cons input[value="github"]').isDisabled() : false, true); assert.match(await p.innerText(".cds-cons"), /Connect GitHub in Plugins first/); assert.equal(await p.locator("#cdsRepo").count(), 0); await p.keyboard.press("Escape"); await alertsTab(); assert.equal(await p.locator("#mtsNew").count(), 0); await end();
});

test("CS13 after the first alert, with no device getting notifications, it offers to turn them on: once", async () => {
  const { p, alertsTab, end } = await page({ devices: { count: 0 } }); await p.evaluate(() => { window.gfNotifyOffer = async () => async () => { window.pressedOn = true; return { ok: true }; }; }); const make = async () => { await alertsTab(); await p.click("#mtsNew"); await p.fill("#cdsWords", "When a bug is added, fix it."); await p.click('.gls-dlg [type="submit"]'); };
  await make(); await p.waitForSelector('.gls-dlg:has-text("Turn on notifications?")'); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => window.pressedOn && !document.querySelector(".gls-dlg")); await end();
});

test("CS14 the phone: a row of days, no Local or Cloud, Back goes to the chats, and the loops in chats can be stopped", async () => {
  const { p, fits, end } = await page({ phone: true, tasks: [T("Daily", { cron_expression: "59 23 * * *" })], chats: [{ id: "w", kind: "wake", chat: "c1", chatTitle: "A chat", prompt: "Keep at it", when: "every hour" }] }); assert.equal(await p.locator(".mts-days button").count(), 7); assert.match(await p.innerText('li[data-id="Daily"]'), /11:59 PM/); assert.match(await p.innerText(".mts-body"), /In your chats/); assert.equal(await fits(), true);
  await p.click("#mtsNew"); assert.equal(await p.locator(".cds-seg").count(), 0); await p.click(".gls-x"); await p.click("[data-stop]"); await p.waitForSelector('.gls-dlg:has-text("Stop this loop?")'); await end();
});

for (const [w, h, phone] of [[390, 844, true], [360, 640, true], [768, 900], [1280, 640], [1440, 900]]) test("CS15 at " + w + " by " + h + ": long names, 50 tasks and 12 connectors fit; a tall window's middle scrolls and its buttons stay", async () => {
  const cons = [CONS[0], ...Array.from({ length: 12 }, (_, i) => ({ id: "x" + i, name: i ? "Connector " + i : "A connector with a name that goes on and on and on and on", ok: true }))], long = "A very long name for a task that will never fit " + "x".repeat(60), { p, fits, end } = await page({ phone: !!phone, size: [w, h], cons, tasks: Array.from({ length: 50 }, (_, i) => T("t" + i, { name: i ? "Task " + i : long, cron_expression: "0 " + (i % 24) + " * * *" })) });
  assert.equal(await fits(), true); await p.click("#mtsNew"); await still(p); await p.fill("#cdsWords", "word ".repeat(300)); const g = await p.evaluate(() => { const d = document.querySelector(".gls-dlg").getBoundingClientRect(), f = document.querySelector(".gls-dlg [type=submit]").getBoundingClientRect(), m = document.querySelector(".gls-dlg .mks-form"); return { in: d.top >= 0 && d.bottom <= innerHeight, foot: f.bottom <= d.bottom, scroll: m.scrollHeight > m.clientHeight, wide: m.scrollWidth <= m.clientWidth }; }); assert.deepEqual(g, { in: true, foot: true, scroll: true, wide: true }); await end();
});

test("CS16 by keyboard alone: the tabs, a task, its window and back to where it was", async () => {
  const { p, end } = await page({ tasks: [T("Daily")] }); await p.click("#mtsNext"); await p.locator(".mts-it").nth(2).focus(); const id = await p.evaluate(() => document.activeElement.id); await p.keyboard.press("Enter"); await p.waitForSelector(".mts-open"); await p.keyboard.press("Escape"); assert.equal(await p.evaluate(() => document.activeElement.id), id); await p.focus("#mtsNew"); await p.keyboard.press("Enter"); assert.equal(await p.evaluate(() => document.activeElement.id), "cdsName"); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.id), "cdsWords"); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.id), "cdsMode"); await end();
});

test("CS17 a run that waits for an answer says so, in the week, in the list and on an alert, and not in red; Failed lists only failed ones", async () => {
  const { p, alertsTab, names, end } = await page({ tasks: [T("Asks", { cron_expression: "59 23 * * *", runs: [{ at: +mid() + 1000, result: "started", chat: "c1", needs: true }] })], alerts: [A("Asks too", { runs: [{ at: now - H, state: "waiting", chat: "c2" }] })] });
  assert.equal(await p.innerText('.mts-it[data-id="Asks"] .is-wait'), "Needs your answer"); assert.equal(await p.locator('.mts-it[data-id="Asks"] .is-wait').count(), 1); assert.match(await p.getAttribute('.mts-it[data-id="Asks"]', "aria-label"), /needs your answer/); await p.click('[data-only="failed"]'); assert.deepEqual(await names(), []); await p.click('[data-only=""]');
  await alertsTab(); assert.match(await p.innerText("li[data-id]"), /Needs your answer/); await end();
});

test("CS18 Esc closes an empty window; once something is typed it stays, and Cancel closes it", async () => {
  const { p, end } = await page(); await p.click("#mtsNew"); await p.keyboard.press("Escape"); await p.waitForSelector(".gls-dlg", { state: "detached" }); await p.click("#mtsNew"); await p.fill("#cdsWords", "Half a line"); await p.keyboard.press("Escape"); await p.waitForTimeout(200); assert.equal(await p.inputValue("#cdsWords"), "Half a line"); await p.click(".gls-x"); await p.waitForSelector(".gls-dlg", { state: "detached" }); await end();
});

test("CS19 with environments of their own a person can choose one, under Advanced settings; with none there is no such row", async () => {
  const { p, last, end } = await page({ envs: [{ id: "default", name: "Default", isDefault: true }, { id: "e1", name: "Staging" }], cons: CONS }); await p.click("#mtsNew"); await p.fill("#cdsName", "Look"); await p.fill("#cdsWords", "Do it"); await p.click(".mts-more"); await p.selectOption("#cdsEnv", "e1"); await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.equal(last().create.environment_id, "e1"); await end();
  const y = await page(); await y.p.click("#mtsNew"); assert.equal(await y.p.locator("#cdsEnv, .mts-more").count(), 0); await y.end();
});

test("CS20 a connector a plugin brought is called by its own name in the list to pick from, and is still saved as the one it is", async () => {
  const long = "plugin:db-tools:query", { p, last, alertsTab, end } = await page({ cons: [CONS[0], { id: "c9", name: long, ok: true }, CONS[2]], alerts: [A("Mine", { connectors: ["c9"], source: "c9", source_name: long, instant: false, words: "When a row is added" })] }), names = () => p.$$eval(".cds-cons .mts-p > span:not(.mts-lg)", (l) => l.map((e) => e.textContent));
  await p.click("#mtsNew"); assert.deepEqual(await names(), ["All connectors", "GitHub", "Linear", "query"]); await p.fill("#cdsName", "Rows"); await p.fill("#cdsWords", "Count them"); await con(p, "All connectors").click(); await con(p, "query").click();
  await p.click('.gls-dlg [type="submit"]'); await p.waitForSelector(".gls-dlg", { state: "detached" }); assert.deepEqual(last().create.connectors, [long]);
  await alertsTab(); assert.doesNotMatch(await p.innerText("body"), /plugin:/); await p.click("[data-open]"); assert.match(await p.innerText(".mts-open"), /When a row is added · query/); await end();
});

test("CS21 an alert's run the person stopped says Cancelled, as a task's, not Failed and not in red (2027-01-01)", async () => {
  const { p, alertsTab, end } = await page({ alerts: [A("Stopped", { runs: [{ at: now - H, state: "cancelled", chat: "c2" }] })] }); await alertsTab(); assert.doesNotMatch(await p.innerText("li[data-id]"), /Failed/);
  await p.click("li[data-id] [data-open]"); await p.waitForSelector(".mts-open .cds-recents .mts-rec"); const h = await p.innerText(".cds-recents"); assert.match(h, /Cancelled/); assert.doesNotMatch(h, /Failed|Done/); await end();
});

test("CS22 a chat's own timers on the website: one clock in a line, its zone only when it isn't the one here (2027-01-01)", async () => {
  const c = (id, when) => ({ id, kind: "cron", chat: "c1", chatTitle: "Shop", prompt: id, when, next: +mid(1) + 9.5 * H, enabled: true });
  const { p, end } = await page({ chats: [c("One", "every weekday at 09:30 " + tz), c("Two", "every day at 17:00 Pacific/Auckland"), c("Three", "every 2 hours at :07"), c("Four", "Dec 22 at 09:33 " + tz + " (once)")] });
  const l = (await p.$$eval("[data-goto] small", (x) => x.map((e) => e.textContent))).map((x) => x.replace(/\s+/g, " "));
  assert.match(l[0], /^Every weekday at 9:30 AM · next tomorrow at 9:30 AM · Shop$/); assert.match(l[1], /^Every day at 5:00 PM \(Auckland time\) · next /); assert.match(l[2], /^Every 2 hours at :07 · next /); assert.match(l[3], /^Dec 22 at 9:33 AM \(once\) · next /); await end();
});
