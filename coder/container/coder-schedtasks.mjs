// THE SCHEDULE PAGE'S TASKS, FROM A LOCAL CHAT (the owner's approved list, 2026-12-15; the reference app's
// desktop-scheduled-tasks.md):
//   - "You can also create a task by describing what you want in any local Desktop session. For example, "set up a daily code
//     review that runs every morning at 9am" creates a recurring task. A request like "remind me at 3pm tomorrow to check the
//     deploy" creates a one-time task that disables itself after it fires."
//   - "Ask Claude: list, create, edit, and pause tasks by asking Claude in a local Desktop session."
//   - "Claude isn't held to the once-per-hour limit and can set a single run at a future time."
//   - "Let a task update itself: for a task to change its own schedule or prompt with the `update_scheduled_task` MCP tool".
// The reference app's own tool names: list_scheduled_tasks, create_scheduled_task and update_scheduled_task (its docs name the
// last; the other two are its scheduled-tasks server's). There is no delete tool: a task is deleted on the Schedule page.
//
// Each call goes from the chat's runner to the desktop app (server.mjs chatTools().sched, desktop/local.js peer "sched"), which
// keeps the tasks (desktop/scheduled.js fromChat) and checks everything again: the folder must be trusted, a cron is five fields
// in the owner's local time, a one-time run is in the future. These are Schedule-page tasks, not this chat's own timers
// (cron_create): each run starts a NEW chat in the task's folder, while the desktop app is open and the computer awake.
// Permissions: each has its own Tools page row; the two that change things start at Ask (coder-toolchoices.mjs).

export const SCHED_TASK_TOOL_NAMES = Object.freeze(["list_scheduled_tasks", "create_scheduled_task", "update_scheduled_task"]);

// A TASK'S MODE FROM THE CHAT (the owner, 2026-12-15): Coder may set a new task's mode to Manual, Plan or Auto, never Bypass.
// Left out, the task runs in Manual, as before. The approval card shows it ("mode: Auto") and the owner can change it before
// Create. The names the tool takes → the mode the Schedule page keeps ('default' is Manual).
export const SCHED_TASK_MODES = Object.freeze({ manual: "default", plan: "plan", auto: "auto" });
export const SCHED_MODE_NAME = Object.freeze({ default: "Manual", plan: "Plan", auto: "Auto" });
export const SCHED_MODE_WHY = "mode is manual, plan or auto (a scheduled task never runs in Bypass permissions).";
/** A create call's mode: 'default' | 'plan' | 'auto' ('default' when none is given), or null for one that is not allowed. */
export function schedTaskMode(v) {
  if (v === undefined || v === null || String(v).trim() === "") return "default";
  const k = String(v).trim().toLowerCase();
  return Object.hasOwn(SCHED_TASK_MODES, k) ? SCHED_TASK_MODES[k] : k === "default" ? "default" : null;
}

