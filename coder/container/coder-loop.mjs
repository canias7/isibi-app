// CLAUDE CODE'S /loop IN CODER (2026-11-29; docs: code.claude.com/docs/en/scheduled-tasks.md, "Run a prompt repeatedly with
// /loop"): "Both the interval and the prompt are optional". With an interval (a leading bare token such as `5m`, or a trailing
// clause such as `every 2 hours`; units s, m, h, d), the loop runs on a fixed cron schedule made with cron_create ("Seconds
// are rounded up to the nearest minute"; "Intervals that don't map to a clean cron step, such as 7m or 90m, are rounded to
// the nearest interval that does and Claude tells you what it picked"). Without one, it is self-paced: each iteration ends
// with schedule_wakeup (a delay between one minute and one hour), or schedule_wakeup with stop: true once the task is done.
// With no prompt, it runs the project's .claude/loop.md, else ~/.claude/loop.md (each "truncated beyond 25,000 bytes"), else
// the built-in maintenance prompt. The docs describe that prompt only as three steps, not its exact words, so Coder's
// MAINTENANCE_PROMPT follows those three steps as written. Used by the Worker's slashTurn (src/coder-routes.mjs).

export const LOOP_MD_MAX_BYTES = 25000;
const MIN_STEPS = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30];
const HOUR_STEPS = [1, 2, 3, 4, 6, 8, 12];
const UNIT = { s: 1, sec: 1, secs: 1, second: 1, seconds: 1, m: 60, min: 60, mins: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, d: 86400, day: 86400, days: 86400 };

/** The built-in maintenance prompt: the docs' three steps, in their order, with their permission note. */
export const MAINTENANCE_PROMPT = "Loop maintenance pass. Work through the following, in order, and stop at the first one that has something to do:\n1. Continue any unfinished work from this conversation.\n2. Tend to the current branch's pull request: review comments, failed CI runs, merge conflicts.\n3. When nothing else is pending, run a cleanup pass such as a bug hunt or a simplification of recent changes.\nEvery push or deletion still goes through this chat's permission checks. If there is nothing to do, say so in one line.";

/** The default prompt of a bare /loop, read again on each iteration so edits to loop.md take effect on the next one. */
export const DEFAULT_LOOP_PROMPT = "Run this loop's default prompt. If .coder/loop.md exists at the root of this chat's repository, read its first " + LOOP_MD_MAX_BYTES.toLocaleString("en-US") + " bytes (head -c " + LOOP_MD_MAX_BYTES + "; anything beyond is truncated) and do what it says, as if the owner had typed it. Otherwise, if ~/.coder/loop.md exists, do the same with it. Otherwise run the built-in maintenance prompt:\n\n" + MAINTENANCE_PROMPT;

const nearest = (list, v) => list.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) || (Math.abs(x - v) === Math.abs(b - v) && x > b) ? x : b), list[0]);

/** An interval in seconds as a clean cron step: { cron, seconds, words, rounded }. */
export function intervalCron(seconds) {
  const mins = Math.max(1, Math.ceil(Number(seconds) / 60));
  // (The next unit up is a candidate too: 50m is nearer hourly than every 30 minutes, 20h nearer daily. Tools audit 2026-11-29.)
  const mStep = mins < 60 ? nearest([...MIN_STEPS, 60], mins) : 60;
  const hStep = mStep === 60 && mins < 1440 ? nearest([...HOUR_STEPS, 24], Math.max(1, mins / 60)) : 24;
  if (mStep < 60) {
    const m = mStep;
    return { cron: m === 1 ? "* * * * *" : "*/" + m + " * * * *", seconds: m * 60, words: m === 1 ? "every minute" : "every " + m + " minutes", rounded: m * 60 !== Number(seconds) };
  }
  if (hStep < 24) {
    const h = hStep;
    return { cron: h === 1 ? "0 * * * *" : "0 */" + h + " * * *", seconds: h * 3600, words: h === 1 ? "every hour" : "every " + h + " hours", rounded: h * 3600 !== Number(seconds) };
  }
  const d = Math.min(31, Math.max(1, Math.round(mins / 1440)));
  return { cron: d === 1 ? "0 0 * * *" : "0 0 */" + d + " * *", seconds: d * 86400, words: d === 1 ? "every day" : "every " + d + " days", rounded: d * 86400 !== Number(seconds) };
}

const secondsOf = (n, u) => { const k = UNIT[String(u).toLowerCase()]; return k && Number(n) > 0 ? Number(n) * k : null; };

/** /loop's arguments: { interval: { given, cron, seconds, words, rounded } | null, prompt } (prompt "" for none). */
export function parseLoop(args) {
  let s = String(args || "").trim();
  let given = null, secs = null;
  const lead = /^(\d+)\s*(s|m|h|d)(?=\s|$)/i.exec(s);
  if (lead) { secs = secondsOf(lead[1], lead[2]); given = lead[0]; s = s.slice(lead[0].length).trim(); }
  else {
    const trail = /(?:^|\s)every\s+(?:(\d+)\s*)?(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?)\.?$/i.exec(s);
    if (trail) { secs = secondsOf(trail[1] || 1, trail[2]); if (secs) { given = trail[0].trim(); s = s.slice(0, trail.index).trim(); } }
  }
  return { interval: secs ? { given, ...intervalCron(secs) } : null, prompt: s };
}

