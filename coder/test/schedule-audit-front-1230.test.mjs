// THE SCHEDULE PAGES, LOOKED AT AGAIN (2026-12-30): Coder's and the Mates', in a real browser against made-up answers. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { readFileSync } from "node:fs";
import { desk, done as deskDone } from "./fixtures/desk-schedule.mjs";
import { nextCron } from "../container/coder-schedule.mjs";
test.after(done); test.after(deskDone);
const D = 864e5, H = 36e5, now = Date.now(), mid = (n = 0) => { const t = new Date(now); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); }, tz = Intl.DateTimeFormat().resolvedOptions().timeZone, iso = (t) => new Date(+t).toISOString(), far = tz === "Asia/Tokyo" ? "Europe/Paris" : "Asia/Tokyo", FAR = far === "Asia/Tokyo" ? "Tokyo" : "Paris";
const T = (id, o) => ({ view: "task", id, name: id, prompt: "Do " + id, cron_expression: "59 23 * * *", run_once_at: null, timezone: tz, schedule: "", has_schedule: true, repo: null, enabled: true, model: null, effort: "low", connectors: "all", created_at: iso(now - 10 * D), next_run_at: iso(+mid(1) + 9 * H), last_run: null, hooks: [], runs: [], run_counts: { total: 0 }, ...o });
const M = (id, o) => ({ id, name: id, task: "Do " + id, since: 1, tz, every: "day", time: "23:59", next: +mid(1) + 8 * H, chat: "gloopy-inbox", ...o });
const LOOK = { init: "window.__lscLookMs = 250" };
/** Opens a task: in the week on a computer, in the day's list on a phone. */
const opener = (p) => async (id) => { await p.evaluate((n) => { const e = document.querySelector('[data-id="' + n + '"]'); (e.querySelector("[data-open]") || e).click(); }, id); await p.waitForSelector(".mts-open"); };
/** Coder's page. `s`: what the server has, changed by a test as another device would; `s.rows`: a task's past runs, as the server lists them. */
async function coder({ tasks = [], alerts = [], chats = null, rows = [], ...o } = {}) {
  const s = { tasks, alerts, chats, rows, sent: [], fail: null, asked: 0 }, all = () => ({ ok: true, cloud: true, trigger_max: 50, triggers: s.tasks, alerts: s.alerts, alerts_ready: true, alert_connectors: [{ id: "github", name: "GitHub", ok: true }], devices: { count: 1 }, environments: [], crons: [], wake: null });
  const x = await open({ at: "/schedule", wait: false, ...o, answer: (k, b, u) => {
    const p = u.pathname, body = b && Object.keys(b).length; if (/\/github$/.test(p)) return { connected: true, login: "ana" }; if (/github\/repos$/.test(p)) return { repos: [] }; if (/\/schedules\/all$/.test(p)) return { ok: true, items: [] };
    if (s.chats && /\/projects$/.test(p) && !body) return { ok: true, cloud: true, projects: s.chats }; if (!/coder\/schedules$/.test(p)) return undefined;
    if (u.searchParams.get("runs")) { s.asked++; return { ok: true, data: s.rows, has_more: false }; } if (body) { s.sent.push(b); if (s.fail) return s.fail; if (b.create) { s.tasks = [...s.tasks, T("new", b.create)]; return { ...all(), created: "new" }; } if (b.run && s.onRun) s.onRun(); } return all();
  } }), p = x.p; await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait"));
  return { ...x, s, openIt: opener(p), how: () => p.$$eval(".mts-rec button:not([data-all])", (l) => l.map((e) => e.querySelector("small, .mts-fail").textContent)) };
}
/** The Mates' page. */
async function mates({ tasks = [], alerts = [], log = [], ...o } = {}) {
  const s = { schedules: tasks, watches: alerts, log, sent: [], fail: null };
  const x = await open({ at: "/gloopy/schedule", wait: false, ...o, answer: (k, b, u) => { const w = /\/watches$/.test(u.pathname); if (!w && !/gloopy-main\/schedules$/.test(u.pathname)) return undefined; if (b && Object.keys(b).length) { s.sent.push(b); if (s.fail) return s.fail; } return w ? { ok: true, watches: s.watches, apps: {}, connectors: [] } : { ok: true, schedules: s.schedules, log: s.log }; } }), p = x.p;
  await p.waitForSelector(".mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); return { ...x, s };
}
const err = (p) => p.innerText('.gls-dlg .gls-err[role="alert"]'), save = (p) => p.click('.gls-dlg [type="submit"]'), away = (p) => p.waitForSelector(".gls-dlg", { state: "detached" });
const until = async (f, ok, t = 5000) => { const end = Date.now() + t; let v; do { v = await f(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 60)); } while (Date.now() < end); return v; };

