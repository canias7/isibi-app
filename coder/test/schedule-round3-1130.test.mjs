// SCHEDULING PARITY, ROUND 3 (2026-11-30), backend only:
// 1. Per-task connectors (routines.md "Review connectors"; create_trigger's `connectors`): left out = all, a list = only those,
//    [] = none; a run's new chat gets only those on.
// 2. remote_trigger list filters (list_triggers: enabled, recurring, include_completed; fired one-shots hidden by default).
// 3. The page's API (routines.md "Create from the web", "Edit and control", "Run now", History): create, update, run, runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cronState, cronTool, connectorsOf, listFilter, triggerView, cleanTrigger, checkTrigger, CRON_TOOLS } from "../container/coder-schedule.mjs";
import { readTriggers, schedulesRoute, startTrigger, runRow } from "../src/coder-schedules.mjs";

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
const task = (x = {}) => cleanTrigger({ id: "trig_aaaaaaaaaaaa", name: "Nightly", prompt: "Review PRs", cron: "7 3 * * *", repo: "o/r", enabled: true, at: T0, runs: [], hooks: [], ...x });
const call = (bucket, method, path, body, deps = null) => schedulesRoute(new Request("https://gofarther.dev/api/coder/schedules" + path, { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) }), { CODER_BUCKET: bucket }, "u1", "o@x", new URL("https://gofarther.dev/api/coder/schedules" + path), T0, deps).then((r) => r.json().then((j) => ({ status: r.status, j })));

test("connectorsOf: left out = all (null), a list kept by name, [] none, bad refused", () => {
  assert.equal(connectorsOf(undefined), null);
  assert.deepEqual(connectorsOf(["Linear", "Linear", " Slack "]), ["Linear", "Slack"]);
  assert.deepEqual(connectorsOf([]), []);
  assert.throws(() => connectorsOf("Linear"), /list of connector names/);
  assert.throws(() => connectorsOf(Array.from({ length: 21 }, (_, i) => "c" + i)), /at most 20/);
});

test("checkTrigger keeps connectors across an update, and null puts back all; the view shows them", () => {
  const a = checkTrigger({ name: "n", prompt: "p", cron_expression: "7 3 * * *", repo: "o/r", connectors: ["Linear"] }, T0);
  assert.deepEqual(a.connectors, ["Linear"]);
  assert.deepEqual(checkTrigger({ name: "m" }, T0, undefined, a).connectors, ["Linear"]);
  assert.equal(checkTrigger({ connectors: null }, T0, undefined, a).connectors, undefined);
  assert.deepEqual(triggerView(task({ connectors: [] })).connectors, []);
  assert.equal(triggerView(task()).connectors, "all");
});

test("remote_trigger list: fired one-shots hidden unless include_completed; enabled and recurring narrow it", () => {
  const live = task(), off = task({ id: "trig_bbbbbbbbbbbb", enabled: false }), done = task({ id: "trig_cccccccccccc", cron: "", once: T0 - 1000, enabled: false, ended: "run_once_fired" });
  const st = cronState({ triggers: [live, off, done], repo: "o/r" });
  assert.deepEqual(rt(st, { action: "list" }).body.data.map((t) => t.id), [live.id, off.id]);
  assert.equal(rt(st, { action: "list", include_completed: true }).body.data.length, 3);
  assert.deepEqual(rt(st, { action: "list", enabled: true }).body.data.map((t) => t.id), [live.id]);
  assert.deepEqual(rt(st, { action: "list", recurring: false, include_completed: true }).body.data.map((t) => t.id), [done.id]);
  assert.equal(listFilter([live], { recurring: false }).length, 0);
  const p = CRON_TOOLS.find((t) => t.function.name === "remote_trigger").function.parameters.properties;
  assert.ok(p.enabled && p.recurring && p.include_completed);
});

test("a run's new chat gets only the task's connectors on", async () => {
  const b = fakeBucket();
  await b.put("coder/u1/connectors.json", "[]");
  const { readConnectors } = await import("../src/coder-mcp.mjs");
  // Put connectors where readConnectors reads them.
  const probe = fakeBucket(); const keys = [];
  probe.get = async (k) => { keys.push(k); return null; };
  await readConnectors(probe, "u1");
  await b.put(keys[0], JSON.stringify([{ id: "c1", name: "Linear", url: "https://a" }, { id: "c2", name: "Slack", url: "https://b" }]));
  const t = { items: [task({ connectors: ["linear"] })], day: "", runs: 0 };
  const deps = { coder: async (req) => { const u = new URL(req.url); if (u.pathname === "/api/coder/projects") { await b.put("coder/u1/new1/meta.json", "{}"); return new Response(JSON.stringify({ project: { id: "new1" } })); } return new Response("{}"); } };
  assert.equal(await startTrigger({}, b, deps, { uid: "u1", email: "o@x" }, t, t.items[0], undefined, T0, true), "new1");
  assert.deepEqual(JSON.parse(b.m.get("coder/u1/new1/meta.json")).connectorsOff, ["c2"]);
});

