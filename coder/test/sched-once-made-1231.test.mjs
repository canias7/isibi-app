// A CLOUD TASK FOR ONE TIME, MADE ON THE SCHEDULE PAGE (2026-12-31; container/coder-schedule.mjs checkTrigger): New, How often: Once, a day and a time,
// Create was refused every time ("body: give cron_expression or run_once_at (or delay_minutes), not both"): the page says "no cron" as null beside the
// time. The real page against the real server code. No AI call, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { alertsRig, LIN } from "./fixtures/alerts-rig.mjs";
import { checkTrigger } from "../container/coder-schedule.mjs";
test.after(done);
const NOW = Date.UTC(2026, 11, 31, 8), AT = "2027-01-02T09:30:00.000Z", task = (o, old) => checkTrigger({ ...(old ? {} : { name: "A", prompt: "Do it." }), ...o }, NOW, undefined, old || null);

test("OM1 null beside the one time is no cron; both, and a broken cron, are refused as before", () => {
  const once = task({ cron_expression: null, run_once_at: AT }); assert.deepEqual([once.once, once.cron || ""], [Date.parse(AT), ""]); assert.ok(task({ cron_expression: null, delay_minutes: 90 }).once > NOW);
  assert.throws(() => task({ cron_expression: "0 9 * * *", run_once_at: AT }), /not both/); assert.throws(() => task({ cron_expression: "", run_once_at: AT }), /not both/); assert.throws(() => task({}), /cron_expression/);
  const daily = task({ cron_expression: "0 9 * * *" }); assert.equal(task({ cron_expression: null, run_once_at: AT }, daily).once, Date.parse(AT)); assert.equal(task({ cron_expression: null }, daily).noSchedule, true); assert.equal(task({ cron_expression: "5 9 * * *" }, once).cron, "5 9 * * *");
});

for (const phone of [false, true]) test("OM2 made on the page, " + (phone ? "on a phone" : "on the site") + ": Once, then another time, then every day, then once again", async () => {
  const r = await alertsRig(); let x = null; try {
    await r.apps([LIN()]); x = await open({ phone, at: "/schedule", wait: false, answer: (k, b, u) => (/^\/api\/coder\/(schedules|connectors|github)/.test(u.pathname) ? (async () => { const [m] = k.split(" "), q = await r.json(u.pathname.slice(11) + u.search, { method: m, ...(m === "POST" ? { body: b } : {}) }); return [q.status, q]; })() : undefined) });
    const { p } = x; await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait"));
    const y = new Date().getFullYear() + 1, at = (h) => y + "-03-05T" + h, one = async () => (await r.sched()).triggers[0], save = async () => { await p.click('.mts-form [type="submit"]'); await p.waitForFunction(() => !document.querySelector(".mts-form") || (document.querySelector(".mts-form .gls-err") || {}).textContent); assert.equal(await p.locator(".mts-form .gls-err").count() ? await p.innerText(".mts-form .gls-err") : "", ""); return one(); };
    await p.click("#mtsNew"); await p.fill("#cdsName", "Tax papers"); await p.fill("#cdsWords", "Collect the papers."); await p.selectOption("#cdsOften", "once"); await p.fill("#cdsAt", at("09:30"));
    let t = await save(); assert.deepEqual([t.name, t.cron_expression, Date.parse(t.run_once_at), t.enabled], ["Tax papers", null, new Date(at("09:30")).getTime(), true]);
    const change = async (f) => { await p.locator('[data-id="' + t.id + '"]:not(li), li[data-id="' + t.id + '"] [data-open]').first().click(); await p.click("[data-edit]"); await p.waitForSelector(".mts-form"); await f(); return save(); };
    t = await change(() => p.fill("#cdsAt", at("18:00"))); assert.equal(Date.parse(t.run_once_at), new Date(at("18:00")).getTime());
    t = await change(() => p.selectOption("#cdsOften", "daily")); assert.deepEqual([t.run_once_at, t.cron_expression], [null, "0 9 * * *"]);
    t = await change(async () => { await p.selectOption("#cdsOften", "once"); await p.fill("#cdsAt", at("07:15")); }); assert.deepEqual([t.cron_expression, Date.parse(t.run_once_at)], [null, new Date(at("07:15")).getTime()]);
  } finally { if (x) await x.end(); r.stop(); }
});
