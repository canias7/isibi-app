// LIMITS THAT ARE SAID: the plan's edit box takes what the runner keeps (200,000 characters), so nothing is cut unseen; one long
// instruction file is not called "the 1 files".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const S = await import("../container/server.mjs");
const { PLAN_SHOW_MAX } = await import("../container/coder-plan.mjs");

test("H9-P1 the plan's edit box and the runner have the same limit", () => {
  const box = /<textarea class="cd-perm-note cd-plan-text"[^>]*maxlength="(\d+)"/.exec(readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"));
  assert.equal(Number(box && box[1]), PLAN_SHOW_MAX);
});
test("H9-P2 the long instructions note, for one file and for more", () => {
  assert.match(S.combinedInstructionNote(600007, 1), /^The instruction file loaded is long: it comes to 600,007 characters/);
  assert.match(S.combinedInstructionNote(108000, 3), /^Instruction files are long together: the 3 files loaded come to 108,000/);
});
