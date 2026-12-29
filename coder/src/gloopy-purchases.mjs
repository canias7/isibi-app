// WHAT MATE BUYS AND BOOKS, WRITTEN DOWN BEFORE IT IS PAID (2026-12-25). Every order and booking has a record here before its last
// button is pressed: the shop, what it is, the total, the delivery and the cancellation rule. From it come the receipt in the chat, the
// list of purchases, the spending limits, and never paying twice:
//   ready    written down, nothing pressed yet
//   placing  the last button is being pressed: from here until the shop's page says how it went, nothing else is bought there. A Mate
//            that stopped half-way, a lost connection or another device finds it so, and has to look at the shop first
//   paid / failed / cancelled
// The choices and limits are looked at HERE, at each step, by what is written down: nothing the AI says can skip them. A saved card
// goes to Mate's computer only for a record that is `ready` (gloopy-desktop.mjs vaultAnswer).
import { bodyUpTo } from "./host-cloud.mjs";
import { visible } from "../container/mate-core.mjs";
import { readJson, getJson, putJson, updateJson } from "./coder-store.mjs";
import { cleanMoney, moneyText, minorDigits, priceMoved, sameShop, siteOf, parseMoney, newOptionId, webAddress, itemLink, whenKey, otherWhen, couponOf, OPTION_ID, CURRENCIES } from "../container/gloopy-shop.mjs";

const keyOf = (uid) => "coder/" + uid + "/gloopy/purchases.json", offersKey = (uid) => "coder/" + uid + "/gloopy/offers.json";
export const RATES_KEY = "coder-rates/ecb.json", RATES_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
export const PURCHASES_MAX = 500, OFFERS_MAX = 200, READY_MS = 24 * 3600e3, AGAIN_MS = 12 * 3600e3, YES_MS = 3600e3, OFFER_MS = 30 * 86400e3, CHECK_MS = 5 * 60e3;
const line = (t, n) => visible(t, " ").replace(/\s+/g, " ").trim().slice(0, n);
const ID = /^b[a-z0-9]{8}$/;
const zoneOk = (z) => { try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return typeof z === "string" && z.length <= 64; } catch { return false; } };
const monthOf = (at, tz) => { const p = new Intl.DateTimeFormat("en-CA", { timeZone: zoneOk(tz) ? tz : "UTC", year: "numeric", month: "2-digit" }).formatToParts(new Date(at)); return p.find((x) => x.type === "year").value + "-" + p.find((x) => x.type === "month").value; };

const clean = (v) => ({ list: Array.isArray(v && v.list) ? v.list.filter((x) => x && ID.test(x.id)) : [], limits: v && v.limits && typeof v.limits === "object" ? v.limits : {} });
export const readPurchases = async (bucket, uid) => clean((await readJson(bucket, keyOf(uid), null)).value);
/** The limits: { each, month } in whole smallest units of `currency`; one that is off isn't there. */
export const limitsOf = (s) => { const l = s.limits || {}, c = CURRENCIES.includes(l.currency) ? l.currency : "USD", n = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : null); return { currency: c, each: n(l.each), month: n(l.month), tz: zoneOk(l.tz) ? l.tz : "UTC" }; };

