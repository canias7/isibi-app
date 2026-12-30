// The owner's scheduling choices of 2026-11-30, each Claude Code's own:
// 1. a scheduled task with no repository (routines.md: "If you skip the repository in that case and add only a schedule
//    trigger, you create a scheduled task for claude.ai chat"): its runs are chats with no repository;
// 2. 50 scheduled prompts a chat (scheduled-tasks.md: "A session can hold up to 50 scheduled tasks at once");
// 3. the hourly run limits (routines.md, "Usage and limits"): 100 scheduled runs an hour, 30 Run now and API fires an hour a task;
// 4. the loop's keep-alive check-in (CLAUDE_CODE_LOOP_KEEPALIVE, as CODER_LOOP_KEEPALIVE).
// No model calls: runs go to a fake deps.coder.
import test from "node:test";
import assert from "node:assert/strict";
import { cronLimits, CRON_DEFAULTS, cronState, cronResult, cronTool, CRON_TOOLS, LOOP_KEEPALIVE_MS, loopQuiet, checkTrigger } from "../container/coder-schedule.mjs";
import { CODER_TOOLS, NO_REPO_OFF, NO_REPO_NOTE } from "../container/coder-agent.mjs";
import { loopKeepaliveOn, OWNER_CC_NAMES } from "../container/server.mjs";
import { applyCronTurn, runCoderCrons, readCrons, readTriggers, schedulesRoute, runNowBlocked, runsLastHour } from "../src/coder-schedules.mjs";
import { noRepoChatMeta, isNoRepo } from "../src/coder-routes.mjs";

const T0 = Date.UTC(2026, 10, 30, 10, 0, 0);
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
function deps(calls) {
  return { coder: async (req, who) => { const body = await req.json(); calls.push({ url: req.url, body, who }); const proj = req.url.endsWith("/projects"); return new Response(JSON.stringify(proj ? { project: { id: "newchat1" } } : { ok: true }), { status: 200 }); } };
}
const desc = (n) => CRON_TOOLS.find((t) => t.function.name === n).function.description;

// ── 1. NO REPOSITORY ───────────────────────────────────────────────────────────────────────────────────────────────────
test("no repository: remote_trigger create with repo \"\" or null keeps none, even in a chat with one; left out, the chat's", () => {
  const st = cronState({ repo: "o/r" });
  const a = rtOut(cronTool(st, "remote_trigger", { action: "create", body: { name: "News", cron_expression: "7 9 * * *", prompt: "summarize the news", repo: "" } }, T0));
  assert.equal(a.status, 200);
  assert.equal(a.body.repo, "");
  assert.match(a.summary, /with no repository/);
  const b = rtOut(cronTool(st, "remote_trigger", { action: "create", body: { name: "Digest", cron_expression: "7 9 * * *", prompt: "p", repo: null } }, T0));
  assert.equal(b.body.repo, "");
  const c = rtOut(cronTool(st, "remote_trigger", { action: "create", body: { name: "Tests", cron_expression: "7 9 * * *", prompt: "p" } }, T0));
  assert.equal(c.body.repo, "o/r");
  // A chat with no repository and none named: no repository (it was an error before).
  const st2 = cronState({});
  assert.equal(rtOut(cronTool(st2, "remote_trigger", { action: "create", body: { name: "N", cron_expression: "7 9 * * *", prompt: "p" } }, T0)).status, 200);
  assert.ok(!cronResult(st).triggerOps.some((o) => "noRepo" in o.trigger));
  // update can take the repository away.
  const u = checkTrigger({ repo: "" }, T0, cronLimits(), { name: "x", prompt: "p", cron: "7 9 * * *", repo: "o/r", enabled: true });
  assert.equal(u.repo, "");
  assert.match(desc("remote_trigger"), /"" or null for no repository/);
});

