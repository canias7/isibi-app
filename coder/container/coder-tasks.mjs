// CLAUDE CODE'S TASK LIST: TaskCreate, TaskGet, TaskList and TaskUpdate (the owner, 2026-11-14: "Do all the talk to you
// tools execpt for the notify one"). Coder's checklist was its own `todo` tool, like Claude Code's TodoWrite. Claude Code on
// the web has the four Task tools instead (its tools reference, "Task tool availability": "Wherever the tools are available,
// you get the four Task tools, or TodoWrite instead when you set CLAUDE_CODE_ENABLE_TASKS=0", and "In background sessions
// and in cloud sessions, Claude Code provides the same tools on every model"), so Coder has them in place of `todo`, by
// Coder's names: task_create, task_get, task_list and task_update.
//
// Everything here is Claude Code 2.1.325's own (its program, read: the tools' descriptions, inputs, the fixes it makes to a
// call's input and the checks after them, the list's rules, its answers to the model, the result objects its hooks get, and
// its reminder), word for word, with "the user" as "the owner" and, where a text tells Coder to use one of these tools,
// Coder's name for it. The list itself is the chat's own, kept between messages (Claude Code keeps a session's in
// ~/.claude/tasks/: one list a session, its ids counted up from 1 and never used twice); Coder's machine keeps it in a file
// of root's beside the chat's memory (taskStore).
import { rename, mkdir, open as openFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, basename, join } from "node:path";
import { issuesText, inputErrorText, typeIssue, unknownKeysIssue, valueIssue, unionIssue, tooSmallIssue } from "./coder-zodtext.mjs";

/** Coder's names for the four tools, and Claude Code's (hooks, rules and permission texts use Claude Code's). */
export const TASK_TOOL_CC = Object.freeze({ task_create: "TaskCreate", task_get: "TaskGet", task_list: "TaskList", task_update: "TaskUpdate" });
export const TASK_TOOL_NAMES = Object.freeze(Object.keys(TASK_TOOL_CC));
export const isTaskTool = (name) => Object.prototype.hasOwnProperty.call(TASK_TOOL_CC, String(name || ""));
/** The statuses (TaskUpdate also takes `deleted`, which removes the task). */
export const TASK_STATUSES = Object.freeze(["pending", "in_progress", "completed"]);

// ---------------------------------------------------------------------------------------------------------------------
// WHAT CODER IS TOLD: each tool's description (Claude Code's prompt for it, sent to the model as the tool's description; the
// parts only an agent team gets left out, as Claude Code leaves them out of a session without one).
// ---------------------------------------------------------------------------------------------------------------------
export const TASK_CREATE_PROMPT = `Use this tool to create a structured task list for your current coding session. This helps you track progress, organize complex tasks, and demonstrate thoroughness to the owner.
It also helps the owner understand the progress of the task and overall progress of their requests.

## When to Use This Tool

Use this tool proactively in these scenarios:

- Complex multi-step tasks - When a task requires 3 or more distinct steps or actions
- Non-trivial and complex tasks - Tasks that require careful planning or multiple operations
- Plan mode - When using plan mode, create a task list to track the work
- Owner explicitly requests todo list - When the owner directly asks you to use the todo list
- Owner provides multiple tasks - When the owner provides a list of things to be done (numbered or comma-separated)
- After receiving new instructions - Immediately capture the owner's requirements as tasks
- When you start working on a task - Mark it as in_progress BEFORE beginning work
- After completing a task - Mark it as completed and add any new follow-up tasks discovered during implementation

## When NOT to Use This Tool

Skip using this tool when:
- There is only a single, straightforward task
- The task is trivial and tracking it provides no organizational benefit
- The task can be completed in less than 3 trivial steps
- The task is purely conversational or informational

NOTE that you should not use this tool if there is only one trivial task to do. In this case you are better off just doing the task directly.

## Task Fields

- **subject**: A brief, actionable title in imperative form (e.g., "Fix authentication bug in login flow")
- **description**: What needs to be done
- **activeForm** (optional): Present continuous form shown in the spinner when the task is in_progress (e.g., "Fixing authentication bug"). If omitted, the spinner shows the subject instead.

All tasks are created with status \`pending\`.

## Tips

- Create tasks with clear, specific subjects that describe the outcome
- After creating tasks, use task_update to set up dependencies (blocks/blockedBy) if needed
- Check task_list first to avoid creating duplicate tasks
`;

export const TASK_GET_PROMPT = `Use this tool to retrieve a task by its ID from the task list.

## When to Use This Tool

- When you need the full description and context before starting work on a task
- To understand task dependencies (what it blocks, what blocks it)
- After being assigned a task, to get complete requirements

## Output

Returns full task details:
- **subject**: Task title
- **description**: Detailed requirements and context
- **status**: 'pending', 'in_progress', or 'completed'
- **blocks**: Tasks waiting on this one to complete
- **blockedBy**: Tasks that must complete before this one can start

## Tips

- After fetching a task, verify its blockedBy list is empty before beginning work.
- Use task_list to see all tasks in summary form.
`;

