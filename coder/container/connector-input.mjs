// WHAT AN APP'S TOOL WOULD BE GIVEN, SHORT ENOUGH FOR A CARD (2026-12-29): every field is there, a long value is cut and says how much more is
// sent, a long list says how many more, and whoever it goes to is never cut. A long letter could push a hidden copy at its end off the card.
import { EMAIL, keyOf, isWho, isLetter } from "./mate-no.mjs";

const n = (x) => x.toLocaleString("en-US"), FIELDS = 200, NAMED = 10, SCAN = 1_000_000;
/** From the longest a value and a list may be, to the shortest. */
export const CUTS = Object.freeze([[4000, 200], [2000, 100], [1000, 50], [400, 20], [150, 10], [60, 5]]);
const addresses = (t) => (t.includes("@") ? [...new Set(t.slice(0, SCAN).match(EMAIL) || [])] : []);
const hasWho = (v, deep = 0) => (deep > 8 ? true : typeof v === "string" ? v.length < 1000 && addresses(v).length > 0 : !!v && typeof v === "object" && Object.entries(v).some(([k, x]) => (!Array.isArray(v) && isWho(keyOf(k))) || (!isLetter(keyOf(k)) && hasWho(x, deep + 1))));
// (A list of mails is things, not people, though its name sounds like addresses; one of them with an address in it still stays. 2027-01-01)
const mailList = (k, x) => keyOf(k) === "mails" && Array.isArray(x) && x.every((y) => y && typeof y === "object" && typeof y.subject === "string");
/** `args` with every value at most `size` characters and every list at most `count` things. `hide`: takes the secrets out of a value. */
export function cutInput(args, [size, count], hide = (t) => t) {
  const cut = (v, who, deep) => {
    if (typeof v === "string") {
      const s = hide(v); if (who || s.length <= size) return s;
      const rest = s.slice(size), at = addresses(s.slice(Math.max(0, size - 200))).filter((a) => !s.slice(0, size).includes(a));
      return s.slice(0, size) + "… (" + n(rest.length) + " more characters are sent and not shown here" + (at.length ? "; addresses in them: " + at.slice(0, NAMED).join(", ") + (at.length > NAMED ? " and " + n(at.length - NAMED) + " more" : "") : "") + ")";
    }
    if (!v || typeof v !== "object" || deep > 30) return v;
    if (Array.isArray(v)) {
      const keep = v.filter((x, i) => who || i < count || hasWho(x)), less = v.length - keep.length;
      return [...keep.map((x) => cut(x, who, deep + 1)), ...(less ? ["… (" + n(less) + " more " + (less === 1 ? "is" : "are") + " sent and not shown here)"] : [])];
    }
    const all = Object.entries(v), kept = all.filter(([k, x], i) => who || i < FIELDS || (isWho(keyOf(k)) && !mailList(k, x)) || hasWho(x)), less = all.length - kept.length;
    return Object.fromEntries([...kept.map(([k, x]) => [k, cut(x, !isLetter(keyOf(k)) && (who || (isWho(keyOf(k)) && !mailList(k, x))), deep + 1)]), ...(less ? [["…", n(less) + " more fields are sent and not shown here"]] : [])]);
  };
  return cut(args, false, 0);
}
/** The first text of `args` that fits `max`, else the shortest. `write(args)`: the text. */
export function fitInput(args, max, write, hide) {
  const had = new Map(), once = hide && ((v) => { if (!had.has(v)) had.set(v, hide(v)); return had.get(v); });
  let t = write(args); for (const c of CUTS) { if (t.length <= max) break; t = write(cutInput(args, c, once)); }
  return t;
}
/**
 * For a Microsoft app's card: without Microsoft's own long number for a thing whose subject, title or name stands beside it (2027-01-01). The card never shows
 * it (`noId` in public/ask-card.js, the same rule and why it is safe), and fifty of them left no room for the subjects. `logo`: the tool's own, from our list.
 */
export function named(logo, args) {
  if (!["outlook.svg", "onenote.svg", "microsoft-to-do.svg"].includes(logo)) return args;
  const has = (v) => typeof v === "string" && !!v.trim(), bare = (v) => (Array.isArray(v) ? v.map(bare) : !v || typeof v !== "object" ? v : Object.fromEntries(Object.entries(v).filter(([k]) => k !== "id" || !(has(v.subject) || has(v.title) || has(v.name))).map(([k, x]) => [k, bare(x)])));
  return bare(args);
}
/** For a Mate's card, which shows its first lines: whom it goes to first, and a long letter last, so nobody is only found by scrolling past it. */
export function whoFirst(args) {
  const all = args && typeof args === "object" && !Array.isArray(args) ? Object.entries(args) : [], long = (x) => (typeof x === "string" ? x.length : (JSON.stringify(x) || "").length) > 200;
  if (!all.some(([, x]) => long(x))) return args;
  const place = ([k, x]) => (isWho(keyOf(k)) ? 0 : long(x) ? 2 : 1);
  return Object.fromEntries(all.map((e, i) => [place(e), i, e]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]));
}
/** What a tool is called where a person reads it: its app's own words for it, else its code name as words ("create_page" → "Create page"). The page's
 *  own (coder.js cxTitle) does the same, so a sentence and the Permissions page say one name. 2026-12-30. */
export function toolTitle(t) {
  const own = String((t && t.title) || "").trim(), code = !own || /^[^\s]*_[^\s]*$/.test(own) || /^[a-z\d]+(?:-[a-z\d]+)+$/.test(own);
  const s = own || String((t && t.name) || "").trim(), w = !code ? s : (/^[a-z]/.test(s) ? s.replace(/([a-z\d])([A-Z])/g, "$1 $2") : s).replace(/[_\-./]+/g, " ").trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : s;
}
/** What a connector is called there: one that came with a plugin ("plugin:db-tools:query") by its own name, and no ":" in any, as what follows one
 *  on a card and in a step is the tool ("Jira: Work" → "Jira Work"). 2026-12-30. */
export const appTitle = (name) => { const n = String(name || ""), s = n.replace(/^plugin:[^:]*:(?=.)/, "").replace(/\s*:+\s*/g, " ").trim(); return s || n; };
