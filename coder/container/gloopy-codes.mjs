// SIGN-IN CODES FROM EMAIL (2026-12-27; the row "Get sign-in codes from email" on Mate's Permissions page, key t_codes).
//
// A site a Mate is signing in to for its person emails a one-time code. Always allow: Mate's app finds that site's newest email through
// a connected email connector and types the code into the page itself; the AI is never given it. Ask: a card first. Never: the person
// types it on the private card. On Ask and Never, codes in what Mate reads from email are blanked before the AI sees them.
//
// Whatever the row says, some codes are only ever the person's: a bank's or another money account's, the email account's own, and
// those for changing a password or how an account is secured (`theirs`, `purposeOf`).
//
// This file has the rules and the reading, with no AI call and no Node APIs (the Worker loads it too). The steps are in
// coder-agent.mjs (sign_in, code_ref); typing it in is each browser's own fillCode.

import { findTool, ownList, ownMail } from "./gloopy-watch.mjs";

/** An email older than this is never used; one this fresh is used at once, an older one only when no newer comes in SETTLE_MS. */
export const CODE_AGE_MS = 10 * 60_000, FRESH_MS = 2 * 60_000, SETTLE_MS = 12_000;
/** How long an email is waited for, and how often it is looked for. */
export const CODE_WAIT_MS = 40_000, CODE_EVERY_MS = 4000;
const READS_MOST = 3;

/** The row's choice with "Sign in with saved logins" over it: Never there is Never here. */
export const codesMode = (perms) => (!perms || perms.login === "deny" ? "deny" : ["allow", "ask", "deny"].includes(perms.t_codes) ? perms.t_codes : "ask");

// ── WHOSE SITE IT IS ──
const hostOf = (s) => { const t = String(s || "").trim().toLowerCase(); try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(t) ? t : "https://" + t).hostname.replace(/\.$/, ""); } catch { return ""; } };
/** Names many people share, each with a site of their own: only the very same address is the same site there. */
const SHARED = /(?:^|\.)(?:github\.io|gitlab\.io|web\.app|firebaseapp\.com|appspot\.com|run\.app|pages\.dev|workers\.dev|netlify\.app|vercel\.app|herokuapp\.com|onrender\.com|fly\.dev|glitch\.me|repl\.co|replit\.app|blogspot\.com|wordpress\.com|wixsite\.com|weebly\.com|webflow\.io|myshopify\.com|azurewebsites\.net|cloudfront\.net|amazonaws\.com|surge\.sh|gofarther\.app)$/;
/** shop.example.co.uk is example.co.uk: the name somebody registered. */
export function siteName(host) {
  const h = hostOf(host), l = h.split(".");
  if (!h || /^[\d.]+$/.test(h) || h.includes("[") || l.length < 2 || SHARED.test(h)) return h;
  return l.slice(l.length > 2 && l[l.length - 1].length === 2 && /^(?:com?|net|org|gov|edu|ac|gob|gouv|nom|ne|or)$/.test(l[l.length - 2]) ? -3 : -2).join(".");
}
/** Whether an email from `address` is that site's own. */
export function fromSite(address, site) { const at = String(address || "").split("@").pop(), a = siteName(at); return !!a && a.includes(".") && a === siteName(site); }