const WHERE = "The Schedule page's tasks on this computer: each run starts a NEW chat in the task's folder, with the task's instructions, while the desktop app is open and the computer is awake (a run missed while it was closed or asleep is caught up once, at the next start or wake). They are not this chat's own timers (cron_create).";
const WHEN = {
  cronExpression: { type: "string", description: "A recurring schedule: a standard 5-field cron (minute hour day-of-month month day-of-week) in the owner's local time, numbers only (Sunday is 0), e.g. \"0 9 * * 1-5\" for 9:00 every weekday. No once-an-hour limit. Each run starts a few minutes after its time, always by the same amount for a task." },
  fireAt: { type: "string", description: "One run at a future time instead of a cron, ISO 8601: \"2026-12-16T15:00:00\" is the owner's local time; with an offset or Z it is that exact moment. The task turns itself off after that run." },
};
export const LIST_SCHEDULED_TASKS_TOOL = Object.freeze({ type: "function", function: {
  name: "list_scheduled_tasks",
  description: "Lists the owner's scheduled tasks on this computer (the Schedule page): each one's taskId, description, schedule, whether it is active, paused or done, its next run, its folder, whether each run gets its own worktree, and its last run. " + WHERE + " Read-only.",
  parameters: { type: "object", properties: {} },
} });
export const CREATE_SCHEDULED_TASK_TOOL = Object.freeze({ type: "function", function: {
  name: "create_scheduled_task",
  description: "Creates a scheduled task on the owner's Schedule page. " + WHERE + " Use it when the owner asks for work to run on a schedule or once later in a new chat (\"set up a daily code review every morning at 9am\", \"remind me at 3pm tomorrow to check the deploy\"); for something to repeat inside THIS chat while it stays open, use cron_create. Give cronExpression for a recurring task, fireAt for one run at a future time, or neither for a task that runs only when the owner clicks Run now. Write prompt as complete instructions for a fresh chat that knows nothing of this conversation. It runs in this chat's folder unless folder names another folder the owner trusts. A new task's runs ask before each tool the owner's Permissions page sets to Ask; nobody may be there to answer, so tell the owner to click Run now once on the Schedule page and approve what it asks (those approvals are kept for the task). Never say a task was made unless this tool said so.",
  parameters: { type: "object", properties: {
    taskId: { type: "string", description: "The task's name in lowercase-kebab-case, unique among the owner's tasks, e.g. \"daily-code-review\"" },
    prompt: { type: "string", description: "What Coder should do on each run: complete, standalone instructions" },
    description: { type: "string", description: "One line on what the task does (optional; the first line of prompt otherwise)" },
    ...WHEN,
    folder: { type: "string", description: "The folder each run works in: a folder the owner trusts. Leave it out for this chat's folder." },
    worktree: { type: "boolean", description: "true: each run works in its own isolated Git worktree of the folder (the folder must be a Git repository). Default false: runs work in the folder as it is, uncommitted changes included." },
    mode: { type: "string", enum: ["manual", "plan", "auto"], description: "How each run works. manual (the default): asks before each action the owner's Permissions page sets to Ask, and nobody is there when a task runs, so an unanswered card stops the run. plan: only looks and makes a plan. auto: works on its own; the safety checker stops risky actions; only when this chat is in Auto, or the owner is asked about the task on a card (else it is made in manual, and the owner can set Auto on the Schedule page)." },
  }, required: ["taskId", "prompt"] },
} });
export const UPDATE_SCHEDULED_TASK_TOOL = Object.freeze({ type: "function", function: {
  name: "update_scheduled_task",
  description: "Changes one of the owner's scheduled tasks on the Schedule page (list_scheduled_tasks shows them): its prompt, description, schedule (cronExpression, fireAt, or an empty cronExpression for Run now only), folder or worktree, or pauses it (enabled: false) and resumes it (enabled: true; runs missed while it was paused are not caught up). Only what you give changes. " + WHERE + " A task's run may call it to change its own schedule or prompt. Use it only when the owner asks. There is no delete: the owner deletes a task on the Schedule page.",
  parameters: { type: "object", properties: {
    taskId: { type: "string", description: "The task's name, as list_scheduled_tasks shows it" },
    prompt: { type: "string" },
    description: { type: "string" },
    ...WHEN,
    folder: { type: "string", description: "Another folder the owner trusts" },
    worktree: { type: "boolean" },
    enabled: { type: "boolean", description: "false pauses the task; true resumes it" },
  }, required: ["taskId"] },
} });
export const SCHED_TASK_TOOLS = Object.freeze([LIST_SCHEDULED_TASKS_TOOL, CREATE_SCHEDULED_TASK_TOOL, UPDATE_SCHEDULED_TASK_TOOL]);

const oneLine = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/**
 * One line cut at a word, with "…" (live fix 2026-12-15: the card's instructions ended mid-word, "…and its si"). A word longer
 * than the room left is cut where the room ends. The reference's docs say nothing of the card showing more, so it is a clean cut.
 */
