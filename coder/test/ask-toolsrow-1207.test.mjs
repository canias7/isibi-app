// ASKUSERQUESTION IS ALWAYS ALLOWED (the owner, 2026-12-07): its row is off the Tools page, and a saved Ask or Never for it is
// ignored. Rules written in settings still decide for it, as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SHOWN_TOOL_ROWS, applyToolChoices, cleanToolChoices, changeToolChoice } from "../container/coder-toolchoices.mjs";

test("AQ1 the AskUserQuestion row is not on the Tools page", () => {
  assert.ok(!SHOWN_TOOL_ROWS.some((r) => r.id === "askuserquestion" || r.rules.includes("AskUserQuestion")));
});

test("AQ2 a saved Never or Ask for it is ignored: it stays Always allow", () => {
  assert.deepEqual(cleanToolChoices({ askuserquestion: "deny" }), { askuserquestion: "allow", v: 2 });
  for (const v of ["deny", "ask"]) {
    const r = applyToolChoices({}, { askuserquestion: v }, { starting: true });
    assert.ok(r.allow.includes("AskUserQuestion"), v);
    assert.ok(!r.deny.includes("AskUserQuestion") && !r.ask.includes("AskUserQuestion"), v);
  }
  assert.match(changeToolChoice({}, "askuserquestion", "deny").error, /always allowed/);
});

test("AQ3 a rule the owner writes in settings still decides for it", () => {
  const r = applyToolChoices({ ask: ["AskUserQuestion"] }, {}, { starting: true });
  assert.ok(r.toolChoices.aside.includes("askuserquestion"));
  assert.ok(!r.allow.includes("AskUserQuestion"));
});
