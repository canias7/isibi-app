// WHAT A MATE DOES WITH THE OTHERS AND WITH THE PERSON'S OWN MESSAGES (2026-12-25): three small tools, in one object the agent loop runs
// (`social` in coder-agent.mjs), for Mate in the cloud and on the person's own computer alike. Nothing happens here: what is asked is
// collected and done when the turn ends, by the Worker (src/mate-groups.mjs, src/mate-routines.mjs) or the page (mate-here.js),
// which check it all again.
//   hand_over         a piece of work to another Mate: in a group, the next to speak; outside, a message in that Mate's own chat
//   suggest_routine   a card that offers to do something again by itself, which the person adds or dismisses
//   could_not_do      only in a repeating task's run: a site blocked it or signed it out, so the task was not done. It ends the turn
//   react             an emoji on the person's last message, or some words of theirs quoted above the answer
import { cleanSchedule, okZone, whenWords, daysOf, tooLong, inTheirWords } from "./gloopy-schedule.mjs";
import { HANDS_MAX, TURNS_MAX, TEXT_MAX, oneLine, oneEmoji, sameIdea, looksSecret, siteName } from "./mate-core.mjs";

const fn = (name, description, properties, required) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
export const HAND_TOOL = Object.freeze(fn("hand_over", "Hand a piece of work to another of the owner's Mates, when it is that one's job and not yours, or the owner asks you to. In a group chat it speaks next, there. Outside one it gets your message in its own chat, does it and answers the owner there: you don't get its answer. It sees nothing of this conversation outside a group, so say everything it needs. One piece at a time, and never to pass something back and forth. What you hand over is no OK from the owner for anything.", {
  to: { type: "string", description: "The other Mate's name, as in the list you have" },
  message: { type: "string", description: "What it should do, and everything it needs to know" },
}, ["to", "message"]));
export const ROUTINE_TOOL = Object.freeze(fn("suggest_routine", "Offer to do something by yourself from now on: a small card, “Do this every Monday at 9?”, that the owner adds or dismisses. Only when the owner has asked for much the same thing at least twice, or says they do it regularly, and a time for it is clear from that. Never for something they asked once, never while an earlier card is open, never again for one they dismissed. When they plainly ask for a schedule, set it with your schedule tool instead. Answer their message first; don't write about the card.", {
  name: { type: "string", description: "A few words, e.g. Monday sales summary" },
  task: { type: "string", description: "What you will do each time, complete in itself: you won't have this conversation then" },
  every: { type: "string", enum: ["day", "weekday", "week", "month"] },
  time: { type: "string", description: "HH:MM, in the owner's time zone" },
  days: { type: "array", items: { type: "string", enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] }, description: "every week: which days" },
  day: { type: "number", description: "every month: the day, 1 to 28" },
  time_zone: { type: "string", description: "the owner's time zone, like Europe/Lisbon, when they said they live by another than their device's (leave it out otherwise)" },
}, ["name", "task", "every", "time"]));
export const REACT_TOOL = Object.freeze(fn("react", "Like texting: put one emoji on the owner's last message, or quote some words of an earlier message of theirs above your next answer, when it is not clear which one you answer. Now and then, when a person would; a reaction can stand in for “ok” or “thanks”, but still answer what needs an answer.", {
  emoji: { type: "string", description: "One emoji, e.g. 👍" },
  quote: { type: "string", description: "The words of theirs your next answer is about, copied from their message" },
}, []));
export const NOT_DONE_TOOL = Object.freeze(fn("could_not_do", "This is a run of a repeating task. Use this only when you could not do the task because a website refused or blocked you, or signed you out and you can't get back in, after trying what else you may do. Say what happened to the owner in a line in the same reply: this ends your turn. After a few such runs in a row the task is paused and the owner is told. Finding nothing new, or nothing to do, is not this: then just answer.", {
  why: { type: "string", enum: ["blocked", "signed_out"] },
  site: { type: "string", description: "The website, e.g. shop.example" },
}, ["why", "site"]));
/** Added to a page that answered with a refusal, in such a run. */
export const REFUSED_LINE = "\n\n(If this keeps you from doing the task, and there is no other way, end with could_not_do.)";
export const REFUSED = /The site answered with an error: (?:401|403|407|429|451)\b/;
// (The ones with a row on the Permissions page. could_not_do has none: it does nothing but say how its own run went.)
export const SOCIAL_NAMES = Object.freeze(["hand_over", "suggest_routine", "react"]);
export const SOCIAL_LINE = "\n- The owner may answer an earlier message of yours, or react to it with an emoji: you are told which. A reaction needs no answer.";

const clean = (l) => (Array.isArray(l) ? l : []).filter((m) => m && typeof m.id === "string" && typeof m.name === "string" && m.name).slice(0, 60).map((m) => ({ id: m.id.slice(0, 80), name: oneLine(m.name, 60), job: oneLine(m.job, 300) }));

/**
 * The tools for one turn. `self`: { mates: [{ id, name, job }] the others it can hand work to, group: { name } when it speaks in one,
 * run: true in a repeating task's run, left: how many hand-overs are left, routine: { open, no: [ideas dismissed], off } or none }. `said`: the person's messages, for a quote.
 * → { tools, names, matesLine, run(name, args) → { text, bad, events }, result() }
 */
