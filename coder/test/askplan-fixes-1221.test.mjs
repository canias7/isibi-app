// THE "ASKING YOU" AND "PLANS" FIXES OF 2026-12-21 (docs/tool-by-tool.md, findings AY1, AY2, PM1 and PM2):
// notify and send_user_file checked against Claude Code's schemas (PushNotification, SendUserFile) before any hook;
// exit_plan_mode refused while the plan file is not written or blank (Claude Code 2.1.352); plan mode's note with
// exit_plan_mode denied hands the plan over in the reply even when the chat has a plan file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inputCheckFor, checkNotifyInput, checkSendUserFileInput } from "../container/coder-inputs.mjs";
import { checkPlanInput, planFileMissing, planModeNote, planModeSparse, planKind } from "../container/coder-plan.mjs";

test("AY1: notify's input as Claude Code's PushNotification takes it", () => {
  assert.equal(inputCheckFor("notify"), checkNotifyInput);
  assert.deepEqual(checkNotifyInput({ message: "Tests done", status: "proactive" }), { args: { message: "Tests done", status: "proactive" } });
  assert.deepEqual(checkNotifyInput({ message: "no status" }), { args: { message: "no status" } });
  // (An empty message is still the tool's own refusal, later.)
  assert.deepEqual(checkNotifyInput({ message: "" }), { args: { message: "" } });
  const urgent = checkNotifyInput({ message: "x", status: "urgent" });
  assert.match(urgent.error, /^error: InputValidationError: \[/);
  assert.match(urgent.error, /"path": \[\n\s+"status"\n\s+\]/);
  assert.equal(urgent.quiet, true);
  assert.equal(checkNotifyInput({ message: "x", status: "proactive", title: "Hi" }).error, "error: InputValidationError: PushNotification failed due to the following issue:\nAn unexpected parameter `title` was provided");
  assert.equal(checkNotifyInput({ message: 42 }).error, "error: InputValidationError: PushNotification failed due to the following issue:\nThe parameter `message` type is expected as `string` but provided as `number`");
  assert.equal(checkNotifyInput({}).error, "error: InputValidationError: PushNotification failed due to the following issue:\nThe required parameter `message` is missing");
  // (Gloopy's own notify is not Claude Code's.)
  assert.deepEqual(checkNotifyInput({ message: "x", title: "t" }, { who: "Gloopy" }), { args: { message: "x", title: "t" } });
});

test("AY2: send_user_file's input as Claude Code's SendUserFile takes it", () => {
  assert.equal(inputCheckFor("send_user_file"), checkSendUserFileInput);
  const good = { files: ["a.txt"], caption: "c", status: "normal", display: "attach" };
  assert.deepEqual(checkSendUserFileInput(good), { args: good });
  assert.deepEqual(checkSendUserFileInput({ files: ["a.txt"], status: "proactive" }).args.status, "proactive");
  // (An empty list is still the tool's own refusal: "files must name at least one file".)
  assert.ok(checkSendUserFileInput({ files: [], status: "normal" }).args);
  assert.equal(checkSendUserFileInput({ files: "a.txt", status: "normal" }).error, "error: InputValidationError: SendUserFile failed due to the following issue:\nThe parameter `files` type is expected as `array` but provided as `string`");
  assert.match(checkSendUserFileInput({ files: ["a.txt"] }).error, /^error: InputValidationError: [\s\S]*"status"[\s\S]*expected one of \\"normal\\"\|\\"proactive\\"/);
  assert.match(checkSendUserFileInput({ files: ["a.txt"], status: "urgent" }).error, /^error: InputValidationError: [\s\S]*"status"/);
  assert.match(checkSendUserFileInput({ files: ["a.txt"], status: "normal", display: "inline" }).error, /^error: InputValidationError: [\s\S]*"display"[\s\S]*\\"render\\"\|\\"attach\\"/);
  assert.equal(checkSendUserFileInput({ files: ["a.txt"], status: "normal", note: "x" }).error, "error: InputValidationError: SendUserFile failed due to the following issue:\nAn unexpected parameter `note` was provided");
  assert.equal(checkSendUserFileInput({ files: [7], status: "normal" }).error, "error: InputValidationError: SendUserFile failed due to the following issue:\nThe parameter `files[0]` type is expected as `string` but provided as `number`");
  // (Not quiet: send_user_file has a step in the chat.)
  assert.equal(checkSendUserFileInput({ files: "a", status: "normal" }).quiet, undefined);
});

test("PM1: exit_plan_mode refused while the plan file is not written or blank (Claude Code 2.1.352)", () => {
  const file = "/home/me/.coder/projects/p/c.plans/add-a-greeting-calm-otter.md";
  const want = { error: "error: No plan file found at " + file + ". Please write your plan to this file before calling exit_plan_mode." };
  assert.deepEqual(planFileMissing(file), want.error);
  assert.deepEqual(checkPlanInput({}, { mode: "plan", file, text: null }), want);
  assert.deepEqual(checkPlanInput({}, { mode: "plan", file, text: "" }), want);
  assert.deepEqual(checkPlanInput({}, { mode: "plan", file, text: " \n\t\n" }), want);
  assert.deepEqual(checkPlanInput({ plan: "# P", planFilePath: file }, { mode: "plan", file, text: "# P" }), { args: { plan: "# P", planFilePath: file } });
  // (Out of plan mode, that refusal first, as before.)
  assert.match(checkPlanInput({}, { mode: "auto", file, text: null }).error, /You are not in plan mode/);
  // (With no plan file at all, the plan as `plan`, as before.)
  assert.match(checkPlanInput({}, { mode: "plan", noFile: true }).error, /Pass the whole plan/);
  assert.deepEqual(checkPlanInput({ plan: "# P" }, { mode: "plan", noFile: true }), { args: { plan: "# P" } });
});

test("PM2: with exit_plan_mode denied, plan mode's note never says to call it, plan file or not", () => {
  const file = "/home/me/.coder/projects/p/c.plans/x.md";
  for (const exists of [true, false]) {
    const n = planModeNote({ file, exists, exitOffered: false });
    assert.doesNotMatch(n, /exit_plan_mode/);
    assert.match(n, /## Plan File Info:/);
    assert.match(n, /### Phase 5: Hand Over To The Owner\nWhen your plan is final, end your turn with it\./);
  }
  assert.match(planModeNote({ file, exists: true }), /### Phase 5: Call exit_plan_mode\n/);
  assert.doesNotMatch(planModeSparse({ file, exitOffered: false }), /exit_plan_mode/);
  assert.match(planModeSparse({ file, exitOffered: false }), /Read-only except plan file \(.+\)\. Follow 5-phase workflow\. When the plan is final, give it in your reply\. Only the owner can end plan mode/);
  assert.match(planModeSparse({ file }), /End turns with ask_user \(for clarifications\) or exit_plan_mode/);
  // (A change of where the plan goes makes the next reminder whole.)
  assert.equal(planKind({ file, exitOffered: true }), "file");
  assert.equal(planKind({ file, exitOffered: false }), "file-reply");
  assert.equal(planKind({ exitOffered: true }), "exit");
  assert.equal(planKind({ exitOffered: false }), "reply");
});

// O-PM1 (2026-12-21, option C): the voice's approve_plan takes an optional mode; with none, the chat goes back to its mode
// before planning (never the voice's New chat picker), and a chat that is not open gets /mode before the approval.
import { readFileSync } from "node:fs";
test("O-PM1: approve_plan's mode, or the chat's mode before planning; /mode first for a chat that is not open", async () => {
  const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const src = ui.slice(ui.indexOf("  function vmPlanYes("), ui.indexOf("  async function vmAnswer("));
  const make = ({ sched = "", folder = "", autoOff = false } = {}) => new Function("S", "vmChats", "schedModeOf", "folderMode", "localStartMode", src + "\nreturn vmPlanYes;")(
    { autoOff }, () => [{ id: "c1", folder: "/f" }], () => sched, () => folder, () => (autoOff ? "default" : "auto"));
  assert.equal(make({ folder: "default" })("c1"), "acceptEdits", "Manual before planning: back to Manual");
  assert.equal(make({ folder: "auto" })("c1"), "auto", "Auto before planning: back to Auto");
  assert.equal(make({})("c1"), "auto", "nothing kept: the start mode (Auto)");
  assert.equal(make({ autoOff: true })("c1"), "acceptEdits", "auto mode off in Settings: Manual");
  assert.equal(make({ folder: "default" })("c1", "auto"), "auto", "the person said Auto");
  assert.equal(make({ folder: "auto" })("c1", "manual"), "acceptEdits", "the person said Manual");
  assert.equal(make({ folder: "default", autoOff: true })("c1", "auto"), "acceptEdits", "Auto turned off: never Auto");
  assert.equal(make({ sched: "auto", folder: "default" })("c1"), "auto", "a scheduled task's chat: its task's mode");
  // (Never the New chat picker any more; the page's plan answers both go through vmPlanYes.)
  assert.doesNotMatch(ui, /vmOwnPick\(a\.pick\)\.mode === 'auto' && !S\.autoOff \? 'auto' : 'acceptEdits'/);
  assert.match(ui, /if \(op === 'plan'\) return vmAnswer\(id, a\.accept === true \? vmPlanYes\(id, a\.mode\) : 'no'/);
  assert.match(ui, /if \(ch === 'accept' \|\| ch === 'reject'\) return vmAnswer\(id, ch === 'accept' \? vmPlanYes\(id, a\.mode\) : 'no'/);
  // (A chat that is not open: its mode to the runner first, then the approval, as the open chat's card does.)
  const ans = ui.slice(ui.indexOf("  async function vmAnswer("), ui.indexOf("  async function vmDo("));
  assert.ok(ans.indexOf("ltCall(id, 'POST', '/mode', { mode: want })") > 0 && ans.indexOf("ltCall(id, 'POST', '/mode', { mode: want })") < ans.indexOf("ltCall(id, 'POST', '/answer'"));
  assert.match(ans, /keepChatPlan\(id, false\)/);
  // The voice's tool.
  const { createRequire } = await import("node:module");
  const T = createRequire(import.meta.url)("../desktop/voice-tools.js");
  const def = (T.voiceToolDefs ? T.voiceToolDefs("") : []).find((t) => t.name === "approve_plan");
  assert.ok(def, "approve_plan offered");
  assert.deepEqual(def.parameters.properties.mode.enum, ["auto", "manual"]);
  assert.deepEqual(def.parameters.required, ["accept"]);
  assert.match(def.parameters.properties.mode.description, /Left out, the chat goes back to the mode it had before planning/);
});
