// SHOPPING, TRAVEL AND PAYING, THE PARTS THAT ONLY READ AND COMPARE (2026-12-25): prices read as money, the results Mate shows as
// picture rows (the tool `options`), whether a total is on the page it is said to be on, and whether a price moved since it was
// chosen. Shared by Mate's machine (container/gloopy-buying.mjs) and Coder's Worker (src/gloopy-purchases.mjs), so both read money
// the same way. Only what Cloudflare's Workers have: no Node APIs.

import { visible } from "./mate-core.mjs";
const DOLLARS = ["USD", "CAD", "AUD", "NZD", "HKD", "SGD", "MXN", "TWD"];
const SIGNS = [["US$", "USD"], ["CA$", "CAD"], ["C$", "CAD"], ["AU$", "AUD"], ["A$", "AUD"], ["NZ$", "NZD"], ["HK$", "HKD"], ["S$", "SGD"], ["MX$", "MXN"], ["NT$", "TWD"], ["R$", "BRL"], ["CN¥", "CNY"], ["$", "USD"], ["€", "EUR"], ["£", "GBP"], ["¥", "JPY"], ["₹", "INR"], ["₩", "KRW"], ["₺", "TRY"], ["₽", "RUB"], ["₴", "UAH"], ["₪", "ILS"], ["₱", "PHP"], ["₫", "VND"], ["฿", "THB"], ["zł", "PLN"], ["Kč", "CZK"], ["Ft", "HUF"]];
/** The currencies read by their three letters. */
export const CURRENCIES = Object.freeze(["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "JPY", "CNY", "HKD", "SGD", "TWD", "KRW", "INR", "BRL", "MXN", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "BGN", "ISK", "TRY", "ILS", "ZAR", "THB", "MYR", "IDR", "PHP", "VND", "AED", "SAR", "QAR", "KWD", "BHD", "EGP", "MAD", "NGN", "KES", "RUB", "UAH", "GEL", "AMD", "AZN", "KZT", "CLP", "COP", "PEN", "ARS", "UYU"]);
/** How many digits a currency has after the point (2 for dollars, 0 for yen, 3 for Kuwait's dinar). */
export function minorDigits(currency) {
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits; } catch { return 2; }
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NUM = "\\d{1,3}(?:[.,'’ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d{1,9}(?:[.,]\\d{1,3})?(?!\\d)";
const SIGN = SIGNS.map((x) => esc(x[0])).join("|"), CODE = CURRENCIES.join("|");
const MONEY = () => new RegExp("(?:(?<![A-Za-z])(" + CODE + ")\\s?)?(" + SIGN + ")\\s?(" + NUM + ")(?:\\s?(" + CODE + ")(?![A-Za-z]))?|(?<![A-Za-z])(" + CODE + ")\\s?(" + NUM + ")|(?<![\\d.,])(" + NUM + ")\\s?(?:(" + SIGN + ")(?!\\d)|(" + CODE + ")(?![A-Za-z]))", "g"); // (A sign with a number right after it is that number's: "2 $49".)

/** "1.299,00", "1,299", "49.5" → a whole number of the currency's smallest unit, or null. */
export function minorOf(text, currency) {
  const digits = minorDigits(currency), t = String(text || "").replace(/['’\s\u00a0\u202f]/g, "");
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const last = Math.max(t.lastIndexOf("."), t.lastIndexOf(",")), tail = last < 0 ? "" : t.slice(last + 1), marks = (t.match(/[.,]/g) || []).length;
  // (Three digits after the only mark are thousands, "1,299"; a currency with three decimals reads them as decimals.)
  const dec = last >= 0 && digits > 0 && (tail.length <= 2 || (digits === 3 && marks === 1 && t[last] === "."));
  const whole = (dec ? t.slice(0, last) : t).replace(/[.,]/g, ""), n = Number(whole) * 10 ** digits + (dec ? Number(tail.padEnd(digits, "0").slice(0, digits)) : 0);
  return Number.isSafeInteger(n) ? n : null;
}
/** Every amount of money in a text: [{ amount, currency, at, sure }]. `currency`: what a bare "$" or "¥" there means. `sure`: the text itself says which. */
export function amountsIn(text, currency = "") {
  const out = [], t = String(text || "");
  for (const m of t.matchAll(MONEY())) {
    const sign = m[2] || m[8] || "", code = m[1] || m[4] || m[5] || m[9] || "", num = m[3] || m[6] || m[7];
    const by = sign ? SIGNS.find((x) => x[0] === sign)[1] : "";
    const cur = code || (sign === "$" && DOLLARS.includes(currency) ? currency : sign === "¥" && currency === "CNY" ? "CNY" : by);
    const amount = minorOf(num, cur);
    if (amount !== null) out.push({ amount, currency: cur, at: m.index, sure: !!code || !["$", "¥"].includes(sign) });
    if (out.length >= 3000) break;
  }
  return out;
}
/** One price, as a page shows it → { amount, currency } or null: no currency, or more than one amount, is no price. */
export function parseMoney(text, currency = "") {
  const t = String(text || "").trim().slice(0, 60), cur = CURRENCIES.includes(String(currency).toUpperCase()) ? String(currency).toUpperCase() : "";
  const all = amountsIn(t, cur);
  if (all.length === 1) return { amount: all[0].amount, currency: all[0].currency };
  if (!all.length && cur && /^\d[\d.,'’\s]*$/.test(t)) { const amount = minorOf(t, cur); return amount === null ? null : { amount, currency: cur }; }
  return null;
}
/** Money in words: "$49.00", "€1,299.00", "¥5,000". */
export function moneyText(m) {
  if (!m || !Number.isFinite(m.amount)) return "";
  const d = minorDigits(m.currency), n = m.amount / 10 ** d;
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency: m.currency }).format(n); } catch { return n.toFixed(d) + " " + m.currency; }
}
export const cleanMoney = (m) => (m && typeof m === "object" && Number.isSafeInteger(m.amount) && m.amount >= 0 && m.amount < 1e12 && CURRENCIES.includes(m.currency) ? { amount: m.amount, currency: m.currency } : null);

/** How much a price may go up after it was chosen before the person is asked: 5%, at least 1 and at most 20 (of dollars, and as much of another currency's units; a hundred times that for yen and others with no cents). */
export function slack(m) {
  const one = minorDigits(m.currency) ? 10 ** minorDigits(m.currency) : 100;
  return Math.round(Math.min(20 * one, Math.max(one, m.amount * 0.05)));
}
/** Whether what is asked now is more than the person chose: "" (fine: the same, less, or within slack), "more" or "currency". */
export function priceMoved(was, now) {
  if (!was || !now) return "";
  if (was.currency !== now.currency) return "currency";
  return now.amount > was.amount + slack(was) ? "more" : "";
}

const TWO_PART = /^(?:co|com|net|org|gov|edu|ac|gob|gouv|or|ne)\.[a-z]{2}$/;
// (Many shops under one name: each is its own.)
const SHARED = ["myshopify.com", "github.io", "etsy.com", "square.site", "wixsite.com", "bigcartel.com", "vercel.app", "netlify.app", "pages.dev", "web.app", "herokuapp.com", "gofarther.app", "localhost"];
export function siteOf(raw) {
  let h = String(raw || "").trim().toLowerCase();
  if (/^https?:\/\//.test(h)) { try { h = new URL(h).hostname; } catch { return ""; } }
  return h.replace(/^www\./, "").replace(/:\d+$/, "").replace(/\.$/, "");
}
const base = (h) => { const p = h.split("."), n = TWO_PART.test(p.slice(-2).join(".")) ? 3 : 2; return p.slice(-n).join("."); };
/** Whether two addresses are the same shop's (shop.example and checkout.shop.example). */
export function sameShop(a, b) {
  const x = siteOf(a), y = siteOf(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (/^[\d.:[\]a-f]+$/.test(x) || SHARED.includes(base(x)) || SHARED.includes(base(y))) return false;
  return base(x) === base(y);
}

const TOTAL = /\b(?:order |grand |estimated |cart |booking |trip |new )?total\b(?! (?:savings?|saved|discounts?|items?|points|reviews?|price before))|\b(?:amount|balance) (?:due|to pay)\b|\b(?:amount|price) to pay\b|\bto pay(?: now| today)?\b|\bdue (?:today|now)\b|\b(?:gesamt(?:summe|betrag|preis)?|zu zahlen|totaal|te betalen|totale|importo|total a pagar|total à payer|montant total|suma|итого|összesen|toplam|totalt)\b/i;
/** The discount code used at a checkout, for the order's card → { code, off? } or null. `off`: what it takes off, with no sign. */
export function couponOf(c) {
  const code = String((c && c.code) || "").trim().slice(0, 60), off = String((c && c.off) || "").trim().replace(/^[-−–—]\s*|^\((.*)\)$/g, "$1").slice(0, 40);
  return code ? { code, ...(/\d/.test(off) ? { off } : {}) } : null;
}
const NOT_TOTAL = /sub-?\s?total|zwischensumme|subtotaal|sous-total|before tax|excl|savings?|saved|discount|you save|rewards?|points|over \d+ (?:months|payments)/i;
/** The totals a page's text names: the amounts beside, or in the two lines after, a word for a total. */
export function totalsIn(text, currency = "") {
  const lines = String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean), out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], m = TOTAL.exec(l);
    if (!m || NOT_TOTAL.test(l.slice(Math.max(0, m.index - 14), m.index + m[0].length + 14))) continue;
    let got = amountsIn(l.slice(m.index), currency);
    for (let k = 1; !got.length && k <= 2 && i + k < lines.length && !(TOTAL.test(lines[i + k]) || NOT_TOTAL.test(lines[i + k])); k++) got = amountsIn(lines[i + k], currency);
    if (got.length) out.push({ amount: got[0].amount, currency: got[0].currency });
  }
  return out;
}
/** A booking said to cost nothing: "" when the page names no total either (a free booking's card says Free). */
export const freeTrouble = (text, currency = "") => { const t = totalsIn(text, currency).find((x) => x.amount > 0); return t ? "the page shows a total of " + moneyText(t) : ""; };
/**
 * Whether a total is what the page says: "" when it is. The page has to show that very amount, and name no bigger total.
 * (What Mate says a thing costs is never taken for its price: the limits, and the person's OK, are about the page's number.)
 */
export function totalTrouble(text, total) {
  const same = (x) => x.currency === total.currency || (x.sure === false && DOLLARS.includes(total.currency) && DOLLARS.includes(x.currency));
  const all = amountsIn(text, total.currency), named = totalsIn(text, total.currency).filter((x) => x.currency === total.currency);
  const top = named.reduce((a, x) => (!a || x.amount > a.amount ? x : a), null);
  if (top && top.amount > total.amount + Math.round(total.amount * 0.005)) return "the page shows a total of " + moneyText(top) + ", not " + moneyText(total);
  if (!all.some((x) => same(x) && x.amount === total.amount)) return "the page doesn't show " + moneyText(total);
  return "";
}

// ── A BOOKING'S DAY, TIME AND PEOPLE, read from words (2026-12-28): the page's, or those the order was written down with. ──
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" "), MONTH = "(" + MONTHS.join("|") + ")[a-z]*\\.?";
export function whenOf(text) {
  const t = String(text || "").toLowerCase(), times = new Set(), days = new Set(), people = new Set(), day = (m, d) => { if (m > 0 && m < 13 && d > 0 && d < 32) days.add(m + "-" + d); };
  for (const m of t.matchAll(/(?<![\d:.,/$€£-])(\d{1,2})(?:[:.](\d{2}))?\s?([ap])\.?\s?m\b/g)) if (m[1] > 0 && m[1] < 13) times.add(((m[1] % 12) + (m[3] === "p" ? 12 : 0)) * 60 + Number(m[2] || 0));
  for (const m of t.matchAll(/(?<![\d:.,/$€£-])([01]?\d|2[0-3])[:h]([0-5]\d)(?!\d|\s?[ap]\.?\s?m\b)/g)) times.add(m[1] * 60 + Number(m[2]));
  for (const m of t.matchAll(new RegExp("\\b" + MONTH + "\\s(\\d{1,2})(?!\\d|:)", "g"))) day(MONTHS.indexOf(m[1]) + 1, Number(m[2]));
  for (const m of t.matchAll(new RegExp("(?<!\\d)(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s(?:of\\s)?" + MONTH + "\\b", "g"))) day(MONTHS.indexOf(m[2]) + 1, Number(m[1]));
  for (const m of t.matchAll(/\b20\d\d-(\d\d)-(\d\d)\b/g)) day(Number(m[1]), Number(m[2]));
  for (const m of t.matchAll(/\b(\d{1,2}) (?:people|persons?|guests?|adults?|diners?)\b/g)) people.add(Number(m[1]));
  return { times, days, people };
}
/** The same day, time and people, however they are worded. */
export const whenKey = (text) => { const w = whenOf(text); return [w.times, w.days, w.people].map((s) => [...s].sort().join(",")).join("|"); };
/** Whether two texts are about another day or time: both say one, and none is the same. */
export const otherWhen = (a, b) => { const x = whenOf(a), y = whenOf(b), apart = (p, q) => p.size > 0 && q.size > 0 && ![...p].some((v) => q.has(v)); return apart(x.times, y.times) || apart(x.days, y.days); };

// ── WHAT WAS READ (2026-12-28): a price or a rating Mate says is only one that is in what it read (`texts`: each page or answer by itself). ──
/** The same money, where a bare "$" or "¥" may be any currency written so (never pounds). */
const sameCurrency = (m, cur) => m.currency === cur || (!m.sure && [DOLLARS, ["JPY", "CNY"]].some((l) => l.includes(m.currency) && l.includes(cur)));
// (Written as words or with signs not read as money above, beside the number.)
const WORDS = [["kr", "SEK NOK DKK ISK"], ["rs", "INR"], ["lei", "RON"], ["лв", "BGN"], ["r", "ZAR"], ["tl", "TRY"], ["s?fr", "CHF"], ["rm", "MYR"], ["rp", "IDR"], ["dhs?", "AED MAD"], ["ksh", "KES"], ["₦", "NGN"], ["₾", "GEL"], ["₸", "KZT"], ["euros?", "EUR"], ["dollars?", DOLLARS.join(" ")], ["pounds?", "GBP"], ["zl", "PLN"], ["руб", "RUB"], ["грн", "UAH"], ["元|yuan", "CNY"], ["円|yen", "JPY"]];
const WORD = "(" + WORDS.map((w) => w[0]).join("|") + ")", wordIs = (w, cur) => WORDS.some(([k, c]) => new RegExp("^(?:" + k + ")$", "i").test(w) && c.split(" ").includes(cur));
const WORD_BEFORE = new RegExp("(?<![\\p{L}\\d])" + WORD + "\\.?\\s?$", "iu"), WORD_AFTER = new RegExp("^\\s?" + WORD + "(?![\\p{L}\\d])", "iu");
const PRICE_BEFORE = /(?:(?:price|preis|prix|precio|prezzo|preço)\w*|(?<![a-z])(?:costs?|from|now|only|was|sale|fares?|rates?|total|deal|offer|amount|pay|ab|desde|dès))["'“”:=\s–-]{0,6}$/i;
const PER_AFTER = /^\s?(?:,-)?\s?(?:(?:\/\s?|per |a )(?:night|person|month|day|week|year|stay|adult|piece|item|nacht|mo\b|pp\b)|each\b)/i;
const NOT_PRICE_AFTER = /^(?:[.,:/-]\d|\s?[%×°]|\s?-?(?:[kmgt]b|gbps|mbps|mm|cm|m|km|mi|inch(?:es)?|in|ft|ml|l|cl|g|kg|mg|oz|lbs?|w|v|kw|mah|hz|mhz|ghz|mp|px|x|am|pm|h|hrs?|hours?|mins?|minutes?|days?|weeks?|years?|nights?|people|persons?|pcs|pieces?|packs?|items?|left|sold|stars?|reviews?|ratings?|votes?|points?|in stock)(?![a-z]))/i;
const NOT_PRICE_BEFORE = /(?:[\d.,:/#-]|(?<![a-z])(?:no|nr|order|item|model|sku|size|page|room|gate|flight)[.:#]?\s?)$/i;
/** Every number in a text that is not money there: { n, before, after } (`before` and `after`: the rest of its line). */
function* numbersIn(text) {
  const t = String(text || "").replace(MONEY(), "¤");
  for (const m of t.matchAll(new RegExp("(?<![\\d.,])(?:" + NUM + ")", "g"))) { const a = t.lastIndexOf("\n", m.index) + 1, b = t.indexOf("\n", m.index + m[0].length); yield { n: m[0], before: t.slice(Math.max(a, m.index - 60), m.index), after: t.slice(m.index + m[0].length, Math.min(b < 0 ? t.length : b, m.index + m[0].length + 60)) }; }
}
/** Whether a price is in what was read: that amount in that currency; or the number alone, where it reads as a price and the text it is in shows no other currency. */
export function priceRead(texts, price) {
  return texts.some((text) => {
    const money = amountsIn(text, price.currency);
    if (money.some((m) => m.amount === price.amount && sameCurrency(m, price.currency))) return true;
    const other = money.length > 0 && !money.some((m) => sameCurrency(m, price.currency));
    for (const { n, before, after } of numbersIn(text)) {
      if (n.replace(/\D/g, "").length < 2 || minorOf(n, price.currency) !== price.amount) continue;
      const w = (WORD_BEFORE.exec(before) || WORD_AFTER.exec(after) || [])[1];
      if (w) { if (wordIs(w, price.currency)) return true; continue; }
      if (other || NOT_PRICE_AFTER.test(after) || NOT_PRICE_BEFORE.test(before)) continue;
      const cell = /(?:^|[|\t·•¤])\s*(?:[-*]\s+)?$/.test(before) && /^\s*(?:,-)?\s*(?:$|[|\t·•¤])/.test(after), quoted = /["“]\s*$/.test(before) && /^\s*["”]/.test(after);
      if (cell || quoted || /^,-/.test(after) || PRICE_BEFORE.test(before) || PER_AFTER.test(after) || (minorDigits(price.currency) === 2 && /[.,]\d\d$/.test(n))) return true;
    }
    return false;
  });
}
const REVIEW = "(?:review|rating|vote|opinion|bewertung|rezension|avis|reseñ|recensi|avalia|оцен|отзыв)";
/** Whether a rating is in what was read. (A whole number only where it is said of stars or as a rating.) */
export function ratingRead(texts, rating, of = 5) {
  const near = (x) => Math.round(x * 10) === Math.round(rating * 10);
  return texts.some((text) => {
    for (const { n, before, after } of numbersIn(text)) {
      if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(n) || !near(Number(n.replace(",", ".")))) continue;
      const said = new RegExp("^\\s?(?:(?:/|out of|of|von|sur|de|su)\\s?" + of + "(?!\\d)|-?\\s?(?:stars?|★|⭐|sterne|étoiles|estrellas|stelle))", "i").test(after) || /(?:★|⭐|rat(?:ed|ing)\w*|score\w*|stars?)["'“”:=\s]{0,6}$/i.test(before);
      if (said || (/[.,]/.test(n) && !NOT_PRICE_AFTER.test(after) && !NOT_PRICE_BEFORE.test(before))) return true;
    }
    return false;
  });
}
/** Whether a number of reviews is in what was read ("1,288 reviews", "4.6 (1.3K)"). */
export function reviewsRead(texts, count) {
  return texts.some((text) => {
    for (const { n, before, after } of numbersIn(text)) {
      const k = /^\s?k(?![a-z])/i.exec(after), v = k ? Math.round(Number(n.replace(",", ".")) * 1000) : Number(n.replace(/[.,'’\s\u00a0\u202f]/g, ""));
      if (v !== count) continue;
      const rest = k ? after.slice(k[0].length) : after;
      if (new RegExp("^\\+?\\s?(?:[\\p{L}-]+\\s){0,2}" + REVIEW, "iu").test(rest) || new RegExp(REVIEW + "\\w*[\"'“”:=\\s(]{0,6}$", "iu").test(before) || (/\(\s?$/.test(before) && /^\+?\s?\)/.test(rest)) || /(?<!\d)\d{1,2}[.,]\d[^\d]{1,14}$/.test(before)) return true;
    }
    return false;
  });
}

// ── RESULTS TO CHOOSE FROM (the tool `options`) ──
export const OPTIONS_MAX = 12, OPTION_ID = /^o[a-z0-9]{8}$/;
export const OPTION_KINDS = Object.freeze(["product", "hotel", "flight", "table", "ticket", "other"]);
const line = (t, n) => visible(t, " ").replace(/\s+/g, " ").trim().slice(0, n);
const web = (u) => { try { const x = new URL(String(u || "").trim()); return x.protocol === "https:" && x.hostname.includes(".") && !x.username && !x.password && x.href.length <= 2000 ? x.href : ""; } catch { return ""; } };
export const newOptionId = () => "o" + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
/** A list, also when the AI gave the one thing itself. */
export const listOf = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
/** One result, checked: { option } or { error } (which one, and what is missing). `at`: when it was read, said by the app. */
export function cleanOption(raw, { currency = "", at = 0, n = 1 } = {}) {
  const x = raw && typeof raw === "object" ? raw : {}, who = "item " + n + (x.name ? " (" + line(x.name, 60) + ")" : ""), no = (m) => ({ error: who + ": " + m });
  const name = line(x.name, 160), url = web(x.url);
  if (!name) return no("give its name");
  if (!url) return no("give url: the https address of its own page");
  const said = line(x.price, 60);
  const price = said ? parseMoney(said, currency) : null;
  if (said && !price) return no("“" + said + "” is not one price with its currency: give the amount as the page shows it, and currency (USD, EUR…) when the page only shows a number, or leave price out when it shows none");
  // (Numbers an AI wrote as the page does: "4,5" of 5, "1,234" reviews.)
  const dec = (v) => Number(String(v ?? "").trim().replace(",", ".")), rating = dec(x.rating), out = dec(x.rating_of) || 5, reviews = Math.round(Number(String(x.reviews ?? "").replace(/(\d)[.,\s\u00a0\u202f](?=\d{3}(?!\d))/g, "$1")));
  const facts = listOf(x.facts).map((f) => ({ label: line(f && f.label, 30), value: line(f && f.value, 120) })).filter((f) => f.label && f.value).slice(0, 8);
  const picture = web(x.picture);
  return { option: { name, url, site: siteOf(url), price, ...(line(x.per, 20) ? { per: line(x.per, 20).replace(/^per /i, "") } : {}), ...(line(x.price_note, 80) ? { note: line(x.price_note, 80) } : {}),
    ...(rating > 0 && rating <= out && out <= 100 ? { rating: Math.round(rating * 10) / 10, ...(out !== 5 ? { of: out } : {}) } : {}), ...(reviews > 0 ? { reviews } : {}),
    ...(line(x.from, 60) ? { from: line(x.from, 60) } : {}), ...(picture ? { picture } : {}), ...(line(x.cancellation, 160) ? { cancel: line(x.cancellation, 160) } : {}), ...(facts.length ? { facts } : {}), ...(String(x.available).trim().toLowerCase() === "false" ? { gone: true } : {}), at } };
}
/** A result in one line, for Mate. */
export const optionLine = (o) => "[" + o.id + "] " + o.name + " · " + (o.price ? moneyText(o.price) + (o.per ? " per " + o.per : "") : "no price shown") + " · " + o.site + (o.gone ? " · not available" : "");
/** An address that may be a link or a picture on the page: https, no user or password in it, not too long. Else "". */
export const webAddress = web;
/** An item's own page at the shop the order is at (`site`), or "": never another site's. */
export const itemLink = (u, site) => { const x = web(u); return x && sameShop(x, site) ? x : ""; };
/** What is in an order, as `pay` was given it: [{ name, quantity, price, link, picture }]. `clean`: words the owner may see. */
export const orderItems = (v, clean = String) => listOf(v).filter((x) => x && typeof x === "object" && typeof x.name === "string" && x.name.trim()).slice(0, 20).map((x) => {
  const n = Number(x.quantity), price = ["string", "number"].includes(typeof x.price) ? clean(String(x.price)).trim().slice(0, 30) : "";
  // (An address with something of the owner's taken out of it is no address any more.)
  const at = (u) => { const t = typeof u === "string" ? u.trim() : ""; return t && clean(t) === t ? web(t) : ""; }, link = at(x.link), picture = at(x.picture);
  return { name: clean(x.name).slice(0, 120), ...(Number.isInteger(n) && n > 0 ? { quantity: Math.min(n, 9999) } : {}), ...(price ? { price } : {}), ...(link ? { link } : {}), ...(picture ? { picture } : {}) };
});
/** The same items for a card the server had no part in: a link only to that shop, and no picture (only the server gives its address). */
export const itemsShown = (items, site) => items.map(({ picture: _p, photo: _f, link, ...x }) => ({ ...x, ...(itemLink(link, site) ? { link: itemLink(link, site) } : {}) }));
/** The results the person chose, by what they wrote (the Choose button writes the id), the newest first. */
export const chosenIn = (texts) => [...new Set((Array.isArray(texts) ? texts : []).flatMap((t) => [...String(t || "").matchAll(/\(option (o[a-z0-9]{8})\)/g)].map((m) => m[1])).reverse())].slice(0, 8);

// ── WHAT THE PERSON READS, AND WHAT MATE IS TOLD ──
// The same answer goes to both: Mate hears what to do next, about "the owner"; the person reads only what happened, as "you".
const FOR_MATE = /^(?:don['’]t|never|use|read|look|try|tell|say|ask|give|go on|then|only then|only if|put|open|wait|do|offer|stop)\b/i;
/** A turn's own last words when it ended on a card with nothing said ("asked the owner to take over: …"), as the chat list shows them. */
export const askedWords = (t) => { const s = String(t == null ? "" : t); return /^asked (?:the owner|for a key)\b/.test(s) ? forPerson("A" + s.slice(1)) : s; };
/** An answer to Mate as the person's chat shows it: said to them, without what is for Mate alone. */
export function forPerson(text) {
  const parts = String(text == null ? "" : text).split(/(?<=[.!?][”")]?) +(?=[A-Z“])/), kept = parts.filter((p, i) => i === 0 || !FOR_MATE.test(p));
  return kept.join(" ")
    .replace(/, or tell the owner(?=[.,;]|$)/gi, "").replace(/\bthe owner['’]s\b/gi, (m) => (m[0] === "T" ? "Your" : "your"))
    .replace(/\b(the owner) (has|is|was|says|wants|asks|does|chooses|types|changes)\b/gi, (m, o, v) => (o[0] === "T" ? "You " : "you ") + ({ has: "have", is: "are", was: "were", does: "do" }[v.toLowerCase()] || v.toLowerCase().replace(/s$/, "")))
    .replace(/\bthe owner\b/gi, (m) => (m[0] === "T" ? "You" : "you"));
}
/** What is asked on an order's card, in words: "Pay $73.00 on shop.example". */
export const orderStep = (o, site) => { const m = o.money || (o.total ? parseMoney(o.total, o.currency || "") : null), t = m ? (m.amount > 0 ? moneyText(m) : "") : String(o.total || ""); return ((o.kind === "book" ? "Book" : "Pay") + (t ? " " + t : "") + " on " + site).slice(0, 300); };
/** Whether two ways of writing where an order ships are the same place: one may say more of it than the other. */
export const sameAddress = (a, b) => { const x = " " + words(a) + " ", y = " " + words(b) + " "; return !b || x === y || (!!words(a) && (x.includes(y) || y.includes(x))); };
/** A reason for asking, without what it says of the payment card (used once the person has given theirs, when that can only be a guess). */
export const aboutCard = (why) => String(why || "").split(/(?<=[.!?])\s+/).filter((t) => !/\b(?:cards?|cardholder|payment details)\b/i.test(t)).join(" ");
/** What an element of no name is, in words: never its number ("Clicked a button", not "Clicked “e161”"). */
export function kindWords(e) {
  const t = String((e && e.tag) || ""), k = String((e && e.type) || ""), r = String((e && e.role) || "");
  return r === "button" || t === "button" || /^(submit|button|reset|image)$/.test(k) ? "a button" : t === "a" || r === "link" ? "a link" : k === "checkbox" || r === "checkbox" || r === "switch" ? "a checkbox" : k === "radio" || r === "radio" ? "a choice" : t === "select" || r === "combobox" || r === "listbox" ? "a list" : /^(input|textarea)$/.test(t) || r === "textbox" ? "a field" : t === "img" || r === "img" ? "a picture" : "";
}

// ── PHOTOS FROM THE SHOP'S OWN PAGE (2026-12-28) ──
// The page Mate has open says what its picture is: the product's own data, its preview picture, or the largest one on it; a list of results
// has one beside each link. Read where the page already is, in Mate's browser: nothing more is fetched. Which one is an item's is decided
// here, by its link or its name, and it is shown only by the signed address, as one Mate gives itself (src/gloopy-purchases.mjs).
// (A shop that names its products in the address's query, ?id=12: that part is the item; the rest of a query is how one got there.)
const ID_IN_QUERY = /^(?:id|pid|p|sku|code|article|item|product|(?:item|product|prod|article|hotel)_?id)$/i;
/** Runs in the page → { url, name, product, ld, og, main, logos, links: [[address, picture]] }. */
export const PHOTOS_JS = `(() => {
  const abs = (u) => { if (!u) return ''; try { const x = new URL(String(u || ''), document.baseURI); return /^https?:$/.test(x.protocol) && x.href.length <= 2000 ? x.href : ''; } catch { return ''; } };
  const one = (x) => String(x || '').replace(/\\s+/g, ' ').trim().slice(0, 200), meta = (n) => { const m = document.querySelector('meta[property="' + n + '"], meta[name="' + n + '"]'); return m ? m.getAttribute('content') : ''; };
  const pics = (v) => (Array.isArray(v) ? v : [v]).map((x) => (x && typeof x === 'object' ? x.url || x.contentUrl : x)).filter((x) => typeof x === 'string').map(abs).filter(Boolean);
  const out = { url: location.href, name: '', product: false, ld: [], og: abs(meta('og:image:secure_url') || meta('og:image') || meta('twitter:image')), main: '', logos: [], links: [], prices: [] };
  const things = [], walk = (v, n) => { if (!v || typeof v !== 'object' || n > 4 || things.length > 60) return; if (Array.isArray(v)) return v.slice(0, 60).forEach((x) => walk(x, n + 1)); things.push(v); walk(v['@graph'], n + 1); walk(v.mainEntity, n + 1); if (v.logo) out.logos.push(...pics(v.logo)); };
  for (const s of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 20)) { if (s.textContent.length > 400000) continue; try { walk(JSON.parse(s.textContent), 0); } catch { /* not readable */ } }
  const is = (v, re) => [].concat(v['@type'] || []).some((t) => re.test(String(t))), p = things.filter((v) => is(v, /^(?:https?:\\/\\/schema\\.org\\/)?(?:Product|ProductGroup|Hotel|LodgingBusiness|Restaurant|Event|Book|Vehicle|Car|Apartment|VacationRental)$/) && v.name);
  if (p.length === 1 || (p.length && p.every((v) => one(v.name) === one(p[0].name)))) { out.product = true; out.name = one(p[0].name); out.ld = p.flatMap((v) => pics(v.image)).slice(0, 5); }
  // (What it costs, as the shop's own data says it, or a number with its currency right beside it or once for the page: for a price Mate read
  // where the currency stood somewhere else.)
  const cost = (n, c, more) => { const t = String(n == null ? '' : n).trim(); if (/^\\d[\\d.,'’\\s]{0,14}$/.test(t) && c && out.prices.length < 80) out.prices.push([t, String(c).trim().slice(0, 8), more || '']); };
  const offers = (o, n) => { for (const x of [].concat(o || []).slice(0, 40)) if (x && typeof x === 'object' && n < 4) { cost(x.price, x.priceCurrency, 'data'); cost(x.lowPrice, x.priceCurrency, 'data'); for (const s of [].concat(x.priceSpecification || []).slice(0, 5)) if (s && !/ListPrice|SRP|MSRP/i.test(String(s.priceType))) cost(s.price, s.priceCurrency || x.priceCurrency, 'data'); offers(x.offers, n + 1); } };
  if (out.product) for (const v of p) { offers(v.offers, 0); for (const w of [].concat(v.hasVariant || []).slice(0, 40)) offers(w && w.offers, 0); }
  for (const k of ['product:price', 'og:price', 'product:sale_price']) cost(meta(k + ':amount'), meta(k + ':currency'), 'data');
  for (const m of [...document.querySelectorAll('[itemprop="price"]')].slice(0, 5)) { const c = (m.closest('[itemscope]') || document).querySelector('[itemprop="priceCurrency"]'); if (c) cost(m.getAttribute('content') || m.textContent, c.getAttribute('content') || c.textContent, 'data'); }
  const SIGN = /^(?:[A-Z]{3}|[A-Z]{0,3}[$€£¥₹₩₺₽₴₪₱₫฿]|zł|Kč|Ft)$/, PRICE = /price|cost|fare|amount|preis|prix|precio|prezzo|pre[cç]o/i, seenOn = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const leaves = [...document.querySelectorAll('body *')].slice(0, 12000).filter((n) => !n.children.length && n.textContent.length < 40 && !/^(?:SCRIPT|STYLE|OPTION)$/.test(n.tagName)), signs = leaves.filter((n) => SIGN.test(n.textContent.trim()) && seenOn(n)), once = [...new Set([...signs.map((n) => n.textContent.trim()), ...leaves.map((n) => (/^(?:all )?(?:prices?|currency|preise)(?: (?:shown|are|is))?(?: in)?[ :(]+([A-Z]{3}|[$€£¥])\\)?\\.?$/i.exec(n.textContent.trim()) || [])[1]).filter(Boolean)])];
  for (const n of leaves) {
    const t = n.textContent.trim(); if (!/^\\d[\\d.,'’ \\u00a0\\u202f]*$/.test(t) || out.prices.length >= 80 || !seenOn(n)) continue;
    const by = [n.previousElementSibling, n.nextElementSibling].filter(Boolean).map((x) => x.textContent.trim()).find((x) => SIGN.test(x)) || (n.parentElement && (new RegExp('^(\\\\D{1,4})\\\\s*' + t.replace(/[.]/g, '\\\\.') + '$').exec(n.parentElement.textContent.trim()) || [])[1]);
    if (by && SIGN.test(by.trim())) { cost(t, by.trim()); continue; }
    let price = false; for (let e = n, k = 0; e && k < 3 && !price; e = e.parentElement, k++) price = PRICE.test([e.id, e.getAttribute('class'), e.getAttribute('data-testid'), e.getAttribute('aria-label'), e.getAttribute('itemprop')].join(' '));
    if (price && once.length === 1) cost(t, once[0]);
  }
  if (!out.product && /product|hotel|restaurant|book/i.test(String(meta('og:type')))) out.product = true;
  if (!out.name) { const h = document.querySelector('h1'); out.name = one((h && h.innerText) || meta('og:title')); }
  const src = (i) => abs(i.currentSrc || i.getAttribute('src') || i.getAttribute('data-src')), chrome = (n) => !!n.closest('header, footer, nav, [role=banner], [role=contentinfo]');
  let best = 0;
  for (const i of [...document.images].slice(0, 400)) { const r = i.getBoundingClientRect(), a = r.width * r.height; if (r.width >= 180 && r.height >= 180 && r.top < 1600 && a > best && !chrome(i) && src(i)) { best = a; out.main = src(i); } }
  // (A result in a list: the smallest part of the page around its link that has a picture, with no other result's link in it.)
  const key = (h) => { try { const x = new URL(h); return x.origin + x.pathname + [...x.searchParams].filter(([k]) => ${ID_IN_QUERY}.test(k)).map((q) => q.join('=')).sort().join('&'); } catch { return ''; } }, at = (a) => key(abs(a.getAttribute('href'))), here = key(location.href), seen = new Set();
  const kin = (x, y) => { try { const a = new URL(x), b = new URL(y), p = a.pathname.split('/'), q = b.pathname.split('/'); return a.origin === b.origin && p.length === q.length && (p.length > 2 ? p[1] === q[1] : a.pathname === b.pathname); } catch { return false; } };
  for (const a of [...document.querySelectorAll('a[href]')].slice(0, 1500)) {
    if (out.links.length >= 120) break;
    const h = at(a); if (!h || seen.has(h) || h === here || chrome(a)) continue;
    for (let n = a, k = 0; n && n !== document.body && k < 9; n = n.parentElement, k++) {
      // (Another result's link in it, or several pictures and several links: whose picture it is can't be told.)
      const others = k ? [...n.querySelectorAll('a[href]')].slice(0, 80).filter((b) => at(b) !== h && !b.contains(a)) : [];
      if (others.some((b) => b.querySelector('img') || kin(b.href, a.href))) break;
      const all = [...n.querySelectorAll('img')].map((x) => [x, x.getBoundingClientRect()]).filter(([x, r]) => r.width >= 60 && r.height >= 60 && src(x)).sort((x, y) => y[1].width * y[1].height - x[1].width * x[1].height), i = all[0];
      if (!i) continue;
      if (new Set(all.map((x) => src(x[0]))).size > 1 && new Set(others.map(at)).size > 1) break;
      seen.add(h); out.links.push([abs(a.getAttribute('href')).slice(0, 1000), src(i[0])]); break;
    }
  }
  return JSON.stringify(out);
})()`;
/** What the page said, with only what can be used in it; null when it is nothing. */
export function photosOf(raw) {
  let v = raw; if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== "object" || !siteOf(v.url)) return null;
  // (A shop that still writes http in its own data has the same picture over https.)
  const pic = (u) => web(String(u || "").replace(/^http:/, "https:")), list = (l, n) => (Array.isArray(l) ? l : []).slice(0, n);
  return { url: String(v.url).slice(0, 2000), name: String(v.name || "").slice(0, 200), product: v.product === true, ld: list(v.ld, 5).map(pic).filter(Boolean), og: pic(v.og), main: pic(v.main), logos: list(v.logos, 10).map(pic).filter(Boolean), prices: list(v.prices, 80).filter((x) => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string").map((x) => [x[0].slice(0, 20), x[1].slice(0, 8), x[2] === "data"]), links: list(v.links, 120).filter((x) => Array.isArray(x) && typeof x[0] === "string").map((x) => [x[0], pic(x[1])]).filter((x) => x[1]) };
}
const words = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const place = (u) => { try { const x = new URL(u); return siteOf(x.hostname) + x.pathname.replace(/\/+$/, "") + [...x.searchParams].filter(([k]) => ID_IN_QUERY.test(k)).map((q) => q.join("=")).sort().join("&"); } catch { return ""; } };
/** Whether a price is that item's by its own page (or a list with its link in it): that very number, as a price there, in that currency. */
export function priceOnPage({ name = "", link = "" } = {}, site, pages, price) {
  const at = link ? place(link) : "", n = words(name);
  return (Array.isArray(pages) ? pages : []).some((p) => {
    if (!p || !sameShop(p.url, site)) return false;
    const own = (at && place(p.url) === at) || (p.product && n && words(p.name) === n);
    if (!own && !(at && p.links.some((x) => place(x[0]) === at))) return false;
    return (p.prices || []).some(([t, cur, data]) => {
      if (data && !own) return false;
      const code = CURRENCIES.includes(cur.toUpperCase()) ? cur.toUpperCase() : "", m = code ? { currency: code, sure: true } : amountsIn(cur + "1", price.currency)[0];
      if (!m || !sameCurrency(m, price.currency)) return false;
      // (The shop's data writes decimals with a point, always: 1299.00.)
      return data && /^\d+(?:\.\d+)?$/.test(t) ? Math.round(Number(t) * 10 ** minorDigits(price.currency)) === price.amount : minorOf(t, price.currency) === price.amount;
    });
  });
}
/** A shop's sign, or a stand-in for a picture, by its address: never an item's photo (unless that is what the item is called). */
const notPhoto = (u, name) => { let p = ""; try { p = decodeURIComponent(new URL(u).pathname).toLowerCase(); } catch { return true; } const file = p.split("/").pop() || ""; return /\.(?:svg|ico)$/.test(file) || /\/(?:logos?|icons?|favicons?|flags?|sprites?)\//.test(p) || (/(?:^|[^a-z])(?:logo(?:type)?s?|favicon|sprite|placeholder|no[-_]?(?:image|photo|picture)|apple-touch-icon|social[-_]?(?:share|card|image|preview)|share[-_]?image|default[-_]?(?:image|og|share)|og[-_]?(?:image|default)|blank|spacer|pixel)(?![a-z])/.test(file) && !/\blogo\b/.test(words(name))); };
/**
 * AN ITEM'S PHOTO from the pages Mate had open (`pages`: photosOf's, oldest first), or "": from the item's own page, found by its link, or
 * by its name at the same shop; else from the list it stood in, by its link. Never guessed: no match is no photo.
 */
export function photoFor({ name = "", link = "" } = {}, site, pages) {
  const all = (Array.isArray(pages) ? pages : []).filter((p) => p && sameShop(p.url, site)).slice().reverse(), at = link ? place(link) : "", n = words(name);
  const near = (p) => { const m = words(p.name); return !!n && !!m && (m === n || (Math.min(m.length, n.length) >= 8 && ((" " + m + " ").includes(" " + n + " ") || (" " + n + " ").includes(" " + m + " ")))); };
  // (The same preview picture on two different pages is the shop's own.)
  const shared = (u, p) => all.some((q) => place(q.url) !== place(p.url) && q.og === u && words(q.name) !== words(p.name));
  const own = (at && all.find((p) => place(p.url) === at)) || all.find((p) => p.product && near(p));
  if (own) { const u = [...own.ld, own.og, own.main].find((x) => x && !notPhoto(x, name) && !own.logos.includes(x) && !(x === own.og && !own.ld.includes(x) && shared(x, own))); if (u) return u; }
  if (at) for (const p of all) { const hit = p.links.find((x) => place(x[0]) === at); if (hit && !notPhoto(hit[1], name) && !p.logos.includes(hit[1])) return hit[1]; }
  return "";
}
