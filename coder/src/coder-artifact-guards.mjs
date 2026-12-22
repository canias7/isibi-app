/**
 * PUBLISH GUARDS (pages B, 2026-12-07; owner-approved list, the way Claude Code's Artifact tool behaves):
 * - a publish retried after a dropped connection carries the same key (`idem`) and gets the first one's answer back, so no
 *   second version is made (an idempotency key);
 * - a publish rate limit per account: when it is hit nothing is published, and the answer says so and when to try again;
 * - an update that was turned away (a newer version) and is then sent again unchanged, byte for byte, from the same chat, is
 *   refused: the AI must merge its changes onto the live version it was handed, not resend (Claude Code: "Claude merges its
 *   changes onto the newer content that the rejection hands it"; "never resends the refused content unchanged").
 */
export const PUBLISH_RATE = Object.freeze({ max: 20, windowMs: 60_000 });
export const IDEM_MS = 10 * 60_000;
const IDEM_OK = /^[A-Za-z0-9._:-]{8,120}$/;

const rateKey = (uid) => "coder/" + uid + "/artifacts/guards/publish-times.json";
const idemKey = (uid, k) => "coder/" + uid + "/artifacts/guards/idem/" + k.replace(/[^A-Za-z0-9._-]/g, "_") + ".json";
async function getJson(bucket, key) { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } }
const putJson = (bucket, key, v) => bucket.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });

/** The page's hash (sha-256 hex), to tell an unchanged resend. */
export async function contentHash(html, bytes = null) {
  const d = await crypto.subtle.digest("SHA-256", bytes || new TextEncoder().encode(String(html || "")));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The words when the limit is hit. */
export const rateLimitedText = (s) => "error: publishing is rate limited: too many publishes in the last minute. Nothing was published. Try again in " + s + " second" + (s === 1 ? "" : "s") + ".";

/** → null to go on, or the refusal when the last minute's publishes reached the limit. */
export async function publishRateProblem(bucket, uid, now = Date.now()) {
  const was = await getJson(bucket, rateKey(uid));
  const recent = (Array.isArray(was) ? was : []).filter((t) => Number.isFinite(t) && t > now - PUBLISH_RATE.windowMs && t <= now);
  if (recent.length >= PUBLISH_RATE.max) {
    const s = Math.max(1, Math.ceil((Math.min(...recent) + PUBLISH_RATE.windowMs - now) / 1000));
    return { error: rateLimitedText(s), rateLimited: true, retryAfter: s };
  }
  return null;
}
/** Counts a publish that went out (only those: a refused one counts for nothing and leaves nothing kept). */
export async function countPublish(bucket, uid, now = Date.now()) {
  const was = await getJson(bucket, rateKey(uid));
  await putJson(bucket, rateKey(uid), [...(Array.isArray(was) ? was : []).filter((t) => Number.isFinite(t) && t > now - PUBLISH_RATE.windowMs && t <= now), now]);
}

/** A publish already answered under this key (within IDEM_MS): its answer, marked replayed; else null. */
export async function idemAnswer(bucket, uid, key, now = Date.now()) {
  if (typeof key !== "string" || !IDEM_OK.test(key)) return null;
  const was = await getJson(bucket, idemKey(uid, key));
  if (!was || !(Number(was.at) > now - IDEM_MS) || !was.answer) return null;
  return { ...was.answer, replayed: true };
}
export async function keepIdem(bucket, uid, key, answer, now = Date.now()) {
  if (typeof key !== "string" || !IDEM_OK.test(key) || !answer || !answer.ok) return;
  await putJson(bucket, idemKey(uid, key), { at: now, answer });
}

/** The refusal of an unchanged resend after a turned-away update. */
export const UNCHANGED_RESEND = "error: this is the same content the update that was just turned away sent, unchanged. Nothing was published. Merge your changes onto the live version that refusal handed you (read it again if you need to), then publish the merged file; pass force: true only if the owner explicitly said to discard the newer version.";
