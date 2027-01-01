// LOCAL SCHEDULED TASKS (2026-12-02; Claude Code's desktop-scheduled-tasks.md, for tasks that run on this computer).
//
// A local task "runs on your machine with direct access to your files and tools, but only fires while the app is open and your
// computer is awake". This file keeps the tasks and decides when each runs; the page starts each run as a NEW local chat in
// the task's folder, with the task's permission mode and model (main.js hands it the run; preload.js `scheduled`).
//   - Kept: the list in the app's data folder (scheduled-tasks.json); each task's prompt in its own SKILL.md, at
//     ~/.coder/scheduled-tasks/<task-name>/SKILL.md (Coder's name for ~/.claude/scheduled-tasks/), YAML frontmatter `name` and
//     `description`, the prompt as the body. "Changes take effect on the next run"; schedule, folder and enabled state are not
//     in that file. Delete keeps the folder ("To remove that folder, delete it yourself").
//   - Schedules: Hourly, Daily, Weekdays, Weekly, Manual (Run now only) and Custom (a cron "evaluated in your local time";
//     numbers only, "Sunday is 0, not 7"; the form "rejects an expression that runs more often than once per hour"), and a
//     one-time run ("disables itself after it fires").
//   - "Desktop checks the schedule every minute while the app is open"; "each task gets a small delay of a few minutes after the
//     scheduled time ... The delay is deterministic: the same task always starts at the same offset" (jitterMs).
//   - Missed runs: "When the app starts or your computer wakes, Desktop checks whether each task missed any runs in the last
//     seven days. If it did, Desktop starts exactly one catch-up run for the most recently missed time and discards anything
//     older" and "shows a notification when a catch-up run starts".
//   - History: every run and every skipped one, with why: "your computer was asleep, the previous run was still in progress,
//     or other scheduled tasks were already running".
//   - (2026-12-15, the owner's approved list:) a task's Worktree switch ("give each run its own isolated Git worktree"; only when
//     its folder is a Git repository), its "Always allowed" list (the approvals its runs saved, each revocable), and the tasks a
//     chat makes, lists, edits, pauses and resumes itself ("Ask Claude: list, create, edit, and pause tasks"): fromChat.
"use strict";

const fs = require("node:fs");
const { writeWhole } = require("./keep-file.js");
const path = require("node:path");
const crypto = require("node:crypto");
const { putAside } = require("./account-data.js");

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const KINDS = ["hourly", "daily", "weekdays", "weekly", "manual", "custom", "once", "github"];
// GITHUB-EVENT TASKS, FROM BEFORE 2026-12-24: `{ kind: "github", repo, events }`. GitHub's events start cloud tasks now, so none is made
// here and none starts by itself; the ones made before are kept, listed, and run with Run now (the page offers each in the cloud).
const GH_GONE = "Tasks on this computer can't start on a GitHub event. Make it a cloud task on the Schedule page.";
const MODES = ["default", "acceptEdits", "plan", "auto", "bypassPermissions"];
// (The effort a task's runs use, as a chat has it under its box: kept with the task and handed to the page with each run. 2026-12-04.)
const EFFORTS = ["low", "medium", "high", "xhigh"];
const CATCH_UP_DAYS = 7;
const JITTER_MAX_MS = 5 * MIN;
/** At most this many scheduled runs at once ("other scheduled tasks were already running"): Coder's own 3 chats a person. */
const MAX_RUNNING = 3;
/** A run the page never said ended is taken as ended after this long. */
const RUN_STALE_MS = 6 * HOUR;
const HISTORY_KEEP = 200;
/** A run the page took but never made a chat for is given up after this long (its page was loaded again, or never answered). */
const RUN_NOCHAT_MS = 15 * MIN;
/** A last-run time further ahead of the clock than this was written while the computer's clock was wrong. */
const CLOCK_BACK_MS = DAY;
/** How far ahead a cron's next run is looked for: past the longest gap there is between two 29 Februaries (8 years). */
const NEXT_LIMIT_MS = 3000 * DAY;
const NEEDS_WHY = "Needs your answer";
// "WHEN IT NEEDS MY OK" (owner, 2026-12-19; Claude Code's dontAsk mode and permissions.denyInsteadOfPrompting): "stop" (the
// default, and every task saved before) waits for you, and a run nobody answers stops as "Needs your answer"; "skip" refuses
// such a step at once, tells Coder so, and the run goes on. The steps it skipped are kept with the run in History.
const ON_ASK = ["stop", "skip"];
// (WHICH CONNECTORS A TASK'S RUNS MAY USE, and WHETHER AND WHEN THEY NOTIFY, 2026-12-27: `connectors`, a list of "account:<name>" and
// "local:<name>", or null for all of them, which every task saved before has; `notifyOn` true or false with `notify`, the person's own
// words for when, or null for a task that never said it: its runs notify as they always did.)
const CONNECTORS_MAX = 100, NOTIFY_MAX = 300;
const connectorsOf = (v) => (Array.isArray(v) ? [...new Set(v.map(String).filter((x) => /^(local|account):[^\u0000-\u001f]{1,200}$/.test(x)))].slice(0, CONNECTORS_MAX) : null);
/** A task's name as it was typed, to show; its own name, the folder's on disk, for one without. */
const titleOf = (t) => (t && typeof t.title === "string" && t.title.trim()) || String((t && t.name) || "");
const notifyOf = (t) => (t && typeof t.notifyOn === "boolean" ? { notifyOn: t.notifyOn, notify: String(t.notify || "") } : { notifyOn: null, notify: "" });
const onAskOf = (t) => (t && t.onAsk === "skip" ? "skip" : "stop");
const SKIPPED_KEEP = 50, SKIPPED_LEN = 300;
/** What a run says it skipped: one line each, not empty, at most SKIPPED_KEEP. */
function cleanSkipped(list) { return Array.isArray(list) ? [...new Set(list.map((x) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, SKIPPED_LEN) : "")).filter(Boolean))].slice(0, SKIPPED_KEEP) : []; }
/** How long after the whole minute the check runs: a timer may fire a moment early, and a check just before the minute would miss it. */
const TICK_PAD_MS = 25;
/** A task's saved approvals ("Always allowed"): at most this many, each a permission rule of at most RULE_MAX characters. */
const ALLOWED_MAX = 100, RULE_MAX = 500;
/** Whether `folder` is a Git repository (its .git folder, or the .git file of a worktree): the Worktree switch needs one. */
function isGitFolder(folder, exists = fs.existsSync) { return typeof folder === "string" && !!folder && exists(path.join(folder, ".git")); }
/** A rule as a run's card saved it, checked: one line, not empty, not too long. "" when it isn't one. */
function cleanRule(r) { const x = typeof r === "string" ? r.trim() : ""; return x && x.length <= RULE_MAX && !/[\r\n\u0000]/.test(x) ? x : ""; }
const SKIP_WHY = { asleep: "Your computer was asleep or the app was closed", busy: "The previous run was still in progress", full: "Other scheduled tasks were already running", page: "The app's window was not ready to start it" };
// (WHY A RUN COULD NOT GO, 2026-12-22: said in the History in place of an empty chat or a run counted as done.)
const FAIL_WHY = {
  folder: (f) => "Its folder can't be used: " + f + " is gone, was moved, or is no longer trusted. Press Edit and choose the folder again.",
  prompt: (f) => "Its instructions are missing: " + f + " is gone or empty. Press Edit and write them again.",
  closed: "The app was closed before this run finished",
  reload: "The app's window was loaded again before this run could start",
  lost: "The app's window never started this run",
};

