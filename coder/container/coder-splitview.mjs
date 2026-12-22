// OPEN ANOTHER CHAT IN SPLIT VIEW, FROM A CHAT (the owner, 2026-12-15: "match Claude Code"; the reference app's desktop docs,
// "Ask Claude to open another session"):
//   - "From a local session, ask Claude to show another local or SSH session in split view. For example, type "Open auth-fix
//     in split view.""
//   - "You see an approval card first, except for sessions started from this one or when this session is in certain permission
//     modes": "Sessions started from this one, such as suggested tasks: usually no card appears, unless this session is in
//     Plan." "Other sessions: when this session is in Auto or Bypass permissions, Claude usually opens the session without a
//     card."
//   - Its tool is mcp__ccd_window__open_session_in (named only in the docs' deny-rule example). Coder's is open_in_split_view.
//
// HOW IT RUNS: only the page knows the owner's chats and whether split view can open (the desktop app, a window at least
// 1000 pixels wide), so the runner asks the page that follows this chat's turn. It emits a "splitview" step with an id (`sid`);
// the page answers through /answer, choice "splitview" (public/coder.js splitAskAnswer; server.mjs keeps the answer for
// deps.splitAck), as the notify tool's acknowledgement works. Two questions: "list" (the chats and whether split view can open;
// nothing changes on screen) before the permission card, so the card names the chat; then "open" once it is allowed.
// Never in a cloud chat, from GitHub or in a helper: the tool is only offered to a local chat's main conversation.
// Permissions: its own row on the Permissions page (coder-toolchoices.mjs "opensplitview"): Ask in Manual, Always allow in
// Auto. A chat started from this one opens without the row's card unless this chat is in Plan (splitSkipsCard).

export const SPLIT_TOOL_NAME = "open_in_split_view";
/** How long the runner waits for the page's answer. */
export const SPLIT_ACK_MS = 5000;
/** The id of one question to the page. */
export const SPLIT_SID = /^s[0-9a-z]{4,30}$/;
/** The narrowest window split view opens in (the page's SPLIT_MIN_W). */
export const SPLIT_MIN_W = 1000;
const LIST_MAX = 200;

export const OPEN_IN_SPLIT_VIEW_TOOL = Object.freeze({ type: "function", function: {
  name: SPLIT_TOOL_NAME,
  description: "Shows another of the owner's chats on this computer in split view, beside this chat, in the desktop app's window (for example when the owner says \"Open auth-fix in split view\"). chat: that chat's title as the sidebar shows it, or a clear part of it (case and dashes don't matter), or its id. If no chat or several chats match, nothing opens and you get the titles to choose from: pick the one the owner meant, or ask them. It changes nothing in that chat and sends it nothing; it only puts it on screen, and the owner can then work in both. It works only in the desktop app on a window at least 1000 pixels wide; otherwise you are told why and nothing opens. Use it only when the owner asks to see a chat.",
  parameters: { type: "object", properties: { chat: { type: "string", description: "The other chat's title (or a clear part of it), or its id" } }, required: ["chat"] },
} });

/** The approval card's question (the owner's words, 2026-12-15). */
export const splitAskWhat = (title) => "Open " + (String(title || "").trim() || "that chat").slice(0, 120) + " in split view?";

/**
 * Whether the Permissions row's Ask is skipped for this call: a chat started from this one, unless this chat is in Plan (the
 * reference app: "usually no card appears, unless this session is in Plan"). Auto and Bypass need no rule here: the Auto list's
 * row is Always allow unless the owner set it to Never. The owner's own written ask rules and hooks still ask.
 */
export const splitSkipsCard = ({ mode = "", fromThis = false } = {}) => fromThis === true && mode !== "plan";
/**
 * WHETHER THIS CALL ASKS ALTHOUGH AUTO WOULD NOT (O4, 2026-12-21; the reference app: "when this session is in Auto or Bypass
 * permissions, Claude usually opens the session without a card. You still see a card in some cases, such as Auto with the other
 * session in Bypass permissions"): this chat in Auto, the other in Bypass. `other`: the other chat's mode, as the page knows it.
 */
export const splitBypassAsks = ({ mode = "", other = "" } = {}) => mode === "auto" && other === "bypassPermissions";
/** Why that card asks. */
export const SPLIT_BYPASS_WHY = "The other chat is in Bypass permissions mode, so opening it in split view asks first, even in Auto.";

