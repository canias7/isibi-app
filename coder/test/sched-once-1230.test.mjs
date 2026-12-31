// A SCHEDULED CLOUD TASK STARTS ONCE (2026-12-30; src/coder-schedules.mjs startTrigger): a tick cut off after the run was started and before
// that was written down (the Worker replaced, the storage away) opened a second chat and did the work twice. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { say, put } from "./fixtures/cloud-rig.mjs";

const KEY = "coder/u1/triggers.json";
const going = async (f) => { const r = await ghRig(); r.answer = () => say("Hi."); try { await f(r); } finally { r.stop(); } };
const make = async (r, more = {}) => { const x = await r.json("schedules", { method: "POST", body: { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *", ...more } } }); assert.equal(x.status, 200, JSON.stringify(x)); };
const due = async (r) => { const t = r.bucket.read(KEY); for (const x of t.items) if (x.enabled && x.next) { x.next = Date.now() - 60_000; if (x.once) x.once = x.next; } await put(r, KEY, t); await put(r, "coder/trigger-due/u1.json", { ...r.bucket.read("coder/trigger-due/u1.json"), next: 1 }); };
const settle = async (r) => { await r.tick(); await r.settle(); await r.tick(); };
const chats = (r) => r.keys("coder/u1/").filter((k) => /\/meta\.json$/.test(k)).map((k) => r.bucket.read(k));
/** The tasks' list can't be written until the ticks had `n` tries at it. */
const cut = (r, n = 1) => { const real = r.bucket.put; let left = n; r.bucket.put = async (k, v, o) => { if (k === KEY && left > 0) { left--; throw new Error("cut off"); } return real.call(r.bucket, k, v, o); }; return () => { r.bucket.put = real; return n - left; }; };

for (const [name, more] of [["with no repository", {}], ["on a repository", { repo: REPO }], ["meant to run once", { cron_expression: undefined, run_once_at: new Date(Date.now() + 3600_000).toISOString() }]])
  test("SO1 cut off before its run was written down, " + name + ": one chat, one message, and its history has the run", () => going(async (r) => {
    await make(r, more); await due(r); const back = cut(r);
    await settle(r); await settle(r); assert.ok(back() >= 1, "the first tick was cut off"); await settle(r);
    assert.equal(chats(r).length, 1, "one chat"); assert.equal(r.seen.length, 1, "one turn");
    const it = r.bucket.read(KEY).items[0]; assert.deepEqual(it.runs.map((x) => x.result), ["started"]); assert.equal(it.runs[0].chat, chats(r)[0].id);
    assert.ok(more.run_once_at ? it.enabled === false && !it.next : it.next > Date.now());
  }));

test("SO2 the next day's run is a new chat, and Run now pressed again is one each", () => going(async (r) => {
  await make(r); await due(r); await settle(r);
  await due(r); const t = r.bucket.read(KEY); t.items[0].next -= 5000; await put(r, KEY, t); await settle(r);
  assert.equal(chats(r).length, 2);
  for (let i = 0; i < 2; i++) assert.equal((await r.json("schedules", { method: "POST", body: { trigger: t.items[0].id, run: true } })).status, 200);
  await settle(r); await settle(r); assert.equal(chats(r).length, 4); assert.equal(r.seen.length, 4);
}));

test("SO5 two looks at the clock at once (one answered too late, and the next came): one chat, one turn, and the run is in the history once (2026-12-31)", () => going(async (r) => {
  await make(r); await due(r); const { runCoderCrons } = await import("../src/coder-schedules.mjs"), { handleCoder } = await import("../src/coder-routes.mjs");
  const coder = (q, user) => handleCoder(q, r.env, {}, { ...r.deps, resolveUser: async () => user }), look = (now) => runCoderCrons(r.env, { cloud: true, only: () => true, coder }, now);
  await Promise.all([look(Date.now()), look(Date.now() + 1000)]); await settle(r);
  assert.equal(chats(r).length, 1); assert.equal(r.seen.length, 1); assert.deepEqual(r.bucket.read(KEY).items[0].runs.map((x) => x.result), ["started"]);
}));
