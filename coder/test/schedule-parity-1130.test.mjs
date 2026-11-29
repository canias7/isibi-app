// SCHEDULING TOOLS PARITY PASS (owner, 2026-11-30): remote_trigger against the remote scheduled-task tools (create, update,
// delete, get, list, fire; run_once_at, delay_minutes, ended_reason "run_once_fired", last_run, created_at, initiation,
// persistent_session_id vs create_new_session_on_fire, hourly :00 anchored to the creation minute), and cron_create's
// 30-day expiry kept by the Worker (it was cut to 7 days there).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cronState, cronTool, cronResult, checkTrigger, onceAt, cleanTrigger, triggerView, CRON_TOOLS, REMOTE_TRIGGER_DESCRIPTION } from "../container/coder-schedule.mjs";
import { applyCronTurn, readTriggers, readCrons, runCoderCrons, schedulesRoute, allSchedules } from "../src/coder-schedules.mjs";

const T0 = Date.UTC(2026, 10, 30, 10, 17, 0);
function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const rt = (st, a, now = T0) => { const r = JSON.parse(cronTool(st, "remote_trigger", a, now)); return { ...r, body: JSON.parse(r.json) }; };
// deps.coder stub: records the calls; "projects" makes chat "new1".
function coderStub(bucket) {
  const calls = [];
  return { calls, coder: async (req, user) => {
    const u = new URL(req.url), body = await req.json();
    calls.push({ path: u.pathname, body, user });
    if (u.pathname === "/api/coder/projects") { await bucket.put("coder/" + user.id + "/new1/meta.json", "{}"); return new Response(JSON.stringify({ project: { id: "new1" } }), { status: 200 }); }
    return new Response("{}", { status: 200 });
  } };
}

test("onceAt: RFC3339, a local time with [Zone], delay_minutes; the past and junk are refused", () => {
  assert.equal(onceAt({ run_once_at: "2026-12-01T17:00:00Z" }, T0), Date.UTC(2026, 11, 1, 17, 0));
  assert.equal(onceAt({ run_once_at: "2026-12-01T09:00:00[America/Los_Angeles]" }, T0), Date.UTC(2026, 11, 1, 17, 0));
  assert.equal(onceAt({ delay_minutes: 30 }, T0), T0 + 30 * 60000);
  assert.throws(() => onceAt({ run_once_at: "2026-11-01T09:00:00Z" }, T0), /future/);
  assert.throws(() => onceAt({ run_once_at: "tomorrow" }, T0), /RFC3339/);
  assert.throws(() => onceAt({ run_once_at: "2026-12-01T09:00:00[Mars/Base]" }, T0), /time zone/);
  assert.throws(() => onceAt({ delay_minutes: 0 }, T0), /minutes/);
});

test("checkTrigger: cron or run_once_at, not both; hourly :00 anchored to the creation minute; minimum hourly; initiation", () => {
  assert.throws(() => checkTrigger({ name: "a", prompt: "b", cron_expression: "7 * * * *", run_once_at: "2026-12-01T17:00:00Z" }, T0), /not both/);
  assert.equal(checkTrigger({ name: "a", prompt: "b", cron_expression: "0 * * * *" }, T0).cron, "17 * * * *");
  assert.equal(checkTrigger({ name: "a", prompt: "b", cron_expression: "0 */4 * * *" }, T0).cron, "17 */4 * * *");
  assert.equal(checkTrigger({ name: "a", prompt: "b", cron_expression: "0 9 * * 1-5" }, T0).cron, "0 9 * * 1-5", "a time of day is kept as given");
  assert.throws(() => checkTrigger({ name: "a", prompt: "b", cron_expression: "*/30 * * * *" }, T0), /once every hour/);
  assert.equal(checkTrigger({ name: "a", prompt: "b", cron_expression: "5 9 * * *", initiation: "human_request" }, T0).initiation, "human_request");
  assert.throws(() => checkTrigger({ name: "a", prompt: "b", cron_expression: "5 9 * * *", initiation: "boss" }, T0), /initiation/);
  const one = checkTrigger({ name: "a", prompt: "b", delay_minutes: 90 }, T0);
  assert.deepEqual([one.cron, one.once], ["", T0 + 90 * 60000]);
});