const norm = (s) => String(s || "").toLowerCase().replace(/[‘’“”"'`]+/g, "").replace(/[\s\-_.:/]+/g, " ").trim();
const quoted = (xs) => xs.map((x) => "“" + (x.title || "(untitled chat)") + "”").join(", ");

/**
 * The chat `q` names among `chats` ([{ id, title, from? }], this chat left out), `self` this chat ({ id, title }).
 * Its id; else one title equal to it (case, dashes and spaces don't matter); else one title containing it; else one whose title
 * has every word of it. → { chat, fromThis } | { error } (with the titles to choose from).
 */
export function matchSplitChat(chats = [], q = "", self = null) {
  const list = (Array.isArray(chats) ? chats : []).filter((x) => x && typeof x.id === "string" && x.id && (!self || x.id !== self.id));
  const raw = String(q || "").trim().replace(/^@/, "").replace(/^["\u201c](.*)["\u201d]$/, "$1").replace(/^chat:/i, "").replace(/\s*\(chat\)$/i, "").trim();
  const n = norm(raw);
  if (!n) return { error: "error: give chat (the other chat's title as the sidebar shows it, or its id)" };
  const pick = (hits) => (hits.length === 1 ? { chat: hits[0], fromThis: !!(self && hits[0].from && hits[0].from === self.id) } : null);
  const byId = list.filter((x) => x.id === raw);
  if (byId.length === 1) return pick(byId);
  const isSelf = !!self && (self.id === raw || (!!norm(self.title) && norm(self.title) === n));
  const steps = [(t) => t === n, (t) => t.includes(n), (t) => n.split(" ").every((w) => t.includes(w))];
  for (const [k, f] of steps.entries()) {
    // (This chat's own title or id, when no other chat has that exact title: said plainly, not matched to a look-alike.)
    if (k === 1 && isSelf) return { error: "error: “" + (self.title || raw) + "” is this chat. Name another chat to show beside it." };
    const hits = list.filter((x) => f(norm(x.title)));
    if (hits.length === 1) return pick(hits);
    if (hits.length > 1) return { error: "error: " + hits.length + " chats match “" + raw + "”: " + quoted(hits.slice(0, 10)) + (hits.length > 10 ? " and " + (hits.length - 10) + " more" : "") + ". Nothing was opened. Call again with the exact title of the one the owner meant, or ask the owner which one." };
  }
  return { error: "error: no chat matches “" + raw + "”. Nothing was opened." + (list.length ? " The owner's other chats on this computer: " + quoted(list.slice(0, 10)) + (list.length > 10 ? " and " + (list.length - 10) + " more" : "") + ". Call again with one of these titles, or ask the owner which chat they meant." : " The owner has no other chats on this computer.") };
}

/** What Coder is told when split view can't open, by the page's reason. */
export const SPLIT_WHY = Object.freeze({
  narrow: "Not opened: split view needs the desktop app's window to be at least " + SPLIT_MIN_W + " pixels wide, and it is narrower now. Tell the owner to widen the window and ask again, or to open it themselves (right-click the chat in the sidebar, Open in, Split view).",
  noapp: "Not opened: split view works only in Coder's desktop app on a computer, not in a web browser or the phone app.",
  nopage: "Not opened: no Coder window answered (the desktop app's window may be closed or still loading). Tell the owner; they can open it themselves (right-click the chat in the sidebar, Open in, Split view).",
  gone: "Not opened: that chat is no longer in the owner's list (it may have been archived or removed).",
  self: "Not opened: that is this chat. Name another chat to show beside it.",
  offline: "error: open_in_split_view works only in a local chat's main conversation, in the desktop app; nothing was opened.",
});
const whyText = (w) => SPLIT_WHY[w] || SPLIT_WHY.nopage;

/** The page's answer, checked and cut to size (server.mjs keeps it for deps.splitAck). */
export function splitAckValue(v) {
  const o = v && typeof v === "object" ? v : {};
  const s = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);
  const out = { ok: o.ok === true, why: Object.hasOwn(SPLIT_WHY, String(o.why || "")) ? String(o.why) : "" };
  // (Titles whole: 240 UTF-16 units, 80 emoji or 120 characters. OC3 and OC7 of 2026-12-21.)
  if (o.self && typeof o.self === "object") out.self = { id: s(o.self.id, 80), title: s(o.self.title, 240) };
  if (Array.isArray(o.chats)) out.chats = o.chats.slice(0, LIST_MAX).filter((x) => x && typeof x === "object" && x.id).map((x) => ({ id: s(x.id, 80), title: s(x.title, 240), ...(x.from ? { from: s(x.from, 80) } : {}), ...(x.mode === "bypassPermissions" ? { mode: "bypassPermissions" } : {}) }));
  if (o.title) out.title = s(o.title, 240);
  return out;
}

/**
 * One question to the page: emits the "splitview" step, then waits for its answer. → its answer, or null when no page
 * answered. `local`: a local chat's main conversation with a page to answer (else null is returned at once).
 */
export function splitAsker({ emit, ack, local = false, ms = SPLIT_ACK_MS } = {}) {
  if (!local || typeof emit !== "function" || typeof ack !== "function") return null;
  return async (op, extra = {}) => {
    const sid = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    emit({ type: "splitview", sid, op, ...extra, at: Date.now() });
    try { return await ack(sid, { ms }); } catch { return null; }
  };
}

/** Before the card: the chat asked for. → { chat: { id, title, from? }, fromThis, self } | { error } */
export async function splitFind(ask, args) {
  if (typeof ask !== "function") return { error: SPLIT_WHY.offline };
  const q = args && typeof args === "object" ? args.chat : "";
  if (!String(q || "").trim()) return { error: "error: give chat (the other chat's title as the sidebar shows it, or its id)" };
  const a = await ask("list");
  if (!a) return { error: SPLIT_WHY.nopage };
  if (!a.ok) return { error: whyText(a.why) };
  const m = matchSplitChat(a.chats || [], q, a.self || null);
  return m.error ? m : { ...m, self: a.self || null };
}

/** Once allowed: the page opens it. → { ok, text, label? } */
export async function splitOpenNow(ask, chat) {
  if (typeof ask !== "function") return { ok: false, text: SPLIT_WHY.offline };
  if (!chat || !chat.id) return { ok: false, text: SPLIT_WHY.gone };
  const a = await ask("open", { chat: chat.id, title: String(chat.title || "").slice(0, 240) });
  if (!a) return { ok: false, text: SPLIT_WHY.nopage };
  if (!a.ok) return { ok: false, text: whyText(a.why) };
  const title = a.title || chat.title || "that chat";
  return { ok: true, text: "ok: chat “" + title + "” is open in split view, beside this chat, and has the focus. Nothing was sent to it.", label: "Opened in split view: " + title };
}
