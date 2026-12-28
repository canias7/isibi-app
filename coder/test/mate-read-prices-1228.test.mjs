// WHAT MATE SHOWS AS READ, IS READ (2026-12-28): a price, a rating and a number of reviews on its result rows are only those a page or a
// search gave it in the chat, in the page's own currency; and a search for a day or a price that can't be is answered without the
// service. No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { makeBuying } from "../container/gloopy-buying.mjs";
import { amountsIn, priceRead, ratingRead, reviewsRead, parseMoney } from "../container/gloopy-shop.mjs";
import { findOffers } from "../src/gloopy-search.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";

const mk = (convo) => makeBuying({ ask: async () => ({ ok: true, options: [] }), look: async () => "", convo: () => convo });
const item = (more) => ({ name: "Watch", url: "https://shop.example/w", ...more }), show = (convo, more, args = {}) => mk(convo).show({ ...args, items: [item(more)] });
/** One call and its answer, as the chat keeps them. */
const did = (name, content, id = name + Math.random()) => [{ role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: "{}" } }] }, { role: "tool", tool_call_id: id, content }];

test("RP1 a made-up price stays refused: what Mate's own tools say back, and any refusal, is nothing it read", async () => {
  const convo = [...did("browser", "Watch $101.00")]; assert.equal((await show(convo, { price: "$101.00" })).event.items[0].priceText, "$101.00");
  for (let i = 0; i < 3; i++) { const r = await show(convo, { price: "$87.65" }); assert.match(r.no, /its price \$87\.65 is in nothing you read/, "try " + i); convo.push(...did("options", r.no)); }
  for (const [name, text] of [["pay", "not done: the page doesn't show $87.65"], ["pay", "written down with the total $87.65"], ["options", "shown to the owner as rows: Watch · $87.65"], ["todo", "- buy it for $87.65"], ["browser", "error: “$87.65” is not a number on this page"]]) assert.ok((await show([...convo, ...did(name, text)], { price: "$87.65" })).no, name + ": " + text);
  for (const name of ["browser", "web_search", "web_fetch", "find_offers", "helpers", "a_connector__tool"]) assert.ok((await show([...convo, ...did(name, "Now $87.65")], { price: "$87.65" })).event, name);
});

test("RP2 a price is read in the page's own currency, and a bare number only where it reads as a price", () => {
  const reads = (text, price, cur = "") => priceRead([].concat(text), parseMoney(price, cur));
  for (const [text, price, cur] of [["Watch $101.00", "$101.00"], ["Watch $101", "$101.00"], ["$1,299", "$1,299.00"], ["1.299,00 €", "€1,299.00"], ["1.299,00", "1.299,00", "EUR"], ["USD 49", "$49"], ["49 USD", "$49"], ["$\n49", "$49"], ["Lamp\n49\nAdd to cart", "49", "USD"], ["- text \"49\"", "49", "USD"], ["Lamp | 49 | in stock", "49", "USD"], ["Price: 49", "$49"], ["{\"price\":\"1299\"}", "$1,299"], ["{\"salePrice\": 49}", "$49"], ["from 120 per night", "€120"], ["120/night", "€120"], ["Lamp 49.95", "49.95", "USD"], ["49,-", "49", "EUR"], ["499 kr", "499", "SEK"], ["Rs. 1,499", "₹1,499"], ["CA$ 20", "20", "CAD"], ["$20", "20", "CAD"], ["¥500", "500", "CNY"], ["Pack of 2 $49", "$49"], ["1 299 €", "€1,299"], ["£49.00", "£49"], ["12\u202f990 ₽", "12990", "RUB"]]) assert.equal(reads(text, price, cur), true, text + " → " + price);
  for (const [text, price, cur] of [["Watch $101.00", "£101.00"], ["Watch $101.00", "€101"], ["£101", "$101"], ["¥500", "$500"], ["Phone, 256 GB", "$256"], ["256GB", "$256"], ["Order no. 101, 5 left", "$101"], ["Order no: 101", "$101"], ["only 15 left", "$15"], ["27 inch, 144 Hz", "$144"], ["Rated by 101 people", "$101"], ["101% cotton", "$101"], ["at 10:49", "$49"], ["2026-12-49", "$49"], ["12.49.20", "$12.49"], ["499 kr", "499", "EUR"], ["Lamp €20\n49.00", "$49"], ["Watch $1,101.00", "$101"], ["iPhone 15", "$15"]]) assert.equal(reads(text, price, cur), false, text + " → " + price);
  // One page's euros say nothing of another page's bare number.
  assert.equal(reads(["Rug €20", "Price: 49"], "$49"), true); assert.deepEqual(amountsIn("Pack of 2 $49").map((m) => m.amount), [4900]);
});

