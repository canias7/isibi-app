// A MATE'S SCHEDULE THAT WAITED FOR THE PLAN'S LIMIT, THEN WAS PAUSED OR GIVEN A NEW TIME (2027-01-01; src/gloopy-schedules.mjs): that wait is over.
// It was kept with the schedule, so the next time the plan was used up nothing was said in the chat. No AI call, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSchedule } from "../container/gloopy-schedule.mjs";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { readSchedules, writeSchedules, changeSchedules, addSchedule, setPaused, pauseAll, editSchedule, runGloopySchedules, GLOOPY_CHAT } from "../src/gloopy-schedules.mjs";

const NOW = Date.UTC(2027, 0, 1, 8), MIN = 60_000, DAY = 24 * 60 * MIN;
const daily = (time) => checkSchedule({ name: "News", task: "Read the news", every: "day", time, time_zone: "UTC" }, NOW);

for (const [how, change] of [
  ["its own switch", (d, id, now) => { setPaused(d, id, true, now); setPaused(d, id, false, now); }],
  ["/pause and /resume", (d, id, now) => { pauseAll(d, true, now); pauseAll(d, false, now); }],
  ["a new time", (d, id, now) => { editSchedule(d, id, { spec: daily("10:00") }, now); }],
]) test("a wait for the plan that ended with " + how + ": the next one is said again", async () => {
  const b = bucketOf(), env = { CODER_BUCKET: b }, notes = async () => ((await b.get("coder/u1/" + GLOOPY_CHAT + "/events.json").then((o) => o && o.text()).then((t) => JSON.parse(t || "[]")))).filter((e) => /^Paused “News”/.test(e.text || "")).length;
  await b.put("coder/u1/" + GLOOPY_CHAT + "/meta.json", JSON.stringify({ id: GLOOPY_CHAT, kind: "gloopy", status: "idle" }));
  const d = await readSchedules(b, "u1"), it = addSchedule(d, daily("09:00"), NOW); await writeSchedules(b, "u1", "u1@x.y", d);
  const deps = { coder: async (q) => (q.method === "POST" ? Response.json({ error: "You used all of your plan." }, { status: 402 }) : Response.json({ ok: true })) };
  const next = async () => (await readSchedules(b, "u1")).items[0].next, tick = (t) => runGloopySchedules(env, deps, t, { only: () => true, once: true });
  const at = await next(); for (let i = 0; i < 5; i++) await tick(at + i * MIN);
  assert.equal(await notes(), 1);
  await changeSchedules(b, "u1", "u1@x.y", (x) => { change(x, it.id, at + 20 * MIN); });
  const later = await next(); assert.ok(later > at + 20 * MIN && later <= at + DAY);
  for (let i = 0; i < 5; i++) await tick(later + i * MIN);
  assert.equal(await notes(), 2);
});
