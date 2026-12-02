/**
 * THE ARTIFACT TOOL'S LISTINGS, A PAGE AT A TIME, AND type_query (2026-12-02).
 *
 * The reference Artifact tool: `page_token` ("list only: the `next_page_token` a listing of the same scope gave, to list the
 * artifacts after it"), `after` ("list with scope 'assets' only: the `next` value from a previous listing, passed to continue
 * it") and `type_query` ("limits the listing to the types whose title or description match this text best, ignoring case; a
 * type that matches less well is left out, so a narrowed listing is not the whole catalog").
 * A token names the listing it came from (its scope) and where the next page starts; one from another listing is refused.
 */
export const ASSETS_PAGE = 100;
export const TOKEN_RE = /^[A-Za-z0-9_=-]{1,8192}$/;
export const AFTER_RE = /^[A-Za-z0-9_=-]{1,4096}$/;

export const makeToken = (scope, offset) => Buffer.from(JSON.stringify({ s: String(scope), o: offset }), "utf8").toString("base64url");
/** A token's start for this listing: → { offset } or { error }. Left out: offset 0. */
export function readToken(token, scope) {
  if (token === undefined || token === null || token === "") return { offset: 0 };
  let t = null;
  try { t = TOKEN_RE.test(String(token)) ? JSON.parse(Buffer.from(String(token), "base64url").toString("utf8")) : null; } catch { t = null; }
  if (!t || typeof t !== "object" || !Number.isInteger(t.o) || t.o < 0) return { error: "error: that token is not one a listing gave; list again without it to start from the first page" };
  if (t.s !== String(scope)) return { error: "error: that token came from another listing (" + String(t.s).slice(0, 40) + "); pass it only to a listing of the same scope" };
  return { offset: t.o };
}
/** One page of `rows`: → { rows, next } (next: the token for the rest, or ""). */
export function onePage(rows, scope, offset, limit) {
  const got = rows.slice(offset, offset + limit);
  return { rows: got, next: offset + got.length < rows.length ? makeToken(scope, offset + got.length) : "" };
}

/** The types that match `q` best (title/name or description, ignoring case); the ones that match less well are left out. */
export function matchTypes(rows, q) {
  const words = String(q || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return rows;
  const score = (r) => { const hay = (String(r.name || r.title || "") + " " + String(r.description || "") + " " + String(r.id || "")).toLowerCase(); return words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0); };
  const scored = rows.map((r) => [r, score(r)]);
  const best = Math.max(0, ...scored.map(([, s]) => s));
  return best ? scored.filter(([, s]) => s === best).map(([r]) => r) : [];
}
