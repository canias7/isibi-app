// CLOUD TASKS WHILE SOMETHING ELSE HAPPENS (2026-12-30; src/coder-schedules.mjs): changed, paused or deleted in the very moment a run starts,
// many at the same minute, another account asking, and an account deleted. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig } from "./fixtures/github-stand-in.mjs";
import { say, put } from "./fixtures/cloud-rig.mjs";
import { accountDeleteRoute } from "../src/coder-account-delete.mjs";

const KEY = "coder/u1/triggers.json", DUE = "coder/trigger-due/u1.json";
const going = async (f) => { const r = await ghRig(); r.answer = () => say("Hi."); try { await f(r); } finally { r.stop(); } };
const ask = (r, body, user) => r.json("schedules", { ...(body ? { method: "POST", body } : {}), ...(user ? { user } : {}) });
const make = async (r, name = "Daily") => { const x = await ask(r, { create: { name, prompt: "say hi", cron_expression: "0 9 * * *" } }); assert.equal(x.status, 200, JSON.stringify(x)); return x.created; };
const due = async (r) => { const t = r.bucket.read(KEY); for (const x of t.items) x.next = Date.now() - 60_000; await put(r, KEY, t); await put(r, DUE, { ...r.bucket.read(DUE), next: 1 }); };
const chats = (r) => r.keys("coder/u1/").filter((k) => /\/meta\.json$/.test(k)).map((k) => r.bucket.read(k));
/** `f` once, just as the run's chat is being made. */
const during = (r, f) => { const real = r.bucket.put; let done = false; r.bucket.put = async (k, v, o) => { const out = await real.call(r.bucket, k, v, o); if (!done && /^coder\/u1\/[^/]+\/meta\.json$/.test(k)) { done = true; await f(); } return out; }; return () => { r.bucket.put = real; return done; }; };

test("SW1 changed, paused or deleted while its run starts: what the person did stays, and the run is in its history", () => going(async (r) => {
  for (const [body, look] of [[{ update: { name: "Weekly", prompt: "say bye" } }, (x) => x.name === "Weekly" && x.prompt === "say bye" && x.runs.length === 1], [{ enabled: false }, (x) => x.enabled === false && x.runs.length === 1], [{ remove: true }, (x) => x === undefined]]) {
    const id = await make(r); await due(r); let said = null;
    const back = during(r, async () => { said = await ask(r, { trigger: id, ...body }); });
    await r.tick(); assert.ok(back(), "the run began"); await r.settle(); await r.tick(); assert.equal(said.status, 200, JSON.stringify(said));
    const x = r.bucket.read(KEY).items.find((y) => y.id === id); assert.ok(look(x), JSON.stringify([body, x]));
    if (x) await ask(r, { trigger: id, remove: true });
  }
}));

test("SW2 eight at the same minute: each runs once, a minute or so after the other", () => going(async (r) => {
  for (let i = 0; i < 8; i++) await make(r, "Task " + i);
  await due(r); for (let i = 0; i < 14; i++) { await r.tick(); await r.settle(); }
  assert.deepEqual(r.bucket.read(KEY).items.map((x) => x.runs.filter((y) => y.result === "started").length), Array(8).fill(1)); assert.equal(chats(r).length, 8);
}));

test("SW3 another account neither sees, runs, changes nor deletes it", () => going(async (r) => {
  const id = await make(r); assert.deepEqual((await ask(r, null, "u2")).triggers, []); assert.equal((await r.json("schedules?runs=1&trigger=" + id, { user: "u2" })).status, 404);
  for (const b of [{ run: true }, { enabled: false }, { remove: true }, { update: { name: "Mine" } }]) { const x = await ask(r, { trigger: id, ...b }, "u2"); assert.ok(x.status >= 400, JSON.stringify([b, x])); }
  const x = r.bucket.read(KEY).items[0]; assert.equal(x.name, "Daily"); assert.equal(x.enabled, true); assert.equal(x.runs.length, 0); assert.equal(chats(r).length, 0);
}));

