// THE WAITING LINE, AS THE PAGE SHOWS IT (2026-12-25; public/wait-line.js): a message that waits for a cloud computer shows its number,
// which goes down as others are served, or what else it waits for. Asked by the page while one waits; it wakes nothing.
import { getJson } from "./coder-store.mjs";

const json = (o) => Response.json(o, { headers: { "cache-control": "no-store" } }), keyOf = (uid, id, f) => "coder/" + uid + "/" + id + "/" + f;
/** Two short lines: what it waits for, and what happens next. `who`: "Mate" or "Coder". */
export function lineWords({ why, place = 0, of = 0, turn = false }, who = "Coder") {
  const mate = who === "Mate", pc = mate ? "Mate’s computer" : "Your cloud computer", goes = "Your message goes out by itself.";
  if ((why === "full" || why === "accounts") && place > 0) {
    const many = Math.max(of, place);
    return [many === 1 ? "You are next in line" : "Number " + place + " of " + many + " in line", (turn ? "Others are waiting too, so everyone takes turns. " : "Every computer is busy right now. ") + goes];
  }
  return {
    full: ["Waiting for a free computer", goes], accounts: ["Waiting for a free computer", goes],
    back: [pc + " is on its way back", "It was put away while you were gone. Everything on it is kept; this takes a few minutes."],
    starting: [pc + " is starting", goes],
    offline: [mate ? "Mate’s computer is off right now" : "The cloud can’t be reached right now", "Your message goes out by itself when it is back."],
    disk: ["No room for " + (mate ? "Mate’s" : "your cloud") + " computer right now", "Your message goes out by itself when there is."],
    chats: ["Too many of your cloud chats are working", "Your message goes out when one of them is done."],
    elsewhere: ["Another of your Mates is using the computer", "Your message goes out when that is done."],
  }[why] || [pc + " is not ready yet", "It is tried again every minute. " + goes];
}
/** GET projects/<chat>/line: { waiting, why, place, of, title, sub }, or { waiting: false } once nothing of this chat waits. */
export async function lineView({ bucket, uid, id, cloud, read, who }) {
  const [meta, queue, line] = await Promise.all([getJson(bucket, keyOf(uid, id, "meta.json"), null), getJson(bucket, keyOf(uid, id, "queue.json"), []), read(bucket, uid)]);
  const mine = line.find((x) => x.id === id);
  if (!cloud || !mine || !meta || meta.status === "running" || !Array.isArray(queue) || !queue.length) return json({ ok: true, waiting: false });
  const s = await cloud.status(uid), at = { waking: "starting", back: "back" };
  // (Waiting for another of the person's own chats is not the host's to say.)
  const w = !s ? { why: "offline" } : mine.why === "chats" || mine.why === "elsewhere" ? { why: mine.why }
    : Number(s.place) > 0 ? { why: s.why === "accounts" ? "accounts" : "full", place: Number(s.place), of: Number(s.of) || 0, turn: s.turn === true }
    : { why: at[s.state] || (s.state === "away" ? "back" : ["disk", "error"].includes(mine.why) ? mine.why : "starting") };
  const [title, sub] = lineWords(w, who);
  return json({ ok: true, waiting: true, ...w, title, sub });
}