// (WINDOW_SHOTS=<folder>: also takes the pictures.)
const SHOTS = process.env.WINDOW_SHOTS || process.env.TEAM_SHOTS || "", shoot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: SHOTS + "/" + n + ".png" }); } };
/** A window of the Schedule as it is drawn: its own size and corners, the X, its big button, its switches, and each title's words and look. */
const drawn = (p) => p.evaluate(() => {
  const box = document.querySelector(".gls-dlg"), r = box.getBoundingClientRect(), s = getComputedStyle(box), at = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left - r.left), Math.round(b.width), Math.round(b.height)].join(" "); }, css = (e) => { const c = getComputedStyle(e); return [c.fontSize, c.fontWeight, c.color, c.backgroundColor, c.borderRadius].join(" "); }, one = (q) => { const e = box.querySelector(q); return e ? at(e) + " " + css(e) : ""; };
  return { box: [r.width, s.padding, s.borderRadius, s.backgroundColor].join(" "), x: one(".gls-x"), title: one("h2").replace(/^\d+ \d+/, ""), go: one('[type="submit"]') + " " + ((box.querySelector('[type="submit"]') || {}).textContent || ""), buttons: [...box.querySelectorAll(".mks-end > .mks-b")].map((e) => e.textContent), labels: [...box.querySelectorAll(".gls-l")].map((e) => e.textContent), label: one(".gls-l").replace(/^\d+ \d+/, ""), sw: one(".mts-p .mts-sw, .mts-sws .mts-sw").replace(/^\d+ /, ""), ticks: box.querySelectorAll('.mts-p input[type="checkbox"] ~ i:not(.mts-sw)').length };
});

