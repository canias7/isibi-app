// A RUN THAT WAITS, AND THE PERSON CHANGES ONLY THE TASK'S WORDS (2026-12-31; src/coder-schedules.mjs, src/gloopy-schedules.mjs): its time was worked
// out afresh from now, so the run that waited (for the plan's limit, a free computer, a Mate at work) was gone without a word, and one meant to run
// once could not be changed at all. A new time still starts from now. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig } from "./fixtures/github-stand-in.mjs";
import { say, put } from "./fixtures/cloud-rig.mjs";
import { addSchedule, editSchedule, setPaused } from "../src/gloopy-schedules.mjs";
import { checkSchedule } from "../container/gloopy-schedule.mjs";

const KEY = "coder/u1/triggers.json", MIN = 60_000;
const going = async (f) => { const r = await ghRig(); r.answer = () => say("Hi."); try { await f(r); } finally { r.stop(); } };
const ask = (r, body) => r.json("schedules", { method: "POST", body });
/** One made, and its time come `ago` minutes ago. */
async function waiting(r, more, ago = 5) {
  const x = await ask(r, { create: { name: "Report", prompt: "write the report", cron_expression: "0 9 * * *", ...more } }); assert.equal(x.status, 200, JSON.stringify(x));
  const t = r.bucket.read(KEY), it = t.items[0]; it.next = Math.floor(Date.now() / MIN) * MIN - ago * MIN; if (it.once) it.once = it.next;
  await put(r, KEY, t); return it;
}
const now0 = (r) => r.bucket.read(KEY).items[0];
const chats = (r) => r.keys("coder/u1/").filter((k) => /\/meta\.json$/.test(k)).length;

test("SE1 a cloud task that waits, renamed or given other words: it still runs now, once, with the new words", () => going(async (r) => {
  const it = await waiting(r, {});
  assert.equal((await ask(r, { trigger: it.id, update: { name: "Morning report", prompt: "write the short report" } })).status, 200);
  assert.equal(now0(r).next, it.next, "its time is as it was"); assert.equal(r.bucket.read("coder/trigger-due/u1.json").next, it.next);
  await r.tick(); await r.settle(); await r.tick(); await r.settle();
  assert.equal(chats(r), 1); assert.equal(now0(r).runs.length, 1); assert.match(JSON.stringify(r.seen), /write the short report/); assert.ok(now0(r).next > Date.now());
}));

test("SE2 one meant to run once, that waits: its words can be changed, and it runs once", () => going(async (r) => {
  const it = await waiting(r, { cron_expression: undefined, run_once_at: new Date(Date.now() + 60 * MIN).toISOString() });
  const x = await ask(r, { trigger: it.id, update: { prompt: "write the short report" } }); assert.equal(x.status, 200, JSON.stringify(x));
  assert.equal(now0(r).next, it.next);
  await r.tick(); await r.settle(); await r.tick(); await r.settle();
  assert.equal(chats(r), 1); assert.equal(now0(r).enabled, false);
}));

test("SE3 a new time counts from now, off is off, and On pressed when it is on already loses nothing", () => going(async (r) => {
  const it = await waiting(r, {});
  assert.equal((await ask(r, { trigger: it.id, enabled: true })).status, 200); assert.equal(now0(r).next, it.next, "on already: nothing changed");
  assert.equal((await ask(r, { trigger: it.id, update: { cron_expression: "30 10 * * *" } })).status, 200); assert.ok(now0(r).next > Date.now(), "another time");
  assert.equal((await ask(r, { trigger: it.id, enabled: false })).status, 200); assert.equal(now0(r).next, null);
  assert.equal((await ask(r, { trigger: it.id, update: { name: "Other" } })).status, 200); assert.equal(now0(r).next, null, "off stays off");
  assert.equal((await ask(r, { trigger: it.id, enabled: true })).status, 200); assert.ok(now0(r).next > Date.now());
}));

test("SE4 a Mate's task that waits: its words changed, it still runs; a new time counts from now; one time that waits can be changed too", () => {
  const at = Date.UTC(2026, 11, 31, 8, 30), due = at + 30 * MIN, d = { items: [], log: [] };
  const make = (o) => addSchedule(d, checkSchedule({ name: "Mail", task: "Read my mail", time_zone: "UTC", ...o }, at), at);
  const day = make({ every: "day", time: "09:00" }), once = make({ at: "2026-12-31 09:00" }), later = due + 10 * MIN;
  for (const x of [day, once]) { assert.equal(x.next, due); editSchedule(d, x.id, { name: "My mail", task: "Read my mail, shortly" }, later); assert.equal(x.next, due, "still waits its turn"); assert.equal(x.name, "My mail"); }
  editSchedule(d, day.id, { spec: checkSchedule({ name: "x", task: "y", time_zone: "UTC", every: "day", time: "08:00" }, later) }, later); assert.equal(day.next, Date.UTC(2027, 0, 1, 8));
  // Off, and its one time passed meanwhile: its words can be changed; turned on, it is over, as before.
  setPaused(d, once.id, true, later); editSchedule(d, once.id, { name: "Again" }, later); assert.equal(once.paused, true);
  assert.equal(setPaused(d, once.id, false, later).gone, true); assert.equal(d.log.at(-1).result, "skipped");
});
