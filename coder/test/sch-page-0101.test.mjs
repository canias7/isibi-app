// THE SCHEDULE PAGES, LOOKED AT AGAIN (2027-01-01): what is typed is what is kept, and what is said is plain. The real pages in a browser, answered
// by the real Worker where the server matters (fixtures/alerts-rig.mjs); GitHub, the connector and the AI are stand-ins. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { alertsRig, LIN } from "./fixtures/alerts-rig.mjs";
import { rig as mateRig } from "./fixtures/mate-rig.mjs";
test.after(done);
const saved = (p) => p.waitForFunction(() => !document.querySelector(".mts-form")), ready = async (p) => { await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); };
const ask = async (r, k, b, u) => { const [m] = k.split(" "), q = await r.json(u.pathname.slice(11) + u.search, { method: m, ...(m === "POST" ? { body: b } : {}) }); return [q.status, q]; };
async function real(f, o = {}) {
  const r = await alertsRig(o); let x = null;
  try { await r.apps([LIN()]); x = await open({ at: "/schedule", wait: false, answer: (k, b, u) => (/^\/api\/coder\/(schedules|connectors|github)/.test(u.pathname) ? ask(r, k, b, u) : undefined) }); await ready(x.p); await f(r, x.p); assert.deepEqual(x.errors, []); } finally { if (x) await x.end(); r.stop(); }
}
const create = (p) => p.click('.mts-form [type="submit"]'), said = async (p) => { await p.waitForFunction(() => (document.querySelector(".mts-form .gls-err") || {}).textContent); return p.innerText(".mts-form .gls-err"); };

test("SP1 each effort the form offers is the one that is kept and shown, for a cloud task and for an alert", () => real(async (r, p) => {
  await p.click("#mtsNew"); const all = await p.$$eval("#cdsEffort option", (l) => l.map((o) => o.value)); assert.ok(all.includes("xhigh")); await p.click(".mts-form .gls-x");
  for (const at of ["tasks", "alerts"]) for (const e of all) { await p.click('[data-mts-top="' + at + '"]'); await p.click("#mtsNew"); await p.fill("#cdsName", "With " + e); await p.fill("#cdsWords", "When a pull request is opened, read it."); await p.selectOption("#cdsEffort", e); await create(p); await saved(p); }
  const kept = (l) => Object.fromEntries(l.map((t) => [t.name, t.effort])), want = Object.fromEntries(all.map((e) => ["With " + e, e])); assert.deepEqual(kept((await r.sched()).triggers), want); assert.deepEqual(kept(await r.alerts()), want);
  await p.click('li[data-id] [data-open]:has-text("With xhigh")'); assert.match(await p.innerText(".mts-open"), /Extra high effort/); await p.click("[data-edit]"); await p.waitForSelector("#cdsEffort"); assert.equal(await p.inputValue("#cdsEffort"), "xhigh");
}));

test("SP2 a new cloud task without a name, with too many words or with times that can't be is refused in plain words, and the box is the one to put right", () => real(async (r, p) => {
  const go = async (f) => { await p.click("#mtsNew"); await p.fill("#cdsName", "Morning"); await p.fill("#cdsWords", "Look."); await f(); await create(p); const t = await said(p), at = await p.evaluate(() => document.activeElement.id); await p.click(".mts-form .gls-x"); return [t, at]; }, cron = (c) => async () => { await p.selectOption("#cdsOften", "custom"); await p.fill("#cdsCron", c); };
  assert.deepEqual(await go(() => p.fill("#cdsName", "  ")), ["Give the task a name.", "cdsName"]); assert.deepEqual(await go(() => p.fill("#cdsWords", "x".repeat(4001))), ["That is too long: it can be 4,000 characters, and it has 4,001.", "cdsWords"]);
  assert.equal((await go(cron("0 25 * * *")))[0], "Hour must be 0-23"); assert.match((await go(cron("0 9 * *")))[0], /^Give 5 fields /); assert.match((await go(cron("*/5 * * * *")))[0], /^A cloud scheduled task runs at most once every hour/); assert.equal((await go(() => p.fill("#cdsName", "\u200b")))[0], "Give the task a short name");
  assert.equal((await r.sched()).triggers.length, 0);
}));

