/**
 * EVERY KEY SHAPE CODER KNOWS, HIDDEN IN A TEXT THAT IS ABOUT TO LEAVE (2026-12-22, findings FO9 and FO19): a feedback report's
 * title, area, details and conversation, and an onboarding guide shared by link. The two lists Coder already had, together:
 * what the chat hides (coder-checks.mjs KEYISH) and the secret scan's rules (coder-secretscan.mjs), and private key blocks.
 *
 * Used in three places, so a key is hidden before it leaves and again where it arrives:
 *   the page (public/coder-hidekeys.js, made from this file by make-hidekeys.mjs: run it after changing either list),
 *   the agent on the person's computer (coder-plugins.mjs), and Coder's Worker (src/coder-plugins.mjs).
 */
import { KEYISH } from "./coder-checks.mjs";
import { SECRET_RULES } from "./coder-secretscan.mjs";

/** What stands where a key was. */
export const HIDDEN_KEY = "[hidden]";
/** The rules as plain data, [source, flags], so the page's copy can carry them. */
export const KEY_RULES = Object.freeze([...KEYISH, ...SECRET_RULES.map((r) => r.re)].map((re) => Object.freeze([re.source, re.flags.includes("g") ? re.flags : re.flags + "g"])));

/**
 * Makes the hider: (text) → { text, count }. It uses nothing outside itself but `rules` and `mark`, as the page's copy is its own
 * source text (Function.toString).
 */
export function keyHider(rules, mark) {
  // (A rule an old browser can't read is left out there; the Worker still has it.)
  const res = rules.map(([source, flags]) => { try { return new RegExp(source, flags); } catch (e) { return null; } }).filter(Boolean);
  const begin = "-----BEGIN[ A-Z0-9_-]{0,100}?PRIVATE KEY(?: BLOCK)?-----", end = "-----END[ A-Z0-9_-]{0,100}?PRIVATE KEY(?: BLOCK)?-----";
  // (A whole key block, or one cut off before its END line: its lines of key letters.)
  const blocks = [new RegExp(begin + "(?=[\\s\\S]{64})(?:(?!-----BEGIN)[\\s\\S])*?" + end, "gi"), new RegExp(begin + "(?:(?:\\s|\\\\n|\\\\r)*[A-Za-z0-9+/=]{20,})+", "gi")];
  const pass = (given) => {
    let text = given, count = 0;
    for (const re of blocks) text = text.replace(re, () => { count++; return mark; });
    // (A rule also takes the quote or line end after its key: only the key itself is replaced. Twice, for two keys with one
    // line end between them.)
    for (const re of res) for (let k = 0; k < 2; k++) text = text.replace(re, (all, key) => { count++; return typeof key === "string" && key ? all.replace(key, () => mark) : mark; });
    return { text, count };
  };
  return (value) => {
    const given = String(value == null ? "" : value), seen = pass(given);
    // (A key split by characters that don't show: looked for again without them, and only then are they dropped.)
    if (!/[^\t\n\r\x20-\x7e]/.test(given)) return seen;
    const bare = given.replace(/[\p{Cf}\p{Co}\p{Cs}\p{DI}\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/gu, "");
    if (bare === given) return seen;
    const again = pass(bare);
    return again.count > seen.count ? again : seen;
  };
}
/** (text) → { text, count }: every key hidden, and how many there were. */
export const hideKeys = keyHider(KEY_RULES, HIDDEN_KEY);
