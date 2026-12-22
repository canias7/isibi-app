// "ONCE" IN THE NEW TASK FORM (2026-12-22): the real page over the desktop app's real scheduler (desktop/scheduled.js) on real
// files, with a clock the test moves. A one-time task made in a chat goes the same way: it is what these are compared with.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { site } from "./local-safe-1202-page.mjs";
process.env.TZ = "America/New_York"; // (the app and the page are on one computer: one time zone)
const require = createRequire(import.meta.url), S = require("../desktop/scheduled.js");
const MIN = 60000, HOUR = 60 * MIN;
const BRIDGE = (o) => `(() => { try { localStorage.setItem('gf_theme', '${o.dark ? "dark" : "light"}'); } catch {}
  const D = window.gofartherDesktop, ok = async () => ({ ok: true });
  ${o.one ? "D.one = { voice: ok, onVoice() {}, place: async () => ({ place: 'coder' }), go: ok, onPlace() {}, onQuiet() {}, squares: ok, setLook: ok, twoFactor: ok };" : ""}
  D.local.recent = async () => [{ path: ${JSON.stringify(o.folder)}, label: 'shop', name: 'shop', trusted: true }];
  for (const k of ['list', 'create', 'edit', 'setEnabled']) D.scheduled[k] = (a) => window.__app(k, a === undefined ? null : a); })();`;
/** The page on the Schedule tab over a real scheduler: { p, s, runs, clock(ms), form() }. */
export async function withSchedule({ at = new Date(2026, 11, 22, 14, 20).getTime(), ...o }, fn) {
  let chromium = null; try { ({ chromium } = require("playwright")); } catch { return "skip"; }
  const d = realpathSync(mkdtempSync(join(tmpdir(), "once22-"))), folder = o.folder = join(d, "shop"); mkdirSync(folder);
  const x = { n: at, runs: [], folder };
  x.s = S.makeScheduled({ dataFile: join(d, "scheduled-tasks.json"), home: join(d, "h"), now: () => x.n, isTrusted: (f) => f === folder, deliver: (r) => { x.runs.push(r); return true; }, notify() {} });
  if (o.before) o.before(x);
  const browser = await chromium.launch(), real = browser.newContext.bind(browser);
  browser.newContext = async (c) => {
    const ctx = await real({ ...c, colorScheme: o.dark ? "dark" : "light", deviceScaleFactor: o.scale || 1 }), add = ctx.addInitScript.bind(ctx);
    await ctx.exposeFunction("__app", (k, a) => (k === "list" ? x.s.list() : k === "create" ? x.s.create(a) : k === "edit" ? x.s.edit(a.name, a) : x.s.setEnabled(a.name, a.on)));
    ctx.addInitScript = async (t) => { await add(t); await add(BRIDGE(o)); };
    return ctx;
  };
  try {
    const { p, errors } = await site(browser, o.size); x.p = p;
    const cdp = await p.context().newCDPSession(p); x.zone = (z) => cdp.send("Emulation.setTimezoneOverride", { timezoneId: z }); await x.zone("America/New_York");
    x.clock = async (n) => { x.n = n; await p.clock.setFixedTime(n); }; await x.clock(at);
    x.look = async () => { await p.evaluate(() => document.querySelector("#cdSideSchedule").click()); await p.waitForSelector("#cdLscNew"); await p.waitForTimeout(150); };
    x.fill = async (name) => { await p.click("#cdLscNew"); await p.waitForSelector("#cdLscKind"); await p.fill("#cdLscName", name); await p.fill("#cdLscPrompt", "Check the deploy."); await p.selectOption("#cdLscFolder", folder); };
    x.save = async () => { await p.click("[data-lsc-fgo]"); await p.waitForFunction(() => !document.querySelector(".cd-sc-form")); };
    x.edit = async (name) => { await p.click('[data-lsc-pick="' + name + '"]'); await p.click("[data-lsc-edit]"); await p.waitForSelector("#cdLscKind"); };
    await x.look(); await fn(x); assert.deepEqual(errors, []);
  } finally { await browser.close(); rmSync(d, { recursive: true, force: true }); }
}
const on = (name, o, fn) => test(name, { timeout: 90_000 }, async (t) => { if (await withSchedule(o, fn) === "skip") t.skip("no browser here"); });