const EMAIL_HOSTS = /(?:^|\.)(?:accounts\.google\.com|mail\.google\.com|gmail\.com|googlemail\.com|login\.microsoftonline\.com|login\.live\.com|account\.live\.com|live\.com|outlook\.(?:com|office\.com|office365\.com)|hotmail\.com|office\.com|(?:login|mail)\.yahoo\.com|yahoo\.[a-z.]{2,6}|ymail\.com|icloud\.com|(?:appleid|idmsa|account)\.apple\.com|proton(?:mail)?\.(?:me|com)|aol\.com|zoho\.(?:com|eu|in)|fastmail\.com|gmx\.(?:com|net|de|at|ch)|web\.de|mail\.(?:com|ru)|yandex\.[a-z.]{2,6}|tuta(?:nota)?\.com|hey\.com|qq\.com|163\.com|126\.com|naver\.com|t-online\.de|libero\.it|orange\.fr|laposte\.net)$/;
/** (Where every other password is.) */
const KEEPERS = /(?:^|\.)(?:1password\.(?:com|eu|ca)|bitwarden\.(?:com|eu)|lastpass\.com|dashlane\.com|keepersecurity\.com|nordpass\.com|okta\.com|onelogin\.com|duosecurity\.com|authy\.com)$/;
const MONEY_HOST = /bank|banc[ao]|banque|sparkasse|raiffeisen|creditunion|credit-union|paypal|venmo|cash\.app|cashapp|zelle|revolut|monzo|starling|wise\.com|n26\.|stripe|squareup|adyen|klarna|affirm|afterpay|clearpay|payoneer|skrill|neteller|westernunion|moneygram|remitly|alipay|coinbase|binance|kraken|crypto|bitstamp|bitfinex|gemini\.com|blockchain|metamask|ledger\.com|robinhood|etrade|schwab|fidelity|vanguard|webull|interactivebrokers|ibkr|etoro|trading|wealth|invest|brokerage|americanexpress|amex|mastercard|visa\.com|(?:^|[.-])(?:chase|citi|hsbc|barclays|lloyds\w*|natwest|santander|bbva|ing|bnpparibas|ubs|sofi|ally|chime|discover|capitalone|wellsfargo|usaa|pnc|truist|tdbank|rbc|scotiabank|bmo|cibc|anz|westpac|commbank|nab|dkb|comdirect|postbank|intuit|turbotax|quickbooks|gusto|paychex|adp)\.|(?:^|\.)irs\.gov$|(?:^|\.)hmrc\./;
const MONEY_WORDS = /\b(?:online banking|net ?banking|bank account|your bank|credit union|brokerage|crypto(?:currency)? (?:wallet|exchange|account)|wire transfer)\b/i;
const SECURITY_WORDS = /\b(?:reset|chang(?:e|ing)|creat(?:e|ing) (?:a )?new|new|recover(?:y|ing)?|forg[eo]t(?:ten)?)\b[\s\S]{0,25}\b(?:password|passcode|passwort|contrase)|\bpassword[\s_-]?(?:reset|change|recovery)|\baccount recovery|\brecover(?:y|ing)?\b[\s\S]{0,20}\b(?:account|email|phone|code)|\b(?:turn|switch|set)(?:ting)? (?:on|off|up) (?:two|2)[- ]?(?:step|factor)|\b(?:change|add|remove|update|new)\b[\s\S]{0,20}\b(?:email address|phone number|security)\b|\bclos(?:e|ing) (?:your |my |the )?account/i;
/**
 * WHY A CODE FOR THIS PAGE IS THE PERSON'S TO TYPE, whatever the row says, or "": "email", "money", "security" or "other". By the
 * address, and by the page's title and the words at the field; what it can't see, the look at the page (signinCheck, `use`) does.
 */
