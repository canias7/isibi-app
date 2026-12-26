// CLOUD SCHEDULED TASKS: times that do not exist, zones that are none, clock changes, a one-time task turned on after its time, and every
// parameter at its limits. No AI call, nothing runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { checkTrigger, checkCron, onceAt, nextCron, cronState, cronTool, cronLimits, cleanTrigger } from "../container/coder-schedule.mjs";
import { schedulesRoute, readTriggers } from "../src/coder-schedules.mjs";

const MIN = 60_000, DAY = 86_400_000, NOW = Date.UTC(2026, 11, 7, 10, 0);
const ok = { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *" };
const no = (more, re, now = NOW, old = null) => assert.throws(() => checkTrigger({ ...(old ? {} : ok), ...more }, now, cronLimits(), old), (e) => { assert.match(e.message, re, JSON.stringify(more)); return true; });
const yes = (more, now = NOW, old = null) => checkTrigger({ ...(old ? {} : ok), ...more }, now, cronLimits(), old);
const once = (t) => ({ cron_expression: undefined, run_once_at: t });
const route = async (env, body, now = NOW) => { const r = await schedulesRoute(new Request("https://x/api/coder/schedules", { method: "POST", body: JSON.stringify(body) }), env, "u1", "e", new URL("https://x/api/coder/schedules"), now); return { status: r.status, ...(await r.json()) }; };

test("HC1 a day or an hour that is not there is refused, not moved to another day", () => {
  for (const t of ["2027-02-31T09:00:00Z", "2027-04-31T09:00", "2027-02-29T09:00:00[Europe/Lisbon]", "2027-03-01T25:00:00Z", "2027-03-01T25:00", "2027-03-01T10:60[UTC]", "2027-13-01T10:00:00+02:00", "2027-00-10T10:00", "2027-03-01T10:00:61"]) no(once(t), /no such day or time/);
  assert.equal(yes(once("2028-02-29T09:00:00Z")).once, Date.UTC(2028, 1, 29, 9)); assert.equal(yes({ ...once("2027-06-01T09:00"), timezone: "America/New_York" }).once, Date.UTC(2027, 5, 1, 13));
});

test("HC2 a time zone that is none is refused, not taken as UTC", async () => {
  no({ timezone: "Mars/Olympus" }, /Mars\/Olympus” is not a time zone/); no({ time_zone: "EST5EDT4" }, /not a time zone/); no({ timezone: 5 }, /not a time zone/); no({ cron_expression: "CRON_TZ=Nowhere/X 0 9 * * *" }, /not a time zone/);
  assert.equal(yes({ timezone: "" }).tz, "UTC"); assert.equal(yes({ timezone: null }).tz, "UTC"); assert.equal(yes({ timezone: "Asia/Kolkata" }).tz, "Asia/Kolkata"); assert.equal(yes({ cron_expression: "CRON_TZ=Asia/Tokyo 5 9 * * *" }).tz, "Asia/Tokyo");
  assert.equal(checkTrigger({ name: "New" }, NOW, cronLimits(), { ...yes({ timezone: "Asia/Tokyo" }), id: "x" }).tz, "Asia/Tokyo", "kept by a change that names none");
  const env = { CODER_BUCKET: bucketOf() }; const r = await route(env, { create: { ...ok, timezone: "Nope" } }); assert.equal(r.status, 400); assert.match(r.error, /not a time zone/);
});

test("HC3 an hourly task is taken, and stays, in the days before the clocks change", () => {
  for (const [now, z] of [[Date.UTC(2027, 2, 10), "America/New_York"], [Date.UTC(2027, 2, 24), "Europe/Lisbon"], [Date.UTC(2027, 9, 28), "Europe/Lisbon"], [Date.UTC(2027, 8, 29), "Australia/Lord_Howe"]]) {
    for (const cron of ["30 * * * *", "59 * * * *", "15 */2 * * *"]) { const t = yes({ cron_expression: cron, timezone: z }, now); assert.equal(t.cron, cron, z); assert.ok(cleanTrigger({ ...t, id: "trig_" + "a".repeat(12), at: now, runs: [], hooks: [] }), "kept"); }
    no({ cron_expression: "0,30 * * * *", timezone: z }, /at most once every hour/, now); no({ cron_expression: "*/59 * * * *", timezone: z }, /at most once every hour/, now);
  }
  assert.equal(checkCron({ cron: "30 * * * *", prompt: "x" }, Date.UTC(2027, 2, 13, 20), cronLimits({ CODER_CRON_MIN_MINUTES: "60" }), "America/New_York").cron, "30 * * * *");
});

test("HC4 a one-time task turned on after its time asks for a new one, and does not run at once", async () => {
  const env = { CODER_BUCKET: bucketOf() }, { created } = await route(env, { create: { name: "Once", prompt: "hi", run_once_at: "2026-12-07T11:00:00Z" } }), it = async () => (await readTriggers(env.CODER_BUCKET, "u1")).items.find((x) => x.id === created);
  assert.equal((await route(env, { trigger: created, enabled: false })).status, 200);
  assert.equal((await route(env, { trigger: created, enabled: true })).status, 200, "before its time it goes on"); assert.equal((await it()).next, Date.UTC(2026, 11, 7, 11)); await route(env, { trigger: created, enabled: false });
  const late = NOW + 2 * 60 * MIN;
  for (const b of [{ enabled: true }, { update: { enabled: true } }]) { const r = await route(env, { trigger: created, ...b }, late); assert.ok([400, 409].includes(r.status), JSON.stringify(b)); assert.match(r.error, /its time has passed; give it a new time first/); }
  assert.equal((await it()).enabled, false); assert.equal((await it()).next, null);
  assert.equal((await route(env, { trigger: created, update: { run_once_at: "2026-12-08T11:00:00Z", enabled: true } }, late)).status, 200); assert.equal((await it()).next, Date.UTC(2026, 11, 8, 11));
});

test("HC5 every parameter of a cloud task: missing, empty, of another kind, at its limit and one past it", () => {
  no({ name: undefined }, /name/); no({ name: " \n " }, /name/); assert.equal(yes({ name: "n".repeat(80) }).name.length, 80); assert.equal(yes({ name: 12 }).name, "12");
  no({ prompt: undefined }, /prompt/); no({ prompt: "" }, /prompt/); assert.equal(yes({ prompt: "p".repeat(4000) }).prompt.length, 4000); no({ prompt: "p".repeat(4001) }, /4,001 characters, over the 4,000/);
  no({ cron_expression: undefined }, /cron_expression/); no({ cron_expression: "" }, /cron_expression/); no({ cron_expression: "0 9 * *" }, /5 fields/); no({ cron_expression: "60 9 * * *" }, /minute must be 0-59/); no({ cron_expression: "0 24 * * *" }, /hour must be 0-23/); no({ cron_expression: "0 9 0 * *" }, /day of month must be 1-31/); no({ cron_expression: "0 9 * 13 *" }, /month must be 1-12/); no({ cron_expression: "0 9 * * 8" }, /day of week must be 0-7/); no({ cron_expression: "0 9 * * MON" }, /day of week has/); no({ cron_expression: "0 9 */0 * *" }, /step must be 1/); no({ cron_expression: "0 9 9-3 * *" }, /backwards/); no({ cron_expression: "0 9 31 2 *" }, /never matches/); no({ cron_expression: 5 }, /5 fields/);
  no({ run_once_at: "2027-01-01T00:00:00Z" }, /not both/); no(once("tomorrow"), /RFC3339/); no(once("2026-12-07T10:00:00Z"), /in the future/); assert.equal(yes(once("2026-12-07T10:01:00Z")).once, NOW + MIN);
  const delay = (n) => ({ cron_expression: undefined, delay_minutes: n });
  for (const n of [0, 0.5, -1, "x", 366 * 1440 + 1, 1e12]) no(delay(n), /1 to 527,040/); assert.equal(yes(delay(1)).once, NOW + MIN); assert.equal(yes(delay(366 * 1440)).once, NOW + 366 * DAY); assert.equal(yes(delay("5")).once, NOW + 5 * MIN);
  no({ repo: "nope" }, /owner\/name/); no({ repo: "a/b/c" }, /owner\/name/); assert.equal(yes({ repo: "a/b" }).repo, "a/b"); assert.equal(yes({ repo: null }).repo, "");
  no({ model: "none-such" }, /body\.model/); assert.equal(yes({ model: null }).model, undefined); assert.equal(yes({ effort: "huge" }).effort, cronLimits().effort); assert.equal(yes({ effort: "HIGH" }).effort, "high");
  no({ connectors: "x" }, /list of connector names/); assert.deepEqual(yes({ connectors: [] }).connectors, []); assert.equal(yes({ connectors: Array.from({ length: 20 }, (_, i) => "c" + i) }).connectors.length, 20); no({ connectors: Array.from({ length: 21 }, (_, i) => "c" + i) }, /at most 20/);
  no({ environment_id: "Not ok!" }, /environment id/); no({ initiation: "me" }, /one of/); no({ persistent_session_id: "a b" }, /chat id/); no({ persistent_session_id: "x", create_new_session_on_fire: true }, /can't go together/);
  assert.equal(onceAt({ delay_minutes: 1 }, NOW), NOW + MIN);
});

test("HC6 a chat's own timers: cron_create, cron_delete and schedule_wakeup at every limit", () => {
  const st = () => cronState({ zone: "UTC" }), create = (a, s = st()) => cronTool(s, "cron_create", { cron: "7 * * * *", prompt: "x", ...a }, NOW);
  assert.match(create({ prompt: "p".repeat(4000) }), /^Scheduled/); assert.match(create({ prompt: "p".repeat(4001) }), /4,001 characters, over the 4,000/); assert.match(create({ prompt: " " }), /^Error.*prompt/); assert.match(create({ cron: "" }), /5 fields/); assert.match(create({ cron: "* * * * *" }), /^Scheduled/); assert.match(create({ cron: "0 9 30 2 *" }), /never matches/); assert.match(create({ cron: null }), /5 fields/);
  const s = st(); for (let i = 0; i < 50; i++) assert.match(create({}, s), /^Scheduled/); assert.match(create({}, s), /already has 50/);
  assert.match(cronTool(s, "cron_delete", {}, NOW), /^Error/); assert.match(cronTool(s, "cron_delete", { id: s.adds[0].id }, NOW), /^Cancelled/); assert.match(create({}, s), /^Scheduled/, "one stopped makes room");
  const wake = (n) => { const w = st(), said = cronTool(w, "schedule_wakeup", { delaySeconds: n, reason: "r", prompt: "P", noop: false }, NOW); return [w.wakeup ? (w.wakeup.at - NOW) / 1000 : null, /clamped to/.test(said), said]; };
  for (const [n, s2, cut] of [[59, 60, true], [60, 60, false], [61, 61, false], [3599, 3599, false], [3600, 3600, false], [3601, 3600, true], [1e9, 3600, true]]) assert.deepEqual(wake(n).slice(0, 2), [s2, cut], String(n));
  for (const n of [undefined, "soon", NaN]) assert.match(wake(n)[2], /^Error/); assert.match(cronTool(st(), "schedule_wakeup", { delaySeconds: 60, reason: "r" }, NOW), /^Error/);
});

test("HC7 what a call or Run now gives a task: whole up to 4,000 characters, and past it the run is told it was cut; a body over 64 KB is not read", async () => {
  const { createHash } = await import("node:crypto"), { triggerHookCall } = await import("../src/coder-schedules.mjs");
  const hook = "hook_" + "a".repeat(16), token = "tok123", prompts = [], env = { CODER_BUCKET: bucketOf() };
  const deps = { coder: async (req) => { const b = await req.clone().json().catch(() => null); if (b) prompts.push(JSON.stringify(b)); return Response.json(req.url.endsWith("/projects") ? { project: { id: "newchat1" } } : { ok: true }); } };
  assert.equal((await route(env, { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *" } })).status, 200);
  const key = [...env.CODER_BUCKET.m.keys()].find((k) => /triggers\.json$/.test(k)), rec = JSON.parse(await (await env.CODER_BUCKET.get(key)).text());
  rec.items[0].hooks = [{ id: hook, source: "api" }]; await env.CODER_BUCKET.put(key, JSON.stringify(rec));
  await env.CODER_BUCKET.put("coder/trigger-hooks/" + hook + ".json", JSON.stringify({ uid: "u1", email: "e", trigger: rec.items[0].id, hash: createHash("sha256").update(token).digest("hex") }));
  const call = (body, at, auth = token) => triggerHookCall(new Request("https://x/h", { method: "POST", headers: { authorization: "Bearer " + auth }, body, duplex: "half" }), env, deps, hook, at);
  const given = async (body, at) => { prompts.length = 0; const r = await call(body, at); assert.notEqual(r.status, 429, await r.clone().text()); return prompts.join("\n"); };
  const a = await given(JSON.stringify({ text: "x".repeat(4000) }), NOW); assert.ok(a.includes("x".repeat(4000)), "whole: " + a.slice(0, 200)); assert.doesNotMatch(a, /cut here/);
  const b = await given(JSON.stringify({ text: "x".repeat(4001) }), NOW + 2 * MIN); assert.match(b, /cut here: 4,001 characters in all/);
  let read = 0; const endless = new ReadableStream({ pull(c) { read += 16384; if (read > 4e6) c.close(); else c.enqueue(new Uint8Array(16384)); } });
  assert.equal((await call(endless, NOW + 4 * MIN, "wrong")).status, 413); assert.ok(read < 200_000, "stopped reading at its limit, read " + read);
  assert.equal((await call("é".repeat(32768), NOW + 6 * MIN, "wrong")).status, 401, "64 KB exactly"); assert.equal((await call("é".repeat(32769), NOW + 6 * MIN, "wrong")).status, 413);
});
