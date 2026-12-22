/**
 * THE INPUT CHECKS CLAUDE CODE RUNS BEFORE A CALL'S HOOKS (the owner, 2026-11-14: "start fixing and filling in gaps on
 * those tools", Grep, Glob, LSP, WebFetch and WebSearch; Claude Code's hooks reference: "Validation rejections are returned
 * as tool_use_error results and happen before hooks run, so they fire neither PreToolUse nor PostToolUseFailure").
 *
 * Each tool's own module checks its input: `checkInput(args, ctx)` gives back
 *   { args }          the input, as Claude Code takes it (fixed where Claude Code fixes it);
 *   { args, note }    a fix Coder is told about after the call's answer, as Claude Code's "Note: …";
 *   { error }         refused before any hook, card or run: the text Coder is told;
 *   { error, quiet }  the same, with no step for it in the chat (ask_user: Claude Code shows no line for its call).
 * `ctx`: { github } (a job started from GitHub), { who } (Coder, or Gloopy with its own ask_user).
 * (And ask_user, Claude Code's AskUserQuestion: the owner, 2026-11-14, "Do all the talk to you tools execpt for the notify
 * one"; coder-askuser.mjs.)
 */
import { checkGrepInput, checkGlobInput } from "./coder-search.mjs";
import { checkInput as checkLspInput } from "./coder-lsp.mjs";
import { checkInput as checkWebFetchInput } from "./coder-webfetch.mjs";
import { checkInput as checkWebSearchInput } from "./coder-websearch.mjs";
import { checkAskUserInput } from "./coder-askuser.mjs";
// (And tool_search, Claude Code's ToolSearch: its query and max_results, refused quietly. 2026-11-14; coder-toolsearch.mjs.)
import { checkToolSearchInput } from "./coder-toolsearch.mjs";
// (And notify and send_user_file, Claude Code's PushNotification and SendUserFile: their schemas, 2026-12-21; below.)
import { z, opt, zodIssues, fromJsonSchema, coerceInput, failedText } from "./coder-zod.mjs";
import { inputErrorText, unknownKeysIssue, typeIssue } from "./coder-zodtext.mjs";
// (And the GitHub tools and report_findings, 2026-12-22; below.)
import { pullRefOf, GH_REVIEW_MAX, GH_REVIEW_CHARS } from "./coder-prref.mjs";
import { REPORT_FINDINGS_PARAMS } from "./coder-worktree.mjs";
// (Not request_secret: in Claude Code it is its MCP server's tool, whose input Claude Code takes as any object and its server
// checks when called, after the PreToolUse hooks. Coder's loop checks it then.)

/**
 * LSP'S CHECKS (coder-lsp.mjs; "Fix base on Claude Code docs, please", 2026-11-14): its input, then its file ("File does not
 * exist: …", "Path is not a file: …", "Cannot access file: …"), both before any hook, as Claude Code's validateInput makes
 * them. The file's check needs the chat's files, so Coder's loop gives `ctx.lspFile` (its tool script, run as the AI's user
 * where those files are): the refusal ("error: File does not exist: …"), or "" when it is a file. A Promise then.
 */
export function checkLsp(args, ctx = {}) {
  const v = checkLspInput(args);
  if (v.error || !ctx || typeof ctx.lspFile !== "function") return v;
  return Promise.resolve().then(() => ctx.lspFile(v.args)).then((e) => (typeof e === "string" && e ? { error: e } : v), () => v);
}

/**
 * STOP_JOB, CLAUDE CODE'S TASKSTOP (2026-11-23, the comparison sheet's "TaskStop: task_id" and "TaskStop: shell_id"): its
 * input is `task_id`, with `shell_id` its old, deprecated name (Agent SDK typings: "shell_id?: string; // Deprecated: use
 * task_id"). Coder's own name, `job`, still works. Whichever is given becomes `job`; with none, refused before any hook.
 */
