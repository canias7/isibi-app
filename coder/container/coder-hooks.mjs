// HOOKS (Bash docs, the owner, 2026-11-10: "yea do all 4", then "yea do all of them"): Claude Code's hooks in Coder. Its
// hooks reference: "Hooks are user-defined shell commands … that execute at specific points in Claude Code's lifecycle." The
// owner's own (Settings, kept on the account, as Claude Code's user settings) and the repository's (`.claude/settings.json` and
// `.claude/settings.local.json`, as Claude Code's project settings), in Claude Code's shape:
//   { "hooks": { "PreToolUse": [ { "matcher": "Bash", "hooks": [ { "type": "command", "command": "…", "timeout": 60 } ] } ] } }
// Command hooks run on Coder's machine as Coder's own commands do (its user, its room, the folder its commands are in), with the
// event's JSON on stdin; HTTP hooks send it to a web address from there too (so the environment's network rules hold); prompt
// and agent hooks ask Coder's model. Their exit code, stdout and stderr (or answer) say what happens, as in Claude Code. This file
// is the part with no machine in it: reading the settings, matching, the input, and what a hook's output means. (No node:
// modules: the Worker checks the owner's hooks with it.)
import { driveMsys, gitBashPath, isFullPath, plainWinPath, posixFull } from "./coder-winpath.mjs";
import { pwshRun, PS_TERM } from "./coder-ps.mjs";
import { ifRuleMatches, GITHUB_CONNECTOR, GITHUB_CONNECTOR_TOOLS, githubMcpName, ruleNameSource } from "./coder-perms.mjs";
import { bashResultText } from "./coder-checks.mjs";
import { checkRewrite, bashOutputText } from "./coder-zod.mjs";
import { REMOTE_TOOL_NAMES, REMOTE_SERVER, REMOTE_SOURCE, remoteAliases } from "./coder-servercall.mjs";
import { CRON_TOOL_CC } from "./coder-schedule.mjs";

/** The events Coder has (Claude Code's names), and the ones about a tool call. */
// (TaskCreated and TaskCompleted: Claude Code's, fired by its TaskCreate and TaskUpdate, which Coder has since 2026-11-14, the
// owner: "Do all the talk to you tools execpt for the notify one"; coder-tasks.mjs.)
// (Elicitation and ElicitationResult: Claude Code's, around a connector's question for the owner, MCP elicitation; their
// matcher is the connector's name as in its tools' names, mcp__<server>__<tool>; coder-elicit.mjs, X1 of 2026-11-14.)
export const HOOK_EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PermissionRequest", "PostToolUse", "PostToolUseFailure", "PostToolBatch", "PermissionDenied", "TaskCreated", "TaskCompleted", "Notification", "SubagentStart", "SubagentStop", "Stop", "StopFailure", "PreCompact", "PostCompact", "CwdChanged", "FileChanged", "Elicitation", "ElicitationResult", "SessionEnd", "InstructionsLoaded", "UserPromptExpansion", "PreModelSwitch", "PostModelSwitch", "ConfigChange", "DirectoryAdded", "WorktreeCreate", "WorktreeRemove", "PreSkillShellCommand", "Interrupt", "MessageDisplay"];
// (Interrupt and MessageDisplay: Claude Code's, 2026-12-19; when a turn is stopped, and when Coder's answer is shown.
// coder-hookevents.mjs.)
// (PreSkillShellCommand: Claude Code's, before a skill's injected shell command runs; it can only block. 2026-12-03.)
// (InstructionsLoaded, UserPromptExpansion, PreModelSwitch, PostModelSwitch, ConfigChange, DirectoryAdded, WorktreeCreate and
// WorktreeRemove: Claude Code's, 2026-11-27, the hooks round "make Coder's hooks match Claude Code's"; coder-hookevents.mjs.)
export const TOOL_EVENTS = new Set(["PreToolUse", "PermissionRequest", "PostToolUse", "PostToolUseFailure", "PermissionDenied"]);
/** The events whose matcher Claude Code ignores ("If you add a matcher field to an event without matcher support, it is silently ignored"). */
const NO_MATCHER = new Set(["UserPromptSubmit", "Stop", "PostToolBatch", "CwdChanged", "TaskCreated", "TaskCompleted", "WorktreeCreate", "WorktreeRemove", "MessageDisplay"]);
/** The task list's events (Claude Code: "TaskCreated hooks don't support matchers and fire on every occurrence"; TaskCompleted's the same). */
export const TASK_EVENTS = new Set(["TaskCreated", "TaskCompleted"]);
/** The events whose examples on Claude Code's hooks page carry no permission_mode ("Not all events receive this field"). */
export const NO_MODE_EVENTS = new Set(["SessionStart", "SubagentStart", "Notification", "StopFailure", "CwdChanged", "FileChanged", "PreCompact", "PostCompact", "SessionEnd", "Elicitation", "ElicitationResult", "TaskCreated", "InstructionsLoaded", "PreModelSwitch", "PostModelSwitch", "ConfigChange", "DirectoryAdded", "WorktreeCreate", "WorktreeRemove", "MessageDisplay"]);
/** "FileChanged and StopFailure use a narrower exact-match set of letters, digits, _, and | only." */
const NARROW = new Set(["FileChanged", "StopFailure"]);
/** The events whose hooks can block or change an action (never under the memory cap: Claude Code's "Permission-gating hooks"). */
export const GATING_EVENTS = new Set(["PreSkillShellCommand", "PreToolUse", "PermissionRequest", "UserPromptSubmit", "Stop", "SubagentStop", "PreCompact", "PostToolBatch", "PostToolUse", "PostToolUseFailure", "TaskCreated", "TaskCompleted", "UserPromptExpansion", "PreModelSwitch", "ConfigChange", "WorktreeCreate"]);
/** The events whose hooks get the chat's hook env file (Claude Code: "CLAUDE_ENV_FILE is available for SessionStart, Setup, CwdChanged, and FileChanged hooks"). */
/** The events whose input carries the model in use and its context window (Claude Code 2.1.345: hookInput). 2026-12-22. */
export const MODEL_EVENTS = new Set(["PreToolUse", "PermissionRequest", "PostToolUse", "PostToolUseFailure", "PermissionDenied", "PostToolBatch", "Stop", "SubagentStop"]);
export const ENV_FILE_EVENTS = new Set(["SessionStart", "CwdChanged", "FileChanged"]);

/**
 * THE KINDS OF HOOK EACH EVENT TAKES (Claude Code's "Prompt-based hooks" lists): all five on the events that can stop or
 * steer Coder, no agent on PermissionRequest, command, HTTP and MCP tool on the others, and only command and MCP tool on
 * SessionStart ("SessionStart and Setup support command and mcp_tool hooks"). (mcp_tool since fix round 4, 2026-11-14: CL4 of
 * the third recheck; they call a tool of one of the chat's connectors, runMcpToolHook below. Before, Coder had no MCP servers.)
 */
const ALL_TYPES = ["command", "http", "mcp_tool", "prompt", "agent"];
export function typesFor(event) {
  if (event === "SessionStart") return ["command", "mcp_tool"];
  // (PreSkillShellCommand: "If you configure a prompt or agent hook on this event, Claude Code can't run it and blocks each
  // command the hook matches": kept, so Coder's skill loading blocks those commands.)
  if (event === "PreSkillShellCommand") return ALL_TYPES;
  // (TaskCreated and TaskCompleted too: Claude Code's "Events that support all five hook types".)
  if (["PermissionDenied", "PostToolBatch", "PostToolUse", "PostToolUseFailure", "PreToolUse", "Stop", "SubagentStop", "UserPromptSubmit", "TaskCreated", "TaskCompleted", "UserPromptExpansion"].includes(event)) return ALL_TYPES;
  if (event === "PermissionRequest") return ["command", "http", "mcp_tool", "prompt"];
  return ["command", "http", "mcp_tool"];
}

/**
 * Claude Code's timeouts, in seconds: "Defaults: 600 for command, http, and mcp_tool; 30 for prompt; 60 for agent. Claude
 * Code lowers the command, http, and mcp_tool default to 30 on UserPromptSubmit"; SessionEnd hooks share a 1.5-second budget
 * (sessionEndBudget). A hook's own `timeout` is kept as given, as in Claude Code (600 is its default, not a cap: Bash docs
 * pass 9); only past a day is it cut, where a timer could no longer hold it (the job's own limit comes long before).
 */
export const HOOK_TIMEOUT_S = 600, HOOK_TIMEOUT_MAX_S = 86_400;
export function timeoutFor(event, given, type = "command") {
  const n = Number(given);
  if (Number.isFinite(n) && n > 0) return Math.min(HOOK_TIMEOUT_MAX_S, Math.max(1, Math.round(n)));
  if (type === "prompt") return 30;
  if (type === "agent") return 60;
  if (event === "SessionEnd") return 1.5;
  // (Claude Code "lowers this default to 30 seconds for UserPromptSubmit, Interrupt, PreModelSwitch, and PostModelSwitch
  // hooks, and to 10 seconds for MessageDisplay".)
  if (event === "MessageDisplay") return 10;
  return event === "UserPromptSubmit" || event === "Interrupt" || event === "PreModelSwitch" || event === "PostModelSwitch" ? 30 : HOOK_TIMEOUT_S;
}
/**
 * SESSIONEND'S BUDGET, in seconds (Claude Code: "SessionEnd hooks have a default timeout of 1.5 seconds … The overall budget
 * rises automatically to match the highest per-hook timeout in your settings files, up to 60 seconds"; its
 * CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS, Coder's CODER_SESSIONEND_HOOKS_TIMEOUT_MS, sets it outright). "Timeouts set on
 * plugin-provided hooks don't raise the budget." (2026-12-22.)
 */
export function sessionEndBudget(hooks, envMs) {
  const set = Number(envMs);
  if (Number.isFinite(set) && set > 0) return Math.min(600, set / 1000);
  const own = (Array.isArray(hooks) ? hooks : []).filter((h) => h && h.event === "SessionEnd" && h.ownTimeout && !h.plugin && h.source !== "plugin").map((h) => h.timeout);
  return Math.min(60, Math.max(1.5, ...own));
}
/** ONE SESSIONEND HOOK'S LIMIT, in seconds: its own timeout, else 1.5 (or the budget when the variable set it), never past the budget. */
export function sessionEndHookLimit(h, budget, envMs) {
  const set = Number(envMs);
  const own = h && h.ownTimeout ? Number(h.timeout) : Number.isFinite(set) && set > 0 ? budget : 1.5;
  return Math.min(budget, own);
}
/** "A hook's additionalContext, systemMessage, and initialUserMessage strings, and its plain stdout, are capped at 10,000 characters." */
export const HOOK_TEXT_MAX = 10_000;
/**
 * A HOOK'S TEXT PAST 10,000 CHARACTERS, SAVED (Bash docs pass 9; Claude Code's hooks reference: "except for PreCompact stdout,
 * Claude Code saves the output to a file in the session directory. It replaces the output with the file path and a preview of
 * up to the first 2,000 characters. A large valid Bash result is handled the same way"): a run's plain stdout, measured whole,
 * and its JSON's additionalContext and systemMessage, each on its own, saved with `save(text)` (it answers the file's path)
 * and replaced by Claude Code's saved-output form. One that could not be saved is cut as before.
 */
export function persistHookText(event, run, save) {
  if (!run || typeof save !== "function" || typeof run.stdout !== "string") return run;
  const big = (t) => typeof t === "string" && t.length > HOOK_TEXT_MAX;
  const keep = (t) => { let f = ""; try { f = String(save(t) || ""); } catch { f = ""; } return f ? bashResultText({ output: t, size: Buffer.byteLength(t), file: f, inlineMax: HOOK_TEXT_MAX }) : t; };
  const t = run.stdout.trim();
  if (t.startsWith("{") && t.endsWith("}")) {
    let v = null;
    try { v = JSON.parse(t); } catch { v = null; }
    if (!v || typeof v !== "object" || Array.isArray(v)) return run;
    let changed = false;
    const fix = (o, k) => { if (o && typeof o === "object" && big(o[k])) { o[k] = keep(o[k]); changed = true; } };
    fix(v, "systemMessage");
    fix(v.hookSpecificOutput, "additionalContext");
    return changed ? { ...run, stdout: JSON.stringify(v) } : run;
  }
  return big(run.stdout) && event !== "PreCompact" ? { ...run, stdout: keep(run.stdout) } : run;
}
/** Claude Code's cap on Stop hooks that keep a turn going: "after stop hooks have continued the turn eight times in a row". */
export const STOP_BLOCK_CAP = 8;
/** The cap from the environment's CODER_STOP_HOOK_BLOCK_CAP (Claude Code's CLAUDE_CODE_STOP_HOOK_BLOCK_CAP): a whole number, 0 for
 * no cap; anything else gives the default, 8. */
export function stopCapOf(v) { const t = String(v ?? "").trim(); return /^\d{1,6}$/.test(t) ? Number(t) : STOP_BLOCK_CAP; }
/** The owner's hooks box in Settings: at most this many characters of JSON. */
export const HOOKS_SETTING_MAX = 20_000;
/** How long after a hook's own process exits Coder stops waiting for the rest of its output (Claude Code: "up to 10 seconds"). */
export const HOOK_QUIET_MS = 10_000;
/** An agent hook's turns at most (Claude Code: "After up to 50 turns, the subagent returns a structured { "ok": true/false } decision"). */
export const AGENT_HOOK_TURNS = 50;

/** Coder's tools by Claude Code's names (what a matcher and a hook's `tool_name` see); Coder's own tools keep their names. */
// (web_search is Claude Code's WebSearch since it became Coder's own tool: the owner, 2026-11-14, "start fixing and filling
// in gaps on those tools"; its tool_input, query and the domain lists, has Claude Code's names already.)
// (The task list's four since 2026-11-14, the owner: "Do all the talk to you tools execpt for the notify one".)
export const CC_TOOL = { send_user_file: "SendUserFile", enter_worktree: "EnterWorktree", exit_worktree: "ExitWorktree", send_feedback: "SendFeedback", report_findings: "ReportFindings", bash: "Bash", powershell: "PowerShell", monitor: "Monitor", read: "Read", write: "Write", edit: "Edit", notebook_edit: "NotebookEdit", grep: "Grep", glob: "Glob", lsp: "LSP", web_fetch: "WebFetch", web_search: "WebSearch", stop_job: "TaskStop", ask_user: "AskUserQuestion", exit_plan_mode: "ExitPlanMode", enter_plan_mode: "EnterPlanMode", todo: "TodoWrite", todo_write: "TodoWrite", task_create: "TaskCreate", task_get: "TaskGet", task_list: "TaskList", task_update: "TaskUpdate", tool_search: "ToolSearch", skill: "Skill", suggest_connectors: "SuggestConnectors", notify: "PushNotification", agent: "Agent", subagent_handback: "SubagentHandback", list_agents: "ListAgents", send_message: "SendMessage", workflow: "Workflow", repl: "REPL" };
export const ccTool = (name, monitor = false) => (monitor ? "Monitor" : CC_TOOL[name] || String(name || ""));
// (And the environment tools and request_secret by Claude Code's names for them, its claude-code-remote MCP server's tools,
// mcp__claude-code-remote__get_environment … mcp__claude-code-remote__request_credential: a hook's tool_name, its matcher and
// its `if` see those, and a PostToolUse hook's updatedMCPToolOutput applies to them. E1 of recheck 2, 2026-11-14.)
Object.assign(CC_TOOL, REMOTE_TOOL_NAMES);
// (Claude Code's scheduling tools by its names, 2026-11-23.)
Object.assign(CC_TOOL, CRON_TOOL_CC);
// (Coder's GitHub tools, its built-in connector "github", by their connector names, mcp__github__<tool>, as Claude Code's
// GitHub MCP server's tools reach hooks. 2026-11-27.)
for (const t of GITHUB_CONNECTOR_TOOLS) CC_TOOL[t] = githubMcpName(t);
// (Typed permission rules name a tool by either name, Claude Code's or Coder's: coder-perms.mjs plainToolRule. 2026-12-21.)
ruleNameSource(CC_TOOL);

const strList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()).slice(0, 100) : null);

