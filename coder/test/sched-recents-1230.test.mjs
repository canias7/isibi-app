// A CLOUD TASK'S RECENTS SAY HOW EACH RUN WENT (2026-12-30; src/coder-schedules.mjs settleRuns): every run that had been sent off read Done,
// while its chat still worked, had broken off, was stopped or had never begun. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig } from "./fixtures/github-stand-in.mjs";
import { say, put } from "./fixtures/cloud-rig.mjs";

const KEY = "coder/u1/triggers.json", OLD = Date.now() - 4 * 86_400_000;
const going = async (f) => { const r = await ghRig(); r.answer = () => say("Hi."); try { await f(r); } finally { r.stop(); } };
const sched = (r, body) => r.json("schedules", body ? { method: "POST", body } : {});
const make = async (r) => { const x = await sched(r, { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *" } }); assert.equal(x.status, 200, JSON.stringify(x)); return x.created; };
/** What the list says of the task's last run, what its own page says, and what is kept. */
const said = async (r, id) => { const l = (await sched(r)).triggers.find((x) => x.id === id), all = await r.json("schedules?runs=1&trigger=" + id), kept = r.bucket.read(KEY).items.find((x) => x.id === id).runs.at(-1); return { list: l.runs[0], page: all.data[0], kept, warn: l.history_warning, last: l.last_run.status, counts: l.run_counts }; };
const run = async (r, id) => { assert.equal((await sched(r, { trigger: id, run: true })).status, 200); };

test("SR1 running while it works, then done; archived after: cancelled, in the list and on its page", () => going(async (r) => {
  const id = await make(r); r.hold = () => true; await run(r, id); let s = await said(r, id);
  assert.equal(s.list.now, true, "sent off, and not over"); assert.equal(s.page.now, true); assert.equal(s.last, "RUNNING");
  r.tick(); await r.gate(); s = await said(r, id); assert.equal(s.list.now, true, "working"); assert.equal(s.kept.open, true);
  r.open(); await r.settle(); s = await said(r, id);
  assert.equal(s.list.now, undefined); assert.equal(s.list.result, "started"); assert.equal(s.page.status, "SUCCEEDED"); assert.equal(s.page.now, undefined); assert.equal(s.kept.open, undefined); assert.equal(s.warn, null);
  const chat = s.list.chat; await put(r, "coder/u1/" + chat + "/meta.json", { ...r.meta(chat), archived: true }); s = await said(r, id);
  assert.equal(s.list.result, "cancelled"); assert.equal(s.page.status, "CANCELLED");
}));

test("SR2 it broke off: failed, with why; what is written in its chat later changes nothing. Stopped by the person: cancelled", () => going(async (r) => {
  const id = await make(r);
  for (const [end, result, status] of [[{ type: "error", text: "The AI could not be reached." }, "failed", "FAILED"], [{ type: "stopped" }, "cancelled", "CANCELLED"]]) {
    await run(r, id); const chat = r.bucket.read(KEY).items[0].runs.at(-1).chat; for (const k of r.keys("github-jobs")) await r.bucket.delete(k);
    await put(r, "coder/u1/" + chat + "/events.json", [{ at: Date.now(), type: "user", text: "say hi" }, { at: Date.now() + 1, ...end }, { at: Date.now() + 2, type: "user", text: "again" }, { at: Date.now() + 3, type: "done" }]);
    await put(r, "coder/u1/" + chat + "/meta.json", { ...r.meta(chat), status: "idle", turn: 2 });
    const s = await said(r, id); assert.equal(s.list.result, result); assert.equal(s.page.status, status); assert.equal(s.kept.result, result);
    if (result === "failed") { assert.equal(s.list.why, "The AI could not be reached."); assert.match(s.warn, /The last run failed\. The AI could not be reached/); assert.equal(s.counts.failed, 1); } else assert.equal(s.warn, null);
  }
}));

test("SR3 it could never begin: failed, and its chat says why too, not an empty chat called done", () => going(async (r) => {
  const id = await make(r); await run(r, id); const chat = r.bucket.read(KEY).items[0].runs.at(-1).chat;
  const f = r.keys("github-jobs")[0]; assert.ok(f); const coder = r.bucket.read(f); await put(r, f, { ...coder, start: { ...coder.start, text: "x".repeat(200_001) } }); // (a message the chat refuses)
  await r.tick(); await r.tick(); assert.equal(r.keys("github-jobs").length, 0);
  assert.match(r.events(chat).at(-1).text, /^Coder could not start: /); const s = await said(r, id); assert.equal(s.list.result, "failed"); assert.match(s.list.why, /^Coder could not start: /);
}));

test("SR4 one that waits for the person's answer needs them, and is over when it is answered; runs from before read as they did", () => going(async (r) => {
  const id = await make(r); await run(r, id); const chat = r.bucket.read(KEY).items[0].runs.at(-1).chat; for (const k of r.keys("github-jobs")) await r.bucket.delete(k);
  await put(r, "coder/u1/" + chat + "/meta.json", { ...r.meta(chat), status: "idle", turn: 1, waiting: "question" }); await put(r, "coder/u1/" + chat + "/events.json", [{ at: Date.now(), type: "question" }, { at: Date.now(), type: "done" }]); await put(r, "coder/u1/news.json", { asks: { [chat]: Date.now() }, news: [] });
  let s = await said(r, id); assert.equal(s.list.needs, true); assert.equal(s.list.now, undefined); assert.equal(s.page.needs, true); assert.equal(s.page.now, undefined); assert.equal(s.kept.open, true);
  const t = r.bucket.read(KEY); t.items[0].runs = [{ at: OLD, result: "started", via: "schedule", chat }, { at: OLD + 1, result: "started", via: "schedule", chat, open: true }]; await put(r, KEY, t);
  await put(r, "coder/u1/" + chat + "/meta.json", { ...r.meta(chat), waiting: null, turn: 0 }); await put(r, "coder/u1/" + chat + "/events.json", []); await put(r, "coder/u1/news.json", { asks: {}, news: [] });
  const all = (await r.json("schedules?runs=1&trigger=" + id)).data; assert.deepEqual(all.map((x) => [x.status, x.why]), [["FAILED", "It never started."], ["SUCCEEDED", undefined]]);
}));
