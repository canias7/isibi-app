// Re-check of helpers against Claude Code's subagents (2026-12-01).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { backgroundOf } from "../container/coder-agents.mjs";

// sub-agents.md: "If you set the CLAUDE_CODE_DISABLE_BACKGROUND_TASKS environment variable to `1` ..., Claude waits for
// subagents to finish before it continues."
test("RH1201a: background tasks off makes every helper run in the foreground", () => {
  assert.equal(backgroundOf(undefined, null, false, true), false);
  assert.equal(backgroundOf(true, null, false, true), false);
  assert.equal(backgroundOf(undefined, { background: true }, false, true), false);
});
test("RH1201b: unchanged otherwise (main chat: background; helper: waits; asked wins)", () => {
  assert.equal(backgroundOf(undefined, null, false), true);
  assert.equal(backgroundOf(undefined, null, true), false);
  assert.equal(backgroundOf(false, { background: true }, false), true); // ("even when Claude asks to wait for it", read 2026-12-22)
  assert.equal(backgroundOf(undefined, { background: true }, true), true);
});
test("RH1201c: the chat passes its background-off switch to the agent calls and forks", () => {
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agent, /env: deps\.spawnEnv \|\| \{\}, noBg: noBg === true,/);
  const agents = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
  assert.equal((agents.match(/backgroundOf\(args\.run_in_background, (?:def|null), k\.isSub, k\.noBg === true\)/g) || []).length, 2);
});
