// THE CHATS OF A TEAM'S PLACES (2026-12-25): that work is being done (which chat, when, never its words), the mark that says which
// yes a chat was made under, and what a reader is shown when they open one.
//
// WHO CAN BE READ (the rule is team-ledger.mjs's, `entry` and `opensTo`): somebody in the team now, by the Owner, and a Standard seat's by a Premium one while the Owner has that on; chats made after that person agreed
// (`teamRead`, put on the chat by this server when it is made, so a chat from before has none, whatever is said in it later), and only
// chats that run here: a chat on a person's own computer keeps its words there, and nothing here asks for them.
import { getJson, putJson } from "./coder-store.mjs";
import { hideKeys } from "../container/coder-hidekeys.mjs";
import { team } from "./team-ledger.mjs";
import { readHanded } from "./gloopy-coder.mjs";
import { isPlace, mayWrite, PLACE_WORDS } from "./team-place.mjs";
import { closePrivate, withoutLines } from "./messages-ai.mjs";

const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/;
const metaKey = (uid, id) => "coder/" + uid + "/" + id + "/meta.json";
const mateChat = (id) => /^gloopy/.test(id);
/** (Told at most once a minute for each chat, by each running copy: a chat makes many calls.) */
const TELL_MS = 60_000, told = new Map();
async function tell(env, place, chat, where, now) {
  const k = place + "/" + chat;
  if (now - (told.get(k) || 0) < TELL_MS) return;
  if (told.size > 5000) told.clear();
  told.set(k, now);
  try { await team(env, place.slice(0, 8) + place.slice(9, 13), "did", { place, chat, kind: mateChat(chat) ? "mate" : "coder", where }, now); } catch { told.delete(k); }
}

/** A message going into a cloud chat of a place: a chat that is new gets the mark of the yes it is made under. */
export async function markChat(env, bucket, user, method, parts, url, now = Date.now()) {
  if (method !== "POST" || parts[0] !== "projects" || parts[2] !== "message" || !CHAT.test(String(parts[1] || ""))) return;
  const uid = user.id, id = parts[1], ver = user.place.readVer;
  await tell(env, uid, id, "cloud", now);
  if (!ver) return;
  const meta = await getJson(bucket, metaKey(uid, id), null);
  // (Anything already in it: it was begun before, perhaps before the yes, or on a Premium seat.)
  if (!meta || meta.where === "local" || meta.teamRead || Number(meta.turn) > 0) return;
  for (const f of ["events.json", "messages.json"]) { const had = await getJson(bucket, "coder/" + uid + "/" + id + "/" + f, []); if (Array.isArray(had) ? had.length : had) return; }
  await putJson(bucket, metaKey(uid, id), { ...meta, teamRead: ver });
}
/** An AI call for a chat on a person's computer, in a place: null, or { error } when work can't go on there. */
export async function localWork(env, user, chat, now = Date.now()) {
  if (!isPlace(user.id)) return null;
  const no = mayWrite(user.place);
  if (no) return { error: PLACE_WORDS[no.why] };
  await tell(env, user.id, chat, "local", now);
  return null;
}

/** One chat for the team's pages: its title and where it stands. A chat on a computer: that there is one. */
export async function chatLine(bucket, place, c) {
  const m = await getJson(bucket, metaKey(place, c.id), null).catch(() => null);
  const base = { id: c.id, kind: c.kind, where: c.where, at: c.at };
  if (!m) return { ...base, title: c.where === "local" ? "A chat on their computer" : "A deleted chat", gone: c.where !== "local" };
  if (c.where === "local") return { ...base, title: "A chat on their computer", local: true };
  return { ...base, title: String(c.kind === "mate" ? m.name || "Mate" : m.title || m.name || "New chat").slice(0, 120), ...(m.repo ? { repo: m.repo } : {}), running: m.status === "running", at: Math.max(c.at, Number(m.at) || 0), read: Number(m.teamRead) || 0 };
}

