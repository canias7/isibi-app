/**
 * SAFE TEXT AND NUMBERS FROM A TOOL CALL'S INPUT (2026-11-19): a value that cannot become text, like {"toString":1}, is
 * never let throw. Text stays as it is; anything else is its JSON, or "" when even that fails.
 */
export function asText(v) {
  if (typeof v === "string") return v;
  if (v === undefined || v === null) return "";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try { const j = JSON.stringify(v); return typeof j === "string" ? j : ""; } catch { return ""; }
}
/** A number from a tool's input: a number, or text of one; NaN otherwise (never a throw). */
export const asNumber = (v) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN);

/** The longest name a disk keeps, in bytes, with room for " (99)" when the name is there already. */
export const NAME_BYTES = 240;
/**
 * A FILE'S NAME CUT TO FIT (2026-12-25): at most `chars` characters and NAME_BYTES bytes, its ending kept and no letter or emoji cut
 * in half ("report….pdf" stays a PDF; 100 Chinese letters are 300 bytes, more than any disk takes).
 */
export function fitName(name, chars = 120, bytes = NAME_BYTES) {
  const n = String(name ?? "").toWellFormed(), size = (s) => new TextEncoder().encode(s).length;
  if (n.length <= chars && size(n) <= bytes) return n;
  const ext = (/\.[A-Za-z0-9]{1,10}$/.exec(n) || [""])[0]; let stem = "", len = ext.length, big = ext.length;
  for (const c of n.slice(0, n.length - ext.length)) { len += c.length; big += size(c); if (len > chars || big > bytes) break; stem += c; }
  return stem.trim() + ext;
}
