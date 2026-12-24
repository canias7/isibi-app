// KEEP CHATS FOR (owner-approved, 2026-12-19): chats are deleted by themselves once they have been quiet longer than the time
// the person picks in Settings, General. Claude Code's cleanupPeriodDays, read for this (code.claude.com/docs, settings and
// data-usage; "Cleaned up automatically" in the .claude directory page): "Claude Code clients store session transcripts
// locally ... for 30 days by default ... Adjust the period with cleanupPeriodDays"; the sweep deletes a transcript "once
// [it is] older than cleanupPeriodDays"; "The default is 30 days and the minimum is 1"; the sweep "doesn't delete the memory
// files", and it is skipped when Claude Code "can't safely determine the retention period".
//
// Coder's choices: 7 days, 30 days (the default, as Claude Code), 90 days, 1 year, Forever. Kept on the account
// (coder/<uid>/settings.json, `keepChats`), so every device and the desktop app read the same one.
//
// WHERE IT RUNS: on the Worker, each time the chat list is read (GET /api/coder/projects: every start of the page or the
// desktop app, and its refreshes), as Claude Code sweeps "at startup". The Worker has no timer since 2026-12-05 (wrangler.jsonc
// "crons": [], the owner's), so no cron is added back for this. The desktop app removes the same chats' files on its computer
// (desktop/chat-retention.js).
//
// WHAT GOES: a LOCAL chat (where: "local") whose last activity (its record's `at`, set by every save of a turn) is older
// than the cutoff. Its record, steps and conversation, as the row's Delete removes them.
// WHAT NEVER GOES: a chat that is running, starting, waiting on a question or an approval (a turn still open, a card
// parked), a chat whose history is kept on its computer (the desktop app there deletes it, 2026-12-24), a pinned chat (on any device that reported its pins), Gloopy, the paused cloud chats (their own button,
// delete-cloud-chats, needs the owner's word), and nothing outside a chat's own folder: account settings, memory, rules,
// connectors, plugins, schedules and pages are never touched.
// THE FIRST TIME (owner): until the person answers the notice once (`keepChatsAsked`), nothing is deleted. The list's answer
// says how many chats would go (`retention.pending`), and the page asks: "Delete them" or "Keep them (set to Forever)".
import { getJson, updateJson } from "./coder-store.mjs";
import { parkedOf } from "../container/coder-park.mjs";

/** The choices, in days; "forever" never deletes. */
export const KEEP_CHATS = Object.freeze([7, 30, 90, 365, "forever"]);
export const KEEP_CHATS_DEFAULT = 30;
export const DAY_MS = 86_400_000;
/** The account's choice (the default when none or a bad one is saved). */
export const keepChatsOf = (saved) => (saved && KEEP_CHATS.includes(saved.keepChats) ? saved.keepChats : KEEP_CHATS_DEFAULT);
/** Whether the person answered the first-time notice. */
export const keepChatsAskedOf = (saved) => !!(saved && saved.keepChatsAsked === true);
/** The time before which a chat's last activity makes it old; null for Forever. */
export function chatCutoff(keep, now = Date.now()) {
  if (keep === "forever") return null;
  return now - (KEEP_CHATS.includes(keep) ? keep : KEEP_CHATS_DEFAULT) * DAY_MS;
}
/** A chat that is working or waiting on the person: running or starting, waiting on a question, a turn still open, a card parked. */
export function chatBusy(meta) {
  if (!meta || typeof meta !== "object") return true;
  if (meta.status === "running" || meta.status === "starting" || meta.starting) return true;
  if (meta.waiting) return true;
  if (Number(meta.turnOpen) > 0) return true;
  if (meta.pending) return true;
  if (parkedOf(meta) || meta.parked) return true;
  return false;
}
/** Whether this chat is one the sweep may delete, as of `now`: local, not Gloopy, quiet since before the cutoff, not busy, not pinned. */
export function chatIsOld(meta, { keep, now = Date.now(), pinned = new Set() } = {}) {
  const cut = chatCutoff(keep, now);
  if (cut === null || !meta || typeof meta.id !== "string") return false;
  if (meta.where !== "local") return false;
  // (KEPT ON ITS COMPUTER, 2026-12-24, src/coder-kept.mjs: its history and its age are there, so the desktop app there decides.)
  if (meta.kept) return false;
  if (meta.gloopy === true || meta.id === "gloopy-main") return false;
  if (pinned.has(meta.id)) return false;
  const at = Number(meta.at);
  if (!(at > 0) || at >= cut) return false;
  return !chatBusy(meta);
}