test("no repository: kept by the Worker as none; its run opens a chat with no repository (noRepo, scheduled)", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  const st = cronState({ repo: "o/r" });
  cronTool(st, "remote_trigger", { action: "create", body: { name: "News", cron_expression: "7 9 * * *", prompt: "summarize the news", repo: "" } }, T0);
  await applyCronTurn(env, bucket, "u1", "e", "c1", cronResult(st), "o/r", T0);
  const t = await readTriggers(bucket, "u1");
  assert.equal(t.items[0].repo, "");
  const calls = [];
  await runCoderCrons(env, deps(calls), Date.UTC(2026, 10, 30, 9, 7, 30) + 86400000);
  { const { cid, ...rest } = calls[0].body; assert.deepEqual(rest, { noRepo: true, scheduled: true }); assert.match(cid, /^sched-trig_[a-z0-9]+-[a-z0-9]+$/); } // (its own name, so asked twice it is one chat)
  assert.match(calls[1].url, /projects\/newchat1\/message$/);
  // A task with a repository still asks for that repository's chat.
  const st2 = cronState({ repo: "o/r" });
  cronTool(st2, "remote_trigger", { action: "create", body: { name: "Tests", cron_expression: "9 9 * * *", prompt: "p" } }, T0);
  await applyCronTurn(env, bucket, "u2", "e", "c2", cronResult(st2), "o/r", T0);
  const c2 = [];
  await runCoderCrons(env, deps(c2), Date.UTC(2026, 10, 30, 9, 9, 30) + 86400000);
  { const { cid, ...rest } = c2[0].body; assert.deepEqual(rest, { repo: "o/r" }); assert.ok(cid); }
});

test("no repository: the page's create takes a task with none", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  const url = new URL("https://gofarther.dev/api/coder/schedules");
  const r = await schedulesRoute(new Request(url, { method: "POST", body: JSON.stringify({ create: { name: "News", prompt: "p", cron_expression: "7 9 * * *" } }) }), env, "u1", "e", url, T0);
  assert.equal(r.status, 200);
  assert.equal((await readTriggers(bucket, "u1")).items[0].repo, "");
});

test("no repository: the chat's record, and its tools (no GitHub tools, web and files stay)", () => {
  const m = noRepoChatMeta("chat-abcd1234", { now: T0 });
  assert.deepEqual([m.repo, m.base, m.branch, m.noRepo], ["", "", "", true]);
  assert.ok(isNoRepo(m));
  assert.ok(!isNoRepo({ repo: "o/r", noRepo: true }));
  assert.ok(!isNoRepo({ repo: "o/r" }));
  const names = CODER_TOOLS.map((t) => t.function.name);
  for (const n of NO_REPO_OFF) assert.ok(names.includes(n), n);
  for (const n of ["pull_request", "push_branch", "auto_fix", "pr_read"]) assert.ok(NO_REPO_OFF.includes(n));
  for (const n of ["web_fetch", "web_search", "bash", "read", "write", "cron_create", "remote_trigger"]) assert.ok(!NO_REPO_OFF.includes(n), n);
  assert.match(NO_REPO_NOTE, /NO REPOSITORY/);
});

// ── 2. 50 SCHEDULED PROMPTS ──────────────────────────────────────────────────────────────────────────────────────────────
test("50 scheduled prompts a chat: the 51st is refused, and the tool says 50", () => {
  assert.equal(CRON_DEFAULTS.max, 50);
  const st = cronState({});
  for (let i = 0; i < 50; i++) assert.match(cronTool(st, "cron_create", { cron: "7 * * * *", prompt: "p" + i }, T0), /^Scheduled /);
  assert.match(cronTool(st, "cron_create", { cron: "7 * * * *", prompt: "one more" }, T0), /already has 50 scheduled tasks/);
  assert.match(desc("cron_create"), /at most 50 active crons/);
});

