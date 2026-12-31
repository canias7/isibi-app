// A TASK CHANGED IN WORDS IN A CHAT (2026-12-31; container/coder-schedule.mjs remote_trigger, src/coder-schedules.mjs applyCronTurn): each thing it can
// have is cleared or set, and what is kept is what was asked and what Coder was told. Going back to the Default environment did nothing. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { readTriggers, writeTriggers, applyCronTurn } from "../src/coder-schedules.mjs";
import { checkTrigger, cleanTrigger, triggerNext, triggerView, cronState, cronTool, cronResult, cronLimits } from "../container/coder-schedule.mjs";

const NOW = Date.UTC(2026, 11, 31, 8), ID = "trig_aaaaaaaaaaaa";
const FULL = { name: "T", prompt: "p", cron_expression: "0 9 * * *", timezone: "UTC", environment_id: "env-1", connectors: ["Linear"], repo: "o/r", mode: "auto", notifyOn: true, notify: "when bad", persistent_session_id: "c9", initiation: "human_request" };

for (const [what, body, look] of [
  ["the Default environment", { environment_id: "default" }, (v) => v.environment_id === "default"], ["the Default environment, by null", { environment_id: null }, (v) => v.environment_id === "default"], ["another environment", { environment_id: "env-2" }, (v) => v.environment_id === "env-2"],
  ["all connectors", { connectors: "all" }, (v) => v.connectors === "all"], ["no connectors", { connectors: [] }, (v) => v.connectors.length === 0], ["no repository", { repo: "" }, (v) => v.repo === ""], ["another mode", { mode: "plan" }, (v) => v.mode === "plan"],
  ["no notification", { notifyOn: false }, (v) => v.notifyOn === false], ["its notification's words gone", { notify: "" }, (v) => v.notify === ""], ["a new chat each time", { create_new_session_on_fire: true }, (v) => v.create_new_session_on_fire === true],
  ["no time", { cron_expression: null }, (v) => v.has_schedule === false && v.next_run_at === null], ["once", { delay_minutes: 60 }, (v) => v.cron_expression === null && v.next_run_at === "2026-12-31T09:00:00.000Z"], ["off", { enabled: false }, (v) => v.enabled === false && v.next_run_at === null], ["only its name", { name: "U" }, (v) => v.name === "U" && v.environment_id === "env-1" && v.repo === "o/r"],
]) test("SV " + what + ": kept as asked, and as Coder was told", async () => {
  const b = bucketOf(), env = { CODER_BUCKET: b }, d = Object.assign(await readTriggers(b, "u"), { back: true }), it = cleanTrigger({ ...checkTrigger(FULL, NOW), id: ID, at: NOW, runs: [], hooks: [] });
  it.next = triggerNext(it, NOW); d.items.push(it); await writeTriggers(b, "u", "me@x.y", d);
  const st = cronState({ triggers: (await readTriggers(b, "u")).items, limits: cronLimits({}), base: "" }), r = JSON.parse(cronTool(st, "remote_trigger", { action: "update", trigger_id: ID, body }, NOW)); assert.equal(r.status, 200, r.json);
  await applyCronTurn(env, b, "u", "me@x.y", "", cronResult(st), "", NOW);
  const kept = triggerView((await readTriggers(b, "u")).items[0]), told = JSON.parse(r.json); assert.ok(look(kept), JSON.stringify(kept)); assert.deepEqual({ ...told, last_run: null }, { ...kept, last_run: null });
});
