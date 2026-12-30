// A LOCAL CHAT'S HISTORY IS KEPT ON THE PERSON'S OWN COMPUTER (2026-12-24; the computer's side: desktop/chat-store.js; the page's:
// public/coder.js storeCall). As Claude Code keeps a session: "Claude Code clients store session transcripts locally in
// plaintext under ~/.claude/projects/" (data-usage). Until now every turn's steps and conversation were saved here too.
//
// WHAT THE SERVER KEEPS OF SUCH A CHAT (`kept: "computer"` on its record) is small and holds nothing that was said or done in it:
//   coder/<uid>/<chat>/meta.json        RECORD_FIELDS below, and only those
//   coder/<uid>/<chat>/page-lines.json  lines about the chat's pages ("Comments are waiting on Page: <name>"), at most 20, until
//                                       the desktop app takes them (they were added to the steps here before)
//   coder/<uid>/<chat>/shared.json      the copy the person shares, only while the chat is Public
// Every route that would write its steps, messages, title, goal, side questions or suggestion cards refuses (keptOn).
//
// A CHAT FROM BEFORE 2026-12-24 (no `kept`) stays here as it was, for an app from before; an app that keeps its chats does not list it.
// `node delete-local-chats.mjs` (coder/) lists or deletes those.
import { getJson, putJson, updateJson } from "./coder-store.mjs";
import { INSTALL_ID, localChatMeta } from "./coder-local.mjs";

export const KEPT = "computer";
export const isKept = (meta) => !!meta && meta.where === "local" && meta.kept === KEPT;
/** Whether a new chat's id is one this server gives a local chat (projectIdFor("local")): only such a record is made again. */
export const LOCAL_ID = /^local-[a-z0-9]{8}$/;
/**
 * The record's fields, and what each is for: which chat and computer (id, where, kept, computer, computerId); the folder, which
 * its permission rules are kept under and its row is named by (folder, name, kind, envId); its times and whether it was ever
 * used (at, used, archived); its pull request (pr, prs, prRepo, prHead, pushed); a question about its watched
 * pages (watchFull, noteAt); whether it is shared (visibility); that it is a Mate's, not which (mate: its connectors are the Mates' own, 2026-12-26). The rest are the same for every local chat.
 */
export const RECORD_FIELDS = Object.freeze(["id", "where", "kept", "computer", "computerId", "folder", "name", "kind", "envId", "at", "used", "archived", "pr", "prs", "prRepo", "prHead", "pushed", "watchFull", "noteAt", "visibility", "mate", "repo", "base", "branch", "noRepo", "mode"]);
/** The record as it is answered: only those fields, with no title and no turns (the computer has them). */
export function keptView(meta) {
  const out = {};
  for (const k of RECORD_FIELDS) if (meta && meta[k] !== undefined) out[k] = meta[k];
  return { ...out, title: "", turn: 0, saved: 0, status: "idle", pr: out.pr || null };
}
export const keptOn = (meta) => "This chat is kept on " + ((meta && meta.computer) || "another computer") + ". Open it in the desktop app there.";
/** A new chat's small record. */
export const keptMeta = (id, body, now = Date.now()) => { const m = localChatMeta(id, body, now); return m ? onlyRecord({ ...m, kept: KEPT, ...(body.mate === true || (body.gloopy && typeof body.gloopy === "object") ? { mate: true } : {}) }) : null; };
function onlyRecord(m) { const out = {}; for (const k of RECORD_FIELDS) if (m[k] !== undefined) out[k] = m[k]; return out; }

const key = (uid, id, f) => "coder/" + uid + "/" + id + "/" + f;
export const PAGE_LINES_MAX = 20;
/** A line for a chat kept on its computer: waits here until the desktop app takes it. */
export async function keepPageLine(bucket, uid, id, line, now = Date.now()) {
  const nid = "n" + now.toString(36) + "-" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join("");
  await updateJson(bucket, key(uid, id, "page-lines.json"), (l) => [...(Array.isArray(l) ? l : []), { ...line, nid }].slice(-PAGE_LINES_MAX), { fallback: [], tries: 10 });
  await updateJson(bucket, key(uid, id, "meta.json"), (cur) => (isKept(cur) ? { ...cur, noteAt: now } : undefined));
}

/**
 * POST /projects/<id>/local-record from the desktop app's page: the chat's small record made (when it is not there), brought up to
 * date, or deleted (`gone`: the chat is no longer on its computer). `body`: { computer, computerId, folder, kind, env, at, used,
 * archived, seen: [line ids taken], gone }. Nothing else of the body is read, so no words of the chat can be kept by it.
 * -> { status, data: { ok, project, lines } }.
 */