export function theirs({ site = "", url = "", title = "", words = "" } = {}) {
  const hosts = [hostOf(site), hostOf(url)].filter(Boolean), said = [title, words].join(" · ");
  if (hosts.some((h) => EMAIL_HOSTS.test(h) || /^(?:webmail|mail|email|owa)\./.test(h))) return "email";
  if (hosts.some((h) => MONEY_HOST.test(h)) || MONEY_WORDS.test(said)) return "money";
  let path = ""; try { path = decodeURIComponent(new URL(String(url)).pathname).replace(/[-_/.]+/g, " "); } catch { path = ""; }
  if (hosts.some((h) => KEEPERS.test(h)) || SECURITY_WORDS.test(said) || SECURITY_WORDS.test(path)) return "security";
  return "";
}
/** Whether the page says its code went by text message, a call or an app, and nothing of email. */
export const sentElsewhere = (words) => { const t = String(words || ""); return /\b(?:text(?:ed)? (?:message|you)|we(?:'|’)?(?:ve| have)? texted|sms|via text|by text|phone (?:number )?ending|sent to your phone|your mobile|whatsapp|voice call|authenticat(?:or|ion) app|authenticator|other device)\b/i.test(t) && !/\be-?mail|\binbox\b|[\w.*•]@[\w.*•]/i.test(t); };

// ── FINDING CODES IN WORDS ──
/** The text with its marks taken out (JSON's \n, HTML's tags, addresses), each character still where it was. */
function plainOver(text) {
  const gap = (m, nl) => (nl ? "\n" : " ") + " ".repeat(m.length - 1);
  return String(text)
    .replace(/\\u00a0|\\u200[b-f]/gi, (m) => gap(m)).replace(/\\u003c/gi, "     <").replace(/\\u003e/gi, ">     ")
    .replace(/<(style|script)\b[\s\S]{0,20000}?<\/\1\s*>/gi, (m) => gap(m))
    .replace(/<\/?([a-z][a-z0-9]*)\b(?:[^<>"]|"[^"<>]*")*>/gi, (m, t) => gap(m, /^(?:p|div|br|tr|td|th|table|h[1-6]|li|ul|ol|center|section|blockquote|pre)$/i.test(t)))
    .replace(/\\r|\\t/g, "  ").replace(/\\n/g, "\n ")
    .replace(/&(?:nbsp|zwnj|zwj|shy|#\d{2,5}|#x[0-9a-f]{2,5});/gi, (m) => gap(m)).replace(/[\u00a0\u2000-\u200f\u202f\ufeff]/g, " ")
    .replace(/https?:\/\/[^\s"'<>)\]]+/gi, (m) => "_".repeat(m.length));
}
// (What names a sign-in code by itself; and what makes a plain "code" one.)
const NAMED = /\b(?:verification|one[- ]?time|sign(?:ing)?[- ]?in|log(?:ging)?[- ]?in|login|security|authenticat(?:ion|or)|access|single[- ]use|temporary|2fa|mfa|two[- ](?:step|factor)|device|identity)\s+(?:(?:verification|security|access|sign[- ]?in|log[- ]?in|login|confirmation)\s+)?(?:code|pass ?code|password|pin)\b|\botp\b|\bpass ?code\b|\bcode\b[^.\n]{0,40}\bto (?:finish |complete |continue )?(?:verify|sign(?:ing)? in|log(?:ging)? in|confirm (?:it(?:'|’)?s you|your (?:e-?mail|identity)))|\b(?:verify|sign in|log in|confirm)\b[^.\n]{0,60}\b(?:using|with|enter(?:ing)?|by entering)\b[^.\n]{0,25}\bcode\b/i;
const VERIFY = /\b(?:verif(?:y|ication|ying)|sign(?:ing)?[- ]?in|log(?:ging)?[- ]?in|login|authenticat\w+|one[- ]?time|your (?:identity|account|e-?mail)|confirm it(?:'|’)?s you)\b/i;
// (What a number near it is, when it is no code.)
const NOT_BEFORE = /(?:\b(?:orders?|invoices?|receipts?|tracking|shipments?|parcels?|packages?|phone|tel|telephone|call(?: us)?(?: at| on)?|fax|mobile|zip|postal|postcode|tickets?|refs?|references?|cases?|bookings?|reservations?|flights?|trains?|seats?|rooms?|gates?|accounts?|customers?|members?(?:hip)?|users?|items?|skus?|models?|serial|po box|suite|floor|version|build|promo(?:tion(?:al)?)?|coupons?|discounts?|vouchers?|gift(?: cards?)?|referral|total|subtotal|amounts?|sum|price|balance|paid|ending(?: in| with)?|last (?:four|4)(?: digits)?|since|founded|isbn|ean|upc|vat|tax(?: id)?|registration|registered|company|pull request|issue|commit|error|status|http)\b[\s:#"'*]*(?:(?:no|nr|number|num|id|code|is|was)\b\.?[\s:#"'*]*){0,3}|[#$€£¥]\s*|\b(?:usd|eur|gbp|chf|cad|aud|jpy|rs|inr)\s*|©\s*)$/i;
const NOT_AFTER = /^\s*(?:%|[$€£¥]|(?:usd|eur|gbp|chf|cad|aud|jpy|dollars?|euros?|pounds?|points?|miles|km|kg|people|persons?|users?|customers?|items?|orders?|results?|times|minutes?|mins?|hours?|days?|weeks?|months?|years?|characters?|digits?|words?|views?|followers?|members?|pages?|mb|gb|st|street|ave|avenue|road|rd|blvd|parkway|pkwy|lane|drive)\b)/i;
const NO_CODE = /\b(?:promo(?:tion(?:al)?)?|coupon|discount|voucher|gift|referral|invite|order|pick-?up|collection|delivery|door|gate|locker|booking|reservation|area|zip|postal|country|error|status|source|qr|bar|dress)\s+code\b|%\s*off\b|\bat checkout\b/i;
const ONLY_US = /\b[A-Z]{2}\s+$/; // (a state before its ZIP)
const DIGITS = /(?<![\w.,/#$€£¥+@&=-])(?<!\d[:\s])(?<!\)\s?)(?:[A-Z]{1,2}-)?(\d{3}[ -]\d{3}|\d{4}[ -]\d{4}|\d{2}[ -]\d{2}[ -]\d{2}|\d(?: \d){3,7}|\d{4,8})(?![\w%@/])(?![.,:]\d)(?![ -]?\d)/g;
const MIXED = /(?<![\w-])((?:[A-Z0-9]{3,4}-[A-Z0-9]{3,4})|(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{5,10})(?![\w-])/g;
const STRAIGHT = /\b(?:codes?|pass ?codes?|pin|otp|password)\b(?:\s+(?:to|for)\s+[\w ]{2,30}?)?["'*)\s]*(?:(?:is|are|below|here|follows|=|:|-|–|—)["'“*\s]*){0,3}$/i;
const lineOf = (s, at) => { const a = s.lastIndexOf("\n", at - 1) + 1, b = s.indexOf("\n", at); return [a, b < 0 ? s.length : b]; };
/** The sign-in codes in a text: [{ code, at, end }]. Conservative: a number with no sign-in words by it stays. */
export function findCodes(text) {
  const raw = String(text || ""); if (!/\bcodes?\b|\botp\b|\bpass ?code|\bpin\b|\bone[- ]?time/i.test(raw)) return [];
  const s = plainOver(raw), out = [];
  const look = (m, mixed) => {
    const code = m[1], at = m.index + m[0].length - code.length, end = m.index + m[0].length, bare = code.replace(/[ -]/g, "");
    const [a, b] = lineOf(s, at), before = s.slice(Math.max(a, at - 90), at), after = s.slice(end, Math.min(b, end + 70)), wide = s.slice(Math.max(0, at - 260), Math.min(s.length, end + 160));
    // (Straight after "code is", also when that is the line above.)
    const lead = s.slice(Math.max(0, at - 60), at), straight = STRAIGHT.test(lead);
    if (NOT_AFTER.test(after) || (NOT_BEFORE.test(before) && !/\b(?:verification|sign[- ]?in|log[- ]?in|login|security|access|one[- ]?time|authentication)\s+(?:code|pin|password)\W*(?:is\W*)?$/i.test(before) && !(straight && VERIFY.test(before) && !NO_CODE.test(before)))) return;
    if (ONLY_US.test(before) && !straight) return;
    if (NO_CODE.test(s.slice(Math.max(0, at - 90), Math.min(s.length, end + 70)))) return;
    const isYours = /^["'”*\s]*(?:is|as)\s+(?:your|the)\b[^.\n]{0,60}\b(?:code|pass ?code|pin|otp|password)\b/i.test(after), named = NAMED.test(before) || NAMED.test(after) || isYours;
    const year = /^(?:19|20)\d{2}(?:[01]\d[0-3]\d)?$/.test(bare), loose = !mixed && !year && bare.length >= 5 && !/^\d{4}[ -]\d{4}$/.test(code);
    const alone = !mixed && !/[\p{L}\p{N}]/u.test(s.slice(a, at).replace(/^[^\n]*"(?:body|text|snippet|content|plaintextBody|html)"\s*:/i, "") + s.slice(end, b)) && NAMED.test(wide);
    const near = /\byour\b[^.\n]{0,40}\bcode\b/i.test(before) && !/\b(?:order|booking|reservation|flight|trip|ticket|appointment|pick-?up|delivery|gift)\b/i.test(wide);
    if ((straight && (NAMED.test(wide) || (VERIFY.test(wide) && !/\b(?:booking|reservation|flight|itinerary|hotel|check-?in)\b/i.test(wide)) || (near && !mixed))) || (!year && isYours && !mixed) || (loose && named) || (alone && !year)) out.push({ code, at, end });
  };
  for (const m of s.matchAll(DIGITS)) look(m, false);
  for (const m of s.matchAll(MIXED)) if (!out.some((x) => m.index < x.end && m.index + m[0].length > x.at)) look(m, true);
  return out.sort((x, y) => x.at - y.at);
}
const NOT_YOU = /\b(?:didn(?:'|’)?t|did not|wasn(?:'|’)?t|was not|not you|unauthori[sz]ed|suspicious|recommend|immediately|never|don(?:'|’)?t|do not)\b/i;
/** What a code in an email is for, by the words around it: "money", "email", "security" or "" (a sign-in, as far as can be told). */
export function purposeOf(text, at = 0, end = at) {
  const near = plainOver(String(text || "").slice(Math.max(0, at - 400), end + 300)), said = near.split(/[.!?\n]+/).filter((x) => !NOT_YOU.test(x)).join("\n");
  if (MONEY_WORDS.test(said) || /\b(?:authori[sz]e|approve|confirm|complete)\b[^.\n]{0,30}\b(?:payment|transfer|transaction|purchase|withdrawal)\b/i.test(said)) return "money";
  if (SECURITY_WORDS.test(said)) return "security";
  for (const m of near.matchAll(/[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/g)) { if (/^(?:no-?reply|account|security|verif)/i.test(m[0]) && EMAIL_HOSTS.test(m[1].toLowerCase())) return "email"; if (MONEY_HOST.test(m[1].toLowerCase())) return "money"; }
  if (/\b(?:google|gmail|microsoft|outlook|yahoo|icloud|apple(?: id)?|proton) (?:account )?(?:verification|security|sign[- ]?in|login) code\b|\bG-\d{5,8}\b/i.test(near)) return "email";
  return "";
}
export const HIDDEN = "•••••";
const LONG64 = /[A-Za-z0-9+/_-]{80,}={0,2}/g;
const from64 = (t) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "")), (c) => c.charCodeAt(0))); } catch { return ""; } };
/**
 * The text without its sign-in codes: { text, n }. `mode`: on "allow" only those that are always the person's are taken out
 * (`purposeOf`). A code found once is taken out everywhere in the text; an encoded email body that holds one goes whole.
 */
export function blankCodes(text, mode = "ask") {
  let out = String(text || ""), n = 0;
  const of = (t) => findCodes(t).filter((c) => mode !== "allow" || purposeOf(t, c.at, c.end));
  out = out.replace(LONG64, (m) => { const t = from64(m); if (!t || !of(t).length) return m; n++; return "[hidden: an email with a sign-in code]"; });
  const got = of(out); n += got.length;
  for (const c of [...got].reverse()) out = out.slice(0, c.at) + HIDDEN + out.slice(c.end);
  for (const w of new Set(got.flatMap((c) => [c.code, c.code.replace(/[ -]/g, "")]))) if (w.length >= 5) out = out.replace(new RegExp("(?<![A-Za-z0-9])" + w.replace(/[-]/g, "\\-") + "(?![A-Za-z0-9])", "g"), HIDDEN);
  return { text: out, n };
}
/** What Mate is told with it. */
export const hiddenNote = (mode) => "\n\n(Mate's app hid a sign-in code here (" + HIDDEN + "): " + (mode === "allow" ? "one for a bank, an email account or a password is only the owner's." : "the owner's Permissions page keeps codes in email from you (Get sign-in codes from email).") + " Don't look for it another way. When a page asks for a code, use sign_in with code_ref; for anything else, the owner reads it in their email.)";

/** A page of webmail, by its address. */
export const isWebmail = (url) => { const h = hostOf(url); return !!h && (/^(?:mail|webmail|email|inbox|owa|roundcube|squirrelmail|zimbra)\d*\./.test(h) || /(?:^|\.)(?:outlook\.(?:com|office\.com|office365\.com|live\.com)|mail\.yahoo\.[a-z.]+|proton\.me|protonmail\.com|fastmail\.com|hey\.com|tuta\.com|superhuman\.com|missiveapp\.com|front\.com|gmx\.[a-z]+|web\.de)$/.test(h) || (/(?:^|\.)icloud\.com$/.test(h) && /\/mail/.test(String(url))) || (/(?:^|\.)zoho\.[a-z]+$/.test(h) && /mail/.test(String(url))) || /\/(?:webmail|roundcube|owa|zimbra)(?:\/|$)/i.test(String(url))); };
/** Whether a connector's answer is email: by its tool's name, or by its own shape. */
export const isMail = (tool, text) => /mail|outlook|inbox|imap/i.test([tool && tool.connector, tool && tool.server, tool && tool.tool, tool && tool.name].filter(Boolean).join(" ")) || (/(?:^|["\s*])(?:from|sender|fromAddress)["*]*\s*[:=]/i.test(String(text || "")) && /(?:^|["\s*])(?:subject|snippet)["*]*\s*[:=]/i.test(String(text || "")) && /@[\w-]+\.\w/.test(String(text || "")));

// ── READING AN EMAIL CONNECTOR'S ANSWER ──
const KEYS = { from: /^(?:from|sender|from_?(?:address|email)|sender_?(?:address|email))$/i, at: /^(?:internal_?date|received(?:_?at|_?date(?:_?time)?)?|date|sent(?:_?at|_?date_?time)?|date_?time|timestamp|created_?at)$/i, subject: /^(?:subject|title)$/i, id: /^(?:id|message_?id)$/i, thread: /^thread_?id$/i };
/** Who sent it: the address in its last < >, or the only one there. */
const addressIn = (v) => {
  if (Array.isArray(v)) return addressIn(v[0]);
  if (v && typeof v === "object") return addressIn(v.emailAddress || v.address || v.email || v.value || "");
  const t = String(v || ""), m = [...t.matchAll(/<\s*([^<>\s]+@[^<>\s]+)\s*>/g)].pop(); if (m) return m[1].toLowerCase();
  const all = t.match(/[\w.+=%-]+@[\w-]+(?:\.[\w-]+)+/g) || []; return all.length === 1 ? all[0].toLowerCase() : "";
};
/** When it was sent, ms, or 0: a day with no time says nothing about minutes. */
const timeIn = (v) => { const n = typeof v === "number" || /^\d{10,13}$/.test(String(v || "")) ? Number(v) * (Number(v) < 1e11 ? 1000 : 1) : typeof v === "string" && /\d:\d\d/.test(v) ? Date.parse(v.replace(/\s*\([^)]*\)\s*$/, "").replace(/\bat\b/, "")) : NaN; return Number.isFinite(n) ? n : 0; };
const jsonIn = (s) => { for (const t of [s, (/```(?:json)?\s*([\s\S]*?)```/.exec(s) || [])[1], (/[[{][\s\S]*[\]}]/.exec(s) || [])[0]]) { if (!t || !/^\s*[[{]/.test(t)) continue; try { const v = JSON.parse(t); if (v && typeof v === "object") return v; } catch { /* not JSON */ } } return null; };
/** The emails in a connector's answer: [{ id, thread, from, at, subject, text }], from JSON of any shape or "From: …" lines. */
export function mailsIn(answer) {
  const s = String(answer || "").slice(0, 2_000_000), own = ownList(s), j = own ? null : jsonIn(s), out = [];
  // (Our own Outlook's list. Its words are cut at 200 letters, which may be in the middle of a code: that last bit doesn't count.)
  if (own) return own.filter((x) => x.address).map((x) => ({ id: x.id, thread: "", from: x.address, at: x.at, subject: x.subject, text: x.subject + "\n" + (x.words.length < 200 ? x.words : x.words.replace(/\S+$/, "")), own: true }));
  if (j) {
    let steps = 0;
    const words = (v, deep, l) => { if (deep > 8 || l.length > 200) return; if (typeof v === "string") { l.push(v.length >= 80 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(v) ? from64(v) : v); return; } if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!/^(?:headers|to|cc|bcc|labels?|label_?ids|.*id|url|link)$/i.test(k)) words(x, deep + 1, l); };
    const walk = (v, deep, thread) => {
      if (steps++ > 20_000 || deep > 10) return;
      if (typeof v === "string") { if (/^\s*[[{]/.test(v)) { const x = jsonIn(v); if (x) walk(x, deep + 1, thread); } return; }
      if (!v || typeof v !== "object") return;
      if (Array.isArray(v)) { for (const x of v) walk(x, deep + 1, thread); return; }
      const heads = Array.isArray(v.headers) ? v.headers : v.payload && Array.isArray(v.payload.headers) ? v.payload.headers : [], head = (n) => { const h = heads.find((x) => x && String(x.name || "").toLowerCase() === n); return h ? h.value : undefined; };
      const of = (re) => { const k = Object.keys(v).find((x) => re.test(x) && v[x] !== null && v[x] !== ""); return k ? v[k] : undefined; };
      const from = addressIn(head("from") ?? of(KEYS.from)), id = String(of(KEYS.id) ?? ""), th = String(of(KEYS.thread) ?? thread ?? "");
      if (from) { const l = []; words(v, 0, l); out.push({ id, thread: th, from, at: timeIn(v.internalDate) || timeIn(head("date") ?? of(KEYS.at)), subject: String(head("subject") ?? of(KEYS.subject) ?? "").slice(0, 500), text: l.join("\n").slice(0, 100_000) }); return; }
      for (const x of Object.values(v)) walk(x, deep + 1, Array.isArray(v.messages) ? id || th : th);
    };
    walk(j, 0, "");
    return out.slice(0, 200);
  }
  let cur = null; const HEAD = /^[\s>*\-•]*\**(id|message[ _-]?id|thread[ _-]?id|from|sender|date|received|sent|subject)\**\s*:\**\s*(.*)$/i, push = () => { if (cur && cur.from) out.push({ id: cur.id || "", thread: cur.thread || "", from: cur.from, at: cur.at || 0, subject: cur.subject || "", text: [cur.subject || "", ...cur.body].join("\n").slice(0, 100_000) }); };
  for (const line of s.split("\n")) {
    const m = HEAD.exec(line);
    if (!m) { if (cur) cur.body.push(line); continue; }
    const k = m[1].toLowerCase().replace(/[ _-]/g, ""), key = k === "sender" ? "from" : k === "messageid" ? "id" : k === "threadid" ? "thread" : ["received", "sent"].includes(k) ? "at" : k === "date" ? "at" : k;
    if (!cur || cur[key] !== undefined) { push(); cur = { body: [] }; }
    cur[key] = key === "from" ? addressIn(m[2]) : key === "at" ? timeIn(m[2]) : m[2].trim();
  }
  push();
  return out.slice(0, 200);
}

/** The connected tools that look through email, one for each connector: [{ search, args, read }]. `tools`: the turn's connector tools. */
export function mailTools(tools, site = "") {
  const by = new Map();
  // (Only what Mate may use by itself: a reading tool on Always allow.)
  for (const t of Array.isArray(tools) ? tools : []) if (t && t.readOnly && !t.always && !t.failed && t.perm === "allow" && t.tool) { const k = String(t.connector || t.server || t.name.split("__")[1] || ""); by.set(k, [...(by.get(k) || []), t]); }
  const out = [];
  for (const [name, list] of by) {
    const mail = list.some((t) => /e-?mail|gmail|outlook|inbox/i.test(t.tool)) || /mail|outlook|inbox/i.test(name);
    if (!mail) continue;
    const f = findTool({ kind: "mail", from: siteName(site), on: ["new"] }, [{ name, url: "mail", tools: list.map((t) => ({ name: t.tool, readOnly: true, inputSchema: t.parameters, of: t })) }]);
    if (!f) continue;
    let read = null;
    for (const t of list) { const all = (t.parameters && t.parameters.required) || [], need = t.tool === "read_mail" ? all.filter((k) => k !== "subject") : all; if (t !== f.t.of && /^read_mail$|(?:get|read|fetch|open).*(?:e-?mail|message|thread)/i.test(t.tool) && !/attachment|draft|label/i.test(t.tool) && need.length === 1 && /id$/i.test(need[0]) && (!read || /message|mail/i.test(t.tool))) read = { t, key: need[0], subject: all.length > need.length }; }
    // (Our own Outlook: what is in the Inbox now. Its search finds a mail some time after it came.)
    out.push({ search: f.t.of, args: ownMail(f.t) ? { folder: "Inbox", count: 25 } : f.args, read });
  }
  return out;
}
/** The newest usable code of that site in these emails: { code, at, key } or { read } (an email whose words came cut) or null. */
function pick(mails, { site, now, used, read = new Set() }) {
  const mine = mails.filter((m) => fromSite(m.from, site) && m.at && m.at <= now + 60_000 && now - m.at <= CODE_AGE_MS).sort((a, b) => b.at - a.at);
  for (const m of mine) {
    const got = findCodes(m.text), ok = got.find((c) => !purposeOf(m.text, c.at, c.end)), code = ok ? ok.code.replace(/[ ]/g, "").replace(/^(\d+)-(\d+)$/, "$1$2").replace(/^(\d\d)-(\d\d)-(\d\d)$/, "$1$2$3") : "";
    // (One for the person alone is never passed over for an older one.)
    if (got.length && !ok) return { theirs: true };
    if (code) return used.has(code) ? null : { code, at: m.at };
    if ((m.id || m.thread) && !read.has(m.id || m.thread)) return { read: m };
  }
  return null;
}
/**
 * THE CODE `site` EMAILED: { code } or { why: "none" | "theirs" | "stopped" | "failed" }. `call(tool, args)`: a connector's call,
 * { text, isError }; `used`: codes typed already. Its answers stay here: nothing of them goes to the AI.
 */
export async function codeFor({ tools, site, call, now = () => Date.now(), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), stopped = async () => false, used = new Set(), waitMs = CODE_WAIT_MS, everyMs = CODE_EVERY_MS }) {
  const from = mailTools(tools, site), began = now(), read = new Set(); if (!from.length) return { why: "none" };
  let reads = 0, answered = false, older = null;
  for (;;) {
    for (const m of from) {
      if (await stopped()) return { why: "stopped" };
      const r = await Promise.resolve().then(() => call(m.search, m.args)).catch(() => null);
      if (!r || r.isError || r.nowAsk) continue;
      answered = true;
      let got = pick(mailsIn(r.text), { site, now: now(), used, read });
      while (got && got.read && m.read && reads < READS_MOST) {
        const x = got.read, id = /thread/i.test(m.read.key) ? x.thread || x.id : x.id || x.thread; reads++; read.add(x.id || x.thread);
        const one = await Promise.resolve().then(() => call(m.read.t, { [m.read.key]: id, ...(m.read.subject ? { subject: x.subject } : {}) })).catch(() => null);
        // (An answer without its date or sender is that email's, whose date and sender the list gave.)
        // (One of our own Outlook is words: who sent it and when were in the list, and nothing in the mail itself may say otherwise.)
        const text = one && !one.isError ? String(one.text || "") : "", inside = !text ? [] : x.own ? [{ ...x, text: x.subject + "\n" + text.slice(text.indexOf("\n\n") + 1) }] : mailsIn(text), full = inside.length ? inside.map((y) => ({ ...y, at: y.at || x.at })) : one && !one.isError ? [{ ...x, text: String(one.text || "") }] : [];
        got = pick(full, { site, now: now(), used, read });
      }
      if (got && got.theirs) return { why: "theirs" };
      if (got && got.code) { if (now() - got.at <= FRESH_MS) return { code: got.code }; if (!older || got.at > older.at) older = got; }
    }
    if (older && now() - began >= Math.min(SETTLE_MS, waitMs)) return { code: older.code };
    if (now() - began + everyMs > waitMs) return older ? { code: older.code } : { why: answered ? "none" : "failed" };
    await sleep(everyMs);
  }
}
