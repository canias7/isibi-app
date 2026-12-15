// SUMMARIES OF A CHAT'S CONVERSATION, ON THE WORKER (owner, 2026-11-07, items 3 and 9; like Claude
// Code's auto-compact, /compact and Rewind's "Summarize from here" / "Summarize up to here"). Coder's own
// model writes them (container/coder-compact.mjs); the Grok key stays here. What Coder reads
// (messages.json) gets the summary; what the chat shows (events.json) keeps everything, with a note
// where the summary stands in.

import { coderSend, coderModel } from "../container/coder-model.mjs";
import { summaryRequest, summaryMessage, turnCut, filesTouched } from "../container/coder-compact.mjs";

/** A saved conversation past this size has its older jobs summarized before the next job (it was cut at 400 KB). Gloopy's. */
export const COMPACT_HISTORY_AT = 300 * 1024;
/**
 * A CODER CHAT'S, A LAST RESORT ONLY (2026-11-14, the owner: "yes copy claude code"): Coder's machine summarizes the chat by
 * Claude Code's auto-compact before its first request (some 2 MB of text at most, then), and its pictures are kept apart
 * (coder-live.mjs), so this only catches a chat far past that: 6 MB, which the Worker's 128 MB reads, summarizes and saves
 * (test/worker-memory.test.mjs).
 */
export const CODER_COMPACT_SAFETY = 6 * 1024 * 1024;

/** One summary by Coder's model. Answers its text, or "" when it could not be made. `gloopy`: Gloopy's (its copy as before). */
export async function summarize(env, messages, focus = "", { fetchFn = fetch, gloopy = false } = {}) {
  if (!Array.isArray(messages) || !messages.length) return "";
  try {
    const r = await coderSend(env, { fetchFn })({ model: coderModel(env), ...summaryRequest(messages, focus, { gloopy }), webSearch: false });
    return String((r && r.message && r.message.content) || "").trim();
  } catch { return ""; }
}

/**
 * THE CHAT'S MARKS AFTER A SUMMARY (each owner message's place in events and messages, for Rewind).
 * messages [from, to) became one message; `evAt`: where the note was put in the events (or -1).
 * Marks inside the summarized part go (their messages are no longer separate); later ones move up.
 */
export function marksAfter(marks, { from, to, evAt = -1 }) {
  const out = [];
  for (const m of Array.isArray(marks) ? marks : []) {
    if (m.msg >= from && m.msg < to) continue;
    out.push({ ...m, msg: m.msg >= to ? m.msg - (to - from) + 1 : m.msg, ev: evAt >= 0 && m.ev >= evAt ? m.ev + 1 : m.ev });
  }
  return out;
}

/**
 * BEFORE A JOB: a conversation past COMPACT_HISTORY_AT has its older jobs summarized (the newest three
 * of the owner's messages stay whole), like Claude Code's auto-compact. Answers { messages, from, to }
 * (to = 0: nothing was summarized; the old cut then still applies when saving). `gloopy`: a Gloopy chat's, in its words as before.
 */
export async function compactHistory(messages, summarizeFn, { at = COMPACT_HISTORY_AT, gloopy = false, size = NaN } = {}) {
  // (`size`: the saved chat's length as stored, when known, so it is not made again here.)
  if (!Array.isArray(messages) || (Number.isFinite(size) ? size : JSON.stringify(messages).length) <= at) return { messages, from: 0, to: 0 };
  const c = turnCut(messages, 3);
  if (c <= 0) return { messages, from: 0, to: 0 };
  const text = await summarizeFn(messages.slice(0, c), "");
  if (!text) return { messages, from: 0, to: 0 };
  return { messages: [summaryMessage(text, "the earlier jobs of this chat, summarized to make room", filesTouched(messages.slice(0, c)), messages.slice(0, c), { gloopy }), ...messages.slice(c).map(({ tokens, ...m }) => m)], from: 0, to: c };
}

/**
 * /btw, CLAUDE CODE'S SIDE QUESTION (round 6 of the live checks, 2026-11-21; its docs: "Claude answers a side question from
 * what's already in the conversation"; "The question and answer never enter the conversation history"; "No tool access";
 * "Single response"; "A later side question also sees your earlier side questions: Claude Code replays the newest 20
 * exchanges"; "Available while Claude is working ... doesn't interrupt the main turn"). The request: the chat's conversation
 * as plain text (newest part, BTW_CONTEXT_MAX characters), the newest BTW_KEEP earlier side questions, then this one; no tools.
 */