/**
 * A SETTINGS OBJECT'S HOOKS (Claude Code's shape), each handler on its own line: `{ list, disabled, problems, httpUrls,
 * httpEnvVars }`. A handler: `{ event, matcher, type, timeout, ownTimeout, if, statusMessage, source }` and its kind's own
 * fields: command (`command`, `args`, `async`, `asyncRewake`, `onFailure`), http (`url`, `headers`, `allowedEnvVars`,
 * `onFailure`), mcp_tool (`server`, `tool`, `input`), prompt (`prompt`, `model`, `continueOnBlock`), agent (`prompt`, `model`). A kind an event doesn't take is named
 * in `problems` and left out, as Claude Code skips it. `source`: "settings" (the owner's) or "project" (the repository's).
 * `httpUrls` and `httpEnvVars`: Claude Code's allowedHttpHookUrls and httpHookAllowedEnvVars, when set.
 */
export function hooksFrom(settings, source = "settings") {
  const out = { list: [], disabled: false, problems: [], matcherProblems: [], httpUrls: null, httpEnvVars: null };
  // (A MATCHER THAT IS NOT ONE STRING, safety item 5 of 2026-12-15; Claude Code's debug-your-config.md, "Check hooks": "The
  // matcher value is an array instead of a single string. Claude Code lists the entry as an invalid setting ... If the array
  // is under PreToolUse, PermissionRequest, or PreSkillShellCommand, none of that file's other hooks load either." Before, a
  // list was read as "" and ran on every tool. A regular expression that does not compile is said too (`matcherProblems`,
  // which the owner's Settings box refuses and a chat shows once), and the hook still loads: on those three events it blocks
  // the calls it would check, guardBlock below.)
  let dropAll = false;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return out;
  if (settings.disableAllHooks === true) out.disabled = true;
  if (settings.allowedHttpHookUrls !== undefined) out.httpUrls = strList(settings.allowedHttpHookUrls) || [];
  if (settings.httpHookAllowedEnvVars !== undefined) out.httpEnvVars = strList(settings.httpHookAllowedEnvVars) || [];
  const hooks = settings.hooks;
  if (hooks === undefined) return out;
  if (!hooks || typeof hooks !== "object" || Array.isArray(hooks)) { out.problems.push("hooks must be an object of events"); return out; }
  for (const [event, groups] of Object.entries(hooks)) {
    if (!HOOK_EVENTS.includes(event)) { out.problems.push(event + " is not an event Coder has (it has " + HOOK_EVENTS.join(", ") + ")"); continue; }
    if (!Array.isArray(groups)) { out.problems.push(event + " must be a list of matcher groups"); continue; }
    for (const g of groups) {
      if (!g || typeof g !== "object" || !Array.isArray(g.hooks)) { out.problems.push(event + ": each group needs a hooks list"); continue; }
      if (g.matcher !== undefined && g.matcher !== null && typeof g.matcher !== "string") {
        const guard = GUARD_EVENTS.has(event);
        const said = event + ": a matcher must be one string, such as \"Edit|Write\", not " + (Array.isArray(g.matcher) ? "a list" : typeof g.matcher) + (guard ? ", so none of this file's other hooks load either" : ", so this entry is left out");
        out.problems.push(said); out.matcherProblems.push(said);
        if (guard) dropAll = true;
        continue;
      }
      const matcher = typeof g.matcher === "string" ? g.matcher : "";
      { const bad = matcherProblem(matcher, NARROW.has(event)); if (bad && !NO_MATCHER.has(event)) out.matcherProblems.push(event + ": the matcher " + JSON.stringify(matcher.slice(0, 200)) + " is not a valid regular expression (" + bad + ")" + (GUARD_EVENTS.has(event) ? ", so the calls it would check are blocked until it is fixed" : ", so it matches nothing")); }
      for (const h of g.hooks) {
        if (!h || typeof h !== "object") continue;
        const type = String(h.type || "");
        if (!ALL_TYPES.includes(type)) { out.problems.push(event + ": a hook's type is command, http, mcp_tool, prompt or agent (not " + (type || "no type") + ")"); continue; }
        if (!typesFor(event).includes(type)) { out.problems.push(event + " doesn't take " + type + " hooks"); continue; }
        const base = { event, matcher, type, timeout: timeoutFor(event, h.timeout, type), ...(Number.isFinite(Number(h.timeout)) && Number(h.timeout) > 0 ? { ownTimeout: true } : {}), ...(typeof h.if === "string" && h.if.trim() ? { if: h.if.trim() } : {}), ...(typeof h.statusMessage === "string" && h.statusMessage.trim() ? { statusMessage: h.statusMessage.trim().slice(0, 200) } : {}), source, ...(source === "skill" && h.once === true ? { once: true } : {}) };
        // ("continue" is kept as written too: on Windows without Git Bash a hook with onFailure unset blocks when it fails,
        // one that says "continue" does not. 2026-12-05.)
        const onFailure = h.onFailure === "block" ? { onFailure: "block" } : h.onFailure === "continue" ? { onFailure: "continue" } : {};
        if (type === "command") {
          if (typeof h.command !== "string" || !h.command.trim()) { out.problems.push(event + ": a command hook needs its command"); continue; }
          // (`shell`: bash, or powershell, Claude Code's: "runs that hook in PowerShell. Hooks spawn PowerShell directly, so this
          // works regardless of CLAUDE_CODE_USE_POWERSHELL_TOOL".)
          if (h.shell !== undefined && h.shell !== "bash" && h.shell !== "powershell") { out.problems.push(event + ": a hook's shell is bash or powershell (not " + String(h.shell) + ")"); continue; }
          const args = Array.isArray(h.args) && h.args.every((x) => typeof x === "string") ? h.args : null;
          out.list.push({ ...base, command: h.command, ...(args ? { args } : {}), ...(h.shell === "powershell" && !args ? { shell: "powershell" } : {}), ...(h.async === true ? { async: true } : {}), ...(h.asyncRewake === true ? { asyncRewake: true } : {}), ...onFailure });
        } else if (type === "http") {
          let ok = false;
          try { const u = new URL(String(h.url || "")); ok = u.protocol === "https:" || u.protocol === "http:"; } catch { ok = false; }
          if (!ok) { out.problems.push(event + ": an http hook needs an http or https url"); continue; }
          const headers = h.headers && typeof h.headers === "object" && !Array.isArray(h.headers) ? Object.fromEntries(Object.entries(h.headers).filter(([k, v]) => /^[A-Za-z0-9-]{1,100}$/.test(k) && typeof v === "string").slice(0, 30)) : null;
          out.list.push({ ...base, url: String(h.url), ...(headers ? { headers } : {}), ...(strList(h.allowedEnvVars) ? { allowedEnvVars: strList(h.allowedEnvVars) } : {}), ...onFailure });
        } else if (type === "mcp_tool") {
          // (Claude Code's fields: `server` "Name of an already-configured MCP server to invoke", `tool` "Name of the tool on
          // that server to call", `input` "Arguments passed to the MCP tool", an object; and `onFailure`, "continue" or "block",
          // as on command and http hooks: Claude Code 2.1.328, 2026-11-27.)
          if (typeof h.server !== "string" || !h.server.trim() || typeof h.tool !== "string" || !h.tool.trim()) { out.problems.push(event + ": an mcp_tool hook needs its server and tool"); continue; }
          if (h.input !== undefined && (!h.input || typeof h.input !== "object" || Array.isArray(h.input))) { out.problems.push(event + ": an mcp_tool hook's input is an object of the tool's arguments"); continue; }
          out.list.push({ ...base, server: h.server, tool: h.tool, ...(h.input !== undefined ? { input: h.input } : {}), ...onFailure });
        } else {
          if (typeof h.prompt !== "string" || !h.prompt.trim()) { out.problems.push(event + ": a " + type + " hook needs its prompt"); continue; }
          out.list.push({ ...base, prompt: h.prompt.slice(0, 20_000), ...(typeof h.model === "string" && h.model.trim() ? { model: h.model.trim() } : {}), ...(type === "prompt" && h.continueOnBlock === true ? { continueOnBlock: true } : {}) });
        }
      }
    }
  }
  if (dropAll) out.list = [];
  return out;
}

/**
 * THE OWNER'S HOOKS BOX (Settings): the JSON text as typed → `{ ok, value, error }`. It holds Claude Code's settings shape,
 * `{ "hooks": { … } }` (with `disableAllHooks`, `allowedHttpHookUrls` and `httpHookAllowedEnvVars`), or the hooks object
 * alone; empty is none.
 */
const TOP_KEYS = ["hooks", "disableAllHooks", "allowedHttpHookUrls", "httpHookAllowedEnvVars"];
export function hooksSetting(text) {
  const t = String(text ?? "").trim();
  if (!t) return { ok: true, value: null };
  if (t.length > HOOKS_SETTING_MAX) return { ok: false, error: "The hooks are over " + HOOKS_SETTING_MAX.toLocaleString("en-US") + " characters." };
  let v;
  try { v = JSON.parse(t); } catch (e) { return { ok: false, error: "The hooks are not valid JSON: " + String((e && e.message) || e).slice(0, 200) }; }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, error: "The hooks must be a JSON object, in settings format: { \"hooks\": { \"PreToolUse\": [ … ] } }." };
  const settings = TOP_KEYS.some((k) => v[k] !== undefined) ? v : { hooks: v };
  const r = hooksFrom(settings, "settings");
  if (r.problems.length) return { ok: false, error: r.problems[0] + "." };
  // (A matcher that is not a valid regular expression: said when the box is saved, `badMatcher` (the Worker refuses the save
  // with it); one saved before this check still loads, and blocks what it would check. Safety item 5, 2026-12-15.)
  if (r.matcherProblems.length) return { ok: true, value: valueOf(settings), badMatcher: r.matcherProblems[0] + "." };
  return { ok: true, value: valueOf(settings) };
}
function valueOf(settings) {
  const value = {};
  for (const k of TOP_KEYS) if (settings[k] !== undefined && (k !== "disableAllHooks" || settings[k] === true)) value[k] = settings[k];
  return value;
}

/**
 * Claude Code's matcher: "*", "" or none matches all; only letters, digits, _, -, spaces, `,` and `|`: one exact name or a
 * list; anything else: a JavaScript regular expression, unanchored. `narrow` (FileChanged, StopFailure): only letters, digits,
 * _ and | stay exact names.
 */
/** Why a matcher on the regular-expression path does not compile ("" when it is fine, or is a name list, "", "*" or none). */
export function matcherProblem(matcher, narrow = false) {
  const m = matcher === undefined || matcher === null ? "" : String(matcher);
  if (m === "" || m === "*" || (narrow ? /^[A-Za-z0-9_|]+$/.test(m) : /^[A-Za-z0-9_\- ,|]+$/.test(m))) return "";
  try { new RegExp(m); return ""; } catch (e) { return String((e && e.message) || e).slice(0, 200); }
}
/**
 * THE EVENTS WHOSE HOOKS GUARD A CALL (Claude Code 2.1.288: "Fixed PreToolUse and PermissionRequest hooks being skipped when
 * matching them failed or the tool's input could not be serialized to JSON; the call is now blocked"; debug-your-config.md
 * names PreSkillShellCommand with them). Safety item 5, 2026-12-15.
 */
export const GUARD_EVENTS = new Set(["PreToolUse", "PermissionRequest", "PreSkillShellCommand"]);
/**
 * A GUARD HOOK THAT CANNOT BE MATCHED OR GIVEN ITS INPUT: its result, a block (as a hook whose failure blocks), without running
 * it; null when it runs as usual. `hook.badMatcher` (hooksFor): its matcher does not compile. `input`: what it would get, which
 * must turn into JSON.
 */
export function guardBlock(event, hook, input) {
  if (!GUARD_EVENTS.has(event)) return null;
  const block = (why) => ({ kind: "block", json: null, text: "", reason: cap(why), notice: "", failBlock: true });
  if (hook && hook.badMatcher) return block("its matcher " + JSON.stringify(String(hook.matcher ?? "").slice(0, 200)) + " is not a valid regular expression (" + hook.badMatcher + "); blocking the call rather than skipping this hook");
  try { if (JSON.stringify(input) === undefined) throw new Error("nothing to send"); } catch (e) { return block("the tool's input could not be serialized to JSON (" + String((e && e.message) || e).slice(0, 200) + "); blocking the call rather than skipping this hook"); }
  return null;
}
export function matcherMatches(matcher, value, narrow = false) {
  const m = matcher === undefined || matcher === null ? "" : String(matcher);
  if (m === "" || m === "*") return true;
  if (narrow ? /^[A-Za-z0-9_|]+$/.test(m) : /^[A-Za-z0-9_\- ,|]+$/.test(m)) return m.split(narrow ? /\|/ : /[|,]/).map((x) => x.trim()).filter(Boolean).includes(String(value));
  try { return new RegExp(m).test(String(value)); } catch { return false; }
}

/** One handler's key, for "If you define the same handler in more than one settings file, it runs once". */
// (The same handler is its type, what it runs, and its `if` and shell: two with the same command under different `if` values
// are two handlers, and each runs when it matches; Claude Code: "If you define the same handler in more than one settings
// file, it runs once". Bash docs pass 9.)
// ("A plugin's or skill's copy of the same handler stays separate": two plugins whose hooks are both written
// "${CLAUDE_PLUGIN_ROOT}/check.sh" run two different scripts, so the plugin is part of the key. 2026-12-22.)
// (An mcp_tool hook is its server, tool and input: Claude Code's `mcp_tool\0server\0tool\0input`.)
const handlerKey = (h) => h.type + "\u0000" + (h.type === "command" ? h.command + "\u0000" + JSON.stringify(h.args || null) : h.type === "http" ? h.url : h.type === "mcp_tool" ? h.server + "\u0000" + h.tool + "\u0000" + JSON.stringify(h.input || {}) : h.prompt) + "\u0000" + String(h.if || "") + "\u0000" + String(h.shell || "") + (h.skill ? "\u0000skill:" + h.skill : h.agent ? "\u0000agent:" + h.agent : "") + (h.plugin || h.pluginId ? "\u0000plugin:" + String(h.pluginId || h.plugin) : "");

/**
 * THE HOOKS THAT RUN FOR ONE EVENT, deduplicated: `value` is what the matcher filters (a tool's name, how a session started,
 * what started a summary, a changed file's name, an error's type); for a tool event, `call` `{ tool, input, ctx }` for `if`
 * ("On other events, a hook with if set never runs"). A Bash matcher also fires on a Monitor's command, on PreToolUse and
 * PermissionRequest.
 */
export function hooksFor(all, event, value = "", call = null) {
  const seen = new Set(), out = [];
  for (const h of Array.isArray(all) ? all : []) {
    if (!h || h.event !== event) continue;
    // A BASH MATCHER ON A MONITOR'S COMMAND (Bash docs pass 8; Claude Code 2.1.314: "A PreToolUse or PermissionRequest hook
    // with a Bash matcher also runs on shell commands Claude starts with the Monitor tool, but its allow and updatedInput
    // have no effect on them"; it "gets a Bash call"; it "doesn't run for a WebSocket watch", nor "if its if names Monitor").
    // (An environment tool or request_secret also by the claude-code-remote server's other two names: D2 of recheck 3.)
    // (A guard hook whose matcher does not compile is not skipped: it is kept, marked, and blocks the call: guardBlock.)
    const badMatcher = GUARD_EVENTS.has(event) && !NO_MATCHER.has(event) ? matcherProblem(h.matcher, NARROW.has(event)) : "";
    if (badMatcher) { const key = handlerKey(h); if (!seen.has(key)) { seen.add(key); out.push({ ...h, badMatcher }); } continue; }
    const own = NO_MATCHER.has(event) || matcherMatches(h.matcher, value, NARROW.has(event)) || (TOOL_EVENTS.has(event) && remoteAliases(value).some((v) => matcherMatches(h.matcher, v)));
    const viaBash = !own && value === "Monitor" && (event === "PreToolUse" || event === "PermissionRequest") && matcherMatches(h.matcher, "Bash");
    if (!own && !viaBash) continue;
    if (viaBash && call && call.ws) continue;
    let noGrant = viaBash;
    if (h.if) {
      if (!(TOOL_EVENTS.has(event) || event === "PreSkillShellCommand") || !call) continue;
      const named = (/^([A-Za-z_][A-Za-z0-9_-]*)/.exec(String(h.if).trim()) || [])[1] || "";
      if (viaBash && named === "Monitor") continue;
      // (A matcher that includes Monitor with an `if` naming Bash: the Monitor call's input, its command matched the Bash
      // way, "but allow and updatedInput have no effect".)
      const tool = call.tool === "Monitor" && named === "Bash" ? "Bash" : call.tool;
      if (![tool, ...remoteAliases(tool)].some((t) => ifRuleMatches(h.if, t, call.input, call.ctx || {}))) continue;
      if (call.tool === "Monitor" && named === "Bash") noGrant = true;
    }
    const key = handlerKey(h);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(viaBash ? { ...h, asBash: true, noGrant: true } : noGrant ? { ...h, noGrant: true } : h);
  }
  return out;
}
/**
 * A RULE AS A PERMISSION UPDATE ENTRY HAS IT (Bash docs pass 8; Claude Code: "rules is an array of {toolName, ruleContent?}
 * objects"; "Bash or Bash(*): { toolName: \"Bash\" }, because both match the whole tool"), and back.
 */