for (const [phone, dark] of [[false, false], [true, false], [false, true], [true, true]]) test("SF0 New task and an opened task are the same window in Coder and in Mates: " + (phone ? "phone" : "web") + (dark ? ", dark" : ""), async () => {
  const tag = (phone ? "phone" : "web") + (dark ? "-dark" : ""), o = { phone, dark }, c = await coder({ ...o, tasks: [T("Morning news")] }), m = await mates({ ...o, tasks: [M("Morning news")] }), got = [];
  for (const [who, x] of [["coder", c], ["mates", m]]) { await x.p.click("#mtsNew"); await x.p.mouse.move(2, 2); await x.p.waitForSelector(".mts-form [type=submit]"); if (x === c) await x.p.waitForSelector(".mts-form .mts-sw"); await x.p.waitForTimeout(350); got.push(await drawn(x.p)); await shoot(x.p, "task-new-" + who + "-" + tag); }
  const [a, b] = got; for (const k of ["box", "x", "title", "go", "buttons", "label", "ticks"]) assert.deepEqual(a[k], b[k], "New task, " + k); assert.deepEqual(a.buttons, ["Create"]); assert.equal(a.ticks, 0);
  for (const l of [a.labels, b.labels]) assert.ok(l.includes("What to do") && !l.includes("Instructions"), l.join(", ")); const both = a.labels.filter((l) => b.labels.includes(l)); assert.deepEqual(both, b.labels.filter((l) => a.labels.includes(l)), "in the same order"); assert.deepEqual(both, ["What to do", "How often"]);
  // The switches: all on, one off turns the first off, and what is made says which.
  { const x = c, on = () => x.p.$$eval(".mts-ps.is-many input", (l) => l.map((e) => [e.getAttribute("role"), e.checked].join(" "))); const was = await on(); assert.ok(was.length >= 2 && was.every((v) => v === was[0]) && /^switch/.test(was[0]), was.join()); await x.p.locator(".mts-ps.is-many .mts-p").nth(1).click({ position: { x: 20, y: 16 } }); const now = await on(); assert.notEqual(now[1], was[1]); assert.equal(now[0], now[1], "the first one is on only while all are"); await x.p.locator(".mts-ps.is-many .mts-p").nth(0).click({ position: { x: 20, y: 16 } }); assert.deepEqual(await on(), was); }
  for (const x of [c, m]) { await x.p.click(".gls-dlg .gls-x"); await away(x.p); assert.deepEqual(x.s.sent, [], "the X only leaves"); }
  await c.openIt("Morning news"); await opener(m.p)("Morning news"); const t = []; for (const [who, x] of [["coder", c], ["mates", m]]) { await x.p.waitForTimeout(350); t.push(await drawn(x.p)); await shoot(x.p, "task-open-" + who + "-" + tag); }
  for (const k of ["box", "x", "sw"]) assert.deepEqual(t[0][k], t[1][k], "A task, " + k); assert.equal(a.sw, t[1].sw, "a connector's switch is the switch every task has"); for (const x of [c, m]) assert.match(await x.p.innerText(".mts-open"), /What to do/); assert.match(await c.p.innerText(".mts-open"), /Run now/); assert.doesNotMatch(await m.p.innerText(".mts-open"), /Run now/);
  await c.end(); await m.end();
});

test("SF1 Once with its date emptied is asked for, not made for a time nobody chose", async () => {
  const { p, s, end } = await coder(); await p.click("#mtsNew"); await p.fill("#cdsWords", "x"); await p.selectOption("#cdsOften", "once"); await p.fill("#cdsAt", ""); await save(p);
  assert.equal(await err(p), "Choose a time that is still to come."); assert.deepEqual(s.sent, []); await p.selectOption("#cdsOften", "daily"); await p.selectOption("#cdsOften", "once"); assert.notEqual(await p.inputValue("#cdsAt"), "", "chosen again, it starts with a time"); await end();
});

test("SF2 a date in another year says its year, for Coder and the Mates; one this year does not", async () => {
  const y = new Date(now).getFullYear() + 2, at = new Date(y, 1, 3, 9), c = await coder({ tasks: [T("Later", { cron_expression: null, run_once_at: iso(at), next_run_at: iso(at) })] }); await c.p.fill("#cdsFind", "later"); assert.match(await c.p.innerText('li[data-id="Later"]'), new RegExp("February 3, " + y + " at 9:00 AM")); await c.end();
  const m = await mates({ tasks: [M("Ends", { until: y + "-06-30" }), M("Now", { until: new Date(now).getFullYear() + "-12-31" })] }), read = async (id) => { await m.p.locator('.mts-it[data-id="' + id + '"]').first().click(); const t = await m.p.innerText(".mts-open"); await m.p.click(".mts-open .gls-x"); return t; };
  assert.match(await read("Ends"), new RegExp("until June 30, " + y)); assert.doesNotMatch(await read("Now"), /December 31, /); await m.end();
});

test("SF3 a single time far ahead is not under Nothing to come", async () => {
  const { p, end } = await coder({ tasks: [T("Later", { cron_expression: null, run_once_at: iso(+mid(700) + 9 * H), next_run_at: iso(+mid(700) + 9 * H) }), T("Past", { cron_expression: null, run_once_at: iso(now - 20 * D), next_run_at: null, enabled: false })] });
  assert.deepEqual(await p.$$eval(".mts-list li[data-id]", (l) => l.map((e) => e.dataset.id)), ["Past"]); await end();
});

