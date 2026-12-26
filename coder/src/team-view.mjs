// SOMEBODY'S SEAT, OPENED READ ONLY (2026-12-26) by their team's admin, or by a Premium seat for a Standard one while the admin has that
// switched on. Who may, and since which yes, is the team's own record's to say (src/team-ledger.mjs, `openSeat`), asked for every look, so a
// seat closes the moment either side is out of the team. Each opening is in the team's activity.
//
// A PAGE LOOKING AT A SEAT SAYS SO in a header with every call (`x-coder-seat: <whose>`). Such a call can do nothing but look: worker.js
// answers it only at the few addresses below (`seatPassOk`), all of them GETs of the team's own; anything else, a WebSocket too, is
// refused before any other code sees it. The header gives no right by itself: without the team's word it opens nothing.
//
//   GET /api/coder/team/<id>/person?uid=        their Mates' chats and cloud Coder chats, by title
//   GET /api/coder/team/<id>/read?uid=&chat=    one of them (src/team-chats.mjs readChat)
//   GET /api/coder/team/<id>/talks?uid=         their Messages in this team: the chats they are in
//   GET /api/coder/team/<id>/talk?uid=&chat=&before=     one of those
//   GET /api/coder/team/<id>/talkfile?uid=&file=         a file in one
//   GET /api/coder/team/<id>/photo, …/logo      pictures
//
// Nothing here marks anything as read, starts or wakes a computer, or asks an AI: it reads what is stored. Never theirs to see here: the Personal
// place (it is another account), the Vault, sign-ins, connectors, settings, and chats on a person's own computer.
import { getJson } from "./coder-store.mjs";
import { team } from "./team-ledger.mjs";
import { offHere } from "./team-shared.mjs";
import { messagesOn, room } from "./messages-config.mjs";

export const SEAT_HEADER = "x-coder-seat";
const OPEN = /^\/api\/coder\/team\/[0-9a-f]{12}\/(person|read|talks|talk|talkfile|photo|logo)$/;
export const isSeatPass = (request) => request.headers.has(SEAT_HEADER);
/** May a call with that header go on? Only a look at the very person it names. */
export const seatPassOk = (request, url) => request.method === "GET" && !request.headers.has("upgrade") && OPEN.test(url.pathname) && (/\/(photo|logo)$/.test(url.pathname) || url.searchParams.get("uid") === request.headers.get(SEAT_HEADER));

const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/, MOST = 100;
/** The chats of a place that are open under these yeses, the last used first: [{ id, kind, title, at, running }]. One on a computer isn't listed at all. */
export async function openChats(bucket, place, vers) {
  const prefix = "coder/" + place + "/", keys = []; let cursor;
  do { const p = await bucket.list({ prefix, cursor }); for (const x of p.objects || []) { const k = x.key.slice(prefix.length), id = k.endsWith("/meta.json") ? k.slice(0, -10) : ""; if (CHAT.test(id)) keys.push({ id, at: new Date(x.uploaded || 0).getTime() }); } cursor = p.truncated ? p.cursor : undefined; } while (cursor);
  const out = [];
  for (const { id } of keys.sort((a, b) => b.at - a.at).slice(0, 3 * MOST)) {
    if (out.length === MOST) break;
    const m = await getJson(bucket, prefix + id + "/meta.json", null).catch(() => null);
    if (!m || m.where === "local" || !vers.includes(Number(m.teamRead) || 0)) continue;
    const mate = /^gloopy/.test(id);
    out.push({ id, kind: mate ? "mate" : "coder", title: String((mate ? m.name || "Mate" : m.title || m.name) || "New chat").slice(0, 120), at: Number(m.at) || 0, running: m.status === "running" });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Their Messages, asked of the team first and then of its room: { ok… } or { why }. */
async function toRoom(env, bucket, id, by, uid, op, args, now) {
  if (!messagesOn(env) || (await offHere(bucket, (await team(env, id, "card", { uid: by }, now)).place)).messages === true) return { ok: false, why: "off" };
  const s = await team(env, id, "seat", { by, uid, talk: true }, now);
  return s.ok ? room(env, id, op, { ...args, uid, from: s.from, hide: s.hide }, { uid: by, works: false }) : s;
}
export const talks = (env, bucket, id, by, uid, now) => toRoom(env, bucket, id, by, uid, "seat.chats", {}, now);
export const talk = (env, bucket, id, by, uid, { chat, before }, now) => toRoom(env, bucket, id, by, uid, "seat.chat", { chat, before }, now);
export const talkFile = (env, bucket, id, by, uid, file, now) => toRoom(env, bucket, id, by, uid, "seat.file", { id: file }, now);