test("50 scheduled prompts a chat: the Worker keeps all 50", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  const st = cronState({});
  for (let i = 0; i < 50; i++) cronTool(st, "cron_create", { cron: "7 * * * *", prompt: "p" + i }, T0);
  await applyCronTurn(env, bucket, "u1", "e", "chat1", cronResult(st), "", T0);
  assert.equal((await readCrons(bucket, "u1", "chat1")).items.length, 50);
});

// ── 3. THE HOURLY LIMITS ─────────────────────────────────────────────────────────────────────────────────────────────────
test("hourly limits: 100 scheduled runs, 30 Run now and API fires a task, 100 of each across the account; no daily cap", () => {
  const L = cronLimits({});
  assert.deepEqual([L.runsPerHour, L.runNowPerHour, L.accountRunNowPerHour, L.runsPerDay], [100, 30, 100, undefined]);
  assert.match(desc("remote_trigger"), /at most 100 scheduled runs an hour/);
  assert.match(desc("remote_trigger"), /at most 30 run and webhook calls an hour for each task/);
  const runs = (n, via, at) => Array.from({ length: n }, (_, i) => ({ at: at - i * 1000, result: "started", via }));
  const it = { name: "A", runs: runs(30, "run", T0) };
  assert.match(runNowBlocked({ items: [it] }, it, "run", L, T0 + MIN), /30 Run now and API fires in the last hour/);
  // An hour later the count has reset.
  assert.equal(runNowBlocked({ items: [it] }, it, "webhook", L, T0 + 61 * MIN), "");
  // Run now and API fires share one count a task.
  const mix = { name: "B", runs: [...runs(15, "run", T0), ...runs(15, "webhook", T0)] };
  assert.notEqual(runNowBlocked({ items: [mix] }, mix, "run", L, T0), "");
  // Across the account, Run now and API fires are counted apart.
  const many = Array.from({ length: 5 }, (_, i) => ({ name: "t" + i, runs: runs(20, "run", T0) }));
  const fresh = { name: "new", runs: [] };
  assert.match(runNowBlocked({ items: [...many, fresh] }, fresh, "run", L, T0), /100 Run now runs/);
  assert.equal(runNowBlocked({ items: [...many, fresh] }, fresh, "webhook", L, T0), "");
  assert.equal(runsLastHour([{ runs: [{ at: T0, result: "skipped", via: "run" }] }], T0, ["run"]), 0);
});

test("hourly limits: the page's Run now fails past 30 an hour for the task", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  const st = cronState({ repo: "o/r" });
  const id = rtOut(cronTool(st, "remote_trigger", { action: "create", body: { name: "A", cron_expression: "7 9 * * *", prompt: "p" } }, T0)).body.id;
  await applyCronTurn(env, bucket, "u1", "e", "c1", cronResult(st), "o/r", T0);
  const url = new URL("https://gofarther.dev/api/coder/schedules");
  const calls = [];
  const run = (now) => schedulesRoute(new Request(url, { method: "POST", body: JSON.stringify({ trigger: id, run: true }) }), env, "u1", "e", url, now, deps(calls));
  for (let i = 0; i < 30; i++) assert.equal((await run(T0 + i * 1000)).status, 200);
  const r = await run(T0 + 31 * 1000);
  assert.equal(r.status, 429);
  assert.match((await r.json()).error, /30 Run now/);
  assert.equal((await run(T0 + 61 * MIN)).status, 200);
});

test("hourly limits: a scheduled run past 100 an hour waits (stays due), and a chat's crons past 100 an hour wait too", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket, CODER_CRON_RUNS_PER_HOUR: "1" };
  const st = cronState({ repo: "o/r" });
  cronTool(st, "remote_trigger", { action: "create", body: { name: "A", cron_expression: "7 * * * *", prompt: "p" } }, T0);
  cronTool(st, "remote_trigger", { action: "create", body: { name: "B", cron_expression: "8 * * * *", prompt: "p" } }, T0);
  await applyCronTurn(env, bucket, "u1", "e", "c1", cronResult(st), "o/r", T0);
  const calls = [];
  await runCoderCrons(env, deps(calls), T0 + 7 * MIN + 30000);
  assert.equal(calls.length, 2);
  await runCoderCrons(env, deps(calls), T0 + 8 * MIN + 30000);
  assert.equal(calls.length, 2);
  const b = (await readTriggers(bucket, "u1")).items.find((x) => x.name === "B");
  assert.equal(b.next, T0 + 8 * MIN);
  assert.equal(b.runs.length, 0);
  // An hour on, it runs.
  await runCoderCrons(env, deps(calls), T0 + 68 * MIN);
  assert.equal(calls.length, 4);
});