test("checkTrigger: persistent_session_id (or \"this\") vs create_new_session_on_fire", () => {
  assert.equal(checkTrigger({ name: "a", prompt: "b", cron_expression: "5 9 * * *", persistent_session_id: "this" }, T0, undefined, null, "UTC", "chat7").chat, "chat7");
  assert.equal(checkTrigger({ name: "a", prompt: "b", cron_expression: "5 9 * * *", persistent_session_id: "c2" }, T0).chat, "c2");
  assert.throws(() => checkTrigger({ name: "a", prompt: "b", cron_expression: "5 9 * * *", persistent_session_id: "c2", create_new_session_on_fire: true }, T0), /can't go together/);
  const old = checkTrigger({ name: "a", prompt: "b", cron_expression: "5 9 * * *", persistent_session_id: "c2" }, T0);
  assert.equal(checkTrigger({ create_new_session_on_fire: true }, T0, undefined, old).chat, undefined);
  assert.throws(() => checkTrigger({ name: "a", prompt: "b", cron_expression: "5 9 * * *", persistent_session_id: "../x" }, T0), /chat id/);
});

test("remote_trigger: create a one-shot, its view (run_once_at, created_at, last_run, ended_reason), update to a cron, delete", () => {
  const st = cronState({ repo: "ana/shop", chat: "chatA" });
  const c = rt(st, { action: "create", body: { name: "Remind", prompt: "check the deploy", run_once_at: "2026-12-01T17:00:00Z", persistent_session_id: "this", initiation: "human_request" } });
  assert.equal(c.status, 200);
  assert.equal(c.body.run_once_at, "2026-12-01T17:00:00.000Z");
  assert.equal(c.body.cron_expression, null);
  assert.equal(c.body.persistent_session_id, "chatA");
  assert.equal(c.body.create_new_session_on_fire, false);
  assert.equal(c.body.initiation, "human_request");
  assert.equal(c.body.ended_reason, null);
  assert.equal(c.body.last_run, null);
  assert.equal(c.body.created_at, new Date(T0).toISOString());
  assert.match(c.body.schedule, /^once at 2026-12-01 17:00/);
  const id = c.body.id;
  const u = rt(st, { action: "update", trigger_id: id, body: { cron_expression: "5 9 * * 1-5" } });
  assert.equal(u.status, 200);
  assert.equal(u.body.run_once_at, null, "a cron clears the one-shot time");
  assert.equal(u.body.cron_expression, "5 9 * * 1-5");
  assert.equal(rt(st, { action: "get", trigger_id: id }).body.run_once_at, null);
  const d = rt(st, { action: "delete", trigger_id: id });
  assert.equal(d.status, 200);
  assert.equal(rt(st, { action: "get", trigger_id: id }).status, 404);
  assert.equal(rt(st, { action: "list" }).body.data.length, 0);
  assert.equal(rt(st, { action: "delete", trigger_id: "trig_nonenonenone" }).status, 404);
  const tool = CRON_TOOLS.find((t) => t.function.name === "remote_trigger");
  assert.ok(tool.function.parameters.properties.action.enum.includes("delete"));
  assert.match(REMOTE_TRIGGER_DESCRIPTION, /run_once_at/);
  assert.match(REMOTE_TRIGGER_DESCRIPTION, /not instructions/);
});

test("Worker: a one-shot fires once into its chat, then is off with ended_reason run_once_fired; Turn on is refused", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  await bucket.put("coder/u1/chatA/meta.json", JSON.stringify({ status: "idle" }));
  const st = cronState({ repo: "ana/shop", chat: "chatA" });
  rt(st, { action: "create", body: { name: "Remind", prompt: "check the deploy", delay_minutes: 5, persistent_session_id: "this" } });
  await applyCronTurn(env, bucket, "u1", "a@b.c", "chatA", cronResult(st), "ana/shop", T0);
  let t = await readTriggers(bucket, "u1");
  assert.equal(t.items[0].next, T0 + 5 * 60000);
  const s = coderStub(bucket);
  await runCoderCrons(env, s, T0 + 4 * 60000);
  assert.equal(s.calls.length, 0, "not yet");
  await runCoderCrons(env, s, T0 + 5 * 60000);
  assert.deepEqual(s.calls.map((c) => c.path), ["/api/coder/projects/chatA/message"], "into its own chat, no new chat");
  assert.match(s.calls[0].body.text, /a run in this chat/);
  t = await readTriggers(bucket, "u1");
  const v = triggerView(t.items[0]);
  assert.deepEqual([v.enabled, v.ended_reason, v.next_run_at], [false, "run_once_fired", null]);
  assert.equal(v.last_run.status, "SUCCEEDED");
  assert.equal(v.last_run.session_id, "chatA");
  await runCoderCrons(env, s, T0 + 70 * 60000);
  assert.equal(s.calls.length, 1, "never again");
  const on = await schedulesRoute(new Request("https://x/api/coder/schedules", { method: "POST", body: JSON.stringify({ trigger: t.items[0].id, enabled: true }) }), env, "u1", "a@b.c", new URL("https://x/api/coder/schedules"), T0);
  assert.equal(on.status, 409);
  const all = await allSchedules(bucket, "u1", [{ id: "chatA", title: "Deploy" }], T0);
  assert.equal(all.items[0].ended, "run_once_fired");
  // A new time turns it back on (update from a turn).
  const st2 = cronState({ triggers: t.items, chat: "chatA" });
  const u = rt(st2, { action: "update", trigger_id: t.items[0].id, body: { delay_minutes: 10, enabled: true } }, T0 + 80 * 60000);
  assert.deepEqual([u.body.enabled, u.body.ended_reason], [true, null]);
});

