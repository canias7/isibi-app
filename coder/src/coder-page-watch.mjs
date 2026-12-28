/**
 * A CHAT'S PAGE WATCHES, AND COMMENTS FOR LOCAL CHATS (pages A, 2026-12-07; owner-approved list items 1, 3, 12-17).
 *
 * Claude Code's artifacts page, "Let Claude reply to comments on its own":
 *  - "After your session publishes an artifact, Claude Code watches that artifact for comments. When you send Claude a comment
 *    on the artifact, the comment reaches your session right away" -> a comment sent to Coder for a LOCAL chat waits in the
 *    account's page inbox (coder/<uid>/page-inbox.json) and the desktop app on that chat's computer takes it within seconds
 *    and starts the chat's turn with it (public/coder.js, pageInboxTick). Before, it went to the cloud chat route, which
 *    refuses local chats (paused cloud).
 *  - "A watch that Claude Code started on its own can end after several hours without activity" (CL117: 3.5 hours) -> a
 *    watch with no activity (publish, comment, reply) for the owner's Settings choice (1h, 3.5h default, 8h, 1 day) stops.
 *  - "Stopped watching Artifact: <name> followed by (idle), (connection lost), or (made room for a newer watch)" -> the same
 *    three reasons, "Page" for "Artifact".
 *  - A local session watches up to 25 artifacts (CL83) -> at most 25 per chat. Claude Code drops the oldest on its own; the
 *    owner chose to be asked first (2026-12-07): the chat shows the question, Yes drops the oldest.
 *  - "Press Ctrl+X Ctrl+K twice within 3 seconds: ... also stops Claude from replying on every artifact for the rest of the
 *    session. Asking Claude to resume replies doesn't undo this stop." -> a per-chat stop kept here.
 *
 * Kept: coder/<uid>/page-watches.json { chats: { <chat>: [{ owner, id, title, at, last }] }, stopped: { <chat>: at } }.
 */
import { watchPage } from "./coder-artifact-share.mjs";
import { updateJson } from "./coder-store.mjs";
import { GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";
import { isKept, keepPageLine, keptView } from "./coder-kept.mjs";

export const WATCH_MAX = 25;
/** The Settings choice, in hours (3.5 the default, as Claude Code's). */
export const WATCH_IDLE_HOURS = Object.freeze([1, 3.5, 8, 24]);
export const WATCH_IDLE_DEFAULT = 3.5;
export const idleHoursOf = (saved) => (saved && WATCH_IDLE_HOURS.includes(Number(saved.pageWatchHours)) ? Number(saved.pageWatchHours) : WATCH_IDLE_DEFAULT);
export const STOPPED = "Stopped watching Page: ";
export const REASONS = Object.freeze({ idle: "idle", lost: "connection lost", room: "made room for a newer watch" });
export const stoppedText = (title, why) => STOPPED + "“" + title + "” (" + (REASONS[why] || why) + "). Ask Coder to republish the page to restart the watch.";
export const INBOX_MAX = 50;

const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/;
const UID = /^[\w-]{1,80}$/;
async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}
const putJson = (bucket, key, v) => bucket.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
const indexKey = (uid) => ["coder", uid, "page-watches.json"].join("/");
const inboxKey = (uid) => ["coder", uid, "page-inbox.json"].join("/");
const metaKey = (uid, chat) => ["coder", uid, chat, "meta.json"].join("/");
const clean = (t, n) => String(t == null ? "" : t).replace(/[\p{Cf}]/gu, "").trim().slice(0, n);

async function readIndex(bucket, uid) {
  const v = await getJson(bucket, indexKey(uid), {});
  return { chats: v && v.chats && typeof v.chats === "object" ? v.chats : {}, stopped: v && v.stopped && typeof v.stopped === "object" ? v.stopped : {} };
}
/** The account's watch list as kept (for the Schedule page's "From your chats": src/coder-chat-timers.mjs). */
export const readWatchIndex = readIndex;
const saveIndex = (bucket, uid, ix) => putJson(bucket, indexKey(uid), ix);

/** A line's words for the chat it is put in: in a Mate's, "Mate" for "Coder" (never inside a page's name, which is in “ ”). */
export const forChat = (chat, text) => (GLOOPY_CHAT_ID.test(String(chat || "")) ? String(text).replace(/\bCoder\b(?=(?:[^“”]*“[^“”]*”)*[^“”]*$)/g, "Mate") : text);

