// WHAT THE VOICE KNOWS AND SAYS ABOUT THE CHATS (owner, 2026-12-17: memory, context, and which chats it reads or talks about).
//   - STATUS BOARD, put in front of the voice on every connection, in this order (like the reference app's agents view):
//     1) Needs you (an approval, a plan or a question): always first; 2) just finished or failed, not yet told; 3) working,
//     with how long; 4) done earlier: only when asked.
//   - WHICH CHAT: "this chat" is the one open in the app's window; a name is matched on the chats' titles, and when two match
//     the voice asks which. Chats are only ever read as short summaries (read_chat2), never whole histories, unless the person
//     asks for the whole answer.
//   - WHAT IT SAYS UNASKED: only "needs you", "finished" and "failed", never progress; several at once in one sentence.
//   - CONTEXT: while connected the session holds the talk; each new connection gets a short summary and the last few exchanges;
//     a long talk has its older part squeezed into a summary (like Coder's compact), so it never overflows. No model call:
//     the squeezing is done here, by cutting.
//   - PAST TALKS: when a talk ends, a short summary is kept on this computer, so a later one can recall it ("how did that
//     sign-in fix go?").
"use strict";

const L = require("./voice-logic");

/** A chat's state as the board sorts it: "needs" | "fresh" (finished or failed, not told) | "working" | "done". */
function groupOf(c) {
  if (c.status === "waiting") return "needs";
  if (c.status === "working") return "working";
  if ((c.status === "idle" || c.status === "failed") && c.unseen) return "fresh";
  return "done";
}
const ORDER = { needs: 0, fresh: 1, working: 2, done: 3 };
function ago(ms) { const m = Math.max(0, Math.round(ms / 60000)); return m < 1 ? "under a minute" : m === 1 ? "1 minute" : m < 60 ? m + " minutes" : Math.round(m / 60) + (Math.round(m / 60) === 1 ? " hour" : " hours"); }
/**
 * The chats in the board's order. `chats`: [{ chat, title, status: "waiting"|"working"|"idle"|"failed", since, endedAt,
 * unseen, card? }]. Done-earlier ones only with `withDone`.
 */
function statusBoard(chats, { now = Date.now(), withDone = false } = {}) {
  const rows = (Array.isArray(chats) ? chats : []).filter((c) => c && c.chat).map((c) => ({ ...c, group: groupOf(c) }));
  return rows.filter((r) => withDone || r.group !== "done").sort((a, b) => ORDER[a.group] - ORDER[b.group] || (a.group === "working" ? (a.since || 0) - (b.since || 0) : (b.endedAt || b.since || 0) - (a.endedAt || a.since || 0)))
    .map((r) => ({ chat: r.chat, title: String(r.title || "Untitled chat"), group: r.group, ...(r.group === "working" && r.since ? { working: ago(now - r.since) } : {}), ...(r.status === "failed" ? { failed: true } : {}), ...(r.card ? { card: r.card } : {}), ...(r.open ? { open: true } : {}) }));
}
/** The board as lines for the voice's instructions. */
function boardText(chats, opts) {
  const b = statusBoard(chats, opts);
  if (!b.length) return "No chats are running or waiting.";
  const line = (r) => "- " + r.title + " [" + r.chat + "]" + (r.open ? " (open in the window: \"this chat\")" : "") + ": " +
    (r.group === "needs" ? "NEEDS YOU" + (r.card && r.card.kind === "plan" ? " (plan ready)" : r.card && r.card.what ? " (" + String(r.card.what).slice(0, 100) + ")" : "")
      : r.group === "fresh" ? (r.failed ? "just failed" : "just finished")
      : r.group === "working" ? "working for " + (r.working || "a moment") : r.failed ? "failed earlier" : "done earlier");
  return b.map(line).join("\n");
}

// (Names in any language, an accent said or not: only the letters a to z were kept, so "Отчёт" matched nothing. 2026-12-26.)
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g, "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const THIS = /^(this|this one|this chat|the open chat|the current chat|current|current chat|here|the one open|open chat)$/;
/**
 * Which chat the person means. `q`: an id, "this chat", or a name as said. → { chat, title } | { ambiguous: [titles] } |
 * { none: true } | { noOpen: true }. Words matched: all the words said are in the title, or the title is in what was said.
 */