export function clipWords(v, n) {
  const t = String(v ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  let cut = t.slice(0, n - 1);
  const sp = cut.lastIndexOf(" ");
  if (t[n - 1] !== " " && sp >= Math.floor(n * 0.6)) cut = cut.slice(0, sp);
  return cut.replace(/[\s,;:.\-–—]+$/, "") + "…";
}
/** The Tools page Ask card's line, in plain words. */
export const SCHED_TASK_ASK_WHAT = Object.freeze({
  list_scheduled_tasks: () => "See your scheduled tasks",
  create_scheduled_task: (a) => "Create the scheduled task “" + oneLine(a.taskId, 60) + "”" + (oneLine(a.fireAt, 40) ? ", once at " + oneLine(a.fireAt, 40) : oneLine(a.cronExpression, 60) ? ", on " + oneLine(a.cronExpression, 60) : ", run by hand") + (oneLine(a.prompt, 120) ? ": " + clipWords(a.prompt, 120) : "") + " · mode: " + (SCHED_MODE_NAME[schedTaskMode(a.mode)] || "Manual"),
  update_scheduled_task: (a) => (a.enabled === false && Object.keys(a).filter((k) => k !== "taskId" && k !== "enabled").length === 0 ? "Pause" : a.enabled === true && Object.keys(a).filter((k) => k !== "taskId" && k !== "enabled").length === 0 ? "Resume" : "Change") + " the scheduled task “" + oneLine(a.taskId, 60) + "”",
});
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** When a task runs, for a person's card (Mate's on this computer): "every weekday at 9:00 AM", never the cron itself. */
export function taskWhenWords(a = {}) {
  const at = (h, m) => (Number(h) % 12 || 12) + ":" + String(m).padStart(2, "0") + (Number(h) < 12 ? " AM" : " PM");
  const once = oneLine(a.fireAt, 40), o = /^(\d{4}-\d\d-\d\d)[T ](\d\d):(\d\d)/.exec(once);
  if (once) return "once" + (o ? " on " + o[1] + " at " + at(o[2], Number(o[3])) + (/(?:Z|[+-]\d\d:?\d\d)$/.test(once) ? " (" + once.replace(/^.*?(Z|[+-]\d\d:?\d\d)$/, "$1").replace("Z", "UTC") + ")" : "") : " at " + once);
  const [mi, h, dom, mo, dow] = oneLine(a.cronExpression, 60).split(" "), n = (x) => /^\d+$/.test(String(x || ""));
  if (!dow) return "only when you run it";
  if (mo === "*" && n(mi) && n(h)) {
    if (dom === "*" && dow === "*") return "every day at " + at(h, mi);
    if (dom === "*" && dow === "1-5") return "every weekday at " + at(h, mi);
    if (dom === "*" && /^[0-7](,[0-7])*$/.test(dow)) return "every " + dow.split(",").map((d) => DAY_NAMES[Number(d)]).join(", ").replace(/, ([^,]+)$/, " and $1") + " at " + at(h, mi);
    if (dow === "*" && n(dom)) return "every month on day " + Number(dom) + " at " + at(h, mi);
  }
  const step = /^\*\/(\d+)$/, all = dom === "*" && mo === "*" && dow === "*";
  if (all && n(mi) && (h === "*" || h === "*/1")) return "every hour";
  if (all && n(mi) && step.test(h)) return "every " + step.exec(h)[1] + " hours";
  if (all && h === "*" && step.test(mi)) return "every " + step.exec(mi)[1] + " minutes";
  return "again and again, at its own times";
}
/** The whole question on that card, before its “?”. */
export const taskAskWords = (name, a = {}) => {
  const task = "“" + oneLine(a.taskId, 60) + "”", when = oneLine(a.fireAt, 40) || oneLine(a.cronExpression, 60) ? taskWhenWords(a) : "";
  if (name === "create_scheduled_task") return "Run " + task + " " + taskWhenWords(a);
  return when ? "Change " + task + " to run " + when : a.enabled === true ? "Start " + task + " again" : "Change " + task;
};

/**
 * WHAT ELSE A YES SETS (2026-12-31), for the card's box, above the task's instructions: where a new task works when that is another folder, its own
 * worktree; of a changed one also its new times, its line and that it is on again. The card named the task only. → lines
 */
