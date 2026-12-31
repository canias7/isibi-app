// WHEN THE NEXT RUN IS, WITH TWO CHANGES AT THE SAME MOMENT (2026-12-31; src/coder-schedules.mjs writeTriggers, writeCrons): the small note that says when
// to look was written from the list as the slower one had seen it, so a task made meanwhile was late, or never ran. No AI call, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { readTriggers, writeTriggers, readCrons, writeCrons } from "../src/coder-schedules.mjs";
import { checkTrigger, checkCron, triggerNext } from "../container/coder-schedule.mjs";

const NOW = Date.UTC(2026, 11, 31, 8), U = "u1", ME = "me@x.y", CHAT = "c1";
const task = (n, hour) => { const it = { ...checkTrigger({ name: "Task " + n, prompt: "go", cron_expression: "7 " + hour + " * * *" }, NOW), id: "trig_" + String(n).padStart(12, "0"), at: NOW, enabled: true, runs: [], hooks: [] }; it.next = triggerNext(it, NOW); return it; };
const due = (b, k) => (b.read(k) || {}).next;
/** The first write (or delete) of the note `key` waits until `meanwhile` is over. */
const held = (b, key, meanwhile) => { let did = false; for (const f of ["put", "delete"]) { const real = b[f].bind(b); b[f] = async (k, ...a) => { if (k === key && !did) { did = true; await meanwhile(); } return real(k, ...a); }; } };

test("SD1 a task for this morning made while one for this evening is being saved: the look is this morning's", async () => {
  const b = bucketOf(), KEY = "coder/trigger-due/" + U + ".json"; await writeTriggers(b, U, ME, Object.assign(await readTriggers(b, U), { back: true }));
  held(b, KEY, async () => { const t = await readTriggers(b, U); t.items.push(task(2, 9)); await writeTriggers(b, U, ME, t); });
  const t = await readTriggers(b, U); t.items.push(task(1, 20)); await writeTriggers(b, U, ME, t);
  assert.equal(b.read("coder/" + U + "/triggers.json").items.length, 2); assert.equal(due(b, KEY), task(2, 9).next);
});

test("SD2 the last task turned off while a new one is made: the new one's time is there", async () => {
  const b = bucketOf(), KEY = "coder/trigger-due/" + U + ".json"; const first = await readTriggers(b, U); first.back = true; first.items.push(task(1, 20)); await writeTriggers(b, U, ME, first);
  held(b, KEY, async () => { const t = await readTriggers(b, U); t.items.push(task(2, 9)); await writeTriggers(b, U, ME, t); });
  const t = await readTriggers(b, U); t.items[0].enabled = false; t.items[0].next = null; await writeTriggers(b, U, ME, t);
  assert.equal(due(b, KEY), task(2, 9).next);
});

test("SD3 a chat's timers: one set while another is being saved", async () => {
  const b = bucketOf(), KEY = "coder/cron-due/" + U + "/" + CHAT + ".json", timer = (h) => checkCron({ prompt: "p", cron: "7 " + h + " * * *" }, NOW), early = timer(9);
  held(b, KEY, async () => { const t = await readCrons(b, U, CHAT); t.items.push(early); await writeCrons(b, U, ME, CHAT, t); });
  const t = await readCrons(b, U, CHAT); t.items.push(timer(20)); await writeCrons(b, U, ME, CHAT, t);
  assert.equal(b.read("coder/" + U + "/" + CHAT + "/crons.json").items.length, 2); assert.equal(due(b, KEY), early.fire);
});