/** A line in one chat (no turn): in its history when idle, else a notice for its next message (as lineInWatchers). */
export async function lineInChat(bucket, uid, chat, text, now = Date.now(), extra = {}) {
  if (!UID.test(String(uid || "")) || !CHAT.test(String(chat || ""))) return false;
  text = forChat(chat, text);
  const meta = await getJson(bucket, metaKey(uid, chat), null);
  // (Kept on its computer: the line waits for the desktop app, which adds it to the chat there. 2026-12-24.)
  if (isKept(meta)) await keepPageLine(bucket, uid, chat, { at: now, type: "note", text: clean(text, 600), pageWaiting: true, ...extra }, now);
  else if (meta && meta.status !== "running") {
    const key = ["coder", uid, chat, "events.json"].join("/");
    const ev = await getJson(bucket, key, []);
    await putJson(bucket, key, [...(Array.isArray(ev) ? ev : []), { at: now, type: "note", text: clean(text, 600), pageWaiting: true, ...extra }].slice(-4000));
    await putJson(bucket, metaKey(uid, chat), { ...meta, noteAt: now });
  } else {
    const k = ["coder", uid, chat, "page-notices.json"].join("/");
    const list = await getJson(bucket, k, []);
    await putJson(bucket, k, [...(Array.isArray(list) ? list : []), { at: now, text: clean(text, 600) }].slice(-20));
  }
  return true;
}

/** The pages a chat watches, newest first. */
export async function watchesOf(bucket, uid, chat) {
  const ix = await readIndex(bucket, uid);
  return (Array.isArray(ix.chats[chat]) ? ix.chats[chat] : []).slice().sort((a, b) => Number(b.at) - Number(a.at));
}

/**
 * The chat starts watching a page (on publish). -> { ok } | { full: true, oldest } when it already watches WATCH_MAX and
 * `drop` is not set; with `drop`, the oldest is stopped ("made room for a newer watch") and the new one kept.
 */
export async function noteWatch(bucket, uid, chat, owner, id, title, now = Date.now(), { drop = false } = {}) {
  if (!UID.test(String(uid || "")) || !CHAT.test(String(chat || ""))) return { ok: false };
  const ix = await readIndex(bucket, uid);
  const list = (Array.isArray(ix.chats[chat]) ? ix.chats[chat] : []).filter((w) => w && w.id);
  const had = list.find((w) => w.id === id && w.owner === owner);
  if (had) { had.title = clean(title, 120) || had.title; had.last = now; ix.chats[chat] = list; await saveIndex(bucket, uid, ix); return { ok: true }; }
  if (list.length >= WATCH_MAX) {
    const oldest = list.slice().sort((a, b) => Number(a.at) - Number(b.at))[0];
    if (!drop) return { full: true, oldest: { owner: oldest.owner, id: oldest.id, title: oldest.title } };
    ix.chats[chat] = list.filter((w) => w !== oldest);
    await watchPage(bucket, oldest.owner, oldest.id, uid, chat, false);
    await lineInChat(bucket, uid, chat, stoppedText(oldest.title, "room"), now);
  } else ix.chats[chat] = list;
  ix.chats[chat] = [...ix.chats[chat], { owner, id, title: clean(title, 120), at: now, last: now }];
  await saveIndex(bucket, uid, ix);
  return { ok: true };
}

/** A watch ends (unwatch, delete, connection lost): taken off the chat's list; with `why`, the chat is told. */
export async function dropWatch(bucket, uid, chat, owner, id, why = "", now = Date.now()) {
  const ix = await readIndex(bucket, uid);
  const list = Array.isArray(ix.chats[chat]) ? ix.chats[chat] : [];
  const w = list.find((x) => x && x.id === id && x.owner === owner);
  if (!w) return false;
  ix.chats[chat] = list.filter((x) => x !== w);
  await saveIndex(bucket, uid, ix);
  await watchPage(bucket, owner, id, uid, chat, false);
  if (why) await lineInChat(bucket, uid, chat, stoppedText(w.title, why), now);
  return true;
}

/** Activity on a page (a new version, a comment, a reply): each chat watching it counts it as not idle. */
export async function touchWatch(bucket, watchers, owner, id, now = Date.now()) {
  const byUid = new Map();
  for (const w of watchers || []) if (w && UID.test(String(w.uid || ""))) byUid.set(w.uid, [...(byUid.get(w.uid) || []), w.chat]);
  for (const [uid, chats] of byUid) {
    const ix = await readIndex(bucket, uid);
    let n = 0;
    for (const c of chats) for (const x of Array.isArray(ix.chats[c]) ? ix.chats[c] : []) if (x && x.id === id && x.owner === owner) { x.last = now; n++; }
    if (n) await saveIndex(bucket, uid, ix);
  }
}

/** Quiet watches end: each with no activity for `idleMs` is stopped and its chat told "(idle)". -> how many. */
export async function sweepIdle(bucket, uid, idleMs, now = Date.now()) {
  const ix = await readIndex(bucket, uid);
  const gone = [];
  for (const [chat, list] of Object.entries(ix.chats)) {
    if (!Array.isArray(list)) continue;
    const keep = [];
    for (const w of list) { if (w && Number(w.last || w.at) + idleMs <= now) gone.push({ ...w, chat }); else if (w) keep.push(w); }
    ix.chats[chat] = keep;
  }
  if (!gone.length) return 0;
  await saveIndex(bucket, uid, ix);
  for (const w of gone) { await watchPage(bucket, w.owner, w.id, uid, w.chat, false); await lineInChat(bucket, uid, w.chat, stoppedText(w.title, "idle"), now); }
  return gone.length;
}

