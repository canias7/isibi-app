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
export const itemsShown = (items, site) => items.map(({ picture: _p, link, ...x }) => ({ ...x, ...(itemLink(link, site) ? { link: itemLink(link, site) } : {}) }));
/** The results the person chose, by what they wrote (the Choose button writes the id), the newest first. */
export const chosenIn = (texts) => [...new Set((Array.isArray(texts) ? texts : []).flatMap((t) => [...String(t || "").matchAll(/\(option (o[a-z0-9]{8})\)/g)].map((m) => m[1])).reverse())].slice(0, 8);
