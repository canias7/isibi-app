// THE SCHEDULE PAGE'S LIMITS (2026-12-22): why a run could not start or broke off reaches its History, runs going when the
// page was loaded again are settled, a one-time task's form, History's "Show more", far dates, a form nobody draws over. In a
// real browser with the desktop bridge stubbed. The scheduler's side is coder/desktop/test/schedule-1222.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { site } from "./local-safe-1202-page.mjs";

const FOLDER = "/Users/ana/projects/shop";
const BRIDGE = (o = {}) => `(() => {
  const O = ${JSON.stringify(o)}, D = window.gofartherDesktop, now = Date.now(), H = 3600000; window.__s = [];
  const task = (x) => ({ description: 'd', prompt: 'Do it.', folder: '${FOLDER}', mode: 'auto', model: '', effort: '', enabled: true, createdAt: now, nextRunAt: now + H, running: false, file: '/f/SKILL.md', ended: '', history: [], jitterMs: 0, ...x });
  const T = [
    task({ name: 'many-runs', schedule: { kind: 'hourly', minute: 0 }, history: Array.from({ length: 190 }, (_, i) => ({ at: now - i * H, scheduledFor: now - i * H, status: 'started', via: 'schedule', chat: 'c' + i })) }),
    task({ name: 'leap', schedule: { kind: 'custom', cron: '0 9 29 2 *' }, nextRunAt: new Date(2032, 1, 29, 9, 0).getTime() }),
    task({ name: 'one-time', schedule: { kind: 'once', at: O.onceAt || now + 48 * H } }),
    task({ name: 'open-run', schedule: { kind: 'manual' }, running: O.open === true, history: [{ at: now, id: 'r9', open: O.open === true, status: 'started', via: 'run', chat: 'local-old' }] }),
  ];
  D.scheduled.list = async () => JSON.parse(JSON.stringify(T));
  for (const k of ['ended', 'needs', 'started']) D.scheduled[k] = async (a) => { window.__s.push([k, a]); return true; };
  D.scheduled.failed = async (a) => { window.__s.push(['failed', a]); return O.oldApp !== true || !/^local-/.test(a.id); };
  D.scheduled.edit = async (a) => { window.__s.push(['edit', a]); return { ok: true, task: T.find((t) => t.name === a.name) }; };
  D.scheduled.setEnabled = async (a) => { window.__s.push(['on', a]); return { error: 'Its time has passed. Press Edit and give it a new time.' }; };
  const start = D.local.start, call = D.local.call;
  D.local.start = async (a) => { if (O.startFails) throw new Error("Error invoking remote method 'local:start': Error: " + O.startFails); return start(a); };
  D.local.call = async (a) => {
    const p = a.path.split('?')[0], id = a.chat;
    if (id === 'local-old' && p === '/state') return O.oldState ? { status: 200, body: O.oldState } : { status: 200, body: { notRunning: true } };
    if (p === '/turn' && O.turnError) return { status: 400, body: { error: O.turnError } };
    if (p === '/state' && O.result && /project=/.test(a.path)) return { status: 200, body: { running: false, events: O.events || [], next: 1, result: O.result } };
    return call(a);
  };
})();`;
async function page(browser, o, size) {
  const real = browser.newContext.bind(browser);
  browser.newContext = async (c) => { const ctx = await real(c); const add = ctx.addInitScript.bind(ctx); ctx.addInitScript = async (s) => { await add(s); await add(BRIDGE(o)); }; return ctx; };
  try { return await site(browser, size); } finally { browser.newContext = real; }
}
const said = (p, k) => p.evaluate((n) => window.__s.filter((x) => x[0] === n).map((x) => x[1]), k);
const waitSaid = (p, k) => p.waitForFunction((n) => window.__s.some((x) => x[0] === n), k, { timeout: 15000 });
const RUN = { id: "r1", name: "many-runs", prompt: "Do it.", folder: FOLDER, mode: "auto", model: "", via: "schedule" };
async function withPage(o, f, size) {
  let chromium = null; try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { return "skip"; }
  const browser = await chromium.launch();
  try { const { p, errors } = await page(browser, o, size); await f(p); assert.deepEqual(errors, []); } finally { await browser.close(); }
}
const live = (name, o, f, size) => test(name, { timeout: 60000 }, async (t) => { if (await withPage(o, f, size) === "skip") t.skip("no browser here"); });

