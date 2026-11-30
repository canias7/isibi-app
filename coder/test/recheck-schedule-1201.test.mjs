// Scheduling, fourth check against Claude Code (2026-12-01), before the Schedule page front end:
// 1. a task with no schedule trigger (routines.md: "To remove a schedule or GitHub event trigger, click its trash icon, then
//    Save changes"; create_trigger: "Omit both for a poke-only scheduled task that never fires on its own schedule");
// 2. setting a one-off task to run again counts in Run now's limits (routines.md, Usage and limits);
// 3. History's Cancelled (routines.md: "If you archive the session of a run that succeeded, the run changes to Cancelled");
// 4. the warning under History (routines.md, "Warnings under History").
// No model calls: runs go to a fake deps.coder.
import test from "node:test";
import assert from "node:assert/strict";
import { cronLimits, cronState, cronResult, cronTool, checkTrigger, cleanTrigger, triggerView, triggerNext } from "../container/coder-schedule.mjs";
import { applyCronTurn, readTriggers, writeTriggers, schedulesRoute, rearmBlocked, historyWarning, runStatus, startTrigger, GITHUB_OFF_MS } from "../src/coder-schedules.mjs";
import { userToken, saveConnection } from "../src/coder-github.mjs";

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const MIN = 60_000;
function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const rtOut = (s) => { const o = JSON.parse(s); return { ...o, body: JSON.parse(o.json) }; };
const post = (body, q = "") => new Request("https://gofarther.dev/api/coder/schedules" + q, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const get = (q) => new Request("https://gofarther.dev/api/coder/schedules" + q);
const call = async (env, req, now = T0) => { const r = await schedulesRoute(req, env, "u1", "e", new URL(req.url), now, null); return { status: r.status, data: await r.json() }; };
const task = (x = {}) => cleanTrigger({ id: "trig_aaaaaaaaaaaa", name: "T", prompt: "p", cron: "7 9 * * *", tz: "UTC", repo: "o/r", enabled: true, at: T0, runs: [], hooks: [], ...x });

// ── 1. NO SCHEDULE TRIGGER ─────────────────────────────────────────────────────────────────────────────────────────────
test("no schedule: cron_expression null keeps a task with no schedule, never due, and it survives being kept", () => {
  const c = checkTrigger({ name: "On PRs", prompt: "review it", cron_expression: null, repo: "o/r" }, T0);
  assert.equal(c.cron, "");
  assert.equal(c.noSchedule, true);
  const it = cleanTrigger({ ...c, id: "trig_bbbbbbbbbbbb", at: T0, runs: [], hooks: [] });
  assert.ok(it, "cleanTrigger keeps it");
  assert.equal(triggerNext(it, T0), null);
  const v = triggerView(it);
  assert.equal(v.has_schedule, false);
  assert.equal(v.cron_expression, null);
  assert.match(v.schedule, /no schedule/);
  // Without the null it is still an error, as before.
  assert.throws(() => checkTrigger({ name: "x", prompt: "p" }, T0), /cron_expression/);
});

test("no schedule: the page removes a task's schedule and gives it one again", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  await writeTriggers(bucket, "u1", "e", { items: [task()] });
  let r = await call(env, post({ trigger: "trig_aaaaaaaaaaaa", update: { cron_expression: null } }));
  assert.equal(r.status, 200);
  let t = (await readTriggers(bucket, "u1")).items[0];
  assert.equal(t.cron, ""); assert.equal(t.next, null); assert.equal(t.noSchedule, true);
  // A rename keeps it with no schedule.
  await call(env, post({ trigger: t.id, update: { name: "Renamed" } }));
  t = (await readTriggers(bucket, "u1")).items[0];
  assert.equal(t.name, "Renamed"); assert.equal(t.noSchedule, true);
  r = await call(env, post({ trigger: t.id, update: { cron_expression: "12 8 * * 1-5" } }));
  t = (await readTriggers(bucket, "u1")).items[0];
  assert.equal(t.cron, "12 8 * * 1-5"); assert.ok(!t.noSchedule); assert.ok(t.next > T0);
  assert.equal(r.data.triggers[0].has_schedule, true);
});

test("no schedule: the chat tool's create and update take cron_expression null too", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  const st = cronState({ repo: "o/r" });
  const a = rtOut(cronTool(st, "remote_trigger", { action: "create", body: { name: "Hooked", prompt: "p", cron_expression: null } }, T0));
  assert.equal(a.status, 200);
  assert.equal(a.body.has_schedule, false);
  await applyCronTurn(env, bucket, "u1", "e", "c1", cronResult(st), "o/r", T0);
  const t = (await readTriggers(bucket, "u1")).items[0];
  assert.equal(t.noSchedule, true); assert.equal(t.next, null);
});

