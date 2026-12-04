// THE SCHEDULE FORM'S MODEL PICKER (owner, 2026-12-01: "more models are coming"): each cloud scheduled task keeps an optional
// `model` (none = Default), checked against the chat's own list (CODER_MODELS); a run starts its chat with that model and
// effort; the page's form shows "Model · Effort" in the Instructions box's footer and Edit fills it in.
// No model calls: runs go to a fake deps.coder.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkTrigger, cronLimits, cronState, cronTool, cronResult, cleanTrigger, triggerView, modelOf, CRON_TOOLS } from "../container/coder-schedule.mjs";
import { CODER_MODELS } from "../container/coder-model.mjs";
import { schedulesRoute, readTriggers, runTriggersNow, applyCronTurn } from "../src/coder-schedules.mjs";

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const M = CODER_MODELS[0].id;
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
const base = { name: "News", cron_expression: "7 9 * * *", prompt: "summarize the news" };

test("checkTrigger: a listed model is kept, Default is none, an unknown one is refused", () => {
  assert.equal(checkTrigger({ ...base, model: M }, T0).model, M);
  assert.equal("model" in checkTrigger(base, T0), false);
  for (const d of [null, "", "default"]) assert.equal("model" in checkTrigger({ ...base, model: d }, T0), false);
  assert.throws(() => checkTrigger({ ...base, model: "gpt-9" }, T0), /body\.model: one of grok-4\.7/);
  // Update: left out keeps it; null clears it.
  const old = checkTrigger({ ...base, model: M }, T0);
  assert.equal(checkTrigger({ name: "N2" }, T0, cronLimits(), old).model, M);
  assert.equal("model" in checkTrigger({ model: null }, T0, cronLimits(), old), false);
  // A kept model no longer on the list reads as Default (the task is not lost).
  assert.equal(modelOf(undefined, "gone-1"), "");
  const kept = cleanTrigger({ id: "trig_aaaaaaaaaaaa", ...checkTrigger(base, T0), model: "gone-1", at: T0 });
  assert.ok(kept); assert.equal("model" in kept, false);
  assert.equal(triggerView({ ...old, id: "trig_aaaaaaaaaaaa" }).model, M);
  assert.equal(triggerView({ ...checkTrigger(base, T0), id: "trig_aaaaaaaaaaaa" }).model, null);
});

test("remote_trigger takes model; its description says so", () => {
  const st = cronState({ repo: "o/r" });
  const ok = JSON.parse(cronTool(st, "remote_trigger", { action: "create", body: { ...base, model: M } }, T0));
  assert.equal(JSON.parse(ok.json).model, M);
  const bad = JSON.parse(cronTool(st, "remote_trigger", { action: "create", body: { ...base, name: "B", model: "nope" } }, T0));
  assert.notEqual(bad.status, 200);
  assert.match(CRON_TOOLS.find((t) => t.function.name === "remote_trigger").function.description, /model\? \(a model id/);
});

async function pageSetup() {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  const go = async (body) => schedulesRoute(new Request("https://x/api/coder/schedules", { method: "POST", body: JSON.stringify(body) }), env, "u1", "a@b.c", new URL("https://x/api/coder/schedules"), T0);
  return { bucket, env, go };
}

test("the page's create and update: model saved, refused when unknown, cleared with null", async () => {
  const { bucket, go } = await pageSetup();
  assert.equal((await go({ create: { ...base, model: "nope" } })).status, 400);
  const r = await go({ create: { ...base, model: M, effort: "medium" } });
  assert.equal(r.status, 200);
  const v = await r.json();
  assert.equal(v.triggers[0].model, M);
  assert.equal(v.triggers[0].effort, "medium");
  const id = v.triggers[0].id;
  assert.equal((await go({ trigger: id, update: { model: "nope" } })).status, 400);
  const u = await (await go({ trigger: id, update: { name: "News 2", model: null } })).json();
  assert.equal(u.triggers[0].model, null);
  assert.equal((await readTriggers(bucket, "u1")).items[0].model, undefined);
});

test("a run starts its chat's message with the task's model and effort (Default sends none)", async () => {
  const { bucket, env, go } = await pageSetup();
  const calls = [];
  const deps = { coder: async (req) => { const body = await req.json(); calls.push({ url: req.url, body }); return new Response(JSON.stringify(req.url.endsWith("/projects") ? { project: { id: "newchat1" } } : { ok: true }), { status: 200 }); } };
  const a = (await (await go({ create: { ...base, repo: null, model: M, effort: "high" } })).json()).triggers[0].id;
  await runTriggersNow(env, bucket, deps, "u1", "a@b.c", [a], T0);
  const sent = calls.find((c) => /\/message$/.test(c.url));
  assert.ok(sent);
  assert.equal(sent.body.model, M);
  assert.equal(sent.body.effort, "high");
  calls.length = 0;
  const b = (await (await go({ create: { ...base, name: "Plain", repo: null } })).json()).triggers.find((x) => x.name === "Plain").id;
  await runTriggersNow(env, bucket, deps, "u1", "a@b.c", [b], T0 + 120e3);
  const sent2 = calls.find((c) => /\/message$/.test(c.url));
  assert.ok(sent2);
  assert.equal("model" in sent2.body, false);
});

test("a machine's update without model keeps none it cleared (applyCronTurn)", async () => {
  const { bucket, env, go } = await pageSetup();
  const id = (await (await go({ create: { ...base, model: M } })).json()).triggers[0].id;
  const st = cronState({ triggers: (await readTriggers(bucket, "u1")).items });
  cronTool(st, "remote_trigger", { action: "update", trigger_id: id, body: { model: null } }, T0);
  await applyCronTurn(env, bucket, "u1", "a@b.c", "c1", cronResult(st), "", T0);
  assert.equal((await readTriggers(bucket, "u1")).items[0].model, undefined);
});

test("the page: Model · Effort in the Instructions footer, from MODELS; Edit fills it; save sends it; Runs with shows it", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.match(js, /<div class="cd-sc-ifoot">' \+ sel1\('id="cdScfModel" aria-label="Model"', modelChoices\(f\.model\), f\.model\) \+ '<span class="cd-sc-idot"[^>]*>·<\/span>' \+ sel1\('id="cdScfEffort"/);
  assert.match(js, /const modelChoices = \(cur\) => \{ const l = \[\['', 'Default · ' \+ MODELS\[0\]\.name\], \.\.\.MODELS\.map/);
  assert.match(js, /model: x\.model \|\| '', effort: x\.effort/);
  assert.match(js, /if \(v\('Model'\)\) form\.model = v\('Model'\)\.value;/);
  assert.match(js, /\.\.\.\(f\.model \? \{ model: f\.model \} : \{\}\)/);
  assert.match(js, /model: f\.model \|\| null, /);
  assert.match(js, /ri\(ICON\.sliders, modelName\(x\.model\) \+ ' · '/); // (no environment since 2026-12-04)
  assert.equal((js.match(/grok-4\.7/g) || []).length, 1, "one fallback list only");
  assert.match(css, /#gfApp \.cd-sc-ifoot \.cd-sc-idot \{/);
});