export function taskSets(name, a = {}) {
  const make = name === "create_scheduled_task", out = [], given = (k) => a[k] !== undefined && a[k] !== null, words = taskWhenWords(a), cron = oneLine(a.cronExpression, 60);
  if (!make && (given("fireAt") || given("cronExpression"))) out.push("It runs " + words + (/at its own times$/.test(words) ? ": " + cron : "") + ".");
  if (oneLine(a.folder, 1000)) out.push("It works in the folder " + oneLine(a.folder, 1000) + ".");
  if (a.worktree === true) out.push("Each run works in its own worktree.");
  else if (!make && a.worktree === false) out.push("Its runs work in the folder as it is.");
  if (!make && given("description")) out.push("Its line: " + clipWords(a.description, 300));
  if (!make && typeof a.enabled === "boolean" && Object.keys(a).some((k) => k !== "taskId" && k !== "enabled")) out.push(a.enabled ? "It is turned on." : "It is turned off.");
  return out;
}

/** The step's verb in the chat. */
export const schedTaskVerb = (name, a = {}) => (name === "list_scheduled_tasks" ? "Listed scheduled tasks" : name === "create_scheduled_task" ? "Created a scheduled task" : a.enabled === false ? "Paused a scheduled task" : a.enabled === true ? "Resumed a scheduled task" : "Changed a scheduled task");

/**
 * THE MODE OF A TASK NOBODY WAS ASKED ABOUT (2026-12-28, when making one stopped asking first): never freer than the chat that makes it. Auto from a
 * chat that is not in Auto (`chat`: its mode) becomes Manual, and the answer says so. → { args, note }
 */
export function taskModeUnasked(args, chat) {
  if (schedTaskMode(args && args.mode) !== "auto" || chat === "auto" || chat === "bypassPermissions") return { args, note: "" };
  return { args: { ...args, mode: "manual" }, note: "\nIt was made in Manual, not Auto: a chat that isn't in Auto can't make a task that is. Tell the owner they can set it to Auto on the Schedule page." };
}

/** What the call sends to the desktop app: only the arguments these tools have. */
export function schedTaskArgs(name, a) {
  const x = a && typeof a === "object" && !Array.isArray(a) ? a : {};
  const keep = name === "create_scheduled_task" ? ["taskId", "prompt", "description", "cronExpression", "fireAt", "folder", "worktree", "mode"] : name === "update_scheduled_task" ? ["taskId", "prompt", "description", "cronExpression", "fireAt", "folder", "worktree", "enabled"] : [];
  const out = {};
  for (const k of keep) if (x[k] !== undefined && x[k] !== null) out[k] = typeof x[k] === "string" ? x[k].slice(0, 20_001) : x[k];
  return out;
}

/**
 * One call: `sched(op, args)` reaches the desktop app (chatTools().sched) → { ok, text } | { error }. → the tool's answer, and
 * whether it failed.
 */
export async function schedTaskCall(name, args, sched) {
  if (!SCHED_TASK_TOOL_NAMES.includes(name)) return { text: "error: unknown tool " + name, failed: true };
  if (typeof sched !== "function") return { text: "error: scheduled tasks are kept by the desktop app, so " + name + " works only in a local chat on this computer; nothing was done", failed: true };
  const op = name === "list_scheduled_tasks" ? "list" : name === "create_scheduled_task" ? "create" : "update";
  if (op === "create" && schedTaskMode(args && args.mode) === null) return { text: "error: " + SCHED_MODE_WHY + " Nothing was changed.", failed: true };
  let r = null;
  try { r = await sched(op, schedTaskArgs(name, args)); } catch { r = null; }
  if (!r || typeof r !== "object") return { text: "Not done: the desktop app did not answer.", failed: true };
  if (r.error || r.ok === false) return { text: "error: " + String(r.error || r.why || "not done").slice(0, 500) + (op === "list" ? "" : " Nothing was changed."), failed: true };
  return { text: String(r.text || "ok").slice(0, 20_000) + (op === "create" ? "\nIt shows on the Schedule page (sidebar, Schedule)." : ""), failed: false };
}