test("SW4 a deleted account's tasks are gone with it, and nothing of them runs", () => going(async (r) => {
  await make(r); await due(r);
  // (An account's real id is longer than the stand-in's: the same records under one.)
  const U = "0f3a1c5e-1111-4222-8333-944455556666", mine = () => r.keys("coder/" + U + "/").filter((k) => /\/meta\.json$/.test(k)).length, t = r.bucket.read(KEY), d = { ...r.bucket.read(DUE), uid: U };
  await r.bucket.delete(KEY); await r.bucket.delete(DUE);
  const there = async () => { await put(r, "coder/" + U + "/triggers.json", t); await put(r, "coder/trigger-due/" + U + ".json", d); };
  await there(); await r.tick(); assert.equal(mine(), 1, "it runs while the account is there");
  await there();
  const res = await accountDeleteRoute(new Request("https://x/api/coder/account/delete", { method: "POST", body: JSON.stringify({ confirm: "DELETE" }) }), r.env, r.bucket, { id: U, email: "me@x.y" }, { fetchFn: async () => new Response("{}") });
  assert.equal(res.status, 200, await res.clone().text()); assert.deepEqual(r.keys("coder/trigger-due/"), []); assert.deepEqual(r.keys("coder/github-jobs/"), []); assert.deepEqual(r.keys("coder/" + U + "/"), []);
  await r.tick(); await r.settle(); assert.equal(mine(), 0);
}));

test("SW5 one meant to run once, given a new time while its run starts: it runs again at the new time (2026-12-31)", () => going(async (r) => {
  const x = await ask(r, { create: { name: "Once", prompt: "say hi", run_once_at: new Date(Date.now() + 3600_000).toISOString() } }), id = x.created; await due(r);
  { const t = r.bucket.read(KEY); t.items[0].once = t.items[0].next; await put(r, KEY, t); }
  const later = Math.floor(Date.now() / 60_000) * 60_000 + 8 * 3600_000; let said = null;
  const back = during(r, async () => { said = await ask(r, { trigger: id, update: { run_once_at: new Date(later).toISOString() } }); });
  await r.tick(); assert.ok(back()); await r.settle(); assert.equal(said.status, 200, JSON.stringify(said));
  const it = r.bucket.read(KEY).items[0]; assert.deepEqual([it.enabled, it.ended, it.once, it.next, it.runs.length], [true, undefined, later, later, 1]); assert.equal(r.bucket.read(DUE).next, later);
}));

test("SW6 the person's change was on its way when the clock began the run: a new time and Off both hold, and the run is in its history once (2026-12-31)", () => going(async (r) => {
  // (`f` once, after the person's request has read the list and just before it writes.)
  const between = (f) => { const real = r.bucket.put; let done = false; r.bucket.put = async (k, ...a) => { if (!done && k === KEY) { done = true; await f(); } return real.call(r.bucket, k, ...a); }; return () => { r.bucket.put = real; return done; }; };
  for (const [first, body, look] of [
    [{}, { update: { cron_expression: "0 12 * * *" } }, (x) => x.enabled && x.cron === "0 12 * * *" && new Date(x.next).getUTCHours() === 12],
    [{}, { enabled: false }, (x) => x.enabled === false && x.next === null],
    [{}, { update: { prompt: "say bye" } }, (x) => x.enabled && x.prompt === "say bye" && new Date(x.next).getUTCHours() === 9 && x.next > Date.now()],
    [{ once: true }, { update: { run_once_at: new Date(Math.floor(Date.now() / 60_000) * 60_000 + 8 * 3600_000).toISOString() } }, (x) => x.enabled && x.once > Date.now() + 7 * 3600_000 && x.next === x.once],
  ]) {
    const id = first.once ? (await ask(r, { create: { name: "Once", prompt: "say hi", run_once_at: new Date(Date.now() + 3600_000).toISOString() } })).created : await make(r); await due(r);
    if (first.once) { const t = r.bucket.read(KEY); t.items[0].once = t.items[0].next; await put(r, KEY, t); }
    const back = between(() => r.tick()), said = await ask(r, { trigger: id, ...body }); assert.ok(back()); await r.settle(); assert.equal(said.status, 200, JSON.stringify(said));
    const x = r.bucket.read(KEY).items.find((y) => y.id === id); assert.ok(look(x), JSON.stringify([body, x])); assert.equal(x.runs.filter((y) => y.via === "schedule").length, 1, JSON.stringify(x.runs));
    if (x.enabled) assert.ok(r.bucket.read(DUE).next <= x.next); await ask(r, { trigger: id, remove: true });
  }
}));
