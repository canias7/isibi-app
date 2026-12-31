// SENDING MONEY (2026-12-27, the Permissions page's row "Send money", key `transfer`): to a person, or between accounts: Zelle, Venmo, Cash App,
// PayPal to a person, a bank transfer, a wire, crypto to an address, topping up or withdrawing from a wallet. Paying a shop or a bill is "Buy or
// pay". The check (gloopy-check.mjs) says that a step does it, who gets it, how much and from where. Here: whether the person's own words gave both
// who and how much (else it asks on Always allow too), the card's words, and commands that send money by themselves.
import { amountsIn, parseMoney, CURRENCIES } from "./gloopy-shop.mjs";

const one = (t, n) => { const s = String(t == null ? "" : t).replace(/[\p{Cf}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const fold = (t) => String(t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** The check's `money`, within limits: { to, amount, from } or null. */
export function cleanMoneyStep(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return null;
  const v = { to: one(m.to, 120), amount: one(m.amount, 40), from: one(m.from, 80) }, none = /^(?:unknown|none|not (?:shown|clear|known|given|stated)|n\/?a|-|\?)$/i;
  for (const k of Object.keys(v)) if (none.test(v[k])) v[k] = "";
  return v.to || v.amount || v.from ? v : null;
}
/** Every amount said in words of the person's own, as plain numbers: "$1,200.50", "50 euros", "2k". */
function numbersIn(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/(?<![\p{L}\d.,])(?:[$€£¥₹₿]|[A-Z]{1,3}[$€£]?)?\s?(\d[\d.,'’\u00a0]*\d|\d)\s?(k\b)?/gu)) {
    let n = m[1].replace(/['’\u00a0]/g, ""); const last = Math.max(n.lastIndexOf("."), n.lastIndexOf(",")), tail = last < 0 ? 0 : n.length - last - 1;
    n = last >= 0 && (tail !== 3 || /^0[.,]/.test(n)) ? n.slice(0, last).replace(/[.,]/g, "") + "." + n.slice(last + 1) : n.replace(/[.,]/g, "");
    if (Number.isFinite(Number(n))) out.add(Number(n) * (m[2] ? 1000 : 1));
  }
  return out;
}
const COMMON = new Set("the and for from with account accounts bank wallet card checking savings current money transfer send payment his her their friend mr mrs ms inc llc ltd".split(" "));
/**
 * WHETHER THE PERSON'S OWN WORDS GAVE BOTH who gets it and how much. The check's word for it is not enough: the amount has to be a number they
 * wrote, and the name (its every word but the common ones; of a name that a site shows longer, at least the first), the address or the handle has to be in the same messages.
 */
export function gaveBoth(money, words) {
  if (!money || !money.to || !money.amount) return false;
  const said = (Array.isArray(words) ? words : [words]).map(String).filter(Boolean), all = fold(said.join("\n")), want = [...numbersIn(money.amount)];
  if (want.length !== 1 || !(want[0] > 0) || !said.some((t) => numbersIn(t).has(want[0]))) return false;
  const has = (w) => new RegExp("(?<![\\p{L}\\p{N}])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}])", "u").test(all), to = fold(money.to);
  // (An address, a phone number or a handle: the very one.)
  const ids = to.match(/[^\s(),]+@[^\s(),]+|[@$][\w.-]{2,}|\+?\d[\d ()-]{6,}\d|\b(?:0x[0-9a-f]{20,}|bc1[0-9a-z]{20,}|[a-z0-9]{26,})\b/g) || [];
  if (ids.length) return ids.some((x) => all.replace(/[\s()-]/g, "").includes(x.replace(/[\s()-]/g, "")));
  const parts = to.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1), own = parts.filter((w) => !COMMON.has(w));
  return own.length ? has(own[0]) : parts.length > 0 && parts.every(has);
}
/** The card: who gets it, how much, from where, and that it often can't be taken back. `again`: when the same was sent before. */
export function moneyCard({ who: mate = "Mate", money = null, step = "", site = "", again = "" } = {}) {
  const m = money || {}, how = one(m.amount, 40), who = one(m.to, 120);
  return {
    kind: "money", title: "Send " + (how || "money") + (who ? " to " + who : "") + "?",
    lines: [
      ...(!who || !how ? [mate + " can’t tell " + (!who && !how ? "who gets it, or how much" : !who ? "who gets it" : "how much it is") + ". Look at the page first."] : []),
      ...(m.from ? ["From: " + one(m.from, 80)] : []), ...(site || step ? [(step ? one(step, 300) : "") + (site ? (step ? " on " : "On ") + one(site, 100) : "")] : []),
      ...(again ? [again] : []), "Money sent this way often can’t be taken back.",
    ],
    yes: "Send", no: "Don’t send",
  };
}
/**
 * WHAT A STEP THROUGH A CONNECTED APP COSTS (2026-12-29), for the person's spending limits: { amount, currency } or null, where the call itself doesn't
 * plainly say it. `money`: what the check read. Its amount counts only when the call holds that very number as the whole price: never the price of one
 * of several, nor a sum of its own. Without it (a live page's button has no check), what the call says alone. A plain 5000 beside "usd" may be cents: not known.
 */
const WHOLE = /total|amount|sum\b|charge|budget|value/i, ONE = /price|cost|fee|fare/i, EACH = /unit|each|per_?|tax|tip|discount|shipping|saved?|min|max/i, CENTS = /cents?$|minor|pence/i, 
  // (How many of it, in any of its usual words; what comes on top of a price. Beside the price of one, the whole isn't known. 2026-12-31.)
  MANY = /^(?:(?:num(?:ber)?|no|total)_?(?:of_?)?|\w+_(?=quantity|qty|count))?(?:quantity|qty|count|units?|nights|days|weeks|months|hours|seats|tickets|persons?|people|guests|adults|child(?:ren)?|kids|passengers|travell?ers|rooms|items|pieces|copies|licen[cs]es)$/i,
  MORE = /^(?:\w+_)?(?:tip|gratuity|shipping|postage|delivery|tax)(?:_(?:amount|cost|price|fee))?$/i, SHORT = /\d\s?(?:k|m|bn)\b|\de\+?\d/i;
export function priceGiven(args, money = null) {
  const hits = [], curs = new Set(); let many = false, short = false;
  const walk = (v, k, deep, part = false) => { // (`part`: one of several in a list)
    if (deep > 8 || v === null || v === undefined) return;
    if (Array.isArray(v)) { for (const x of v.slice(0, 200)) walk(x, k, deep + 1, part || v.length > 1); return; }
    if (typeof v === "object") { for (const [n, x] of Object.entries(v).slice(0, 200)) walk(x, n, deep + 1, part); return; }
    const key = String(k).replace(/([a-z])(?=[A-Z])/g, "$1_"), t = String(v).trim();
    if (/currency/i.test(key) && CURRENCIES.includes(t.toUpperCase())) { curs.add(t.toUpperCase()); if (t === t.toLowerCase()) curs.small = true; return; }
    if (MANY.test(key) && Number(t) > 1) { many = true; return; }
    if (/^sub_?total/i.test(key)) return; // (what comes before the rest of it)
    if (MORE.test(key) && /[1-9]/.test(t)) many = true;
    if (t.length > 24 || !/\d/.test(t) || typeof v === "boolean" || !(WHOLE.test(key) || ONE.test(key))) return;
    if (SHORT.test(t)) { short = true; return; } // ("$2k" was read as $2)
    const n = parseMoney(t), bare = n ? null : /^\d[\d.,'’ ]*$/.test(t);
    if (n || bare) hits.push({ t, n, whole: WHOLE.test(key) && !EACH.test(key) && !part, cents: CENTS.test(key), round: typeof v === "number" && Number.isInteger(v) });
  };
  walk(args, "", 0);
  if (short) return null;
  const cur = curs.size === 1 ? [...curs][0] : "", as = (h) => h.n || (cur || said ? parseMoney(h.t, cur || said.currency) : null);
  const text = money && money.amount ? String(money.amount) : "", said = text ? parseMoney(text, cur) : null; if (text && !said) return null;
  const worth = (h) => { const m = as(h); return m && h.cents && !h.n ? { ...m, amount: Math.round(m.amount / 100) } : m; };
  const same = (a, b) => !!a && !!b && a.amount === b.amount && a.currency === b.currency;
  const whole = hits.filter((h) => h.whole), use = whole.length ? whole : hits.length === 1 && !many ? hits : [];
  if (said) return use.some((h) => same(worth(h), said)) ? said : null;
  const all = use.map(worth); return all.length && all.every((m) => same(m, all[0])) && !use.some((h) => h.round && curs.small && !h.cents) ? all[0] : null;
}
/**
 * HOW MONEY THROUGH AN APP WENT, by its answer: "paid", "no", or "" where that isn't known (no answer came, or an error that doesn't plainly say it
 * was refused): then it may have gone, it counts, and it is never done again by itself. (2026-12-29.)
 */
const NO_WORDS = /insufficient|not enough|declin|refus|reject|denied|not (?:allowed|permitted|authori[sz]ed|found|valid|sent|supported)|invalid|missing|required|no such|doesn.t exist|cannot|can.t|unable|over (?:the|your) limit|exceeds|blocked|not run\b/i, MAYBE_WORDS = /pending|submitted|processing|progress|queued|accepted|scheduled|may have|might have|already|tim(?:ed?|e) ?out|internal|unknown|unexpected|gateway|try again|temporar|abort|network|could not be reached|connection|did not answer|interrupted|stopped/i;
export const moneyWent = (r) => (!r ? "" : !r.isError ? "paid" : r.refused ? "no" : r.lost || MAYBE_WORDS.test(r.text) || !NO_WORDS.test(r.text) ? "" : "no");
/** A limit's words as the person reads them on a card. */
export const toYou = (t) => { const s = String(t || "").replace(/\bthe owner's\b/g, "your").replace(/\bthe owner has\b/g, "you have"); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
export const NO_PRICE = "The price isn’t known, so your spending limits can’t check it.";
export const overCard = (over) => toYou(over) + ", so it can’t go through. To let it through, raise the limit on the Permissions page first.";
/** Programs that send money by themselves, with a key or a wallet of their own (a request with a saved key is checked by itself). */
const COMMANDS = [/\bstripe\s+(?:transfers|payouts|topups)\s+create\b/i, /\b(?:bitcoin|litecoin|dogecoin)-cli\b[^\n;|&]*\b(?:sendtoaddress|sendmany|send|sendrawtransaction)\b/i, /\bsolana\s+(?:[^\n;|&]*\s)?transfer\b/i, /\bspl-token\s+(?:[^\n;|&]*\s)?transfer\b/i, /\bcast\s+send\b/i, /\bmonero-wallet-cli\b[^\n;|&]*\btransfer\b/i, /\bgeth\b[\s\S]*sendTransaction\b/i,
  /\b(?:curl|https?|xh|Invoke-RestMethod|irm|Invoke-WebRequest|iwr)\b[^\n;|&]*(?:api\.stripe\.com\/v1\/(?:transfers|payouts|topups)|api(?:-m)?\.paypal\.com\/v1\/payments\/payouts|api\.(?:wise|transferwise)\.com\/[^\s"']*(?:transfers|payments)|\/(?:payouts|transfers|withdrawals)\b)/i];
const READS = /-X\s*["']?GET\b|--request[= ]\s*["']?GET\b|(?:^|\s)(?:-G|--get|-I|--head)\s|\bstripe\s+\w+\s+(?:list|retrieve)\b|--dry-?run\b|--help\b/i, SENDS = /(?:^|\s)(?:-d|--data(?:-\w+)?|-F|--form|--json|-X\s*["']?POST|--request[= ]\s*["']?POST)|-Method\s+["']?Post|\bhttps?\s+(?:[^\s-]\S*\s+)?POST\b/i;
export function commandMoney(command) {
  const cmd = String(command || "").replace(/\b(?:echo|printf)\s+(?:"[^"]*"|'[^']*')/g, " ").replace(/(\s-m\s+)(?:"[^"]*"|'[^']*')/g, "$1x");
  const i = COMMANDS.findIndex((re) => re.test(cmd));
  if (i < 0 || READS.test(cmd) || (i === COMMANDS.length - 1 && !SENDS.test(cmd))) return null;
  const a = amountsIn(cmd)[0]; return { amount: a ? one(cmd.slice(a.at, a.at + 20).split(/\s/)[0], 20) : "", to: "", from: "" };
}