live("SP1 a run that could not start says the real reason in its History, not only that it could not", { startFails: "Only a trusted folder can be used." }, async (p) => {
  await p.evaluate((r) => window.__fire(r), RUN); await waitSaid(p, "failed");
  assert.deepEqual(await said(p, "failed"), [{ id: "r1", why: "Only a trusted folder can be used." }]);
});
live("SP2 a turn the agent refused gives its own words", { turnError: "That environment is gone. Start a new chat." }, async (p) => {
  await p.evaluate((r) => window.__fire(r), RUN); await waitSaid(p, "failed");
  assert.equal((await said(p, "failed"))[0].why, "That environment is gone. Start a new chat.");
});
live("SP3 a run whose turn broke off is a failed one with its reason; it is not also said to have ended", { result: { status: "error", messages: [] }, events: [{ type: "error", text: "The AI did not answer." }] }, async (p) => {
  await p.evaluate((r) => window.__fire(r), RUN); await waitSaid(p, "failed");
  assert.deepEqual(await said(p, "failed"), [{ id: "local-run1", why: "The AI did not answer." }]);
  assert.equal((await said(p, "ended")).length, 0);
});
live("SP4 the same on an installed app from before, which knows no run by its chat: it is ended, so the task is free", { oldApp: true, result: { status: "time", messages: [] } }, async (p) => {
  await p.evaluate((r) => window.__fire(r), RUN); await waitSaid(p, "ended");
  assert.deepEqual(await said(p, "ended"), [{ chat: "local-run1" }]);
});
live("SP5 a run that finished is ended, not failed", { result: { status: "done", messages: [] } }, async (p) => {
  await p.evaluate((r) => window.__fire(r), RUN); await waitSaid(p, "ended");
  assert.equal((await said(p, "failed")).length, 0);
});
live("SP6 the page loaded again: a run that ended meanwhile is closed", { open: true, oldState: { running: false, events: [], next: 0, result: { status: "done" } } }, async (p) => {
  await waitSaid(p, "ended"); assert.deepEqual(await said(p, "ended"), [{ chat: "local-old" }]);
});
live("SP7 the page loaded again: a run whose program is gone is failed as cut off", { open: true }, async (p) => {
  await waitSaid(p, "failed"); assert.deepEqual(await said(p, "failed"), [{ id: "local-old", why: "It was cut off before it finished" }]);
});
live("SP8 the page loaded again: a run still going is left alone", { open: true, oldState: { running: true, started: 5, events: [], next: 0 } }, async (p) => {
  await p.waitForTimeout(2500);
  assert.equal((await said(p, "failed")).length + (await said(p, "ended")).length, 0);
});

const open = async (p, name) => { await p.click("#cdSideSchedule").catch(async () => { await p.click("#cdMenu"); await p.click("#cdSideSchedule"); }); await p.waitForSelector("[data-lsc-pick]"); if (name) await p.click('[data-lsc-pick="' + name + '"]'); };
live("SP9 History shows 30 runs, then 50 more at each Show more, until all are there", {}, async (p) => {
  await open(p, "many-runs");
  const n = () => p.locator(".cd-sc-hist .cd-sc-run").count();
  assert.equal(await n(), 30);
  for (const want of [80, 130, 180, 190]) { await p.click("[data-lsc-more]"); assert.equal(await n(), want); }
  assert.equal(await p.locator("[data-lsc-more]").count(), 0);
  await p.click('[data-lsc-pick="leap"]'); await p.click('[data-lsc-pick="many-runs"]');
  assert.equal(await n(), 190, "kept while you look elsewhere");
});
live("SP10 a next run in another year says the year", {}, async (p) => {
  await open(p, "leap"); assert.match(await p.locator(".cd-sc-dsub").first().innerText(), /2032/);
});
live("SP11 a one-time task's form is Once with its date and time; unchanged it goes back exactly, changed it is the new time", {}, async (p) => {
  await open(p, "one-time"); await p.click("[data-lsc-edit]");
  assert.equal(await p.locator("#cdLscKind").inputValue(), "once");
  const at = await p.evaluate(() => window.gofartherDesktop.scheduled.list().then((l) => l.find((t) => t.name === "one-time").schedule.at));
  await p.fill("#cdLscPrompt", "New words."); await p.click("[data-lsc-fgo]"); await waitSaid(p, "edit");
  let e = (await said(p, "edit"))[0]; assert.deepEqual([e.schedule.kind, e.schedule.at, e.prompt], ["once", at, "New words."]);
  await p.click("[data-lsc-edit]"); await p.fill("#cdLscAt", "2031-03-09T14:30"); await p.selectOption("#cdLscMode", "plan");
  assert.equal(await p.locator("#cdLscAt").inputValue(), "2031-03-09T14:30", "kept through a redraw");
  await p.click("[data-lsc-fgo]"); await p.waitForFunction(() => window.__s.filter((x) => x[0] === "edit").length === 2);
  e = (await said(p, "edit"))[1];
  assert.equal(e.schedule.at, await p.evaluate(() => new Date(2031, 2, 9, 14, 30).getTime()));
  // (A task on a repeat is not offered Once: a new one-time task is made by asking for it in a chat, as before.)
  await p.click('[data-lsc-pick="leap"]'); await p.click("[data-lsc-edit]");
  assert.equal(await p.locator('#cdLscKind option[value="once"]').count(), 0);
});
live("SP12 Active refused by the app says why", {}, async (p) => {
  await open(p, "one-time"); await p.click("[data-lsc-on]");
  await p.waitForSelector(".cd-list-err"); assert.match(await p.locator(".cd-list-err").innerText(), /Its time has passed/);
});
live("SP13 what the page learns while a form is filled in never draws over it", {}, async (p) => {
  let give = null; const held = new Promise((ok) => { give = ok; });
  await p.route("**/api/coder/chat-timers", async (r) => { await held; return r.fulfill({ contentType: "application/json", body: '{"chats":[]}' }); });
  await open(p); await p.click("#cdLscNew"); await p.fill("#cdLscName", "typed"); await p.fill("#cdLscPrompt", "half a sentence");
  give(); await p.waitForTimeout(700);
  assert.equal(await p.locator("#cdLscPrompt").inputValue(), "half a sentence");
  assert.equal(await p.evaluate(() => document.activeElement.id), "cdLscPrompt");
});