// ── OTHER CURRENCIES, FOR THE LIMITS: the European Central Bank's daily rates (public, no key), kept a day. ──
export async function readRates(bucket, { fetchFn = fetch, now = Date.now() } = {}) {
  const was = await getJson(bucket, RATES_KEY, null), ok = was && was.rates && typeof was.rates === "object";
  if (ok && now - was.at < 20 * 3600e3) return was.rates;
  try {
    const r = await fetchFn(RATES_URL, { signal: AbortSignal.timeout(8000) }), t = r.ok ? await r.text() : "", rates = { EUR: 1 };
    for (const m of t.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) if (Number(m[2]) > 0) rates[m[1]] = Number(m[2]);
    if (Object.keys(rates).length > 10) { await putJson(bucket, RATES_KEY, { at: now, rates }).catch(() => {}); return rates; }
  } catch { /* the kept ones, below */ }
  return ok && now - was.at < 7 * 86400e3 ? was.rates : null;
}
/** Money in another currency, or null when there is no rate for it. */
export function inCurrency(m, to, rates) {
  if (m.currency === to) return m.amount;
  const a = rates && rates[m.currency], b = rates && rates[to];
  return a > 0 && b > 0 ? Math.round((m.amount / 10 ** minorDigits(m.currency) / a) * b * 10 ** minorDigits(to)) : null;
}
const counts = (x) => x.total && (x.status === "paid" || x.status === "placing");
/** What went out in a month: { amount, all } in one currency (`all` false: something had no rate). */
export function spentIn(list, { currency, tz, month, rates, except = "" }) {
  let amount = 0, all = true;
  for (const x of list) if (counts(x) && x.id !== except && monthOf(x.placedAt || x.at, tz) === month) { const n = inCurrency(x.total, currency, rates); if (n === null) all = false; else amount += n; }
  return { amount, all };
}
/** Why an order is over the person's limits, or "" (`total`: money). */
export function overLimit(s, total, { now, rates, except = "" }) {
  const l = limitsOf(s);
  if (l.each === null && l.month === null) return "";
  const n = inCurrency(total, l.currency, rates), of = (x) => moneyText({ amount: x, currency: l.currency });
  if (n === null) return "the owner has a spending limit in " + l.currency + ", and " + moneyText(total) + " can't be compared with it right now (no exchange rate)";
  if (l.each !== null && n > l.each) return moneyText(total) + " is over the owner's limit of " + of(l.each) + " for one purchase";
  if (l.month !== null) {
    const had = spentIn(s.list, { currency: l.currency, tz: l.tz, month: monthOf(now, l.tz), rates, except });
    if (!had.all) return "the owner has a spending limit for each month, and what went out this month can't be added up right now (no exchange rate)";
    if (had.amount + n > l.month) return moneyText(total) + " would go over the owner's limit of " + of(l.month) + " for this month (" + of(had.amount) + " of it is used)";
  }
  return "";
}
const needsRates = (s, total) => { const l = limitsOf(s); return (l.each !== null || l.month !== null) && ((total && total.currency !== l.currency) || (l.month !== null && s.list.some((x) => counts(x) && x.total.currency !== l.currency))); };
const LIMIT_SAYS = ". Nothing was paid. Don't split the order, use another card or pay another way: tell the owner the total and which limit it is over (they change it on Mate's Permissions page, under Spending limits).";

const itemsOf = (list) => (Array.isArray(list) ? list : []).filter((x) => x && line(x.name, 1)).slice(0, 20).map((x) => ({ name: line(x.name, 120), ...(Number.isInteger(x.quantity) && x.quantity > 0 ? { quantity: Math.min(x.quantity, 9999) } : {}), ...(line(x.price, 30) ? { price: line(x.price, 30) } : {}) }));
/**
 * EACH ITEM'S OWN PAGE AND PICTURE, for the order's card (2026-12-27): a link only to the very shop the order is at, a picture only by the
 * signed address that shows it through this server. What an order leaves out comes from the results Mate showed the owner of that shop
 * (`offers`: the one of the same name, or the one they chose when the order is one thing); then a photo the app read off the item's own page
 * (`photo`).
 */
async function itemsWithPages(env, list, items, site, offers, chosen) {
  const given = (Array.isArray(list) ? list : []).filter((x) => x && line(x.name, 1)).slice(0, 20), here = offers.filter((o) => sameShop(o.site, site));
  return Promise.all(items.map(async (it, i) => {
    const o = here.findLast((y) => same(y.name) === same(it.name)) || (items.length === 1 ? here.find((y) => chosen.includes(y.id)) : null) || {}, x = given[i] || {};
    const link = itemLink(x.link, site) || itemLink(o.url, site), pic = (webAddress(x.picture) && (await picAddress(env, webAddress(x.picture)))) || o.pic || (webAddress(x.photo) && (await picAddress(env, webAddress(x.photo)))) || "";
    return { ...it, ...(link ? { link } : {}), ...(pic ? { pic } : {}) };
  }));
}
const same = (t) => line(t, 200).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const nameIn = (x) => (x.items && x.items.length ? x.items.map((i) => i.name) : [x.what]).map(same).filter(Boolean);
const basket = (x) => ((x.items || []).length ? x.items.map((i) => same(i.name) + "×" + (i.quantity || 1)) : [same(x.what)]).sort().join("|");
// (The same names, or each said a little shorter or longer than before.)
const sameThings = (a, b) => a.length === b.length && a.every((n) => b.some((m) => n === m || (" " + n + " ").includes(" " + m + " ") || (" " + m + " ").includes(" " + n + " ")));
/** The same purchase at the same shop (a booking for another day or time is another one): the same things and how many of each, or the same total for things of the same names. Another basket with one of them in it is another purchase. (Money sent: the same one and the same total.) */
const alike = (a, b) => a.kind === "send" || b.kind === "send" ? a.kind === b.kind && same(a.what) === same(b.what) && !!a.total && !!b.total && a.total.amount === b.total.amount : a.kind === "book" && b.kind === "book" && otherWhen(a.delivery, b.delivery) ? false : basket(a) === basket(b) || (!!a.total && !!b.total && a.total.amount === b.total.amount && a.total.currency === b.total.currency && (!(a.items || []).length || !(b.items || []).length || sameThings(nameIn(a), nameIn(b))));
const what = (x) => (x.kind === "book" ? "booking" : x.kind === "send" ? "transfer" : "order");
const when = (at, tz) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
const refused = (error, more = {}) => ({ error, ...more });