// WHAT A READER SEES OF A CHAT: a list of what may pass, not of what may not. The person's messages, the answers, one line for
// each step; never a step's output, a card's details, a file, the Vault or a login. Anything that looks like a key is hidden.
const clip = (v, n) => { const s = hideKeys(String(v == null ? "" : v)).text; return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const CARDS = new Set(["permission", "permanswer", "approval", "question", "elicit"]);
const SECRET_TOOL = /vault|login|password|secret|card_|credential|contacts/i;
export function readable(events) {
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || typeof e !== "object") continue;
    if (e.type === "user" && typeof e.text === "string") out.push({ type: "user", text: clip(e.text, 40_000) });
    // (What Mate passed on to Coder is that chat's question. What came from another chat stays there: that one may not be theirs to read.)
    else if (e.type === "chatmsg" && (e.kind === "gloopy" || e.kind === "voice") && typeof e.text === "string") out.push({ type: "user", from: clip(e.from || "Mate", 60), text: clip(e.text, 40_000) });
    else if (e.type === "chatmsg" && e.kind !== "notice") out.push({ type: "step", text: "A message from another of their chats (not shown here)" });
    else if ((e.type === "text" || e.type === "done") && typeof e.text === "string" && e.text.trim() && e.quiet !== true) out.push({ type: "text", text: clip(e.text, 60_000) });
    // (Work passed on, and what began a turn nobody wrote for: one line each.)
    else if (e.type === "coder" && e.title) out.push({ type: "step", text: clip("Gave it to Coder: " + e.title, 200) });
    else if (e.type === "note" && /^(Scheduled: |Coder finished )“/.test(String(e.text))) out.push({ type: "step", text: clip(e.text, 200) });
    // (A card and its answer are no step: the step they were about has its own line.)
    else if ((typeof e.tool === "string" || e.type === "bash") && !CARDS.has(e.type)) {
      const secret = SECRET_TOOL.test(String(e.tool || "") + " " + String(e.name || ""));
      out.push({ type: "step", text: secret ? "Used a saved login or detail (never shown)" : clip(String(e.verb || "Ran") + " " + String(e.command || e.tool || "").split("\n")[0], 200) });
    }
  }
  // (Very long: its last lines, and it says so.)
  return out.length > 2000 ? [{ type: "step", text: "The start of this chat is not shown here: it is very long" }, ...out.slice(-2000)] : out;
}
/**
 * A chat's words for somebody who is not its person. In one that Mate handed to Coder, Mate's task and the answers may repeat what an
 * ask brought along from a private chat: those lines are taken from that Mate's own chat, and with that chat gone the task isn't shown.
 */
export async function wordsOf(bucket, place, id) {
  const of = (x) => getJson(bucket, "coder/" + place + "/" + x + "/events.json", []), { events, lines } = await closePrivate(bucket, place, id, await of(id));
  if (mateChat(id) || !Array.isArray(events) || !events.some((e) => e && e.type === "chatmsg" && e.kind === "gloopy")) return withoutLines(readable(events), lines);
  const from = (await readHanded(bucket, place)).find((x) => x.chat === id), there = !!from && !!(await getJson(bucket, metaKey(place, from.gloopy), null));
  const more = there ? (await closePrivate(bucket, place, from.gloopy, await of(from.gloopy))).lines : [];
  return withoutLines(readable(there ? events : events.map((e) => (e && e.type === "chatmsg" && e.kind === "gloopy" ? { ...e, text: "A task from a Mate that is not there any more" } : e))), [...lines, ...more]);
}
/** The chat, asked for by a reader: { chat, events } or { why }. Written down in the team's list before a word is read. */
export async function readChat(env, bucket, teamId, { by, uid, place, id }, now = Date.now()) {
  if (!CHAT.test(String(id || "")) || !isPlace(place)) return { why: "gone" };
  const meta = await getJson(bucket, metaKey(place, id), null);
  if (!meta) return { why: "gone" };
  if (meta.where === "local") return { why: "local" };
  const title = String(mateChat(id) ? meta.name || "Mate" : meta.title || meta.name || "Chat").slice(0, 120);
  const r = await team(env, teamId, "chat", { by, uid, chat: id, chatVer: Number(meta.teamRead) || 0, title }, now);
  if (!r.ok) return { why: r.why };
  if (r.place !== place) return { why: "gone" };
  // (What an ask from the team's Messages brought along from a private chat is nobody's to read here: src/messages-ai.mjs.)
  const events = await wordsOf(bucket, place, id);
  return { chat: { id, title, kind: mateChat(id) ? "mate" : "coder", at: Number(meta.at) || 0, running: meta.status === "running" }, events };
}