export async function keptRecord(bucket, uid, id, body, { drop, now = Date.now() } = {}) {
  const b = body && typeof body === "object" ? body : {}, mk = key(uid, id, "meta.json");
  const at = Math.min(now, Number(b.at) > 0 ? Math.round(Number(b.at)) : now);
  let why = "", made = false;
  const r = await updateJson(bucket, mk, (cur, found) => {
    why = ""; made = false;
    if (!found || !cur) {
      if (b.gone === true) { why = "gone"; return undefined; }
      const m = LOCAL_ID.test(id) ? keptMeta(id, b, at) : null;
      if (!m) { why = "none"; return undefined; }
      made = true;
      return { ...m, ...(b.used === true ? { used: true } : {}), ...(b.archived === true ? { archived: at } : {}) };
    }
    if (cur.where !== "local") { why = "none"; return undefined; }
    // (Only its own computer says anything about it.)
    if (!INSTALL_ID.test(String(b.computerId || "")) || cur.computerId !== b.computerId) { why = "other"; return undefined; }
    // (One from before is the server's, for an app from before: never turned into this.)
    if (!isKept(cur)) { why = "none"; return undefined; }
    if (b.gone === true) { why = "drop"; return undefined; }
    const next = { ...cur };
    if (typeof b.computer === "string" && b.computer.trim()) next.computer = b.computer.slice(0, 80);
    if (at > (Number(next.at) || 0)) next.at = at;
    if (b.used === true) next.used = true;
    if (b.mate === true) next.mate = true;
    if (b.archived === true && !next.archived) next.archived = now;
    if (b.archived === false) delete next.archived;
    return JSON.stringify(next) === JSON.stringify(cur) ? undefined : next;
  });
  if (why === "gone") return { status: 200, data: { ok: true, gone: true } };
  if (why === "none") return { status: 404, data: { error: "no such project" } };
  if (why === "other") return { status: 409, data: { error: keptOn(r.value), local: true, other: true } };
  const meta = r.value;
  // GONE FROM ITS COMPUTER ("Keep chats for" there): its small record, its lines and a shared copy go.
  if (why === "drop") { if (typeof drop === "function") await drop(meta); return { status: 200, data: { ok: true, gone: true } }; }
  const seen = new Set((Array.isArray(b.seen) ? b.seen : []).filter((x) => typeof x === "string").slice(0, 100));
  let lines = [];
  if (!made && (meta.noteAt || seen.size)) {
    if (seen.size) lines = (await updateJson(bucket, key(uid, id, "page-lines.json"), (l) => (Array.isArray(l) && l.some((x) => x && seen.has(x.nid)) ? l.filter((x) => x && !seen.has(x.nid)) : undefined), { fallback: [] })).value;
    else lines = await getJson(bucket, key(uid, id, "page-lines.json"), []);
  }
  return { status: 200, data: { ok: true, project: keptView(meta), lines: Array.isArray(lines) ? lines : [] } };
}

// ── SHARE (the person's choice): the chat as it is when they share it, sent with the request, scrubbed by the caller ──
export const SHARED_STEPS_MAX = 4000;
/** The copy a shared chat's link shows, from the request's `snapshot: { title, events }`; null when there is none. */
export function snapshotOf(body, clean, now = Date.now()) {
  const s = body && body.snapshot;
  if (!s || typeof s !== "object" || !Array.isArray(s.events)) return null;
  const events = s.events.filter((e) => e && typeof e === "object" && typeof e.type === "string").slice(-SHARED_STEPS_MAX);
  return { title: clean(String(s.title || "").slice(0, 200)), at: now, events: events.map((e) => JSON.parse(JSON.stringify(e, (k, v) => (typeof v === "string" ? clean(v) : v)))) };
}
/**
 * WHAT A SHARED CHAT'S PAGE SHOWS, AND ONLY THAT (2026-12-30; the page's own sharedHTML and storeForShare draw and keep the same): the messages, the
 * answers, the notes, and each step's one line, with whether it failed. What a step was given and what it printed stay with the chat.
 */
export function sharedView(events) {
  const list = (Array.isArray(events) ? events : []).filter((e) => e && typeof e === "object"), ends = new Map(list.filter((e) => e.type === "result" && e.id).map((e) => [e.id, e])), said = (e) => typeof e.text === "string", out = [];
  for (const e of list) {
    if (e.type === "user" && said(e)) out.push({ type: "user", at: e.at, text: e.text });
    else if ((e.type === "text" || e.type === "done") && said(e) && e.quiet !== true) out.push({ type: e.type, at: e.at, text: e.text });
    else if (e.type === "chatmsg") out.push({ type: "chatmsg", at: e.at, from: e.from, kind: e.kind, text: e.text });
    else if (e.type === "note" && said(e) && !e.ctxUsage && !e.cronView && !e.wfView && !e.loopUse) out.push({ type: "note", at: e.at, text: e.text });
    else if (e.type === "bash") {
      const r = ends.get(e.id); if (r && r.ran === false) continue;
      out.push({ type: "bash", at: e.at, ...(e.verb ? { verb: e.verb } : {}), ...(e.tool ? { tool: e.tool } : {}), ...(e.failed === true || (r && Number(r.code) > 0 && !r.background) ? { failed: true } : {}), command: String(e.command || e.tool || "").split("\n")[0].slice(0, 200) });
    }
  }
  return out;
}
export const readSnapshot = (bucket, uid, id) => getJson(bucket, key(uid, id, "shared.json"), null);
export const saveSnapshot = (bucket, uid, id, snap) => putJson(bucket, key(uid, id, "shared.json"), snap);
export const dropSnapshot = (bucket, uid, id) => bucket.delete(key(uid, id, "shared.json"));