test("SF4 why a run did not happen gives its time as people say it", async () => {
  const { p, openIt, end } = await coder({ tasks: [T("Warn", { history_warning: "This didn't run " + iso(+mid(-1) + 9 * H) + ". GitHub is disconnected." })] }); await openIt("Warn"); assert.equal(await p.innerText(".mts-note"), "This didn't run yesterday at 9:00 AM. GitHub is disconnected."); await end();
});

test("SF5 a Mate's task kept in another time zone: the form says which, and changing its days or its time leaves it there", async () => {
  const { p, s, end } = await mates({ tasks: [M("Z", { tz: far, every: "week", days: ["mon", "wed", "fri"], time: "12:00" })] }); await p.click("#mtsNext"); await p.locator('.mts-it[data-id="Z"]').first().click(); await p.click("[data-edit]"); assert.equal(await p.innerText(".mts-in"), "In " + FAR + "."); await p.click('.gls-days label:has(input[value="mon"])'); await save(p); await away(p);
  assert.deepEqual(s.sent[0].edit, { id: "Z", chat: "gloopy-inbox", task: "Do Z", every: "week", time: "12:00", days: ["wed", "fri"], time_zone: far });
  await p.locator('.mts-it[data-id="Z"]').first().click(); await p.click("[data-edit]"); await p.selectOption("#glsEvery", "once"); assert.equal(await p.locator(".mts-in").isVisible(), false, "one single time is by the clock here"); await p.fill("#glsAt", (new Date(now).getFullYear() + 1) + "-05-05T09:00"); await save(p); await away(p); assert.equal(s.sent[1].edit.time_zone, tz); await end();
});

test("SF6 every day of the week ticked reads Every day", async () => {
  const c = await coder({ tasks: [T("All", { cron_expression: "59 23 * * 0,1,2,3,4,5,6" })] }); await c.openIt("All"); assert.match(await c.p.innerText(".mts-open"), /Every day at 11:59 PM/); await c.end();
  const m = await mates({ tasks: [M("All", { every: "week", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] })] }); await m.p.locator('.mts-it[data-id="All"]').first().click(); assert.match(await m.p.innerText(".mts-open"), /Every day at 11:59 PM/); await m.end();
});