test("SP3 on a phone, where one day is shown, a search also finds what is on the week's other days", async () => {
  const at = (n) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + n, 23, 59); }, mon = (new Date().getDay() + 6) % 7, other = mon === 6 ? -1 : 1, tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const T = (id, n) => ({ view: "task", id, name: id, prompt: "Do " + id, cron_expression: "59 23 * * " + at(n).getDay(), run_once_at: null, timezone: tz, has_schedule: true, enabled: true, effort: "low", connectors: "all", created_at: new Date(Date.now() - 864e6).toISOString(), next_run_at: at(n < 0 ? n + 7 : n).toISOString(), hooks: [], runs: [] });
  const x = await open({ at: "/schedule", wait: false, phone: true, answer: (k, b, u) => (/coder\/schedules$/.test(u.pathname) ? { ok: true, cloud: true, trigger_max: 50, triggers: [T("Invoices", other), T("Briefing", 0)], alerts: [], alert_connectors: [], crons: [], wake: null } : undefined) }), { p } = x;
  try {
    await ready(p); const rows = () => p.$$eval("li[data-id] b", (l) => l.map((b) => b.textContent)); assert.deepEqual(await rows(), ["Briefing"]);
    await p.fill("#cdsFind", "invoi"); assert.deepEqual(await rows(), ["Invoices"]); assert.match(await p.innerText(".cds"), /On other days/); await p.fill("#cdsFind", "brief"); assert.deepEqual(await rows(), ["Briefing"]); assert.doesNotMatch(await p.innerText(".cds"), /On other days/); await p.fill("#cdsFind", ""); assert.deepEqual(await rows(), ["Briefing"]);
  } finally { await x.end(); }
});

test("SP4 after a save that was refused the keyboard is still on the button; pressed again, it asks again (it was on the X, which shut the window with all that was typed)", async () => {
  for (const mate of [false, true]) {
    const x = await open({ at: mate ? "/gloopy/schedule" : "/schedule", wait: false, answer: (k, b, u) => { if (!/(schedules|watches)$/.test(u.pathname)) return undefined; if (b && Object.keys(b).length) return [500, { error: "It could not be kept." }]; return /watches$/.test(u.pathname) ? { ok: true, watches: [], apps: {}, connectors: [] } : mate ? { ok: true, schedules: [], log: [] } : { ok: true, cloud: true, trigger_max: 50, triggers: [], alerts: [], alert_connectors: [], crons: [], wake: null }; } }), { p } = x;
    try { await p.waitForSelector("#mtsNew"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); await p.click("#mtsNew"); if (!mate) await p.fill("#cdsName", "A task"); await p.fill(mate ? "#glsTask" : "#cdsWords", "Do it."); await p.focus('.mts-form [type="submit"]'); await p.keyboard.press("Enter"); assert.equal(await said(p), "It could not be kept."); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => document.activeElement.type), "submit"); await p.keyboard.press("Enter"); await p.waitForTimeout(300); assert.equal(await p.locator(".mts-form").count(), 1); } finally { await x.end(); }
  }
});

/** The Mates' Schedule page, its tasks kept by the real Worker for the account's first Mate. */
async function mateReal(f, o = {}) {
  const G = "gloopy-main", r = await mateRig({ worker: true }); let x = null; await r.json("gloopy"); const mine = (b) => { const c = b && { ...b }; for (const k of ["add", "edit"]) if (c && c[k] && c[k].chat) c[k] = { ...c[k], chat: G }; return c; };
  const go = async (k, b) => { const m = k.split(" ")[0], q = await r.json("projects/" + G + "/schedules", { method: m, ...(m === "POST" ? { body: mine(b) } : {}) }); return [q.status, q]; };
  try { x = await open({ at: "/gloopy/schedule", wait: false, ...o, answer: (k, b, u) => (u.pathname.endsWith("/schedules") ? go(k, b) : undefined) }); await x.p.waitForSelector("#mtsNew"); await x.p.waitForFunction(() => !document.querySelector(".mts-wait")); await f(r, x.p, async () => (await r.json("projects/" + G + "/schedules")).schedules); assert.deepEqual(x.errors, []); } finally { if (x) await x.end(); r.stop && r.stop(); }
}

test("SP5 a Mate's one time that is more than a year away is refused in plain words", () => mateReal(async (r, p, list) => {
  await p.click("#mtsNew"); await p.fill("#glsTask", "Do it."); await p.selectOption("#glsEvery", "once"); await p.fill("#glsAt", new Date().getFullYear() + 2 + "-02-01T09:00"); await create(p); assert.equal(await said(p), "At most a year from now"); assert.equal((await list()).length, 0);
}));