export const TASK_UPDATE_PROMPT = `Use this tool to update a task in the task list.

## When to Use This Tool

**Mark tasks as resolved:**
- When you have completed the work described in a task
- When a task is no longer needed or has been superseded
- IMPORTANT: Always mark your assigned tasks as resolved when you finish them
- After resolving, call task_list to find your next task

- ONLY mark a task as completed when you have FULLY accomplished it
- If you encounter errors, blockers, or cannot finish, keep the task as in_progress
- When blocked, create a new task describing what needs to be resolved
- Never mark a task as completed if:
  - Tests are failing
  - Implementation is partial
  - You encountered unresolved errors
  - You couldn't find necessary files or dependencies

**Delete tasks:**
- When a task is no longer relevant or was created in error
- Setting status to \`deleted\` permanently removes the task

**Update task details:**
- When requirements change or become clearer
- When establishing dependencies between tasks

## Fields You Can Update

- **status**: The task status (see Status Workflow below)
- **subject**: Change the task title (imperative form, e.g., "Run tests")
- **description**: Change the task description
- **activeForm**: Present continuous form shown in spinner when in_progress (e.g., "Running tests")
- **owner**: Change the task owner (agent name)
- **metadata**: Merge metadata keys into the task (set a key to null to delete it)
- **addBlocks**: Mark tasks that cannot start until this one completes
- **addBlockedBy**: Mark tasks that must complete before this one can start

## Status Workflow

Status progresses: \`pending\` → \`in_progress\` → \`completed\`

Use \`deleted\` to permanently remove a task.

## Staleness

Make sure to read a task's latest state using \`task_get\` before updating it.

## Examples

Mark task as in progress when starting work:
\`\`\`json
{"taskId": "1", "status": "in_progress"}
\`\`\`

Mark task as completed after finishing work:
\`\`\`json
{"taskId": "1", "status": "completed"}
\`\`\`

Delete a task:
\`\`\`json
{"taskId": "1", "status": "deleted"}
\`\`\`

Claim a task by setting owner:
\`\`\`json
{"taskId": "1", "owner": "my-name"}
\`\`\`

Set up task dependencies:
\`\`\`json
{"taskId": "2", "addBlockedBy": ["1"]}
\`\`\`
`;

export const TASK_LIST_PROMPT = `Use this tool to list all tasks in the task list.

## When to Use This Tool

- To see what tasks are available to work on (status: 'pending', no owner, not blocked)
- To check overall progress on the project
- To find tasks that are blocked and need dependencies resolved
- After completing a task, to check for newly unblocked work or claim the next available task
- **Prefer working on tasks in ID order** (lowest ID first) when multiple tasks are available, as earlier tasks often set up context for later ones

## Output

Returns a summary of each task:
- **id**: Task identifier (use with task_get, task_update)
- **subject**: Brief description of the task
- **status**: 'pending', 'in_progress', or 'completed'
- **owner**: Agent ID if assigned, empty if available
- **blockedBy**: List of open task IDs that must be resolved first (tasks with blockedBy cannot be claimed until dependencies resolve)

Use task_get with a specific task ID to view full details including description and comments.
`;

/** Each input's own description, as Claude Code's schemas give them. */
const ACTIVE_FORM_DESC = "Present continuous form shown in spinner when in_progress (e.g., \"Running tests\")";
/** The four tools as Grok is offered them: strict objects, as Claude Code's schemas are (an input they don't name is refused). */
export const TASK_TOOLS = Object.freeze([
  { type: "function", function: { name: "task_create", description: TASK_CREATE_PROMPT, parameters: { type: "object", properties: {
    subject: { type: "string", description: "A brief title for the task" },
    description: { type: "string", description: "What needs to be done" },
    activeForm: { type: "string", description: ACTIVE_FORM_DESC },
    metadata: { type: "object", description: "Arbitrary metadata to attach to the task" },
  }, required: ["subject", "description"], additionalProperties: false } } },
  { type: "function", function: { name: "task_get", description: TASK_GET_PROMPT, parameters: { type: "object", properties: {
    taskId: { type: "string", description: "The ID of the task to retrieve" },
  }, required: ["taskId"], additionalProperties: false } } },
  { type: "function", function: { name: "task_list", description: TASK_LIST_PROMPT, parameters: { type: "object", properties: {}, additionalProperties: false } } },
  { type: "function", function: { name: "task_update", description: TASK_UPDATE_PROMPT, parameters: { type: "object", properties: {
    taskId: { type: "string", description: "The ID of the task to update" },
    subject: { type: "string", description: "New subject for the task" },
    description: { type: "string", description: "New description for the task" },
    activeForm: { type: "string", description: ACTIVE_FORM_DESC },
    status: { type: "string", enum: [...TASK_STATUSES, "deleted"], description: "New status for the task" },
    addBlocks: { type: "array", items: { type: "string" }, description: "Task IDs that this task blocks" },
    addBlockedBy: { type: "array", items: { type: "string" }, description: "Task IDs that block this task" },
    owner: { type: "string", description: "New owner for the task" },
    metadata: { type: "object", description: "Metadata keys to merge into the task. Set a key to null to delete it." },
  }, required: ["taskId"], additionalProperties: false } } },
]);