/** "Desktop converts it to lowercase kebab-case and uses it as the task's folder name on disk". */
function kebab(name) {
  return String(name || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

// ── CRON, IN LOCAL TIME ────────────────────────────────────────────────────────────────────────────────────────────────
function field(s, lo, hi) {
  const out = new Set();
  for (const part of String(s).split(",")) {
    const m = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    let a = lo, b = hi;
    if (m[1] !== "*") { const r = m[1].split("-").map(Number); a = r[0]; b = r.length > 1 ? r[1] : (m[2] ? hi : r[0]); }
    const step = m[2] ? Number(m[2]) : 1;
    if (!(a >= lo && b <= hi && a <= b && step >= 1)) return null;
    for (let i = a; i <= b; i += step) out.add(i);
  }
  return out;
}
/** A five-field cron (numbers, ranges, lists, steps; no names; day of week 0-6) -> its sets, or null. */
function parseCron(expr) {
  const f = String(expr || "").trim().split(/\s+/);
  if (f.length !== 5) return null;
  const c = { min: field(f[0], 0, 59), hour: field(f[1], 0, 23), dom: field(f[2], 1, 31), mon: field(f[3], 1, 12), dow: field(f[4], 0, 6) };
  // (A day field that names every day, "*", "*/1" or "1-31", limits nothing.)
  return c.min && c.hour && c.dom && c.mon && c.dow ? { ...c, domAll: c.dom.size === 31, dowAll: c.dow.size === 7 } : null;
}
const dayOk = (c, d) => c.mon.has(d.getMonth() + 1) && (c.domAll || c.dowAll ? c.dom.has(d.getDate()) && c.dow.has(d.getDay()) : c.dom.has(d.getDate()) || c.dow.has(d.getDay()));
/**
 * A cron time's instant in local time. One the clock skips when daylight saving starts (2:30 on the spring-forward day in New
 * York) runs once at the first minute after the jump, as standard cron does and as a chat's own timers do
 * (container/coder-schedule.mjs cronInstant, public/coder.js lcAt): finding SC8, 2026-12-21. Before, that day was skipped.
 */
function localAt(y, mo, d, h, mi) {
  const t = new Date(y, mo, d, h, mi).getTime(), x = new Date(t);
  if (x.getHours() === h && x.getMinutes() === mi && x.getDate() === d) return t;
  const want = Date.UTC(y, mo, d, h, mi), wall = (ms) => { const q = new Date(ms); return Date.UTC(q.getFullYear(), q.getMonth(), q.getDate(), q.getHours(), q.getMinutes()); };
  let lo = Math.floor(t / MIN) * MIN - 4 * HOUR, hi = lo + 8 * HOUR;
  if (wall(lo) > want || wall(hi) <= want) return t;
  while (hi - lo > MIN) { const mid = lo + Math.floor((hi - lo) / 2 / MIN) * MIN; if (wall(mid) > want) hi = mid; else lo = mid; }
  return hi;
}
/** The first time after `after` (ms) the cron matches, in local time; null within `limit`. */
function nextCron(expr, after, limit = NEXT_LIMIT_MS) {
  const c = typeof expr === "string" ? parseCron(expr) : expr;
  if (!c) return null;
  const end = after + limit, s = new Date(after);
  const hours = [...c.hour].sort((a, b) => a - b), mins = [...c.min].sort((a, b) => a - b);
  // (Day by day in wall-clock time, each matching hour and minute in order: the first instant after `after`.)
  for (let i = 0; ; i++) {
    const day = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i);
    if (day.getTime() > end) return null;
    if (!dayOk(c, day)) continue;
    const y = day.getFullYear(), mo = day.getMonth(), d = day.getDate();
    for (const h of hours) {
      if (i === 0 && h < s.getHours() - 2) continue;
      for (const mi of mins) { const t = localAt(y, mo, d, h, mi); if (t > after) return t <= end ? t : null; }
    }
  }
}
/** Every time the cron matched in (from, to], oldest first (at most `max`). */
function cronTimes(expr, from, to, max = 20000) {
  const out = [];
  let t = from;
  while (out.length < max) { const n = nextCron(expr, t, to - t); if (n === null || n > to) break; out.push(n); t = n; }
  return out;
}
/** Whether a cron runs more often than once an hour (the forms refuse it). */
function tooOften(expr, from = Date.now()) {
  const c = parseCron(expr), ts = cronTimes(expr, from, from + 8 * DAY, 400), d = ts.map((t) => new Date(t));
  // (By the clock's own hours: the hour left out as daylight saving starts brings two runs closer once, and is no reason to refuse.)
  const own = (x) => c.hour.has(x.getHours()) && c.min.has(x.getMinutes());
  for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] < HOUR && own(d[i]) && own(d[i - 1]) && d[i].getTimezoneOffset() === d[i - 1].getTimezoneOffset()) return true;
  return false;
}
/** A schedule's cron: Hourly at its minute, Daily, Weekdays (Monday to Friday) and Weekly at its local time and day. */
function cronOf(s) {
  if (!s || typeof s !== "object") return "";
  const [h, m] = /^\d{1,2}:\d{2}$/.test(String(s.time || "")) ? String(s.time).split(":").map(Number) : [9, 0];
  if (s.kind === "hourly") return (Number.isInteger(s.minute) ? s.minute : 0) + " * * * *";
  if (s.kind === "daily") return m + " " + h + " * * *";
  if (s.kind === "weekdays") return m + " " + h + " * * 1-5";
  if (s.kind === "weekly") return m + " " + h + " * * " + (Number.isInteger(s.day) ? s.day : 1);
  if (s.kind === "custom") return String(s.cron || "").trim();
  return "";
}
/** The task's fixed delay: from its name, so "the same task always starts at the same offset". */
function jitterMs(name) { return crypto.createHash("sha256").update(String(name)).digest().readUInt32BE(0) % JITTER_MAX_MS; }

