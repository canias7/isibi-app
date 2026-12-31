// A CLOUD TASK THAT COULD NOT RUN SAYS SO (2026-12-30; src/coder-schedules.mjs tellNotRun): it made no chat, so nothing told the person, who
// found out only on the Schedule page. One notification, not one for each time. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { say, put } from "./fixtures/cloud-rig.mjs";

const KEY = "coder/u1/triggers.json";
const going = async (f) => { const r = await ghRig(); r.answer = () => say("Hi."); try { await f(r); } finally { r.stop(); } };
const make = async (r, more = {}) => { const x = await r.json("schedules", { method: "POST", body: { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *", ...more } } }); assert.equal(x.status, 200, JSON.stringify(x)); };
const change = async (r, f) => { const t = r.bucket.read(KEY); f(t.items[0]); await put(r, KEY, t); };
const due = async (r) => { await change(r, (x) => { x.next = Date.now() - 60_000; }); await put(r, "coder/trigger-due/u1.json", { ...r.bucket.read("coder/trigger-due/u1.json"), next: 1 }); };
const told = (r) => ((r.bucket.read("coder/u1/news.json") || {}).news || []);
const says = (r) => told(r).map((n) => JSON.stringify(n));

test("SN1 its chat can't be opened: told once with why, again only for another reason; Run now, where the person sees it, tells nothing", () => going(async (r) => {
  await make(r); await change(r, (x) => { x.env = "env-gone1234"; });
  await due(r); await r.tick(); assert.equal(told(r).length, 1, JSON.stringify(told(r))); assert.match(says(r)[0], /“Daily” did not run/); assert.match(says(r)[0], /Its environment couldn't be found or used\./);
  await due(r); await r.tick(); await due(r); await r.tick(); assert.equal(told(r).length, 1, "once"); assert.equal(r.bucket.read(KEY).items[0].runs.length, 3);
  await r.json("schedules", { method: "POST", body: { trigger: r.bucket.read(KEY).items[0].id, run: true } }); assert.equal(told(r).length, 1);
  await change(r, (x) => { delete x.env; x.chat = "gone-chat"; }); await due(r); await r.tick(); assert.equal(told(r).length, 2); assert.match(says(r)[1], /is gone/);
}));

test("SN2 GitHub is disconnected: told at the first run it skips, and when the task turns off three days later", () => going(async (r) => {
  await make(r, { repo: REPO }); await r.bucket.delete("coder/u1/github.json"); for (const k of r.keys("coder/u1/").filter((x) => /github/.test(x))) await r.bucket.delete(k);
  await due(r); await r.tick(); await due(r); await r.tick();
  const it = () => r.bucket.read(KEY).items[0]; assert.deepEqual([...new Set(it().runs.map((x) => x.why))], ["GitHub is disconnected"], JSON.stringify(it().runs)); assert.equal(told(r).length, 1); assert.match(says(r)[0], /GitHub is disconnected/);
  await change(r, (x) => { x.ghOff = Date.now() - 73 * 3600_000; }); await due(r); await r.tick(); assert.equal(it().enabled, false); assert.equal(told(r).length, 2); assert.match(says(r)[1], /turned off after 72 hours/);
}));

test("SN3 a run that starts tells nothing of the kind", () => going(async (r) => {
  await make(r); await due(r); await r.tick(); await r.settle(); assert.ok(!says(r).some((x) => /did not run/.test(x)));
}));

test("SN2b (2026-12-31) its repository taken away while GitHub is disconnected: it runs, and no longer says it will turn off", () => going(async (r) => {
  await make(r, { repo: REPO }); await r.bucket.delete("coder/u1/github.json"); for (const k of r.keys("coder/u1/").filter((x) => /github/.test(x))) await r.bucket.delete(k);
  const see = async () => (await r.json("schedules")).triggers[0]; await due(r); await r.tick(); assert.match((await see()).history_warning, /this task turns off after 72 hours/);
  await r.json("schedules", { method: "POST", body: { trigger: (await see()).id, update: { repo: "" } } }); assert.match((await see()).history_warning, /^This didn't run .* GitHub is disconnected$/);
  await due(r); await r.tick(); const t = await see(); assert.equal(t.history_warning, null, "it ran"); assert.equal(t.enabled, true);
  await r.json("schedules", { method: "POST", body: { trigger: t.id, update: { repo: REPO } } }); await due(r); await r.tick(); assert.match((await see()).history_warning, /^GitHub is disconnected\. Reconnect/); assert.ok(Date.now() - r.bucket.read(KEY).items[0].ghOff < 60_000, "its three days begin now");
}));
