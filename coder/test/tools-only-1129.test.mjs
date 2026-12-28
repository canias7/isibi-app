// THE TOOLS PAGE SHOWS ONLY TOOLS (the owner, 2026-11-29). Hidden rows keep working with their saved or starting value.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_ROWS, SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, applyToolChoices, changeToolChoice } from "../container/coder-toolchoices.mjs";

// (2026-12-04, Coder is local only: the scheduling tools and Undo were cloud chats' own; a local chat does not have them, so
// their rows are hidden too. test/local-everything-1204.test.mjs LE6.)
// (2026-12-07, local-cron-1207: CronCreate, CronList, CronDelete and ScheduleWakeup are a local chat's again: shown.)
// (2026-12-15, sched-1215: the Schedule page's tasks from a chat, three rows.)
// (2026-12-11: Agent is always allowed, so it has no row on the Tools page.)
// (2026-12-15, the Permissions page: Grep and Glob are automatic, Bash and PowerShell are set by their command rows, and
// ask_user and plan approval have no row; all hidden, not removed.)
const HIDDEN = ["grep", "glob", "bash", "powershell", "agent", "schedulewakeup", "createscheduledtask", "remotetrigger", "senduserfile", "connector-tools", "install-plugin", "save-skill", "askuserquestion", "plan-mode", "undo"];
// (2026-12-28: ScheduleWakeup and Create scheduled task go by themselves: no row either.)
// (2026-12-09, the owner: "Connector files" is shown on the Tools page, in its own Connectors group.)
const KEPT = ["connector-files", "read", "write", "edit", "notebookedit", "lsp", "monitor", "repl", "taskstop", "webfetch", "websearch", "browser", "workflow", "sendmessage", "artifact", "shareguide", "pushnotification", "enterworktree", "exitworktree", "skill", "task-list", "reportfindings", "browser-read", "browser-plan", "browser-gif", "listagents", "readchat", "renamepeerchat", "stopchat", "opensplitview", "page-comments", "page-data", "listskills", "searchskills", "suggestskills", "listplugins", "searchplugins", "suggestconnectors", "renamechat", "croncreate", "cronlist", "crondelete", "listscheduledtasks", "updatescheduledtask"];

test("TO1 only the agent's tools are shown; the rest are hidden, not removed", () => {
  assert.deepEqual(TOOL_ROWS.filter((r) => r.hidden).map((r) => r.id), HIDDEN);
  assert.deepEqual(SHOWN_TOOL_ROWS.map((r) => r.id).sort(), [...KEPT].sort());
  assert.deepEqual(SHOWN_TOOL_GROUPS, ["Files", "Running and stopping", "Web", "Browser", "Helpers", "Scheduling", "Sharing", "Side copies", "Loading skills", "Plugins and connectors", "Connector files", "Other"]); // (renamed and split 2026-12-17: perm-sidebar-1217)
  assert.ok(!SHOWN_TOOL_ROWS.some((r) => r.group === "GitHub" || r.connector));
});

test("TO2 hidden rows keep their starting values and the owner's saved choices", () => {
  const s = applyToolChoices({}, {}, { starting: true }).toolChoices;
  assert.ok(s.ask.includes("mcp__*"));
  // (Their own card at once since 2026-12-22, PS26; an Ask or Never the person set still holds.)
  assert.ok(["suggest_plugin_install", "propose_skills"].every((n) => s.allow.includes(n) && !s.ask.includes(n)));
  assert.ok(applyToolChoices({}, { "install-plugin": "ask", "save-skill": "ask" }, { starting: true }).toolChoices.ask.filter((n) => ["suggest_plugin_install", "propose_skills"].includes(n)).length === 2);
  assert.ok(s.allow.includes("list_mcp_resources") && !s.allow.includes("projects"));
  assert.ok(applyToolChoices({}, { "connector-tools": "deny" }, { starting: true }).toolChoices.deny.includes("mcp__*"));
  assert.ok(applyToolChoices({}, { "install-plugin": "deny" }, { starting: true }).toolChoices.deny.includes("suggest_plugin_install"));
  // (Since 2026-12-15 a saved choice is moved to the two lists first, v 2: the Auto list's copy is under "auto:".)
  assert.deepEqual(changeToolChoice({ "save-skill": "deny" }, "write", "allow").choices, { "save-skill": "deny", "auto:save-skill": "deny", v: 2, write: "allow" });
});

test("TO3 the Worker sends the page only the shown rows and groups", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  // (2026-12-15: with the command, folder and special rows of the Permissions page beside them.)
  assert.match(src, /shownRows = cloud \? PLACED_TOOL_ROWS : SHOWN_TOOL_ROWS;/); assert.match(src, /const tools = [^\n]*shownRows/);
  assert.match(src, /rows: tools, groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS\.map\(forLists\)/);
});
