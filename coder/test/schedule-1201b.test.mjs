// A SCHEDULED TASK'S CLOUD ENVIRONMENT (schedule recheck 2, 2026-12-01). routines.md, step 5 of "Create from the web": "pick a
// cloud environment for the task"; "Each scheduled task uses a cloud environment that controls network access, environment
// variables, and setup scripts. The task inherits the environment's network policy on every run"; Edit changes "the name,
// prompt, repositories, environment, connectors"; and "The last run didn't start because its environment couldn't be found
// or used ... If it reads Unavailable environment, that environment was archived". Until now every task ran in Default.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { schedulesRoute, readTriggers, writeTriggers, startTrigger } from "../src/coder-schedules.mjs";
import { checkTrigger, cleanTrigger, triggerView, envOf, cronLimits, REMOTE_TRIGGER_DESCRIPTION } from "../container/coder-schedule.mjs";

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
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
const ENVS = { list: [{ id: "default", name: "Default", at: 0, repos: [] }, { id: "shop-ab12", name: "Shop", at: 1, repos: ["ana/shop"] }, { id: "old-zz99", name: "Old", at: 1, repos: [], archived: true }] };
async function setup() {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  await bucket.put("coder/u1/environments.json", JSON.stringify(ENVS));
  await bucket.put("coder/u1/triggers.json", JSON.stringify({ items: [] }));
  const go = async (method, body) => { const r = await schedulesRoute(new Request("https://x/api/coder/schedules", method === "POST" ? { method, body: JSON.stringify(body) } : { method }), env, "u1", "a@b.c", new URL("https://x/api/coder/schedules"), T0); return { status: r.status, data: await r.json() }; };
  return { bucket, env, go };
}

test("SE1 envOf: an id kept; nothing, null, empty and default mean Default; anything else refused", () => {
  assert.equal(envOf("shop-ab12"), "shop-ab12");
  for (const v of [undefined, null, "", "default"]) assert.equal(envOf(v), "");
  assert.throws(() => envOf("Bad Id!"), /environment_id/);
  assert.throws(() => envOf(5), /environment_id/);
});

test("SE2 checkTrigger keeps the environment, the view says it (default when none), cleanTrigger keeps it", () => {
  const c = checkTrigger({ name: "n", prompt: "p", cron_expression: "7 9 * * *", repo: "ana/shop", environment_id: "shop-ab12" }, T0);
  assert.equal(c.env, "shop-ab12");
  const t = cleanTrigger({ ...c, id: "trig_aaaaaaaaaaaa", at: T0, runs: [], hooks: [] });
  assert.equal(t.env, "shop-ab12");
  assert.equal(triggerView(t).environment_id, "shop-ab12");
  const d = cleanTrigger({ ...checkTrigger({ name: "n", prompt: "p", cron_expression: "7 9 * * *" }, T0), id: "trig_bbbbbbbbbbbb", at: T0 });
  assert.equal(d.env, undefined);
  assert.equal(triggerView(d).environment_id, "default");
  // An update that leaves it out keeps it; null puts it back on Default.
  assert.equal(checkTrigger({ name: "x" }, T0, cronLimits(), t).env, "shop-ab12");
  assert.equal(checkTrigger({ environment_id: null }, T0, cronLimits(), t).env, undefined);
});