on("OF1 Once is first in the list, starts at the next full hour, runs once at its time and then shows as done", {}, async (x) => {
  const { p, s } = x; await x.fill("check-deploy");
  assert.deepEqual(await p.locator("#cdLscKind option").allTextContents(), ["Once", "Hourly", "Daily", "Weekdays", "Weekly", "Manual", "Custom", "GitHub event"]);
  assert.equal(await p.locator("#cdLscKind").inputValue(), "daily", "a new task starts as before");
  await p.selectOption("#cdLscKind", "once"); assert.equal(await p.locator("#cdLscAt").inputValue(), "2026-12-22T15:00");
  assert.equal(await p.locator("#cdLscPrompt").inputValue(), "Check the deploy.", "what was filled in stays");
  await x.save(); const at = new Date(2026, 11, 22, 15, 0).getTime(), t = s.get("check-deploy");
  assert.deepEqual([t.schedule, t.enabled], [{ kind: "once", at }, true]);
  await x.clock(at - MIN); s.tick(); assert.equal(x.runs.length, 0);
  await x.clock(at + 10 * MIN); s.tick(); assert.equal(x.runs.length, 1); s.started(x.runs[0].id, "c1"); s.ended("c1"); s.tick(); assert.equal(x.runs.length, 1);
  await p.keyboard.press("Escape"); await x.look(); assert.equal(await p.locator('[data-lsc-pick="check-deploy"]').count(), 0);
  await p.click("[data-lsc-sort]"); await p.click("#cdLscDone"); await p.click('[data-lsc-pick="check-deploy"]'); assert.match(await p.locator(".cd-sc-active").innerText(), /Completed/);
});
on("OF2 a time already past, or none, is refused in plain words and nothing is made; so is one that passed while the form was open", {}, async (x) => {
  const { p, s } = x; await x.fill("late"); await p.selectOption("#cdLscKind", "once");
  const refused = async (re) => { await p.click("[data-lsc-fgo]"); assert.match(await p.locator(".cd-sc-form [role=alert]").innerText(), re); assert.equal(s.list().length, 0); assert.equal(await p.evaluate(() => document.activeElement.id), "cdLscAt"); };
  await p.fill("#cdLscAt", "2026-12-22T14:19"); await refused(/^That time has already passed\. Choose a later one\.$/);
  await p.fill("#cdLscAt", ""); await refused(/^Choose a date and a time\.$/);
  await p.fill("#cdLscAt", "2026-12-22T16:00"); await x.clock(new Date(2026, 11, 22, 16, 1).getTime()); await refused(/already passed/);
  await p.selectOption("#cdLscKind", "daily"); await p.selectOption("#cdLscKind", "once"); assert.equal(await p.locator("#cdLscAt").inputValue(), "2026-12-22T17:00", "a time that is over is not brought back");
  await x.save(); assert.equal(s.list().length, 1);
});
on("OF3 a repeating task to Once and back, before saving and after, and after it ran", { before: (x) => x.s.create({ name: "weekly-one", prompt: "p", folder: x.folder, mode: "auto", schedule: { kind: "weekly", time: "16:45", day: 4 } }) }, async (x) => {
  const { p, s } = x, sch = () => s.get("weekly-one").schedule;
  await x.edit("weekly-one"); await p.selectOption("#cdLscKind", "once"); await p.fill("#cdLscAt", "2027-01-05T08:30"); await p.selectOption("#cdLscKind", "weekly");
  assert.deepEqual([await p.locator("#cdLscTime").inputValue(), await p.locator("#cdLscDay").inputValue()], ["16:45", "4"]);
  await p.selectOption("#cdLscKind", "once"); assert.equal(await p.locator("#cdLscAt").inputValue(), "2027-01-05T08:30");
  await x.save(); const at = new Date(2027, 0, 5, 8, 30).getTime(); assert.deepEqual(sch(), { kind: "once", at });
  await x.edit("weekly-one"); await p.selectOption("#cdLscKind", "weekly"); await p.fill("#cdLscTime", "10:00"); await x.save();
  assert.equal(sch().kind, "weekly"); assert.equal(s.get("weekly-one").enabled, true); assert.equal(new Date(s.get("weekly-one").nextRunAt).getHours(), 10);
  await x.edit("weekly-one"); await p.selectOption("#cdLscKind", "once"); await p.fill("#cdLscAt", "2027-01-05T08:30"); await x.save();
  await x.clock(at + 10 * MIN); s.tick(); s.started(x.runs.at(-1).id, "c2"); s.ended("c2"); assert.equal(s.get("weekly-one").completed, true);
  await p.keyboard.press("Escape"); await x.look(); await p.click("[data-lsc-sort]"); await p.click("#cdLscDone");
  await x.edit("weekly-one"); await p.selectOption("#cdLscKind", "daily"); await x.save(); await p.waitForTimeout(100);
  assert.deepEqual([sch().kind, s.get("weekly-one").enabled], ["daily", true], "a repeat again, and on");
});
on("OF4 the hour the clocks skip, the hour they repeat, another time zone, a clock set back: as for one made in a chat", { at: new Date(2027, 2, 1, 9, 0).getTime() }, async (x) => {
  const { p, s } = x, chat = (id, fireAt) => { const r = s.fromChat({ op: "create", args: { taskId: id, prompt: "p", description: "d", fireAt }, folder: x.folder }); assert.ok(!r.error, r.error); return s.get(id).schedule.at; };
  for (const [name, when, shows] of [["gap", "2027-03-14T02:30", "2027-03-14T03:30"], ["twice", "2027-11-07T01:30", "2027-11-07T01:30"]]) {
    await x.fill(name); await p.selectOption("#cdLscKind", "once"); await p.fill("#cdLscAt", when); await x.save();
    assert.equal(s.get(name).schedule.at, chat(name + "-chat", when + ":00"), name);
    await x.edit(name); assert.equal(await p.locator("#cdLscAt").inputValue(), shows); await p.click(".cd-sc-form [data-lsc-fx]");
  }
  const at = s.get("gap").schedule.at;
  await x.zone("Asia/Tokyo"); await x.edit("gap"); assert.equal(await p.locator("#cdLscAt").inputValue(), "2027-03-14T16:30", "the same moment, in the time there");
  await p.fill("#cdLscPrompt", "Other words."); await x.save(); assert.deepEqual([s.get("gap").schedule.at, s.get("gap").prompt], [at, "Other words."]);
  await x.clock(at + 10 * MIN); s.tick(); const ran = () => x.runs.filter((r) => r.name === "gap").length; assert.equal(ran(), 1);
  s.started(x.runs.find((r) => r.name === "gap").id, "c3"); s.ended("c3");
  await x.clock(at - HOUR); s.tick(); await x.clock(at + 10 * MIN); s.tick(); assert.equal(ran(), 1, "a clock set back doesn't run it again");
});
for (const [name, o] of [["today's look, light, 360", { size: { width: 360, height: 740 } }], ["today's look, dark", { dark: true }], ["the new layout, dark, 360", { one: true, dark: true, size: { width: 360, height: 740 } }], ["the new layout, light", { one: true }]])
  on("OF5 " + name + ": the form fits, and the whole of it works by keyboard", { ...o, before: (x) => x.s.create({ name: "a", prompt: "p", folder: x.folder, mode: "auto", schedule: { kind: "daily", time: "09:00" } }) }, async (x) => {
    const { p } = x; await x.fill("by-keyboard"); await p.focus("#cdLscKind");
    await p.keyboard.press("Home"); assert.equal(await p.locator("#cdLscKind").inputValue(), "once"); assert.equal(await p.evaluate(() => document.activeElement.id), "cdLscKind", "the list keeps the keyboard");
    await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.id), "cdLscAt"); await p.keyboard.type("12312026"); await p.keyboard.type("0945PM");
    assert.equal(await p.locator("#cdLscAt").inputValue(), "2026-12-31T21:45");
    const out = await p.evaluate(() => { const f = document.querySelector(".cd-sc-form").getBoundingClientRect(); return [f.left < 0 || f.right > innerWidth, ...[...document.querySelectorAll("#cdLscKind, #cdLscAt")].map((e) => { const b = e.getBoundingClientRect(); return b.left < f.left || b.right > f.right || b.width < 60; })]; });
    assert.deepEqual(out, [false, false, false]);
    await p.focus("[data-lsc-fgo]"); await p.keyboard.press("Enter"); await p.waitForFunction(() => !document.querySelector(".cd-sc-form")); assert.equal(x.s.get("by-keyboard").schedule.at, new Date(2026, 11, 31, 21, 45).getTime());
  });