// ── 4. THE LOOP'S KEEP-ALIVE CHECK-IN ────────────────────────────────────────────────────────────────────────────────────
test("keep-alive: CODER_LOOP_KEEPALIVE or CLAUDE_CODE_LOOP_KEEPALIVE, off by default; only a wake-up's run that scheduled nothing", () => {
  assert.equal(loopKeepaliveOn({}), false);
  assert.equal(loopKeepaliveOn({ CODER_LOOP_KEEPALIVE: "1" }), true);
  assert.equal(loopKeepaliveOn({ CLAUDE_CODE_LOOP_KEEPALIVE: "1" }), true);
  assert.equal(OWNER_CC_NAMES.CLAUDE_CODE_LOOP_KEEPALIVE, "CODER_LOOP_KEEPALIVE");
  assert.equal(LOOP_KEEPALIVE_MS, 20 * MIN);
  assert.equal(cronResult(cronState({ keepalive: true, wakeRun: true })).loopKeepalive, true);
  // Off, the owner's own message (the first iteration), or an iteration that scheduled the next (or stopped): no check-in.
  assert.equal(cronResult(cronState({ keepalive: false, wakeRun: true })).loopKeepalive, undefined);
  assert.equal(cronResult(cronState({ keepalive: true, wakeRun: false })).loopKeepalive, undefined);
  const s1 = cronState({ keepalive: true, wakeRun: true });
  cronTool(s1, "schedule_wakeup", { delaySeconds: 120, reason: "waiting", prompt: "/loop check", noop: false }, T0);
  assert.equal(loopQuiet(s1), false);
  const s2 = cronState({ keepalive: true, wakeRun: true });
  cronTool(s2, "schedule_wakeup", { stop: true }, T0);
  assert.equal(loopQuiet(s2), false);
});

test("keep-alive: one extra iteration about 20 minutes later, once", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  await bucket.put("coder/u1/chat1/meta.json", JSON.stringify({ status: "idle" }));
  const st = cronState({});
  cronTool(st, "schedule_wakeup", { delaySeconds: 60, reason: "waiting on CI", prompt: "/loop check CI", noop: false }, T0);
  await applyCronTurn(env, bucket, "u1", "e", "chat1", cronResult(st), "", T0);
  const calls = [];
  await runCoderCrons(env, deps(calls), T0 + 2 * MIN);
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.text, /^\(Self-paced \/loop wake-up: /);
  // That iteration scheduled nothing: one check-in 20 minutes on.
  const t1 = T0 + 3 * MIN;
  await applyCronTurn(env, bucket, "u1", "e", "chat1", { loopKeepalive: true }, "", t1);
  const d = await readCrons(bucket, "u1", "chat1");
  assert.equal(d.wake.at, t1 + LOOP_KEEPALIVE_MS);
  assert.equal(d.wake.prompt, "/loop check CI");
  await runCoderCrons(env, deps(calls), t1 + LOOP_KEEPALIVE_MS + 1000);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.text, /keep-alive check-in/);
  // The check-in scheduled nothing either: the loop ends.
  await applyCronTurn(env, bucket, "u1", "e", "chat1", { loopKeepalive: true }, "", t1 + LOOP_KEEPALIVE_MS + 2 * MIN);
  assert.equal((await readCrons(bucket, "u1", "chat1")).wake, null);
});
