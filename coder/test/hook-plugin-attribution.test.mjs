// WHICH PLUGIN A BLOCK CAME FROM (owner-approved 2026-12-19; Claude Code's plugins troubleshooting, "A plugin hook blocks a tool
// call or prompt": "the error ends with `This hook comes from the <plugin> plugin.`"). Wording and layout as Claude Code 2.1.353
// printed them, tried with a UserPromptSubmit hook in `claude -p --plugin-dir` (no model call):
//   "[command hook]: no prompts today\n\nThis hook comes from the guard-plug@inline plugin."   (stderr ended with a new line)
//   "[command hook]: no newline\nThis hook comes from the …"                                   (stderr without one)
//   "[command hook]: No stderr output\nThis hook comes from the …"                             (no stderr)
//   a JSON block's reason, and a hook from settings: no plugin named.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const H = await import("../container/coder-hooks.mjs");
const S = await import("../container/server.mjs");
const one = (event, hook, run, tool = "") => H.hooksOutcome(event, [{ hook, result: H.hookResult(event, run, hook) }], { tool });
const plug = (name, id) => ({ type: "command", command: "./guard.sh", source: "plugin", plugin: name, ...(id ? { pluginId: id } : {}) });

test("a plugin's hook that blocks by exit 2 names its plugin, in Claude Code's words, for the model and in the chat", () => {
  // PreToolUse: what the model is told (blocks, and the reason).
  const o = one("PreToolUse", plug("guard", "guard@tools"), { code: 2, stdout: "", stderr: "no rm today\n" }, "Bash");
  assert.equal(o.decision, "deny");
  assert.equal(o.reason, "PreToolUse:Bash hook error: [command hook]: no rm today\n\nThis hook comes from the guard@tools plugin.");
  assert.deepEqual(o.blocks, [o.reason]);
  // UserPromptSubmit: the chat's note is built from `reason`.
  const u = one("UserPromptSubmit", plug("guard", "guard@tools"), { code: 2, stdout: "", stderr: "no prompts today\n" });
  assert.equal(u.decision, "block");
  assert.equal(u.reason, "no prompts today\n\nThis hook comes from the guard@tools plugin.");
  assert.match(u.blocks[0], /\[command hook\]: no prompts today\n\nThis hook comes from the guard@tools plugin\.$/);
  // Stderr without a new line at its end, and no stderr at all: one new line.
  assert.equal(one("PreToolUse", plug("guard", "guard@tools"), { code: 2, stdout: "", stderr: "no newline" }, "Bash").reason, "PreToolUse:Bash hook error: [command hook]: no newline\nThis hook comes from the guard@tools plugin.");
  assert.equal(one("PreToolUse", plug("guard", "guard@tools"), { code: 2, stdout: "", stderr: "" }, "Bash").reason, "PreToolUse:Bash hook error: [command hook]: No stderr output\nThis hook comes from the guard@tools plugin.");
  assert.equal(one("UserPromptSubmit", plug("guard", "guard@tools"), { code: 2, stdout: "", stderr: "" }).reason, "No stderr output\nThis hook comes from the guard@tools plugin.");
  // Stop: the feedback Coder is sent back with.
  assert.equal(one("Stop", plug("guard", "guard@tools"), { code: 2, stdout: "", stderr: "keep going\n" }).blocks[0], "Stop hook feedback:\n[command hook]: keep going\n\nThis hook comes from the guard@tools plugin.");
  // A hook with only its plugin's name (no id) is named by it.
  assert.match(one("PreToolUse", plug("guard"), { code: 2, stdout: "", stderr: "x" }, "Bash").reason, /This hook comes from the guard plugin\.$/);
});

test("a JSON block from a plugin, and any block from settings, name no plugin (as Claude Code)", () => {
  const j = one("UserPromptSubmit", plug("guard", "guard@tools"), { code: 0, stdout: JSON.stringify({ decision: "block", reason: "json says no" }), stderr: "" });
  assert.equal(j.reason, "json says no");
  assert.doesNotMatch(j.blocks.join("\n"), /comes from/);
  const d = one("PreToolUse", plug("guard", "guard@tools"), { code: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "denied by json" } }), stderr: "" }, "Bash");
  assert.equal(d.reason, "PreToolUse:Bash hook error: denied by json");
  for (const source of ["settings", "project"]) {
    const s = one("PreToolUse", { type: "command", command: "./guard.sh", source }, { code: 2, stdout: "", stderr: "nope\n" }, "Bash");
    assert.equal(s.reason, "PreToolUse:Bash hook error: [command hook]: nope");
    const p = one("UserPromptSubmit", { type: "command", command: "./guard.sh", source }, { code: 2, stdout: "", stderr: "nope\n" });
    assert.equal(p.reason, "nope");
    assert.doesNotMatch(p.blocks.join("\n"), /comes from/);
  }
  assert.equal(H.pluginNote({ source: "settings" }, { reason: "x", stderrNl: true }), "");
});

test("each loaded hook keeps its plugin; two plugins that block are each named correctly", () => {
  const root = mkdtempSync(join(tmpdir(), "hookattr-"));
  const block = (msg) => ({ PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo " + msg + " >&2; exit 2" }] }] });
  const list = S.hooksForTurn(root, { hooks: block("mine") }, { plugins: [
    { plugin: "alpha", id: "alpha@market-one", hooks: block("a") },
    { plugin: "beta", id: "beta@market-two", hooks: block("b") },
  ] });
  assert.equal(list.length, 3);
  assert.equal(list[0].plugin, undefined);
  assert.deepEqual(list.slice(1).map((h) => [h.plugin, h.pluginId]), [["alpha", "alpha@market-one"], ["beta", "beta@market-two"]]);
  const runs = list.map((hook, i) => ({ hook, result: H.hookResult("PreToolUse", { code: 2, stdout: "", stderr: ["mine", "a", "b"][i] + "\n" }, hook) }));
  const o = H.hooksOutcome("PreToolUse", runs, { tool: "Bash" });
  assert.deepEqual(o.blocks, [
    "PreToolUse:Bash hook error: [command hook]: mine",
    "PreToolUse:Bash hook error: [command hook]: a\n\nThis hook comes from the alpha@market-one plugin.",
    "PreToolUse:Bash hook error: [command hook]: b\n\nThis hook comes from the beta@market-two plugin.",
  ]);
});