/** A schedule as given by the page, checked. `{ schedule }` or `{ error }`. `fromForm`: the once-an-hour limit applies. */
function checkSchedule(s, { fromForm = true, now = Date.now() } = {}) {
  if (!s || typeof s !== "object" || !KINDS.includes(s.kind)) return { error: "Choose how often it runs." };
  const out = { kind: s.kind };
  if (["daily", "weekdays", "weekly"].includes(s.kind)) { if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(s.time || ""))) return { error: "Choose a time." }; out.time = String(s.time).padStart(5, "0"); }
  if (s.kind === "weekly") { const d = Number(s.day); if (!(Number.isInteger(d) && d >= 0 && d <= 6)) return { error: "Choose a day." }; out.day = d; }
  if (s.kind === "hourly") out.minute = Number.isInteger(Number(s.minute)) && Number(s.minute) >= 0 && Number(s.minute) <= 59 ? Number(s.minute) : 0;
  if (s.kind === "custom") {
    const cron = String(s.cron || "").trim();
    if (/[a-z]/i.test(cron)) return { error: "Write days of the week and months as numbers." };
    if (!parseCron(cron)) return { error: /(^|\s)(\S+\s+){4}\S*7/.test(cron) ? "Sunday is 0, not 7." : "That is not a cron expression (five fields, such as 0 9 * * *)." };
    if (fromForm && tooOften(cron, now)) return { error: "A task can run at most once an hour." };
    if (nextCron(cron, now) === null) return { error: "That date never comes, so the task would never run." };
    out.cron = cron;
  }
  if (s.kind === "once") { const at = Number(s.at); if (!(at > now)) return { error: "Choose a time in the future." }; out.at = at; }
  if (s.kind === "github") return { error: GH_GONE };
  return { schedule: out };
}

// ── A CHAT'S OWN TOOLS (2026-12-15) ──────────────────────────────────────────────────────────────────────────────────────
const TASK_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
/**
 * What a chat's create_scheduled_task or update_scheduled_task asks, as the page's own create and edit take it. A task's
 * schedule from the chat: `cronExpression` (five fields, local time, no once-an-hour limit) or `fireAt` (one run at a future
 * time, ISO 8601), neither for a Manual task (Run now only). → { create } | { name, edit, enabled } | { error }.
 */
function fromChatArgs(op, a, { folder = "", now = Date.now() } = {}) {
  const name = kebab(a.taskId);
  if (!name || !TASK_ID.test(name)) return { error: "Give taskId: the task's name in lowercase-kebab-case, like daily-code-review." };
  const has = (k) => a[k] !== undefined && a[k] !== null;
  if (has("cronExpression") && String(a.cronExpression).trim() && has("fireAt") && String(a.fireAt).trim()) return { error: "Give cronExpression or fireAt, not both." };
  let schedule = null;
  if (has("fireAt") && String(a.fireAt).trim()) {
    const at = Date.parse(String(a.fireAt));
    if (!Number.isFinite(at)) return { error: "fireAt is not a time: write it as ISO 8601, like 2026-12-16T15:00:00 (the owner's local time) or with its offset." };
    // (A day alone would be read as midnight UTC, the evening before in America; and 31 February as 3 March. 2026-12-26.)
    const day = /^(\d{4})-(\d\d)-(\d\d)(.*)$/.exec(String(a.fireAt).trim());
    if (day && !day[4]) return { error: "fireAt needs the time of day too, like " + day[0] + "T09:00:00." };
    if (day && new Date(Date.UTC(+day[1], +day[2] - 1, +day[3])).getUTCDate() !== +day[3]) return { error: "fireAt: there is no such day: " + day.slice(1, 4).join("-") + "." };
    if (!(at > now)) return { error: "fireAt must be in the future." };
    schedule = { kind: "once", at };
  } else if (has("cronExpression")) {
    const cron = String(a.cronExpression).trim();
    schedule = cron ? { kind: "custom", cron } : { kind: "manual" };
  }
  const text = (k, max) => (has(k) ? String(a[k]).slice(0, max) : undefined);
  if (has("worktree") && typeof a.worktree !== "boolean") return { error: "worktree is true or false." };
  if (op === "create") {
    // (A TASK'S MODE FROM THE CHAT, the owner 2026-12-15: manual, plan or auto, never Bypass; none is Manual, as before. The same
    // names as container/coder-schedtasks.mjs schedTaskMode.)
    const mk = has("mode") && String(a.mode).trim() ? String(a.mode).trim().toLowerCase() : "manual";
    const modes = { manual: "default", default: "default", plan: "plan", auto: "auto" };
    const mode = Object.hasOwn(modes, mk) ? modes[mk] : "";
    if (!mode) return { error: "mode is manual, plan or auto (a scheduled task never runs in Bypass permissions)." };
    const prompt = text("prompt", 20001);
    if (!prompt || !prompt.trim()) return { error: "Give prompt: what Coder should do when the task runs." };
    return { create: { name, prompt, description: text("description", 300) || "", folder: String(a.folder || folder || ""), schedule: schedule || { kind: "manual" }, mode, byCoder: true, byChat: true, ...(a.worktree === true ? { worktree: true } : {}) } };
  }
  if (op !== "update") return { error: "Unknown scheduled task step." };
  if (has("enabled") && typeof a.enabled !== "boolean") return { error: "enabled is true (active) or false (paused)." };
  const edit = {};
  if (has("prompt")) { if (!String(a.prompt).trim()) return { error: "prompt can't be empty." }; edit.prompt = text("prompt", 20001); }
  if (has("description")) edit.description = text("description", 300);
  if (schedule) edit.schedule = schedule;
  if (has("folder") && String(a.folder)) edit.folder = String(a.folder);
  if (typeof a.worktree === "boolean") edit.worktree = a.worktree;
  const any = Object.keys(edit).length > 0;
  if (!any && typeof a.enabled !== "boolean") return { error: "Nothing to change: give prompt, description, cronExpression, fireAt, folder, worktree or enabled." };
  return { name, edit: any ? edit : null, ...(typeof a.enabled === "boolean" ? { enabled: a.enabled } : {}) };
}
const hm = (s) => String((s && s.time) || "09:00");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** A schedule in words, for the chat. */
function whenWords(s, at) {
  if (!s) return "";
  if (s.kind === "hourly") return "every hour at :" + String(s.minute || 0).padStart(2, "0");
  if (s.kind === "daily") return "every day at " + hm(s);
  if (s.kind === "weekdays") return "weekdays at " + hm(s);
  if (s.kind === "weekly") return "every " + DAYS[s.day] + " at " + hm(s);
  if (s.kind === "manual") return "manual (runs only when the owner clicks Run now)";
  if (s.kind === "custom") return "cron " + s.cron + " (local time)";
  if (s.kind === "once") return "once at " + at(s.at);
  if (s.kind === "github") return "on GitHub events (" + (s.events || []).join(", ") + ") in " + s.repo;
  return s.kind;
}
/** The tasks as a chat reads them: one line each, with how it runs, its state and next run. */
// (`mate`: a Mate's own tasks: what each one does, whole or cut where it says so, in place of a folder of Coder's.)
function chatListText(list, mate = false) {
  const does = (p) => { const l = String(p || "").replace(/\s+/g, " ").trim(); return l.length > 2000 ? l.slice(0, 2000) + "… (" + l.length + " characters in all)" : l; };
  const at = (ms) => { const d = new Date(ms); const p2 = (n) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + " local time"; };
  if (!list.length) return "No scheduled tasks on this computer yet.";
  return list.map((t) => "- " + t.name + ": " + (t.description || "").replace(/\s+/g, " ").slice(0, 160) + " · " + whenWords(t.schedule, at) + " · " + (t.enabled ? "active" : t.completed ? "done (it ran once)" : "paused") + (t.enabled && t.nextRunAt ? " · next run " + at(t.nextRunAt) : "") + (t.running ? " · running now" : "") + (mate ? "" : " · folder " + t.folder) + (t.worktree ? " · each run in its own worktree" : "") + (t.history && t.history[0] ? " · last run " + at(t.history[0].scheduledFor || t.history[0].at) + " (" + t.history[0].status + (mate && t.history[0].why ? ": " + t.history[0].why : "") + ")" : "") + (mate ? " · prompt: " + does(t.prompt) : "")).join("\n");
}

