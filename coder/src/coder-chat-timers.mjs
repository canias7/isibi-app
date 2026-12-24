/**
 * "FROM YOUR CHATS" ON THE SCHEDULE PAGE (owner-approved, 2026-12-15). The timers and watched pages a chat set up while it
 * worked left the chat's Background window ("Only one to six") and are listed on the Schedule page, under its own tasks, for
 * every chat of the account at once. GET /chat-timers answers what the account's records hold, in one read:
 *  - each chat's goal (its record, `goal`),
 *  - the pages each chat watches (coder/<uid>/page-watches.json), each marked paused when its replies are paused
 *    (comment-pause.json, one page or all) or the chat's replies were stopped,
 *  - the crons and the wake-up kept here for a chat (coder/<uid>/<chat>/crons.json; a cloud chat's, paused since 2026-12-03).
 * A LOCAL chat's own timed prompts and /loop wake-up live in the open desktop app (public/coder.js, LCRON), so the page adds
 * those itself. Only chats with something to list are answered. -> { ok, chats: [{ id, title, where, crons, wake, goal, watches }] }
 */
import { readCrons } from "./coder-schedules.mjs";
import { isKept } from "./coder-kept.mjs";
import { readPause } from "./coder-page-pause.mjs";
import { readWatchIndex } from "./coder-page-watch.mjs";
import { cronJob } from "../container/coder-schedule.mjs";

const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/;
async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}
const metaKey = (uid, chat) => ["coder", uid, chat, "meta.json"].join("/");
const clip = (t, n) => String(t == null ? "" : t).replace(/[\p{Cf}]/gu, "").replace(/\s+/g, " ").trim().slice(0, n);

export async function chatTimers(bucket, uid, chats, now = Date.now()) {
  const [ix, pause] = await Promise.all([readWatchIndex(bucket, uid), readPause(bucket, uid)]);
  const out = [];
  for (const c of Array.isArray(chats) ? chats : []) {
    if (!c || !CHAT.test(String(c.id || ""))) continue;
    const [meta, cr] = await Promise.all([getJson(bucket, metaKey(uid, c.id), null), readCrons(bucket, uid, c.id)]);
    // (A chat kept on its computer has its goal there: the page adds it. 2026-12-24.)
    const g = !isKept(meta) && meta && meta.goal && typeof meta.goal.condition === "string" && meta.goal.condition.trim() ? { condition: clip(meta.goal.condition, 300), at: Number(meta.goal.at) || 0 } : null;
    const stopped = !!ix.stopped[c.id];
    const watches = (Array.isArray(ix.chats[c.id]) ? ix.chats[c.id] : []).filter((w) => w && w.id).slice().sort((a, b) => Number(b.at) - Number(a.at))
      .map((w) => ({ id: String(w.id), title: clip(w.title, 120) || "Page", ...(pause.all > 0 || pause.pages[w.id] || stopped ? { paused: true } : {}) }));
    const crons = cr.items.map((x) => { const j = cronJob(x, now); return { id: String(j.id), prompt: clip(j.prompt, 300), when: String(j.humanSchedule || ""), next: Number(j.nextFireAt) || null, recurring: j.recurring !== false }; });
    const wake = cr.wake ? { at: Number(cr.wake.at) || 0, reason: clip(cr.wake.reason, 200) } : null;
    if (!g && !watches.length && !crons.length && !wake) continue;
    out.push({ id: c.id, title: clip(c.title || (!isKept(meta) && meta && meta.title) || "", 120), where: c.where === "local" ? "local" : "", folder: clip(c.folder || "", 300), repo: clip(c.repo || "", 200), crons, wake, goal: g, watches });
  }
  return { ok: true, chats: out };
}