// ── 2. A ONE-OFF SET TO RUN AGAIN ──────────────────────────────────────────────────────────────────────────────────────
test("run again: a new time for an ended one-off counts in the task's 30 an hour, shared with Run now", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  const runs = Array.from({ length: 29 }, (_, i) => ({ at: T0 - (i + 1) * MIN, result: "started", via: "run", chat: "c" + i })).reverse();
  await writeTriggers(bucket, "u1", "e", { items: [task({ cron: "", once: T0 - 2 * 60 * MIN, enabled: false, ended: "run_once_fired", runs })] });
  const when = new Date(T0 + 60 * MIN).toISOString();
  let r = await call(env, post({ trigger: "trig_aaaaaaaaaaaa", update: { run_once_at: when } }));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  let t = (await readTriggers(bucket, "u1")).items[0];
  assert.equal(t.enabled, true); assert.ok(!t.ended);
  assert.equal(t.runs.filter((x) => x.via === "rearm").length, 1);
  // The rearm isn't a run in History or last_run.
  assert.equal(r.data.triggers[0].last_run.session_id, "c0");
  const h = await call(env, get("?trigger=trig_aaaaaaaaaaaa&runs=1"));
  assert.ok(h.data.data.every((x) => x.trigger !== "rearm"));
  // The 30th was the rearm: now ended again and set again, it fails.
  t.enabled = false; t.ended = "run_once_fired";
  await writeTriggers(bucket, "u1", "e", { items: [t] });
  r = await call(env, post({ trigger: t.id, update: { run_once_at: when } }));
  assert.equal(r.status, 429);
  assert.match(r.data.error, /30/);
});

test("run again: only an ended one-off counts; a cron change or a live one-off doesn't", () => {
  const L = cronLimits();
  const live = task({ cron: "", once: T0 + MIN });
  assert.equal(rearmBlocked({ items: [live] }, live, { once: T0 + 2 * MIN }, L, T0), "");
  assert.equal(live.runs.length, 0);
  const ended = task({ cron: "", once: T0 - MIN, enabled: false, ended: "run_once_fired" });
  assert.equal(rearmBlocked({ items: [ended] }, ended, { cron: "7 9 * * *" }, L, T0), "");
  assert.equal(ended.runs.length, 0);
});

// ── 3. CANCELLED ───────────────────────────────────────────────────────────────────────────────────────────────────────
test("History: a run whose chat is deleted reads CANCELLED, and the Status filter finds it", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  await bucket.put("coder/u1/keep1/meta.json", "{}");
  await writeTriggers(bucket, "u1", "e", { items: [task({ runs: [{ at: T0 - 3 * MIN, result: "started", chat: "gone1" }, { at: T0 - 2 * MIN, result: "started", chat: "keep1" }, { at: T0 - MIN, result: "failed", why: "x" }] })] });
  assert.equal((await runStatus(bucket, "u1", { at: T0, result: "started", chat: "gone1" })).status, "CANCELLED");
  const all = await call(env, get("?trigger=trig_aaaaaaaaaaaa&runs=1"));
  assert.deepEqual(all.data.data.map((x) => x.status), ["FAILED", "SUCCEEDED", "CANCELLED"]);
  const c = await call(env, get("?trigger=trig_aaaaaaaaaaaa&runs=1&status=cancelled"));
  assert.deepEqual(c.data.data.map((x) => x.session_id), ["gone1"]);
});

// ── 4. THE WARNING UNDER HISTORY ───────────────────────────────────────────────────────────────────────────────────────
test("History warning: from the last run; none once a later run starts", async () => {
  assert.equal(historyWarning({ runs: [] }), null);
  assert.equal(historyWarning({ runs: [{ at: T0, result: "started" }] }), null);
  assert.equal(historyWarning({ runs: [{ at: T0, result: "failed", why: "its chat c1 is gone" }] }), "The last run failed. its chat c1 is gone");
  assert.match(historyWarning({ runs: [{ at: T0, result: "skipped", why: "over the limit" }] }), /^This didn't run 2026-12-01T10:00:00.000Z\. over the limit$/);
  assert.equal(historyWarning({ runs: [{ at: T0, result: "failed" }, { at: T0 + MIN, result: "started" }] }), null);
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  await writeTriggers(bucket, "u1", "e", { items: [task({ runs: [{ at: T0, result: "failed", why: "w" }] })] });
  const v = await call(env, get(""));
  assert.equal(v.data.triggers[0].history_warning, "The last run failed. w");
});

// ── 5. GITHUB DISCONNECTED (routines.md: "If your GitHub connection is missing or expired when a run is due, the scheduled
// task skips runs until you reconnect, for up to 72 hours. Reconnect GitHub within that window and the task resumes on its
// own. After 72 hours without a connection, the task turns off, and you turn it back on after reconnecting GitHub.") ─────
const ghDeps = (mode) => ({ coder: async (req) => {
  if (req.url.endsWith("/projects")) {
    if (mode.v === "off") return new Response(JSON.stringify({ error: "connect GitHub first", connect: true, github_disconnected: true }), { status: 409 });
    if (mode.v === "net") return new Response(JSON.stringify({ error: "GitHub could not be reached" }), { status: 502 });
    return new Response(JSON.stringify({ project: { id: "newchat1" } }), { status: 200 });
  }
  return new Response("{}", { status: 200 });
} });
async function fire(bucket, env, mode, now, manual = false) {
  const t = await readTriggers(bucket, "u1");
  await startTrigger(env, bucket, ghDeps(mode), { uid: "u1", email: "e" }, t, t.items[0], cronLimits(), now, manual);
  return (await readTriggers(bucket, "u1")).items[0];
}

test("GitHub disconnected: the run is skipped, the first time is kept, the task stays on; a reconnect clears it", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket }, mode = { v: "off" };
  await writeTriggers(bucket, "u1", "e", { items: [task()] });
  let it = await fire(bucket, env, mode, T0);
  assert.equal(it.runs.at(-1).result, "skipped");
  assert.equal(it.runs.at(-1).why, "GitHub is disconnected");
  assert.equal(it.ghOff, T0); assert.equal(it.enabled, true);
  it = await fire(bucket, env, mode, T0 + 3_600_000);
  assert.equal(it.ghOff, T0, "the first time stays");
  assert.equal(triggerView(it).github_disconnected_at, new Date(T0).toISOString());
  assert.equal(historyWarning(it), "GitHub is disconnected. Reconnect GitHub; this task turns off after 72 hours.");
  const page = await call(env, get(""));
  assert.equal(page.data.triggers[0].github_disconnected_at, new Date(T0).toISOString());
  assert.match(page.data.triggers[0].history_warning, /^GitHub is disconnected/);
  mode.v = "ok";
  it = await fire(bucket, env, mode, T0 + 2 * 3_600_000);
  assert.ok(!("ghOff" in it)); assert.equal(it.runs.at(-1).result, "started");
  assert.equal(triggerView(it).github_disconnected_at, null);
  assert.equal(historyWarning(it), null);
});