// ── SKILL.md ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const yq = (s) => JSON.stringify(String(s || "").replace(/\s+/g, " ").trim());
function skillText({ name, description, prompt }) { return "---\nname: " + yq(name) + "\ndescription: " + yq(description) + "\n---\n\n" + String(prompt || "").trim() + "\n"; }
function readSkill(text) {
  const t = String(text || "").replace(/^\uFEFF/, "");
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(t);
  if (!m) return { name: "", description: "", prompt: t.trim() };
  const get = (k) => { const l = m[1].split(/\r?\n/).find((x) => x.startsWith(k + ":")); if (!l) return ""; const v = l.slice(k.length + 1).trim(); try { return v.startsWith('"') ? JSON.parse(v) : v.replace(/^'|'$/g, ""); } catch { return v; } };
  return { name: get("name"), description: get("description"), prompt: m[2].trim() };
}

/**
 * THE SCHEDULER. `dataFile`: the task list; `home`: where ~/.coder/scheduled-tasks/ is; `deliver(run)`: hands a run to the page
 * (true when the page took it); `notify(title, body)`: a catch-up run's notification; `isTrusted(folder)`.
 */
function makeScheduled({ dataFile, home, deliver = () => false, notify = () => {}, isTrusted = () => true, now = () => Date.now(), isGit = isGitFolder, changed = () => {}, held = () => "" }) {
  const tasksDir = path.join(home, ".coder", "scheduled-tasks");
  let tasks = [];
  // "ALWAYS ALLOW" BY FOLDER (the owner, 2026-12-15, as the reference app keeps it): a run's saved approvals belong to its
  // FOLDER, and every scheduled task working there shares them. `allowedBy`: folder → rules. A task's own list from before
  // (t.allowed) moves into its folder's list when the file is read.
  // (No prototype: a folder is any text.)
  let allowedBy = Object.create(null);
  let movedOld = false;
  // THE LIST IS NEVER LOST TO ONE BAD WRITE (2026-12-22): a file cut short (the power went, the disk was full) read as "no
  // tasks", and the next check, a minute later, wrote that over it. A damaged list is now put aside as
  // scheduled-tasks.json.damaged and said once; one that can't be read just now (`unread`) is not written over; and each save
  // goes to a file of its own first. An entry that is not a whole task no longer stops every other one.
  let unread = false, written = "";
  const okTask = (t) => {
    if (!t || typeof t !== "object" || typeof t.name !== "string" || kebab(t.name) !== t.name || !t.name) return false;
    const s = t.schedule;
    if (!s || typeof s !== "object" || !KINDS.includes(s.kind) || (s.kind === "once" && !Number.isFinite(s.at))) { t.schedule = { kind: "manual" }; t.enabled = false; }
    t.history = Array.isArray(t.history) ? t.history.filter((h) => h && typeof h === "object") : [];
    if (t.dir !== undefined && (typeof t.dir !== "string" || !t.dir || kebab(t.dir) !== t.dir)) delete t.dir;
    // (A run still open when the app closed was cut off there: its program ended with the app.)
    for (const h of t.history) if (h.open === true) { delete h.open; if (h.status === "starting" || h.status === "started") { h.status = "failed"; h.why = FAIL_WHY.closed; } }
    return true;
  };
  const load = () => {
    unread = false;
    let text = "";
    try { text = fs.readFileSync(dataFile, "utf8"); } catch (e) { unread = !!(e && e.code && e.code !== "ENOENT"); return; }
    try {
      const j = JSON.parse(text.replace(/^\uFEFF/, ""));
      if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("not the list");
      const names = new Set();
      tasks = (Array.isArray(j.tasks) ? j.tasks : []).filter((t) => okTask(t) && !names.has(t.name) && names.add(t.name));
      if (j.allowedBy && typeof j.allowedBy === "object" && !Array.isArray(j.allowedBy)) for (const [k, v] of Object.entries(j.allowedBy)) if (Array.isArray(v)) allowedBy[k] = v.filter((x) => typeof x === "string" && cleanRule(x) === x).slice(0, ALLOWED_MAX);
    } catch {
      tasks = []; allowedBy = Object.create(null);
      if (!text.trim()) return;
      try { fs.renameSync(dataFile, dataFile + ".damaged"); } catch { unread = true; return; }
      try { notify("Your scheduled tasks could not be read", "The list was damaged, so it starts empty. The old one is kept at " + dataFile + ".damaged, and each task's instructions in " + tasksDir + "."); } catch { /* no notification */ }
    }
  };
  load();
  for (const t of tasks) {
    if (!Array.isArray(t.allowed)) continue;
    const k = String(t.folder || ""), list = Array.isArray(allowedBy[k]) ? allowedBy[k] : [];
    for (const r of t.allowed.map(cleanRule)) if (r && !list.includes(r) && list.length < ALLOWED_MAX) list.push(r);
    if (k) allowedBy[k] = list;
    delete t.allowed; movedOld = true;
  }
  const allowedOf = (t) => (t && Array.isArray(allowedBy[String(t.folder || "")]) ? allowedBy[String(t.folder || "")] : []);
  const running = new Map(); // name -> { id, chat, at }
  const waiting = new Set(); // (the tasks whose time came while others ran)
  let timer = null;
  const save = () => {
    if (unread) return;
    const text = JSON.stringify({ tasks, allowedBy }, null, 1);
    if (text === written) return;
    try { writeWhole(dataFile, text); written = text; } catch { /* kept in memory */ }
  };
  if (movedOld) save();
  // (ANOTHER ACCOUNT'S TASK OF THE SAME NAME ON THIS COMPUTER, 2026-12-31: somebody else's, or the same person's in their team (account-data.js puts its
  // list aside). The words' folder is named after the task, so the second one's took the first one's place: it gets a folder of its own, `dir`.)
  const dirOf = (t) => t.dir || t.name;
  const others = () => { const out = new Set(); for (const text of putAside(path.dirname(dataFile), path.basename(dataFile))) try { for (const t of JSON.parse(text).tasks) if (t && typeof t.name === "string") out.add(dirOf(t)); } catch { /* damaged: nothing to go by */ } return out; };
  const ownDir = (t) => { const o = others(), used = (n) => o.has(n) || tasks.some((x) => x !== t && dirOf(x) === n); let n = dirOf(t); for (let i = 2; used(n); i++) n = t.name + "-" + i; if (n === t.name) delete t.dir; else t.dir = n; return t; };
  const skillFile = (t) => path.join(tasksDir, dirOf(t), "SKILL.md");
  const writeSkill = (t, prompt) => { fs.mkdirSync(path.join(tasksDir, dirOf(t)), { recursive: true }); fs.writeFileSync(skillFile(t), skillText({ name: t.name, description: t.description, prompt })); };
  const promptOf = (t) => { try { return readSkill(fs.readFileSync(skillFile(t), "utf8")).prompt; } catch { return ""; } };
  const find = (name) => tasks.find((t) => t.name === String(name || ""));
  const log = (t, e) => { t.history = [{ at: now(), ...e }, ...(t.history || [])].slice(0, HISTORY_KEEP); };
  /** The run is over: out of the running ones, its History row closed with what `change` says of it. */
  const close = (name, r, change) => { running.delete(name); const t = find(name), h = t && (t.history || []).find((x) => x.id === r.id); if (h) { delete h.open; if (change) change(h); save(); } return true; };
  const fail = (why) => (h) => { h.status = "failed"; h.why = String(why || "").slice(0, 300); };
  const isRunning = (name) => {
    const r = running.get(name);
    if (!r) return false;
    if (r.at > now()) r.at = now(); // (the clock was put back meanwhile)
    if (!r.chat && now() - r.at > RUN_NOCHAT_MS) { close(name, r, fail(FAIL_WHY.lost)); return false; }
    if (now() - r.at > RUN_STALE_MS) { close(name, r); return false; }
    return true;
  };
  const next = (t, from = now()) => {
    if (!t.enabled || held(t)) return null;
    if (t.schedule.kind === "once") return t.fired ? null : t.schedule.at + jitterMs(t.name);
    const cron = cronOf(t.schedule);
    if (!cron) return null;
    const n = nextCron(cron, Math.max(from - jitterMs(t.name), t.lastFor || 0));
    return n === null ? null : n + jitterMs(t.name);
  };
  // (`completed`: a one-time task that already ran, hidden from the page's list until "Include completed" is ticked. 2026-12-15.)
  const view = (t) => ({ name: t.name, title: titleOf(t), description: t.description, prompt: promptOf(t), folder: t.folder, schedule: t.schedule, cron: cronOf(t.schedule), mode: t.mode, model: t.model, effort: t.effort || "", enabled: t.enabled, createdAt: t.createdAt, nextRunAt: next(t), running: isRunning(t.name), onAsk: onAskOf(t), connectors: connectorsOf(t.connectors), ...notifyOf(t), history: t.history || [], jitterMs: jitterMs(t.name), file: skillFile(t), ended: t.ended || "", worktree: t.worktree === true, git: isGit(t.folder), allowed: allowedOf(t).slice(), allowedFolder: t.folder, completed: !!(t.schedule && t.schedule.kind === "once" && t.fired && !t.enabled), ...(t.byChat ? { byChat: true } : {}), ...(t.gloopy ? { gloopy: t.gloopy } : {}), ...(held(t) ? { held: held(t) } : {}) });
  // (`held`: why a task starts nothing for now, though it is on; it stays as it was. 2026-12-28.)
  // (A GLOOPY'S JOB, 2026-12-24: `gloopy`, the chat of the Gloopy whose it is. Its runs are messages in that conversation, not new chats.)
  const gloopyOf = (o) => (o && typeof o.gloopy === "string" && /^local-[\w-]{1,80}$/.test(o.gloopy) ? o.gloopy : "");

  function fields(o, old = null) {
    const description = String((o && o.description) || (old && old.description) || "").trim().slice(0, 300);
    const prompt = String((o && o.prompt) || "").trim();
    if (!prompt) return { error: "Write the instructions." };
    if (prompt.length > 20000) return { error: "The instructions are too long: " + prompt.length.toLocaleString("en-US") + " characters, and 20,000 is the most." };
    const folder = String((o && o.folder) || "");
    if (!folder) return { error: "Choose a folder." };
    if (!isTrusted(folder)) return { error: "Trust the folder first." };
    // (A one-time task's own time, given back unchanged, is not asked to be in the future: its other settings can still change.)
    const same = !!old && old.schedule.kind === "once" && !!o && !!o.schedule && o.schedule.kind === "once" && Number(o.schedule.at) === old.schedule.at;
    // (A task from before that started on a GitHub event keeps that as its record: its words can still be changed.)
    const wasGh = !!old && old.schedule.kind === "github" && !!o && !!o.schedule && o.schedule.kind === "github";
    // (Nor are times given back unchanged asked to be an hour apart: one made in a chat may run more often. 2026-12-31.)
    const asWas = !!old && old.schedule.kind === "custom" && !!o && !!o.schedule && o.schedule.kind === "custom" && String(o.schedule.cron || "").trim() === old.schedule.cron;
    const sc = same || wasGh || asWas ? { schedule: old.schedule } : checkSchedule(o && o.schedule, { fromForm: !(o && o.byCoder === true), now: now() });
    if (sc.error) return sc;
    const mode = MODES.includes(o && o.mode) ? o.mode : "default";
    const model = typeof (o && o.model) === "string" ? o.model.slice(0, 100) : "";
    // (An edit that names no effort keeps the task's own.)
    const effort = EFFORTS.includes(o && o.effort) ? o.effort : (o && o.effort === "") || !old ? "" : old.effort || "";
    // (THE WORKTREE SWITCH, 2026-12-15: "available when the task's folder is a Git repository". An edit that doesn't name it
    // keeps the task's own; a folder that is no repository turns it off.)
    const wantWt = typeof (o && o.worktree) === "boolean" ? o.worktree : !!(old && old.worktree === true);
    if (wantWt && typeof (o && o.worktree) === "boolean" && !isGit(folder)) return { error: "Worktree needs a folder that is a Git repository." };
    const worktree = wantWt && isGit(folder);
    // (An edit that doesn't name it keeps the task's own; a new task, or one saved before, is "stop".)
    const onAsk = ON_ASK.includes(o && o.onAsk) ? o.onAsk : onAskOf(old);
    // (Not said: the task's own go on, so an edit from a chat, or from a page that doesn't know them, changes neither.)
    const has = (k) => o && o[k] !== undefined;
    const title = String((has("title") ? o.title : old && old.title) || "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (has("connectors") && o.connectors !== null && !Array.isArray(o.connectors)) return { error: "connectors is a list, or null for all of them." };
    if (Array.isArray(o && o.connectors) && o.connectors.length > CONNECTORS_MAX) return { error: "Choose at most " + CONNECTORS_MAX + " connectors." };
    const connectors = connectorsOf(has("connectors") ? o.connectors : old && old.connectors);
    const tell = notifyOf(old); if (has("notifyOn")) { tell.notifyOn = o.notifyOn !== false; } if (has("notify")) { tell.notify = String(o.notify || "").replace(/\s+/g, " ").trim(); if (tell.notifyOn === null) tell.notifyOn = true; }
    if (tell.notify.length > NOTIFY_MAX) return { error: "“Notify me” can be " + NOTIFY_MAX + " characters, and it has " + tell.notify.length + "." };
    return { title, connectors, tell, description: description || prompt.replace(/\s+/g, " ").slice(0, 120), prompt, folder, schedule: sc.schedule, mode, model, effort, worktree, onAsk };
  }

  const titled = (o) => String((o && (o.title || o.name)) || "").replace(/\s+/g, " ").trim().slice(0, 60);
  /** The new task's own name (its folder's). In letters that name can't have (Japanese, Russian), it is "task" or what is left, with a number while
   *  that is taken; the name as typed is its title. It was refused as having no name (2026-12-30). */
  const nameFor = (o) => {
    const typed = String((o && o.name) || "").trim(), name = kebab(typed);
    if (!/[\p{L}\p{N}]/u.test(typed.normalize("NFKD").replace(/[\u0300-\u036fa-z0-9]/gi, ""))) return name;
    const title = titled(o), same = tasks.find((t) => titleOf(t) === title); if (same) return same.name;
    const base = (name || "task").slice(0, 55); let n = base; for (let i = 2; find(n); i++) n = base + "-" + i;
    return n;
  };
  const api = {
    tasksDir,
    list: () => tasks.map(view),
    get: (name) => { const t = find(name); return t ? view(t) : null; },
    create(o) {
      if (unread) load();
      if (unread) return { error: "Your scheduled tasks could not be read just now. Close the app, open it again and retry." };
      const name = nameFor(o);
      if (!name) return { error: "Give the task a name." };
      if (find(name)) return { error: "A task named " + (kebab(o.name) || String(o.name).trim()) + " already exists. Names must be unique." };
      const f = fields({ ...o, title: o.title || (kebab(o.name) === name ? "" : titled(o)) });
      if (f.error) return f;
      const t = { name, ...(f.title && f.title !== name ? { title: f.title } : {}), description: f.description, folder: f.folder, schedule: f.schedule, mode: f.mode, model: f.model, effort: f.effort, enabled: true, createdAt: now(), lastFor: now(), history: [], ...(f.worktree ? { worktree: true } : {}), ...(f.onAsk === "skip" ? { onAsk: "skip" } : {}), ...(f.connectors ? { connectors: f.connectors } : {}), ...(f.tell.notifyOn === null ? {} : f.tell), ...(o && o.byChat === true ? { byChat: true } : {}), ...(gloopyOf(o) ? { gloopy: gloopyOf(o) } : {}) };
      try { writeSkill(ownDir(t), f.prompt); } catch (e) { return { error: "The task's file could not be written: " + String((e && e.message) || e).slice(0, 120) }; }
      tasks.push(t); save(); changed();
      return { ok: true, task: view(t) };
    },
    edit(name, o) {
      const t = find(name);
      if (!t) return { error: "No such task." };
      const f = fields({ ...o, prompt: o && typeof o.prompt === "string" ? o.prompt : promptOf(t) }, t);
      if (f.error) return f;
      const moved = JSON.stringify(f.schedule) !== JSON.stringify(t.schedule);
      try { writeSkill({ ...ownDir(t), description: f.description }, f.prompt); } catch (e) { return { error: "The task's file could not be written: " + String((e && e.message) || e).slice(0, 120) }; }
      Object.assign(t, { description: f.description, folder: f.folder, schedule: f.schedule, mode: f.mode, model: f.model, effort: f.effort, worktree: f.worktree });
      if (f.onAsk === "skip") t.onAsk = "skip"; else delete t.onAsk;
      if (f.title && f.title !== t.name) t.title = f.title; else delete t.title;
      if (f.connectors) t.connectors = f.connectors; else delete t.connectors;
      if (f.tell.notifyOn !== null) Object.assign(t, f.tell);
      if (gloopyOf(o)) t.gloopy = gloopyOf(o);
      if (moved) { t.lastFor = now(); t.fired = false; t.ended = ""; if (t.schedule.kind === "once") t.enabled = true; }
      save(); changed();
      return { ok: true, task: view(t) };
    },
    /** Active or Paused. Resuming starts counting from now: what was missed while paused is not caught up. */
    // (A one-time task whose time is over has nothing left to run: it said "Active" with "No next run". 2026-12-22.)
    setEnabled(name, on) { const t = find(name); if (!t) return { error: "No such task." }; if (on === true && !t.enabled && t.schedule.kind === "once" && (t.fired || t.schedule.at <= now())) return { error: "Its time has passed. Press Edit and give it a new time." }; if (on === true && !t.enabled) t.lastFor = now(); t.enabled = on === true; save(); changed(); return { ok: true, task: view(t) }; },
    /**
     * "ALWAYS ALLOWED" (2026-12-15; the reference app: "select 'always allow' for each one. Future runs skip most of those
     * prompts. You can review and revoke these approvals from the task's detail page"): a rule a run's card saved is kept with
     * its task (not the folder), handed to each later run, and listed on the task's page with Remove.
     */
    // (Kept by the task's FOLDER since 2026-12-15: every task working there shares the list, and its page shows it.)
    allow(name, rule) {
      const t = find(name), r = cleanRule(rule);
      if (!t) return { error: "No such task." };
      if (!r) return { error: "That is not a rule." };
      const k = String(t.folder || ""), list = allowedOf(t);
      if (!list.includes(r)) { if (list.length >= ALLOWED_MAX) return { error: "This folder has " + ALLOWED_MAX + " saved approvals already. Remove some first." }; allowedBy[k] = [...list, r]; save(); changed(); }
      return { ok: true, task: view(t) };
    },
    revoke(name, rule) {
      const t = find(name);
      if (!t) return { error: "No such task." };
      const list = allowedOf(t);
      if (!list.includes(String(rule || ""))) return { error: "That approval is not saved for this folder." };
      allowedBy[String(t.folder || "")] = list.filter((x) => x !== String(rule)); save(); changed();
      return { ok: true, task: view(t) };
    },
    /**
     * A LOCAL CHAT'S OWN TOOLS FOR THESE TASKS (2026-12-15; the reference app: "You can also create a task by describing what
     * you want in any local Desktop session", "Ask Claude: list, create, edit, and pause tasks", and "Claude isn't held to the
     * once-per-hour limit and can set a single run at a future time"): list_scheduled_tasks, create_scheduled_task and
     * update_scheduled_task, from the chat's runner through local.js. `folder`: the chat's own folder, a new task's unless it
     * names another trusted one. No delete: the page's Delete only. → { ok, text, task? } | { error }.
     */
    // (GLOOPY'S CHATS, 2026-12-24: `only`, a chat with Gloopy, whose tasks are the ones of its own folder and stay there; `gloopy(folder)`, so
    // a chat of Coder's neither puts a task in Gloopy's folder nor changes one there.)
    fromChat({ op = "", folder = "", args = {}, only = false, gloopy = () => false, chat = "" } = {}) {
      // (Each Gloopy sees its own jobs. One made before they had an owner is anybody's, and the first to change it takes it.)
      const own = only ? gloopyOf({ gloopy: chat }) : "", mine = (t) => (gloopy(t.folder) === true) === only && (!only || !t.gloopy || t.gloopy === own);
      if (op === "list") return { ok: true, text: chatListText(tasks.filter(mine).map(view), only) };
      const asked = args && typeof args === "object" ? { ...args } : {};
      if (only) { delete asked.folder; delete asked.worktree; asked.mode = "auto"; }
      const a = fromChatArgs(op, asked, { folder, now: now() });
      if (a.error) return { error: a.error };
      if (!only && gloopy(String((a.create || a.edit || {}).folder || "")) === true) return { error: "That folder is Mate's: ask Mate for a task there." };
      if (op === "create") {
        if (own && find(a.create.name) && !mine(find(a.create.name))) return { error: "Another Mate has a task named " + a.create.name + ". Choose another taskId." };
        const r = api.create({ ...a.create, ...(own ? { gloopy: own } : {}) });
        return r.error ? { error: r.error } : { ok: true, task: r.task, text: "Created the scheduled task " + r.task.name + ". " + chatListText([r.task], only).replace(/^- /, "") };
      }
      const t = find(a.name);
      if (!t || !mine(t)) return { error: "No scheduled task is named " + a.name + ". list_scheduled_tasks shows them." };
      // (What the chat doesn't name stays as it is: the mode, model and effort the page set too. A once-run's time is kept as
      // it was, past or not, unless the chat gives a new one.)
      if (a.edit) { const r = api.edit(t.name, { description: t.description, folder: t.folder, schedule: t.schedule, mode: t.mode, model: t.model, effort: t.effort || "", ...a.edit, byCoder: true, ...(own ? { gloopy: own } : {}) }); if (r.error) return { error: r.error }; }
      if (typeof a.enabled === "boolean") { const r = api.setEnabled(t.name, a.enabled); if (r.error) return { error: r.error.replace("Press Edit and give it", "Give it") }; }
      const v = view(t);
      return { ok: true, task: v, text: "Updated the scheduled task " + v.name + ". " + chatListText([v], only).replace(/^- /, "") };
    },
    /** Whether a folder is a Git repository, for the form's Worktree switch (a trusted folder only). */
    isGit: (folder) => isTrusted(String(folder || "")) && isGit(String(folder || "")),
    /** Delete: off the list; its SKILL.md folder stays on disk. -> the chats it made, for the page to archive. */
    remove(name) { const t = find(name); if (!t) return { error: "No such task." }; tasks = tasks.filter((x) => x !== t); running.delete(t.name); save(); changed(); return { ok: true, chats: (t.history || []).map((h) => h.chat).filter(Boolean), folder: path.join(tasksDir, dirOf(t)) }; },
    runNow(name) { const t = find(name); if (!t) return { error: "No such task." }; return start(t, { via: "run" }); },
    /** The runs going on now, for the question before quitting: [{ chat: "" while the page starts it, at }]. */
    runningNow: () => [...running.keys()].filter(isRunning).map((n) => ({ chat: running.get(n).chat, at: running.get(n).at })),
    /** The page started a run's chat, or could not. */
    started(id, chat) { for (const [name, r] of running) if (r.id === id) { r.chat = String(chat || ""); const t = find(name); const h = t && (t.history || []).find((x) => x.id === id); if (h) { h.chat = r.chat; h.status = "started"; save(); } return true; } return false; },
    // (`id`: the run's, or its chat's: a run whose turn broke off is told by its chat. 2026-12-22.)
    // (By the run's own id it never began: told, as one the app itself could not start; a turn that broke off is told by its chat. 2027-01-01.)
    failed(id, why) {
      for (const [name, r] of running) if (r.id === id || (r.chat && r.chat === id)) {
        const t = find(name), l = (t && t.history) || [], i = l.findIndex((x) => x.id === r.id);
        close(name, r, fail(why));
        if (r.id === id && i >= 0) notRun(t, l[i].why, l[i].via, l[i + 1]);
        return true;
      }
      return false;
    },
    /**
     * THE RUN WAITED ON AN ANSWER NOBODY GAVE (2026-12-04): the page stopped it. It is in the History as "Needs your answer",
     * with what it asked, and the task is free for its next run (before, it counted as running for six hours).
     */
    needs(id, why) { for (const [name, r] of running) if (r.id === id || (r.chat && r.chat === id)) return close(name, r, (h) => { h.status = "needs"; h.why = NEEDS_WHY + (why ? ": " + String(why).replace(/\s+/g, " ").trim().slice(0, 200) : ""); }); return false; },
    /** The run's chat finished its turn; `skipped`: the steps a "skip" run left out because they needed your OK, kept in History; `stopped`: by the person. */
    ended(chat, skipped = [], stopped = false) {
      const list = cleanSkipped(skipped);
      for (const [name, r] of running) if (r.chat && r.chat === String(chat || "")) return close(name, r, (h) => { if (list.length) h.skippedAsks = list; if (stopped === true) h.status = "cancelled"; });
      return false;
    },
    tick,
    /**
     * THE CHECK IS ON THE MINUTE (2026-12-05, the second re-test: a task due at 12:42:35 was shown as "12:42" and started
     * at 12:43:03, since the checks ran a minute apart from whenever the app was opened). Each check is now set for the
     * next whole minute of the clock, so a run starts at the first whole minute at or after its time plus its delay,
     * which is the time the page shows. (Set again after each one, so it does not drift.)
     */
    start(everyMs = MIN) {
      // (Asked again: the page was loaded again. A run it was handed and had made no chat for went with the old page.)
      if (timer) { for (const [name, r] of [...running]) if (!r.chat) close(name, r, fail(FAIL_WHY.reload)); return; }
      tick({ wake: true });
      const again = () => { timer = setTimeout(() => { try { tick(); } catch { /* the next check */ } if (timer) again(); }, everyMs - (now() % everyMs) + TICK_PAD_MS); if (timer.unref) timer.unref(); };
      again();
    },
    stop() { if (timer) clearTimeout(timer); timer = null; },
    /** The computer woke: missed runs are looked for, as at the start. */
    woke: () => tick({ wake: true }),
  };

  /** A run that could not start, and nobody was there to see it: told once, until the reason is another. `before`: its entry in the history before this one. */
  function notRun(t, why, via, before) {
    if (via === "run" || (before && before.status === "failed" && before.why === why)) return;
    try { notify("A scheduled task could not run", "“" + titleOf(t) + "”: " + why); } catch { /* no notification */ }
  }

  function start(t, { via, scheduledFor = now(), catchUp = false }) {
    if (held(t)) return { error: held(t) };
    if (isRunning(t.name)) { log(t, { status: "skipped", why: SKIP_WHY.busy, scheduledFor, via }); save(); return { skipped: SKIP_WHY.busy }; }
    // (One of a Mate's at a time: they are messages in its one conversation, so the next waits for the one before.)
    const going = [...running.keys()].filter(isRunning), taken = !!t.gloopy && going.some((n) => (find(n) || {}).gloopy === t.gloopy);
    if (going.length >= MAX_RUNNING || taken) { log(t, { status: "skipped", why: SKIP_WHY.full, scheduledFor, via }); save(); return { skipped: SKIP_WHY.full }; }
    // CHECKED BEFORE IT STARTS (2026-12-22): with the folder deleted, moved or no longer trusted, each run made an empty chat
    // and said only that it could not be started; with its instructions file gone, a chat was sent nothing.
    const prompt0 = promptOf(t), bad = !isTrusted(t.folder) ? FAIL_WHY.folder(t.folder) : !prompt0 ? FAIL_WHY.prompt(skillFile(t)) : "";
    if (bad) {
      const told = (t.history || [])[0];
      log(t, { status: "failed", why: bad, scheduledFor, via }); save(); notRun(t, bad, via, told);
      return { error: bad };
    }
    const id = crypto.randomBytes(8).toString("hex");
    // (Its saved approvals go with it.)
    const run = { id, name: t.name, title: titleOf(t), prompt: prompt0, folder: t.folder, mode: t.mode, model: t.model, effort: t.effort || "", onAsk: onAskOf(t), connectors: connectorsOf(t.connectors), ...notifyOf(t), catchUp, via, scheduledFor, worktree: t.worktree === true && isGit(t.folder), allowed: allowedOf(t).slice(), ...(t.gloopy ? { gloopy: t.gloopy } : {}) };
    running.set(t.name, { id, chat: "", at: now() });
    log(t, { id, status: "starting", open: true, scheduledFor, via, ...(catchUp ? { catchUp: true } : {}) });
    let took = false;
    try { took = deliver(run) !== false; } catch { took = false; }
    if (!took) { running.delete(t.name); const h = t.history[0]; delete h.open; h.status = "skipped"; h.why = SKIP_WHY.page; save(); return { skipped: SKIP_WHY.page }; }
    if (catchUp) { try { notify("Catch-up run started", "“" + titleOf(t) + "” missed its run at " + new Date(scheduledFor).toLocaleString() + " and is running now."); } catch { /* no notification */ } }
    save();
    return { ok: true, id };
  }

  /** The every-minute check. `wake`: at the start and after sleep, when a missed run is caught up (one, the latest). */
  function tick({ wake = false } = {}) {
    // (THE COMPUTER IS IN ANOTHER TIME ZONE NOW, 2026-12-31: a laptop that travelled with the app open went on with the old place's hours until the
    // app was started again. Taking this name away, though it isn't there, is what makes Node look at the computer's zone anew.)
    if (!process.env.TZ) delete process.env.TZ;
    if (unread) load();
    const n = now();
    for (const t of tasks) {
      if (!t.enabled || held(t)) continue;
      // (THE CLOCK WAS WRONG AND IS RIGHT AGAIN, 2026-12-22: a last run dated years ahead kept the task silent until then.)
      if (t.lastFor > n + CLOCK_BACK_MS) t.lastFor = n;
      const j = jitterMs(t.name);
      if (t.schedule.kind === "once") {
        const due = t.schedule.at + j;
        if (t.fired || n < due) continue;
        const before = { lastFor: t.lastFor };
        t.fired = true; t.enabled = false; t.ended = "ran once"; t.lastFor = t.schedule.at;
        if (n - due > CATCH_UP_DAYS * DAY) { log(t, { status: "skipped", why: SKIP_WHY.asleep, scheduledFor: t.schedule.at, via: "schedule" }); save(); continue; }
        const r = start(t, { via: "schedule", scheduledFor: t.schedule.at, catchUp: n - due > 2 * MIN });
        // NOT TAKEN, NOT LOST (2026-12-18): the window could not take it (on a Mac, the app open with its window closed) or
        // other tasks filled every place: it stays on and is tried at the next check, noted once in its history.
        // (Nor while its own Run now is still going: there is no next time for it. 2027-01-01.)
        if (r && r.skipped) {
          t.fired = false; t.enabled = true; t.ended = ""; t.lastFor = before.lastFor;
          const [last, prev] = t.history || [];
          if (last && prev && prev.status === "skipped" && prev.why === last.why && prev.scheduledFor === last.scheduledFor) t.history.shift();
        }
        continue;
      }
      const cron = cronOf(t.schedule);
      if (!cron) continue;
      const from = Math.max(t.lastFor || t.createdAt || n, n - CATCH_UP_DAYS * DAY);
      const due = cronTimes(cron, from, n - j);
      if (!due.length) continue;
      const latest = due[due.length - 1];
      t.lastFor = latest;
      const late = n - (latest + j) > 2 * MIN;
      // (Older missed times are discarded, each noted once in the history: "discards anything older".)
      for (const s of due.slice(0, -1).slice(-20)) if (!(t.history || []).some((x) => x.status === "skipped" && x.scheduledFor === s)) log(t, { status: "skipped", why: SKIP_WHY.asleep, scheduledFor: s, via: "schedule" });
      // (A late one found by the ordinary check, not at a start or wake, is still the one catch-up run.)
      const waited = waiting.has(t.name), r = start(t, { via: "schedule", scheduledFor: latest, catchUp: !waited && (late || (wake && due.length > 1)) });
      // IT WAITS ITS TURN (a Mate's 2026-12-26, every task 2026-12-30): with others running it was left out until its next time, a day later.
      // Tried again each minute, noted once, until it runs or its next time comes.
      if (r && r.skipped === SKIP_WHY.full) { t.lastFor = latest - 1; if (waited) t.history.shift(); waiting.add(t.name); } else waiting.delete(t.name);
      // NOR WHEN THE WINDOW COULD NOT TAKE IT (on a Mac, the app open with its window closed): as a one-time task, tried again each minute, noted once.
      if (r && r.skipped === SKIP_WHY.page) { t.lastFor = latest - 1; if (t.history.slice(1).some((x) => x.status === "skipped" && x.why === r.skipped && x.scheduledFor === latest)) t.history.shift(); }
    }
    save();
  }
  return api;
}

module.exports = { titleOf, connectorsOf, notifyOf, CONNECTORS_MAX, NOTIFY_MAX, fromChatArgs, chatListText, isGitFolder, cleanRule, ALLOWED_MAX, GH_GONE, makeScheduled, kebab, parseCron, nextCron, cronTimes, tooOften, cronOf, jitterMs, checkSchedule, skillText, readSkill, SKIP_WHY, FAIL_WHY, NEEDS_WHY, ON_ASK, onAskOf, cleanSkipped, MODES, EFFORTS, MAX_RUNNING, RUN_NOCHAT_MS, CATCH_UP_DAYS, JITTER_MAX_MS, TICK_PAD_MS };
