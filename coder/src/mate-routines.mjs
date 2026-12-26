// ROUTINES A MATE SUGGESTS, IN THE CLOUD (2026-12-25; the tool: container/mate-social.mjs): its card waits here for the person's Add or
// Dismiss. Nothing is ever set by the suggestion itself. One open at a time in the account; an idea dismissed is not offered again.
//   coder/<uid>/gloopy/routines.json   { open: { id, chat, spec, at } | null, dismissed: [{ text, at }] }
import { getJson, updateJson, StoreError } from "./coder-store.mjs";
import { changeSchedules, addSchedule } from "./gloopy-schedules.mjs";
import { cleanSchedule } from "../container/gloopy-schedule.mjs";
import { sameIdea } from "../container/mate-core.mjs";

const keyOf = (uid) => "coder/" + uid + "/gloopy/routines.json", OPEN_MS = 7 * 24 * 60 * 60 * 1000, KEEP = 100;
const clean = (d, now) => ({ open: d && d.open && now - Number(d.open.at) < OPEN_MS ? d.open : null, dismissed: d && Array.isArray(d.dismissed) ? d.dismissed : [] });
const eventsKey = (uid, id) => "coder/" + uid + "/" + id + "/events.json";
/** What a turn is told: whether one is open, and what was dismissed. */
export async function routinesForTurn(bucket, uid, off, now = Date.now()) { const d = clean(await getJson(bucket, keyOf(uid), null), now); return { open: !!d.open, no: d.dismissed.map((x) => x.text).slice(-60), ...(off ? { off: true } : {}) }; }
/** One suggested in a turn, kept: false when it may not be (another is open, or it was dismissed before), and then its card is not shown. */
export async function keepRoutine(bucket, uid, chat, r, now = Date.now()) {
  const spec = cleanSchedule(r); if (!spec || !/^r[a-z0-9]{10}$/.test(String(r.id))) return false;
  let ok = false;
  await updateJson(bucket, keyOf(uid), (was) => {
    const d = clean(was, now); ok = !d.open && !d.dismissed.some((x) => sameIdea(x.text, spec.name + " " + spec.task) || sameIdea(x.text, spec.name));
    return ok ? { ...d, open: { id: r.id, chat, spec, at: now } } : undefined;
  });
  return ok;
}
/** POST /gloopy/routines { id, do: "add" | "dismiss" } → { status, body }. The answer is also kept in the chat, under the card. */
export async function answerRoutine(bucket, user, b, now = Date.now()) {
  const uid = user.id, say = (status, body) => ({ status, body });
  if (!["add", "dismiss"].includes(b.do)) return say(400, { error: "Give do: add or dismiss." });
  const d = clean(await getJson(bucket, keyOf(uid), null), now), o = d.open;
  if (!o || o.id !== b.id) return say(409, { error: "That suggestion is over." });
  // (Taken first: of two presses at the same moment one adds it.)
  const mine = await updateJson(bucket, keyOf(uid), (was) => { const x = clean(was, now); return x.open && x.open.id === o.id && !(now - Number(x.open.taken) < 60_000) ? { ...x, open: { ...x.open, taken: now } } : undefined; });
  if (!mine.wrote) return say(409, { error: "That suggestion is over." });
  if (b.do === "add") {
    try { await changeSchedules(bucket, uid, user.email, (sd) => { addSchedule(sd, o.spec, now, o.chat); }); } catch (e) {
      await updateJson(bucket, keyOf(uid), (was) => { const x = clean(was, now); if (!x.open || x.open.id !== o.id) return undefined; const { taken: _t, ...open } = x.open; return { ...x, open }; });
      if (e instanceof StoreError) throw e;
      return say(409, { error: String((e && e.message) || "That did not work.").replace(/^./, (c) => c.toUpperCase()).replace(/\.?$/, ".") });
    }
  }
  await updateJson(bucket, keyOf(uid), (was) => { const x = clean(was, now); return { open: x.open && x.open.id === o.id ? null : x.open, dismissed: b.do === "dismiss" ? [...x.dismissed, { text: o.spec.name + " " + o.spec.task.slice(0, 300), at: now }].slice(-KEEP) : x.dismissed }; });
  const ev = { at: now, type: "routine_done", id: o.id, did: b.do };
  await updateJson(bucket, eventsKey(uid, o.chat), (l) => (Array.isArray(l) ? [...l, ev] : undefined));
  return say(200, { ok: true, event: ev });
}
/** A deleted Mate's open suggestion goes with it. */
export const routineGone = (bucket, uid, chat) => updateJson(bucket, keyOf(uid), (d) => (d && d.open && d.open.chat === chat ? { ...d, open: null } : undefined));