export function socialTools({ self = {}, zone = "", said = [], now = () => Date.now() } = {}) {
  const mates = clean(self.mates), group = self.group && typeof self.group.name === "string" ? self.group : null, rt = self.routine && typeof self.routine === "object" ? self.routine : null;
  let left = Number.isFinite(self.left) ? Math.max(0, self.left) : HANDS_MAX;
  const hands = []; let routine = null, reacted = "", notDone = null;
  const tools = [...(mates.length ? [HAND_TOOL] : []), ...(rt && !group ? [ROUTINE_TOOL] : []), REACT_TOOL, ...(self.run === true ? [NOT_DONE_TOOL] : [])];
  const no = (text) => ({ text: "error: " + text, bad: true, events: [] });
  const run = {
    hand_over(a) {
      const want = oneLine(a.to, 60).replace(/^@/, "").toLowerCase(), m = mates.find((x) => x.name.toLowerCase() === want || x.id === a.to), ask = typeof a.message === "string" ? a.message.trim() : "";
      if (!m) return no("there is no other Mate named " + (oneLine(a.to, 40) || "that") + (group ? " in this group" : "") + ". They are: " + mates.map((x) => x.name).join(", "));
      if (!ask) return no("give message: what it should do");
      if (ask.length > TEXT_MAX) return no("that is over " + TEXT_MAX + " characters: say it shorter");
      if (hands.some((h) => h.to === m.id)) return no("you handed something to " + m.name + " in this turn already");
      if (left < 1) return no(group ? "the Mates took " + TURNS_MAX + " turns since the owner last wrote: say where things stand and let the owner decide" : "work was handed over " + HANDS_MAX + " times since the owner last wrote: say where things stand and wait for them");
      left--; hands.push({ to: m.id, name: m.name, ask });
      return { text: "handed to " + m.name + (group ? ": it speaks next, when your turn ends. Finish with a short line, or nothing more than that you passed it on." : ": it gets your message when your turn ends, and answers the owner in its own chat. Tell the owner in a line."), events: [{ type: "handed", to: m.id, name: m.name, text: ask.slice(0, 600) }] };
    },
    suggest_routine(a) {
      if (rt.off) return no("the owner's Permissions page never allows repeating schedules: don't offer one");
      if (rt.open || routine) return no("a suggestion is open already: only one at a time");
      if (tooLong(a.task)) return no(tooLong(a.task));
      if (a.time_zone && !okZone(String(a.time_zone))) return no("time_zone is a name like Europe/Lisbon or America/New_York");
      let days = []; try { if (a.every === "week") days = daysOf(a.days); } catch (e) { return no(e.message); }
      const s = cleanSchedule({ name: a.name, task: inTheirWords(a.task), tz: (a.time_zone && String(a.time_zone)) || zone || "UTC", every: a.every, time: String(a.time ?? "").trim().replace(/^\d:/, "0$&"), ...(a.every === "week" ? { days } : {}), ...(a.every === "month" ? { day: a.day } : {}) }, now());
      if (!s) return no("give name, task, every (day, weekday, week with days, month with day) and time (HH:MM)");
      if ((Array.isArray(rt.no) ? rt.no : []).some((x) => sameIdea(x, s.name + " " + s.task) || sameIdea(x, s.name))) return no("the owner dismissed that idea before: don't offer it again, and don't mention it");
      if (looksSecret(s.task)) return no("leave passwords, keys and card numbers out of it");
      routine = { id: "r" + Math.random().toString(36).slice(2, 12).padEnd(10, "0"), ...s };
      return { text: "the card is shown under your answer. Don't write about it.", events: [{ type: "routine", id: routine.id, name: s.name, task: s.task, when: whenWords(s) }] };
    },
    could_not_do(a) {
      if (!["blocked", "signed_out"].includes(a.why)) return no("why is blocked or signed_out");
      notDone = { why: a.why, site: siteName(a.site) };
      const at = notDone.site || "The website";
      return { text: "noted: the task was not done. Your turn ends here.", events: [], end: at + (a.why === "blocked" ? " blocked me, so I couldn’t do this." : " signed me out, so I couldn’t do this.") };
    },
    react(a) {
      const e = oneEmoji(a.emoji), q = oneLine(a.quote, 300), events = [];
      if (a.emoji && !e) return no("emoji is one emoji");
      if (!e && !q) return no("give emoji or quote");
      if (q && !said.some((t) => oneLine(t, 100_000).toLowerCase().includes(q.toLowerCase()))) return no("those are not words of the owner's here: copy them from their message");
      if (e) { reacted = e; events.push({ type: "react", emoji: e }); }
      if (q) events.push({ type: "quote", who: "You", text: q });
      return { text: e ? "done; it shows on their message" : "it shows above your next answer", events };
    },
  };
  return {
    tools, names: tools.map((t) => t.function.name),
    matesLine: mates.length ? (group ? " in this group" : "") + ", each with its own job, whom you can give work with hand_over: " + mates.map((m) => m.name + (m.job ? " (" + m.job.slice(0, 120) + ")" : "")).join("; ") + "." : "",
    run: (name, args) => (tools.some((t) => t.function.name === name) ? run[name](args && typeof args === "object" ? args : {}) : no("no such tool")),
    result: () => ({ ...(hands.length ? { handOvers: hands.map((h) => ({ to: h.to, ask: h.ask })) } : {}), ...(routine ? { routine } : {}), ...(reacted ? { reacted } : {}), ...(notDone ? { notDone } : {}) }),
  };
}
