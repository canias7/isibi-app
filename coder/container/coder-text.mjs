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
/** A MATE'S CHECKLIST (its todo tool) AS IT WAS GIVEN (2026-12-26): { items, said } or { error }. A list that could not be read had emptied the owner's one, and Mate was told they saw it. */
export const TODO_MOST = 30, TODO_CHARS = 200;
export function checklistFrom(args, scrub = (s) => s) {
  let l = args && args.items;
  if (typeof l === "string") { try { l = JSON.parse(l); } catch { l = l.split("\n").map((x) => x.trim()).filter(Boolean); } }
  if (l && typeof l === "object" && !Array.isArray(l)) l = [l];
  if (!Array.isArray(l)) return { error: "error: give items: the whole list, each with its text and status. The owner's checklist is as it was." };
  const words = (x) => (typeof x === "string" ? x : x && typeof x === "object" ? [x.text, x.content, x.title, x.task].find((v) => typeof v === "string" && v.trim()) || "" : "");
  const stateOf = (x) => { const s = String((x && x.status) || "").toLowerCase().replace(/[\s-]+/g, "_"); return ["done", "completed", "complete", "finished"].includes(s) ? "done" : ["in_progress", "doing", "active", "started"].includes(s) ? "in_progress" : "pending"; };
  const all = l.map((x) => ({ text: scrub(words(x)).trim(), status: stateOf(x) })), good = all.filter((x) => x.text);
  if (l.length && !good.length) return { error: "error: each item needs its text. The owner's checklist is as it was." };
  const notes = [good.length < all.length ? (all.length - good.length) + " without text left out" : "", good.length > TODO_MOST ? "only the first " + TODO_MOST + " of " + good.length + ": put steps together" : "", good.slice(0, TODO_MOST).some((x) => [...x.text].length > TODO_CHARS) ? "steps longer than " + TODO_CHARS + " characters are cut" : ""].filter(Boolean);
  return { items: good.slice(0, TODO_MOST).map((x) => ({ ...x, text: [...x.text].slice(0, TODO_CHARS).join("") })), said: (good.length ? "ok: the owner sees the checklist" : "ok: the checklist is empty now") + (notes.length ? " (" + notes.join("; ") + ")" : "") };
}

export const MENTIONS_MAX = 100;
/** The paths a message @-mentions: for the agent, which reads them into the message, and the Worker's fileMentions, which names them in a note; at most MENTIONS_MAX. */
export function mentionedPaths(text) {
  // Letters (of any language), digits and . _ - / plus the ( ) [ ] + ~ @ , that real paths have (Next.js's app/(auth)/page.tsx,
  // pages/[id].tsx). Any other path, one with a space or a file such as Makefile, in quotes: @"docs/cart design.md", as the page's
  // @ list writes it (before, picking one from that list read nothing, and said nothing). A helper's or a chat's name is no path.
  const W = "\\p{L}\\p{N}\\p{M}_", C = "()\\[\\]+~@,";
  const re = new RegExp('(?:^|\\s)@(?:"([^"\\n]{1,1000})"|([' + W + "." + C + "\\/\\-]+\\.[" + W + "]+|[" + W + C + "\\-]+\\/[" + W + "." + C + "\\/\\-]*))", "gu");
  const found = [...String(text || "").matchAll(re)].map((m) => (m[1] === undefined ? tidyPath(m[2]) : / \((?:agent|chat)\)$/.test(m[1]) ? "" : m[1].trim()));
  return [...new Set(found.filter((p) => p && !p.split("/").includes("..")))].slice(0, MENTIONS_MAX);
}
/** A path's end without the full stop, comma or unmatched bracket of the sentence around it ("(and @lib/)"). */
export function tidyPath(p) {
  p = String(p).replace(/[.,]+$/, "");
  for (const [o, c] of [["(", ")"], ["[", "]"]]) while (p.endsWith(c) && p.split(c).length > p.split(o).length) p = p.slice(0, -1).replace(/[.,]+$/, "");
  return p;
}