test("SP6 with a browser in another language, an alert's day is said in the page's own words, as every other date on it", async () => {
  const w = (id, o) => ({ id, at: Date.now() - 864e5, until: Date.now() + 30 * 864e5, again: true, kind: "page", url: "https://shop.example.com/a", name: "Jacket", when: "It’s back in stock", words: "When it’s back in stock", on: ["changed"], minutes: 15, chat: "gloopy-main", task: "", ...o });
  const x = await open({ at: "/gloopy/schedule", wait: false, answer: (k, b, u) => (/watches$/.test(u.pathname) ? { ok: true, apps: {}, connectors: [], watches: [w("w1", { ended: "found", found: new Date(2026, 9, 20, 12).getTime() })] } : /schedules$/.test(u.pathname) ? { ok: true, schedules: [], log: [] } : undefined) }), { p } = x;
  try { const c = await p.context().newCDPSession(p); await c.send("Emulation.setLocaleOverride", { locale: "de-DE" }); await p.reload(); await p.waitForSelector("#mtsNew"); await p.click('[data-mts-top="alerts"]'); await p.waitForSelector('[data-id="w1"]'); assert.match(await p.innerText('[data-id="w1"]'), /It happened on October 20(, 2026)?, so it stopped\./); } finally { await x.end(); }
});

test("SP7 what became of a run reads and looks the same in Coder's Schedule and the Mates': Failed in bold red, Needs your answer, Done; an alert's run too", async () => {
  const day = 864e5, now = Date.now(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone, iso = (t) => new Date(t).toISOString();
  const got = (p) => p.$$eval(".mts-rec button", (l) => l.map((b) => { const e = b.querySelector(":scope > small, :scope > em"), c = getComputedStyle(e); return [e.textContent, c.color, c.fontWeight, c.fontSize]; }));
  const c = await open({ at: "/schedule", wait: false, answer: (k, b, u) => (/coder\/schedules$/.test(u.pathname) ? { ok: true, cloud: true, trigger_max: 50, alerts_ready: true, alert_connectors: [], crons: [], wake: null, triggers: [{ view: "task", id: "t", name: "Daily", prompt: "Look.", cron_expression: "59 23 * * *", timezone: zone, has_schedule: true, enabled: true, effort: "low", connectors: "all", created_at: iso(now - 9 * day), next_run_at: iso(new Date().setHours(23, 59, 0, 0)), hooks: [], runs: [{ at: now - day, result: "failed" }, { at: now - 2 * day, needs: true }, { at: now - 3 * day, result: "done" }] }], alerts: [{ id: "a", name: "PRs", instructions: "Read it.", connectors: ["github"], minutes: 15, effort: "low", mode: "auto", notifyOn: true, notify: "", enabled: true, words: "A pull request is opened", source: "github", repos: [], instant: true, at: now - 9 * day, runs: [{ at: now - day, state: "failed" }, { at: now - 2 * day, state: "waiting" }, { at: now - 3 * day, state: "done" }] }] } : undefined) });
  const m = await open({ at: "/gloopy/schedule", wait: false, answer: (k, b, u) => (/schedules$/.test(u.pathname) ? { ok: true, schedules: [{ id: "t", name: "Daily", task: "Look.", since: 1, tz: zone, every: "day", time: "23:59", next: new Date().setHours(23, 59, 0, 0), chat: "gloopy-main" }], log: [["succeeded", 3], ["waiting", 2], ["failed", 1]].map(([outcome, n]) => ({ id: "t", name: "Daily", at: now - n * day, outcome, chat: "gloopy-main" })) } : /watches$/.test(u.pathname) ? { ok: true, watches: [], apps: {}, connectors: [] } : undefined) });
  try {
    await ready(c.p); await c.p.click('.mts-it[data-id="t"]'); const task = await got(c.p); await c.p.click(".mts-open .gls-x"); await c.p.click('[data-mts-top="alerts"]'); await c.p.click('li[data-id="a"] [data-open]'); const alert = await got(c.p);
    await m.p.waitForSelector('.mts-it[data-id="t"]'); await m.p.click('.mts-it[data-id="t"]'); const mate = await got(m.p); assert.deepEqual(task.map((r) => r[0]), ["Failed", "Needs your answer", "Done"]); assert.deepEqual(alert, task); assert.deepEqual(mate, task);
  } finally { await c.end(); await m.end(); }
});

test("SP8 the guide says of an alert's More options what is in them: Stop after, and Keep going after the first time", async () => {
  const x = await open({ at: "/gloopy/schedule", wait: false, answer: (k, b, u) => (/watches$/.test(u.pathname) ? { ok: true, watches: [], apps: {}, connectors: [] } : /schedules$/.test(u.pathname) ? { ok: true, schedules: [], log: [] } : undefined) }), { p } = x;
  try {
    await p.waitForSelector("#mtsNew"); await p.click('[data-mts-top="alerts"]'); await p.click("#mtsNew"); await p.click(".mts-more"); assert.deepEqual(await p.$$eval("#mtsMore :is(select, input)", (l) => l.map((e) => e.id)), ["glwStop", "glwAgain"]);
    const guide = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8"), said = /<b>More options<\/b> has ([^.]+)\./.exec(guide)[1]; assert.equal(said, "when it stops, and whether it goes on after the first time");
  } finally { await x.end(); }
});

test("SP9 a switch that failed in an opened task says so there, and once: the page behind it, seen again when the window is closed, says nothing; pressed in the list, the list says it", async () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone; let fail = true;
  const x = await open({ at: "/gloopy/schedule", wait: false, phone: true, answer: (k, b, u) => { if (/watches$/.test(u.pathname)) return { ok: true, watches: [], apps: {}, connectors: [] }; if (!/schedules$/.test(u.pathname)) return undefined; if (b && Object.keys(b).length && fail) return [500, { error: "It could not be kept." }]; return { ok: true, schedules: [{ id: "t", name: "Daily", task: "Look.", since: 1, tz: zone, every: "day", time: "23:59", next: new Date().setHours(23, 59, 0, 0), chat: "gloopy-main" }], log: [] }; } }), { p } = x, page = () => p.$$eval(".mts-body .gls-err", (l) => l.map((e) => e.textContent));
  try {
    await p.waitForSelector('li[data-id="t"]'); await p.click('li[data-id="t"] [data-open]'); await p.click(".mts-open .mts-sw"); await p.waitForFunction(() => (document.querySelector(".mts-open .gls-err") || {}).textContent === "It could not be kept."); assert.deepEqual(await page(), []); await p.click(".mts-open .gls-x"); assert.deepEqual(await page(), []);
    await p.click('li[data-id="t"] .mts-sw'); await p.waitForSelector(".mts-body .gls-err"); assert.deepEqual(await page(), ["It could not be kept."]); assert.equal(await p.getAttribute('li[data-id="t"] .mts-sw', "aria-busy"), null);
  } finally { await x.end(); }
});