/** The turn /loop starts: { label, text, loop: { mode, cron?, prompt } }. */
// (`local` (2026-12-07): a local chat's /loop runs through the same tools since they are a local chat's again, as Claude
// Code's /loop does; the default prompt reads loop.md from the chat's folder, and the loop lives while the desktop app is open.)
export function loopTurn(args, typed = "/loop", { local = false } = {}) {
  const { interval, prompt } = parseLoop(args);
  const task0 = prompt ? prompt.slice(0, 3000) : DEFAULT_LOOP_PROMPT;
  const task = local ? task0.split("this chat's repository").join("this chat's folder") : task0;
  const label = String(typed).trim().slice(0, 300);
  if (interval) {
    const picked = interval.rounded ? " The owner asked for “" + interval.given + "”, which does not map to a clean cron step, so it runs " + interval.words + " instead: tell the owner what you picked." : "";
    const text = "The owner started /loop on a fixed interval (" + interval.words + ")." + picked + " Call cron_create once with cron \"" + interval.cron + "\", recurring true and this prompt, word for word:\n\n<<<LOOP PROMPT\n" + task + "\n>>>\n\nThen confirm the cadence (" + interval.words + ") and the job ID in one line, and say it is stopped by asking you to cancel it (cron_delete) or ends by itself 30 days from now" + (local ? " (or when the desktop app closes)" : "") + ". Then run the prompt once now.";
    return { label, text, loop: { mode: "fixed", cron: interval.cron, prompt: task } };
  }
  const iter = "(Self-paced /loop iteration.) " + task + "\n\nAt the end of this iteration, choose when the next one runs: call schedule_wakeup with this whole prompt, word for word, as its prompt, a delaySeconds between 60 and 3600 (short while a build is finishing or a pull request is active, longer when nothing is pending), a one-sentence reason and noop. Say the chosen delay and why in your last line. If you are waiting for something a command can watch (a build, a log line, a file, a status), you may start the monitor tool instead of polling: it tells you the moment it happens and is often cheaper than waking up again and again. When the task is complete and nothing more will come, call schedule_wakeup with stop: true instead.";
  const text = "The owner started a self-paced /loop" + (prompt ? "" : " with no prompt (its default prompt)") + ". Run the first iteration now:\n\n" + iter;
  return { label, text, loop: { mode: "dynamic", prompt: iter } };
}

/**
 * (NOT USED BY THE PAGE SINCE 2026-12-07: a local chat's /loop is loopTurn with `local`, through the scheduling tools.)
 * /loop IN A LOCAL CHAT (2026-12-04; the same docs). The scheduling tools are not in a local chat (coder-agent.mjs
 * LOCAL_OFF_TOOLS), so the open app keeps the loop and sends each iteration itself, between turns, as the docs' scheduler
 * does ("A scheduled prompt fires between your turns … If Claude is busy when a task comes due, the prompt waits"):
 *   - an interval: the prompt runs now and then on that fixed schedule (seconds rounded up to a minute; an interval that is
 *     not a clean step rounded to the nearest one that is, and the owner told);
 *   - no interval: self-paced. Each iteration ends with a last line the app reads, `Next check: <N>m - <reason>` (N from 1 to
 *     60, "a delay between one minute and one hour based on what it observed") or `Loop done: <reason>` ("Claude can also end
 *     the loop on its own once the task is complete"); an iteration that ends with neither stops the loop ("A self-paced
 *     loop can also stop when an iteration ends without Claude scheduling the next one");
 *   - no prompt: the folder's .claude/loop.md, else ~/.claude/loop.md, else the built-in maintenance prompt.
 * It ends 30 days after it starts ("Recurring tasks automatically expire 30 days after creation").
 * -> { mode: "fixed" | "dynamic", seconds, words, given, rounded, shown, prompt } (prompt: what each iteration sends).
 */
export const LOOP_EXPIRY_MS = 30 * 86400 * 1000;
export const LOOP_NEXT_LINE = /^\s*(?:[*_`>]*\s*)?Next check:\s*(\d{1,4})\s*m(?:in(?:ute)?s?)?\b[^\n]*$/im;
export const LOOP_DONE_LINE = /^\s*(?:[*_`>]*\s*)?Loop done\b[^\n]*$/im;
export function localLoop(args) {
  const { interval, prompt } = parseLoop(args);
  const task = (prompt ? prompt.slice(0, 3000) : DEFAULT_LOOP_PROMPT).split("this chat's repository").join("this chat's folder");
  const shown = prompt ? prompt.slice(0, 200) : "the default prompt (loop.md, or the built-in maintenance prompt)";
  if (interval) return { mode: "fixed", seconds: interval.seconds, words: interval.words, given: interval.given, rounded: interval.rounded, shown, prompt: "(/loop iteration, " + interval.words + ".) " + task };
  return { mode: "dynamic", seconds: 0, words: "self-paced", given: null, rounded: false, shown, prompt: "(Self-paced /loop iteration.) " + task + "\n\nAt the end of this iteration, choose when the next one runs: a delay between 1 and 60 minutes (short while a build is finishing or a pull request is active, longer when nothing is pending). Make the LAST line of your answer exactly `Next check: <N>m - <one-sentence reason>`. When the task is complete and nothing more will come, make the last line `Loop done: <one-sentence reason>` instead." };
}
/** What a self-paced iteration's answer chose: { minutes } (1 to 60), { done: true }, or null (neither: the loop stops). */
export function loopNext(answer) {
  const tail = String(answer || "").trim().split(/\r?\n/).slice(-4).join("\n");
  if (LOOP_DONE_LINE.test(tail)) return { done: true };
  const m = LOOP_NEXT_LINE.exec(tail);
  return m ? { minutes: Math.min(60, Math.max(1, Number(m[1]) || 1)) } : null;
}