// ── PINS (the page keeps them per browser, localStorage gf_pinned): each device's last list, so the sweep keeps a chat pinned
// on any of them. A device not heard from in PIN_DEVICE_DAYS is forgotten. ──
export const PIN_DEVICES_MAX = 20, PIN_IDS_MAX = 500, PIN_DEVICE_DAYS = 180;
const pinsKey = (uid) => "coder/" + uid + "/chat-pins.json";
const DEV = /^[A-Za-z0-9_-]{8,64}$/, CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/;
/** The ids a list from the page names, checked. */
export const pinIds = (s) => [...new Set(String(s || "").split(",").map((x) => x.trim()).filter((x) => CHAT.test(x)))].slice(0, PIN_IDS_MAX);
/** Every device's pins as a set; this device's list (`dev`, `ids`) saved first when given. */
export async function chatPins(bucket, uid, { dev = "", ids = null, now = Date.now() } = {}) {
  const fresh = (all) => Object.fromEntries(Object.entries(all && typeof all === "object" && !Array.isArray(all) ? all : {}).filter(([d, v]) => DEV.test(d) && v && Array.isArray(v.ids) && now - (Number(v.at) || 0) < PIN_DEVICE_DAYS * DAY_MS));
  let all;
  if (DEV.test(String(dev)) && Array.isArray(ids)) {
    const r = await updateJson(bucket, pinsKey(uid), (was) => {
      const cur = fresh(was), had = cur[dev];
      // (Written only when this device's list changed, or once a day so it is not forgotten.)
      if (had && had.ids.join(",") === ids.join(",") && now - (Number(had.at) || 0) < DAY_MS) return undefined;
      const next = { ...cur, [dev]: { ids, at: now } };
      const keep = Object.entries(next).sort((a, b) => b[1].at - a[1].at).slice(0, PIN_DEVICES_MAX);
      return Object.fromEntries(keep);
    }, { fallback: {} });
    all = fresh(r.value);
  } else all = fresh(await getJson(bucket, pinsKey(uid), {}));
  const out = new Set();
  for (const v of Object.values(all)) for (const id of v.ids) out.add(id);
  return out;
}

/**
 * THE SWEEP, as the list is read. `list`: the list's entries (listEntry); `saved`: the account's settings; `drop(id, meta)`
 * deletes one chat's records. Each old chat's record is read again first and checked again on it (busy, pinned, its time).
 * → { keep, asked, pending, deleted: [ids], list } (the list without the deleted ones).
 * Before the first answer (`asked` false) nothing is deleted: `pending` is how many would go.
 */
export async function sweepOldChats(bucket, uid, list, { saved = {}, now = Date.now(), pinned = new Set(), drop, readMeta, unseen = false } = {}) {
  const keep = keepChatsOf(saved), asked = keepChatsAskedOf(saved);
  const out = { keep, asked, pending: 0, deleted: [], list };
  // (A saved choice this version can't read, an older Worker after a newer one say: nothing is deleted, as the reference app skips its
  //  sweep when it "can't safely determine the retention period". 2026-12-22.)
  if (saved && saved.keepChats !== undefined && !KEEP_CHATS.includes(saved.keepChats)) return { ...out, keep: "forever" };
  // (`unseen`: whoever asks doesn't list these chats, an app that keeps its own or a browser, 2026-12-24: a person is never asked about,
  //  and never loses, chats they can't see there. An app from before, which lists them, sweeps them as it did.)
  if (unseen) return out;
  if (keep === "forever" || !Array.isArray(list)) return out;
  // (The list's entries say enough to pick the candidates; each one's whole record is read and checked again before it
  // counts: a turn still open or a card parked is only on the record.)
  const maybe = list.filter((x) => chatIsOld(x, { keep, now, pinned }));
  const old = [];
  for (const x of maybe) {
    const meta = readMeta ? await readMeta(x.id).catch(() => null) : x;
    if (chatIsOld(meta, { keep, now, pinned })) old.push(meta);
  }
  if (!old.length) return out;
  if (!asked) { out.pending = old.length; return out; }
  const gone = new Set();
  for (const meta of old) {
    try { await drop(meta.id, meta); gone.add(meta.id); } catch { /* the next read tries again */ }
  }
  out.deleted = [...gone];
  out.list = list.filter((x) => !gone.has(x.id));
  return out;
}
