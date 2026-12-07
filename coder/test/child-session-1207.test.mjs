// The AI's commands carry a child-session tag (owner, 2026-12-07; Claude Code's CLAUDE_CODE_CHILD_SESSION=1), under Coder's
// name and Claude Code's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coderMarks } from "../container/server.mjs";
test("CS1 every command's marks say it was started by the AI: GOFARTHER_CODER_CHILD_SESSION=1 and CLAUDE_CODE_CHILD_SESSION=1", () => {
  for (const m of [coderMarks("c1", "", "", { local: true }), coderMarks("", "", "")]) {
    assert.equal(m.GOFARTHER_CODER_CHILD_SESSION, "1");
    assert.equal(m.CLAUDE_CODE_CHILD_SESSION, "1");
  }
});
