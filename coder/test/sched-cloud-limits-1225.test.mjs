// CLOUD SCHEDULED TASKS AT THEIR LIMITS (2026-12-25): how many, how long a prompt, how often; and what the person changes on the
// Schedule page while a run is being started is never undone by it. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { say, put, sleep, bucketOf } from "./fixtures/cloud-rig.mjs";
import { checkTrigger, nextCron } from "../container/coder-schedule.mjs";
import { readTriggers, writeTriggers, readCrons, writeCrons } from "../src/coder-schedules.mjs";

const going = async (f) => { const r = await ghRig(); r.answer = () => say("Hi."); try { await f(r, r.g); } finally { r.stop(); } };
const KEY = "coder/u1/triggers.json", list = (r) => r.bucket.read(KEY).items;
const sched = (r, body, user) => r.json("schedules", { method: "POST", body, user });
const make = async (r, more = {}) => { const x = await sched(r, { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *", ...more } }); assert.equal(x.status, 200, JSON.stringify(x)); return list(r).find((y) => y.id === x.created); };

test("fifty tasks and not one more, a copy neither; a prompt of 4,000 characters, a longer one refused and never cut; once an hour at most", () => going(async (r) => {
  const say400 = async (more, re) => { const x = await sched(r, { create: { name: "x", prompt: "y", cron_expression: "0 9 * * *", ...more } }); assert.equal(x.status, 400, JSON.stringify(more)); assert.match(x.error, re); };
  await say400({ prompt: "p".repeat(4001) }, /4,001 characters, over the 4,000/); await say400({ prompt: "" }, /prompt/); await say400({ name: "  " }, /name/); await say400({ cron_expression: "* * * * *" }, /once every hour/); await say400({ cron_expression: "*/59 * * * *" }, /once every hour/); await say400({ cron_expression: "61 9 * * *" }, /./); await say400({ cron_expression: "0 9 31 2 *" }, /never matches/); await say400({ repo: "no slash" }, /owner\/name/);
  assert.equal((await make(r, { prompt: "p".repeat(4000), name: "🚀 مهمة" })).prompt.length, 4000); await make(r, { cron_expression: "30 * * * *" });
  assert.equal((await sched(r, { trigger: list(r)[0].id, update: { prompt: "q".repeat(4001) } })).status, 400); assert.equal(list(r)[0].prompt, "p".repeat(4000));
  while (list(r).length < 50) await make(r); assert.equal((await sched(r, { create: { name: "x", prompt: "y", cron_expression: "0 9 * * *" } })).status, 409); assert.equal((await sched(r, { trigger: list(r)[0].id, duplicate: true })).status, 409); assert.equal(list(r).length, 50);
}));

test("while a run is being started: a task made, one edited, one deleted and the running one turned off all stay so, and the run is in its history", () => going(async (r) => {
  const a = await make(r, { repo: REPO }), b = await make(r, { name: "Edited" }), c = await make(r, { name: "Deleted" });
  // (Its chat is being made: GitHub takes its time.)
  const f0 = r.deps.fetchFn; let slow = true, asked = 0; r.deps.fetchFn = async (u, o) => { if (slow && String(u).startsWith("https://api.github.com")) { asked++; await sleep(500); } return f0(u, o); };
  const run = sched(r, { trigger: a.id, run: true }); while (!asked) await sleep(5); slow = false;
  const d = await make(r, { name: "Made meanwhile" }); assert.equal((await sched(r, { trigger: b.id, update: { name: "Edited now" } })).status, 200); assert.equal((await sched(r, { trigger: c.id, remove: true })).status, 200); assert.equal((await sched(r, { trigger: a.id, enabled: false })).status, 200);
  assert.equal((await run).status, 200); const now = list(r); assert.deepEqual(now.map((x) => x.name), ["Daily", "Edited now", "Made meanwhile"]); assert.equal(now[2].id, d.id);
  assert.equal(now[0].enabled, false); assert.equal(now[0].runs.length, 1); assert.equal(now[0].runs[0].result, "started");
}));

test("two tasks made at the same moment are both kept; what two writers changed is put together, a time given meanwhile wins", async () => {
  await going(async (r) => { await make(r); await Promise.all([make(r, { name: "One" }), make(r, { name: "Two" }), make(r, { name: "Three" })]); assert.deepEqual(list(r).map((x) => x.name).sort(), ["Daily", "One", "Three", "Two"]); });
  const bucket = bucketOf(), at = Date.now(), it = (id, more) => ({ id: "trig_" + id.repeat(12), name: id, prompt: "p", cron: "0 9 * * *", tz: "UTC", enabled: true, next: at + 1000, at, runs: [], hooks: [], ...more });
  await writeTriggers(bucket, "u1", "e", { items: [it("a"), it("b")] }); const x = await readTriggers(bucket, "u1"), y = await readTriggers(bucket, "u1"); assert.equal(x.items.length, 2);
  x.items[0].runs.push({ at, result: "started", via: "run", chat: "c1" }); x.items[0].next = at + 9000; y.items[0].next = at + 5000; y.items[0].runs.push({ at: at + 1, result: "started", via: "run", chat: "c2" });
  await writeTriggers(bucket, "u1", "e", y); await writeTriggers(bucket, "u1", "e", x); await writeTriggers(bucket, "u1", "e", x);
  const now = await readTriggers(bucket, "u1"); assert.equal(now.items[0].next, at + 5000); assert.deepEqual(now.items[0].runs.map((z) => z.chat), ["c2", "c1"], "each run once"); assert.equal(bucket.read("coder/trigger-due/u1.json").next, at + 1000);
});

test("a chat's own prompt stopped on the page while its run starts stays stopped, and one that went on is not run twice", async () => {
  const bucket = bucketOf(), at = Date.now(), cron = (id) => ({ id, cron: "0 9 * * *", prompt: "p", recurring: true, tz: "UTC", at, next: at + 1000 });
  await put({ bucket }, "coder/u1/c1/crons.json", { items: [cron("aaaaaaaa"), cron("bbbbbbbb")], wake: { prompt: "go on", reason: "r", at: at + 100000 }, hour: "", runs: 0 });
  const run = await readCrons(bucket, "u1", "c1"); assert.equal(run.items.length, 2); run.items[0].next = at + 86400000; run.runs = 1; run.hour = "h";
  const page = await readCrons(bucket, "u1", "c1"); page.items = page.items.filter((x) => x.id !== "bbbbbbbb"); page.wake = null; await writeCrons(bucket, "u1", "e", "c1", page);
  await writeCrons(bucket, "u1", "e", "c1", run); const now = await readCrons(bucket, "u1", "c1"); assert.deepEqual(now.items.map((x) => [x.id, x.next]), [["aaaaaaaa", at + 86400000]]); assert.equal(now.wake, null); assert.equal(now.runs, 1);
  // Stopped altogether: nothing comes back.
  const late = await readCrons(bucket, "u1", "c1"), stop = await readCrons(bucket, "u1", "c1"); stop.items = []; await writeCrons(bucket, "u1", "e", "c1", stop); late.runs = 2; await writeCrons(bucket, "u1", "e", "c1", late); assert.equal((await readCrons(bucket, "u1", "c1")).items.length, 0); assert.equal(bucket.read("coder/cron-due/u1/c1.json"), null);
});

test("any schedule is checked at once, late in the day and in any zone: \"* * * * *\" held the server for half a minute", () => {
  const now = Date.UTC(2026, 11, 25, 23, 40), at = performance.now();
  for (const c of ["* * * * *", "*/7 * * * *", "30 * * * *", "0,30 */3 * * 1-5"]) for (const timezone of ["UTC", "America/New_York", "Australia/Lord_Howe"]) try { checkTrigger({ name: "x", prompt: "p", cron_expression: c, timezone }, now); } catch (e) { assert.match(e.message, /once every hour/); }
  assert.ok(performance.now() - at < 5000, "took " + (performance.now() - at) + " ms");
  // The next time is the same as when every minute of the day was reckoned, also around a clock change.
  for (const [zone, from] of [["America/New_York", Date.UTC(2026, 2, 8, 0)], ["America/New_York", Date.UTC(2026, 10, 1, 7)], ["Australia/Lord_Howe", Date.UTC(2026, 3, 5, 0)], ["Asia/Kolkata", Date.UTC(2026, 5, 1)]]) for (let h = 0; h < 30; h++) { const t = from + h * 3600_000 + 17_000, n = nextCron("* * * * *", t, zone); assert.equal(n, Math.floor(t / 60000) * 60000 + 60000, zone + " " + new Date(t).toISOString()); }
});
