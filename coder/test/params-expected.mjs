// WHAT test/params-live.mjs NEEDS TO KNOW OF EACH TOOL (2026-12-22).
/** A right call of each tool, the smallest there is: the wrong ones are this with one thing wrong. */
export const GOOD = {
  read: { path: "a.txt" }, write: { path: "new.txt", content: "x" }, edit: { path: "a.txt", old_string: "WORD", new_string: "WORK" },
  agent: { description: "a helper", prompt: "Say hi.", run_in_background: false },
  artifact: { action: "list" },
  ask_user: { questions: [{ question: "Which one?", header: "Pick", options: [{ label: "A", description: "a" }, { label: "B", description: "b" }], multiSelect: false }] },
  auto_fix: { pr: "1", on: true },
  bash: { command: "echo hi" },
  browser_batch: { actions: [{ tool: "tabs_context_mcp", input: {} }] },
  computer: { action: "screenshot" },
  create_scheduled_task: { taskId: "daily", prompt: "Say hi." },
  cron_create: { cron: "0 5 1 1 *", prompt: "Say hi." },
  cron_delete: { id: "nope" },
  cron_list: {},
  enter_plan_mode: {},
  enter_worktree: { name: "wt-a" },
  exit_plan_mode: {},
  exit_worktree: { action: "keep" },
  file_upload: { paths: ["a.txt"], ref: "ref_1" },
  find: { query: "the button" },
  form_input: { ref: "ref_1", value: "x" },
  get_page_text: {},
  gif_creator: { action: "clear" },
  glob: { pattern: "*.txt" },
  grep: { pattern: "WORD" },
  javascript_tool: { action: "javascript_exec", text: "1" },
  list_agents: {},
  list_plugins: {},
  list_scheduled_tasks: {},
  list_skills: {},
  lsp: { operation: "hover", filePath: "a.txt", line: 1, character: 1 },
  monitor: { command: "echo hi", description: "says hi" },
  navigate: { url: "https://shop.test/" },
  notebook_edit: { notebook_path: "n.ipynb", cell_id: "c1", new_source: "x = 2" },
  notify: { message: "hi", status: "proactive" },
  open_in_split_view: { chat: "nope" },
  page_comments: { action: "list", url: "p1a2b3c4d5e" },
  page_data: { action: "list", url: "p1a2b3c4d5e", collection: "c" },
  pr_comments: { pr: "1", summary: "One thing", comments: [{ path: "a.txt", line: 1, body: "why" }] },
  pr_read: { pr: "1" },
  pr_update: { op: "ready", pr: "1" },
  preview_list: {},
  preview_logs: { serverId: "web" },
  preview_start: { url: "http://localhost:1/" },
  preview_stop: { serverId: "web" },
  propose_skills: { skills: [{ name: "one", description: "One thing", instructions: "Do it." }] },
  pull: {},
  pull_request: { title: "One", body: "Two" },
  push_branch: { message: "One" },
  read_chat: { to: "nope" },
  read_console_messages: {},
  read_network_requests: {},
  read_page: {},
  remote_trigger: { action: "list" },
  rename_peer_chat: { to: "nope", title: "New" },
  repl: { code: "1" },
  reply_review: { comment_id: 1, body: "ok" },
  report_findings: { findings: [{ file: "a.txt", line: 1, summary: "One", failure_scenario: "Two" }] },
  browser_handoff: { task: "Sign in to your account" },
  request_access: { url: "https://shop.test/" },
  request_secret: { host: "api.shop.test", reason: "to test" },
  resize_window: { width: 800, height: 600 },
  review: { kind: "code", pr: "1" },
  schedule_wakeup: { delaySeconds: 600, reason: "to test", prompt: "Go on." },
  search_plugins: { keywords: ["x"] },
  search_skills: { keywords: ["x"] },
  send_message: { to: "nope", message: "hi", summary: "says hi" },
  send_user_file: { files: ["a.txt"], status: "normal" },
  share_onboarding_guide: {},
  skill: { skill: "nope" },
  stop_chat: { to: "nope" },
  stop_job: { task_id: "nope" },
  subagent_handback: { message: "done" },
  suggest_connectors: {},
  suggest_plugin_install: { plugins: ["x"] },
  suggest_skills: { skills: ["x"] },
  tabs_close_mcp: { tabId: 1 },
  tabs_context_mcp: {},
  tabs_create_mcp: {},
  task_create: { subject: "One", description: "Two" },
  task_get: { taskId: "1" },
  task_list: {},
  task_update: { taskId: "1" },
  todo_write: { todos: [{ content: "One", status: "pending", activeForm: "Doing one" }] },
  tool_search: { query: "select:notify", max_results: 5 },
  undo_last_job: {},
  update_plan: { domains: ["shop.test"], approach: ["look"] },
  update_scheduled_task: { taskId: "daily" },
  upload_image: { imageId: "nope", ref: "ref_1" },
  web_fetch: { url: "https://shop.test/", prompt: "x" },
  web_search: { query: "shop" },
  workflow: { script: "export const meta = { name: 'tiny', description: 'Tiny' }\nreturn 1" },
};
/** Another right call, for the parameters the first one can't carry: { at: which parameters, good }. */
export const GOOD_FOR = {
  monitor: [{ at: /^ws/, good: { ws: { url: "wss://shop.test/", protocols: ["one"] }, description: "says hi" } }],
  artifact: [
    { at: /^(label|title|description|icon|favicon|capabilities|contract|force|edits|files|root|file_paths|from_url)/, good: { action: "publish", file_path: "a.html" } },
    { at: /^(prompt|page|out_dir|paths)/, good: { action: "read", url: "p1a2b3c4d5e", path: "a.txt" } },
  ],
};
/** Tools offered only in a chat set so: `deny` (rules), `env`; a call to make first, `pre`; `helper`: made by a helper. */
export const NEEDS = {
  // (Grep and glob come where the chat has no command tool; elsewhere Coder searches with commands.)
  grep: { deny: ["Bash", "PowerShell"] }, glob: { deny: ["Bash", "PowerShell"] },
  todo_write: { env: { CODER_ENABLE_TASKS: "0" } },
  subagent_handback: { helper: true },
  repl: { env: { CODER_EXPERIMENTAL_CODE_MODE: "1" } },
  notebook_edit: { pre: ["read", { file_path: "n.ipynb" }] },
};
/** The tools a local chat doesn't have, and why. */
export const NOT_IN_A_LOCAL_CHAT = {
  browser_handoff: "a cloud chat's browser: here the person uses the Browser pane itself",
  remote_trigger: "scheduled runs in the cloud: paused",
  request_secret: "a cloud machine's keys: paused",
  undo_last_job: "/undo and the page's own undo instead",
  reply_review: "a job started from a GitHub review: cloud chats only",
  auto_fix: "Coder's GitHub connection: cloud chats only",
  pr_comments: "Coder's GitHub connection: cloud chats only",
  pr_read: "Coder's GitHub connection: cloud chats only",
  pr_update: "Coder's GitHub connection: cloud chats only",
  push_branch: "Coder's GitHub connection: cloud chats only",
  pull: "Coder's GitHub connection: cloud chats only",
  review: "Coder's GitHub connection: cloud chats only",
  pull_request: "Coder's GitHub connection: cloud chats only",
};
/** Tested in the connectors' suite. */
export const ELSEWHERE = {
  rename_chat: "connectors",
  list_mcp_resources: "connectors", read_mcp_resource: "connectors", read_mcp_resource_dir: "connectors", refresh_mcp_tools: "connectors", wait_for_mcp_servers: "connectors",
};
/** What a tool does take although its definition says otherwise: { at: which wrong calls, out: its answer, why }. */
const SENT = /stand-in|doesn't want to proceed/;
const PR_NUMBER = [{ at: /^pr: a number/, out: SENT, why: "a pull request's number as a number is the same thing, so it is taken" }, { at: /^pr: a decimal/, out: /is not a pull request/, why: "refused: not a pull request" }];
export const TAKES = {
  read: [{ at: /^pages: a number/, out: /WORD/, why: "a page number is the page said; a text file has none and is read as it is" }, { at: /^pages: a decimal/, out: /Invalid pages parameter/, why: "refused: no such page" }],
  artifact: [{ at: /^edits: too few$/, out: SENT, why: "an empty list of edits is no edits, as in Claude Code since 2.1.302" }],
  pr_read: PR_NUMBER, pr_update: PR_NUMBER, pr_comments: PR_NUMBER, auto_fix: PR_NUMBER, review: PR_NUMBER,
  // (Claude Code's own TaskCreate repairs a call: docs/tool-by-tool.md, section 12, rows 13 to 21.)
  task_create: [{ at: /^(subject: left out|description: left out|activeForm|metadata|a parameter)/, out: /^Task #\d+ created successfully/, why: "repaired as Claude Code repairs it" }],
  skill: [{ at: /^a parameter/, out: /^Unknown skill/, why: "ignored, as Claude Code's Skill ignores one" }],
  tool_search: [{ at: /^max_results: left out/, out: /became available|no longer|No matching/, why: "five, the number its text gives" }],
  web_search: [{ at: /^mode: left out/, out: /^Web search results/, why: "extended, as Claude Code's schema fills it in" }],
  // (PS13: the ones past the limit are said, the first ones used.)
  suggest_plugin_install: [{ at: /too many$/, out: SENT, why: "the first three are used, the rest said" }],
  suggest_skills: [{ at: /too many$/, out: SENT, why: "the first four are used, the rest said" }],
  report_findings: [{ at: /short_summary: too long$/, out: /^\{"count":1/, why: "cut to 60 characters on the card" }],
  exit_plan_mode: [{ at: /^a parameter/, out: /not in plan mode/, why: "outside Plan that comes first" }],
};
/** A refusal that names the place in other words than the parameter's own. */
export const NAMED = { upload_image: /no image/, artifact: /^error: edit 1 must be/, browser_batch: /step 1/, propose_skills: /each skill needs/, report_findings: /finding 1/, suggest_plugin_install: /name 1 to 3 plugins/, suggest_skills: /name 1 to 4 skills/ };
/**
 * What test/tool-coverage.json need not list, each with its reason ("*": the whole tool). The tools a local chat
 * doesn't have are called with each value in unit tests: remote_trigger and undo_last_job in test/tool-params-1222.test.mjs (TI4,
 * TI5), request_secret and reply_review in the tests of their own.
 */
export const NO_TEST_CALL = {
  remote_trigger: ["*"], request_secret: ["*"], undo_last_job: ["*"], reply_review: ["*"],
  // (A cloud chat's only: cloud-browser-0101.test.mjs.)
  browser_handoff: ["*"],
  // (Left out of a local chat's browser tools: its range is the other tools' own.)
  resize_window: ["tabId (minimum)", "tabId (maximum)"],
};
