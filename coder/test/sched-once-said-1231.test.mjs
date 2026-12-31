// A TASK MEANT TO RUN ONCE THAT DID NOT (2026-12-31; public/coder-schedule.js): its chat couldn't be opened, its folder was gone, or the computer was off for
// more than a week. The opened task said "Done: it ran once" over a run marked Failed or Skipped. In a real browser against made-up answers; no network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { desk, done as deskDone } from "./fixtures/desk-schedule.mjs";
test.after(done); test.after(deskDone);
const H = 36e5, now = Date.now(), at = now - 2 * H, iso = (t) => new Date(t).toISOString();
const T = (id, runs) => ({ view: "task", id, name: id, prompt: "Do it", cron_expression: null, run_once_at: iso(at), timezone: "UTC", schedule: "", has_schedule: true, repo: null, enabled: false, ended_reason: "run_once_fired", model: null, effort: "low", connectors: "all", created_at: iso(now - 48 * H), next_run_at: null, last_run: null, hooks: [], runs, run_counts: { total: runs.length } });
const said = async (p) => ({ top: await p.innerText(".mts-open .cds-next"), how: await p.$$eval(".mts-rec button:not([data-all])", (l) => l.map((e) => e.querySelector("small, .mts-fail").textContent)) });

test("OS1 in the cloud: Failed or Skipped, and not done; one that ran is, also when Run now failed later", async () => {
  const ran = { at, result: "started", via: "schedule", chat: "c1" }, tasks = [T("Bad", [{ at, result: "failed", via: "schedule", why: "the chat could not be opened" }]), T("Not", [{ at, result: "skipped", via: "schedule", why: "The account was blocked" }]), T("Good", [ran]), T("Again", [{ at: at + H, result: "failed", via: "run", why: "no" }, ran])];
  const x = await open({ at: "/schedule", wait: false, answer: (k, b, u) => (/coder\/schedules$/.test(u.pathname) ? { ok: true, cloud: true, trigger_max: 50, triggers: tasks, alerts: [], alerts_ready: true, alert_connectors: [], devices: { count: 1 }, environments: [], crons: [], wake: null } : /\/schedules\/all$/.test(u.pathname) ? { ok: true, items: [] } : undefined) }), p = x.p;
  await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait"));
  for (const [id, top, how] of [["Bad", "", ["Failed"]], ["Not", "", ["Skipped"]], ["Good", "Done: it ran once", ["Done"]], ["Again", "Done: it ran once", ["Failed", "Done"]]]) {
    await p.fill("#cdsFind", id); await p.evaluate((n) => { const e = document.querySelector('[data-id="' + n + '"]'); (e.querySelector("[data-open]") || e).click(); }, id); await p.waitForSelector(".mts-open"); assert.deepEqual(await said(p), { top, how }, id); await p.click(".mts-open .gls-x");
  }
  await x.end();
});

test("OS2 on the computer: its folder is no longer trusted, and one left for more than a week", async () => {
  const x = await desk({ at: "" }), { sc, p } = x, start = Date.now(); let t = start; x.now = () => t;
  for (const [name, f] of [["Gone", "Projects/notes-app"], ["Old", "Documents/shop"], ["Fine", "Documents/shop"]]) assert.equal(sc.create({ name, prompt: "Do it.", folder: x.folder(f), schedule: { kind: "once", at: start + (name === "Old" ? H : 9 * 24 * H) } }).ok, true);
  x.trusted.delete(x.folder("Projects/notes-app")); t = start + 9 * 24 * H + 3 * 60_000; sc.tick({ wake: true }); assert.deepEqual(["gone", "old"].map((n) => sc.get(n).history[0].status), ["failed", "skipped"]); assert.notEqual(sc.get("fine").history[0].status, "failed");
  await p.click("#cdSideSchedule"); await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait"));
  for (const [id, top] of [["gone", ""], ["old", ""], ["fine", "Done: it ran once"]]) {
    if (!(await p.locator('[data-id="loc:' + id + '"]').count())) await p.fill("#cdsFind", id); if (await p.locator("#cdsDone").count() && !(await p.locator('[data-id="loc:' + id + '"]').count())) await p.click("#cdsDone");
    await p.evaluate((n) => { const e = document.querySelector('[data-id="loc:' + n + '"]'); (e.querySelector("[data-open]") || e).click(); }, id); await p.waitForSelector(".mts-open"); assert.equal((await said(p)).top, top, id); await p.click(".mts-open .gls-x");
  }
  await x.end();
});