function matchChat(chats, q, openChat = "") {
  const list = (Array.isArray(chats) ? chats : []).filter((c) => c && c.chat);
  const raw = String(q || "").trim(), n = norm(raw);
  if (!n) return { none: true };
  if (THIS.test(n)) { const o = list.find((c) => c.chat === openChat) || (openChat ? { chat: openChat, title: "" } : null); return o ? { chat: o.chat, title: o.title || "" } : { noOpen: true }; }
  const byId = list.find((c) => c.chat === raw);
  if (byId) return { chat: byId.chat, title: byId.title || "" };
  const exact = list.filter((c) => norm(c.title) === n.replace(/^(the )?/, "").replace(/ chat$/, "") || norm(c.title) === n);
  if (exact.length === 1) return { chat: exact[0].chat, title: exact[0].title || "" };
  const words = n.replace(/\b(the|a|an|chat|one)\b/g, " ").split(" ").filter(Boolean);
  const pool = exact.length > 1 ? exact : list.filter((c) => { const t = norm(c.title); return (words.length && words.every((w) => t.split(" ").some((x) => x.startsWith(w)))) || (t && n.includes(t)); });
  if (pool.length === 1) return { chat: pool[0].chat, title: pool[0].title || "" };
  if (pool.length > 1) return { ambiguous: pool.slice(0, 6).map((c) => String(c.title || c.chat)) };
  return { none: true };
}

/** Several pieces of news in one sentence, the ones that need the person first. */
function bundleReports(lines) {
  const xs = (Array.isArray(lines) ? lines : []).filter((x) => x && x.text);
  if (!xs.length) return "";
  const rank = { needs: 0, failed: 1, finished: 2 };
  const parts = xs.slice().sort((a, b) => (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3)).map((x) => String(x.text).replace(/[.\s]+$/, ""));
  if (parts.length === 1) return parts[0] + ".";
  return parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] + ".";
}

/**
 * The talk kept short for a new connection: the older part squeezed into a few cut lines (the summary), and the last
 * `keep` exchanges as they were. → { summary, recent }.
 */
function compactHistory(history, { keep = 8, max = 900 } = {}) {
  const h = L.cleanHistory(history).filter((x) => x.who !== "tool" || x.text.length < 300);
  const recent = h.slice(-keep), older = h.slice(0, -keep);
  const squeezed = older.filter((x) => x.who !== "tool").map((x) => (x.who === "ai" ? "You said: " : "They said: ") + x.text.replace(/\s+/g, " ").slice(0, 90));
  let summary = "";
  for (let i = squeezed.length - 1; i >= 0; i--) { if (summary.length + squeezed[i].length + 1 > max) break; summary = squeezed[i] + (summary ? "\n" + summary : ""); }
  if (older.length && squeezed.length && !summary) summary = squeezed[squeezed.length - 1].slice(0, max);
  return { summary: older.length ? "(Earlier, in short)\n" + summary : "", recent: L.summarize(recent, 1500) };
}

/** A finished talk's short summary, kept for later talks. null when nothing was said. */
function pastSummary(history, now = Date.now()) {
  const h = L.cleanHistory(history).filter((x) => x.who === "person" || x.who === "ai");
  if (!h.length) return null;
  const asked = h.filter((x) => x.who === "person").map((x) => x.text.replace(/\s+/g, " ").slice(0, 120)).slice(-4);
  const said = h.filter((x) => x.who === "ai").map((x) => x.text.replace(/\s+/g, " ").slice(0, 120)).slice(-2);
  return { at: now, text: ("Asked: " + (asked.join(" / ") || "nothing") + ". Answered: " + (said.join(" / ") || "nothing") + ".").slice(0, 600) };
}
/** The past talks for the instructions, newest first, at most `n`. */
function pastText(list, n = 5) {
  return (Array.isArray(list) ? list : []).filter((x) => x && x.text).slice(-n).reverse().map((x) => "- " + new Date(x.at || 0).toISOString().slice(0, 16).replace("T", " ") + ": " + x.text).join("\n");
}

module.exports = { statusBoard, boardText, groupOf, matchChat, bundleReports, compactHistory, pastSummary, pastText, ago };