export function checkStopJobInput(args) {
  const a = args && typeof args === "object" && !Array.isArray(args) ? { ...args } : {};
  // (A parameter it doesn't have is refused, as Coder's other tools refuse one: FC19, 2026-12-22.)
  // (And one that is not text, 2026-12-22, TI2: `shell_id: 7` beside a good task_id was passed over.)
  for (const k of ["task_id", "shell_id", "job"]) if (a[k] === null) delete a[k];
  const extra = zodIssues(fromJsonSchema({ type: "object", properties: { task_id: { type: "string" }, shell_id: { type: "string" }, job: { type: "string" } }, required: [] }), a);
  if (extra.length) return { error: "error: InputValidationError: " + failedText("stop_job", extra) };
  const pick = [a.job, a.task_id, a.shell_id].find((v) => typeof v === "string" && v.trim());
  if (!pick) return { error: "error: give task_id, the id of the background command or monitor to stop" };
  a.job = pick.trim();
  delete a.task_id; delete a.shell_id;
  return { args: a };
}

/**
 * THE OTHER-CHAT TOOLS' INPUT (O3, the owner's call of 2026-12-21: as Claude Code's built-in tools, as Coder's grep and glob):
 * read_chat, stop_chat, rename_peer_chat and open_in_split_view refuse a parameter they don't have, and a missing or mistyped
 * one, in the same words ("InputValidationError: <tool> failed due to the following issue: An unexpected parameter `x` was
 * provided"), before any hook, card or run. What their own checks say (an empty `to`, a title too long) is unchanged.
 */
const CHAT_TOOL_PARAMS = Object.freeze({
  read_chat: [{ to: { type: "string" } }, ["to"]],
  stop_chat: [{ to: { type: "string" } }, ["to"]],
  // (rename_chat too, 2026-12-22, CN17: a title that was no text was made into one, "[object Object]", and a misspelt parameter passed.)
  rename_chat: [{ title: { type: "string" } }, ["title"]],
  rename_peer_chat: [{ to: { type: "string" }, title: { type: "string" } }, ["to", "title"]],
  open_in_split_view: [{ chat: { type: "string" } }, ["chat"]],
});
const chatToolCheck = (name) => (args) => {
  const [properties, required] = CHAT_TOOL_PARAMS[name];
  const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  const issues = zodIssues(fromJsonSchema({ type: "object", properties, required, additionalProperties: false }), a);
  return issues.length ? { error: "error: InputValidationError: " + failedText(name, issues) } : { args: a };
};
export const checkChatToolInput = (name, args) => (Object.hasOwn(CHAT_TOOL_PARAMS, name) ? chatToolCheck(name)(args) : { args });

/**
 * THE SKILL, PLUGIN AND SUGGESTION TOOLS' INPUT (PS11 and PS12, 2026-12-22), refused in the same words before any hook, card or
 * run: a parameter they don't have, a missing one, a wrong type. `skill` alone ignores a parameter it doesn't have, as Claude
 * Code's own Skill does. How many keywords, plugins or skills, and how long each, is each tool's own check (coder-plugins.mjs).
 */
const LIST = { type: "array", items: { type: "string" } }, TEXT = { type: "string" };
const strictParams = (properties, required) => ({ type: "object", properties, required, additionalProperties: false });
const SKILL_TOOL_PARAMS = Object.freeze({
  skill: { type: "object", properties: { skill: TEXT, args: TEXT }, required: ["skill"] },
  list_plugins: strictParams({ keywords: LIST }, []),
  list_skills: strictParams({ keywords: LIST, read: TEXT }, []),
  search_plugins: strictParams({ keywords: LIST }, ["keywords"]),
  search_skills: strictParams({ keywords: LIST }, ["keywords"]),
  suggest_plugin_install: strictParams({ plugins: LIST, reason: TEXT }, ["plugins"]),
  suggest_skills: strictParams({ skills: LIST, reason: TEXT }, ["skills"]),
  suggest_connectors: strictParams({ query: TEXT }, []),
  propose_skills: strictParams({ skills: { type: "array", items: strictParams({ name: TEXT, description: TEXT, instructions: TEXT, replaces: TEXT }, ["name", "description", "instructions"]) }, delete: LIST }, []),
});
const skillToolCheck = (name) => {
  const schema = fromJsonSchema(SKILL_TOOL_PARAMS[name], false);
  return (args) => {
    const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
    const issues = zodIssues(schema, a);
    return issues.length ? { error: inputErrorText(name, issues) } : { args: a };
  };
};
/**
 * THE CONNECTOR TOOLS' INPUT (2026-12-22, CN13), refused in the same words before any hook, card or run: list_mcp_resources with
 * `server: 5` listed every server, a misspelt parameter was ignored, and a missing one had words of its own.
 */