/** One question from Mate's computer about buying (never from the page, and never with a card in the answer) → its answer. */
export async function purchaseAnswer(env, bucket, uid, p, { perms, fetchFn = fetch, now = Date.now(), zone = "" } = {}) {
  const op = String((p && p.op) || "");
  if (op === "offers") return keepOffers(bucket, uid, p.options, { env, now });
  if (op === "open") { const s = await readPurchases(bucket, uid), x = openAt(s, siteOf(p.site), now); return { ok: true, order: x ? forMate(x, now) : null, ...(!x && lastCancelled(s, siteOf(p.site), now) ? { cancelled: true } : {}) }; }
  if (op === "start") return startPurchase(env, bucket, uid, p, { perms, fetchFn, now, zone });
  if (op === "asked") { const r = await change(bucket, uid, p.id, (x) => (x.status === "ready" ? { ...x, asked: line(p.step, 500) } : null)); return r ? { ok: true } : refused("there is no such order"); }
  if (op === "place") return placePurchase(bucket, uid, p.id, { perms, fetchFn, now, kind: p.kind });
  if (op === "done") return donePurchase(bucket, uid, p.id, { paid: p.paid === true, note: p.note, payWith: p.payWith, looked: p.looked === true, now });
  return refused("not something that can be asked");
}
/** The order that matters at a shop now: one being placed, else the newest that is ready. */
function openAt(s, site, now) {
  const mine = s.list.filter((x) => !site || sameShop(x.site, site)).slice().reverse();
  return mine.find((x) => x.status === "placing") || mine.find((x) => x.status === "ready" && now - x.at < READY_MS) || null;
}
const lastCancelled = (s, site, now) => { const x = s.list.filter((y) => !site || sameShop(y.site, site)).at(-1); return !!x && x.status === "cancelled" && now - (x.doneAt || 0) < YES_MS; };
// THE PERSON'S YES ON THE ORDER'S CARD, given before their card is asked for (2026-12-28): written down here by their answer alone
// (coder-routes.mjs answerCard), never for Mate's asking. It is for that total and those things, in that chat, for an hour, and for one
// press of the last button.
const sumOf = (x) => JSON.stringify([x.kind, x.total ? [x.total.amount, x.total.currency] : 0, (x.items || []).map((i) => [same(i.name), i.quantity || 1]), x.chat, ...(x.kind === "book" ? [whenKey(x.delivery)] : [])]);
const yesOk = (x, now) => !!x.yes && x.yes.sum === sumOf(x) && now - x.yes.at < YES_MS;
export async function yesPurchase(bucket, uid, id, total, now = Date.now()) {
  const r = await change(bucket, uid, id, (x) => (x.status === "ready" && x.total && moneyText(x.total) === total ? { ...x, yes: { at: now, sum: sumOf(x), total } } : refused("the order changed since the card was shown")));
  return !r ? refused("there is no such order") : r.error ? r : { ok: true };
}
const forMate = (x, now) => ({ ...(yesOk(x, now) ? { yes: true } : x.yes && x.total && x.yes.total !== moneyText(x.total) ? { before: x.yes.total } : {}), id: x.id, status: x.status, kind: x.kind, site: x.site, what: x.what, total: x.total ? moneyText(x.total) : "", money: x.total || null, ...(x.items && x.items.length ? { items: x.items } : {}), ...(x.coupon ? { coupon: x.coupon } : {}), ...(x.payWith ? { payWith: x.payWith } : {}), ...(x.asked ? { asked: x.asked } : {}), ...(x.delivery ? { delivery: x.delivery } : {}), ...(x.cancel ? { cancel: x.cancel } : {}), ...(x.under ? { under: x.under } : {}), ...(x.placedAt ? { minutes: Math.round((now - x.placedAt) / 60e3) } : {}) });
async function change(bucket, uid, id, fn) {
  if (!ID.test(String(id || ""))) return null;
  let out = null;
  await updateJson(bucket, keyOf(uid), (v) => { out = null; const s = clean(v), x = s.list.find((y) => y.id === id), n = x ? fn(x, s) : null; if (!n || n.error) { out = n; return undefined; } out = n; return { ...s, list: s.list.map((y) => (y.id === id ? n : y)) }; }, { tries: 8 });
  return out;
}

