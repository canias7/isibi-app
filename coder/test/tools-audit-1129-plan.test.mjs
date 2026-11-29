// TOOLS AUDIT, 2026-11-29: the worktree tools under blockWritesOutsideWorkingDirectories, plan mode's workflow with
// subagents, and ask_user's preview format. A scripted AI (no model is called).
import test from "node:test";
import assert from "node:assert/strict";
import { runCoder, WORKTREE_TOOL_NAMES, WORKTREE_BLOCKED } from "../container/coder-agent.mjs";
import { planModeNote } from "../container/coder-plan.mjs";
import { ASK_USER_DESCRIPTION, ASK_USER_PROPERTIES } from "../container/coder-askuser.mjs";

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; const seen = []; return { seen, send: async (req) => { seen.push(req); return steps[Math.min(i++, steps.length - 1)]; } }; };
const names = (req) => (req.tools || []).map((t) => t.function && t.function.name);

test("A1 blockWritesOutsideWorkingDirectories on: enter_worktree and exit_worktree are not offered, and a call is refused", async () => {
  const s = scripted([say("", [call("enter_worktree", { name: "one" })]), say("done")]);
  let execs = 0;
  await runCoder({ send: s.send, exec: async () => { execs++; return { code: 0, output: "" }; }, emit: () => {}, toolSearch: "false" }, { text: "go", writeBlock: true });
  for (const req of s.seen) for (const n of WORKTREE_TOOL_NAMES) assert.ok(!names(req).includes(n), n);
  const tool = s.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
  assert.ok(tool.some((c) => c === WORKTREE_BLOCKED), tool.join("\n"));
  assert.equal(execs, 0);
});

test("A2 the setting off: the worktree tools are still there (tool search off)", async () => {
  const s = scripted([say("done")]);
  await runCoder({ send: s.send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, toolSearch: "false" }, { text: "go" });
  const all = s.seen.flatMap(names);
  assert.ok(all.includes("enter_worktree") && all.includes("exit_worktree"), all.join(","));
});

test("A3 plan mode with the agent tool: Claude Code's subagent workflow (Explore, then Plan)", () => {
  const on = planModeNote({ agents: true });
  assert.match(on, /Launch up to 3 Explore agents IN PARALLEL/);
  assert.match(on, /Critical: In this phase you should only use the Explore subagent type/);
  assert.match(on, /Launch Plan agent\(s\)/);
  assert.match(on, /Read the critical files identified by agents/);
  assert.doesNotMatch(on, /Read and explore the relevant files directly/);
  const file = planModeNote({ agents: true, file: "/p/plan.md" });
  assert.match(file, /Explore agents/);
});

test("A4 plan mode without the agent tool keeps the solo workflow", () => {
  const off = planModeNote();
  assert.match(off, /Read and explore the relevant files directly/);
  assert.doesNotMatch(off, /Explore agents/);
});

test("A5 ask_user: the description has the preview format the preview input points to", () => {
  const preview = ASK_USER_PROPERTIES.questions.items.properties.options.items.properties.preview.description;
  assert.match(preview, /See the tool description for the expected content format/);
  assert.match(ASK_USER_DESCRIPTION, /Preview feature:/);
  assert.match(ASK_USER_DESCRIPTION, /rendered as markdown in a monospace box/);
  assert.match(ASK_USER_DESCRIPTION, /only supported for single-select questions/);
});

// Tools audit round 2 (2026-11-29): a skill's shell: powershell runs its !`cmd` blocks through PowerShell.
test("TA-PS skill shell: powershell is wired to the PowerShell runner", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(src, /const psSkill = sk\.shell === "powershell";/);
  assert.match(src, /psSkill \? psCommand\(cmd/);
  assert.match(src, /psSkill\s*\?\s*psDecision\(cmd/);
});