export const BTW_KEEP = 20, BTW_CONTEXT_MAX = 200_000, BTW_QUESTION_MAX = 2000;
// (WHAT IT ANSWERS FROM, live fix 2026-12-15: "/btw what is the capital of France?" got "Not in the conversation.", as this line
// said "answer only from the conversation". The reference's side question answers with what it already knows: its docs say
// "/btw sees your full conversation ... but has no tools" and "Use /btw to ask about what Claude already knows from this
// session"; its own instruction to the model says it has no tools, gets no follow-up turn, must never promise to look
// something up, and is to "simply answer the question with the information you have". So: the conversation, and its own
// general knowledge for anything not about the session; "I don't know" only when it doesn't.)
export const BTW_SYSTEM = "You are Coder, answering a side question from the owner. You are a separate, lightweight helper for this one question: the main work goes on without you and is not interrupted, so never talk about being interrupted. You can see the conversation so far below: the owner's messages, your replies, and the tool results gathered so far. You have no tools: you cannot read files, run commands, search or take any action now, and there is no follow-up turn. Answer directly, in one reply, short and plain, with the information you have: the conversation, and your own general knowledge for anything that is not about this session. Never say you will look, check or try something. If you don't know the answer, say so.";
const flat = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && typeof p.text === "string" ? p.text : p && p.type === "image_url" ? "(a picture)" : "")).join("\n") : "");
export function btwRequest(messages, earlier, question) {
  const lines = [];
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || typeof m !== "object") continue;
    const calls = Array.isArray(m.tool_calls) ? m.tool_calls.map((c) => "[tool call " + String((c.function && c.function.name) || "") + " " + String((c.function && c.function.arguments) || "").slice(0, 2000) + "]").join("\n") : "";
    const text = flat(m.content);
    if (m.role === "tool") lines.push("TOOL RESULT:\n" + text.slice(0, 4000));
    else if (m.role === "user" || m.role === "assistant") lines.push((m.role === "user" ? "OWNER:\n" : "CODER:\n") + text + (calls ? "\n" + calls : ""));
  }
  let convo = lines.join("\n\n");
  if (convo.length > BTW_CONTEXT_MAX) convo = "…(earlier part left out)\n" + convo.slice(-BTW_CONTEXT_MAX);
  const msgs = [{ role: "system", content: BTW_SYSTEM }, { role: "user", content: "THE CONVERSATION SO FAR:\n<<<\n" + (convo || "(nothing yet)") + "\n>>>" }, { role: "assistant", content: "Understood. Ask your side question." }];
  for (const x of (Array.isArray(earlier) ? earlier : []).slice(-BTW_KEEP)) if (x && typeof x.q === "string" && typeof x.a === "string") msgs.push({ role: "user", content: "/btw " + x.q }, { role: "assistant", content: x.a });
  msgs.push({ role: "user", content: "/btw " + String(question || "").slice(0, BTW_QUESTION_MAX) });
  return { messages: msgs };
}
/**
 * /btw ABOUT A HELPER (2026-12-15; the reference: "With a subagent's transcript open, Claude answers /btw from that transcript
 * instead of the main conversation, so you can ask what the subagent did. A later /btw from that transcript sees only the side
 * questions you asked from it"). The page sends the transcript it shows (the helper's task, its steps and its report); it is
 * put to the model as the helper's conversation, in the same request shape. → { messages }.
 */
export const BTW_HELPER_SYSTEM = "You are Coder, answering a side question about what one of your helper agents did in the current session. You can see the helper's transcript below: its task, the steps it took and its report. You have no tools: you cannot read files, run commands, search or take any action now, and there is no follow-up turn. Answer directly, in one reply, short and plain, with the information you have: the transcript, and your own general knowledge for anything that is not about it. Never say you will look, check or try something. If you don't know the answer, say so.";
export function btwHelperMessages(helper) {
  const h = helper && typeof helper === "object" ? helper : {};
  const steps = (Array.isArray(h.steps) ? h.steps : []).slice(-200).map((x) => "- " + String((x && x.tool) || "step").slice(0, 60) + (x && x.arg ? " " + String(x.arg).slice(0, 300) : "") + (x && x.refused ? " (refused: " + String(x.refused).slice(0, 300) + ")" : ""));
  return [
    { role: "user", content: "HELPER: " + String(h.name || "a helper").slice(0, 120) + "\n\nITS TASK:\n" + String(h.prompt || "(not known)").slice(0, 20_000) },
    { role: "assistant", content: "STEPS IT TOOK:\n" + (steps.length ? steps.join("\n") : "(none recorded)") + "\n\nITS REPORT:\n" + (String(h.report || "").trim() ? String(h.report).slice(0, 20_000) : "(no report yet: it may still be running)") },
  ];
}
export function btwHelperRequest(helper, earlier, question) {
  const r = btwRequest(btwHelperMessages(helper), earlier, question);
  return { messages: [{ role: "system", content: BTW_HELPER_SYSTEM }, ...r.messages.slice(1).map((m, i) => (i === 0 ? { ...m, content: m.content.replace(/^THE CONVERSATION SO FAR:/, "THE HELPER'S TRANSCRIPT:") } : m))] };
}
/** The side question's answer by Coder's model, with no tools; "" when it could not be made. `helper`: answered from that helper's transcript. */
export async function sideAnswer(env, messages, earlier, question, { fetchFn = fetch, helper = null } = {}) {
  try {
    const r = await coderSend(env, { fetchFn })({ model: coderModel(env), ...(helper ? btwHelperRequest(helper, earlier, question) : btwRequest(messages, earlier, question)), webSearch: false });
    return String((r && r.message && r.message.content) || "").trim();
  } catch { return ""; }
}
