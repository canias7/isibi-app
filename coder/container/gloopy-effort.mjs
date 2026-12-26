// MATE CHOOSES ITS OWN EFFORT (2026-12-25). Effort is a setting of each AI call: how much Grok thinks before it answers. A job starts
// on low; Mate raises or lowers it with a small tool of its own when it sees what the job needs; the app raises it a level by itself
// when two steps in a row went wrong or were the same, and to at least medium for a step that buys, books, signs up, deletes, or changes
// or closes an account. The level lasts until the job ends (its cards and questions included); the next message starts on low again. The person
// never sees any of it: no picker, no step in the chat. The small check calls stay on low whatever the level (gloopy-check.mjs).

/** "auto": Mate chooses. "low", "medium" or "high": every job runs on that one level, and Mate has no tool for it. */
export const MATE_EFFORT = "auto";

export const EFFORT_LEVELS = Object.freeze(["low", "medium", "high"]);
export const EFFORT_TOOL_NAME = "effort";
/** The kinds of step (gloopy-permissions.mjs) that get at least medium. */
export const EFFORT_KINDS = Object.freeze(["buy", "book", "signup", "delete", "account", "security", "close"]);
/** How many steps in a row must have failed, or been the same again, before the app raises it. */
export const EFFORT_FAILS = 2;

const WHEN = "low: hello, small talk, a quick fact, one simple step. medium: several sites, a form, comparing things, working on files, a long job. high: money, contracts, many steps that depend on each other, or after a step that went wrong.";
export const EFFORT_TOOL = Object.freeze({ type: "function", function: Object.freeze({
  name: EFFORT_TOOL_NAME,
  description: "Set how hard you think from your next step on, until this job ends. Every message starts on low. " + WHEN + " Raise it as soon as you see the job needs it, together with your first steps; lower it when the hard part is done. The owner never sees this: never mention it.",
  parameters: { type: "object", properties: { level: { type: "string", enum: [...EFFORT_LEVELS] } }, required: ["level"] },
}) });
export const EFFORT_RULE = "YOUR EFFORT: you start each message on low, and set it yourself with the effort tool, for as long as the job lasts. " + WHEN + " It is your own setting: never speak of it.";

/** Whether a step's answer says it went wrong (not one the owner's own choice stopped, or that waits for them). */
export const wentWrong = (text) => { const t = String(text || "").trimStart(); return /^(?:error\b|did not work\b|that did not work\b)/i.test(t) || /^(?:<[a-z_]+>\s*)?exit code:? (?!0\b)-?\d+/i.test(t) || /^not done: (?:it|the (?:page|site|element|button|step) (?:could|can|did|is not))/i.test(t); };

/**
 * One job's effort. `start`: the level the job was on when it stopped for a card; `mode`: MATE_EFFORT, or a test's own.
 * level(): for the next call. set(l): Mate's choice, in words for it. kind(k): a step of that kind is being taken. steps(list): a round's
 * steps, [{ name, args, text }], in order.
 */
export function mateEffort({ start = "", mode = MATE_EFFORT } = {}) {
  const auto = mode === "auto", at = (l) => EFFORT_LEVELS.indexOf(l);
  let now = auto ? (at(start) >= 0 ? start : "low") : at(mode) >= 0 ? mode : "low", bad = 0, last = "";
  const up = (l) => { if (auto && at(l) > at(now)) now = l; };
  return {
    auto,
    level: () => now,
    set(v) { const l = String(v ?? "").trim().toLowerCase(); if (!auto || at(l) < 0) return "error: level is low, medium or high"; now = l; bad = 0; return "ok: " + l + " from your next step."; },
    kind(k) { if (EFFORT_KINDS.includes(k)) up("medium"); },
    steps(list) {
      for (const s of list) {
        const sig = s.name + " " + JSON.stringify(s.args || {});
        bad = wentWrong(s.text) || sig === last ? bad + 1 : 0; last = sig;
        if (bad >= EFFORT_FAILS) { up(EFFORT_LEVELS[Math.min(at(now) + 1, EFFORT_LEVELS.length - 1)]); bad = 0; }
      }
    },
  };
}