/** An order written down before anything is paid → { ok, order } | { error } | { price: { was, now, name } } (dearer than when it was chosen). */
export async function startPurchase(env, bucket, uid, p, { perms, fetchFn = fetch, now = Date.now(), zone = "" }) {
  // (Through a connected app, 2026-12-29: `app`. Its price may not be known, then the person is asked while a limit is on; and `asks`: they are asked anyway, so one over a limit is said on that card. It still goes only within the limits: placePurchase.)
  const kind = p.kind === "book" || p.kind === "send" ? p.kind : "buy", app = p.app === true && kind !== "send", total = cleanMoney(p.total), site = siteOf(p.site);
  // (Money sent to somebody, 2026-12-27: its own row, and the same limits. One with no amount shown can't be held to a limit.)
  if (kind === "send" && perms.transfer === "deny") return refused("the owner's Permissions page never allows this (Send money)");
  if (kind === "send" && !total) { const l = limitsOf(await readPurchases(bucket, uid)); if (l.each !== null || l.month !== null) return refused("the owner has a spending limit, and how much this sends isn't shown in one amount with its currency: go to the step that shows it, or tell the owner", { limit: true }); }
  if (perms.buy === "deny" && (kind === "buy" || (total && total.amount > 0))) return refused("the owner's Permissions page never allows this (Buy or pay)");
  if (kind === "book" && perms.book === "deny") return refused("the owner's Permissions page never allows this (Book or reserve)");
  if (!site) return refused("the order has no shop");
  if (!total && kind === "buy" && !app) return refused("the order has no total");
  const x0 = { site, shop: line(p.shop, 80) || site, kind, what: line(p.what, 200), items: itemsOf(p.items), total: total || null, delivery: line(p.delivery, 200), cancel: line(p.cancel, 200), chat: line(p.chat, 60), ...(app ? { app: true } : {}) };
  const coupon = couponOf({ code: line(p.coupon && p.coupon.code, 60), off: line(p.coupon && p.coupon.off, 40) }); if (coupon) x0.coupon = coupon;
  if (!x0.what) return refused("say what is being bought");
  // THE PRICE THEY CHOSE IT AT: the results Mate showed are kept here, so it is the app's number and not Mate's.
  const chosen = (Array.isArray(p.chosen) ? p.chosen : []).filter((i) => OPTION_ID.test(i)).slice(0, 8);
  const offers = chosen.length || x0.items.length ? await readOffers(bucket, uid, now) : [];
  if (kind === "book" && line(p.under, 120)) x0.under = line(p.under, 120);
  x0.items = await itemsWithPages(env, p.items, x0.items, site, offers, chosen);
  // (A booking written down in words only: its place's page and photo, from the results shown.)
  if (kind === "book" && !x0.items.length && chosen.length) { const one = await itemsWithPages(env, [], [{ name: x0.what }], site, offers, chosen); if (one[0].link || one[0].pic) x0.items = one; }
  if (chosen.length && total) {
    const hit = chosen.map((i) => offers.find((o) => o.id === i)).find((o) => o && o.price && (sameShop(o.site, site) || ["flights", "hotels"].includes(o.found)));
    if (hit) {
      x0.option = hit.id; x0.was = hit.price;
      const one = x0.items.find((i) => same(i.name) === same(hit.name)) || (x0.items.length === 1 ? x0.items[0] : x0.items.find((i) => same(i.name).includes(same(hit.name)) || same(hit.name).includes(same(i.name))));
      const price = one && one.price ? parseMoney(one.price, hit.price.currency) : null;
      if (!price && priceMoved(hit.price, total)) return refused("the owner chose “" + hit.name + "” at " + moneyText(hit.price) + (hit.per ? " per " + hit.per : "") + ": give items with the price of one" + (hit.per ? " " + hit.per : "") + " as the page shows it now", { work: true });
      const nowAt = price || total;
      if (p.priceOk !== true && priceMoved(hit.price, nowAt)) return { price: { was: moneyText(hit.price), now: moneyText(nowAt), name: hit.name, ...(hit.per ? { per: hit.per } : {}) }, items: x0.items };
    }
  }
  const rates0 = await readPurchases(bucket, uid), rates = total && needsRates(rates0, total) ? await readRates(bucket, { fetchFn, now }) : null;
  let out = null;
  await updateJson(bucket, keyOf(uid), (v) => {
    const s = clean(v), here = s.list.filter((x) => sameShop(x.site, site)), tz = limitsOf(s).tz !== "UTC" ? limitsOf(s).tz : zoneOk(zone) ? zone : "UTC";
    const half = here.find((x) => x.status === "placing");
    if (half) { out = refused((half.kind === "book" || half.kind === "send" ? "a " : "an ") + what(half) + " here (" + half.what + (half.total ? ", " + moneyText(half.total) : "") + ", " + when(half.placedAt, tz) + ") may already have gone through. Look for its confirmation first (the page, the shop's order history, or the owner's email), then say how it went with pay and result. Only then can another be started here.", { unsure: half.id }); return undefined; }
    const bought = here.filter((x) => x.status === "paid" && now - (x.placedAt || x.at) < AGAIN_MS && alike(x, x0)).at(-1);
    // (The same money to the same one again may be meant: the card says so, and it is never sent without one.)
    const twice = (kind === "send" || app) && bought ? "The same was " + (kind === "send" ? "sent" : bought.kind === "book" ? "booked" : "bought") + " here on " + when(bought.placedAt || bought.at, tz) + "." : "";
    if (bought && kind !== "send" && !app && !(p.again === true && p.byOwner === true)) { out = refused("this was already " + (bought.kind === "book" ? "booked" : "bought") + " here: " + bought.what + (bought.total ? ", " + moneyText(bought.total) : "") + ", " + when(bought.placedAt || bought.at, tz) + ". Don't do it twice. Only if the owner asked for another one after that, use pay again with again: true.", { twice: true }); return undefined; }
    const over = total ? overLimit(s, total, { now, rates }) : "";
    if (over && !(app && p.asks === true)) { out = refused(over + LIMIT_SAYS, { limit: true }); return undefined; }
    const l = limitsOf(s), unknown = app && !total && (l.each !== null || l.month !== null);
    // (One order is ready at a shop at a time: the same checkout looked at again, with a new total or delivery, is the same order.)
    const old = here.filter((x) => x.status === "ready" && !!x.app === app && (!app || (x.chat === x0.chat && alike(x, x0)))).at(-1);
    const x = { id: old ? old.id : "b" + newOptionId().slice(1), ...x0, ...(old && old.yes && p.moved !== true && now - old.yes.at < YES_MS ? { yes: old.yes } : {}), status: "ready", at: now };
    out = { ok: true, order: forMate(x, now), ...(twice ? { twice } : {}), ...(over ? { over } : {}), ...(unknown ? { unknown } : {}) };
    const list = [...s.list.filter((y) => y.id !== x.id && !(y.status === "ready" && now - y.at > READY_MS)), x];
    return { ...s, ...(zoneOk(zone) && !s.limits.tz ? { limits: { ...s.limits, tz: zone } } : {}), list: list.length > PURCHASES_MAX ? list.filter((y, i) => y.status === "placing" || i >= list.length - PURCHASES_MAX) : list };
  }, { tries: 8 });
  return out;
}
/** THE LAST LOOK, right before the button is pressed: only a ready order goes, and only once, whoever asks. → { ok } | { error } */
export async function placePurchase(bucket, uid, id, { perms, fetchFn = fetch, now = Date.now(), kind = "" }) {
  const s0 = await readPurchases(bucket, uid), x0 = s0.list.find((x) => x.id === id);
  const rates = x0 && x0.total && needsRates(s0, x0.total) ? await readRates(bucket, { fetchFn, now }) : null;
  const r = await change(bucket, uid, id, (x, s) => {
    if (x.status !== "ready") return refused(x.status === "placing" ? "this order's last button was already pressed: look whether it went through" : "this order is over: start it again with pay");
    if (now - x.at > READY_MS) return refused("the total was read more than a day ago: read it again and use pay again");
    if ((x.kind !== "send" && ((x.total && x.total.amount > 0) || (x.app && x.kind === "buy")) && perms.buy === "deny") || (kind === "buy" && perms.buy === "deny")) return refused("the owner's Permissions page never allows this (Buy or pay)");
    if (x.kind === "book" && perms.book === "deny") return refused("the owner's Permissions page never allows this (Book or reserve)");
    if (x.kind === "send" && perms.transfer === "deny") return refused("the owner's Permissions page never allows this (Send money)");
    if (kind === "buy" && !x.total) return refused("this step pays, and the order has no total: use pay again with the total");
    if (s.list.some((y) => y.id !== id && y.status === "placing" && sameShop(y.site, x.site))) return refused("another order here may already have gone through: look first");
    const over = x.total ? overLimit(s, x.total, { now, rates, except: id }) : "";
    if (over) return refused(over + LIMIT_SAYS, { limit: true });
    const { asked: _a, yes: _y, ...rest } = x;
    return { ...rest, status: "placing", placedAt: now };
  });
  return !r ? refused("there is no such order") : r.error ? r : { ok: true, order: forMate(r, now) };
}
/** The button turned out not to have been pressed (the browser said so): the order is ready again. */
export const unplacePurchase = (bucket, uid, id) => change(bucket, uid, id, (x) => { if (x.status !== "placing") return null; const { placedAt: _p, ...rest } = x; return { ...rest, status: "ready" }; });
/** How it went, by the shop's page (`looked`: Mate looked at that shop since). */
export async function donePurchase(bucket, uid, id, { paid, note = "", payWith = "", looked = false, byPerson = false, now = Date.now() }) {
  const r = await change(bucket, uid, id, (x) => {
    if (!["ready", "placing"].includes(x.status)) return x.status === (paid ? "paid" : "failed") ? x : refused("how this order went is already written down");
    // (Paid or booked is only said of a page that was looked at, also where no last button was seen pressed.)
    if ((x.status === "placing" || paid) && !looked && !byPerson) return refused("look first: open the shop's page (its confirmation, or its order history) in your browser, then say how it went");
    const { asked: _a, yes: _y, ...rest } = x;
    return { ...rest, status: paid ? "paid" : x.status === "ready" ? "cancelled" : "failed", placedAt: x.placedAt || now, doneAt: now, ...(line(note, 300) ? { note: line(note, 300) } : {}), ...(line(payWith, 80) ? { payWith: line(payWith, 80) } : {}) };
  });
  return !r ? refused("there is no such order") : r.error ? r : { ok: true, order: forMate(r, now) };
}
/** What a limit says of an amount, before anything is written down (a live page's window): { over } or { unknown } or {}. */
export async function limitSays(bucket, uid, total, { fetchFn = fetch, now = Date.now() } = {}) {
  const s = await readPurchases(bucket, uid), l = limitsOf(s); if (l.each === null && l.month === null) return {};
  if (!total) return { unknown: true };
  const over = overLimit(s, total, { now, rates: needsRates(s, total) ? await readRates(bucket, { fetchFn, now }) : null }); return over ? { over } : {};
}
/** Whether a card may go to Mate's computer now: only for an order that is written down, ready, at that shop, and within the limits. */
export async function cardAllowed(bucket, uid, id, site, { now = Date.now(), fetchFn = fetch, any = false } = {}) {
  const s = await readPurchases(bucket, uid), x = s.list.find((y) => y.id === id);
  if (!x || x.status !== "ready" || !x.total || now - x.at > READY_MS || !(any || sameShop(x.site, site))) return { error: "no order is written down for this card" };
  const over = overLimit(s, x.total, { now, rates: needsRates(s, x.total) ? await readRates(bucket, { fetchFn, now }) : null });
  return over ? { error: over } : { ok: true, order: x };
}
export const notePayWith = (bucket, uid, id, label) => change(bucket, uid, id, (x) => (x.status === "ready" || x.status === "placing" ? { ...x, payWith: line(label, 80) } : null));

