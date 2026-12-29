// WHAT A CONNECTOR GAVE BACK AFTER ITS CARD'S "ALLOW" (2026-12-29). A Mate's tool on Always allow runs on the Mate's computer, which keeps its
// pictures, its files and a long answer as files. One allowed on its card is called by this Worker, with no computer at hand, and only the
// first part of its words went on. What else it gave now waits here, with the chat, for the Mate's next turn, which saves it on its computer the
// same way (container/coder-agent.mjs, `cardAnswer`). One for each chat: the next card's takes its place, and it goes once it was taken.

/** With more than this it doesn't fit in what a turn is started with (container/server.mjs BODY_MAX): its files stay behind, and that is said. */
export const CARD_ANSWER_MAX = 32_000_000;
export const cardAnswerKey = (uid, id) => ["coder", uid, id, "card-answer.json"].join("/");

/** The parts of an answer that only a file can hold: sounds, documents, and pictures of a kind that can't be shown. */
const filesIn = (r) => (Array.isArray(r.content) ? r.content.filter((p) => p && (p.type === "audio" || (p.type === "resource" && p.resource && typeof p.resource.blob === "string") || (p.type === "image" && !(r.images || []).some((x) => x.data === String(p.data || "").replace(/\s+/g, ""))))) : Array.isArray(r.fileBlocks) ? r.fileBlocks : []);

/**
 * Kept, when there is more to it than its words. `text`: its words when they are longer than the note about it takes, else "". `noShow`: a
 * picture in it may show what was hidden in its words, so it is only saved. → { kept, left }: `left` when it was too big to keep whole.
 */
export async function keepCardAnswer(bucket, uid, id, card, r, { app = "", text = "", noShow = false } = {}) {
  const images = Array.isArray(r.images) ? r.images : [], blocks = filesIn(r);
  if (!images.length && !blocks.length && !text) return { kept: false, left: false };
  const rec = { card, app, ...(text ? { text } : {}), ...(images.length ? { images } : {}), ...(blocks.length ? { blocks } : {}), ...(noShow ? { noShow: true } : {}) };
  let s = JSON.stringify(rec), left = false;
  if (s.length > CARD_ANSWER_MAX) { left = true; s = text ? JSON.stringify({ card, app, text }) : ""; }
  if (s) await bucket.put(cardAnswerKey(uid, id), s, { httpMetadata: { contentType: "application/json" } });
  return { kept: !!s, left };
}
/** The one kept for that card, or null. */
export async function cardAnswer(bucket, uid, id, card) {
  if (!card) return null;
  const o = await bucket.get(cardAnswerKey(uid, id)).catch(() => null);
  if (!o) return null;
  try { const v = JSON.parse(await o.text()); return v && v.card === card ? v : null; } catch { return null; }
}
export async function dropCardAnswer(bucket, uid, id) { if (typeof bucket.delete === "function") await bucket.delete(cardAnswerKey(uid, id)).catch(() => {}); }