const CONNECTOR_TOOL_PARAMS = Object.freeze({
  list_mcp_resources: strictParams({ server: TEXT }, []),
  read_mcp_resource: strictParams({ server: TEXT, uri: TEXT }, ["server", "uri"]),
  read_mcp_resource_dir: strictParams({ server: TEXT, uri: TEXT }, ["server", "uri"]),
  refresh_mcp_tools: strictParams({ server: TEXT }, []),
  wait_for_mcp_servers: strictParams({ servers: LIST, timeout_seconds: { type: "number" } }, []),
});
const connectorToolCheck = (name) => {
  const schema = fromJsonSchema(CONNECTOR_TOOL_PARAMS[name]);
  return (args) => { const issues = zodIssues(schema, args); return issues.length ? { error: "error: InputValidationError: " + failedText(name, issues) } : { args }; };
};
const CONNECTOR_TOOL_CHECKS = Object.fromEntries(Object.keys(CONNECTOR_TOOL_PARAMS).map((n) => [n, connectorToolCheck(n)]));
const SKILL_TOOL_CHECKS = Object.fromEntries(Object.keys(SKILL_TOOL_PARAMS).map((n) => [n, skillToolCheck(n)]));

/**
 * NOTIFY, CLAUDE CODE'S PUSHNOTIFICATION (2026-12-21, tool-by-tool AY1): its schema, strict as Claude Code's tool schemas are:
 * `message` a string, `status` optional and only "proactive" (optional since Claude Code fixed a duplicate when it was left
 * out). An unknown parameter, another status or a message that is not a string is refused before any hook, in Claude Code's
 * words ("InputValidationError: PushNotification failed due to the following issue: …"); quietly, as a notify has no step of
 * its own in the chat. An empty message is still the tool's own refusal ("write the message"). Gloopy's own notify is taken
 * as it is.
 */
export const NOTIFY_SCHEMA = z.object({ message: z.string(), status: opt(z.enum(["proactive"])) }, "strict");
export function checkNotifyInput(args, ctx = {}) {
  if (ctx && ctx.who === "Gloopy") return { args };
  const issues = zodIssues(NOTIFY_SCHEMA, args);
  return issues.length ? { error: inputErrorText("PushNotification", issues), quiet: true } : { args };
}

/**
 * SEND_USER_FILE, CLAUDE CODE'S SENDUSERFILE (2026-12-21, tool-by-tool AY2): its schema, strict: `files` a list of paths
 * ("Always pass an array, even for a single file"), `caption` optional, `status` required ("normal" or "proactive"),
 * `display` optional ("render" or "attach"). Anything else is refused before any hook, in Claude Code's words
 * ("InputValidationError: SendUserFile failed due to the following issue: …"). An empty list is still the tool's own
 * refusal ("files must name at least one file").
 */
export const SEND_USER_FILE_SCHEMA = z.object({ files: z.array(z.string()), caption: opt(z.string()), status: z.enum(["normal", "proactive"]), display: opt(z.enum(["render", "attach"])) }, "strict");
export function checkSendUserFileInput(args) {
  const issues = zodIssues(SEND_USER_FILE_SCHEMA, args);
  return issues.length ? { error: inputErrorText("SendUserFile", issues) } : { args };
}

/**
 * THE GITHUB TOOLS' INPUT (GH13, 2026-12-22): as the other built-in tools', a parameter they don't have, a missing one or one of the
 * wrong type is refused before any hook, card or run (`auto_fix` with `on: "false"` turned auto-fix ON; `review` with an unknown kind
 * ran the code review). And what each would refuse anyway is refused here too, before its card (GH1, GH14, GH20): a pull request
 * that can't be read, an empty title, a base that is no branch name, another repository, a finding with no line.
 * Kept in step with the definitions in coder-agent.mjs by github-fixes-1222.test.mjs. `ctx.local`: a local chat (pull_request's own words).
 */