test("RP3 a rating or its number of reviews nobody read is left out, and Mate hears it; the rest of the list is shown", async () => {
  const r = await mk([...did("browser", "Watch $101.00\n4.6 (1,288)\nRug $20\nBowl $5.00\n4,8 von 5 · 12 Bewertungen")]).show({ items: [item({ price: "$101.00", rating: 5, reviews: 99999 }), item({ name: "B", price: "$101.00", rating: 4.6, reviews: 1288 }), item({ name: "C", rating: 4.8, reviews: 7 }), item({ name: "D", rating: 9.1, rating_of: 10 }), item({ name: "E", rating: "4,8", reviews: 12 })] });
  assert.deepEqual(r.event.items.map((x) => [x.rating, x.of, x.reviews]), [[undefined, undefined, undefined], [4.6, undefined, 1288], [4.8, undefined, undefined], [undefined, undefined, undefined], [4.8, undefined, 12]]); assert.match(r.text, /Left out, as nothing you read in this chat says it: the rating or its number of reviews for item 1, 3, 4\./);
  for (const [text, n, of] of [["Rated 5 out of 5", 5], ["5 stars", 5], ["★ 4", 4], ["5/5", 5], ["{\"ratingValue\":\"4.58\"}", 4.6], ["Score 9", 9, 10], ["9.1/10", 9.1, 10]]) assert.equal(ratingRead([text], n, of), true, text);
  for (const [text, n] of [["5 left", 5], ["$4.60", 4.6], ["4.6 kg", 4.6], ["version 1.4.6", 4.6]]) assert.equal(ratingRead([text], n), false, text);
  for (const [text, n] of [["1,288 reviews", 1288], ["(1.288)", 1288], ["1.3K ratings", 1300], ["{\"reviewCount\":1288}", 1288], ["1288 customer reviews", 1288], ["4.6 · 1,288", 1288]]) assert.equal(reviewsRead([text], n), true, text);
  for (const [text, n] of [["Order 1288", 1288], ["$1,288", 1288], ["1,288 sold", 1288]]) assert.equal(reviewsRead([text], n), false, text);
});

test("RP4 a day that is past or isn't in the calendar, and a most of 0, are said to be wrong and nothing is searched for", async () => {
  let sent = 0; const now = Date.UTC(2026, 11, 28, 9), go = (s) => findOffers({ SHOP_SEARCH: "on", DUFFEL_KEY: "k", DUFFEL_STAYS: "on" }, bucketOf(), "u1", s, { now, fetchFn: async (u) => { sent++; return Response.json(u.includes("mcp.shop") ? { result: { structuredContent: { products: [] } } } : { data: { offers: [], results: [] } }); } });
  const F = { kind: "flights", from: "LIS", to: "JFK", start: "2027-01-05" }, H = { kind: "hotels", latitude: 38.7, longitude: -9.1, start: "2027-01-05", end: "2027-01-07" }, P = { kind: "products", query: "lamp", currency: "USD" };
  for (const [s, re] of [[{ ...F, start: "2026-12-20" }, /2026-12-20, is in the past/], [{ ...F, start: "2027-02-31" }, /2027-02-31 is not a day in the calendar/], [{ ...F, end: "2027-02-31" }, /not a day/], [{ ...F, start: "2027-13-01" }, /not a day/], [{ ...H, start: "2026-12-01" }, /in the past/], [{ ...H, end: "2027-02-30" }, /not a day/], [{ ...P, max_price: 0 }, /max_price is 0/], [{ ...P, max_price: "0" }, /max_price is 0/], [{ ...P, max_price: "$0.00" }, /max_price is 0/], [{ kind: "products", query: "lamp", max_price: 0 }, /max_price is 0/], [{ ...P, max_price: "-5" }, /one amount/]]) { const r = await go(s); assert.match(String(r.error), re, JSON.stringify(s)); assert.equal(r.fix, true); }
  assert.equal(sent, 0);
  for (const s of [F, { ...F, start: "2026-12-28" }, { ...F, start: "2027-02-28" }, { ...F, start: "2028-02-29" }, H, P, { ...P, max_price: "" }, { ...P, max_price: 80 }]) assert.equal((await go(s)).error, undefined, JSON.stringify(s)); assert.equal(sent, 8);
  // (Early in the day in London, it is still the day before in Los Angeles.)
  assert.equal((await findOffers({ DUFFEL_KEY: "k" }, bucketOf(), "u1", { ...F, start: "2026-12-27" }, { now, fetchFn: async () => Response.json({ data: { offers: [] } }) })).error, undefined);
});

test("RP5 a list the person typed: each item's price and rating is what they wrote beside it, and no other number of theirs is a price", async () => {
  const said = ["Show these: Mill Table, about $18 each, rated 4.6 of 5, https://t.example/1; Old Oven, $21\nLamp under $80 please"], go = (items) => makeBuying({ ask: async () => ({ ok: true, options: [] }), look: async () => "", convo: () => [], ownSaid: () => said }).show({ items });
  const r = await go([{ name: "Mill Table — best value", url: "https://t.example/1", price: "$18.00", rating: 4.6 }, { name: "Old Oven", url: "https://t.example/2", price: "$21" }]);
  assert.deepEqual(r.event.items.map((x) => [x.priceText, x.rating]), [["$18.00", 4.6], ["$21.00", undefined]]); assert.match(r.text, /price of item 1, 2 is the owner's own word, read on no page/); assert.equal(r.event.told, "all"); assert.equal((await show(did("browser", "Watch $101.00"), { price: "$101.00" })).event.told, undefined);
  for (const [name, price] of [["Old Oven", "$18"], ["Brass Lamp", "$80"], ["Lamp", "$80"], ["Mill", "$99"], ["Oven", "$18"]]) assert.match((await go([{ name, url: "https://t.example/9", price }])).no || "", /nothing you read/, name);
});