test("the page's API: create, update, run now, run history with a status filter, list filters", async () => {
  const b = fakeBucket();
  const bad = await call(b, "POST", "", { create: { name: "x", prompt: "p", cron_expression: "*/5 * * * *", repo: "o/r" } });
  assert.equal(bad.status, 400); assert.match(bad.j.error, /once every hour/);
  const made = await call(b, "POST", "", { create: { name: "Nightly", prompt: "Review PRs", cron_expression: "7 3 * * *", repo: "o/r", connectors: [] } });
  assert.equal(made.status, 200);
  const id = made.j.created;
  assert.equal(made.j.triggers[0].initiation, "human_request");
  assert.deepEqual(made.j.triggers[0].connectors, []);
  const up = await call(b, "POST", "", { trigger: id, update: { name: "Nightly 2", run_once_at: "2026-12-01T17:00:00Z" } });
  assert.equal(up.j.triggers[0].name, "Nightly 2");
  assert.equal(up.j.triggers[0].cron_expression, null);
  assert.equal((await call(b, "POST", "", { trigger: id, update: { cron_expression: "* * * * *" } })).status, 400);
  const sent = [];
  const deps = { coder: async (req) => { const u = new URL(req.url); sent.push(u.pathname); if (u.pathname === "/api/coder/projects") { await b.put("coder/u1/new1/meta.json", "{}"); return new Response(JSON.stringify({ project: { id: "new1" } })); } return new Response("{}"); } };
  assert.equal((await call(b, "POST", "", { trigger: id, run: true })).status, 503);
  await call(b, "POST", "", { trigger: id, run: true, text: "alert body" }, deps);
  assert.deepEqual(sent, ["/api/coder/projects", "/api/coder/projects/new1/message"]);
  const runs = await call(b, "GET", "?trigger=" + id + "&runs=1");
  assert.equal(runs.j.data.length, 1); assert.equal(runs.j.data[0].status, "SUCCEEDED"); assert.equal(runs.j.data[0].session_id, "new1");
  assert.equal((await call(b, "GET", "?trigger=" + id + "&runs=1&status=failed")).j.data.length, 0);
  assert.equal((await call(b, "GET", "?trigger=trig_zzzzzzzzzzzz&runs=1")).status, 404);
  assert.equal((await call(b, "GET", "?enabled=false")).j.triggers.length, 0);
  assert.equal((await call(b, "GET", "?recurring=false")).j.triggers.length, 1);
  assert.equal((await readTriggers(b, "u1")).items.length, 1);
  assert.deepEqual(runRow({ at: T0, result: "skipped", why: "cap" }).status, "SKIPPED");
});

test("the page adds a GitHub event source and a web address with the chat tool's own checks", async () => {
  const b = fakeBucket();
  const id = (await call(b, "POST", "", { create: { name: "PRs", prompt: "Review", cron_expression: "7 3 * * *", repo: "o/r" } })).j.created;
  const bad = await call(b, "POST", "", { trigger: id, addGithub: { repo: "o/r", events: ["push"], filters: [{ field: "author", operator: "equals", value: "x" }] } });
  assert.equal(bad.status, 400); assert.match(bad.j.error, /pull request events only/);
  const gh = await call(b, "POST", "", { trigger: id, addGithub: { repo: "o/r", events: ["pull_request.opened"], filters: [{ field: "is_draft", operator: "equals", value: false }] } });
  assert.equal(gh.status, 200); assert.equal(gh.j.added.source, "github");
  assert.equal(JSON.parse(b.m.get("coder/trigger-gh/o__r.json")).length, 1);
  const hk = await call(b, "POST", "", { trigger: id, addHook: true });
  assert.equal(hk.status, 200); assert.match(hk.j.added.url, /\/api\/coder\/trigger-hook\/hook_/);
  assert.equal((await readTriggers(b, "u1")).items[0].hooks.length, 2);
  assert.equal((await call(b, "POST", "", { trigger: id, addHook: true })).status, 200);
  assert.equal((await call(b, "POST", "", { trigger: id, addHook: true })).status, 400);
  assert.equal((await call(b, "POST", "", { trigger: "trig_zzzzzzzzzzzz", addHook: true })).status, 404);
});

test("create without connectors warns that all of them are included (changelog: /schedule warns about connectors)", () => {
  const st = cronState({ repo: "o/r" });
  assert.match(rt(st, { action: "create", body: { name: "n", prompt: "p", cron_expression: "7 3 * * *" } }).summary, /ALL of the owner's connectors/);
  assert.doesNotMatch(rt(st, { action: "create", body: { name: "n", prompt: "p", cron_expression: "7 3 * * *", connectors: [] } }).summary, /ALL/);
});
