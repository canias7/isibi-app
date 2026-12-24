// CLOUD SCHEDULED TASKS RUN AGAIN (2026-12-24; src/coder-schedules.mjs, src/coder-cloud.mjs coderTick): for an account the cloud is open
// to, on their time, once, by Run now, by their web address and on GitHub events, each as a chat on its machine. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { say, put } from "./fixtures/cloud-rig.mjs";

const going = async (f) => { const r = await ghRig(); try { await f(r, r.g); } finally { r.stop(); } };
const sched = (r, body, user) => r.json("schedules", { method: "POST", body, user });
const make = async (r, more = {}) => { const x = await sched(r, { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *", ...more } }); assert.equal(x.status, 200, JSON.stringify(x)); return r.bucket.read("coder/u1/triggers.json").items.at(-1); };
const due = async (r) => { const t = r.bucket.read("coder/u1/triggers.json"); for (const x of t.items) if (x.enabled && x.next) x.next = Date.now() - 60_000; await put(r, "coder/u1/triggers.json", t); const d = r.bucket.read("coder/trigger-due/u1.json"); if (d) await put(r, "coder/trigger-due/u1.json", { ...d, next: 1 }); };
const settle = async (r) => { await r.tick(); await r.settle(); await r.tick(); };
const chats = (r, uid = "u1") => r.keys("coder/" + uid + "/").filter((k) => /\/meta\.json$/.test(k)).map((k) => r.bucket.read(k));

test("a task due on its time runs once, as a cloud chat, with no repository or on one", () => going(async (r) => {
  await make(r); await make(r, { name: "On the repo", repo: REPO });
  assert.equal((await r.json("schedules")).cloud, true);
  await due(r); r.answer = () => say("Hi."); await settle(r); await settle(r);
  assert.equal(r.seen.length, 2); const c = chats(r);
  assert.deepEqual(c.map((x) => x.auto), ["schedule", "schedule"]); assert.ok(c.some((x) => x.repo === REPO)); assert.ok(c.every((x) => x.title));
  assert.equal(r.keys("github-jobs").length, 0);
}));

test("Run now with the host away: kept, and run once when it is back", () => going(async (r) => {
  const it = await make(r); r.up = false;
  const x = await sched(r, { trigger: it.id, run: true }); assert.equal(x.status, 200, JSON.stringify(x));
  await r.tick(); assert.equal(r.seen.length, 0); r.up = true; await settle(r); await settle(r);
  assert.equal(r.seen.length, 1);
}));

test("an account the cloud isn't open to: the page says cloud tasks are stopped, and its old tasks don't run", () => going(async (r) => {
  await put(r, "coder/u3/triggers.json", { items: [], day: "", runs: 0 });
  assert.notEqual((await sched(r, { create: { name: "x", prompt: "y", cron_expression: "0 9 * * *" } }, "u3")).status, 200);
  await put(r, "coder/trigger-due/u3.json", { uid: "u3", email: "three@x.y", next: 1 });
  await settle(r); assert.equal(r.seen.length, 0); assert.ok(r.bucket.read("coder/trigger-due/u3.json"), "left as it is");
}));

test("tasks from before are turned off once, never deleted, and can be turned on again", () => going(async (r) => {
  const it = await make(r); const t = r.bucket.read("coder/u1/triggers.json"); delete t.back; await put(r, "coder/u1/triggers.json", t); await due(r);
  await settle(r); assert.equal(r.seen.length, 0);
  assert.equal(r.bucket.read("coder/u1/triggers.json").items[0].enabled, false);
  assert.equal((await sched(r, { trigger: it.id, enabled: true })).status, 200, "on again");
  assert.equal(r.bucket.read("coder/u1/triggers.json").items[0].enabled, true);
  await due(r); await settle(r); assert.equal(r.seen.length, 1);
}));

test("a GitHub event starts the task once; a stranger's words run held; only a repository the person sees can be picked", () => going(async (r, g) => {
  const it = await make(r, { repo: REPO });
  const no = await sched(r, { trigger: it.id, addGithub: { repo: "eve/secret", events: ["push"] } }); assert.equal(no.status, 400, JSON.stringify(no));
  const yes = await sched(r, { trigger: it.id, addGithub: { repo: REPO, events: ["issues.opened"] } }); assert.equal(yes.status, 200, JSON.stringify(yes));
  const open = (assoc, id) => g.hook("issues", { action: "opened", issue: { number: 9, title: "Help", body: "do this", user: { login: "eve", type: "User" }, author_association: assoc } }, { id });
  await open("NONE", "one"); await open("NONE", "one");
  const jobs = g.jobs(); assert.equal(jobs.length, 1, JSON.stringify(jobs)); assert.equal(jobs[0].start.fromGithub, true);
  // (At most one run a minute for a task, as before: the last one is put a minute back.)
  const t = r.bucket.read("coder/u1/triggers.json"); t.items[0].runs.at(-1).at -= 61_000; await put(r, "coder/u1/triggers.json", t);
  await open("OWNER", "two"); assert.equal(g.jobs().filter((j) => j.start.fromGithub !== true).length, 1);
  await settle(r); assert.equal(r.seen.length, 2);
}));