/** Ctrl+X Ctrl+K: Coder stops replying on every page for the rest of this chat. */
export async function stopChatReplies(bucket, uid, chat, now = Date.now()) {
  if (!CHAT.test(String(chat || ""))) return false;
  const ix = await readIndex(bucket, uid);
  ix.stopped[chat] = now;
  await saveIndex(bucket, uid, ix);
  return true;
}
export async function chatRepliesStopped(bucket, uid, chat) { return !!(await readIndex(bucket, uid)).stopped[chat]; }

/**
 * A COMMENT SENT TO CODER, TO THE CHAT WHEREVER IT RUNS (item 1): a local chat's waits in the inbox for the desktop app on
 * its computer (the same message id is kept once); any other goes to `cloudPost()` (the chat's message route). -> the
 * route's { status, data } shape.
 */
export async function deliverToChat(bucket, uid, chat, msg, cloudPost, now = Date.now()) {
  const meta = await getJson(bucket, metaKey(uid, chat), null);
  if (!meta) return null;
  if (meta.where !== "local") return cloudPost();
  // (Two comments sent at once both wait: updateJson, 2026-12-22.)
  await updateJson(bucket, inboxKey(uid), (l) => {
    const list = (Array.isArray(l) ? l : []).filter((x) => x && typeof x === "object");
    return list.some((x) => x.chat === chat && x.mid === msg.mid) ? undefined : [...list, { chat, mid: String(msg.mid || ""), text: String(msg.text || ""), at: now }].slice(-INBOX_MAX);
  }, { tries: 12, fallback: [] });
  return { status: 202, data: { ok: true, queued: true, local: true } };
}

/** The desktop app on computer `computerId` takes the comments waiting for its chats (and only those). */
export async function takeInbox(bucket, uid, computerId) {
  const list = (await getJson(bucket, inboxKey(uid), [])).filter((x) => x && typeof x === "object");
  if (!list.length || !computerId) return [];
  const mine = [], keep = [];
  const where = new Map();
  for (const x of list) {
    if (!where.has(x.chat)) { const m = await getJson(bucket, metaKey(uid, x.chat), null); where.set(x.chat, m && m.where === "local" ? String(m.computerId || "") : null); }
    const c = where.get(x.chat);
    if (c === null) continue; // the chat is gone or not local: dropped
    (c === computerId ? mine : keep).push(x);
  }
  // (One that came while this read is kept for the next time.)
  const seen = new Set(list.map((x) => x.chat + " " + x.mid)), left = new Set(keep.map((x) => x.chat + " " + x.mid));
  await updateJson(bucket, inboxKey(uid), (l) => (Array.isArray(l) ? l : []).filter((x) => x && typeof x === "object" && (!seen.has(x.chat + " " + x.mid) || left.has(x.chat + " " + x.mid))), { tries: 12, fallback: [] });
  return mine.map((x) => ({ chat: x.chat, mid: x.mid, text: x.text, at: x.at }));
}

/** The chat's question when it is full (item 17), kept on its record for the page to show. */
export async function askRoom(bucket, uid, chat, page, oldest, now = Date.now()) {
  const meta = await getJson(bucket, metaKey(uid, chat), null);
  if (!meta) return false;
  await putJson(bucket, metaKey(uid, chat), { ...meta, watchFull: { owner: page.owner, id: page.id, title: clean(page.title, 120), oldest: { owner: oldest.owner, id: oldest.id, title: clean(oldest.title, 120) }, at: now }, noteAt: now });
  return true;
}
/** The owner's answer: drop the oldest (and watch the new page) or keep things as they are. -> { ok, project } | { error }. */
export async function answerRoom(bucket, uid, chat, drop, now = Date.now()) {
  const meta = await getJson(bucket, metaKey(uid, chat), null);
  if (!meta || !meta.watchFull) return { error: "There is no question about watched pages in this chat." };
  const q = meta.watchFull;
  const next = { ...meta };
  delete next.watchFull;
  await putJson(bucket, metaKey(uid, chat), next);
  if (drop) {
    const r = await noteWatch(bucket, uid, chat, q.owner, q.id, q.title, now, { drop: true });
    if (r.ok) await watchPage(bucket, q.owner, q.id, uid, chat, true);
  }
  const after = await getJson(bucket, metaKey(uid, chat), next);
  return { ok: true, project: isKept(after) ? keptView(after) : after };
}