// ---------------------------------------------------------------------------------------------------------------------
// A CALL'S INPUT, AS CLAUDE CODE TAKES IT (checked before any hook, as its validation is: "Validation rejections are
// returned as tool_use_error results and happen before hooks run, so they fire neither PreToolUse nor PostToolUseFailure").
// ---------------------------------------------------------------------------------------------------------------------
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** A string with something in it (Claude Code's test before it reads one name as another). */
const filled = (v) => typeof v === "string" && v.trim() !== "";
/** A subject made from a description (Claude Code's: its first line, at most 80 characters, cut at a space past the 40th). */
export function subjectFrom(description) {
  const first = String(description).split("\n")[0].trim();
  const chars = Array.from(first);
  if (chars.length <= 80) return first;
  const cut = chars.slice(0, 80).join("");
  const sp = cut.lastIndexOf(" ");
  return (sp > 40 ? cut.slice(0, sp) : cut).trim();
}
const CREATE_KEYS = new Set(["subject", "description", "activeForm", "metadata"]);
/**
 * TASKCREATE'S FIXES (Claude Code 2.1.325's coerceInput; its changelog: "Improved `TaskCreate` reliability: malformed inputs
 * are repaired automatically"): a `task` wrapper opened; `title` or `name` read as `subject`, `content` as `description`,
 * `active_form` as `activeForm`; a missing description taken from the subject, or a missing subject from the description;
 * then, with both, every other input dropped, and an activeForm or metadata of the wrong kind. Not for a call that sends a
 * list (`tasks`, `todos`) or a subagent's inputs (`prompt`, `subagent_type`). Nothing is told of them, as in Claude Code.
 */
export function fixCreateInput(input) {
  if (!isObj(input)) return null;
  const list = (o) => has(o, "tasks") || has(o, "todos");
  const agentish = (o) => has(o, "prompt") || has(o, "subagent_type");
  if (list(input)) return null;
  const r = { ...input };
  let changed = false;
  if (agentish(r) && !(filled(r.subject) && filled(r.description))) return null;
  if (!has(r, "subject") && !has(r, "description") && has(r, "task")) {
    const t = r.task;
    if (filled(t)) { delete r.task; r.description = t; changed = true; }
    else if (isObj(t)) {
      if (list(t)) return null;
      if (agentish(t) && !(filled(t.subject) && filled(t.description))) return null;
      delete r.task; Object.assign(r, t); changed = true;
    } else return null;
  }
  for (const [names, to] of [[["title", "name"], "subject"], [["content"], "description"], [["active_form"], "activeForm"]]) {
    for (const k of names) if (has(r, k) && !has(r, to) && filled(r[k])) { r[to] = r[k]; delete r[k]; changed = true; }
  }
  if (filled(r.subject) && !has(r, "description")) { r.description = r.subject; changed = true; }
  else if (filled(r.description) && !has(r, "subject")) { r.subject = subjectFrom(r.description); changed = true; }
  if (filled(r.subject) && filled(r.description)) {
    for (const k of Object.keys(r)) if (!CREATE_KEYS.has(k)) { delete r[k]; changed = true; }
    if (has(r, "activeForm") && typeof r.activeForm !== "string") { delete r.activeForm; changed = true; }
    if (has(r, "metadata") && !isObj(r.metadata)) { delete r.metadata; changed = true; }
  }
  return changed ? r : null;
}
/** TASKUPDATE'S FIXES (Claude Code's coerceInput): `id` or `task_id` read as `taskId`, `active_form` as `activeForm`. */
export function fixUpdateInput(input) {
  if (!isObj(input)) return null;
  const r = { ...input };
  let changed = false;
  for (const [names, to] of [[["id", "task_id"], "taskId"], [["active_form"], "activeForm"]]) {
    for (const k of names) if (has(r, k) && !has(r, to) && filled(r[k])) { r[to] = r[k]; delete r[k]; changed = true; }
  }
  return changed ? r : null;
}
/**
 * A TASK ID REPAIRED (Claude Code's: trimmed, and a leading # taken off): "#1" and " 1 " are task 1. (Live 2026-11-27:
 * task_update with "#1" or " 1 " said "Task not found".)
 */
export const fixTaskId = (v) => (typeof v === "string" ? v.trim().replace(/^#+\s*/, "") : v);
/** taskId, addBlocks and addBlockedBy repaired so (a new object only when something changed). */
export function fixTaskIds(a) {
  if (!isObj(a)) return a;
  let r = a;
  const set = (k, v) => { if (r === a) r = { ...a }; r[k] = v; };
  if (typeof a.taskId === "string" && fixTaskId(a.taskId) !== a.taskId) set("taskId", fixTaskId(a.taskId));
  for (const k of ["addBlocks", "addBlockedBy"]) if (Array.isArray(a[k]) && a[k].some((x) => fixTaskId(x) !== x)) set(k, a[k].map(fixTaskId));
  return r;
}
/** Each tool's inputs: a string, a list of strings, an object (Claude Code's record), or one of the statuses. */
const SHAPES = {
  task_create: { subject: "string!", description: "string!", activeForm: "string", metadata: "record" },
  task_get: { taskId: "string!" },
  task_list: {},
  task_update: { taskId: "string!", subject: "string", description: "string", activeForm: "string", status: "status", addBlocks: "strings", addBlockedBy: "strings", owner: "string", metadata: "record" },
};
/**
 * WHAT CLAUDE CODE'S SCHEMA FINDS IN AN INPUT: zod 4.6.2's issues, in its order (each input in the schema's order, then the
 * inputs it does not know); TaskUpdate's status is its union of the three statuses and "deleted".
 */
export function taskIssues(name, input) {
  const shape = SHAPES[name];
  if (!shape) return [];
  if (!isObj(input)) return [typeIssue("object", input, [])];
  const a = input, issues = [];
  for (const [k, kind] of Object.entries(shape)) {
    const v = a[k];
    if (v === undefined) { if (kind.endsWith("!")) issues.push(typeIssue("string", v, [k])); continue; }
    if (kind === "string" || kind === "string!") { if (typeof v !== "string") issues.push(typeIssue("string", v, [k])); }
    else if (kind === "record") { if (!isObj(v) || (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) issues.push(typeIssue("record", v, [k])); }
    else if (kind === "strings") { if (!Array.isArray(v)) issues.push(typeIssue("array", v, [k])); else v.forEach((x, i) => { if (typeof x !== "string") issues.push(typeIssue("string", x, [k, i])); }); }
    else if (kind === "status") { if (!(typeof v === "string" && (TASK_STATUSES.includes(v) || v === "deleted"))) issues.push(unionIssue([[valueIssue(TASK_STATUSES, [])], [valueIssue(["deleted"], [])]], [k])); }
  }
  const unknown = Object.keys(a).filter((k) => !has(shape, k));
  if (unknown.length) issues.push(unknownKeysIssue(unknown, []));
  return issues;
}
/**
 * WHAT CLAUDE CODE SAYS OF THEM, or "" (its w0, coder-zodtext.mjs): the missing inputs, the unexpected ones and those of the
 * wrong type, then any other, headed "<Tool> failed due to the following issue(s):"; with none of the first three, zod's own
 * message, its issues as JSON (a status that is none of them alone, say).
 */
export function taskSchemaProblem(name, input) {
  const issues = taskIssues(name, input);
  return issues.length ? issuesText(TASK_TOOL_CC[name], issues) : "";
}
/**
 * CLAUDE CODE'S HINT WITH A REFUSED TASKCREATE (its validationErrorSteer), before the schema's words: a call that sent a list.
 * (Its other hint, for a call with a subagent's inputs, sends Claude to its Agent tool, which Coder doesn't have.)
 */
export const TASK_LIST_STEER = "task_create creates ONE task per call and has no `tasks` or `todos` parameter. Call task_create once per task, passing `subject` (a brief title) and `description` (what needs to be done) as top-level string parameters.";
function createSteer(input) {
  if (!isObj(input)) return "";
  const t = isObj(input.task) ? input.task : null;
  return has(input, "tasks") || has(input, "todos") || (t && (has(t, "tasks") || has(t, "todos"))) ? TASK_LIST_STEER : "";
}
/**
 * A TASK TOOL'S INPUT CHECKED (Claude Code's order: its fixes, then its schema): `{ args }`, the input to use (fixed when Claude
 * Code fixes it), or `{ error }`, what Coder is told ("error: InputValidationError: …", Coder's mark of a failed call).
 */
export function checkTaskInput(name, args) {
  if (!isTaskTool(name)) return { args };
  const fixed = name === "task_create" ? fixCreateInput(args) : name === "task_update" ? fixUpdateInput(args) : null;
  const a = fixTaskIds(fixed || (isObj(args) ? args : {}));
  const bad = taskSchemaProblem(name, a);
  if (!bad) return { args: a };
  const steer = name === "task_create" ? createSteer(args) : "";
  return { error: "error: InputValidationError: " + (steer ? steer + "\n\n" : "") + bad };
}

// ---------------------------------------------------------------------------------------------------------------------
// THE LIST (Claude Code's: one per session; ids "1", "2", … from a high-water mark, so an id is never used twice, even after
// a task is deleted or a TaskCreated hook rolls one back; listed in id order).
// ---------------------------------------------------------------------------------------------------------------------
/** A new, empty list. `mark`: the highest id ever given. */
export const emptyTasks = () => ({ mark: 0, tasks: [] });
const strList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
/** One stored task, checked as Claude Code checks each task file (one that is not a task is left out). */
function readTask(t) {
  if (!isObj(t) || typeof t.id !== "string" || !t.id || typeof t.subject !== "string" || typeof t.description !== "string" || !TASK_STATUSES.includes(t.status)) return null;
  return { id: t.id, subject: t.subject, description: t.description, ...(typeof t.activeForm === "string" ? { activeForm: t.activeForm } : {}), ...(typeof t.owner === "string" ? { owner: t.owner } : {}), status: t.status, blocks: strList(t.blocks), blockedBy: strList(t.blockedBy), ...(isObj(t.metadata) ? { metadata: t.metadata } : {}) };
}
const byId = (a, b) => Number(a.id) - Number(b.id);
/** A stored list read back (anything else: an empty list). */
export function readTasks(saved) {
  if (!isObj(saved)) return emptyTasks();
  const seen = new Set();
  const tasks = (Array.isArray(saved.tasks) ? saved.tasks : []).map(readTask).filter((t) => t && !seen.has(t.id) && seen.add(t.id)).sort(byId);
  const mark = Number.isSafeInteger(saved.mark) && saved.mark > 0 ? saved.mark : 0;
  return { mark, tasks };
}
const highest = (st) => st.tasks.reduce((n, t) => { const x = Number.parseInt(t.id, 10); return Number.isNaN(x) ? n : Math.max(n, x); }, st.mark);
/** TaskCreate: a new pending task with the next id. */
export function createTask(st, { subject, description, activeForm, metadata }) {
  const id = String(highest(st) + 1);
  const task = { id, subject, description, ...(typeof activeForm === "string" ? { activeForm } : {}), status: "pending", blocks: [], blockedBy: [], ...(isObj(metadata) ? { metadata } : {}) };
  st.tasks.push(task);
  st.mark = Math.max(st.mark, Number(id));
  return task;
}
/** One task by its id, as given (Claude Code's: "Task not found" for any other). */
export const findTask = (st, id) => st.tasks.find((t) => t.id === id) || null;
/** A task removed (Claude Code's deleteTask): the high-water mark kept past it, and its id taken off every other task's links. */
export function deleteTask(st, id) {
  const n = Number.parseInt(id, 10);
  if (!Number.isNaN(n) && n > st.mark) st.mark = n;
  const i = st.tasks.findIndex((t) => t.id === id);
  if (i < 0) return false;
  st.tasks.splice(i, 1);
  for (const t of st.tasks) { t.blocks = t.blocks.filter((x) => x !== id); t.blockedBy = t.blockedBy.filter((x) => x !== id); }
  return true;
}
/** A link between two tasks (Claude Code's blockTask): `from` blocks `to`; nothing when either is not on the list. */
function link(st, from, to) {
  const a = findTask(st, from), b = findTask(st, to);
  if (!a || !b) return false;
  if (!a.blocks.includes(to)) a.blocks = [...a.blocks, to];
  if (!b.blockedBy.includes(from)) b.blockedBy = [...b.blockedBy, from];
  return true;
}
/**
 * NO DEPENDENCY LOOPS (the owner's call OT1, 2026-12-21; Claude Code's docs say nothing): a task can't wait on itself, and no
 * new link may close a loop, direct (2 waits on 3, 3 on 2) or longer (2 → 3 → 4 → 2), since no task in it could ever start.
 * `pairs`: the links the update would add, [blocker, waiter], in order (tasks not on the list are no link and skipped). Answers
 * the refusal's words, or "" when every link is fine; the list is not changed either way.
 */
export function loopProblem(st, pairs) {
  const waits = new Map(st.tasks.map((t) => [t.id, new Set(t.blockedBy)]));
  for (const [blocker, waiter] of pairs) {
    if (!waits.has(blocker) || !waits.has(waiter)) continue;
    if (blocker === waiter) return "Task #" + waiter + " can't wait on itself: it could never start.";
    // Does the blocker already wait, directly or through others, on the waiter? (Its path, for the words.)
    const from = new Map([[blocker, null]]), todo = [blocker];
    while (todo.length && !from.has(waiter)) {
      const x = todo.shift();
      for (const y of waits.get(x) || []) if (!from.has(y) && waits.has(y)) { from.set(y, x); todo.push(y); }
    }
    if (from.has(waiter)) {
      const via = [];
      for (let x = from.get(waiter); x !== null && x !== blocker; x = from.get(x)) via.unshift("#" + x);
      return "Task #" + waiter + " can't wait on #" + blocker + ": #" + blocker + " already waits on #" + waiter + (via.length ? " (through " + via.join(", ") + "), so none of them could start." : ", so neither could start.");
    }
    waits.get(waiter).add(blocker);
  }
  return "";
}
/** Metadata merged (Claude Code's: a key set to null is removed). */
export function mergeMetadata(was, more) {
  const out = { ...(isObj(was) ? was : {}) };
  for (const [k, v] of Object.entries(more)) { if (v === null) delete out[k]; else out[k] = v; }
  return out;
}
/**
 * TaskUpdate, in Claude Code's order: the task (not found: "Task not found"); its new subject, description, activeForm and
 * owner when they differ; metadata merged; `deleted` removes it; `completed` asks the TaskCompleted hooks first
 * (`beforeComplete(task)`: their blocking messages, which stop the whole update); then the new links. Answers
 * `{ data, changed }`: Claude Code's result object, and whether the list changed.
 * (TL3, 2026-12-21, Claude Code 2.1.334: the TaskCompleted hooks see the task with this update's new subject, description,
 * activeForm, owner and metadata, not the old ones. TL1, Claude Code 2.1.335: `blocks` or `blockedBy` is named only when a
 * link was made, so a task that doesn't exist is not reported as added.)
 */
export async function updateTask(st, input, { beforeComplete = async () => [] } = {}) {
  const taskId = input.taskId;
  const t = findTask(st, taskId);
  if (!t) return { data: { success: false, taskId, updatedFields: [], error: "Task not found" }, changed: false };
  // (OT1: a link that would make a loop refuses the whole update, before anything changes or any hook runs. Not for `deleted`.)
  if (input.status !== "deleted") {
    const pairs = [...(Array.isArray(input.addBlocks) ? input.addBlocks.map((x) => [taskId, x]) : []), ...(Array.isArray(input.addBlockedBy) ? input.addBlockedBy.map((x) => [x, taskId]) : [])];
    const loop = pairs.length ? loopProblem(st, pairs) : "";
    if (loop) return { data: { success: false, taskId, updatedFields: [], error: loop }, changed: false };
  }
  const fields = [], z = {};
  for (const k of ["subject", "description", "activeForm", "owner"]) if (input[k] !== undefined && input[k] !== t[k]) { z[k] = input[k]; fields.push(k); }
  if (input.metadata !== undefined) { z.metadata = mergeMetadata(t.metadata, input.metadata); fields.push("metadata"); }
  const from = t.status;
  if (input.status !== undefined) {
    if (input.status === "deleted") {
      const ok = deleteTask(st, taskId);
      return { data: { success: ok, taskId, updatedFields: ok ? ["deleted"] : [], ...(ok ? { statusChange: { from, to: "deleted" } } : { error: "Failed to delete task" }) }, changed: ok };
    }
    if (input.status !== from) {
      if (input.status === "completed") {
        const blocks = await beforeComplete({ ...t, ...z, blocks: t.blocks.slice(), blockedBy: t.blockedBy.slice() });
        if (Array.isArray(blocks) && blocks.length) return { data: { success: false, taskId, updatedFields: [], error: blocks.join("\n") }, changed: false };
      }
      z.status = input.status; fields.push("status");
    }
  }
  const before = { blocks: t.blocks.slice(), blockedBy: t.blockedBy.slice() };
  Object.assign(t, z);
  let linked = false;
  if (Array.isArray(input.addBlocks) && input.addBlocks.length) {
    let made = false;
    for (const x of input.addBlocks.filter((x) => !before.blocks.includes(x))) if (link(st, taskId, x)) made = true;
    if (made) { linked = true; fields.push("blocks"); }
  }
  if (Array.isArray(input.addBlockedBy) && input.addBlockedBy.length) {
    let made = false;
    for (const x of input.addBlockedBy.filter((x) => !before.blockedBy.includes(x))) if (link(st, x, taskId)) made = true;
    if (made) { linked = true; fields.push("blockedBy"); }
  }
  return { data: { success: true, taskId, updatedFields: fields, ...(z.status !== undefined ? { statusChange: { from, to: z.status } } : {}) }, changed: Object.keys(z).length > 0 || linked };
}
/** TaskList's summary: no task marked `_internal` in its metadata; a task's blockers only while they are not completed. */
export function listTasks(st) {
  const shown = st.tasks.filter((t) => !(isObj(t.metadata) && t.metadata._internal));
  const done = new Set(shown.filter((t) => t.status === "completed").map((t) => t.id));
  return shown.map((t) => ({ id: t.id, subject: t.subject, status: t.status, ...(t.owner !== undefined ? { owner: t.owner } : {}), blockedBy: t.blockedBy.filter((x) => !done.has(x)) }));
}
/** A task's blockers that are not completed (`st`: the list; without it, every blocker). TL2, Claude Code 2.1.332. */
export function openBlockers(task, st = null) {
  if (!task) return [];
  if (!st || !Array.isArray(st.tasks)) return task.blockedBy.slice();
  const done = new Set(st.tasks.filter((t) => t.status === "completed").map((t) => t.id));
  return task.blockedBy.filter((x) => !done.has(x));
}

// ---------------------------------------------------------------------------------------------------------------------
// WHAT CODER IS ANSWERED (Claude Code's own texts), and the result objects its PostToolUse hooks get (its tool_response).
// ---------------------------------------------------------------------------------------------------------------------
export const createdText = (task) => "Task #" + task.id + " created successfully: " + task.subject;
export const createdFacts = (task) => ({ task: { id: task.id, subject: task.subject, description: task.description } });
// (TaskGet leaves out a blocker that is completed, as TaskList does: Claude Code 2.1.332, "TaskGet no longer lists completed
// blockers". `st`: the list the task is on. TL2, 2026-12-21.)
export const getFacts = (task, st = null) => ({ task: task ? { id: task.id, subject: task.subject, description: task.description, status: task.status, blocks: task.blocks.slice(), blockedBy: openBlockers(task, st) } : null });
export function getText(task, st = null) {
  if (!task) return "Task not found";
  const lines = ["Task #" + task.id + ": " + task.subject, "Status: " + task.status, "Description: " + task.description];
  const open = openBlockers(task, st);
  if (open.length) lines.push("Blocked by: " + open.map((x) => "#" + x).join(", "));
  if (task.blocks.length) lines.push("Blocks: " + task.blocks.map((x) => "#" + x).join(", "));
  return lines.join("\n");
}
export const updateText = (d) => (!d.success ? d.error || "Task #" + d.taskId + " not found" : "Updated task #" + d.taskId + " " + d.updatedFields.join(", "));
export const listText = (tasks) => (!tasks.length ? "No tasks found" : tasks.map((t) => "#" + t.id + " [" + t.status + "] " + t.subject + (t.owner ? " (" + t.owner + ")" : "") + (t.blockedBy.length ? " [blocked by " + t.blockedBy.map((x) => "#" + x).join(", ") + "]" : "")).join("\n"));
/** What a TaskCreated or TaskCompleted hook that blocks says (Claude Code's "<Event> hook feedback:" and a new line). */
export const taskHookFeedback = (event, text) => event + " hook feedback:\n" + text;

// ---------------------------------------------------------------------------------------------------------------------
// CLAUDE CODE'S REMINDER (its task_reminder): before each answer, when Coder has the task tools and its last 10 steps used
// neither task_create nor task_update, and no reminder came in its last 10 steps. Claude Code counts each part of an answer
// (a text, a tool call) as one step, as it keeps them; Coder's answer holds its text and its calls together, so they are
// counted one by one here, the newest first.
// ---------------------------------------------------------------------------------------------------------------------
export const TASK_REMINDER_TURNS = 10;
const REMINDER_HEAD = "The task tools haven't been used recently. If you're working on tasks that would benefit from tracking progress, consider using task_create to add new tasks and task_update to update task status (set to in_progress when starting, completed when done). Also consider cleaning up the task list if it has become stale. Only use these if relevant to the current work. This is just a gentle reminder - ignore if not applicable.\n";
/** The reminder as Coder is given it: a note of Coder's app (Claude Code's is a system reminder), with the tasks on the list. */
export const NOTE_START = "(Note from Coder's app, not the owner:\n";
export function taskReminderNote(tasks) {
  let text = REMINDER_HEAD;
  const lines = (Array.isArray(tasks) ? tasks : []).map((t) => "#" + t.id + ". [" + t.status + "] " + t.subject).join("\n");
  if (lines.length) text += "\n\nHere are the existing tasks:\n\n" + lines;
  return NOTE_START + text.replace(/\n+$/, "") + ")";
}
const isReminder = (m) => m && m.role === "user" && typeof m.content === "string" && m.content.startsWith(NOTE_START + REMINDER_HEAD.slice(0, 60));
/** The parts of one of Coder's answers, in order: its text, then each tool call's name. */
function answerParts(m) {
  const parts = [];
  if (typeof m.content === "string" ? m.content.trim() : Array.isArray(m.content) && m.content.some((x) => x && typeof x.text === "string" && x.text.trim())) parts.push("");
  for (const c of Array.isArray(m.tool_calls) ? m.tool_calls : []) parts.push(String((c && c.function && c.function.name) || ""));
  return parts;
}
/** Whether the reminder is due now (Claude Code's 10 steps since the tools were used, and 10 since the last reminder). */
export const taskReminderDue = (convo, turns = TASK_REMINDER_TURNS) => reminderDue(convo, ["task_create", "task_update"], isReminder, turns);
function reminderDue(convo, tools, isOne, turns) {
  let sinceUse = 0, sinceReminder = 0, used = false, reminded = false;
  for (let i = (Array.isArray(convo) ? convo.length : 0) - 1; i >= 0; i--) {
    const m = convo[i];
    if (!m || typeof m !== "object") continue;
    if (m.role === "assistant") {
      const parts = answerParts(m);
      for (let k = parts.length - 1; k >= 0; k--) {
        if (!used && tools.includes(parts[k])) used = true;
        if (!used) sinceUse++;
        if (!reminded) sinceReminder++;
      }
    } else if (!reminded && isOne(m)) reminded = true;
    if (used && reminded) break;
  }
  return sinceUse >= turns && sinceReminder >= turns;
}

// ---------------------------------------------------------------------------------------------------------------------
// WHAT THE OWNER SEES: the list in the chat's checklist (the page's "Plan" box), as Claude Code's own task list shows it
// (no task marked `_internal`), each in progress by its activeForm when it has one (Claude Code's docs, "Track todos": a
// progress display "shows each active item's activeForm label in place of its subject"). The page's own words for the
// statuses: done (Claude Code's completed), in_progress, pending.
// (EVERY TASK, TL6 2026-12-21: Claude Code's list has no cap, and its header counts them all; the page shows five at a time.
// Until then only the first 100 were sent. A task not done whose blockers are not all completed carries `blockedBy`, their
// ids, as Claude Code's task list marks it "› blocked by #1": TL7.)
// ---------------------------------------------------------------------------------------------------------------------
export function pageItems(st, clean = (s) => s) {
  const shown = st.tasks.filter((t) => !(isObj(t.metadata) && t.metadata._internal));
  const done = new Set(shown.filter((t) => t.status === "completed").map((t) => t.id));
  return shown.map((t) => {
    const open = t.status === "completed" ? [] : t.blockedBy.filter((x) => !done.has(x));
    return {
      text: String(clean(t.status === "in_progress" && filled(t.activeForm) ? t.activeForm : t.subject)).replace(/\s+/g, " ").trim().slice(0, 200),
      status: t.status === "completed" ? "done" : t.status,
      ...(open.length ? { blockedBy: open.slice(0, 20).map((x) => String(x).slice(0, 20)) } : {}),
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// CLAUDE CODE'S TodoWrite, CODER'S todo_write, WITH CLAUDE_CODE_ENABLE_TASKS=0 (its env-vars reference: "Set to `0` to get the
// legacy `TodoWrite` tool instead"; Coder's CODER_ENABLE_TASKS in the chat's environment, or the repository's
// CLAUDE_CODE_ENABLE_TASKS; the owner, 2026-11-14: "Fix base on Claude Code docs, please"). Its prompt for a model it has
// no older prompt for (its lean one, which Grok gets, as for ask_user), its schema, its answer, its result object and its
// reminder, all 2.1.325's own. The list is the chat's, kept between messages (todoStore); one whose items are all completed
// is kept as an empty list, as Claude Code keeps it.
// ---------------------------------------------------------------------------------------------------------------------
export const TODO_WRITE_PROMPT = "Create and update a task list for the current session. The list is rendered to the owner as your working plan.\n\n- Each todo has `content`, `status` (\"pending\" | \"in_progress\" | \"completed\"), and `activeForm` (present-tense label shown while in progress).\n- Send the full list each call; it replaces the previous one.\n- Keep one item `in_progress` at a time and mark it `completed` when done.";
export const TODO_WRITE_TOOL = Object.freeze({ type: "function", function: { name: "todo_write", description: TODO_WRITE_PROMPT, parameters: { type: "object", properties: {
  todos: { type: "array", description: "The updated todo list", items: { type: "object", properties: {
    content: { type: "string", minLength: 1 },
    status: { type: "string", enum: [...TASK_STATUSES] },
    activeForm: { type: "string", minLength: 1 },
  }, required: ["content", "status", "activeForm"] } },
}, required: ["todos"], additionalProperties: false } } });
/** Its answer (Claude Code's mapToolResultToToolResultBlockParam). */
export const TODO_WRITE_RESULT = "Todos have been modified successfully. Ensure that you continue to use the todo list to track your progress. Please proceed with the current tasks if applicable";
/** Its schema's issues (zod 4.6.2's, in its order: each todo's content, status, activeForm; then keys the call does not know). */
export function todoIssues(input) {
  if (!isObj(input)) return [typeIssue("object", input, [])];
  const issues = [], v = input.todos;
  if (!Array.isArray(v)) issues.push(typeIssue("array", v, ["todos"]));
  else v.forEach((t, i) => {
    const at = ["todos", i];
    if (!isObj(t)) { issues.push(typeIssue("object", t, at)); return; }
    if (typeof t.content !== "string") issues.push(typeIssue("string", t.content, [...at, "content"]));
    else if (t.content.length < 1) issues.push(tooSmallIssue("string", 1, [...at, "content"], "Content cannot be empty"));
    if (!(typeof t.status === "string" && TASK_STATUSES.includes(t.status))) issues.push(valueIssue(TASK_STATUSES, [...at, "status"]));
    if (typeof t.activeForm !== "string") issues.push(typeIssue("string", t.activeForm, [...at, "activeForm"]));
    else if (t.activeForm.length < 1) issues.push(tooSmallIssue("string", 1, [...at, "activeForm"], "Active form cannot be empty"));
  });
  const unknown = Object.keys(input).filter((k) => k !== "todos");
  if (unknown.length) issues.push(unknownKeysIssue(unknown, []));
  return issues;
}
/** Its input checked before any hook: `{ args }` (each todo with only its three fields, as its schema keeps them) or `{ error }`. */
export function checkTodoInput(args) {
  const issues = todoIssues(args);
  if (issues.length) return { error: inputErrorText("TodoWrite", issues) };
  return { args: { todos: args.todos.map((t) => ({ content: t.content, status: t.status, activeForm: t.activeForm })) } };
}
/** A stored list read back (anything else: none). */
export const readTodos = (saved) => (isObj(saved) && Array.isArray(saved.todos) && !todoIssues({ todos: saved.todos }).length ? saved.todos.map((t) => ({ content: t.content, status: t.status, activeForm: t.activeForm })) : []);
/** What the owner sees of it (the page's checklist): each todo, in progress by its activeForm. */
export function todoItems(todos, clean = (x) => x) {
  return (Array.isArray(todos) ? todos : []).map((t) => ({
    text: String(clean(t.status === "in_progress" && filled(t.activeForm) ? t.activeForm : t.content)).replace(/\s+/g, " ").trim().slice(0, 200),
    status: t.status === "completed" ? "done" : t.status,
  }));
}
/** Its reminder (Claude Code's todo_reminder): before each answer, after 10 steps without todo_write and 10 since the last one. */
const TODO_REMINDER_HEAD = "The todo_write tool hasn't been used recently. If you're working on tasks that would benefit from tracking progress, consider using the todo_write tool to track progress. Also consider cleaning up the todo list if has become stale and no longer matches what you are working on. Only use it if it's relevant to the current work. This is just a gentle reminder - ignore if not applicable.\n";
export function todoReminderNote(todos) {
  let text = TODO_REMINDER_HEAD;
  const lines = (Array.isArray(todos) ? todos : []).map((t, k) => k + 1 + ". [" + t.status + "] " + t.content).join("\n");
  if (lines.length) text += "\n\nHere are the existing contents of your todo list:\n\n[" + lines + "]";
  return NOTE_START + text.replace(/\n+$/, "") + ")";
}
const isTodoReminder = (m) => m && m.role === "user" && typeof m.content === "string" && m.content.startsWith(NOTE_START + TODO_REMINDER_HEAD.slice(0, 60));
export const todoReminderDue = (convo, turns = TASK_REMINDER_TURNS) => reminderDue(convo, ["todo_write"], isTodoReminder, turns);
/** The chat's todo list, kept between messages: one file of root's, as the task list's (taskStore). */
export function todoStore(file) {
  const raw = taskStoreRaw(file);
  return { load: async () => readTodos(await raw.load()), save: (todos) => raw.save({ todos }) };
}

// ---------------------------------------------------------------------------------------------------------------------
// THE CHAT'S LIST, KEPT BETWEEN MESSAGES: one file of root's beside the chat's memory (its folder is root's, so the AI's
// commands cannot swap it), written whole each time through a new file then renamed over it, read never through a link.
// ---------------------------------------------------------------------------------------------------------------------
export function taskStore(file) {
  const raw = taskStoreRaw(file);
  return { load: async () => readTasks(await raw.load()), save: (st) => raw.save({ mark: st.mark, tasks: st.tasks }) };
}
/** One JSON file of root's, read never through a link, written whole through a new file renamed over it (its folder made first). */
// (Each save its own new file: two saves in one millisecond no longer meet on one name. Batch 7, 2026-12-09.)
let tmpN = 0;
function taskStoreRaw(file) {
  return {
    load: async () => {
      let fh;
      try { fh = await openFile(file, constants.O_RDONLY | constants.O_NOFOLLOW); } catch { return null; }
      try { return JSON.parse(await fh.readFile("utf8")); } catch { return null; } finally { await fh.close().catch(() => {}); }
    },
    save: async (value) => {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 }).catch(() => {});
      const tmp = join(dirname(file), "." + basename(file) + "." + process.pid + "." + Date.now() + "." + ++tmpN + ".tmp");
      const fh = await openFile(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      try { await fh.writeFile(JSON.stringify(value)); } finally { await fh.close(); }
      await rename(tmp, file);
    },
  };
}
/**
 * ONE LIST FOR THE CHAT AND ITS HELPERS (TL4, 2026-12-21; Claude Code: a foreground subagent's Task tools work on the session's
 * own list, read from disk at each call). Each task call is one step on a queue shared by everyone using the same store (the
 * chat's run and its helpers' runs are given the same `deps.tasks`), and each step reads the list fresh from the file before it
 * changes it, so a task a helper (or another chat on a named list) added is seen, its id is never given again, and nothing is
 * written over. Until then each run read the list once and kept its own copy: a helper's task was lost when the chat saved.
 * `run(fn)`: `fn(st, save)` with the list as it is now; `save()` writes it (a failed save keeps the list in memory, used
 * instead of the file until a save works). A store without load or save keeps the list in memory for everyone using it.
 */
const SHARED_LISTS = new WeakMap();
export function sharedTaskList(store) {
  const key = store && typeof store === "object" ? store : null;
  let e = key ? SHARED_LISTS.get(key) : null;
  if (!e) { e = { queue: Promise.resolve(), state: null, unsaved: false }; if (key) SHARED_LISTS.set(key, e); }
  const canLoad = !!(key && typeof key.load === "function");
  const canSave = !!(key && typeof key.save === "function");
  const load = async () => {
    if (!canLoad || (e.unsaved && e.state)) return e.state || (e.state = emptyTasks());
    try { e.state = readTasks(await key.load()); } catch { e.state = e.state || emptyTasks(); }
    return e.state;
  };
  const save = async () => {
    if (!canSave || !e.state) return;
    try { await key.save(e.state); e.unsaved = false; } catch { e.unsaved = true; }
  };
  return {
    run(fn) {
      const p = e.queue.then(async () => fn(await load(), save));
      e.queue = p.then(() => {}, () => {});
      return p;
    },
  };
}

/**
 * WHERE THE CHAT'S TASK LIST IS KEPT (Claude Code: a session's own list, "~/.claude/tasks/<id>", or the one CLAUDE_CODE_TASK_LIST_ID
 * names, "a named directory in ~/.claude/tasks/", its name with anything but letters, digits, _ and - made "-"): the chat's own
 * file beside its memory, or the named list's in the memory folder's tasks/ (Coder's CODER_TASK_LIST_ID, or the repository's
 * CLAUDE_CODE_TASK_LIST_ID). 2026-11-14.
 */
export const taskListName = (id) => String(id).replace(/[^a-zA-Z0-9_-]/g, "-");
export const taskFileFor = (memRoot, chat, listId = "") => (typeof listId === "string" && listId ? join(memRoot, "tasks", taskListName(listId) + ".json") : join(memRoot, chat + ".tasks.json"));

/**
 * WHICH MODELS GET THE TASK TOOLS (Claude Code's tools reference, "Task tool availability", 2026-11-23): on by default only
 * for Claude Opus 4.7, Sonnet 4.6, Haiku 4.5 and earlier; newer and unknown models need the opt-in
 * (CLAUDE_CODE_ENABLE_TODO_TOOLS=1, or naming a Task tool in --allowedTools / --tools); background and cloud sessions get
 * them on every model. Coder keeps the task list on for every chat with Grok, on purpose (owner, 2026-12-09, batch 8 T1:
 * "keep ours"): server.mjs passes `cloud: true` so the tools are on, although Coder's chats run on the person's own computer
 * since 2026-12-03 (local only); CLAUDE_CODE_ENABLE_TODO_TOOLS is still read, and CODER_ENABLE_TASKS=0 turns them off.
 */
export function taskToolsAvailable({ model = "", cloud = false, background = false, optIn = false, allowed = [] } = {}) {
  if (cloud || background || optIn) return true;
  if ((Array.isArray(allowed) ? allowed : []).some((n) => /^(TaskCreate|TaskGet|TaskUpdate|TaskList|TodoWrite)$/.test(String(n)))) return true;
  const m = String(model || "").toLowerCase();
  let fam = "", maj = 0, min = 0, v;
  if ((v = /claude-(opus|sonnet|haiku)-(\d)(?:[-.](\d{1,2})(?!\d))?/.exec(m))) { fam = v[1]; maj = Number(v[2]); min = Number(v[3] || 0); }
  else if ((v = /claude-(\d)(?:[-.](\d{1,2}))?-(opus|sonnet|haiku)/.exec(m))) { fam = v[3]; maj = Number(v[1]); min = Number(v[2] || 0); }
  else return false;
  const last = { opus: [4, 7], sonnet: [4, 6], haiku: [4, 5] }[fam];
  return maj < last[0] || (maj === last[0] && min <= last[1]);
}
