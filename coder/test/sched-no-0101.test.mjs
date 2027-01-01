// NO ON THE CARD OF A CLOUD TASK'S RUN ENDS IT (2027-01-01): the Schedule page went on saying "Running now" for three days, then "It never
// started", and a task with a notification of its own told that it was done. Now it is cancelled, as after Stop. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig } from "./fixtures/github-stand-in.mjs";
import { say, run, put, sleep } from "./fixtures/cloud-rig.mjs";

const KEY = "coder/u1/triggers.json";
const going = async (f) => { const r = await ghRig(); let n = 0; r.answer = (q) => ((q.tools || []).length ? (n++ ? say("All read.") : run("echo hi > a.txt")) : say('{"decision":"allow","kind":"none","why":""}')); try { await f(r); } finally { r.stop(); } };
/** A daily task in Manual that is due: its chat, at its card. */
async function atCard(r, more = {}) {
  const x = await r.json("schedules", { method: "POST", body: { create: { name: "Daily", prompt: "say hi", cron_expression: "0 9 * * *", mode: "default", ...more } } }); assert.equal(x.status, 200, JSON.stringify(x));
  const t = r.bucket.read(KEY); t.items[0].next = Date.now() - 60_000; await put(r, KEY, t); await put(r, "coder/trigger-due/u1.json", { ...r.bucket.read("coder/trigger-due/u1.json"), next: 1 }); await r.tick();
  let card = null; const chat = () => (r.bucket.read(KEY).items[0].runs.at(-1) || {}).chat;
  for (let i = 0; i < 200 && !card; i++) { await sleep(40); if (!chat()) { await r.tick(); continue; } const s = await r.state(chat()); card = (s.events || []).find((e) => e.type === "permission"); }
  assert.ok(card, "it asks"); return { chat: chat(), pid: card.pid };
}
const answer = async (r, { chat, pid }, choice) => { const a = await r.json("projects/" + chat + "/answer", { method: "POST", body: { pid, choice } }); assert.equal(a.status, 200, JSON.stringify(a)); await r.until(chat); await r.tick(); };
const last = async (r) => (await r.json("schedules")).triggers[0].last_run;
const told = (r) => ((r.bucket.read("coder/u1/news.json") || {}).news || []).map((n) => n.title + ": " + n.body);

test("SCNO1 No on its card: the run is cancelled, not running for days; Yes: it is done", () => going(async (r) => {
  const c = await atCard(r); assert.equal((await last(r)).status, "RUNNING"); await answer(r, c, "no");
  assert.ok(r.events(c.chat).some((e) => e.type === "interrupted"), JSON.stringify(r.events(c.chat).map((e) => e.type))); assert.equal((await last(r)).status, "CANCELLED");
}).then(() => going(async (r) => { await answer(r, await atCard(r), "yes"); assert.equal((await last(r)).status, "SUCCEEDED"); })));

test("SCNO2 a task with a notification of its own: nothing says it is done after the No", () => going(async (r) => {
  await answer(r, await atCard(r, { notifyOn: true }), "no"); assert.deepEqual(told(r).filter((x) => /done|All read|finished/i.test(x)), []); assert.deepEqual(told(r).filter((x) => /^Daily/.test(x)), []);
}).then(() => going(async (r) => { await answer(r, await atCard(r, { notifyOn: true }), "yes"); assert.equal(told(r).filter((x) => /^Daily: All read/.test(x)).length, 1, JSON.stringify(told(r))); })));
