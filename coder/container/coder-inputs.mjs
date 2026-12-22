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
import { z, opt, zodIssues, fromJsonSchema, failedText } from "./coder-zod.mjs";
import { inputErrorText } from "./coder-zodtext.mjs";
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
  const extra = zodIssues(fromJsonSchema({ type: "object", properties: { task_id: {}, shell_id: {}, job: {} }, required: [], additionalProperties: false }), a).filter((x) => x.code === "unrecognized_keys");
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
  list_skills: strictParams({ keywords: LIST }, []),
  search_plugins: strictParams({ keywords: LIST }, ["keywords"]),
  search_skills: strictParams({ keywords: LIST }, ["keywords"]),
  suggest_plugin_install: strictParams({ plugins: LIST, reason: TEXT }, ["plugins"]),
  suggest_skills: strictParams({ skills: LIST, reason: TEXT }, ["skills"]),
  suggest_connectors: strictParams({ query: TEXT }, []),
  propose_skills: strictParams({ skills: { type: "array", items: strictParams({ name: TEXT, description: TEXT, instructions: TEXT }, ["name", "description", "instructions"]) } }, ["skills"]),
});
const skillToolCheck = (name) => {
  const schema = fromJsonSchema(SKILL_TOOL_PARAMS[name], false);
  return (args) => {
    const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
    const issues = zodIssues(schema, a);
    return issues.length ? { error: inputErrorText(name, issues) } : { args: a };
  };
};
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
 * THE TOOLS THAT TAKE NOTHING (2026-12-22, FO13): share_onboarding_guide and show_onboarding_role_picker refuse any parameter, in
 * the same words as every strict tool, before any hook or card. Until then one was ignored.
 */
const noArgsCheck = (name) => (args) => {
  const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  const issues = zodIssues(fromJsonSchema({ type: "object", properties: {}, required: [], additionalProperties: false }), a);
  return issues.length ? { error: "error: InputValidationError: " + failedText(name, issues) } : { args: a };
};

export const INPUT_CHECKS = { ...SKILL_TOOL_CHECKS, share_onboarding_guide: noArgsCheck("share_onboarding_guide"), show_onboarding_role_picker: noArgsCheck("show_onboarding_role_picker"), read_chat: chatToolCheck("read_chat"), stop_chat: chatToolCheck("stop_chat"), rename_peer_chat: chatToolCheck("rename_peer_chat"), open_in_split_view: chatToolCheck("open_in_split_view"), notify: checkNotifyInput, send_user_file: checkSendUserFileInput, stop_job: checkStopJobInput, grep: checkGrepInput, glob: checkGlobInput, lsp: checkLsp, web_fetch: checkWebFetchInput, web_search: checkWebSearchInput, ask_user: checkAskUserInput, tool_search: checkToolSearchInput };

/** A tool's input check, when it has one (these tools). */
export const inputCheckFor = (name) => (Object.prototype.hasOwnProperty.call(INPUT_CHECKS, name) && typeof INPUT_CHECKS[name] === "function" ? INPUT_CHECKS[name] : null);
