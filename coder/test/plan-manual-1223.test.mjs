// MANUAL PICKED AFTER A PLAN APPROVED WITH AUTO STAYS (2026-12-23): the switch of a turn long over no longer takes the chat back to
// Auto, also when a save of a turn answered without when the mode was picked. (In the real app: tools-app-planmode.mjs.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const UI = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const cut = (from, to) => { const i = UI.indexOf(from); assert.ok(i > 0, from); return UI.slice(i, UI.indexOf(to, i)); };
const plan = { type: "mode", by: "plan", mode: "auto", at: 100 };
const modeOf = (S) => new Function("S", "localModeList", "taskChatMode", "chatPlanKept", "folderMode", "localStartMode", cut("  function localChatMode() {", "\n  /** The chat's mode as it is now") + "\nreturn localChatMode();")(S, () => ["default", "plan", "auto"].map((id) => ({ id })), () => "", () => false, () => "default", () => "auto");

test("PM1 a plan approved turns ago says nothing about the turn going on; one approved in it does", () => {
  const events = [plan, { type: "done" }, { type: "user" }];
  assert.equal(modeOf({ project: {}, running: true, localTurnFrom: 2, events }), "default");
  assert.equal(modeOf({ project: {}, running: true, localTurnFrom: 0, events: [plan] }), "auto");
  assert.equal(modeOf({ project: { localModeSet: true, mode: "default", modeAt: 200 }, running: true, localTurnFrom: 0, events: [plan] }), "default", "picked since");
});
test("PM2 a save of a turn keeps the mode picked in the open chat, and when", () => {
  const S = { project: { id: "a", localModeSet: true, mode: "default", modeAt: 200 } };
  new Function("S", "ltOn", "syncEntry", "draw", cut("  function lsApplied(", "\n  function lsLater") + "\nlsApplied('a', { id: 'a', title: 'T', mode: 'auto' });")(S, () => true, () => {}, () => {});
  assert.deepEqual(S.project, { id: "a", title: "T", mode: "default", modeAt: 200, localModeSet: true });
});