test("GitHub disconnected for 72 hours: the task turns off (github_disconnected); turning it on starts afresh", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket }, mode = { v: "off" };
  await writeTriggers(bucket, "u1", "e", { items: [task({ ghOff: T0 })] });
  let it = await fire(bucket, env, mode, T0 + GITHUB_OFF_MS - MIN);
  assert.equal(it.enabled, true);
  it = await fire(bucket, env, mode, T0 + GITHUB_OFF_MS);
  assert.equal(it.enabled, false); assert.equal(it.ended, "github_disconnected"); assert.equal(it.next, null);
  assert.equal(triggerView(it).ended_reason, "github_disconnected");
  assert.match(historyWarning(it), /turned off/);
  const r = await call(env, post({ trigger: it.id, enabled: true }), T0 + GITHUB_OFF_MS + MIN);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  it = (await readTriggers(bucket, "u1")).items[0];
  assert.equal(it.enabled, true); assert.ok(!it.ended); assert.ok(!("ghOff" in it));
});

test("GitHub disconnected: a network error or 5xx is an ordinary failure; no-repo and in-chat tasks never count", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  await writeTriggers(bucket, "u1", "e", { items: [task()] });
  let it = await fire(bucket, env, { v: "net" }, T0);
  assert.equal(it.runs.at(-1).result, "failed"); assert.ok(!("ghOff" in it));
  await writeTriggers(bucket, "u1", "e", { items: [task({ repo: "" })] });
  it = await fire(bucket, env, { v: "off" }, T0);
  assert.ok(!("ghOff" in it)); assert.equal(it.enabled, true);
  await bucket.put("coder/u1/chatA/meta.json", "{}");
  await writeTriggers(bucket, "u1", "e", { items: [task({ chat: "chatA" })] });
  it = await fire(bucket, env, { v: "off" }, T0);
  assert.ok(!("ghOff" in it)); assert.equal(it.runs.at(-1).result, "started");
});

test("GitHub disconnected: userToken says why (auth: none saved, or a 4xx renewal; network: a thrown fetch or a 5xx)", async () => {
  const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y" };
  const why = async (bucket, fetchFn) => { let k = ""; const r = await userToken(env, bucket, "u1", { fetchFn, onFail: (x) => { k = x; }, now: T0 }); return r ? "token" : k; };
  assert.equal(await why(fakeBucket(), null), "auth");
  const saved = async () => { const b = fakeBucket(); await saveConnection(env, b, "u1", { access: "a", refresh: "r", expires: T0 - MIN, refreshExpires: T0 + 86400000 }); return b; };
  const answer = (status, body) => async () => new Response(JSON.stringify(body), { status });
  assert.equal(await why(await saved(), answer(400, { error: "bad_refresh_token" })), "auth");
  assert.equal(await why(await saved(), answer(503, {})), "network");
  assert.equal(await why(await saved(), async () => { throw new TypeError("fetch failed"); }), "network");
  assert.equal(await why(await saved(), answer(200, { access_token: "new" })), "token");
  const b = fakeBucket(); await saveConnection(env, b, "u1", { access: "a", refresh: "r", expires: T0 - MIN, refreshExpires: T0 - 1 });
  assert.equal(await why(b, null), "auth");
});