export function ruleEntry(rule) {
  const m = /^([A-Za-z_][A-Za-z0-9_-]*)(?:\(([\s\S]*)\))?$/.exec(String(rule || "").trim());
  if (!m) return null;
  return m[2] === undefined || m[2].trim() === "*" || m[2].trim() === "" ? { toolName: m[1] } : { toolName: m[1], ruleContent: m[2] };
}
export function entryRule(e) {
  if (!e || typeof e !== "object" || typeof e.toolName !== "string" || !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(e.toolName)) return "";
  return typeof e.ruleContent === "string" && e.ruleContent.trim() ? e.toolName + "(" + e.ruleContent + ")" : e.toolName;
}
/** A Monitor call's input as a Bash matcher's hook gets it: a Bash call (Claude Code 2.1.314). */
export function asBashInput(input) {
  const ti = input && input.tool_input && typeof input.tool_input === "object" ? input.tool_input : {};
  return { ...input, tool_name: "Bash", tool_input: { command: String(ti.command || ""), ...(typeof ti.description === "string" ? { description: ti.description } : {}), run_in_background: true } };
}
/** A hook's answer with its allow and updatedInput taken out ("have no effect"), its deny and ask kept. */
export function withoutGrant(event, result) {
  if (!result || !result.json || typeof result.json !== "object") return result;
  const j = { ...result.json };
  if (j.hookSpecificOutput && typeof j.hookSpecificOutput === "object") {
    const spec = { ...j.hookSpecificOutput };
    delete spec.updatedInput;
    if (event === "PreToolUse" && spec.permissionDecision === "allow") delete spec.permissionDecision;
    if (event === "PermissionRequest" && spec.decision && typeof spec.decision === "object" && spec.decision.behavior === "allow") delete spec.decision;
    j.hookSpecificOutput = spec;
  }
  if (j.decision === "approve" || j.decision === "allow") delete j.decision;
  return { ...result, json: j };
}

/**
 * THE SCRIPTS PERMISSION HOOKS RUN (safety item 3 of 2026-12-15; Claude Code 2.1.346: "Changed auto mode to check Claude's
 * edits to scripts that your PreToolUse and PermissionRequest hooks run"): the full paths a command hook of those events
 * names, in `command` and each of `args`: a word with a / in it, or one ending in a script's extension, its placeholders
 * (${CLAUDE_PROJECT_DIR}, $CLAUDE_PROJECT_DIR, ${CODER_PROJECT_DIR}, ${CLAUDE_PLUGIN_ROOT}, ${CLAUDE_PLUGIN_DATA}) and a
 * leading ~ put in, a relative one from the project (where hooks run). Pure: no file is read. → [path].
 * IN A WINDOWS CHAT (FC33, 2026-12-22): every spelling, D:\x, D:/x, /d/x and hooks\x, is given as Git Bash writes it, /d/x, the
 * form the shell checks use. Before, the project's own folder made names no path matches, and a full one was passed over.
 */
/** A shell-form command's words, roughly as sh splits them: quotes join, blanks and ; | & ( ) < > separate. `ps`: as PowerShell
 *  does, where \ is a plain character. (In sh's double quotes too, except before $ ` " and itself.) */
function shellWords(t, ps = false) {
  const out = [];
  let w = "", inWord = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === "'") { const j = t.indexOf("'", i + 1); w += j < 0 ? t.slice(i + 1) : t.slice(i + 1, j); i = j < 0 ? t.length : j; inWord = true; continue; }
    if (ch === '"') { let j = i + 1; for (; j < t.length && t[j] !== '"'; j++) { if (!ps && t[j] === "\\" && j + 1 < t.length && /[$`"\\\n]/.test(t[j + 1])) j++; w += t[j]; } i = j; inWord = true; continue; }
    if (!ps && ch === "\\" && i + 1 < t.length) { w += t[++i]; inWord = true; continue; }
    if (/[\s;|&()<>]/.test(ch)) { if (inWord) out.push(w); w = ""; inWord = false; continue; }
    w += ch; inWord = true;
  }
  if (inWord) out.push(w);
  return out;
}
const SCRIPT_EXT = /\.(sh|bash|zsh|fish|py|js|mjs|cjs|ts|rb|pl|php|ps1|psm1|bat|cmd|lua|r|jl)$/i;
export function hookScriptPaths(list, { root = "", home = "" } = {}) {
  const out = new Set();
  const norm = (p) => { const parts = []; for (const x of p.split("/")) { if (!x || x === ".") continue; if (x === "..") parts.pop(); else parts.push(x); } return "/" + parts.join("/"); };
  const win = !!driveMsys(root), px = (p) => (win && posixFull(gitBashPath(String(p || ""), true))) || String(p || "");
  const base = px(root || "/").replace(/\/+$/, "") || "/";
  const homeDir = px(home).replace(/\/+$/, "");
  for (const h of Array.isArray(list) ? list : []) {
    if (!h || h.type !== "command" || (h.event !== "PreToolUse" && h.event !== "PermissionRequest") || typeof h.command !== "string") continue;
    const put = (x) => {
      let y = String(x);
      for (const [n, v] of [["CLAUDE_PROJECT_DIR", base], ["CODER_PROJECT_DIR", base], ["CLAUDE_PLUGIN_ROOT", px(h.pluginRoot)], ["CLAUDE_PLUGIN_DATA", px(h.pluginData)]]) if (v) y = y.split("${" + n + "}").join(v).split("${env:" + n + "}").join(v).replace(new RegExp("\\$env:" + n + "(?![A-Za-z0-9_])", "gi"), () => v).replace(new RegExp("\\$" + n + "(?![A-Za-z0-9_])", "g"), v);
      return y;
    };
    // (Shell form: split into words as a shell would, roughly: quotes kept together, ;, |, & and parentheses between words.)
    const words = [];
    for (const text of [h.command, ...(Array.isArray(h.args) ? h.args : [])]) {
      if (Array.isArray(h.args)) { words.push(put(text)); continue; }
      // (A PowerShell hook's \ is a plain character; a Windows hook that names no shell is read both ways.)
      if (h.shell !== "powershell") words.push(...shellWords(put(text)));
      if (h.shell === "powershell" || (win && !h.shell)) words.push(...shellWords(put(text), true));
    }
    for (let w of words) {
      w = String(w).trim();
      if (win || h.shell === "powershell") w = (win && driveMsys(plainWinPath(w))) || w.replace(/\\/g, "/");
      if (win) w = px(w);
      if (!w || w.startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w) || /[$`*?]/.test(w)) continue;
      if (!w.includes("/") && !SCRIPT_EXT.test(w)) continue;
      if (w === "~" || w.startsWith("~/")) { if (!homeDir) continue; w = homeDir + w.slice(1); }
      if (/^[A-Za-z]:[\\/]/.test(w) || /^[a-z]+:\/\//i.test(w)) continue;
      const full = norm(w.startsWith("/") ? w : base + "/" + w);
      if (full === "/" || full.startsWith("/dev/")) continue;
      out.add(full);
    }
  }
  return [...out];
}

/**
 * HOOK APPROVALS IN AUTO MODE (safety item 2 of 2026-12-15; Claude Code's permissions.md: "In auto mode, Claude Code ignores an
 * "allow" from a PreToolUse or PermissionRequest hook in a skill, command, or subagent. These hooks can still deny a call, and
 * an "allow" with updatedInput still works for AskUserQuestion and ExitPlanMode"; changelog 2.1.345: "hooks in your settings
 * and plugins can still approve"). A hook from a skill's or an agent's frontmatter (Coder's commands are skills): `source`
 * "skill" or "agent".
 */
export const fromFrontmatter = (h) => !!h && (h.source === "skill" || h.source === "agent");
export function autoIgnoresAllow(event, hook, tool, mode) {
  return mode === "auto" && (event === "PreToolUse" || event === "PermissionRequest") && fromFrontmatter(hook) && !KEEPS_HOOK_ALLOW.has(String(tool));
}
/** The tools whose frontmatter hook allow (with updatedInput) still answers in Auto, as Claude Code's, in both spellings. */
const KEEPS_HOOK_ALLOW = new Set(["AskUserQuestion", "ExitPlanMode", "ask_user_question", "exit_plan_mode"]);
/** A hook's answer with its allow taken out (its deny and ask kept; a PreToolUse hook's updatedInput kept too). */
export function withoutAllow(event, result) {
  if (!result || !result.json || typeof result.json !== "object") return result;
  const j = { ...result.json };
  if (j.hookSpecificOutput && typeof j.hookSpecificOutput === "object") {
    const spec = { ...j.hookSpecificOutput };
    if (event === "PreToolUse" && spec.permissionDecision === "allow") delete spec.permissionDecision;
    if (event === "PermissionRequest" && spec.decision && typeof spec.decision === "object" && spec.decision.behavior === "allow") delete spec.decision;
    j.hookSpecificOutput = spec;
  }
  if (j.decision === "approve" || j.decision === "allow") delete j.decision;
  return { ...result, json: j };
}

/**
 * THE FILES FILECHANGED HOOKS WATCH, from their matchers (Claude Code: "the value is split on | and each segment is registered
 * as a literal filename in the working directory"; an omitted matcher adds nothing, a "*" registers itself).
 */
export function watchedNames(all) {
  const out = new Set();
  for (const h of Array.isArray(all) ? all : []) if (h && h.event === "FileChanged" && h.matcher) for (const n of h.matcher.split("|").map((x) => x.trim()).filter(Boolean)) out.add(n);
  return [...out].slice(0, 200);
}

/**
 * A FILE TOOL'S PATH AS CLAUDE CODE'S HOOKS SEE IT (round 6, 2026-11-14; the owner: "do what claude code does"; Claude Code
 * 2.1.325's hooks reference: "For the file tools Write, Edit, and Read, tool_input.file_path is always absolute: Claude Code
 * expands ~ and relative paths before hooks run, so a hook that matches on paths can't be bypassed via ~ or a relative
 * spelling of the same path"; its program: Read's, Write's, Edit's and NotebookEdit's backfillObservableInput, its Nb, made
 * before its PreToolUse, PermissionRequest, PostToolUse, PostToolUseFailure and PermissionDenied hooks and its permission
 * checks; Grep's, Glob's and LSP's paths are left as the model gave them, and so is PostToolBatch's input): trimmed; an empty
 * one, the folder Coder's commands are in; `~` and `~/…`, the home folder; a full one made plain (a `/` at its end kept); a
 * short one from the folder Coder's commands are in (`at.cwd`). One that is no string, is over 4,096 characters, holds a NUL
 * byte, or ends in white space once made plain (paths Claude Code's file tools refuse before any hook) stays as given, as
 * does a `~` one with no home folder known.
 */
export function hookPath(p, { cwd = "", home = "" } = {}) {
  if (typeof p !== "string" || p.length > 4096 || p.includes("\0")) return p;
  if (driveMsys(cwd)) return winHookPath(p, cwd, home);
  const base = typeof cwd === "string" && cwd.startsWith("/") ? cwd : "/";
  const h = typeof home === "string" && home.startsWith("/") ? home : "";
  // (Node's path.posix.normalize, which Claude Code's path code is: `..` above the root dropped, a `/` at the end kept.)
  const plain = (x) => {
    const out = [];
    for (const seg of x.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") { out.pop(); continue; }
      out.push(seg);
    }
    const body = out.join("/");
    return "/" + body + (body && x.endsWith("/") ? "/" : "");
  };
  const once = (x) => {
    const n = x.trim();
    if (!n) return plain(base);
    if (n === "~" || n.startsWith("~/")) { if (!h) return null; const rest = n.slice(2); return n === "~" ? h : plain(rest ? h + "/" + rest : h); }
    if (n.startsWith("/")) return plain(n);
    const r = plain(base + "/" + n);
    return r.length > 1 ? r.replace(/\/$/, "") : r;
  };
  const full = once(p);
  return full !== null && once(full) === full ? full : p;
}
/**
 * hookPath IN A WINDOWS CHAT (FC34, 2026-12-22): the same, as Windows writes it, D:\proj\src\a.txt, from any spelling (short, D:/x,
 * /d/x, ~). Before, a short path became "/src/a.txt" and a full one stayed as given, so a hook that blocks by path was told a
 * place that isn't there.
 */