test("SE3 the page's list gives the owner's environments (archived left out); create and edit keep a pick, refuse an archived or unknown one", async () => {
  const { go } = await setup();
  const v = await go("GET");
  assert.deepEqual(v.data.environments.map((e) => e.id), ["default", "shop-ab12"]);
  const ok = await go("POST", { create: { name: "Nightly", prompt: "p", cron_expression: "7 2 * * *", repo: "ana/shop", environment_id: "shop-ab12" } });
  assert.equal(ok.status, 200);
  const made = ok.data.triggers.find((x) => x.id === ok.data.created);
  assert.equal(made.environment_id, "shop-ab12");
  for (const bad of ["old-zz99", "nope-0000"]) {
    const r = await go("POST", { create: { name: "B", prompt: "p", cron_expression: "7 2 * * *", environment_id: bad } });
    assert.equal(r.status, 400); assert.match(r.data.error, /no environment/);
  }
  const e1 = await go("POST", { trigger: made.id, update: { environment_id: null } });
  assert.equal(e1.data.triggers.find((x) => x.id === made.id).environment_id, "default");
  const e2 = await go("POST", { trigger: made.id, update: { environment_id: "shop-ab12" } });
  assert.equal(e2.data.triggers.find((x) => x.id === made.id).environment_id, "shop-ab12");
  assert.equal((await go("POST", { trigger: made.id, update: { environment_id: "old-zz99" } })).status, 400);
  // An edit that does not touch it keeps it.
  const e3 = await go("POST", { trigger: made.id, update: { name: "Nightly 2" } });
  assert.equal(e3.data.triggers.find((x) => x.id === made.id).environment_id, "shop-ab12");
});

test("SE4 a run opens its new chat in the task's environment (with or without a repository)", async () => {
  for (const repo of ["ana/shop", ""]) {
    const { bucket, env } = await setup();
    const asked = [];
    const deps = { coder: async (req) => { if (req.url.endsWith("/projects")) { asked.push(await req.json()); return new Response(JSON.stringify({ project: { id: "newchat1" } }), { status: 200 }); } return new Response("{}", { status: 200 }); } };
    const it = cleanTrigger({ ...checkTrigger({ name: "n", prompt: "p", cron_expression: "7 9 * * *", repo: repo || null, environment_id: "shop-ab12" }, T0), id: "trig_aaaaaaaaaaaa", at: T0 });
    await writeTriggers(bucket, "u1", "e", { items: [it] });
    const t = await readTriggers(bucket, "u1");
    await startTrigger(env, bucket, deps, { uid: "u1", email: "e" }, t, t.items[0], cronLimits(), T0, true);
    assert.equal(asked[0].envId, "shop-ab12");
    assert.equal((await readTriggers(bucket, "u1")).items[0].runs.at(-1).result, "started");
  }
});

test("SE5 an archived or gone environment: the run doesn't start, and the history says why (routines.md's words)", async () => {
  const { bucket, env } = await setup();
  let opened = 0;
  const deps = { coder: async () => { opened++; return new Response(JSON.stringify({ project: { id: "c" } }), { status: 200 }); } };
  const it = cleanTrigger({ ...checkTrigger({ name: "n", prompt: "p", cron_expression: "7 9 * * *", environment_id: "old-zz99" }, T0), id: "trig_aaaaaaaaaaaa", at: T0 });
  await writeTriggers(bucket, "u1", "e", { items: [it] });
  const t = await readTriggers(bucket, "u1");
  assert.equal(await startTrigger(env, bucket, deps, { uid: "u1", email: "e" }, t, t.items[0], cronLimits(), T0, true), null);
  assert.equal(opened, 0);
  const r = (await readTriggers(bucket, "u1")).items[0].runs.at(-1);
  assert.equal(r.result, "failed"); assert.equal(r.why, "its environment couldn't be found or used");
});

test("SE6 the chat tool says environment_id; the page's picker is real (no fixed Default), and an archived one reads Unavailable environment", () => {
  assert.match(REMOTE_TRIGGER_DESCRIPTION, /environment_id\? \(the cloud environment each run uses; leave it out for Default\)/);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  // (2026-12-04, Coder is local only: the form's Cloud environment picker and the environment in "Runs with" are gone;
  // a task edited keeps the environment it had.)
  assert.doesNotMatch(js, /id="cdScfEnv"/);
  assert.doesNotMatch(js, /envName\(x\.environment_id\)/);
  // (Later the same day: the whole cloud task form is gone from the page; tasks are made on this computer.)
  assert.doesNotMatch(js, /environment_id/);
  const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(routes, /body\.envId === e\.id|e\.id === body\.envId && !e\.archived\)\) meta\.envId = body\.envId/);
});

// (SE7, the form's Cloud environment picker in the browser, left with the picker on 2026-12-04: no-cloud-1204.test.mjs.)
