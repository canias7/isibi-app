// ACTIVITY'S CLOUD LIST (2026-12-24; Settings, Activity had this computer's chats only, so the website and the phone had none): what
// Coder did in the account's cloud chats and who decided, the same lines as the computer's log (container/coder-activity.mjs), read
// from each chat's saved steps. Nothing more is kept for it: a deleted chat's lines go with the chat. Values a chat hides are hidden
// in its saved steps already, and key-shaped ones once more here.
import { stepLines } from "../container/coder-activity-steps.mjs";
import { redact } from "../container/coder-mcperr.mjs";

export const CLOUD_ACT_CHATS = 60, CLOUD_ACT_LINES = 2000;
const DAY = 86_400_000, WHAT_MAX = 240;
const oneLine = (s, max) => { const t = redact(String(s == null ? "" : s)).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim(); return t.length > max ? t.slice(0, max - 1) + "…" : t; };

/** One chat's saved steps as Activity's lines, oldest first. */
export function chatLines(chat, events) {
  const out = []; let at = 0, by = "";
  const w = stepLines({ title: chat.title || "", root: "/work/" + chat.id, put: (x) => out.push({ at: new Date(at).toISOString(), chat: chat.id, ...x, title: oneLine(chat.title || x.title, 80), what: oneLine(x.what, WHAT_MAX), ...(by && x.decision !== "asked" ? { by } : {}) }) });
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || typeof e !== "object") continue;
    if (Number(e.at) > 0) at = Number(e.at);
    if (!at) continue;
    by = e.type === "result" && ["checker", "hook"].includes(e.decidedBy) ? e.decidedBy : "";
    w.event(e);
  }
  return out;
}

/**
 * The page's list, newest first: { ok, items, days, more?, older? } as the computer's readActivity answers. `chats`: the account's cloud
 * chats, newest first; `events(id)`: one's saved steps; `keep`: "Keep chats for" (days, or "forever": 365 here).
 */
export async function cloudActivity({ chats, events, keep = 30, now = Date.now() }) {
  const days = Number(keep) >= 1 ? Number(keep) : 365, cut = now - days * DAY;
  const some = chats.filter((c) => (c.at || 0) >= cut), read = some.slice(0, CLOUD_ACT_CHATS), all = [];
  for (let i = 0; i < read.length; i += 8) for (const l of await Promise.all(read.slice(i, i + 8).map(async (c) => chatLines(c, await Promise.resolve(events(c.id)).catch(() => []))))) all.push(...l);
  const lines = all.filter((x) => Date.parse(x.at) >= cut).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const older = lines.slice(CLOUD_ACT_LINES).filter((x) => x.decision !== "allowed").slice(0, CLOUD_ACT_LINES);
  return { ok: true, items: lines.slice(0, CLOUD_ACT_LINES), days, ...(some.length > read.length ? { chats: read.length } : {}), ...(lines.length > CLOUD_ACT_LINES ? { more: true, older } : {}) };
}