const STR = { type: "string" };
const FINDING_ON_LINE = { type: "object", properties: { path: STR, line: { type: "integer" }, body: STR }, required: ["path", "line", "body"], additionalProperties: false };
export const GH_TOOL_PARAMS = Object.freeze({
  push_branch: [{ message: STR }, []],
  pull: [{ branch: STR }, []],
  pull_request: [{ title: STR, body: STR, draft: { type: "boolean" }, repo: STR, base: STR, branch: STR }, ["title", "body"]],
  pr_read: [{ pr: STR, repo: STR }, []],
  pr_update: [{ op: { type: "string", enum: ["ready", "draft", "resolve", "reply", "comment"] }, pr: STR, repo: STR, comment_id: { type: "integer" }, body: STR }, ["op"]],
  pr_comments: [{ pr: STR, repo: STR, summary: STR, comments: { type: "array", items: FINDING_ON_LINE } }, ["summary", "comments"]],
  review: [{ kind: { type: "string", enum: ["code", "security"] }, pr: STR }, ["kind"]],
  auto_fix: [{ pr: STR, on: { type: "boolean" } }, ["pr"]],
  reply_review: [{ comment_id: { type: "integer" }, body: STR }, ["comment_id", "body"]],
});
/** pull_request's inputs in a local chat (its definition there: coder-agent.mjs localTool). */
export const GH_LOCAL_PR_PARAMS = Object.freeze({ title: STR, body: STR, base: STR });
const branchLike = (v) => /^[A-Za-z0-9._\/-]{1,200}$/.test(v.trim());
const ghCheck = (name) => (args, ctx = {}) => {
  const a = args && typeof args === "object" && !Array.isArray(args) ? { ...args } : {};
  const no = (t) => ({ error: "error: " + t });
  // (A job started from GitHub has none of these: its own refusal says so.)
  if (ctx && ctx.github && ["pull", "pr_read", "pr_update", "pr_comments", "auto_fix"].includes(name)) return { args };
  let [properties, required] = GH_TOOL_PARAMS[name];
  // (A pull request's number as a number, 7 for "7": the same thing, so it is taken.)
  if (typeof a.pr === "number") a.pr = String(a.pr);
  if (name === "pull_request" && ctx && ctx.local) {
    if (typeof a.repo === "string" && a.repo.trim()) return no("a local chat opens pull requests only in its own folder's repository");
    // (Always a draft here; one asked for as a draft is what it makes.)
    if (a.draft === true) delete a.draft;
    else if (a.draft === false) return no("pull_request opens a draft here, always; leave `draft` out, and once it is open pr_update with op \"ready\" marks it ready. Nothing was pushed or opened");
    properties = GH_LOCAL_PR_PARAMS;
  }
  const issues = zodIssues(fromJsonSchema({ type: "object", properties, required, additionalProperties: false }), a);
  if (issues.length) return no("InputValidationError: " + failedText(name, issues));
  if ("pr" in a) { const ref = pullRefOf(a.pr); if (ref.error) return { error: ref.error }; }
  if (name === "pull_request") {
    if (!a.title.trim()) return no("the pull request needs a title");
    for (const k of ["base", "branch"]) if (a[k] && !branchLike(a[k])) return no(JSON.stringify(a[k].slice(0, 100)) + " is not a branch name; " + k + " must be a branch name");
  }
  if (name === "pull" && a.branch && a.branch.trim() && (!branchLike(a.branch) || a.branch.trim().startsWith("-"))) return no("branch must be a branch name");
  if (name === "auto_fix" && !a.pr.trim()) return no("give the pull request's address or number");
  if (name === "pr_update") {
    if ((a.op === "comment" || a.op === "reply") && !(a.body || "").trim()) return no("give the comment's body");
    if ((a.op === "reply" || a.op === "resolve") && !(a.comment_id > 0)) return no("give comment_id, the [number] pr_read shows before a review comment");
  }
  if (name === "pr_comments") {
    if (!a.comments.length) return no("give at least one comment with a path, a line and a body");
    if (a.comments.length > GH_REVIEW_MAX) return no("at most " + GH_REVIEW_MAX + " comments in one review (" + a.comments.length + " given); nothing was posted. Post the most important first, the rest in another call");
    const path = (x) => x.path.replace(/^\/+/, "").trim();
    const bad = a.comments.map((x, i) => [i + 1, !path(x) || path(x).split("/").includes("..") ? "its path is not one in the repository" : !(x.line > 0) ? "its line must be a whole number from 1" : !x.body.trim() ? "its body is empty" : ""]).filter((x) => x[1]);
    if (bad.length) return no("nothing was posted: " + bad.slice(0, 20).map(([i, why]) => "comment " + i + ": " + why).join("; "));
    if (a.comments.reduce((n, x) => n + x.body.length, a.summary.length) > GH_REVIEW_CHARS) return no("the review is longer than " + GH_REVIEW_CHARS + " characters in all; nothing was posted. Shorten it, or post it in two calls");
  }
  return { args: a };
};
/** report_findings' unknown parameters, and unknown fields of a finding: refused, as Claude Code's strict schema refuses them (GH13). The rest is its own check, coder-worktree.mjs. */
export function checkFindingsKeys(args) {
  const issues = [], a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  const extra = (o, known, path) => { const k = Object.keys(o).filter((x) => !Object.hasOwn(known, x)); if (k.length) issues.push(unknownKeysIssue(k, path)); };
  extra(a, REPORT_FINDINGS_PARAMS.properties, []);
  // (And a text of a finding that is not text, 2026-12-22, TI2: a short_summary or category of another kind was dropped without a word.)
  const texts = Object.entries(REPORT_FINDINGS_PARAMS.properties.findings.items.properties).filter(([, p]) => p.type === "string" && !p.enum).map(([k]) => k);
  if (Array.isArray(a.findings)) a.findings.forEach((f, i) => {
    if (!f || typeof f !== "object" || Array.isArray(f)) return;
    extra(f, REPORT_FINDINGS_PARAMS.properties.findings.items.properties, ["findings", i]);
    for (const k of texts) if (f[k] !== undefined && f[k] !== null && typeof f[k] !== "string") issues.push(typeIssue("string", f[k], ["findings", i, k]));
    // (A line that is no number: `true` was line 1.)
    if (f.line !== undefined && f.line !== null && typeof f.line !== "number" && typeof f.line !== "string") issues.push(typeIssue("number", f.line, ["findings", i, "line"]));
  });
  return issues.length ? { error: inputErrorText("ReportFindings", issues) } : { args };
}

