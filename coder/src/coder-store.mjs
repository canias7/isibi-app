// THE WORKER'S STORAGE HELPERS (2026-12-13, the audit's data-loss fixes).
//
// The bucket holds everything as JSON files, and most changes are "read the file, change it, write it back". Two things made
// that lose data:
//   1. a read helper that answered "empty" for ANY failed read, so a short storage error looked like "nothing saved yet" and
//      the next write replaced the whole file with only the new part (a chat's steps, the list of desktop sign-ins, the day's
//      count of AI calls);
//   2. no check that the file had not changed between the read and the write, so the later of two writers undid the other.
//
// Here: `getJson` answers the fallback ONLY when the file is truly not there and throws for anything else; `updateJson` does
// the read-change-write with R2's conditional write (the file must still be at the version that was read) and tries again
// when another writer got in first. A caller that cannot read must fail, never write.

const JSON_TYPE = { httpMetadata: { contentType: "application/json" } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A storage read or write that failed: `code` "read" (could not be read), "bad" (not JSON), "busy" (kept changing), "write" (the write failed). */
export class StoreError extends Error {
  constructor(code, key, cause) {
    super("storage " + code + ": " + key + (cause && cause.message ? " (" + cause.message + ")" : ""));
    this.name = "StoreError";
    this.code = code;
    this.key = key;
  }
}
/** What the page and the runner are told when storage fails: plain words, and "try again". */
export const STORE_TROUBLE = "Coder's storage is having trouble. Try again in a minute.";

/** The file's value and version: `{ value, etag, httpEtag, found }`. Throws StoreError unless the file is simply not there. */
export async function readJson(bucket, key, fallback = null) {
  let o;
  try { o = await bucket.get(key); } catch (e) { throw new StoreError("read", key, e); }
  if (!o) return { value: fallback, etag: "", httpEtag: "", found: false };
  let text;
  try { text = await o.text(); } catch (e) { throw new StoreError("read", key, e); }
  let value;
  try { value = JSON.parse(text); } catch (e) { throw new StoreError("bad", key, e); }
  const etag = typeof o.etag === "string" ? o.etag : "";
  return { value, etag, httpEtag: typeof o.httpEtag === "string" && o.httpEtag ? o.httpEtag : etag ? '"' + etag + '"' : "", found: true };
}

/** The file's value; `fallback` (null) only when it is not there. Any other failure throws: never taken for "empty". */
export async function getJson(bucket, key, fallback = null) {
  return (await readJson(bucket, key, fallback)).value;
}

/** Whether a write's error says the bucket itself has no conditional writes (not that this write failed). */
export const condUnsupported = (e) => e instanceof TypeError || /\bonlyIf\b|conditional|precondition.*not (?:supported|implemented)|unsupported|not supported|not implemented/i.test(String((e && e.message) || e));

/** Write the file whole. */
export const putJson = (bucket, key, value) => bucket.put(key, JSON.stringify(value), JSON_TYPE);

/**
 * Read, change, write back, safely. `fn(value, found)` is given the file's value (`fallback` when it is not there) and
 * answers the new value, or `undefined` to leave the file alone. It may run more than once, so it must only work from what
 * it is given. The write goes through only if the file is still the version that was read; when another writer got in
 * first, it is read and changed again (`tries` times in all). Answers `{ value, wrote }`.
 * Throws StoreError: "read"/"bad" when the file could not be read (nothing is written), "busy" when it kept changing,
 * "write" when the write itself failed (it is never made again without its condition).
 */
export async function updateJson(bucket, key, fn, { fallback = null, tries = 5, pause = 15 } = {}) {
  for (let i = 0; i < tries; i++) {
    const was = await readJson(bucket, key, fallback);
    const next = await fn(was.value, was.found);
    if (next === undefined) return { value: was.value, wrote: false };
    const text = JSON.stringify(next);
    // (The Headers form, as the sign-in counters use against the live bucket: If-Match on the version read, or
    // If-None-Match: * for "must not be there yet". A bucket that gives no version gets an ordinary write.)
    const onlyIf = was.found ? (was.httpEtag ? new Headers({ "if-match": was.httpEtag }) : null) : new Headers({ "if-none-match": "*" });
    let wrote;
    try { wrote = await bucket.put(key, text, onlyIf ? { ...JSON_TYPE, onlyIf } : JSON_TYPE); }
    catch (e) {
      // ONLY A BUCKET THAT HAS NO CONDITIONAL WRITES gets the ordinary write (the read was good, so it loses nothing that was
      // read). Any other error of the write (the network, a storage error) fails the save: before, every thrown error was
      // taken for "no conditional writes", and the plain write that followed undid whatever another writer had just saved
      // (the reliability audit, 2026-12-13).
      if (!onlyIf) throw new StoreError("write", key, e);
      if (!condUnsupported(e)) throw new StoreError("write", key, e);
      try { await bucket.put(key, text, JSON_TYPE); } catch (e2) { throw new StoreError("write", key, e2); }
      return { value: next, wrote: true };
    }
    if (wrote !== null) return { value: next, wrote: true };
    if (pause > 0) await wait(pause * (i + 1) + Math.floor(Math.random() * pause));
  }
  throw new StoreError("busy", key);
}
