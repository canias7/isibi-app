// A COPY OF A ONE-TIME TASK THAT HAS RUN, GIVEN A NEW TIME (2026-12-31; container/coder-schedule.mjs checkTrigger): Duplicate, Change, another day,
// Save said "Saved", but the copy stayed off and never ran. The task it was copied from is turned on by a new time. No AI call, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { alertsRig } from "./fixtures/alerts-rig.mjs";

test("CO1 the copy runs at its new time, as the one it is a copy of would; one the person turned off stays off", async () => {
  const r = await alertsRig(); try {
    const H = 3600e3, iso = (h) => new Date(Math.floor(Date.now() / 60000) * 60000 + h * H).toISOString(), get = async (id) => (await r.sched()).triggers.find((t) => t.id === id);
    const make = async (h) => (await r.sched({ create: { name: "Papers", prompt: "Collect them.", timezone: "UTC", cron_expression: null, run_once_at: iso(h), connectors: "all" } })).created, a = await make(5);
    const k = r.keys("").find((q) => /triggers\.json$/.test(q)), v = r.bucket.read(k); for (const t of v.items) Object.assign(t, { once: Date.parse(iso(-24)), next: null, enabled: false, ended: "run_once_fired", at: Date.parse(iso(-48)), runs: [{ at: Date.parse(iso(-24)), result: "started", chat: "c-old", via: "schedule" }] }); await r.bucket.put(k, JSON.stringify(v));
    const b = (await r.sched({ trigger: a, duplicate: true })).created; let t = await get(b); assert.deepEqual([t.enabled, t.next_run_at, t.runs.length], [false, null, 0]);
    assert.equal((await r.sched({ trigger: b, update: { prompt: "Other words." } })).status, 200); assert.equal((await get(b)).enabled, false, "words alone don't");
    for (const id of [b, a]) { const e = await r.sched({ trigger: id, update: { run_once_at: iso(30) } }); assert.equal(e.status, 200, e.error); t = await get(id); assert.deepEqual([t.enabled, t.next_run_at], [true, iso(30)]); }
    const c = await make(6); await r.sched({ trigger: c, enabled: false }); await r.sched({ trigger: c, update: { run_once_at: iso(31) } }); assert.equal((await get(c)).enabled, false);
  } finally { r.stop(); }
});