/**
 * THE TOOLS THAT TAKE NOTHING (2026-12-22, FO13): share_onboarding_guide and show_onboarding_role_picker refuse any parameter, in
 * the same words as every strict tool, before any hook or card. Until then one was ignored.
 */
const noArgsCheck = (name) => (args) => {
  const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  const issues = zodIssues(fromJsonSchema({ type: "object", properties: {}, required: [], additionalProperties: false }), a);
  return issues.length ? { error: "error: InputValidationError: " + failedText(name, issues) } : { args: a };
};

export const INPUT_CHECKS = { ...SKILL_TOOL_CHECKS, ...CONNECTOR_TOOL_CHECKS, ...Object.fromEntries(Object.keys(GH_TOOL_PARAMS).map((n) => [n, ghCheck(n)])), report_findings: checkFindingsKeys, share_onboarding_guide: noArgsCheck("share_onboarding_guide"), show_onboarding_role_picker: noArgsCheck("show_onboarding_role_picker"), read_chat: chatToolCheck("read_chat"), stop_chat: chatToolCheck("stop_chat"), rename_chat: chatToolCheck("rename_chat"), rename_peer_chat: chatToolCheck("rename_peer_chat"), open_in_split_view: chatToolCheck("open_in_split_view"), notify: checkNotifyInput, send_user_file: checkSendUserFileInput, stop_job: checkStopJobInput, grep: checkGrepInput, glob: checkGlobInput, lsp: checkLsp, web_fetch: checkWebFetchInput, web_search: checkWebSearchInput, ask_user: checkAskUserInput, tool_search: checkToolSearchInput, notebook_edit: (args) => checkNotebookInput(args) };