test("SP10 without a connection the Mates' Schedule says so of Mate, not of the one whose chat was open before it", async () => {
  let off = false; const x = await open({ at: "/gloopy", wait: false, answer: (k, b, u) => (/(watches|schedules)$/.test(u.pathname) ? (off ? "offline" : { ok: true, schedules: [], log: [], watches: [], apps: {}, connectors: [] }) : undefined) }), { p } = x;
  try {
    await p.waitForSelector(".gls-me b, .gls-head b, .gls-chip b"); const open1 = await p.evaluate(() => (document.querySelector(".gls-me b") || document.querySelector(".gls-chip b") || document.querySelector(".gls-head b")).textContent); assert.notEqual(open1, "Mate");
    await p.click('[aria-label="Schedule"], #cdSideSchedule, button:has-text("Schedule")'); await p.waitForSelector("#mtsNew"); await p.click("#mtsNew"); await p.fill("#glsTask", "Do it."); off = true; await create(p); assert.equal(await said(p), "Mate could not be reached. Check your connection.");
  } finally { await x.end(); }
});

test("SP11 a Mate's run that the person stopped says Cancelled, in gray, with why; one that failed by itself stays a red Failed", async () => {
  const day = 864e5, now = Date.now(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone, log = [["It ran out of time.", 2], ["You stopped it.", 1]].map(([why, n]) => ({ id: "t", name: "Daily", at: now - n * day, outcome: "failed", why, chat: "gloopy-main" }));
  const x = await open({ at: "/gloopy/schedule", wait: false, answer: (k, b, u) => (/schedules$/.test(u.pathname) ? { ok: true, schedules: [{ id: "t", name: "Daily", task: "Look.", since: 1, tz: zone, every: "day", time: "23:59", next: new Date().setHours(23, 59, 0, 0), chat: "gloopy-main" }], log } : /watches$/.test(u.pathname) ? { ok: true, watches: [], apps: {}, connectors: [] } : undefined) }), { p } = x;
  try {
    await p.waitForSelector('.mts-it[data-id="t"]'); await p.click('.mts-it[data-id="t"]'); assert.deepEqual(await p.$$eval(".mts-rec button", (l) => l.map((b) => [b.querySelector(":scope > small, :scope > em").textContent, !!b.querySelector(":scope > .mts-fail"), b.querySelector("span em").textContent])), [["Cancelled", false, "You stopped it."], ["Failed", true, "It ran out of time."]]);
  } finally { await x.end(); }
});

test("SP12 the card that asks for a schedule says when it runs in the same words in Coder and with a Mate, from what each one's agent really sends; the Mate's lines after it too", async () => {
  const { openChat } = await import("./fixtures/phone-chat.mjs"), { chatOf, T } = await import("./fixtures/ask-cards.mjs"), { chromium } = await import("./phone-site.mjs"), S = await import("../container/gloopy-schedule.mjs"), { SCHED_TASK_ASK_WHAT } = await import("../container/coder-schedtasks.mjs");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, far = zone === "Asia/Tokyo" ? "Europe/Paris" : "Asia/Tokyo", b = await chromium.launch(), PC = { width: 1000, height: 700, touch: false, ua: undefined };
  const step = (o) => { const s = S.checkSchedule({ name: "News 08:00", task: "Tell me the news.", time_zone: zone, ...o }, Date.now()); return ["Run “" + s.name + "” " + S.whenWords(s), S.whenLocal(S.nextRun(s, Date.now()), s.tz)]; };
  const mate = async (o, then = []) => { const [w, first] = step(o), e = { type: "approval", id: "a1", at: T + 3000, url: "", site: "", kind: "schedule", step: w, why: "Each run is a message for Mate, so it uses Grok. First run: " + first + ".", detail: "Tell me the news." }, c0 = chatOf("mate", "I can do that.", e), c = await openChat(b, "mate", [...c0.events, ...then.map((t) => t(w))], { ...(then.length ? {} : c0.o), site: PC }); const t = then.length ? await c.p.innerText(c.A + ".cd-thread") : [await c.p.innerText(c.A + ".gf-askc-q"), await c.p.innerText(c.A + ".gf-askc")]; await c.end(); return t; };
  const coder = async (cronExpression) => { const a = { taskId: "News 08:00", prompt: "Tell me the news.", cronExpression }, c0 = chatOf("coder", "I can do that.", { type: "permission", pid: "p1", at: T + 3000, tool: "create_scheduled_task", what: SCHED_TASK_ASK_WHAT.create_scheduled_task(a), full: a.prompt, schedMode: "default" }), c = await openChat(b, "coder", c0.events, { ...c0.o, site: PC }); const t = [await c.p.innerText(c.A + ".gf-askc-q"), await c.p.innerText(c.A + ".gf-askc")]; await c.end(); return t; };
  try {
    for (const [cron, o, says] of [["0 8 * * *", { every: "day", time: "08:00" }, "every day at 8:00 AM"], ["30 18 * * 1,4", { every: "week", days: ["mon", "thu"], time: "18:30" }, "every Monday and Thursday at 6:30 PM"], ["0 9 2 * *", { every: "month", day: 2, time: "09:00" }, "on the 2nd of every month at 9:00 AM"], ["0 */3 * * *", { every: "hours", hours: 3 }, "every 3 hours"]]) {
      const c = await coder(cron), m = await mate(o), want = "Run “News 08:00” " + says + "?"; assert.equal(c[0], want); assert.equal(m[0], want); assert.doesNotMatch(c[1], /Custom|\* \*/); assert.match(m[1], /First run: \w{3}, \w{3} \d+, \d{1,2}:\d\d [AP]M\./);
    }
    assert.match((await mate({ every: "day", time: "08:00", time_zone: far }))[0], / every day at 8:00 AM \((?:Tokyo|Paris) time\)\?$/);
    const after = await mate({ every: "day", time: "08:00" }, [(w) => ({ type: "user", at: T + 4000, text: "Allowed: " + w }), () => ({ type: "done", at: T + 5000, text: "Done." })]); assert.match(after, /Run “News 08:00” every day at 8:00 AM/); assert.doesNotMatch(after, /at 08:00|\(UTC\)/);
  } finally { await b.close(); }
});

test("SP13 a Mate's offer to do something regularly says its hour as the browser's clock does: 9 AM, or 9:00 where a day has 24 hours", async () => {
  const { openChat } = await import("./fixtures/phone-chat.mjs"), { T } = await import("./fixtures/ask-cards.mjs"), { chromium } = await import("./phone-site.mjs"), b = await chromium.launch(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ev = [{ type: "user", text: "Find flights", at: T }, { type: "routine", at: T + 1000, id: "rabcdefghij", name: "Prices", task: "Look up prices.", when: "every Monday at 09:00 (" + zone + ")" }, { type: "done", text: "It is $183.", at: T + 2000 }];
  try { for (const [locale, says] of [["en-US", /^Do this every Monday at 9\sAM\?$/], ["de-DE", /^Do this every Monday at 0?9:00\?$/], ["en-GB", /^Do this every Monday at 0?9:00\?$/]]) { const c = await openChat({ newContext: (o) => b.newContext({ ...o, locale }) }, "mate", ev, { site: { width: 1000, height: 700, touch: false, ua: undefined } }); assert.match(await c.p.innerText(".mg-routine .cd-secret-t"), says, locale); await c.end(); } } finally { await b.close(); }
});

test("SP14 what is scheduled, as a card in the chat, has its times as the Schedule page does, in Coder and with a Mate: no seconds, one clock, a zone only when it is another one; a run that was stopped says Cancelled", async () => {
  const { openChat } = await import("./fixtures/phone-chat.mjs"), { chatOf, T } = await import("./fixtures/ask-cards.mjs"), { chromium } = await import("./phone-site.mjs"), { cronJob, cronWords } = await import("../container/coder-schedule.mjs"), S = await import("../container/gloopy-schedule.mjs");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, far = zone === "Asia/Tokyo" ? "Europe/Paris" : "Asia/Tokyo", now = Date.now(), nine = new Date(new Date().setHours(33, 30, 0, 0)).getTime(), b = await chromium.launch(), site = { width: 1000, height: 800, touch: false, ua: undefined };
  const cron = (id, tz) => ({ ...cronJob({ id, cron: "30 9 * * *", tz, prompt: "Look.", recurring: true, durable: true, next: nine, fire: nine }, now), next: "2027-01-02 09:30 " + tz }); assert.match(cronWords("30 9 * * *", zone), /^every day at 09:30 \S/);
  const spec = S.checkSchedule({ name: "Check 08:00", task: "Look.", every: "day", time: "09:30", time_zone: zone }, now), item = { ...S.shownSchedule({ ...spec, id: "s1", next: nine }) }, log = [{ id: "s1", name: "Check 08:00", at: now - 864e5, outcome: "failed", why: "You stopped it." }, { id: "s1", name: "Check 08:00", at: now - 2 * 864e5, outcome: "failed", why: "It ran out of time." }];
  const read = async (who, e, sel) => { const c0 = chatOf(who, "Here.", { ...e, at: T + 3000 }), c = await openChat(b, who, c0.events, { site, project: who === "mate" ? {} : c0.o.project, api: (k) => (who === "mate" && /^GET .*\/schedules$/.test(k) ? { ok: true, schedules: [item], log } : undefined) }); const t = (await c.p.innerText(c.A + sel)).replace(/\s+/g, " "); await c.end(); return t; };
  try {
    const c = await read("coder", { type: "note", text: "Scheduled tasks", cronView: { crons: [cron("aaaaaaaa", zone), cron("bbbbbbbb", far)], wake: { at: nine, reason: "the build" } } }, ".cd-cron"), day = "\\w{3}, \\w{3} \\d{1,2}, 9:30 AM";
    assert.match(c, new RegExp("every day at 9:30 AM Also after a restart · next " + day + " Look\\.")); assert.match(c, /every day at 9:30 AM \((?:Tokyo|Paris) time\) /); assert.match(c, new RegExp("Loop Next " + day + " the build")); assert.doesNotMatch(c, /09:30|:00 AM|\//);
    const m = await read("mate", { type: "schedules", items: [item], log }, ".cd-scheds"); assert.match(m, /Check 08:00 every day at 9:30 AM · Next: \w{3}, \w{3} \d{1,2}, 9:30 AM Look\./); assert.match(m, /· Cancelled: you stopped it\./); assert.match(m, /· Failed: It ran out of time\./);
  } finally { await b.close(); }
});
