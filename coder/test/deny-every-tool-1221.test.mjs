// A TYPED RULE NAMES A TOOL BY EITHER NAME, FOR EVERY TOOL (2026-12-21; findings SC1, OC5 and PG9 of the tool-by-tool tests).
// A deny rule `CronCreate`, `ScheduleWakeup`, `ArtifactData`, `ArtifactComments`, `read_chat` ... was dropped when the turn's
// rules were read (coder-perms.mjs parseRule had no rule for those names), while it still set the Permissions page's row aside,
// so the call ran, in Manual with no card. Claude Code: "Deny rules always take precedence". This loops over every tool that
// has a Claude Code name in Coder (coder-hooks.mjs CC_TOOL, filled in by the modules that add tools) and every name on the
// Permissions page's rows, and checks that a whole-tool rule under Claude Code's name or Coder's own is kept and matches the
// tool, as coder-agent.mjs checks it (toolDenied: wholeRule or plainToolRule on ccTool(name)), for deny, ask and allow; that it
// matches no other tool; and that it sets the tool's row aside on the Permissions page. The runner-level checks are the dry
// suites: sched-limits-1221 (sched-deny), chats-limits-1221 (perms-deny) and pages-limits-1221 (data-deny, comments-deny).
import { test } from "node:test";
import assert from "node:assert/strict";
import "../container/coder-agent.mjs";
import { CC_TOOL, ccTool } from "../container/coder-hooks.mjs";
import { parseRule, wholeRule, plainToolRule, plainRuleText, toolRuleName } from "../container/coder-perms.mjs";
import { TOOL_ROWS, applyToolChoices, startingChoices } from "../container/coder-toolchoices.mjs";

const kept = (r) => !!parseRule(r) || plainRuleText(r);
const hits = (rules, kind, name) => !!(wholeRule(rules, kind, ccTool(name)) || plainToolRule(rules, kind, ccTool(name)));
// (Every tool: CC_TOOL's keys, and the rows' names that are a tool's own, not a connector's wildcard.)
const TOOLS = [...new Set([...Object.keys(CC_TOOL), ...TOOL_ROWS.filter((r) => !r.shellRow).flatMap((r) => r.rules).filter((n) => !/[*(]/.test(n))])];

test("every mapped tool: a deny, ask or allow rule by Claude Code's name or Coder's is kept and names that tool", () => {
  assert.ok(TOOLS.length > 80, TOOLS.length + " tools");
  const bad = [];
  for (const name of TOOLS) {
    const cc = ccTool(name);
    for (const written of [...new Set([cc, name])]) {
      if (!kept(written)) { bad.push(written + ": dropped"); continue; }
      for (const kind of ["deny", "ask", "allow"]) if (!hits({ allow: [], ask: [], deny: [], [kind]: [written] }, kind, name)) bad.push(kind + " " + written + " misses " + name);
      if (!/^mcp__/.test(written) && !hits({ deny: [written + "(*)"] }, "deny", name)) bad.push("deny " + written + "(*) misses " + name);
    }
  }
  assert.deepEqual(bad, []);
});

test("the four findings' tools by name: CronCreate, ScheduleWakeup, ArtifactData, ArtifactComments, read_chat, stop_chat, rename_peer_chat, open_in_split_view", () => {
  for (const [name, cc] of [["cron_create", "CronCreate"], ["schedule_wakeup", "ScheduleWakeup"], ["page_data", "ArtifactData"], ["page_comments", "ArtifactComments"], ["read_chat", "read_chat"], ["stop_chat", "stop_chat"], ["rename_peer_chat", "rename_peer_chat"], ["open_in_split_view", "open_in_split_view"], ["cron_list", "CronList"], ["cron_delete", "CronDelete"], ["remote_trigger", "RemoteTrigger"], ["create_scheduled_task", "create_scheduled_task"]]) {
    assert.equal(ccTool(name), cc);
    assert.equal(plainToolRule({ deny: [cc] }, "deny", cc), cc, cc);
    assert.equal(plainToolRule({ deny: [name] }, "deny", cc), name, name);
  }
});

test("a rule on one tool names no other", () => {
  const wrong = [];
  for (const name of TOOLS) {
    const cc = ccTool(name);
    if (/^mcp__/.test(cc) || parseRule(cc)) continue;
    for (const other of TOOLS) if (toolRuleName(ccTool(other)) !== toolRuleName(cc) && plainToolRule({ deny: [cc] }, "deny", ccTool(other))) wrong.push(cc + " -> " + other);
  }
  assert.deepEqual(wrong, []);
  // (Words that are no tool of Coder's stay unknown rules, as before.)
  for (const r of ["NoSuchTool", "cronCreate", "cron-create", "CronCreate(x)"]) assert.equal(plainRuleText(r), false, r);
});

test("the Permissions page: a typed rule by either name sets the tool's row aside, and the rule refuses the tool", () => {
  for (const [row, names] of [["croncreate", ["CronCreate", "cron_create"]], ["schedulewakeup", ["ScheduleWakeup", "schedule_wakeup"]], ["page-data", ["ArtifactData", "page_data"]], ["page-comments", ["ArtifactComments", "page_comments"]], ["readchat", ["read_chat"]], ["opensplitview", ["open_in_split_view"]]]) {
    for (const n of names) {
      const r = applyToolChoices({ allow: [], ask: [], deny: [n] }, startingChoices(), { starting: false });
      assert.ok(r.toolChoices.aside.includes(row), row + " aside for " + n);
      assert.ok(hits(r, "deny", n), n);
    }
  }
});