/** A tool's input check, when it has one (these tools). */
export const inputCheckFor = (name) => (Object.prototype.hasOwnProperty.call(INPUT_CHECKS, name) && typeof INPUT_CHECKS[name] === "function" ? INPUT_CHECKS[name] : null);

/**
 * NOTEBOOK_EDIT'S INPUTS (TI2, 2026-12-22): a parameter it doesn't have and one that is not text, refused in Claude Code's words; a
 * cell_id of another kind was taken as none given. Its other names for the path are taken, and the rest is its own check
 * (coder-tools.mjs notebookInputProblem).
 */
const NOTEBOOK_INPUTS = fromJsonSchema({ type: "object", properties: { notebook_path: TEXT, path: TEXT, file_path: TEXT, cell_id: TEXT, new_source: TEXT, cell_type: {}, edit_mode: {} }, required: [] });
export function checkNotebookInput(args) {
  const a = args && typeof args === "object" && !Array.isArray(args) ? { ...args } : {};
  const given = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== null));
  const issues = zodIssues(NOTEBOOK_INPUTS, given);
  return issues.length ? { error: inputErrorText("NotebookEdit", issues) } : { args: a };
}

/**
 * EVERY OTHER TOOL'S INPUT, CHECKED AGAINST ITS OWN DEFINITION (TI1, 2026-12-22). Claude Code's tools check a call against a strict
 * schema before its hooks, its permission check and its run; these tools of Coder's did not: a wrong value was read as something
 * else (`run_in_background: "no"` on the agent tool started it in the background, `prompt: ["x"]` became a task, `recurring: "no"`
 * a repeating timer) or passed over, after a call to Auto's checker, or on the person's card. Now a parameter the tool doesn't
 * have, a missing one or one of the wrong kind is refused first, in Claude Code's words.
 * As Claude Code reads them: a number written as text is a number, "true" and "false" are yes and no (coerceInput). An optional
 * parameter given as null is one left out. What else a tool wants of a value (a cron time, a known agent) is still its own check.
 */
export const STRICT_TOOLS = new Set(["bash", "powershell", "monitor", "agent", "send_message", "list_agents", "workflow", "subagent_handback", "cron_create", "cron_delete", "cron_list", "schedule_wakeup", "create_scheduled_task", "update_scheduled_task", "list_scheduled_tasks", "repl", "page_data", "page_comments"]);
/** The chat's row for a refused call of theirs, as the tool's own rows are named: [the row's kind, its words]. (The commands' rows are the command.) */
export const STRICT_ROWS = Object.freeze({ agent: ["agent", "Started an agent"], send_message: ["agent", "Messaged an agent"], list_agents: ["agent", "Listed agents"], subagent_handback: ["agent", "Handed back its report"], workflow: ["workflow", "Started a workflow"], cron_create: ["schedule", "Scheduled a prompt"], cron_delete: ["schedule", "Cancelled a scheduled prompt"], cron_list: ["schedule", "Schedule"], schedule_wakeup: ["schedule", "Scheduled a wake-up"], create_scheduled_task: ["schedule", "Created a scheduled task"], update_scheduled_task: ["schedule", "Changed a scheduled task"], list_scheduled_tasks: ["schedule", "Listed scheduled tasks"], page_data: ["artifact", "Page data"], page_comments: ["artifact", "Page comments"], repl: ["repl", "Ran code"] });
/** `parameters`: the tool's definition; `said`: Claude Code's name for it, as its refusal says it. */
export function strictCheck(said, parameters) {
  const schema = fromJsonSchema(parameters), req = parameters.required || [], props = parameters.properties || {};
  return (args) => {
    const a = coerceInput(parameters, args && typeof args === "object" && !Array.isArray(args) ? args : {});
    for (const k of Object.keys(a)) if (a[k] === null && Object.hasOwn(props, k) && !req.includes(k)) delete a[k];
    const issues = zodIssues(schema, a);
    return issues.length ? { error: inputErrorText(said, issues) } : { args: a };
  };
}