function winHookPath(p, cwd, home) {
  // (A drive or \\server\share path made plain: \ between names, `.` and `..` worked out, never above its top. No node: module here.)
  const plain = (x) => {
    const t = x.replace(/\//g, "\\"), top = (/^[A-Za-z]:|^\\\\[^\\]+\\[^\\]+/.exec(t) || [""])[0], out = [];
    if (!top) return x;
    for (const s of t.slice(top.length).split("\\")) { if (!s || s === ".") continue; if (s === "..") out.pop(); else out.push(s); }
    return top + "\\" + out.join("\\") + (out.length && t.endsWith("\\") ? "\\" : "");
  };
  const n = gitBashPath(plainWinPath(p.trim()), true);
  if (!n) return plain(cwd);
  if (n === "~" || /^~[\\/]/.test(n)) return isFullPath(home) ? plain(home + "\\" + n.slice(1)) : p;
  if (/^[\\/]{2}/.test(n) || /^[A-Za-z]:[\\/]/.test(n)) return plain(n);
  // (One from the drive's top, /tmp/x, is on the drive the commands are on, as the tools open it.)
  return /^[\\/]/.test(n) ? plain(cwd.slice(0, 2) + n) : plain(cwd + "\\" + n).replace(/([^:])\\$/, "$1");
}
/** The tools whose path hooks see in full: Coder's read, write and edit (Claude Code's Read, Write and Edit). */
const FULL_PATH_TOOLS = new Set(["read", "write", "edit"]);
/**
 * A tool call's input as a hook sees it: Coder's own, and Claude Code's names beside them (`file_path`; for the question
 * card, AskUserQuestion's `questions` list, each question with `multiSelect`). (The lsp tool's input is Claude Code's own
 * since 2026-11-14, `operation`, `filePath`, `line`, `character`, `query`: given as it is, with no `file_path`.)
 * `at` ({ cwd, home }, round 6): read's, write's and edit's path in full, both names, as Claude Code's hooks get it (hookPath);
 * without it, as Grok gave it (PostToolBatch's: Claude Code gives that event the model's own input).
 */
export function hookToolInput(name, args, at = null, { asSent = false } = {}) {
  const a = args && typeof args === "object" ? { ...args } : {};
  if ((name === "read" || name === "write" || name === "edit") && typeof a.path === "string" && a.file_path === undefined) a.file_path = a.path;
  // (The owner's read size, Coder's own input to its read: never Grok's, so never a hook's. Batch 8.)
  if (name === "read") delete a.read_chars;
  // (TaskStop's own input name, task_id. 2026-11-23.)
  // (And only that one, as TaskStop's input has it: Coder's `job` was given beside it until 2026-12-22, FC18.)
  if (name === "stop_job") { if (typeof a.job === "string" && a.task_id === undefined) a.task_id = a.job; delete a.job; }
  // (NotebookEdit's own input names: notebook_path, never Coder's `path`. Batch 5.)
  if (name === "notebook_edit") { if (typeof a.notebook_path !== "string" && typeof a.path === "string") a.notebook_path = a.path; delete a.path; delete a.file_path; if (at && typeof a.notebook_path === "string") a.notebook_path = hookPath(a.notebook_path, at); }
  if (at && FULL_PATH_TOOLS.has(name)) for (const k of ["path", "file_path"]) if (typeof a[k] === "string") a[k] = hookPath(a[k], at);
  // (Claude Code's Read, Write and Edit inputs carry file_path only, and Edit's old_string and new_string: Grok's old_str and
  // new_str, which Coder's edit also takes, are given under Claude Code's names before any hook runs. 2026-11-27.)
  // (Not for PostToolBatch, `asSent`: it gets Grok's calls as sent.)
  if (!asSent && (name === "read" || name === "write" || name === "edit") && typeof a.file_path === "string") delete a.path;
  if (!asSent && name === "edit") for (const [k, cc] of [["old_str", "old_string"], ["new_str", "new_string"]]) { if (typeof a[cc] !== "string" && typeof a[k] === "string") a[cc] = a[k]; delete a[k]; }
  if (name === "ask_user") {
    // (The single question of before, as Claude Code's list of one.)
    if (!(Array.isArray(a.questions) && a.questions.length) && a.question !== undefined) a.questions = [{ question: a.question, header: a.header, options: a.options, multi_select: a.multi_select }];
    if (Array.isArray(a.questions)) a.questions = a.questions.map((q) => (q && typeof q === "object" && !Array.isArray(q) && q.multiSelect === undefined ? { ...q, multiSelect: q.multi_select === true } : q));
  }
  return a;
}
/**
 * A hook's `updatedInput` as Coder's tool takes it (`file_path` back to `path`). Coder's ask_user takes Claude Code's
 * `multiSelect` as it is (the owner, 2026-11-14: "Do all the talk to you tools execpt for the notify one"); Gloopy's own
 * reads `multi_select`, given beside it.
 */
export function toolInputFromHook(name, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const a = { ...input };
  if ((name === "read" || name === "write" || name === "edit") && typeof a.file_path === "string") { a.path = a.file_path; delete a.file_path; }
  if (name === "notebook_edit" && typeof a.notebook_path === "string") a.path = a.notebook_path;
  if (name === "stop_job") { const id = [a.task_id, a.shell_id, a.job].find((v) => typeof v === "string" && v); if (id) a.job = id; delete a.task_id; delete a.shell_id; }
  if (name === "ask_user" && Array.isArray(a.questions)) a.questions = a.questions.map((q) => (!q || typeof q !== "object" || Array.isArray(q) || typeof q.multiSelect !== "boolean" ? q : { ...q, multi_select: q.multiSelect }));
  return a;
}
/**
 * THE PATH A FILE TOOL RUNS WITH AFTER A HOOK'S NEW INPUT (round 6; Claude Code 2.1.325's own way, its vCr): the hook's path
 * made full (hookPath, as Claude Code fills in a hook's rewrite before it goes on); when that is the file Grok named
 * (`given`, the call's input before the hook), Grok's own spelling of it, as Claude Code calls the tool with the model's path
 * then. `args` and `given` are the tool's inputs (Coder's `path`); others are given back as they are.
 */
export function givenPathKept(name, args, given, at = {}) {
  if (!FULL_PATH_TOOLS.has(name) || !args || typeof args !== "object" || typeof args.path !== "string") return args;
  const was = given && typeof given === "object" ? (typeof given.path === "string" ? given.path : typeof given.file_path === "string" ? given.file_path : undefined) : undefined;
  const full = hookPath(args.path, at);
  return { ...args, path: was !== undefined && full === hookPath(was, at) ? was : full };
}

// A HOOK ANSWERS CODER'S QUESTION CARD (Claude Code's AskUserQuestion with a PreToolUse hook's "allow" and updatedInput:
// "echo back the original questions array and add an answers object mapping each question's text to the chosen answer";
// `answers`: "Maps question text to the selected option label. Multi-select answers join labels with commas").
const NOTES_ONLY = "(notes only)";
const ownKey = (o, k) => (o && typeof o === "object" && !Array.isArray(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const kindOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
/** Labels joined as Claude Code joins a multi-select answer: ", " between them, a label with ", " or a quote in quotes. */
export const joinLabels = (labels) => labels.map((t) => (t.includes(", ") || t.includes('"') ? JSON.stringify(t) : t)).join(", ");
/** A multi-select answer split back into its labels, as Claude Code splits one (null when it is not a list of labels). */
export function splitLabels(s) {
  const out = [];
  let n = String(s);
  for (;;) {
    if (n.startsWith('"')) {
      let end = -1, esc = false;
      for (let i = 1; i < n.length; i++) { const ch = n[i]; if (esc) { esc = false; continue; } if (ch === "\\") { esc = true; continue; } if (ch === '"') { end = i; break; } }
      if (end === -1) return null;
      try { const v = JSON.parse(n.slice(0, end + 1)); if (typeof v !== "string") return null; out.push(v); } catch { return null; }
      n = n.slice(end + 1);
    } else {
      const at = n.indexOf(", "), part = at === -1 ? n : n.slice(0, at);
      if (part.includes('"')) return null;
      out.push(part);
      n = at === -1 ? "" : n.slice(at);
    }
    if (n === "") break;
    if (!n.startsWith(", ")) return null;
    n = n.slice(2);
    if (n === "") return null;
  }
  return out;
}
/**
 * A hook's answers (and notes) for the question card, checked as Claude Code checks AskUserQuestion's input: `answers`
 * maps a question's text to a label (a list of labels is joined with ", "), `annotations` maps it to { notes, preview }.
 * Returns { answers, annotations }, or { problem }: Claude Code's refusal of a hook's rewrite that fails the tool's schema.
 */
export function hookAnswers(input) {
  const issues = [];
  const typeIssue = (param, expected, got) => issues.push("The parameter `" + param + "` type is expected as `" + expected + "` but provided as `" + got + "`");
  let answers, annotations;
  const a = input && typeof input === "object" ? input : {};
  if (a.answers !== undefined) {
    if (kindOf(a.answers) !== "object") typeIssue("answers", "record", kindOf(a.answers));
    else {
      answers = {};
      for (const [k, v] of Object.entries(a.answers)) {
        const j = Array.isArray(v) && v.every((x) => typeof x === "string") ? v.join(", ") : v;
        if (typeof j === "string") answers[k] = j; else typeIssue("answers." + k, "string", kindOf(v));
      }
    }
  }
  if (a.annotations !== undefined) {
    if (kindOf(a.annotations) !== "object") typeIssue("annotations", "record", kindOf(a.annotations));
    else {
      annotations = {};
      for (const [k, v] of Object.entries(a.annotations)) {
        if (kindOf(v) !== "object") { typeIssue("annotations." + k, "object", kindOf(v)); continue; }
        const o = {};
        for (const f of ["preview", "notes"]) if (v[f] !== undefined) { if (typeof v[f] === "string") o[f] = v[f]; else typeIssue("annotations." + k + "." + f, "string", kindOf(v[f])); }
        annotations[k] = o;
      }
    }
  }
  if (issues.length) return { problem: "PreToolUse hook for AskUserQuestion returned updatedInput that failed schema validation: AskUserQuestion failed due to the following " + (issues.length > 1 ? "issues" : "issue") + ": " + issues.join("\n") + " The tool input from the model was valid; the hook's rewrite of it was not." };
  return { answers, annotations };
}
/**
 * What Coder is told of the owner's answers to its questions, in Claude Code's words (its AskUserQuestion result; "the
 * user" is "the owner", as in Coder's other texts; the owner, 2026-11-14: "Do all the talk to you tools execpt for the
 * notify one"): "The owner responded: …" for a message they typed instead of answering (`response`); "Your questions have
 * been answered: …" when each answer is one of the choices; "The owner answered: …" when one is not (or has notes); "The
 * owner did not answer the questions." when none was given. `questions`: { key (the text the answers use), text, labels,
 * multi }. `shown` is the answers alone, for the note on the page.
 */
export function answeredText(questions, answers, annotations, { response = "" } = {}) {
  const shown = questions.map((q) => {
    const w = ownKey(answers, q.key), g = ownKey(annotations, q.key);
    const given = !!w && w !== NOTES_ONLY;
    if (!given && !(g && g.notes)) return null;
    const d = [given ? '"' + q.text + '"="' + w + '"' : '"' + q.text + '"=(no option selected)'];
    if (g && g.preview) d.push("selected preview:\n" + g.preview);
    if (g && g.notes) d.push("notes: " + g.notes);
    return d.join(" ");
  }).filter((x) => x !== null).join(", ");
  if (typeof response === "string" && response.trim()) return { text: "The owner responded: " + response, shown };
  if (!shown) return { text: "The owner did not answer the questions.", shown: "" };
  const fits = questions.every((q) => {
    const g = ownKey(annotations, q.key);
    if (g && g.notes) return false;
    const y = ownKey(answers, q.key), k = new Set(q.labels);
    if (Array.isArray(y)) return q.multi === true && y.length > 0 && y.every((x) => k.has(x));
    if (!y || y === NOTES_ONLY) return true;
    if (k.has(y)) return true;
    if (q.multi !== true) return false;
    const b = splitLabels(y);
    return b !== null && b.length >= 1 && joinLabels(b) === y && b.every((x) => k.has(x));
  });
  return { text: fits ? "Your questions have been answered: " + shown + ". You can now continue with these answers in mind." : "The owner answered: " + shown + ". Read the answers carefully \u2014 they may request clarification, changes, or that you not proceed \u2014 and follow what they actually say.", shown };
}

/**
 * A hook's name in a message: `[<command>]`, as Claude Code names a command hook ("PreToolUse:Bash hook error:
 * [${CLAUDE_PROJECT_DIR}/.claude/hooks/no-rm.sh]: …"); its address for an HTTP hook, "prompt" or "agent" for the others.
 */
export const hookName = (h) => "[" + hookKind(h) + "]";
/**
 * WHICH PLUGIN A BLOCK CAME FROM (Claude Code's plugins troubleshooting, "A plugin hook blocks a tool call or prompt": "When a
 * plugin's hook blocks this way [exit 2] and its stderr is the blocking message, the error ends with `This hook comes from the
 * <plugin> plugin.`"; owner-approved 2026-12-19). Tried in Claude Code 2.1.353: the plugin is named by its id ("guard-plug@inline"),
 * after the hook's stderr as it printed it and a new line (so a blank line when stderr ended with one), and after "No stderr
 * output" and one new line; a JSON block's reason and a settings hook's block name no plugin. → "" for a hook of no plugin.
 */
export function pluginNote(hook, result) {
  const name = hook && typeof hook.pluginId === "string" && hook.pluginId ? hook.pluginId : hook && typeof hook.plugin === "string" ? hook.plugin : "";
  if (!name) return "";
  return (result && result.stderrNl && result.reason ? "\n\n" : "\n") + "This hook comes from the " + name.slice(0, 130) + " plugin.";
}
/**
 * (Claude Code's cloud names a hook by its kind, "command hook", "http hook", …, never by its command or address: a hook
 * that exited 2 gave "PreToolUse:Bash hook error: [command hook]: …" in its command-line version, 2026-11-11, with the
 * cloud's settings; the owner: "yes copy all of them".)
 */
export const hookKind = (h) => (h && typeof h.type === "string" && h.type !== "command" ? h.type : "command") + " hook";
/**
 * A HOOK'S NOTICE AS THE CHAT SHOWS IT ("<Event>:<Tool> hook error: [<command>]: <why>"): whole up to `max` characters; past
 * that its command is cut short ("…"), never the reason after it (live test round 3: a 1,000-character hook command filled
 * the chat's 600 characters, so "Hook returned incorrect event name …" never showed; Claude Code shows the whole line).
 */
export function hookNoteText(n, max = 600) {
  const s = String(n ?? "");
  if (s.length <= max) return s;
  const m = /^(.{0,80}? hook (?:blocking )?error(?: from command)?: \[)([\s\S]*?)(\]: )((?:Hook returned|Hook output|Failed with|Timed out|Request failed|The response|PreToolUse hook|PostToolUse hook)[\s\S]*|[\s\S]*)$/.exec(s);
  if (!m) return s.slice(0, max);
  const why = m[4].length > 1400 ? m[4].slice(0, 1400) + "…" : m[4];
  const room = Math.max(120, max - m[1].length - m[3].length - Math.min(why.length, max - 200));
  return m[1] + (m[2].length > room ? m[2].slice(0, room) + "…" : m[2]) + m[3] + why;
}
const cap = (s) => { const t = String(s ?? ""); return t.length > HOOK_TEXT_MAX ? t.slice(0, 2000) + "\n… (" + (t.length - 2000).toLocaleString("en-US") + " more characters left out)" : t; };
const BLOCK_FAIL = 'blocking because onFailure is "block"';
/**
 * WINDOWS WITHOUT GIT BASH (2026-12-05; hooks.md, "Failed hooks on Windows without Git Bash": "a command hook on
 * `PreToolUse`, `PermissionRequest`, or `PreSkillShellCommand` failed or timed out and blocked it: `blocking because Git
 * Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict.`" / "Without Git Bash, any exit code other
 * than 0 or 2 from that hook counts as a failure, even when it prints JSON that doesn't deny the call." / "If the error also
 * says `PowerShell started no program`": "a `command` that is only quoted strings … which PowerShell prints instead of
 * running"). Shell-form command hooks with `onFailure` unset only (the docs' line 952). The local runner says once, at its
 * start, whether this computer is such a one (setHooksNoGitBash).
 */
export const NO_BASH_FAIL = "blocking because Git Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict.";
export const PS_NO_PROGRAM = "PowerShell started no program";
const NO_BASH_EVENTS = new Set(["PreToolUse", "PermissionRequest", "PreSkillShellCommand"]);
let HOOKS_NO_GIT_BASH = false;
export function setHooksNoGitBash(on) { HOOKS_NO_GIT_BASH = on === true; }
export const hooksNoGitBash = () => HOOKS_NO_GIT_BASH;
/** A command that is only quoted strings, which PowerShell prints instead of running. */
export const psOnlyQuoted = (command) => /^\s*(?:"[^"]*"|'[^']*')(?:\s+(?:"[^"]*"|'[^']*'))*\s*$/.test(String(command ?? ""));

/**
 * Stdout as Claude Code reads it: one JSON object "with nothing around it but whitespace", else plain text (or a parse
 * failure). Its own rules (2.1.322, Bash docs pass 9): several lines that are each JSON, none of them a hook's answer (no
 * field Claude Code reads), are plain text ("Hook output is several JSON documents, treating as plain text"), such as a
 * program's log; any other object that does not parse is a failure, in its words (`bad`).
 */
const HOOK_FIELDS = new Set(["continue", "suppressOutput", "stopReason", "decision", "reason", "systemMessage", "hookSpecificOutput", "async", "asyncTimeout"]);
const severalDocs = (t) => {
  const lines = t.split("\n").filter((l) => l.trim());
  if (lines.length < 2) return false;
  return lines.every((l) => { try { const v = JSON.parse(l.trim()); return !(v && typeof v === "object" && !Array.isArray(v)) || !Object.keys(v).some((k) => HOOK_FIELDS.has(k)); } catch { return false; } });
};
export const notJson = (err) => "Hook output looks like a JSON object but is not valid JSON \u2014 " + err + ". Emit the payload with a JSON encoder (jq, ConvertTo-Json, json.dumps) rather than string concatenation so backslashes and quotes inside strings are escaped.";
function readStdout(stdout) {
  const t = String(stdout || "").trim();
  if (!(t.startsWith("{") && t.endsWith("}"))) return { json: null, bad: "" };
  try { const v = JSON.parse(t); return v && typeof v === "object" && !Array.isArray(v) ? { json: v, bad: "" } : { json: null, bad: "not a JSON object" }; } catch (e) {
    if (severalDocs(t)) return { json: null, bad: "" };
    return { json: null, bad: String((e && e.message) || e).slice(0, 200) };
  }
}
/**
 * A hook's answer for another event (Claude Code: "Hook returned incorrect event name: expected '…' but got '…'"), or one
 * with no event name at all, in Claude Code's words for that (2.1.322: "Hook JSON output validation failed — …", the
 * hook's output, then the shape it expects, HOOK_SHAPE; tried in its command-line version, 2026-11-11), or "".
 */
export function wrongEvent(event, json) {
  const sp = json && json.hookSpecificOutput;
  // (PreSkillShellCommand: "To use one script on both events, leave hookEventName as PreToolUse".)
  if (!sp || typeof sp !== "object" || sp.hookEventName === event || (event === "PreSkillShellCommand" && sp.hookEventName === "PreToolUse")) return "";
  if (sp.hookEventName === undefined) return "Hook JSON output validation failed \u2014 hookSpecificOutput is missing required field \"hookEventName\"\n\nThe hook's output was: " + JSON.stringify(json, null, 2).slice(0, 4000) + "\n\nExpected schema:\n" + HOOK_SHAPE;
  return "Hook returned incorrect event name: expected '" + event + "' but got '" + (typeof sp.hookEventName === "string" ? sp.hookEventName : JSON.stringify(sp.hookEventName)) + "'. Full stdout: " + JSON.stringify(json, null, 2).slice(0, 4000);
}
/**
 * AN ANSWER OF THE WRONG SHAPE (audit M-c-16; Claude Code: JSON that "parsed as JSON but failed schema validation" is a
 * non-blocking error, and nothing in it applies; exit 2 still blocks with stderr as the reason): the first field listed in
 * HOOK_SHAPE with the wrong type or value, in Claude Code's "Hook JSON output validation failed — …" form, or "". Fields
 * the docs do not list are left alone.
 */
export function badShape(event, json) {
  if (!json || typeof json !== "object") return "";
  const kind = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
  const checks = [];
  const top = (k, want) => { if (json[k] !== undefined) checks.push([k, json[k], want]); };
  top("continue", "boolean"); top("suppressOutput", "boolean");
  for (const k of ["stopReason", "reason", "systemMessage", "terminalSequence"]) top(k, "string");
  if (json.decision !== undefined) checks.push(["decision", json.decision, ["approve", "block"]]);
  const sp = json.hookSpecificOutput;
  if (sp !== undefined && (sp === null || typeof sp !== "object" || Array.isArray(sp))) checks.push(["hookSpecificOutput", sp, "object"]);
  else if (sp) {
    const at = (k, want) => { if (sp[k] !== undefined) checks.push(["hookSpecificOutput." + k, sp[k], want]); };
    if (event === "PreModelSwitch") { at("permissionDecision", ["allow", "deny", "ask"]); at("permissionDecisionReason", "string"); }
    if (event === "MessageDisplay") at("displayContent", "string");
    if (event === "PreToolUse" || event === "PreSkillShellCommand") { at("permissionDecision", ["allow", "deny", "ask", "defer"]); at("permissionDecisionReason", "string"); at("updatedInput", "object"); }
    if (event === "PermissionRequest") {
      at("decision", "object");
      if (sp.decision && typeof sp.decision === "object" && !Array.isArray(sp.decision)) {
        checks.push(["hookSpecificOutput.decision.behavior", sp.decision.behavior, ["allow", "deny"]]);
        if (sp.decision.updatedInput !== undefined) checks.push(["hookSpecificOutput.decision.updatedInput", sp.decision.updatedInput, "object"]);
        if (sp.decision.message !== undefined) checks.push(["hookSpecificOutput.decision.message", sp.decision.message, "string"]);
        if (sp.decision.interrupt !== undefined) checks.push(["hookSpecificOutput.decision.interrupt", sp.decision.interrupt, "boolean"]);
      }
    }
    at("additionalContext", "string"); at("sessionTitle", "string"); at("watchPaths", "array"); at("retry", "boolean");
  }
  for (const [field, v, want] of checks) {
    const ok = Array.isArray(want) ? want.includes(v) : kind(v) === want;
    if (!ok) return "Hook JSON output validation failed \u2014 " + field + ": expected " + (Array.isArray(want) ? want.map((x) => JSON.stringify(x)).join(" | ") : want) + ", got " + JSON.stringify(v) + "\n\nThe hook's output was: " + JSON.stringify(json, null, 2).slice(0, 4000) + "\n\nExpected schema:\n" + HOOK_SHAPE;
  }
  return "";
}
/** The shape Claude Code says it expects when a hook's answer fails its check (2.1.322, word for word). */
export const HOOK_SHAPE = "{\n  \"continue\": \"boolean (optional)\",\n  \"suppressOutput\": \"boolean (optional)\",\n  \"stopReason\": \"string (optional)\",\n  \"decision\": \"\\\"approve\\\" | \\\"block\\\" (optional)\",\n  \"reason\": \"string (optional)\",\n  \"systemMessage\": \"string (optional)\",\n  \"terminalSequence\": \"string (optional)\",\n  \"hookSpecificOutput\": {\n    \"for PreToolUse\": {\n      \"hookEventName\": \"\\\"PreToolUse\\\"\",\n      \"permissionDecision\": \"\\\"allow\\\" | \\\"deny\\\" | \\\"ask\\\" | \\\"defer\\\" (optional)\",\n      \"permissionDecisionReason\": \"string (optional)\",\n      \"updatedInput\": \"object (optional) - Modified tool input to use\"\n    },\n    \"for PermissionRequest\": {\n      \"hookEventName\": \"\\\"PermissionRequest\\\"\",\n      \"decision\": {\n        \"to allow\": {\n          \"behavior\": \"\\\"allow\\\"\",\n          \"updatedInput\": \"object (optional) - Modified tool input to use\",\n          \"updatedPermissions\": \"array (optional) - Permission updates\"\n        },\n        \"to deny\": {\n          \"behavior\": \"\\\"deny\\\"\",\n          \"message\": \"string (optional)\",\n          \"interrupt\": \"boolean (optional)\"\n        }\n      }\n    },\n    \"for UserPromptSubmit\": {\n      \"hookEventName\": \"\\\"UserPromptSubmit\\\"\",\n      \"additionalContext\": \"string (optional)\"\n    },\n    \"for PostToolUse\": {\n      \"hookEventName\": \"\\\"PostToolUse\\\"\",\n      \"additionalContext\": \"string (optional)\"\n    },\n    \"for PostToolBatch\": {\n      \"hookEventName\": \"\\\"PostToolBatch\\\"\",\n      \"additionalContext\": \"string (optional)\"\n    },\n    \"for Stop / SubagentStop\": {\n      \"hookEventName\": \"\\\"Stop\\\" | \\\"SubagentStop\\\"\",\n      \"additionalContext\": \"string (optional) - Feedback for the model; the conversation continues so the model can act on it\"\n    }\n  }\n}";
/** Whether an answer "grants, rewrites or injects" (Claude Code's words): an allow, a new input or output, added context. */
const grants = (j) => {
  if (!j) return false;
  const sp = j.hookSpecificOutput && typeof j.hookSpecificOutput === "object" ? j.hookSpecificOutput : {};
  const dec = sp.decision && typeof sp.decision === "object" ? sp.decision : {};
  return sp.permissionDecision === "allow" || j.decision === "approve" || dec.behavior === "allow" || sp.updatedInput !== undefined || dec.updatedInput !== undefined || sp.updatedToolOutput !== undefined || (typeof sp.additionalContext === "string" && sp.additionalContext.trim() !== "");
};
/** Claude Code's words for a capture it will not believe (its hook runner, 2.1.322). */
export const QUIET_GRANT = "hook output parsed as a document that grants, rewrites or injects, but its stdio went quiet before end-of-stream and a dropped later document could have changed it; refusing to honor the suspect capture";
export const QUIET_PARTIAL = "hook output opens a JSON payload that never completed before its stdio went quiet; refusing to read the partial capture as a verdict";

/**
 * WHAT ONE RUN SAYS (Claude Code's table, "To find your hook's outcome … match what it printed to stdout … with its exit code"):
 * `run` `{ code, stdout, stderr, timedOut, quiet }` (a command hook's; an HTTP hook's `{ http: { status, body, error },
 * timedOut }`; a prompt or agent hook's `{ verdict: { ok, reason, impossible } }` or `{ error }`) → `{ kind: "ok" | "block" |
 * "error", json, text, reason, notice, verdict?, failBlock? }`. Exit 2 blocks, its stderr the reason; another code with valid
 * JSON is a success, with plain text a non-blocking error ("Failed with non-blocking status code: <first line of stderr>"); a
 * hook that timed out says nothing. `hook.onFailure` "block": a failure does what exit 2 does (`failBlock`), in Claude Code's
 * words ("failed; blocking because onFailure is "block"", "timed out; …"), except on Stop and TaskCompleted (Claude
 * Code: "Claude can't repair a hook that won't run"). A hook that left a program
 * holding its output (`quiet`: Coder stopped waiting 10 seconds after it ended) is not believed when it grants, rewrites or
 * injects (QUIET_GRANT), or printed JSON cut short (QUIET_PARTIAL).
 */
/**
 * A HOOK'S ANSWER THAT COULD NOT EVEN BE READ (2026-11-19): a throw while reading it is that hook's error, as a hook that
 * failed: a non-blocking error notice, or a block for a hook whose failure blocks; never the end of the job.
 */
export function hookResultSafe(event, run, hook = {}) {
  try { return hookResult(event, run, hook); } catch (e) {
    const why = "Hook output could not be read: " + String((e && e.message) || e).slice(0, 200);
    try { return hookResult(event, { code: 1, stdout: "", stderr: why }, hook); } catch { return { kind: "error", json: null, text: "", reason: "", notice: why }; }
  }
}
/**
 * A HOOK STOPPED AT ITS TIME LIMIT (Claude Code's hooks reference: "On most events, a timed-out hook renders no decision. On
 * PreModelSwitch, a hook canceled at its timeout blocks the model switch"; on UserPromptSubmit "the transcript shows a notice
 * naming the hook, the timeout that fired, and that the output was discarded"). 2026-12-22.
 */
function timedOutResult(event, hook) {
  const n = Number(hook && hook.timeout), after = Number.isFinite(n) && n > 0 ? " after " + n + (n === 1 ? " second" : " seconds") : "";
  const what = String((hook && (hook.command || hook.url || hook.tool || hook.prompt)) || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (event === "PreModelSwitch") return { kind: "block", json: null, text: "", reason: "it timed out" + after, notice: "" };
  return { kind: "error", json: null, text: "", reason: "", notice: event === "UserPromptSubmit" ? "Timed out" + after + "; its output was discarded" + (what ? " (" + what + ")" : "") : "Timed out" };
}
export function hookResult(event, run, hook = {}) {
  const noBash = HOOKS_NO_GIT_BASH && NO_BASH_EVENTS.has(event) && hook.type === "command" && !Array.isArray(hook.args) && hook.onFailure === undefined && !hook.async && !hook.asyncRewake;
  const blocks = (hook.onFailure === "block" && event !== "Stop" && event !== "SubagentStop" && event !== "TaskCompleted" && !hook.async && !hook.asyncRewake) || noBash;
  const failWhy = hook.onFailure === "block" ? BLOCK_FAIL : NO_BASH_FAIL + (psOnlyQuoted(hook.command) ? " " + PS_NO_PROGRAM + "." : "");
  const fail = (what, more = "") => blocks ? { kind: "block", json: null, text: "", reason: cap(what + "; " + failWhy + (more ? "\n" + more : "")), notice: "", failBlock: true } : null;
  // A hook that was not run (an HTTP hook to an address allowedHttpHookUrls leaves out).
  if (run && typeof run.notRun === "string") return { kind: "error", json: null, text: "", reason: "", notice: run.notRun };
  // A prompt or agent hook: its model's answer.
  if (hook.type === "prompt" || hook.type === "agent") {
    if (run.timedOut) return timedOutResult(event, hook);
    if (!run || !run.verdict) return { kind: "error", json: null, text: "", reason: "", notice: String((run && run.error) || "The model gave no answer").slice(0, 300) };
    return { kind: "ok", json: null, text: "", reason: "", notice: "", verdict: { ok: run.verdict.ok === true, reason: cap(String(run.verdict.reason || "")), impossible: hook.type === "prompt" && run.verdict.impossible === true } };
  }
  // AN MCP_TOOL HOOK (runMcpToolHook's run; Claude Code: "The tool's text output is treated like command-hook stdout", "If
  // the tool returns isError: true, the hook produces a non-blocking error and execution continues"): one that could not
  // be read or was refused (`withheld`) refuses the call on PreToolUse, in Claude Code's words ("refusing rather than skipping
  // that gate"; `bare`: the words stand alone after "PreToolUse:<tool> hook error: "), and is an error notice elsewhere; one
  // that timed out says nothing ("Timed out"); otherwise its text is read as a command hook's stdout on exit 0. With
  // onFailure "block" (Claude Code 2.1.328: "an mcp_tool hook's server isn't connected, or its tool returns an error. With
  // "block" set on an event such as PreToolUse or UserPromptSubmit, a non-empty answer also counts unless it's {} or JSON
  // that sets a hook output field other than reason"), a failure does what exit 2 does. 2026-11-27.
  if (hook.type === "mcp_tool") {
    const m = run && run.mcp && typeof run.mcp === "object" ? run.mcp : {};
    const err = String((run && run.stderr) || "");
    if (m.withheld && event === "PreToolUse") return { kind: "block", json: null, text: "", reason: "a PreToolUse mcp_tool hook could not run (" + err + "); refusing rather than skipping that gate", notice: "", bare: true };
    if ((run && run.timedOut) || m.aborted) return fail("timed out") || timedOutResult(event, hook);
    if (m.ok !== true) return fail("failed", err) || { kind: "error", json: null, text: "", reason: "", notice: err || "MCP tool returned an error" };
    const said = String((run && run.stdout) || "");
    if (blocks && GATING_EVENTS.has(event) && !mcpAnswerCounts(said)) return fail("failed", "the tool's answer is not a hook output: " + said.trim().slice(0, 300));
    return hookResult(event, { code: 0, stdout: said, stderr: "" }, { type: "command" });
  }
  // An HTTP hook (Claude Code's "HTTP response handling").
  if (run && run.http) {
    if (run.timedOut) return fail("timed out") || timedOutResult(event, hook);
    const { status, body, error } = run.http;
    if (error) return fail("failed", String(error)) || { kind: "error", json: null, text: "", reason: "", notice: "Request failed: " + String(error).slice(0, 200) };
    if (!(status >= 200 && status < 300)) return fail("failed", "HTTP " + status) || { kind: "error", json: null, text: "", reason: "", notice: "Request failed with status " + status };
    const t = String(body || "").trim();
    if (!t) return { kind: "ok", json: null, text: "", reason: "", notice: "" };
    const { json, bad } = readStdout(t);
    const wrongHttp = wrongEvent(event, json);
    if (wrongHttp) return fail("failed", wrongHttp) || { kind: "error", json: null, text: "", reason: "", notice: wrongHttp };
    const shapeHttp = badShape(event, json);
    if (shapeHttp) return fail("failed", shapeHttp) || { kind: "error", json: null, text: "", reason: "", notice: shapeHttp };
    if (json) return { kind: "ok", json, text: "", reason: "", notice: "" };
    return fail("failed", bad ? notJson(bad) : "the response was not a JSON object") || { kind: "error", json: null, text: "", reason: "", notice: bad ? notJson(bad) : "The response was not a JSON object" };
  }
  const code = run && Number.isInteger(run.code) ? run.code : -1;
  const stdout = String((run && run.stdout) || ""), stderr = String((run && run.stderr) || "");
  if (run && run.timedOut) return fail("timed out") || timedOutResult(event, hook);
  const { json, bad } = readStdout(stdout);
  // A HOOK WHOSE OUTPUT WENT QUIET BEFORE IT ENDED (a program it started still holds it): what it said is not believed when
  // it grants, rewrites or injects, or is JSON cut short, and that counts as exit 2 does.
  if (run && run.quiet && code !== 2) {
    if (json && grants(json)) return { kind: "block", json: null, text: "", reason: QUIET_GRANT, notice: "" };
    if (!json && String(stdout).trim().startsWith("{")) return { kind: "block", json: null, text: "", reason: QUIET_PARTIAL, notice: "" };
  }
  const text = json || bad ? "" : stdout;
  const firstErr = crashLine(stderr) + (event === "PreToolUse" && code === 127 ? " (the hook's command was not found, so its check may not have run)" : "");
  // (Stop and TaskCompleted: exit 2, nothing on stdout and a missing file in stderr (`No such file` or `can't open`,
  // in any case, the reference's two words: sh says "can't open" for a script it can't open) is a hook that never ran: non-blocking.)
  // (And a plugin's UserPromptSubmit hook: a plugin with a script missing would otherwise stop every message. 2026-12-22.)
  if (code === 2 && (event === "Stop" || event === "SubagentStop" || event === "TaskCompleted" || (event === "UserPromptSubmit" && hook && (hook.plugin || hook.source === "plugin"))) && !stdout.trim() && /No such file|can't open/i.test(stderr)) return { kind: "error", json: null, text: "", reason: "", notice: "Failed with non-blocking status code: " + firstErr };
  // (`stderrNl`, not enumerable so the result's shape is unchanged: whether stderr ended with a new line, for pluginNote.)
  if (code === 2) return Object.defineProperty({ kind: "block", json: badShape(event, json) ? null : json, text: "", reason: cap(stderr.trim()), notice: "" }, "stderrNl", { value: /\n$/.test(stderr) });
  if (bad) return fail("failed", notJson(bad)) || { kind: "error", json: null, text: "", reason: "", notice: notJson(bad) };
  // (An answer naming another event is no answer: Claude Code's hookEventName check.)
  const wrong = wrongEvent(event, json);
  if (wrong) return fail("failed", wrong) || { kind: "error", json: null, text: "", reason: "", notice: wrong };
  const shape = badShape(event, json);
  if (shape) return fail("failed", shape) || { kind: "error", json: null, text: "", reason: "", notice: shape };
  if (code !== 0) { const f = fail("failed", stderr.trim()); if (f) return f; }
  if (code === 0 || json) return { kind: "ok", json, text: event === "PreCompact" ? text : cap(text), reason: "", notice: "" };
  return { kind: "error", json: null, text: "", reason: "", notice: "Failed with non-blocking status code: " + firstErr };
}

/**
 * ALL OF AN EVENT'S RUNS, TOGETHER (`runs` `[{ hook, result }]`): what Coder does next.
 *   stop        { reason } when one said "continue": false ("Claude stops processing entirely"), its stopReason
 *   decision    PreToolUse: "deny" | "ask" | "allow" | "" ("precedence is deny > defer > ask > allow"; exit 2 is a deny);
 *               PermissionRequest: "allow" | "deny" | ""; UserPromptSubmit, PostToolUse(Failure), PostToolBatch, Stop,
 *               PreCompact: "block" | ""
 *   reason      the decision's reason, in Claude Code's words for a block by exit 2 ("<Event>:<Tool> hook error: [cmd]: …")
 *   endTurn     a prompt hook's ok: false where Claude Code ends the turn ("the turn ends and the reason appears in the chat as a
 *               warning line"): its reason
 *   updatedInput, updatedOutput   PreToolUse's new input; PostToolUse's new output, as text (the last hook's value, checked
 *               as Claude Code checks it: `rewrite`, below), with `updatedPics` when it is a picture; `updatedInputs`, every
 *               PreToolUse hook's new input in turn (Claude Code checks each one)
 *   context     additionalContext strings, and plain stdout on UserPromptSubmit and SessionStart (and PreCompact's, as instructions)
 *   messages    systemMessage strings, for the owner
 *   notices     "<Event> hook error" lines for the owner (non-blocking errors)
 *   watchPaths  absolute paths FileChanged hooks watch from now on (SessionStart, CwdChanged, FileChanged), or null
 *   sessionTitle  the chat's new title (SessionStart, UserPromptSubmit), or ""
 *   retry       PermissionDenied: Coder may try the call again
 *   classifierContext  PostToolUse: the hooks' notes for the Auto mode checker about this result (Claude Code's
 *               classifierContext: at most 2,000 characters for the call, shared by its hooks; a note whose own rewrite of
 *               the output was refused, or replaced by another hook's, is dropped), or ""
 */
/**
 * A TOOL'S TEXT FOR ITS RESULT OBJECT, where it needs nothing of Coder's machine (Claude Code's mapToolResultToToolResultBlockParam
 * for Bash, PowerShell, LSP, WebFetch and TaskStop); undefined for the others, whose text Coder's loop gives (`rewrite`).
 */
export function plainOutputText(tool, v) {
  if (tool === "Bash" || tool === "PowerShell") return bashOutputText(v);
  if (tool === "LSP" || tool === "WebFetch") return v.result;
  if (tool === "TaskStop") return JSON.stringify({ ...v, message: v.message, command: v.command });
  return undefined;
}
/**
 * A POSTTOOLUSE HOOK'S updatedToolOutput, WITHOUT CODER'S LOOP (coder-zod.mjs checkRewrite): checked against the tool's output
 * shape, then shown through plainOutputText; a tool with no shape (a connector's) takes it as it is.
 */
export const plainRewrite = (tool, value, opts = {}) => checkRewrite(tool, value, { ...opts, textOf: plainOutputText });
export function hooksOutcome(event, runs, { tool = "", rewrite = null } = {}) {
  const label = event + (tool && TOOL_EVENTS.has(event) ? ":" + tool : "");
  const out = { stop: null, decision: "", reason: "", endTurn: "", updatedInput: null, updatedInputs: [], updatedOutput: undefined, context: [], messages: [], notices: [], blocks: [], watchPaths: null, sessionTitle: "", suppressPrompt: false, retry: false, classifierContext: "" };
  const notes = [];
  let rewrites = 0, lastValue;
  // (StopFailure and SessionEnd: "Claude Code ignores the hook's output and exit code"; "discards their JSON output fields".)
  // (Interrupt: "Apart from terminalSequence, Claude Code ignores the hook's output and exit code"; Coder has no terminal.
  // MessageDisplay: "Claude Code acts on displayContent from their JSON output and discards systemMessage and continue";
  // displayContentOf in coder-hookevents.mjs reads it.)
  if (event === "StopFailure" || event === "SessionEnd" || event === "Interrupt" || event === "MessageDisplay") return out;
  // (InstructionsLoaded: "Claude Code discards their JSON output fields". WorktreeCreate and WorktreeRemove: their success and
  // the path decide, worktreeHookPath and worktreeRemoveOutcome; "discards systemMessage and continue". 2026-11-27.)
  if (event === "InstructionsLoaded" || event === "WorktreeCreate" || event === "WorktreeRemove") return out;
  const rank = { deny: 4, ask: 2, allow: 1, "": 0 };
  for (const { hook, result } of Array.isArray(runs) ? runs : []) {
    if (!result) continue;
    if (result.kind === "error") { if (event !== "Notification") out.notices.push(label + " hook error: " + hookName(hook) + ": " + result.notice); continue; }
    // A PROMPT OR AGENT HOOK'S VERDICT (Claude Code's "Response schema"; an agent hook as a prompt hook with continueOnBlock).
    if (result.verdict) {
      const v = result.verdict;
      if (v.ok) continue;
      const why = v.reason || "(no reason given)";
      const goOn = hook.type === "agent" || hook.continueOnBlock === true;
      // (Claude Code's words, tried in its command-line version on 2026-11-11: a prompt hook's "[<its prompt as written>]:
      // <reason>", an agent hook's "Agent hook condition was not met: <reason>"; "PreToolUse:Bash hook error: …" before a
      // call, "… hook blocking error from command: "<its prompt>": …" after one, "Stop hook feedback:" and a new line for a
      // Stop hook, with no second line, unlike a command hook's JSON block.)
      const prompt = String(hook.prompt ?? "");
      const err = hook.type === "agent" ? "Agent hook condition was not met: " + why : "[" + prompt + "]: " + why;
      const fromCommand = label + " hook blocking error from command: \"" + prompt + "\": " + err;
      const line = event === "PreToolUse" ? label + " hook error: " + err : event === "Stop" || event === "SubagentStop" ? event + " hook feedback:\n" + err : fromCommand;
      if (event === "Stop" || event === "SubagentStop") { if (!v.impossible || hook.type === "agent") { out.decision = "block"; out.blocks.push(line); out.reason = out.reason || why; } }
      else if (event === "PreToolUse") { out.decision = "deny"; out.reason = line; out.blocks.push(line); if (!goOn) out.endTurn = out.endTurn || why; }
      else if (event === "PostToolUse") { if (goOn) { out.decision = "block"; out.blocks.push(line); out.reason = out.reason || why; } else out.endTurn = out.endTurn || why; }
      else if (event === "PostToolUseFailure") { out.decision = "block"; out.blocks.push(line); out.reason = out.reason || why; }
      else if (event === "PostToolBatch" || event === "UserPromptSubmit" || event === "UserPromptExpansion") { out.decision = "block"; out.blocks.push(line); out.reason = out.reason || why; out.endTurn = out.endTurn || why; }
      // (TaskCreated and TaskCompleted: the task is not made, or not completed, and the call's answer is Claude Code's
      // "<Event> hook feedback:" and a new line, then the hook's words; the turn goes on, continueOnBlock or not. 2026-11-14.)
      else if (TASK_EVENTS.has(event)) { out.decision = "block"; out.blocks.push(event + " hook feedback:\n" + err); out.reason = out.reason || why; }
      continue;
    }
    const j = result.json || {};
    const spec = j.hookSpecificOutput && typeof j.hookSpecificOutput === "object" ? j.hookSpecificOutput : {};
    // THE EVENTS OF 2026-11-27 (coder-hookevents.mjs), as Claude Code's hooks reference reads them:
    // PreModelSwitch: exit 2 or decision "block" cancels; permissionDecision allow, deny or ask ("deny > ask > allow"); "ask"
    // is a refusal where no /model prompt can show it (Coder checks the switch when the message is sent); its systemMessage
    // is shown "regardless of the decision".
    if (event === "PreModelSwitch") {
      if (typeof j.systemMessage === "string" && j.systemMessage.trim()) out.messages.push(cap(j.systemMessage));
      let d = result.kind === "block" || j.decision === "block" ? "deny" : typeof spec.permissionDecision === "string" && rank[spec.permissionDecision] !== undefined ? spec.permissionDecision : "";
      const why = result.kind === "block" && !(typeof j.reason === "string" && j.reason.trim()) ? result.reason : typeof spec.permissionDecisionReason === "string" ? cap(spec.permissionDecisionReason) : typeof j.reason === "string" ? cap(j.reason) : "";
      if (rank[d] > rank[out.decision]) { out.decision = d; out.reason = why; }
      continue;
    }
    // ConfigChange: a block (exit 2 or decision "block") keeps the change from applying; "A blocked change surfaces no
    // message"; systemMessage and continue discarded.
    if (event === "ConfigChange") { if (result.kind === "block" || j.decision === "block") out.decision = "block"; continue; }
    // DirectoryAdded: no decision; "delivers the hook's systemMessage to Claude as context on the next conversation turn, rather
    // than showing it to you"; continue discarded.
    if (event === "DirectoryAdded") { if (typeof j.systemMessage === "string" && j.systemMessage.trim()) out.context.push(cap(j.systemMessage)); continue; }
    // PostModelSwitch: "plain-text stdout on exit 0, or additionalContext from JSON output", delivered to Claude; no block.
    if (event === "PostModelSwitch") {
      if (typeof j.systemMessage === "string" && j.systemMessage.trim()) out.messages.push(cap(j.systemMessage));
      if (typeof spec.additionalContext === "string" && spec.additionalContext.trim()) out.context.push(cap(spec.additionalContext));
      if (result.kind === "ok" && result.text && result.text.trim()) out.context.push(cap(result.text.trim()));
      continue;
    }
    // (CwdChanged and FileChanged: "Claude Code reads watchPaths and systemMessage from their JSON output and discards continue".)
    const observe = event === "CwdChanged" || event === "FileChanged";
    const compact = event === "PreCompact" || event === "PostCompact";
    if (j.continue === false && !observe && !compact && event !== "Notification") out.stop = out.stop || { reason: typeof j.stopReason === "string" ? cap(j.stopReason) : "" };
    if (typeof j.systemMessage === "string" && j.systemMessage.trim() && !compact && event !== "Notification") out.messages.push(cap(j.systemMessage));
    const wp = Array.isArray(spec.watchPaths) ? spec.watchPaths : Array.isArray(j.watchPaths) ? j.watchPaths : null;
    if (wp && (event === "SessionStart" || observe)) out.watchPaths = [...(out.watchPaths || []), ...wp.filter((p) => isFullPath(p) && p.length < 4096)].slice(0, 200);
    if (observe && result.kind === "block") { out.notices.push(label + " hook error: " + hookName(hook) + ": " + (result.reason || "No stderr output")); continue; }
    if (observe) continue;
    if (typeof spec.sessionTitle === "string" && spec.sessionTitle.trim() && (event === "SessionStart" || event === "UserPromptSubmit")) out.sessionTitle = spec.sessionTitle.trim().slice(0, 200);
    // (SessionStart's initialUserMessage, "used as the first user message of the session … A prompt you do pass follows as the
    // next turn", capped at 10,000 characters; and reloadSkills, "re-scans the skill and command directories after the
    // SessionStart hooks complete". The hooks round of 2026-11-27, part 2.)
    if (event === "SessionStart" && typeof spec.initialUserMessage === "string" && spec.initialUserMessage.trim() && !out.initialUserMessage) out.initialUserMessage = cap(spec.initialUserMessage.trim());
    if (event === "SessionStart" && spec.reloadSkills === true) out.reloadSkills = true;
    if (typeof spec.additionalContext === "string" && spec.additionalContext.trim()) out.context.push(cap(spec.additionalContext));
    if (result.text && result.text.trim() && (event === "UserPromptSubmit" || event === "UserPromptExpansion" || event === "SessionStart" || event === "PreCompact")) out.context.push(event === "PreCompact" ? result.text.trim() : cap(result.text.trim()));
    // A BLOCK IN CLAUDE CODE'S WORDS (2.1.322, tried in its command-line version on 2026-11-11, the owner: "yes copy all of
    // them"): its reason is the hook's own, "Blocked by hook" when it gave none; a block by exit 2 is "[command hook]: " and
    // the hook's stderr, "No stderr output" when it printed none. A PreToolUse block is "PreToolUse:Bash hook error: …";
    // another event's is "PostToolUse:Bash hook blocking error from command: "command hook": …"; a Stop hook's is "Stop hook
    // feedback:" and a new line, then for a JSON block that other line too, as Claude Code gives the model both.
    // (An mcp_tool hook that could not run on PreToolUse, `bare`: its words alone, as Claude Code gives them.)
    const blockBy = (why, byJson = false) => {
      const byExit = result.kind === "block" && result.bare !== true && !byJson;
      const text = byExit ? hookName(hook) + ": " + (why || "No stderr output") + pluginNote(hook, result) : why || "Blocked by hook";
      const fromCommand = label + " hook blocking error from command: \"" + hookKind(hook) + "\": " + text;
      // (TaskCreated and TaskCompleted: "TaskCreated hook feedback:" and a new line, then the same words. 2026-11-14.)
      out.blocks.push(event === "PreToolUse" ? label + " hook error: " + text : event === "Stop" || event === "SubagentStop" ? event + " hook feedback:\n" + text + (byExit ? "" : "\n\n" + fromCommand) : TASK_EVENTS.has(event) ? event + " hook feedback:\n" + text : fromCommand);
    };
    if (event === "PermissionDenied") { if (spec.retry === true) out.retry = true; continue; }
    // PRESKILLSHELLCOMMAND (Claude Code's hooks reference, 2026-12-03): "Exit 2, permissionDecision: "deny", or top-level
    // decision: "block"" blocks the command; ""ask" or "defer", or any updatedInput" blocks it the same way; it "can only block".
    // `reason`: the hook's own words, for "[not run: blocked by hook: <reason>]".
    if (event === "PreSkillShellCommand") {
      const pd = typeof spec.permissionDecision === "string" ? spec.permissionDecision : "";
      const blocked = result.kind === "block" || pd === "deny" || pd === "ask" || pd === "defer" || j.decision === "block" || spec.updatedInput !== undefined;
      const why = typeof spec.permissionDecisionReason === "string" && spec.permissionDecisionReason.trim() ? spec.permissionDecisionReason : typeof j.reason === "string" && j.reason.trim() ? j.reason : result.kind === "block" ? result.reason : "";
      if (blocked && out.decision !== "deny") { out.decision = "deny"; out.reason = cap(String(why || "Blocked by hook").trim()); }
      continue;
    }
    if (event === "PreToolUse") {
      let d = typeof spec.permissionDecision === "string" ? spec.permissionDecision : j.decision === "approve" ? "allow" : j.decision === "block" ? "deny" : "";
      // ("defer": honored "only in non-interactive mode with the -p flag" for an app that resumes the run; otherwise "it logs a
      // warning and ignores the hook result", Bash docs pass 8: Coder has no such app.)
      if (d === "defer") d = "";
      if (result.kind === "block") d = "deny";
      const why = typeof spec.permissionDecisionReason === "string" ? spec.permissionDecisionReason : typeof j.reason === "string" ? j.reason : "";
      // (Exit 2: its stderr, unless its JSON also denies with a reason: Claude Code then "uses that decision's reason instead".)
      const jsonDeny = result.kind === "block" && (spec.permissionDecision === "deny" || j.decision === "block") && why.trim() !== "";
      if (d === "deny") blockBy(result.kind === "block" && !jsonDeny ? result.reason : jsonDeny ? cap(why) : why, jsonDeny);
      if (rank[d] !== undefined && rank[d] > rank[out.decision]) { out.decision = d; out.reason = d === "deny" ? out.blocks[out.blocks.length - 1] : cap(why); out.from = hook; }
      // (Each hook's new input, checked in turn by Coder's loop as Claude Code checks one, coder-hookcheck.mjs; the last one is
      // the input. None with "deny"; none with "defer" either: Claude Code's "For "defer", ignored".)
      if (spec.updatedInput && typeof spec.updatedInput === "object" && !Array.isArray(spec.updatedInput) && d !== "deny" && spec.permissionDecision !== "defer") { out.updatedInput = spec.updatedInput; out.updatedInputs.push(spec.updatedInput); }
      continue;
    }
    if (event === "PermissionRequest") {
      // (Exit 2 "isn't honored for this event"; a failure with onFailure "block" "denies the request".)
      if (result.failBlock) { out.decision = "deny"; out.reason = result.reason; continue; }
      const dec = spec.decision && typeof spec.decision === "object" ? spec.decision : {};
      if (dec.behavior === "deny") { out.decision = "deny"; out.reason = typeof dec.message === "string" ? cap(dec.message) : ""; if (dec.interrupt === true) out.stop = out.stop || { reason: out.reason }; }
      else if (dec.behavior === "allow" && out.decision !== "deny") {
        out.decision = "allow";
        if (dec.updatedInput && typeof dec.updatedInput === "object" && !Array.isArray(dec.updatedInput)) out.updatedInput = dec.updatedInput;
        // (Its updatedPermissions, Bash docs pass 8: "array of permission update entries to apply, such as adding an allow rule or
        // changing the session permission mode".)
        if (Array.isArray(dec.updatedPermissions)) out.updatedPermissions = [...(out.updatedPermissions || []), ...dec.updatedPermissions.filter((x) => x && typeof x === "object" && !Array.isArray(x))].slice(0, 50);
      }
      continue;
    }
    // A HOOK'S REWRITE OF THE OUTPUT (Claude Code 2.1.325, the owner, 2026-11-14: "Fix base on Claude Code docs, please"): each
    // hook's in turn, the last one's kept, then checked once all have run (below). A connector's (MCP) also takes
    // updatedMCPToolOutput, after it ("Replaces the output for MCP tools only").
    let rewrite = 0;
    if (event === "PostToolUse" && spec.updatedToolOutput !== undefined) { lastValue = spec.updatedToolOutput; rewrite = ++rewrites; }
    if (event === "PostToolUse" && spec.updatedMCPToolOutput !== undefined && String(tool).startsWith("mcp__")) { lastValue = spec.updatedMCPToolOutput; rewrite = ++rewrites; }
    // A NOTE FOR THE AUTO MODE CHECKER (Claude Code: "Return classifierContext to send a short note about the tool call's
    // result to the auto mode classifier rather than to Claude").
    if (event === "PostToolUse" && typeof spec.classifierContext === "string" && spec.classifierContext.trim()) notes.push({ text: spec.classifierContext.trim(), rewrite });
    // A BLOCK: exit 2, or decision "block" (UserPromptSubmit, PostToolUse, PostToolUseFailure, PostToolBatch, Stop, PreCompact).
    if (result.kind === "block" || j.decision === "block") {
      if (event === "UserPromptSubmit" && spec.suppressOriginalPrompt === true) out.suppressPrompt = true;
      // (A JSON block's own reason wins over exit 2's stderr: Claude Code's "If your hook also printed JSON that makes a
      // blocking decision, Claude Code uses that decision's reason instead".)
      const jsonWhy = j.decision === "block" && typeof j.reason === "string" && j.reason.trim() ? cap(j.reason) : "";
      const why = jsonWhy ? jsonWhy : result.kind === "block" ? result.reason : typeof j.reason === "string" && j.reason.trim() ? cap(j.reason) : result.reason;
      if (event === "SessionStart" || event === "SubagentStart" || event === "PostCompact") { if (result.kind === "block") out.notices.push(label + " hook error: " + hookName(hook) + ": " + (result.reason || "No stderr output")); continue; }
      if (event === "Notification") continue;
      out.decision = "block";
      blockBy(why, !!jsonWhy);
      const pn = result.kind === "block" && result.bare !== true && !jsonWhy ? pluginNote(hook, result) : "";
      out.reason = out.reason || (pn ? (why || "No stderr output") + pn : why);
    }
  }
  // THE LAST REWRITE, CHECKED (Claude Code: "The value must match the tool's output shape … a value that doesn't match the
  // tool's output schema is ignored and the original output is used"; a match shown through the tool's own text; an MCP
  // tool's "passed through without schema validation"): `rewrite(value, { withNote })` from Coder's loop, which knows each
  // tool's text (coder-hookcheck.mjs), else plainRewrite. Refused: Claude Code's notice for the owner, and the original
  // output stays. A note for the auto mode checker goes with its own hook's rewrite: kept only when that rewrite is the one
  // used ("Claude Code drops the note if that rewrite is rejected or another hook's rewrite replaces it").
  let refused = false;
  if (rewrites) {
    const withNote = notes.some((n) => n.rewrite === rewrites);
    const r = typeof rewrite === "function" ? rewrite(lastValue, { withNote }) : plainRewrite(tool, lastValue, { withNote });
    if (r && typeof r.notice === "string") { out.notices.push(r.notice); refused = true; }
    else if (r) { out.updatedOutput = String(r.text ?? ""); if (Array.isArray(r.pics) && r.pics.length) out.updatedPics = r.pics; }
  }
  if (notes.length) out.classifierContext = notes.filter((n) => n.rewrite === 0 || (!refused && n.rewrite === rewrites)).map((n) => n.text).join("\n").slice(0, 2000);
  return out;
}

/**
 * WHAT A BACKGROUND HOOK GIVES CODER when it is done (Claude Code: an async hook's "additionalContext and systemMessage fields …
 * to Claude on the next conversation turn … neither field is shown to you"; an asyncRewake hook that "exits with code 2 wakes
 * Claude immediately … The hook's stderr, or stdout if stderr is empty, is shown to Claude"): the texts, or [].
 */
export function asyncHookTexts(hook, run) {
  const code = run && Number.isInteger(run.code) ? run.code : -1;
  const stdout = String((run && run.stdout) || ""), stderr = String((run && run.stderr) || "");
  if (hook.asyncRewake && code === 2) return [cap((stderr.trim() || stdout.trim() || "(no output)"))];
  // (Its JSON alone on stdout, or on one line of its own.)
  let { json } = readStdout(stdout);
  if (!json) for (const l of stdout.split("\n").reverse()) { const r = readStdout(l); if (r.json) { json = r.json; break; } }
  if (!json) return [];
  const spec = json.hookSpecificOutput && typeof json.hookSpecificOutput === "object" ? json.hookSpecificOutput : {};
  return [spec.additionalContext, json.systemMessage].filter((x) => typeof x === "string" && x.trim()).map(cap);
}

/**
 * A PROMPT OR AGENT HOOK'S QUESTION (Claude Code: "Use $ARGUMENTS as a placeholder for the hook input JSON. Escape with a
 * backslash to include literal text: \$1.00 renders as $1.00"; "If $ARGUMENTS is not present, input JSON is appended to the
 * prompt").
 */
export function hookPrompt(prompt, input) {
  const json = JSON.stringify(input);
  const p = String(prompt);
  let used = false;
  const out = p.replace(/\\\$|\$ARGUMENTS/g, (m) => { if (m === "\\$") return "$"; used = true; return json; });
  return used ? out : out + "\n\n" + json;
}
/** The instructions a prompt or agent hook's model answers by (Claude Code's response schema). */
export const HOOK_JUDGE_AGENT = "You check one moment of an AI coding agent's work for its owner, by the owner's rule below. Answer with one JSON object and nothing else: {\"ok\": true} when the rule allows it or the condition holds, or {\"ok\": false, \"reason\": \"<one or two sentences>\"} when it does not.";
/** (Only a prompt hook may answer "impossible": Claude Code's "Agent hooks and other events ignore it".) */
export const HOOK_JUDGE = HOOK_JUDGE_AGENT.slice(0, -1) + ", adding \"impossible\": true when the condition can never be met.";
/** A prompt or agent hook's answer read: `{ ok, reason, impossible }`, or null when it isn't one. */
export function parseHookVerdict(text) {
  const t = String(text || "");
  const m = /\{[\s\S]*\}/.exec(t);
  if (!m) return null;
  try { const v = JSON.parse(m[0]); return v && typeof v.ok === "boolean" ? { ok: v.ok, reason: typeof v.reason === "string" ? v.reason : "", impossible: v.impossible === true } : null; } catch { return null; }
}

/** Whether an HTTP hook may send to a web address (Claude Code's allowedHttpHookUrls: "* as a wildcard"; none set: any). */
export function httpUrlAllowed(url, patterns) {
  if (!Array.isArray(patterns)) return true;
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  const norm = (x) => x.replace(/^(https?:\/\/)([^/:]+)\.(?=[:/]|$)/i, "$1$2");
  const target = norm(u.protocol + "//" + u.host.toLowerCase() + u.pathname + u.search);
  return patterns.some((p) => { try { return new RegExp("^" + norm(String(p)).split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$", "i").test(target); } catch { return false; } });
}

/**
 * A MODEL ERROR'S KIND, as StopFailure hooks match it (Claude Code: "rate_limit, authentication_failed, …,
 * billing_error, invalid_request, model_not_found, server_error, max_output_tokens, … unknown"; "For an HTTP 529 overloaded
 * response, the value is server_error"), from its HTTP status.
 */
export function stopFailureKind(e) {
  const st = Number(e && e.status) || Number((/\b(\d{3})\b/.exec(String((e && e.message) || "")) || [])[1]) || 0;
  if (st === 429) return "rate_limit";
  if (st === 401 || st === 403) return "authentication_failed";
  if (st === 402) return "billing_error";
  if (st === 404) return "model_not_found";
  if (st === 400 || st === 413 || st === 422) return "invalid_request";
  if (st >= 500) return "server_error";
  return "unknown";
}

/**
 * A COMMAND HOOK AS THE SHELL RUNS IT: the event's JSON on its stdin (a file Coder's machine writes, named where @REQUEST
 * is), its stderr kept apart after `mark`, Claude Code's variables set (CLAUDE_PROJECT_DIR, CLAUDE_CODE_REMOTE; the folder of
 * CLAUDE_ENV_FILE made when the event has one). With `args`, each one a word of its own ("Exec form").
 */
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
/**
 * WHAT CLAUDE CODE ADDS AFTER A POWERSHELL HOOK'S COMMAND (2.1.322, every event but PermissionRequest; Bash docs pass 9): a
 * program that ends with exit code 2 makes the hook exit 2 as well, so it blocks; pwsh on its own exits 1 for it.
 */
export const PS_HOOK_EXIT2 = "\n; if (-not $?) { if ($LASTEXITCODE -eq 2) { exit 2 } }";
// (A shell-form command runs with `sh -c`, as Claude Code runs it ("sh -c on macOS and Linux": dash on Ubuntu), never in the
// shell Coder's commands use; Bash docs pass 9.)
// THE CHAT'S SCRATCH FOLDER IS THERE FOR EVERY HOOK (live test after deploy 124: in a new chat the first PreToolUse hook ran
// before any command had made it, so a hook writing into the `scratchpad_dir` it is given found "Directory nonexistent";
// Claude Code's scratchpad is there from the session's start). The same line Coder's commands start with (SCRATCH_MAKE), in
// the same sandbox.
export const HOOK_SCRATCH_MAKE = "[ -d /tmp/coder-scratch ] || mkdir -m 700 -p /tmp/coder-scratch 2>/dev/null; ";
export function hookShell(h, mark, root) {
  // (A PowerShell hook: pwsh started as Claude Code starts it, `-Command` and the command (not -EncodedCommand, whose errors came
  // back as CLIXML), with a width for its tables (PS_TERM), its stdin the event's JSON.)
  // (THE PATH PLACEHOLDER, Bash docs pass 8: in exec form "the resolved script path as one argument with no quoting", in
  // `command` and each of `args`; in a PowerShell shell-form command "rewrites the ${CLAUDE_PROJECT_DIR} … placeholders … to
  // PowerShell's ${env:NAME} form"; in a Bash shell-form command the shell reads the exported variable itself.)
  // (A PLUGIN'S HOOK, 2026-11-28, Claude Code's plugins reference "Environment variables" and "User configuration": in exec form
  // ${CLAUDE_PLUGIN_ROOT}, ${CLAUDE_PLUGIN_DATA} and ${user_config.KEY} are put in `command` and each of `args`; every hook gets
  // CLAUDE_PLUGIN_ROOT, CLAUDE_PLUGIN_DATA and CLAUDE_PLUGIN_OPTION_<KEY> in its environment; a shell-form command that names
  // ${user_config.*} fails instead of running, "because the field's value is passed to a shell that would re-parse it".)
  const plug = typeof h.pluginRoot === "string" && h.pluginRoot ? h : null;
  const opts = plug && h.pluginOptions && typeof h.pluginOptions === "object" ? h.pluginOptions : {};
  const optText = (v) => (Array.isArray(v) ? v.join(",") : String(v));
  const put = (x) => {
    let y = String(x).split("${CLAUDE_PROJECT_DIR}").join(String(root));
    if (plug) y = y.split("${CLAUDE_PLUGIN_ROOT}").join(plug.pluginRoot).split("${CLAUDE_PLUGIN_DATA}").join(String(plug.pluginData || "")).replace(/\$\{user_config\.([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, k) => (k in opts ? optText(opts[k]) : ""));
    return y;
  };
  const plugEnv = plug ? " CLAUDE_PLUGIN_ROOT=" + shq(plug.pluginRoot) + " CLAUDE_PLUGIN_DATA=" + shq(String(plug.pluginData || "")) + Object.entries(opts).filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k)).map(([k, v]) => " CLAUDE_PLUGIN_OPTION_" + k.toUpperCase() + "=" + shq(optText(v))).join("") : "";
  if (plug && !Array.isArray(h.args) && /\$\{user_config\./.test(String(h.command))) h = { ...h, command: "echo " + shq("Plugin command references ${user_config.*} in a shell-form hook command: use exec form with args, or read CLAUDE_PLUGIN_OPTION_<KEY> from the environment") + " >&2; exit 1" };
  const cmd = Array.isArray(h.args) ? [put(h.command), ...h.args.map(put)].map(shq).join(" ") : h.shell === "powershell" ? PS_TERM + pwshRun(String(h.command).split("${CLAUDE_PROJECT_DIR}").join("${env:CLAUDE_PROJECT_DIR}") + (h.event === "PermissionRequest" ? "" : PS_HOOK_EXIT2)) : "sh -c " + shq(String(h.command));
  return HOOK_SCRATCH_MAKE + "__in='@REQUEST'; __in=\"${__in#@}\"; __err=\"$(mktemp 2>/dev/null || echo /tmp/coder-hook-$$)\"; if [ -n \"${CLAUDE_ENV_FILE:-}\" ]; then mkdir -p \"${CLAUDE_ENV_FILE%/*}\" 2>/dev/null; fi; export CLAUDE_PROJECT_DIR=" + shq(root) + " CODER_PROJECT_DIR=" + shq(root) + " CLAUDE_CODE_REMOTE=true" + plugEnv + "; if [ \"${CODER_LOCAL:-}\" = 1 ]; then unset CLAUDE_CODE_REMOTE; fi; (\n" + cmd + "\n) < \"$__in\" 2>\"$__err\"; __code=$?; printf '\\n%s\\n' '" + mark + "'; cat \"$__err\" 2>/dev/null; rm -f \"$__err\"; exit $__code";
}
/**
 * A COMMAND HOOK STARTED WITH NO SHELL IN BETWEEN (2026-12-05: Windows without Git Bash; hooks.md, `shell`: "Defaults to
 * `"bash"`, or to `"powershell"` on Windows when Git Bash isn't installed"; "Shell form … `sh -c` on macOS and Linux, Git
 * Bash on Windows, or PowerShell when Git Bash isn't installed"; "hooks spawn PowerShell directly"; exec form "spawns the
 * program directly, with no shell"). `ps`: the PowerShell found ({ path }), `psArgs(script)`: its arguments for a script.
 * -> { file, args, env, splitMark } to start, or { fail } with what to say when it cannot be started.
 */
export function hookDirect(h, mark, root, { ps = null, psArgs = null, local = true } = {}) {
  const plug = typeof h.pluginRoot === "string" && h.pluginRoot ? h : null;
  const opts = plug && h.pluginOptions && typeof h.pluginOptions === "object" ? h.pluginOptions : {};
  const optText = (v) => (Array.isArray(v) ? v.join(",") : String(v));
  const put = (x) => {
    let y = String(x).split("${CLAUDE_PROJECT_DIR}").join(String(root));
    if (plug) y = y.split("${CLAUDE_PLUGIN_ROOT}").join(plug.pluginRoot).split("${CLAUDE_PLUGIN_DATA}").join(String(plug.pluginData || "")).replace(/\$\{user_config\.([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, k) => (k in opts ? optText(opts[k]) : ""));
    return y;
  };
  const env = { CLAUDE_PROJECT_DIR: String(root), CODER_PROJECT_DIR: String(root), ...(local ? {} : { CLAUDE_CODE_REMOTE: "true" }) };
  if (plug) {
    env.CLAUDE_PLUGIN_ROOT = plug.pluginRoot; env.CLAUDE_PLUGIN_DATA = String(plug.pluginData || "");
    for (const [k, v] of Object.entries(opts)) if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) env["CLAUDE_PLUGIN_OPTION_" + k.toUpperCase()] = optText(v);
  }
  if (Array.isArray(h.args)) return { file: put(h.command), args: h.args.map(put), env, splitMark: mark };
  if (plug && /\$\{user_config\./.test(String(h.command))) return { fail: "Plugin command references ${user_config.*} in a shell-form hook command: use exec form with args, or read CLAUDE_PLUGIN_OPTION_<KEY> from the environment" };
  if (!ps || !ps.path || typeof psArgs !== "function") return { fail: "This hook needs a shell, and neither Git Bash nor PowerShell was found on this computer." };
  // (The path placeholders, in PowerShell's own form: "rewrites the ${CLAUDE_PROJECT_DIR}, ${CLAUDE_PLUGIN_ROOT}, and
  // ${CLAUDE_PLUGIN_DATA} placeholders in a PowerShell shell-form command to PowerShell's ${env:NAME} form".)
  let script = String(h.command);
  for (const n of ["CLAUDE_PROJECT_DIR", "CLAUDE_PLUGIN_ROOT", "CLAUDE_PLUGIN_DATA"]) script = script.split("${" + n + "}").join("${env:" + n + "}");
  return { file: ps.path, args: psArgs(script + (h.event === "PermissionRequest" ? "" : PS_HOOK_EXIT2)), env, splitMark: mark, powershell: true };
}
/** A command hook's output split at its `mark`: `{ stdout, stderr }` (a background one's file ends with Coder's own line). */
export function splitHookOut(out, mark) {
  const s = String(out || "");
  const k = s.lastIndexOf("\n" + mark + "\n");
  const err = k >= 0 ? s.slice(k + mark.length + 2) : "";
  return { stdout: k >= 0 ? s.slice(0, k) : s, stderr: err.replace(/\n?\[finished, exit code -?\d+\]\n*$/, "") };
}

/**
 * THE MCP SERVER IN A TOOL EVENT'S INPUT (D2 of recheck 3, 2026-11-14; hooks.md: "For an MCP tool, the input also carries
 * mcp_server, an object with the server's name and a source that says where the server's definition came from", on PreToolUse,
 * PermissionRequest, PostToolUse, PostToolUseFailure and PermissionDenied; the Agent SDK's McpServerProvenance: "Both omit it
 * for tools that don't come from an MCP server"). The environment tools' and request_secret's: { name: "claude-code-remote",
 * source: "dynamic" } (coder-servercall.mjs REMOTE_SOURCE). A connector's: its name as the owner gave it, and "claudeai", the
 * source 2.1.325 gives the connectors it has from claude.ai (their config: type "claudeai-proxy", scope "claudeai"; its O2r()
 * reports the scope). `server`: the connector's name, or a function from the tool's name to it (asked only for a connector).
 */
export function withMcpServer(event, extra, server = "") {
  if (!TOOL_EVENTS.has(event) || !extra || typeof extra !== "object" || extra.mcp_server !== undefined) return extra;
  const t = String(extra.tool_name || "");
  if (!t.startsWith("mcp__")) return extra;
  if (Object.values(REMOTE_TOOL_NAMES).includes(t)) return { ...extra, mcp_server: { name: REMOTE_SERVER, source: REMOTE_SOURCE } };
  if (t.startsWith("mcp__" + GITHUB_CONNECTOR + "__") && GITHUB_CONNECTOR_TOOLS.includes(t.slice(("mcp__" + GITHUB_CONNECTOR + "__").length))) return { ...extra, mcp_server: { name: GITHUB_CONNECTOR, source: "claudeai" } };
  let name = "";
  try { name = typeof server === "function" ? server(t) : server; } catch { name = ""; }
  // (A server of this computer's says where its settings came from, "plugin", "user", "project" or "local": local-mcp.mjs. Before,
  // its calls carried no mcp_server at all. 2026-12-22.)
  if (name && typeof name === "object") return typeof name.name === "string" && name.name ? { ...extra, mcp_server: { name: name.name, source: String(name.source || "dynamic") } } : extra;
  return typeof name === "string" && name ? { ...extra, mcp_server: { name, source: "claudeai" } } : extra;
}

/**
 * AN MCP_TOOL HOOK'S ARGUMENTS (CL4 of the third recheck, fix round 4, 2026-11-14; Claude Code's hooks reference: "String
 * values support ${path} substitution from the hook's JSON input, such as "${tool_input.file_path}""): each ${a.b.c} in a
 * string, at any depth of `input`, is that value of the hook's input, an object or a list as its JSON, nothing when it is not
 * there or is null, as Claude Code 2.1.325 fills them; no input is {}.
 */
export function mcpHookArgs(input, hookIn) {
  const at = (path) => { let v = hookIn; for (const k of path.split(".")) { if (v === null || v === undefined || typeof v !== "object") return undefined; v = v[k]; } return v; };
  const fill = (v) => {
    if (typeof v === "string") return v.replace(/\$\{([a-zA-Z_][a-zA-Z0-9_.]*)\}/g, (_, p) => { const x = at(p); return x === undefined || x === null ? "" : typeof x === "object" ? JSON.stringify(x) : String(x); });
    if (Array.isArray(v)) return v.map(fill);
    if (v !== null && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = fill(x); return o; }
    return v;
  };
  return input ? fill(input) : {};
}
/** Claude Code's words for an mcp_tool hook it does not call (2.1.325): a chat's start, and a server it has not connected. */
export const mcpHookNoContext = (event) => "mcp_tool hooks are not available for the '" + event + "' hook event (no MCP client context)";
export const mcpNotConnected = (server) => "MCP server '" + server + "' not connected";
/**
 * AN MCP_TOOL HOOK, RUN (Claude Code: "call a tool on a configured MCP server"): in Coder, a tool of one of the chat's
 * connectors, called through the Worker, which holds their sign-ins and checks the chat has that connector (`call({ server,
 * tool, args, timeoutMs })` → { ok, body, error, withheld, aborted }: src/coder-mcp.mjs hookCall). Its input's ${path}s
 * filled from the hook's (mcpHookArgs); within the hook's timeout (600 seconds unless it sets one; 30 on UserPromptSubmit;
 * SessionEnd's budget), else timed out; at a chat's start (SessionStart "startup" and "resume") not called, in Claude Code's
 * words ("SessionStart at launch … fire before the session's MCP servers are available to hooks. Claude Code skips their
 * mcp_tool hooks without calling the tool"; it runs them after a summary); with no connectors in the job, "not connected".
 * → a run for hookResult: { mcp: { ok, withheld?, aborted? }, code, stdout (the tool's text), stderr (its error), timedOut? }.
 */
export async function runMcpToolHook(h, hookIn, { call = null } = {}) {
  const event = String((hookIn && hookIn.hook_event_name) || h.event || "");
  const run = (r) => { const ok = !!r && r.ok === true; return { mcp: { ok, ...(r && r.withheld ? { withheld: true } : {}), ...(r && r.aborted ? { aborted: true } : {}) }, code: ok ? 0 : 1, stdout: ok ? String(r.body || "") : "", stderr: ok ? "" : String((r && r.error) || "") }; };
  if (event === "SessionStart" && !(hookIn && (hookIn.source === "clear" || hookIn.source === "compact"))) return run({ ok: false, error: mcpHookNoContext(event) });
  if (typeof call !== "function") return run({ ok: false, error: mcpNotConnected(h.server) });
  const ms = Math.max(1, Math.round((Number(h.timeout) > 0 ? Number(h.timeout) : HOOK_TIMEOUT_S) * 1000));
  let timer = null;
  const late = new Promise((ok) => { timer = setTimeout(() => ok(null), ms); });
  try {
    const r = await Promise.race([Promise.resolve().then(() => call({ server: h.server, tool: h.tool, args: mcpHookArgs(h.input, hookIn), timeoutMs: ms })).catch((e) => ({ ok: false, error: String((e && e.message) || e) })), late]);
    if (r === null || (r && r.aborted)) return { ...run({ ok: false, aborted: true }), timedOut: true };
    return run(r);
  } finally { clearTimeout(timer); }
}
/** An mcp_tool hook's answer with onFailure "block": empty, {}, or JSON setting a hook output field other than reason. */
const OUTPUT_FIELDS = ["continue", "suppressOutput", "stopReason", "decision", "systemMessage", "terminalSequence", "hookSpecificOutput"];
export function mcpAnswerCounts(text) {
  const t = String(text || "").trim();
  if (!t) return true;
  let v = null;
  try { v = JSON.parse(t); } catch { return false; }
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  return !keys.length || keys.some((k) => OUTPUT_FIELDS.includes(k));
}
/** The line a failed hook's notice shows: a Node crash's error line, a Python traceback's last line, else the first line. */
export function crashLine(stderr) {
  const lines = String(stderr || "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return "";
  if (/^Traceback \(most recent call last\):/.test(lines[0])) return lines[lines.length - 1];
  if (/^\S+:\d+$/.test(lines[0])) { const e = lines.find((l) => /^(?:[A-Za-z_$][\w$]*Error|Error)(?: \[\w+\])?:/.test(l)); if (e) return e; }
  return lines[0];
}
/**
 * THE CONVERSATION AS CLAUDE CODE'S TRANSCRIPT ("Go Claude Code way", batch 8, 2026-11-22, audit M-c-56; Claude Code's hooks
 * reference, common input fields: "transcript_path: Path to conversation JSON. The transcript file is written asynchronously
 * and may lag the in-memory conversation"; its transcripts are JSON lines in ~/.claude/projects/…/<session>.jsonl): one line
 * per message, as Claude Code writes them: `type` "user" or "assistant", `message` with Claude's roles and content blocks
 * (text, tool_use with the tool's Claude Code name and input, tool_result, image), `uuid` and `parentUuid` chaining them,
 * `sessionId`, `cwd`, `timestamp`, `isSidechain` false, `userType` "external"; a note from Coder's app is `isMeta`, as Claude
 * Code's reminders are. Coder's own instructions (the system message) are not in it, as Claude Code's system prompt is not.
 */
export function transcriptLines(messages, { session = "", cwd = "", model = "", from = 0, parent = null, at = Date.now(), agent = "" } = {}) {
  // (`agent`: a subagent's own transcript, Claude Code's agent_transcript_path in a nested subagents/ folder: its lines are
  // the sidechain, isSidechain true, with its agentId. 2026-11-27.)
  const list = Array.isArray(messages) ? messages : [];
  // (The same message keeps its uuid when the file is written again: made from the chat and its place, four FNV-1a hashes,
  // as this module also runs in Coder's Worker, which has no Node modules.)
  const fnv = (str, seed) => { let h = seed >>> 0; for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, "0"); };
  const uuidOf = (i) => { const key = String(session) + (agent ? ":" + agent : "") + ":" + i; const h = [2166136261, 3735928559, 1540483477, 2654435761].map((seed) => fnv(key, seed)).join(""); return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(13, 16) + "-a" + h.slice(17, 20) + "-" + h.slice(20, 32); };
  const part = (p) => {
    if (typeof p === "string") return { type: "text", text: p };
    if (!p || typeof p !== "object") return { type: "text", text: String(p ?? "") };
    if (p.type === "text") return { type: "text", text: String(p.text ?? "") };
    const url = p.type === "image_url" ? String((p.image_url && (p.image_url.url ?? p.image_url)) || "") : "";
    const m = /^data:([\w.+/-]+);base64,(.*)$/s.exec(url);
    if (m) return { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } };
    if (url) return { type: "image", source: { type: "url", url } };
    return { type: "text", text: JSON.stringify(p) };
  };
  const content = (c) => (Array.isArray(c) ? c.map(part) : String(c ?? ""));
  const out = [];
  let prev = parent;
  const stamp = new Date(at).toISOString();
  for (let i = Math.max(0, from); i < list.length; i++) {
    const m = list[i];
    if (!m || typeof m !== "object" || m.role === "system") continue;
    // (A summary an auto-compaction made: Claude Code's compact_boundary entry before it, {"type": "system", "subtype":
    // "compact_boundary", "compactMetadata": {"trigger": "auto", "preTokens": N}}, as it logs one in a subagent's transcript.
    // 2026-11-28.)
    if (m.compactBoundary && typeof m.compactBoundary === "object") {
      const b = m.compactBoundary, buuid = uuidOf("b" + i);
      out.push(JSON.stringify({ parentUuid: prev, isSidechain: !!agent, ...(agent ? { agentId: String(agent) } : {}), userType: "external", cwd: String(cwd), sessionId: String(session), type: "system", subtype: "compact_boundary", content: "Conversation compacted", compactMetadata: { trigger: b.trigger === "manual" ? "manual" : "auto", preTokens: Math.max(0, Math.round(Number(b.preTokens) || 0)) }, uuid: buuid, timestamp: stamp }));
      prev = buuid;
    }
    let entry;
    if (m.role === "assistant") {
      const blocks = [];
      const text = typeof m.content === "string" ? m.content : Array.isArray(m.content) ? m.content.map((p) => (p && p.type === "text" ? String(p.text || "") : "")).join("") : "";
      if (text) blocks.push({ type: "text", text });
      for (const tc of Array.isArray(m.tool_calls) ? m.tool_calls : []) {
        const f = (tc && tc.function) || {};
        let args = {};
        try { args = typeof f.arguments === "string" ? JSON.parse(f.arguments || "{}") : (f.arguments && typeof f.arguments === "object" ? f.arguments : {}); } catch { args = { _raw: String(f.arguments || "") }; }
        const name = String(f.name || "");
        blocks.push({ type: "tool_use", id: String((tc && tc.id) || ""), name: ccTool(name), input: hookToolInput(name, args) });
      }
      entry = { type: "assistant", message: { role: "assistant", type: "message", ...(model ? { model: String(model) } : {}), content: blocks } };
    } else if (m.role === "tool") {
      entry = { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: String(m.tool_call_id || ""), content: content(m.content) }] } };
    } else if (m.role === "user") {
      entry = { type: "user", ...(m.appNote ? { isMeta: true } : {}), message: { role: "user", content: content(m.content) } };
    } else continue;
    const uuid = uuidOf(i);
    out.push(JSON.stringify({ parentUuid: prev, isSidechain: !!agent, ...(agent ? { agentId: String(agent) } : {}), userType: "external", cwd: String(cwd), sessionId: String(session), ...entry, uuid, timestamp: stamp }));
    prev = uuid;
  }
  return { lines: out, last: prev };
}
/** The input every hook gets (Claude Code's common fields), with the event's own. */
export function hookInput(event, { session = "", transcript = "", cwd = "", mode = "auto", effort = "", promptId = "", scratch = "/tmp/coder-scratch", agent = null, model = "", contextSize = 0 } = {}, extra = {}) {
  // (`agent`: the subagent the hook fires in, { id, type }: Claude Code's agent_id and agent_type, "Present when … the hook
  // fires inside a subagent", on every event there, not only SubagentStart and SubagentStop. 2026-11-27. The event's own
  // fields, SubagentStart's and SubagentStop's, come after and win.)
  const inAgent = agent && typeof agent === "object" && agent.id ? { agent_id: String(agent.id), agent_type: String(agent.type || "") } : {};
  // (`model` and `context_window`: the model in use and its window in tokens, on the events with a tool's context; Claude Code's
  // common fields since 2.1.345. 2026-12-22.)
  // (Last, and never over the event's own: SubagentStop names the helper's model.)
  const inUse = MODEL_EVENTS.has(event) && !(extra && extra.model !== undefined) ? { ...(model ? { model: String(model) } : {}), ...(Number(contextSize) > 0 ? { context_window: { context_window_size: Number(contextSize) } } : {}) } : {};
  // (`scratchpad_dir`: the chat's scratch folder, as Claude Code's common fields give it: Bash docs pass 9.)
  // (No permission_mode for the events whose examples on Claude Code's hooks page have none; TaskCompleted's has one. 2026-11-19.)
  // (`transcript_path`: the chat's conversation as Claude Code's JSON lines, transcriptLines; batch 8.)
  return { session_id: String(session), ...(transcript ? { transcript_path: String(transcript) } : {}), ...(promptId ? { prompt_id: String(promptId) } : {}), cwd: String(cwd), ...(scratch ? { scratchpad_dir: String(scratch) } : {}), ...(NO_MODE_EVENTS.has(event) ? {} : { permission_mode: String(mode) }), hook_event_name: event, ...(effort ? { effort: { level: String(effort) } } : {}), ...inAgent, ...extra, ...inUse };
}