test("SF7 a cloud task's Recents tell the truth: running, broken off, its chat archived or deleted, and why one failed", async () => {
  const at = (n) => now - n * H, run = (n, chat, o) => ({ at: at(n), result: "started", chat, ...o }), rows = [run(1, "c1", { now: true }), run(2, "c2", { result: "failed", why: "It ended with an error." }), run(3, "c3", { result: "cancelled" }), run(4, "c4"), run(5, "", { result: "failed", why: "Your membership's limit was reached." })];
  const { openIt, how, p, s, end } = await coder({ chats: [{ id: "c1", title: "a", status: "running", at: at(1) }, { id: "c4", title: "d, where the person writes on", status: "running", at: at(4) }], tasks: [T("Daily", { runs: rows, run_counts: { total: 5 } })], rows: rows.map((r) => ({ started_at: iso(r.at), session_id: r.chat || null, status: r.result === "failed" ? "FAILED" : r.result === "cancelled" ? "CANCELLED" : "SUCCEEDED", ...(r.now ? { now: true } : {}), why: r.why || "" })) });
  await openIt("Daily"); const want = ["Running now", "Failed", "Cancelled"]; assert.deepEqual(await until(how, (l) => JSON.stringify(l) === JSON.stringify(want)), want);
  await p.click("[data-all]"); assert.deepEqual(await until(how, (l) => l.length === 5), [...want, "Done", "Failed"]); assert.match(await p.innerText(".mts-rec"), /membership's limit/); assert.ok(s.asked < 6); await end();
});

test("SF8 Run now shows the run as running, then as done, while the task is open", async () => {
  const { openIt, how, p, s, end } = await coder({ ...LOOK, chats: [], tasks: [T("Daily")] }); s.onRun = () => { const t = Date.now(); s.tasks = [T("Daily", { runs: [{ at: t, result: "started", chat: "c1", now: true }], run_counts: { total: 1 } })]; };
  await openIt("Daily"); await p.click("[data-run]"); assert.deepEqual(await until(how, (l) => l[0] === "Running now"), ["Running now"]); s.tasks = [T("Daily", { runs: s.tasks[0].runs.map(({ now: _, ...e }) => e), run_counts: { total: 1 } })]; assert.deepEqual(await until(how, (l) => l[0] === "Done"), ["Done"]); await end();
});

test("SF9 an opened cloud task or alert follows what another device does: turned off, changed, then deleted", async () => {
  const { openIt, p, s, end } = await coder({ ...LOOK, tasks: [T("Daily")] }); await openIt("Daily"); s.tasks = [T("Daily", { enabled: false })]; await p.waitForSelector('.mts-open .mts-sw[aria-checked="false"]'); s.tasks = [T("Daily", { name: "Nightly", prompt: "Something else" })]; await p.waitForFunction(() => /Nightly[^]*Something else/.test((document.querySelector(".mts-open") || {}).innerText || "")); assert.equal(await p.locator(".gls-veil").count(), 1); s.tasks = []; await away(p); assert.match(await p.innerText(".mts-body"), /No tasks yet/); await end();
});

test("SF10 the Mates' page follows what another device does, and a run that ends while a task is open; a form being filled in is left alone", async () => {
  const at = now - 5000, { p, s, end } = await mates({ ...LOOK, tasks: [M("a")], log: [{ at, id: "a", result: "ran" }] }); s.schedules = [M("a"), M("b")]; await p.waitForSelector('.mts-it[data-id="b"]'); await p.evaluate(() => document.querySelector('.mts-it[data-id="a"]').click()); assert.match(await p.innerText(".mts-rec"), /Started/); s.log = [{ at, id: "a", result: "ran", outcome: "succeeded" }]; await p.waitForFunction(() => /Done/.test(document.querySelector(".mts-rec").innerText));
  s.schedules = [M("b")]; await away(p); assert.equal(await p.locator('.mts-it[data-id="a"]').count() > 0, false); await p.click("#mtsNew"); await p.fill("#glsTask", "Half a thought"); s.schedules = []; await p.waitForTimeout(700); assert.equal(await p.inputValue("#glsTask"), "Half a thought"); assert.equal(await p.locator('.mts-it[data-id="b"]').count() > 0, true); await p.keyboard.press("Escape"); await end();
});

test("SF11 something deleted on another device is said plainly, and the list is read again", async () => {
  const { p, s, end } = await coder({ phone: true, tasks: [T("Daily")] }); s.tasks = []; s.fail = [404, { error: "no such scheduled task" }]; await p.click('li[data-id="Daily"] .mts-sw'); await p.waitForFunction(() => !document.querySelector('li[data-id="Daily"]')); assert.equal(await p.innerText('.mts-body .gls-err'), "That is no longer there. It may have been deleted on another device."); await end();
  const m = await mates({ phone: true, tasks: [M("Daily")] }); m.s.schedules = []; m.s.fail = [404, { error: "No schedule has that id." }]; await m.p.click('li[data-id="Daily"] .mts-sw'); await m.p.waitForFunction(() => !document.querySelector('li[data-id="Daily"]')); assert.equal(await m.p.innerText('.mts-body .gls-err'), "That is no longer there. It may have been deleted on another device."); await m.end();
});

for (const phone of [false, true]) test("SF11b the same with its window open, " + (phone ? "on a phone" : "on the site") + ": the window closes and the page says why (2026-12-31)", async () => {
  const { p, s, end } = await coder({ phone, tasks: [T("Daily")] }); await p.evaluate(() => { const e = document.querySelector('[data-id="Daily"]'); (e.querySelector("[data-open]") || e).click(); }); await p.waitForSelector(".mts-open .mts-sw"); s.tasks = []; s.fail = [404, { error: "no such scheduled task" }]; await p.click(".mts-open .mts-sw");
  await p.waitForFunction(() => !document.querySelector(".mts-open") && !document.querySelector('[data-id="Daily"]')); assert.equal(await p.innerText(".mts-body .gls-err"), "That is no longer there. It may have been deleted on another device."); await end();
});

test("SF12 a copy of an alert with a long name still says copy, and an emoji is never cut in half", async () => {
  const name = "n".repeat(74) + "🦊🦊", a = { id: "al", name, instructions: "x", connectors: ["github"], minutes: 15, model: null, effort: "low", mode: "auto", repo: null, notifyOn: true, notify: "", enabled: true, words: "x", source: "github", source_name: "GitHub", repos: [], instant: true, checked: 0, runs: [], at: now - D }, { p, end } = await coder({ alerts: [a] });
  await p.click('[data-mts-top="alerts"]'); await p.click("[data-open]"); await p.click("[data-copy]"); const v = await p.inputValue("#cdsName"); assert.ok(v.endsWith(" copy") && v.length <= 80, v); assert.equal(v.isWellFormed(), true); await end();
});

test("SF13 the week shows the time a task really starts on the day the clocks go forward", async () => {
  const { p, end } = await coder(); const a = Date.UTC(2026, 2, 7), b = a + 3 * D; for (const [cron, z] of [["30 2 * * *", "America/New_York"], ["22 1,2,3 * * *", "America/New_York"], ["5 0 * * *", "Africa/Cairo"], ["15 2 * * *", "Australia/Lord_Howe"]]) for (const from of [a, Date.UTC(2026, 3, 23), Date.UTC(2026, 9, 3)]) {
    const want = []; let t = from - 1; while ((t = nextCron(cron, t, z)) !== null && t < from + (b - a)) want.push(t); assert.deepEqual(await p.evaluate(([c, y, f, g]) => window.coderWeek.runsOf({ cron_expression: c, timezone: y }, f, g, y, 99), [cron, z, from, from + (b - a)]), want, cron + " " + z);
  } await end();
});

test("SF14 a one-time cloud task that ran says so when it is opened", async () => {
  const at = +mid(-1) + 9 * H, { openIt, p, end } = await coder({ tasks: [T("Once", { cron_expression: null, run_once_at: iso(at), enabled: false, ended_reason: "run_once_fired", next_run_at: null })] }); await openIt("Once"); assert.equal(await p.innerText(".cds-next"), "Done: it ran once"); await end();
});

test("SF15 pressed twice, a cloud task is made once, runs once and is copied once", async () => {
  const { openIt, p, s, end } = await coder({ tasks: [T("Daily")] }), twice = (q) => p.evaluate((x) => { const b = document.querySelector(x); b.click(); b.click(); }, q); await p.click("#mtsNew"); await p.fill("#cdsName", "Once more"); await p.fill("#cdsWords", "x"); await twice('.gls-dlg [type="submit"]'); await away(p); await openIt("Daily"); await twice("[data-run]"); await p.waitForFunction(() => /has started/.test(document.querySelector(".cds").textContent)); await twice("[data-copy]"); await p.waitForTimeout(400);
  assert.deepEqual(s.sent.map((b) => (b.create ? "create" : b.run ? "run" : b.duplicate ? "copy" : "?")), ["create", "run", "copy"]); await end();
});

test("SF16 Escape does not throw away what was typed in a Mate's form; with nothing typed it closes", async () => {
  const { p, end } = await mates(); await p.click("#mtsNew"); await p.keyboard.press("Escape"); await away(p); await p.click("#mtsNew"); await p.fill("#glsTask", "Half a thought"); await p.keyboard.press("Escape"); assert.equal(await p.inputValue("#glsTask"), "Half a thought"); await p.click(".gls-dlg .gls-x"); await away(p); await end();
});

test("SF17 the desktop app: Once with its date emptied is asked for on this computer too, and a changed one closes to the new words", async () => {
  const x = await desk({ look: 250, tasks: [{ name: "Nightly", title: "Nightly", schedule: { kind: "daily", time: "23:58" } }] }), { p } = x; await p.click("#mtsNew"); await p.waitForSelector(".mts-form[data-ready]"); await p.click(".cds-fold .mts-cb"); await p.click('.cds-fold [role="option"]:has-text("shop")'); await p.fill("#cdsName", "a"); await p.fill("#cdsWords", "x"); await p.selectOption("#cdsOften", "once"); await p.fill("#cdsAt", ""); await save(p);
  assert.equal(await err(p), "Choose a time that is still to come."); assert.equal(x.sc.list().length, 1); await p.click(".gls-x"); await away(p); await p.evaluate(() => document.querySelector('[data-id="loc:nightly"]').click()); await p.waitForSelector(".mts-open"); assert.equal(x.sc.edit("nightly", { ...x.sc.get("nightly"), prompt: "Other words" }).error, undefined); await p.waitForFunction(() => /Other words/.test((document.querySelector(".mts-open") || {}).innerText || "")); assert.equal(await p.locator(".gls-veil").count(), 1); await x.end();
});

test("SF18 the desktop app's own notifications (a caught-up run, one that could not start) bring the app to the front when pressed", () => {
  const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8"), line = /^ {2}notify: (\(title, body\) => \{.*\}),$/m.exec(main); assert.ok(line); const made = []; let front = 0; class Notification { static isSupported() { return true; } constructor(o) { this.o = o; this.on1 = {}; made.push(this); } on(k, f) { this.on1[k] = f; } show() { this.shown = true; } }
  const notify = new Function("Notification", "oneFront", "schedSaid", "return " + line[1])(Notification, () => { front++; }, new Set()); notify("Catch-up run started", "x"); assert.deepEqual([made[0].o, made[0].shown, front], [{ title: "Catch-up run started", body: "x" }, true, 0]); made[0].on1.click(); assert.equal(front, 1);
});

test("SF19 read again with nothing new, the page is not drawn again: what the pointer or a reader is on stays the same thing", async () => {
  const { p, s, end } = await coder({ ...LOOK, tasks: [T("Daily")] }); await p.evaluate(() => { window.__it = document.querySelector(".mts-it"); }); await p.waitForTimeout(1200); assert.equal(await p.evaluate(() => window.__it.isConnected), true); s.tasks = [T("Daily", { name: "Nightly" })]; await p.waitForFunction(() => !window.__it.isConnected && /Nightly/.test(document.querySelector(".mts-it").textContent)); await end();
});

test("SF20 the date and the time chosen show whole, on a small phone, a phone and a computer", async () => {
  // (What a box needs: the same box as wide as it likes.)
  const tight = (p) => p.evaluate(() => [...document.querySelectorAll('.gls-dlg input[type="datetime-local"], .gls-dlg input[type="time"], .gls-when > select, .cds-line > select')].filter((e) => e.getClientRects().length).map((e) => { const c = e.cloneNode(); c.removeAttribute("id"); if (e.tagName === "SELECT") { c.replaceChildren(e.selectedOptions[0].cloneNode(true)); } else c.value = e.value; c.style.cssText = "position:absolute;visibility:hidden;width:max-content;min-width:0"; e.parentNode.append(c); const need = c.getBoundingClientRect().width, has = e.getBoundingClientRect().width; c.remove(); return Math.round(has - need); }).filter((n) => n < 0)), side = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  for (const [w, h, phone] of [[320, 568, true], [390, 844, true], [1180, 800, false]]) {
    const { p, end } = await coder({ phone }); await p.setViewportSize({ width: w, height: h }); await p.click("#mtsNew"); for (const often of ["once", "daily", "weekdays"]) { await p.selectOption("#cdsOften", often); if (often === "daily") await p.click("[data-more]"); assert.deepEqual(await tight(p), [], often + " at " + w); } assert.equal(await side(p), true); await end();
    const m = await mates({ phone }); await m.p.setViewportSize({ width: w, height: h }); await m.p.click("#mtsNew"); for (const often of ["once", "month", "day", "week"]) { await m.p.selectOption("#glsEvery", often); assert.deepEqual(await tight(m.p), [], "a Mate's, " + often + " at " + w); } await m.end();
  }
});

test("SF21 a task with hundreds of runs shows them all without working out every date over and over", async () => {
  const at = (i) => now - (i + 1) * 6 * H, runs = Array.from({ length: 200 }, (_, i) => ({ at: at(i), result: "started", chat: "r" + i })), { p, openIt, end } = await coder({ tasks: [T("Daily", { runs: runs.slice(0, 3), run_counts: { total: 200 } })], rows: runs.map((r) => ({ started_at: iso(r.at), session_id: r.chat, status: "SUCCEEDED" })) });
  await openIt("Daily"); await p.evaluate(() => { window.__n = 0; for (const k of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]) { const was = Date.prototype[k]; Date.prototype[k] = function (...a) { window.__n++; return was.apply(this, a); }; } });
  await p.evaluate(() => document.querySelector("[data-all]").click()); await p.waitForFunction(() => document.querySelectorAll(".mts-rec button:not([data-all])").length === 200); const n = await p.evaluate(() => window.__n); assert.ok(n < 200 * 12, "dates worked out: " + n);
  // (Four runs a day: each still says its time, and a day with one run does not.)
  assert.equal(await p.$$eval(".mts-rec button > span", (l) => l.filter((e) => /\d:\d\d/.test(e.textContent)).length >= 196), true); await end();
});

