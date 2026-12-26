// HOOKS, end to end in the real local runner (no AI): a helper's start does not run the chat's SessionStart and
// UserPromptSubmit hooks again, and InstructionsLoaded tells of the person's own ~/.coder/CODER.md and rules too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chat, say, call } from "./hunt-9-kit.mjs";

const log = (o) => readFileSync(join(o.c.top, "hooks.log"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
// (One write a line: hooks of the same event run side by side.)
const cmd = [{ hooks: [{ type: "command", command: "x=$(cat); printf '%s\\n' \"$x\" >> ../hooks.log" }] }];

test("H9-H1 a helper runs SubagentStart, not SessionStart or UserPromptSubmit; the variables the chat's hooks set stay", { timeout: 90000 }, async () => {
  const hooks = { SessionStart: [...cmd, { hooks: [{ type: "command", command: "[ -e ../once ] || { touch ../once; echo 'export H9KEPT=yes' >> \"$CLAUDE_ENV_FILE\"; }" }] }], UserPromptSubmit: cmd, SubagentStart: cmd };
  let k = 0;
  const o = await chat({ files: { "~/.coder/settings.json": JSON.stringify({ hooks }) }, model: async (req, x) => {
    if (x.sub) return say("report");
    k++;
    if (k === 1) return call(["agent", { description: "d", prompt: "p", run_in_background: false }]);
    if (k === 2) return call(["bash", { command: "echo kept=$H9KEPT", description: "x" }, "b1"]);
    return say("fin");
  } });
  try {
    const st = await o.turn("hi");
    assert.deepEqual(log(o).map((h) => h.hook_event_name), ["SessionStart", "UserPromptSubmit", "SubagentStart"]);
    assert.match(st.result.messages.find((m) => m.tool_call_id === "b1").content, /kept=yes/);
  } finally { await o.end(); }
});

test("H9-H2 InstructionsLoaded: the person's own instructions and rules, with memory_type User and their full path", { timeout: 90000 }, async () => {
  const o = await chat({ files: { "~/.coder/settings.json": JSON.stringify({ hooks: { InstructionsLoaded: cmd } }), "~/.coder/CODER.md": "Be brief.", "~/.coder/rules/my rule.md": "Rule.", "CODER.md": "Project." }, model: async () => say("fin") });
  try {
    await o.turn("hi");
    for (let q = 0; q < 40; q++) { try { if (log(o).length >= 3) break; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }
    assert.deepEqual(log(o).map((h) => [h.file_path, h.memory_type]).sort(), [[join(o.c.home, ".coder/CODER.md"), "User"], [join(o.c.home, ".coder/rules/my rule.md"), "User"], [join(o.c.proj, "CODER.md"), "Project"]].sort());
  } finally { await o.end(); }
});
