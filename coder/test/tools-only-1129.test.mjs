// THE TOOLS PAGE SHOWS ONLY TOOLS (the owner, 2026-11-29). Hidden rows keep working with their saved or starting value.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_ROWS, SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, applyToolChoices, changeToolChoice } from "../container/coder-toolchoices.mjs";

// (2026-12-04, Coder is local only: the scheduling tools and Undo were cloud chats' own; a local chat does not have them, so
// their rows are hidden too. test/local-everything-1204.test.mjs LE6.)
// (2026-12-07, local-cron-1207: CronCreate, CronList, CronDelete and ScheduleWakeup are a local chat's again: shown.)
// (2026-12-15, sched-1215: the Schedule page's tasks from a chat, three rows.)
// (2026-12-11: Agent is always allowed, so it has no row on the Tools page.)
const HIDDEN = ["agent", "remotetrigger", "senduserfile", "connector-tools", "install-plugin", "save-skill", "askuserquestion", "undo"];
// (2026-12-09, the owner: "Connector files" is shown on the Tools page, in its own Connectors group.)
const KEPT = ["connector-files", "read", "write", "edit", "notebookedit", "grep", "glob", "lsp", "bash", "powershell", "monitor", "repl", "taskstop", "webfetch", "websearch", "browser", "workflow", "sendmessage", "artifact", "pushnotification", "enterworktree", "exitworktree", "skill", "task-list", "plan-mode", "reportfindings", "sendfeedback", "browser-read", "browser-plan", "browser-gif", "listagents", "readchat", "renamepeerchat", "stopchat", "page-comments", "page-data", "listskills", "searchskills", "suggestskills", "listplugins", "searchplugins", "rolepicker", "suggestconnectors", "renamechat", "croncreate", "cronlist", "crondelete", "schedulewakeup", "listscheduledtasks", "createscheduledtask", "updatescheduledtask"];

test("TO1 only the agent's tools are shown; the rest are hidden, not removed", () => {
  assert.deepEqual(TOOL_ROWS.filter((r) => r.hidden).map((r) => r.id), HIDDEN);
  assert.deepEqual(SHOWN_TOOL_ROWS.map((r) => r.id).sort(), [...KEPT].sort());
  assert.deepEqual(SHOWN_TOOL_GROUPS, ["Files", "Commands", "Web", "Helpers", "Scheduling", "Sharing", "Side copies", "Loading skills", "Plugins and connectors", "Connectors", "Other"]);
  assert.ok(!SHOWN_TOOL_ROWS.some((r) => r.group === "GitHub" || r.connector));
});

test("TO2 hidden rows keep their starting values and the owner's saved choices", () => {
  const s = applyToolChoices({}, {}, { starting: true }).toolChoices;
  assert.ok(s.ask.includes("mcp__*") && s.ask.includes("suggest_plugin_install") && s.ask.includes("propose_skills"));
  assert.ok(s.allow.includes("list_mcp_resources") && !s.allow.includes("projects"));
  assert.ok(applyToolChoices({}, { "connector-tools": "deny" }, { starting: true }).toolChoices.deny.includes("mcp__*"));
  assert.ok(applyToolChoices({}, { "install-plugin": "deny" }, { starting: true }).toolChoices.deny.includes("suggest_plugin_install"));
  assert.deepEqual(changeToolChoice({ "save-skill": "deny" }, "write", "allow").choices, { "save-skill": "deny", write: "allow" });
});

test("TO3 the Worker sends the page only the shown rows and groups", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(src, /rows: (SHOW_TOOL_SIZES \? .+ : )?SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS/);
});