test("SF22 on a small phone what became of a run is never cut off: Running now, Needs your answer, Failed", async () => {
  const cutOff = (p) => p.$$eval(".mts-rec small", (l) => l.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)), fits = (p) => p.$eval(".mts-rec", (e) => e.scrollWidth <= e.clientWidth), wed = now - H;
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const { p, openIt, how, end } = await coder({ phone: true, chats: [{ id: "c1", title: "a", status: "running", at: wed }], tasks: [T("Daily", { runs: [{ at: wed, result: "started", chat: "c1", now: true }], run_counts: { total: 1 } })], rows: [{ started_at: iso(wed), session_id: "c1", status: "SUCCEEDED" }] }); await p.setViewportSize({ width: w, height: h }); await openIt("Daily"); assert.deepEqual(await until(how, (l) => l[0] === "Running now"), ["Running now"]); assert.deepEqual(await cutOff(p), []); assert.equal(await fits(p), true); await end();
    const m = await mates({ phone: true, tasks: [M("Daily")], log: [["waiting", 1], ["failed", 2]].map(([outcome, n]) => ({ id: "Daily", at: wed - n * 6e4, result: "ran", outcome })) }); await m.p.setViewportSize({ width: w, height: h }); await m.p.click('[data-id="Daily"] [data-open]'); await m.p.waitForSelector(".mts-rec"); assert.deepEqual((await m.p.$$eval(".mts-rec :is(small, .mts-fail)", (l) => l.map((e) => e.textContent))).sort(), ["Failed", "Needs your answer"]); assert.deepEqual(await cutOff(m.p), []); assert.equal(await fits(m.p), true); await m.end();
  }
});
