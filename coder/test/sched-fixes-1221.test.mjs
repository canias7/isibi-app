// THE SCHEDULING FINDINGS SC2-SC7, FIXED 2026-12-21 (docs/tool-by-tool.md, the scheduling section), on the runner's own code
// (container/coder-schedule.mjs); SC1 is test/deny-every-tool-1221.test.mjs, SC8 and the page's side sched-limits-1221 SL2/SL4.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cronState, cronTool, cronWords, checkWakeup, jitterMs, nextCron, PROMPT_MAX, CRON_CREATE_DESCRIPTION, LOCAL_CRON_DESCRIPTIONS } from "../container/coder-schedule.mjs";

const T0 = Date.UTC(2026, 11, 21, 10, 7);
const json = (s) => JSON.parse(String(s).split("\n").pop());

test("SC2: a step the hour or the day doesn't divide is named by when it runs", () => {
  assert.equal(cronWords("*/90 * * * *"), "every hour at :00");
  assert.equal(cronWords("*/60 * * * *"), "every hour at :00");
  assert.equal(cronWords("0 */30 * * *"), "every day at 00:00 UTC");
  assert.equal(cronWords("0 */24 * * *"), "every day at 00:00 UTC");
  assert.equal(cronWords("*/90 9 * * *"), "every day at 09:00 UTC");
  assert.equal(cronWords("*/7 * * * *"), "cron “*/7 * * * *” (UTC)");
  assert.equal(cronWords("*/5 * * * *"), "every 5 minutes");
  assert.equal(cronWords("*/1 * * * *"), "every minute");
  assert.equal(cronWords("0 */2 * * *"), "every 2 hours at :00");
  const st = cronState({ local: true });
  assert.equal(json(cronTool(st, "cron_create", { cron: "*/90 * * * *", prompt: "p" }, T0)).humanSchedule, "every hour at :00");
});

test("SC3: a new one-shot's answer lists up to 10 other one-shots not yet run (session-only), as Claude Code's otherOneShots", () => {
  const st = cronState({ local: true });
  const first = json(cronTool(st, "cron_create", { cron: "33 9 22 12 *", prompt: "first", recurring: false }, T0));
  assert.equal(first.otherOneShots, undefined, "none before it");
  cronTool(st, "cron_create", { cron: "*/10 * * * *", prompt: "recurring" }, T0);
  cronTool(st, "cron_create", { cron: "34 9 22 12 *", prompt: "kept", recurring: false, durable: true }, T0);
  const second = cronTool(st, "cron_create", { cron: "35 9 22 12 *", prompt: "second", recurring: false }, T0);
  assert.deepEqual(json(second).otherOneShots, [{ id: first.id, humanSchedule: "Dec 22 at 09:33 UTC", prompt: "first" }]);
  assert.match(second, new RegExp("Other one-shot jobs still to run: " + first.id));
  for (let k = 0; k < 12; k++) cronTool(st, "cron_create", { cron: (40 + k) + " 9 22 12 *", prompt: "o" + k, recurring: false }, T0);
  const last = json(cronTool(st, "cron_create", { cron: "59 9 22 12 *", prompt: "last", recurring: false }, T0));
  assert.equal(last.otherOneShots.length, 10, "up to 10");
  assert.equal(json(cronTool(st, "cron_create", { cron: "1 * * * *", prompt: "r" }, T0)).otherOneShots, undefined, "only for a one-shot");
});

test("SC4: a local chat's answers name no cloud caps; the paused cloud chats' still do", () => {
  const local = cronState({ local: true }), cloud = cronState({});
  const a = cronTool(local, "cron_create", { cron: "13 11 * * *", prompt: "p" }, T0);
  assert.doesNotMatch(a, /effort|scheduled runs an hour/);
  assert.match(a, /while this chat is idle and the desktop app is open/);
  const w = cronTool(local, "schedule_wakeup", { delaySeconds: 300, reason: "r", prompt: "/loop x", noop: false }, T0);
  assert.doesNotMatch(w, /effort|runs an hour/);
  assert.match(cronTool(cloud, "cron_create", { cron: "13 11 * * *", prompt: "p" }, T0), /at effort low; at most 100 scheduled runs an hour here/);
  assert.doesNotMatch(LOCAL_CRON_DESCRIPTIONS.cron_create, /effort|runs an hour/);
  assert.doesNotMatch(LOCAL_CRON_DESCRIPTIONS.schedule_wakeup, /effort|runs an hour/);
});

test("SC5: schedule_wakeup with noop or reason left out is scheduled anyway; delaySeconds and prompt are still needed", () => {
  const w = checkWakeup({ delaySeconds: 300, prompt: "/loop x" }, T0);
  assert.equal(w.noop, false); assert.equal(w.reason, ""); assert.equal(w.at, T0 + 300_000);
  const st = cronState({ local: true });
  const said = cronTool(st, "schedule_wakeup", { delaySeconds: 300, prompt: "/loop x" }, T0);
  assert.match(said, /^Next wake-up in 300s, at 2026-12-21 10:12 UTC\. /);
  assert.ok(st.wakeup && st.wakeup.at === T0 + 300_000);
  assert.match(cronTool(cronState({}), "schedule_wakeup", { prompt: "/loop x" }, T0), /^Error: delaySeconds/);
  assert.match(cronTool(cronState({}), "schedule_wakeup", { delaySeconds: 60 }, T0), /^Error: prompt/);
  assert.match(CRON_CREATE_DESCRIPTION, /5 minutes early/);
});

test("SC6: a prompt over 4,000 characters is refused in words, nothing scheduled; 4,000 is kept whole", () => {
  for (const [name, args] of [["cron_create", { cron: "17 9 * * *" }], ["schedule_wakeup", { delaySeconds: 300, reason: "r", noop: false }]]) {
    const st = cronState({ local: true });
    const said = cronTool(st, name, { ...args, prompt: "p".repeat(4500) }, T0);
    assert.match(said, /^Error: prompt: 4,500 characters, over the 4,000 a scheduled prompt can have; nothing was scheduled/);
    assert.equal(st.adds.length, 0); assert.equal(st.wakeup, undefined);
    const ok = cronState({ local: true });
    cronTool(ok, name, { ...args, prompt: "q".repeat(PROMPT_MAX) }, T0);
    assert.equal((name === "cron_create" ? ok.adds[0] : ok.wakeup).prompt.length, PROMPT_MAX);
  }
});

test("SC7: a one-shot on :00, :15, :30 or :45 can run up to 5 minutes early, never before it was made", () => {
  const ids = Array.from({ length: 300 }, (_, k) => ((k * 2654435761) >>> 0).toString(16).padStart(8, "0"));
  for (const m of [0, 15, 30, 45]) {
    const cron = m + " 9 * * *", next = nextCron(cron, T0);
    const j = ids.map((id) => jitterMs(id, cron, next, false));
    assert.ok(Math.min(...j) >= -300_000 && Math.min(...j) < -280_000 && Math.max(...j) <= 0, ":" + m);
  }
  assert.ok(ids.every((id) => jitterMs(id, "16 9 * * *", nextCron("16 9 * * *", T0), false) === 0));
  // (Made two minutes before its :15: set to run no earlier than now.)
  const st = cronState({ local: true }), now = Date.UTC(2026, 11, 21, 9, 13);
  for (let k = 0; k < 20; k++) assert.ok(json(cronTool(st, "cron_create", { cron: "15 9 21 12 *", prompt: "x" + k, recurring: false }, now)).nextFireAt >= now);
});