// ── THE RESULTS MATE SHOWED: kept with their prices, so what was chosen is known by the app; and their pictures' addresses. ──
export async function readOffers(bucket, uid, now = Date.now()) { const v = await getJson(bucket, offersKey(uid), null); return (Array.isArray(v && v.list) ? v.list : []).filter((o) => o && OPTION_ID.test(o.id) && now - o.at < OFFER_MS); }
export async function keepOffers(bucket, uid, options, { env, now = Date.now() } = {}) {
  const got = (Array.isArray(options) ? options : []).slice(0, 50).map((o) => ({ id: OPTION_ID.test(o && o.id) ? o.id : newOptionId(), name: line(o.name, 160), site: siteOf(o.url), url: line(o.url, 2000), price: cleanMoney(o.price), ...(line(o.per, 20) ? { per: line(o.per, 20) } : {}), ...(o.found ? { found: line(o.found, 20), full: o.full } : {}), at: now, picture: line(o.picture, 2000) })).filter((o) => o.name && o.site);
  if (!got.length) return refused("there is nothing to keep");
  for (const o of got) if (o.picture) { const pic = await picAddress(env, o.picture); if (pic) o.pic = pic; }
  await updateJson(bucket, offersKey(uid), (v) => ({ list: [...(Array.isArray(v && v.list) ? v.list : []).filter((o) => o && !got.some((g) => g.id === o.id) && now - o.at < OFFER_MS), ...got.map(({ picture: _p, ...o }) => o)].slice(-OFFERS_MAX) }), { tries: 8 });
  return { ok: true, options: got.map((o) => ({ id: o.id, pic: o.pic || "" })) };
}
// A PICTURE OF A RESULT, SHOWN THROUGH THIS SERVER: the page loads pictures only from its own address, and the shop never sees who looks.
// The address is signed, so it is no way to fetch anything else; only a picture comes back, never a drawing that could hold a script.
const PIC_TYPES = /^image\/(?:jpeg|png|webp|gif|avif)$/, PIC_MAX = 4 * 1024 * 1024;
const b64u = (b) => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (t) => { try { return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch { return ""; } };
async function picSign(env, url) {
  const raw = String((env && env.CODER_TOKEN_KEY) || ""); if (raw.length < 32) return "";
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("coder-mate-pic-v1|" + raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(url))).slice(0, 32);
}
const picUrlOk = (u) => { try { const x = new URL(u); return x.protocol === "https:" && !x.port && !x.username && /[a-z]$/i.test(x.hostname) && x.hostname.includes(".") && !/\.(?:local|internal|localhost)$/i.test(x.hostname); } catch { return false; } };
export async function picAddress(env, url) { const s = picUrlOk(url) ? await picSign(env, url) : ""; return s ? "/api/coder/gloopy-pic/" + s + "/" + b64u(new TextEncoder().encode(url)) : ""; }
export async function servePic(env, sig, enc, { fetchFn = fetch } = {}) {
  const nope = () => new Response("no picture", { status: 404, headers: { "content-type": "text/plain", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
  let url = unb64u(String(enc || "").slice(0, 4000)); const want = url ? await picSign(env, url) : "";
  if (!want || want.length !== String(sig).length) return nope();
  let d = 0; for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ sig.charCodeAt(i); if (d) return nope();
  try {
    for (let i = 0; i < 4; i++) {
      if (!picUrlOk(url)) return nope();
      const r = await fetchFn(url, { redirect: "manual", headers: { accept: "image/avif,image/webp,image/png,image/jpeg,image/gif" }, signal: AbortSignal.timeout(10_000) });
      if (r.status >= 300 && r.status < 400) { url = new URL(r.headers.get("location") || "", url).href; continue; }
      const type = String(r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!r.ok || !PIC_TYPES.test(type)) return nope();
      const b = await bodyUpTo(r, PIC_MAX); if (!b || !b.length) return nope();
      return new Response(b, { status: 200, headers: { "content-type": type, "cache-control": "public, max-age=604800, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cross-origin-resource-policy": "same-origin" } });
    }
  } catch { /* no picture */ }
  return nope();
}

// ── THE PAGE: the list with its dates and totals, what went out this month, the limits; saying how an unsure one went. ──
const forPage = (x, now) => ({ id: x.id, at: x.placedAt || x.at, status: x.status === "placing" ? (now - x.placedAt > CHECK_MS ? "unsure" : "placing") : x.status, kind: x.kind, site: x.site, shop: x.shop, what: x.what, items: x.items || [], total: x.total ? moneyText(x.total) : "", ...(x.app && !x.total ? { noPrice: true } : {}), ...(x.coupon ? { coupon: x.coupon } : {}), ...(x.delivery ? { delivery: x.delivery } : {}), ...(x.cancel ? { cancel: x.cancel } : {}), ...(x.payWith ? { payWith: x.payWith } : {}), ...(x.note ? { note: x.note } : {}), ...(x.chat ? { chat: x.chat } : {}) });
export async function purchasesPage(bucket, uid, { fetchFn = fetch, now = Date.now(), zone = "" } = {}) {
  const s = await readPurchases(bucket, uid), l = limitsOf(s), tz = l.tz !== "UTC" ? l.tz : zoneOk(zone) ? zone : "UTC", list = s.list.filter((x) => ["paid", "placing", "failed"].includes(x.status));
  const cur = l.each !== null || l.month !== null || s.limits.currency ? l.currency : (list.filter((x) => x.total).at(-1) || { total: { currency: l.currency } }).total.currency;
  const rates = list.some((x) => counts(x) && x.total.currency !== cur) ? await readRates(bucket, { fetchFn, now }) : null, month = spentIn(list, { currency: cur, tz, month: monthOf(now, tz), rates });
  const show = (n) => (n === null ? "" : (n / 10 ** minorDigits(l.currency)).toFixed(n % 10 ** minorDigits(l.currency) ? minorDigits(l.currency) : 0));
  return { ok: true, purchases: list.slice().reverse().map((x) => forPage(x, now)), month: { total: moneyText({ amount: month.amount, currency: cur }), all: month.all, left: l.month === null ? "" : moneyText({ amount: Math.max(0, l.month - month.amount), currency: l.currency }) },
    limits: { currency: l.currency, each: { on: l.each !== null, amount: show(l.each !== null ? l.each : Number.isSafeInteger(s.limits.eachWas) ? s.limits.eachWas : null) }, month: { on: l.month !== null, amount: show(l.month !== null ? l.month : Number.isSafeInteger(s.limits.monthWas) ? s.limits.monthWas : null) } }, currencies: CURRENCIES };
}
export async function purchasesRoute({ request, bucket, uid, fetchFn, json }) {
  const zone = line(request.headers.get("x-zone"), 64), page = async () => json(await purchasesPage(bucket, uid, { fetchFn, zone }));
  if (request.method === "GET") return page();
  if (request.method !== "POST") return json({ error: "method" }, 405);
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  if (b.limits && typeof b.limits === "object") {
    const currency = String(b.limits.currency || ""), out = { currency, tz: zoneOk(b.limits.tz) ? b.limits.tz : zoneOk(zone) ? zone : "UTC" };
    if (!CURRENCIES.includes(currency)) return json({ error: "Pick a currency." }, 400);
    for (const k of ["each", "month"]) {
      const x = b.limits[k] || {}, typed = String(x.amount == null ? "" : x.amount).trim(), m = typed ? parseMoney(typed, currency) : null, v = m && m.currency === currency ? m.amount : null;
      if (x.on === true && v === null) return json({ error: "Type an amount, such as 50." }, 400);
      if (x.on === true) out[k] = v; else if (v !== null) out[k + "Was"] = v;
    }
    await updateJson(bucket, keyOf(uid), (v) => ({ ...clean(v), limits: out }), { tries: 8 });
    return page();
  }
  if (b.went && typeof b.went === "object") {
    const r = await donePurchase(bucket, uid, String(b.went.id || ""), { paid: b.went.paid === true, byPerson: true, note: b.went.paid === true ? "You said it went through" : "You said it didn’t go through" });
    return r.ok ? page() : json({ error: r.error === "there is no such order" ? "That purchase is not there any more." : "That one is already settled." }, r.error === "there is no such order" ? 404 : 409);
  }
  return json({ error: "Nothing to change." }, 400);
}
