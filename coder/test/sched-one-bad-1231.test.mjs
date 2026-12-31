// ONE ACCOUNT'S LIST THAT CAN'T BE READ (2026-12-31; src/coder-schedules.mjs runCoderCrons): the minute goes on with the others. Before, everybody whose
// account came after it in the list had no cloud tasks at all, minute after minute. No AI call, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSchedule } from "../container/gloopy-schedule.mjs";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { readSchedules, writeSchedules, addSchedule, runGloopySchedules, GLOOPY_CHAT } from "../src/gloopy-schedules.mjs";
import { readTriggers, writeTriggers, readCrons, writeCrons, runCoderCrons } from "../src/coder-schedules.mjs";
import { checkTrigger, checkCron, triggerNext } from "../container/coder-schedule.mjs";

const NOW = Date.UTC(2026, 11, 31, 8), MIN = 60_000;
const task = (n) => { const it = { ...checkTrigger({ name: "Task " + n, prompt: "go", cron_expression: "7 9 * * *" }, NOW), id: "trig_" + String(n).padStart(12, "0"), at: NOW, enabled: true, runs: [], hooks: [] }; it.next = triggerNext(it, NOW); return it; };

test("SB1 the first account's tasks can't be read: the second one's task runs, and the first one's when it can be read again", async () => {
  const b = bucketOf(), env = { CODER_BUCKET: b }, ran = []; let at = 0;
  for (const [i, u] of ["a1", "b2", "c3"].entries()) { const t = await readTriggers(b, u); t.back = true; t.items.push(task(i + 1)); await writeTriggers(b, u, u + "@x.y", t); at = t.items[0].next; }
  const get = b.get.bind(b); let away = true; b.get = async (k, ...a) => { if (away && k === "coder/a1/triggers.json") throw new Error("storage error"); return get(k, ...a); };
  const deps = { cloud: true, only: () => true, coder: async (q) => { ran.push(new URL(q.url).pathname); return Response.json({ ok: true, id: "p" + ran.length }); } };
  await runCoderCrons(env, deps, at + 1000).catch((e) => ran.push("stopped: " + e.message));
  const runs = async (u) => { const r = JSON.parse(await (await get("coder/" + u + "/triggers.json")).text()).items[0].runs; return r.length; };
  assert.deepEqual([await runs("a1"), await runs("b2"), await runs("c3")], [0, 1, 1]);
  away = false; await runCoderCrons(env, deps, at + MIN); assert.deepEqual([await runs("a1"), await runs("b2"), await runs("c3")], [1, 1, 1]);
});

test("SB2 the small note of when to look can't be read: the others' tasks and chat timers go on", async () => {
  const b = bucketOf(), env = { CODER_BUCKET: b }, sent = []; let at = 0;
  for (const u of ["a1", "b2"]) { await b.put("coder/" + u + "/c1/meta.json", JSON.stringify({ id: "c1", status: "idle" })); const t = await readCrons(b, u, "c1"); t.items.push(checkCron({ prompt: "look " + u, cron: "7 9 * * *" }, NOW)); await writeCrons(b, u, u + "@x.y", "c1", t); at = Math.max(at, t.items[0].fire ?? t.items[0].next); }
  const get = b.get.bind(b); b.get = async (k, ...a) => { if (k === "coder/cron-due/a1/c1.json") throw new Error("storage error"); return get(k, ...a); };
  const deps = { cloud: true, only: () => true, coder: async (q) => { sent.push((await q.json()).text); return Response.json({ ok: true }); } };
  await runCoderCrons(env, deps, at + 1000).catch(() => {}); assert.equal(sent.length, 1); assert.match(sent[0], /look b2/);
});

test("SB3 the same for Mates: one person's note can't be read, the others' schedules run", async () => {
  const b = bucketOf(), env = { CODER_BUCKET: b }, sent = []; let at = 0;
  for (const u of ["a1", "b2"]) { await b.put("coder/" + u + "/" + GLOOPY_CHAT + "/meta.json", JSON.stringify({ id: GLOOPY_CHAT, kind: "gloopy", status: "idle" })); const d = await readSchedules(b, u); const r = addSchedule(d, checkSchedule({ name: "Morning " + u, task: "look " + u, time_zone: "UTC", every: "day", time: "09:07" }, NOW), NOW); assert.ok(!r.error, JSON.stringify(r)); await writeSchedules(b, u, u + "@x.y", d); at = d.items[0].next; }
  const get = b.get.bind(b), key = [...b.m.keys()].find((k) => /due/.test(k) && /a1/.test(k)); assert.ok(key); b.get = async (k, ...a) => { if (k === key) throw new Error("storage error"); return get(k, ...a); };
  const deps = { coder: async (q) => { if (q.method === "POST") sent.push((await q.json()).text); return Response.json({ ok: true }); } };
  await runGloopySchedules(env, deps, at + 1000).catch(() => {}); assert.equal(sent.length, 1); assert.match(sent[0], /look b2/);
});
