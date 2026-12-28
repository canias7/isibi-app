// SENDING MONEY (2026-12-27, the Permissions page's row "Send money", key `transfer`): to a person, or between accounts: Zelle, Venmo, Cash App,
// PayPal to a person, a bank transfer, a wire, crypto to an address, topping up or withdrawing from a wallet. Paying a shop or a bill is "Buy or
// pay". The check (gloopy-check.mjs) says that a step does it, who gets it, how much and from where. Here: whether the person's own words gave both
// who and how much (else it asks on Always allow too), the card's words, and commands that send money by themselves.
import { amountsIn } from "./gloopy-shop.mjs";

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
