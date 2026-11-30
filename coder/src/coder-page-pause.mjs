/**
 * PAUSING CODER'S REPLIES TO PAGE COMMENTS (2026-12-01, Pages docs pass). Claude Code's artifacts page
 * (code.claude.com/docs/en/artifacts, "Let Claude reply to comments on its own"): "Press Ctrl+C once at an idle, empty prompt:
 * Claude pauses replying on every artifact your session is watching. Replies start again after you send your next message."
 * and "Stop the task in /tasks: Claude stops replying on that artifact until you ask it to resume replies there. Publishing the
 * artifact again doesn't start replies again". Coder has no Ctrl+C: "Pause all" in the Pages list header and "Pause replies" on
 * a page's ⋯ menu. While paused, Send to Coder still marks the thread as sent (so Coder can answer it when asked) but starts
 * no turn; the chats watching the page get "Comments are waiting on Page: <name>" (a notice, no wake).
 *
 * Kept: coder/<owner>/artifacts/comment-pause.json { all: at | 0, pages: { <id>: at } }.
 */
const key = (owner) => ["coder", owner, "artifacts", "comment-pause.json"].join("/");
const PAGE_ID = /^p[a-z0-9]{10}$/;
export async function readPause(bucket, owner) {
  const o = await bucket.get(key(owner));
  let v = null;
  if (o) { try { v = JSON.parse(await o.text()); } catch { v = null; } }
  const pages = v && v.pages && typeof v.pages === "object" && !Array.isArray(v.pages) ? Object.fromEntries(Object.entries(v.pages).filter(([k, t]) => PAGE_ID.test(k) && Number(t) > 0)) : {};
  return { all: v && Number(v.all) > 0 ? Number(v.all) : 0, pages };
}
const save = (bucket, owner, v) => bucket.put(key(owner), JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
/** Whether Coder's replies on this page are paused (for this page, or for all of the owner's pages). */
export async function repliesPaused(bucket, owner, id) {
  const v = await readPause(bucket, owner);
  return v.all > 0 || !!v.pages[id];
}
/** Pause or resume one page's replies. Stays until resumed (publishing again does not resume it). */
export async function setPagePause(bucket, owner, id, on, now = Date.now()) {
  if (!PAGE_ID.test(String(id || ""))) return null;
  const v = await readPause(bucket, owner);
  if (on) v.pages[id] = now; else delete v.pages[id];
  await save(bucket, owner, v);
  return v;
}
/** Pause or resume every page's replies. A pause of all ends with the owner's next message (resumeAllOnMessage). */
export async function setAllPause(bucket, owner, on, now = Date.now()) {
  const v = await readPause(bucket, owner);
  v.all = on ? now : 0;
  await save(bucket, owner, v);
  return v;
}
/** The owner sent a message of their own: "Replies start again after you send your next message." -> true when it resumed. */
export async function resumeAllOnMessage(bucket, owner) {
  const v = await readPause(bucket, owner);
  if (!v.all) return false;
  v.all = 0;
  await save(bucket, owner, v);
  return true;
}