test("Worker: a new-chat task opens a fresh chat each run (the existing path), and a persistent task whose chat is gone fails plainly", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  const st = cronState({ repo: "ana/shop" });
  rt(st, { action: "create", body: { name: "PR review", prompt: "review PRs", cron_expression: "20 10 * * *" } });
  rt(st, { action: "create", body: { name: "Gone", prompt: "x", cron_expression: "20 10 * * *", persistent_session_id: "nochat" } });
  await applyCronTurn(env, bucket, "u1", "a@b.c", "", cronResult(st), "ana/shop", T0);
  const s = coderStub(bucket);
  await runCoderCrons(env, s, Date.UTC(2026, 10, 30, 10, 20));
  await runCoderCrons(env, s, Date.UTC(2026, 10, 30, 10, 21));
  const paths = s.calls.map((c) => c.path);
  assert.deepEqual(paths, ["/api/coder/projects", "/api/coder/projects/new1/message"]);
  const t = await readTriggers(bucket, "u1");
  const gone = t.items.find((x) => x.name === "Gone");
  assert.equal(gone.runs.at(-1).result, "failed");
  assert.match(gone.runs.at(-1).why, /gone/);
  assert.ok(gone.enabled && gone.next > T0, "a recurring one goes on");
});

test("Worker: delete from a turn drops the task and its web address and GitHub records", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  const st = cronState({ repo: "ana/shop" });
  const id = rt(st, { action: "create", body: { name: "A", prompt: "b", cron_expression: "5 9 * * *" } }).body.id;
  await applyCronTurn(env, bucket, "u1", "a@b.c", "", cronResult(st), "ana/shop", T0);
  const st1 = cronState({ triggers: (await readTriggers(bucket, "u1")).items });
  rt(st1, { action: "create_webhook_trigger", trigger_id: id, body: { source: "github", events: ["push"] } });
  rt(st1, { action: "create_webhook_trigger", trigger_id: id, body: { source: "api" } });
  await applyCronTurn(env, bucket, "u1", "a@b.c", "", cronResult(st1), "ana/shop", T0);
  assert.ok([...bucket.m.keys()].some((k) => k.startsWith("coder/trigger-hooks/")));
  const st2 = cronState({ triggers: (await readTriggers(bucket, "u1")).items });
  rt(st2, { action: "delete", trigger_id: id });
  await applyCronTurn(env, bucket, "u1", "a@b.c", "", cronResult(st2), "ana/shop", T0);
  assert.equal((await readTriggers(bucket, "u1")).items.length, 0);
  assert.ok(![...bucket.m.keys()].some((k) => k.startsWith("coder/trigger-hooks/")));
  assert.equal(bucket.m.get("coder/trigger-gh/ana__shop.json"), "[]");
});

test("cron_create: a recurring job is kept 30 days by the Worker too (was cut to 7)", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  const st = cronState({});
  cronTool(st, "cron_create", { cron: "7 9 * * *", prompt: "check" }, T0);
  await applyCronTurn(env, bucket, "u1", "a@b.c", "chat1", cronResult(st), "", T0);
  const c = (await readCrons(bucket, "u1", "chat1")).items[0];
  assert.equal(c.expires, T0 + 30 * 86400000);
});

test("a kept task read back is not changed: hourly :00 stays as stored, ended stays, the one-shot time stays", () => {
  const x = cleanTrigger({ id: "trig_aaaaaaaaaaaa", name: "a", prompt: "b", cron: "0 * * * *", at: T0, enabled: true, next: null, runs: [] });
  assert.equal(x.cron, "0 * * * *");
  const y = cleanTrigger({ id: "trig_bbbbbbbbbbbb", name: "a", prompt: "b", cron: "", once: T0 - 1000, ended: "run_once_fired", at: T0 - 5000, enabled: false, runs: [] });
  assert.deepEqual([y.once, y.ended, y.enabled], [T0 - 1000, "run_once_fired", false]);
});
