// MATE SHOPPING, BOOKING AND PAYING (2026-12-25): results as rows with a price it really read, orders written down before they are paid,
// the spending limits, never twice, and the payment accounts and search services behind their keys. Fake shops, wallets and services:
// no network, no money, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { CHECK_SYSTEM } from "../container/gloopy-check.mjs";
import { lastButton } from "../container/gloopy-buying.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { parseMoney, moneyText, totalTrouble, priceMoved, sameShop, cleanOption, chosenIn } from "../container/gloopy-shop.mjs";
import { purchaseAnswer, purchasesPage, purchasesRoute, readPurchases, cardAllowed, picAddress, servePic, unplacePurchase } from "../src/gloopy-purchases.mjs";
import { walletStart, walletBack, walletAsk, walletCard, walletList, walletForget } from "../src/gloopy-wallets.mjs";
import { findOffers, findersOn } from "../src/gloopy-search.mjs";
import { vaultAnswer } from "../src/gloopy-desktop.mjs";
import { saveCard } from "../src/gloopy-vault.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";

const KEY = Buffer.alloc(32, 7).toString("base64"), env = { CODER_TOKEN_KEY: KEY }, ALLOW = { buy: "allow", book: "allow" };
const ECB = "<Cube currency='USD' rate='1.10'/>" + ["JPY", "GBP", "CAD", "AUD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF"].map((c) => "<Cube currency='" + c + "' rate='" + (c === "JPY" ? 160 : 2) + "'/>").join("");
const rates = async () => new Response(ECB);
const usd = (n) => ({ amount: Math.round(n * 100), currency: "USD" });
const order = (over = {}) => ({ op: "start", site: "shop.example", kind: "buy", total: usd(49), what: "Lamp", items: [{ name: "Lamp", quantity: 1, price: "$42.00" }], delivery: "Tue 30 Dec", cancel: "Free returns for 30 days", byOwner: true, ...over });
const asker = (bucket, { perms = ALLOW, uid = "u1", fetchFn = rates } = {}) => { const f = (p) => purchaseAnswer(env, bucket, uid, p, { perms, fetchFn, now: f.now }); f.now = Date.UTC(2026, 11, 25, 12); return f; };
const limit = (bucket, limits, uid = "u1") => purchasesRoute({ request: new Request("https://x/y", { method: "POST", body: JSON.stringify({ limits: { currency: "USD", each: {}, month: {}, ...limits } }) }), bucket, uid, fetchFn: rates, json: (d, s = 200) => ({ s, d }) });

// ── an agent's turn at a pretend shop, with Coder's real order book behind it ──
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const ELS = { e1: { name: "Card number", tag: "input", type: "", card: "number" }, e2: { name: "Expiration date", tag: "input", type: "", card: "exp" }, e3: { name: "CVC", tag: "input", type: "", card: "cvc" }, e9: { name: "Place order", tag: "button", type: "submit" }, e5: { name: "Reserve now", tag: "button", type: "submit" } };
function shop({ page = "Your order\nLamp $42.00\nDelivery $7.00\nTotal $49.00", after = "Thank you! Order 1234 confirmed.", fail = false } = {}) {
  const s = { page, clicks: [], paidWith: [], card: { ok: true, label: "Visa ending 4242" } };
  s.hub = { words: async () => s.page, describe: async (ref) => ({ host: "shop.example", site: "shop.example", url: "https://shop.example/checkout", title: "Checkout", element: ref ? ELS[ref] || null : null, frameHost: "shop.example" }),
    act: async (a) => { if (a.action === "click") { s.clicks.push(a.ref); if (fail) throw new Error("the connection was lost"); if (ELS[a.ref] === ELS.e9 || ELS[a.ref] === ELS.e5) s.page = after; } return { text: "Address: https://shop.example/checkout\nTitle: Checkout\n\n" + s.page, url: "https://shop.example/checkout", title: "Checkout" }; },
    payWithSaved: async (x) => { s.paidWith.push(x); return s.card; } };
  return s;
}
async function turn(steps, { bucket = bucketOf(), at = shop(), perms = {}, ask = null, judge = "none", ...extra } = {}) {
  const events = [], q = ask || asker(bucket, { perms: { ...ALLOW, ...perms } }); let i = 0;
  const order0 = { v: null, get: () => order0.v, set: (o) => { order0.v = o; }, done: () => { order0.v = null; } };
  const out = await runCoder({ send: async (req) => (String(req.messages[0].content).startsWith(CHECK_SYSTEM) ? say(JSON.stringify({ decision: "allow", why: "moves on", kind: judge })) : steps[Math.min(i++, steps.length - 1)]), exec: async () => ({ code: 0, output: "" }), browser: at.hub, shop: q, shopChat: "gloopy", order: order0, emit: (e) => events.push(e) },
    { text: "buy the lamp", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: { ...ALLOW, ...perms }, // (Buy or pay starts on Ask since 2026-12-27: MS6 has its card.)
      savedCards: [{ id: "c1", label: "Visa ending 4242", default: true, code: true }], ...extra });
  return { out, events, bucket, at, ask: q, last: (t) => events.filter((e) => e.type === t).at(-1), reply: (id) => (out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content, book: async () => (await readPurchases(bucket, "u1")).list };
}
const LOOK = say("", [call("browser", { action: "look" }, "l0")]);
const PAY = { number_ref: "e1", expiry_ref: "e2", cvc_ref: "e3", total: "$49.00", currency: "USD", reason: "Lamp", items: [{ name: "Lamp", quantity: 1, price: "$42.00" }], delivery: "Tue 30 Dec", cancellation: "Free returns for 30 days" };
const pay = (over = {}, id = "p1") => say("", [call("pay", { ...PAY, ...over }, id)]);
const press = (id = "k1", ref = "e9") => say("", [call("browser", { action: "click", ref }, id)]);
const result = (over = {}, id = "r1") => say("", [call("pay", { result: "paid", note: "Order 1234", ...over }, id)]);

test("MS1 money: read as pages write it, never guessed; a total that isn't on the page, or isn't its total, is refused", () => {
  assert.deepEqual(["Place order", "Pay $49.00", "Complete your purchase", "Confirm booking", "Buy now", "Add to cart", "Continue to payment", "Pay later options"].map(lastButton), ["buy", "buy", "buy", "book", "", "", "", ""], "its own words, whatever the check says");
  assert.deepEqual(parseMoney("$1,299.00", "USD"), { amount: 129900, currency: "USD" }); assert.deepEqual(parseMoney("1.299,50 €"), { amount: 129950, currency: "EUR" }); assert.deepEqual(parseMoney("¥12,000", "JPY"), { amount: 12000, currency: "JPY" });
  assert.equal(parseMoney("from $20 to $40", "USD"), null); assert.equal(parseMoney("free"), null);
  assert.equal(moneyText(usd(49)), "$49.00");
  assert.equal(totalTrouble("Lamp $42.00\nTotal $49.00", usd(49)), ""); assert.notEqual(totalTrouble("Lamp $42.00\nTotal $49.00", usd(42)), "", "an item's price is not the total"); assert.notEqual(totalTrouble("Total $49.00", usd(39)), "");
  assert.equal(priceMoved(usd(40), usd(41)), "", "a little more is its tax or delivery"); assert.equal(priceMoved(usd(40), usd(60)), "more"); assert.equal(priceMoved(usd(60), usd(40)), "", "cheaper never asks"); assert.equal(priceMoved(usd(40), { amount: 4000, currency: "EUR" }), "currency");
  assert.equal(sameShop("www.shop.example", "checkout.shop.example"), true); assert.equal(sameShop("shop.example", "shop.example.evil.test"), false);
  assert.ok(cleanOption({ name: "Lamp", url: "javascript:alert(1)" }, { at: 1, n: 1 }).error); assert.deepEqual(chosenIn(["I choose “Lamp”, $42.00 at shop.example (option oabcdefgh)"]), ["oabcdefgh"]);
});
test("MS2 the whole way: written down, the card goes in for that order, the button once, the receipt and the list", async () => {
  const t = await turn([LOOK, pay(), press(), result(), say("Bought.")]);
  assert.equal(t.at.paidWith.length, 1); assert.match(t.at.paidWith[0].order, /^b[a-z0-9]{8}$/); assert.deepEqual(t.at.clicks, ["e9"]);
  const r = t.last("paid"); assert.deepEqual([r.ok, r.total, r.what, r.site, r.payWith, r.delivery, r.cancel], [true, "$49.00", "Lamp", "shop.example", "Visa ending 4242", "Tue 30 Dec", "Free returns for 30 days"]);
  assert.match(t.events.find((e) => e.type === "result" && e.id === "r1").label, /^Bought: Lamp, \$49\.00 on shop\.example with Visa ending 4242$/);
  const p = await purchasesPage(t.bucket, "u1", { fetchFn: rates, now: t.ask.now }); assert.deepEqual([p.purchases.length, p.purchases[0].status, p.purchases[0].total, p.month.total], [1, "paid", "$49.00", "$49.00"]);
  assert.doesNotMatch([...t.bucket.m.values()].map((x) => x.text).join(""), /4242424242/);
});
test("MS3 no order written down: the last button is not pressed; nor for a total the page no longer shows", async () => {
  let t = await turn([LOOK, press(), say("ok")]); assert.deepEqual(t.at.clicks, []); assert.match(t.reply("k1"), /write the order down first/);
  t = await turn([LOOK, pay({ total: "$39.00" }), say("ok")]); assert.match(t.reply("p1"), /^not done: /); assert.deepEqual(t.at.paidWith, []); assert.deepEqual(await t.book(), []);
  t = await turn([LOOK, pay({ delivery: "", cancellation: "" }), say("ok")]); assert.match(t.reply("p1"), /give delivery .* and cancellation/);
  const at = shop(); at.hub.payWithSaved = async () => { at.page = "Total $89.00"; return { ok: true, label: "Visa ending 4242" }; };
  t = await turn([LOOK, pay(), press(), say("ok")], { at }); assert.deepEqual(at.clicks, []); assert.match(t.reply("k1"), /Use pay again with the total/);
});
test("MS4 never twice: a lost connection leaves it unsure, and nothing more is bought there until someone looked; the same thing again needs the owner's word", async () => {
  const at = shop({ fail: true }), t = await turn([LOOK, pay(), press(), press("k2"), pay({}, "p2"), say("hm")], { at });
  assert.deepEqual(at.clicks, ["e9"], "pressed once"); assert.match(t.reply("k1"), /it isn't known whether it went through/); assert.match(t.reply("k2"), /already pressed/); assert.match(t.reply("p2"), /may already have gone through/);
  // A new job, a restarted computer: still so, and saying how it went needs a look at the shop first.
  let u = await turn([result(), say("x")], { bucket: t.bucket, ask: t.ask }); assert.match(u.reply("r1"), /look first/);
  u = await turn([LOOK, result(), say("x")], { bucket: t.bucket, ask: t.ask }); assert.equal(u.last("paid").ok, true);
  t.ask.now += 3600e3; u = await turn([LOOK, pay(), say("x")], { bucket: t.bucket, ask: t.ask }); assert.match(u.reply("p1"), /already bought here/);
  u = await turn([LOOK, pay({ again: true }), say("x")], { bucket: t.bucket, ask: t.ask, background: true }); assert.match(u.reply("p1"), /already bought here/, "not on its own");
  u = await turn([LOOK, pay({ again: true }), say("x")], { bucket: t.bucket, ask: t.ask }); assert.equal(u.at.paidWith.length, 1);
  // Two at once (two devices, a retry): one goes.
  const b = bucketOf(), q = asker(b), o = (await q(order())).order, both = await Promise.all([q({ op: "place", id: o.id }), q({ op: "place", id: o.id })]);
  assert.deepEqual(both.map((x) => !!x.ok).sort(), [false, true]);
});
test("MS5 limits: per purchase and per month, on the server; off is no limit; other currencies by the day's rate, and refused when there is none", async () => {
  const b = bucketOf(), q = asker(b); assert.ok((await q(order({ total: usd(5000) }))).ok, "off: no limit");
  assert.equal((await limit(b, { each: { on: true, amount: "50" } })).d.limits.each.amount, "50"); assert.equal((await limit(b, { each: { on: true, amount: "" } })).s, 400);
  let r = await q(order({ site: "a.example", total: usd(50.01) })); assert.equal(r.limit, true); assert.match(r.error, /over the owner's limit of \$50/); assert.ok((await q(order({ site: "a.example", total: usd(50) }))).ok);
  assert.ok((await q(order({ site: "e.example", total: { amount: 4500, currency: "EUR" } }))).ok); assert.equal((await q(order({ site: "e.example", total: { amount: 4600, currency: "EUR" } }))).limit, true, "€46 is $50.60");
  const none = asker(bucketOf(), { fetchFn: async () => { throw new Error("down"); } }), nb = bucketOf(); await limit(nb, { each: { on: true, amount: "50" } });
  assert.match((await purchaseAnswer(env, nb, "u1", order({ total: { amount: 100, currency: "EUR" } }), { perms: ALLOW, fetchFn: async () => { throw new Error("down"); }, now: none.now })).error, /no exchange rate/);
  // The month: what is being placed counts too; the limit made smaller after the order was written still holds at the button and the card.
  const m = bucketOf(), k = asker(m); await limit(m, { month: { on: true, amount: "100" } }); const one = (await k(order({ total: usd(60) }))).order; assert.ok((await k({ op: "place", id: one.id })).ok);
  assert.match((await k(order({ site: "two.example", total: usd(41) }))).error, /this month/); const two = (await k(order({ site: "two.example", total: usd(40) }))).order;
  await limit(m, { month: { on: true, amount: "90" } }); assert.equal((await k({ op: "place", id: two.id })).limit, true); assert.match((await cardAllowed(m, "u1", two.id, "two.example", { now: k.now, fetchFn: rates })).error, /limit/);
  // In the agent: said plainly, and no card goes in.
  const t = await turn([LOOK, pay(), say("ok")], { bucket: await (async () => { const x = bucketOf(); await limit(x, { each: { on: true, amount: "20" } }); return x; })() }); assert.deepEqual(t.at.paidWith, []); assert.match(t.reply("p1"), /over the owner's limit of \$20.*Spending limits/);
});
test("MS6 the Permissions page: Never refuses at the server too; Ask shows the order's card with the order's own number", async () => {
  let t = await turn([LOOK, pay(), say("ok")], { perms: { buy: "deny" } }); assert.match(t.reply("p1"), /never allow/); assert.deepEqual(await t.book(), []);
  assert.match((await asker(bucketOf(), { perms: { buy: "deny" } })(order())).error, /never allows/);
  t = await turn([LOOK, pay(), press(), say("no")], { perms: { buy: "ask" } }); assert.deepEqual(t.at.clicks, []); const a = t.last("approval"), [o] = await t.book();
  assert.deepEqual([a.order.total, a.order.delivery, a.order.cancel, t.out.approvalRequest.purchase, o.status], ["$49.00", "Tue 30 Dec", "Free returns for 30 days", o.id, "ready"]);
  // The OK given in words of the app is for that step: it places the order it was asked about.
  const u = await turn([LOOK, press(), result(), say("done")], { bucket: t.bucket, ask: t.ask, perms: { buy: "ask" }, granted: [a.step] }); assert.deepEqual(u.at.clicks, ["e9"]); assert.equal((await u.book())[0].status, "paid");
});
test("MS7 a price that went up since it was chosen is asked about, whatever the AI says; within tax and delivery it goes on", async () => {
  const b = bucketOf(), q = asker(b), id = "oabcdefgh"; await q({ op: "offers", options: [{ id, name: "Lamp", url: "https://shop.example/lamp", price: usd(30) }] });
  const text = "I choose “Lamp”, $30.00 at shop.example (option " + id + ")", t = await turn([LOOK, pay(), say("x")], { bucket: b, ask: q, text }), a = t.last("approval");
  assert.deepEqual(t.at.paidWith, []); assert.equal(a.kind, "price"); assert.match(a.step, /Buy Lamp on shop\.example for \$42\.00 \(it was \$30\.00 when you chose it\)/); assert.deepEqual([a.order.was, a.order.now], ["$30.00", "$42.00"]);
  const yes = await turn([LOOK, pay(), press(), result(), say("x")], { bucket: b, ask: q, text, granted: [a.step] }); assert.deepEqual(yes.at.clicks, ["e9"]);
  const c = bucketOf(), r = asker(c); await r({ op: "offers", options: [{ id, name: "Lamp", url: "https://shop.example/lamp", price: usd(41.5) }] }); assert.equal((await turn([LOOK, pay(), say("x")], { bucket: c, ask: r, text })).at.paidWith.length, 1);
});
test("MS8 a booking: written down with its rule first, free or not, and done only when the site says so", async () => {
  const at = shop({ page: "Table for 2\nFri 2 Jan 19:30", after: "Your table is confirmed" }), bk = { number_ref: undefined, total: undefined, items: undefined, kind: "book", reason: "Table for 2 at Casa", delivery: "Fri 2 Jan, 19:30", cancellation: "Free until 2 hours before" };
  let t = await turn([LOOK, press("k0", "e5"), pay(bk), press("k1", "e5"), result({ note: "" }), say("Booked.")], { at, judge: "book" });
  assert.match(t.reply("k0"), /write the booking down first/); assert.deepEqual(at.clicks, ["e5"]); assert.equal(t.last("paid").kind, "book"); assert.match(t.events.find((e) => e.type === "result" && e.id === "r1").label, /^Booked: Table for 2 at Casa on shop\.example$/);
});
test("MS9 results as rows: prices only as read, with their currency and time; the picture through Coder; one unread price is refused", async () => {
  const at = shop({ page: "Lamp A $42.00\nLamp B $39.50" }), item = (name, price, more = {}) => ({ name, url: "https://shop.example/" + name.replace(" ", "-"), price, from: "Example", ...more });
  let t = await turn([LOOK, say("", [call("options", { title: "Lamps", kind: "product", currency: "USD", items: [item("Lamp A", "$42.00", { picture: "https://img.example/a.jpg", rating: 4.5, reviews: 12 }), item("Lamp B", "$39.50", { available: false }), item("Lamp C", "")] }, "o1")]), say("A.")], { at });
  const e = t.last("options"); assert.equal(e.items.length, 3); assert.deepEqual(e.items.map((x) => x.priceText), ["$42.00", "$39.50", ""]); assert.match(e.items[0].pic, /^\/api\/coder\/gloopy-pic\//); assert.equal(e.items[0].picture, undefined); assert.equal(e.items[1].gone, true); assert.ok(e.at > 0);
  t = await turn([LOOK, say("", [call("options", { currency: "USD", items: [item("Lamp A", "$19.99")] }, "o1")]), say("ok")], { at }); assert.equal(t.last("options"), undefined); assert.match(t.reply("o1"), /is in nothing you read/);
  assert.match((await turn([LOOK, say("", [call("options", { items: [item("Lamp A", "$42.00")] }, "o1")]), say("ok")], { at, perms: { t_options: "deny" } })).reply("o1"), /never allows this tool/);
});
test("MS10 a picture's address is signed: only that picture, only a picture, never an inside address", async () => {
  const a = await picAddress(env, "https://img.example/a.jpg"), [, , , , sig, enc] = a.split("/"), got = [], pic = (type) => async (u) => { got.push(u); return new Response("x", { headers: { "content-type": type } }); };
  assert.equal((await servePic(env, sig, enc, { fetchFn: pic("image/jpeg") })).status, 200); assert.equal((await servePic(env, sig, enc, { fetchFn: pic("image/svg+xml") })).status, 404); assert.equal((await servePic(env, sig, enc, { fetchFn: pic("text/html") })).status, 404); got.length = 0;
  assert.equal((await servePic(env, sig, Buffer.from("https://img.example/b.jpg").toString("base64url"), { fetchFn: pic("image/jpeg") })).status, 404); assert.deepEqual(got, []);
  assert.equal(await picAddress(env, "https://127.0.0.1/a.jpg"), ""); assert.equal(await picAddress(env, "http://img.example/a.jpg"), "");
  assert.equal((await servePic(env, sig, enc, { fetchFn: async (u) => (u.includes("img.example") ? new Response(null, { status: 302, headers: { location: "https://10.0.0.1/x" } }) : assert.fail("went inside")) })).status, 404);
});
test("MS11 a saved card leaves the Vault only for an order written down at that shop, and never to another person's", async () => {
  const b = bucketOf(); await saveCard(env, b, "u1", { number: "4242424242424242", month: 12, year: 2040, cvc: "123", name: "Ana Example", postal: "" });
  const ask = async (body, uid = "u1") => { const r = await vaultAnswer(env, b, uid, body, { perms: { ...ALLOW }, fetchFn: rates }); return { s: r.status, ...r.body }; };
  assert.equal((await ask({ card: { site: "shop.example" } })).s, 409, "no order"); const o = (await ask({ purchase: order() })).order;
  assert.equal((await ask({ card: { site: "evil.example", order: o.id } })).s, 409); assert.equal((await ask({ card: { site: "shop.example", order: o.id } }, "u2")).s, 409);
  const c = await ask({ card: { site: "shop.example", order: o.id } }); assert.equal(c.number, "4242424242424242"); await ask({ purchase: { op: "place", id: o.id } }); assert.equal((await ask({ card: { site: "shop.example", order: o.id } })).s, 409, "not again once placed");
  assert.doesNotMatch(JSON.stringify((await readPurchases(b, "u1"))), /4242424242|123"/); await unplacePurchase(b, "u1", o.id); assert.equal((await readPurchases(b, "u1")).list[0].status, "ready");
});

// ── payment accounts, with a pretend Link and Shop ──
const WENV = { ...env, CODER_PUBLIC_URL: "https://coder.gofarther.dev", LINK_CLIENT_ID: "lc", LINK_CLIENT_SECRET: "ls", LINK_PUBLISHABLE_KEY: "pk", SHOP_PAY_CLIENT_ID: "sc", SHOP_PAY_CLIENT_SECRET: "ss" };
function wallets() {
  const w = { log: [], status: "waiting", tokens: 0, made: 0, forms: [] };
  w.fetchFn = async (u, o = {}) => {
    u = String(u); w.log.push((o.method || "GET") + " " + u);
    if (/\/(auth|oauth)\/token$/.test(u)) { const f = Object.fromEntries(new URLSearchParams(o.body)); w.forms.push(f); if (w.refuse) return Response.json({ error: "invalid_grant" }, { status: 400 }); w.tokens++; return Response.json({ access_token: "at" + w.tokens, refresh_token: "rt" + w.tokens, expires_in: 3600 }); }
    if (u.endsWith("/revoke")) return new Response("");
    if (u.startsWith("https://api.link.com/spend_requests")) {
      if (o.method === "POST") { w.made++; w.asked = JSON.parse(o.body); return Response.json({ id: "lsrq_1", status: "pending_approval", approval_url: "https://app.link.com/activity/approve/lsrq_1" }); }
      const card = u.endsWith("include=card");
      return Response.json({ id: "lsrq_1", status: w.status === "waiting" ? "pending_approval" : w.status, ...(card ? { card: { number: "4000056655665556", cvc: "321", exp_month: 1, exp_year: 2027, billing_address: { name: "Ana Example", postal_code: "94110" } } } : {}) });
    }
    if (u === "https://mcp.shop.com/") {
      const { name, arguments: a } = JSON.parse(o.body).params, doc = (d) => Response.json({ jsonrpc: "2.0", id: 1, result: { structuredContent: d } });
      if (name === "create_spend_request") { w.made++; w.asked = a; return doc({ id: "sr_1", status: "pending", continue_url: "https://shop.app/approve/sr_1" }); }
      if (name === "get_spend_request") return doc({ id: "sr_1", status: w.status === "waiting" ? "pending" : w.status, ...(a.include === "card" ? { card: { credential: { number: "4000056655665556", exp_month: 1, exp_year: 2027, cvc: "321" } } } : {}) });
    }
    return rates();
  };
  return w;
}
const connect = async (b, id, w, uid = "u1") => { const s = await walletStart(WENV, uid, id), back = new URL("https://coder.gofarther.dev/api/coder/gloopy-pay/callback?code=c1&state=" + encodeURIComponent(new URL(s.url).searchParams.get("state"))); return { s, back, got: await walletBack(WENV, b, back, s.nonce, { fetchFn: w.fetchFn }) }; };
test("MS12 a payment account is off until its keys are set; connected only in the browser that asked; its keys are kept sealed", async () => {
  const b = bucketOf(), w = wallets(); assert.deepEqual((await walletList(env, b, "u1")).map((x) => [x.id, x.ready, x.connected]), [["link", false, false], ["shop", false, false]]); assert.match((await walletStart(env, "u1", "link")).error, /isn’t set up yet/);
  const s = await walletStart(WENV, "u1", "link"), u = new URL(s.url); assert.equal(u.origin + u.pathname, "https://login.link.com/auth"); assert.deepEqual([u.searchParams.get("code_challenge_method"), u.searchParams.get("scope"), u.searchParams.get("key")], ["S256", "payment_methods.agentic userinfo:read", "pk"]); assert.doesNotMatch(s.url, /ls\b.*secret/);
  const back = new URL("https://x/?code=c1&state=" + encodeURIComponent(u.searchParams.get("state")));
  assert.equal(await walletBack(WENV, b, back, "another", { fetchFn: w.fetchFn }), "", "another browser"); assert.equal(await walletBack(WENV, b, back, s.nonce, { fetchFn: w.fetchFn, now: Date.now() + 3600e3 }), "", "too late"); assert.deepEqual(w.log, []);
  assert.equal(await walletBack(WENV, b, back, s.nonce, { fetchFn: w.fetchFn }), "link"); assert.ok(w.forms[0].code_verifier); assert.doesNotMatch([...b.m.values()].map((x) => x.text).join(""), /at1|rt1/);
  assert.equal((await walletList(WENV, b, "u1"))[0].connected, true); assert.equal((await walletList(WENV, b, "u2"))[0].connected, false);
  assert.equal(await walletForget(WENV, b, "u1", "link", { fetchFn: w.fetchFn }), true); assert.ok(w.log.some((x) => x.endsWith("/revoke"))); assert.equal((await walletList(WENV, b, "u1"))[0].connected, false);
});
for (const [id, host] of [["link", "app.link.com"], ["shop", "shop.app"]]) test("MS13 " + id + ": one request for an order, the person approves it on its page, only then its one-time card, only at that shop", async () => {
  const b = bucketOf(), w = wallets(); await connect(b, id, w); const o = (await purchaseAnswer(WENV, b, "u1", order(), { perms: ALLOW, fetchFn: rates })).order, ask = () => walletAsk(WENV, b, "u1", id, o.id, { fetchFn: w.fetchFn }), card = (site = "shop.example", uid = "u1") => walletCard(WENV, b, uid, id, o.id, site, { fetchFn: w.fetchFn });
  const a = await ask(); assert.equal(new URL(a.url).host, host); const text = JSON.stringify(w.asked); assert.match(text, /4900/); assert.ok((w.asked.context || w.asked.spend_request.context.intent).length >= 100);
  assert.equal((await ask()).url, a.url); assert.equal(w.made, 1, "asked once"); assert.match((await card()).error, /hasn't approved/);
  w.status = "approved"; assert.equal((await ask()).ready, true); const c = await card(); assert.deepEqual([c.number, c.cvc, c.month, c.year], ["4000056655665556", "321", 1, 2027]); assert.match(c.label, /one-time card ending 5556/);
  assert.ok((await card("evil.example")).error); assert.ok((await card("shop.example", "u2")).error); assert.doesNotMatch([...b.m.values()].map((x) => x.text).join(""), /4000056655665556/);
  // Another total is another approval.
  await purchaseAnswer(WENV, b, "u1", order({ total: usd(59) }), { perms: ALLOW, fetchFn: rates }); assert.match((await card()).error, /hasn't approved/);
});
test("MS14 a payment account that says no is not asked again by itself; one whose sign-in ended says to connect it", async () => {
  const b = bucketOf(), w = wallets(); await connect(b, "link", w); const o = (await purchaseAnswer(WENV, b, "u1", order(), { perms: ALLOW, fetchFn: rates })).order, ask = (now) => walletAsk(WENV, b, "u1", "link", o.id, { fetchFn: w.fetchFn, ...(now ? { now } : {}) });
  await ask(); w.status = "denied"; assert.match((await ask()).error, /didn't approve this order \(denied\)/); assert.equal(w.made, 1);
  w.status = "approved"; await ask(Date.now() + 3590e3); assert.equal(w.tokens, 2, "renewed before it ends"); w.refuse = true; assert.match((await ask(Date.now() + 2 * 3590e3)).error, /isn't connected/); assert.equal((await walletList(WENV, b, "u1"))[0].connected, false);
});

// ── the search services ──
test("MS15 search services are off until set; their prices are kept by the app; one that fails says so", async () => {
  assert.deepEqual(findersOn(env), []); assert.deepEqual(findersOn({ SHOP_SEARCH: "on", DUFFEL_KEY: "k", DUFFEL_STAYS: "on" }), ["products", "flights", "hotels"]); assert.match((await findOffers(env, bucketOf(), "u1", { kind: "flights" })).error, /switched on/);
  const e = { ...env, SHOP_SEARCH: "on", DUFFEL_KEY: "k", DUFFEL_STAYS: "on" }, b = bucketOf(), sent = [];
  const fetchFn = async (u, o) => { u = String(u); const body = JSON.parse(o.body); sent.push([u, body, o.headers]);
    if (u.includes("shop.com")) return Response.json({ result: { structuredContent: { products: [{ title: "Lamp", rating: { value: 4.6, count: 88 }, media: [{ type: "image", url: "https://cdn.example/l.jpg" }], variants: [{ url: "https://lamps.example/l?v=1", price: { amount: 4200, currency: "USD" }, seller: { name: "Lamps" }, availability: { available: true } }] }, { title: "No page", variants: [{}] }] } } });
    if (u.includes("/air/")) return Response.json({ data: { offers: [{ total_amount: "310.50", total_currency: "EUR", owner: { name: "Example Air" }, conditions: { refund_before_departure: { allowed: false } }, slices: [{ duration: "PT8H15M", segments: [{ departing_at: "2027-01-05T10:00:00", arriving_at: "2027-01-05T13:15:00", marketing_carrier: { iata_code: "EX" }, marketing_carrier_flight_number: "12", passengers: [{ baggages: [{ type: "checked", quantity: 1 }] }] }] }] }] } });
    return Response.json({ data: { results: [{ cheapest_rate_total_amount: "240.00", cheapest_rate_currency: "EUR", accommodation: { name: "Hotel Example", rating: 4, review_score: 8.7, review_count: 120, photos: [{ url: "https://cdn.example/h.jpg" }], location: { address: { line_one: "1 Rua", city_name: "Lisbon" } } } }] } }); };
  const p = await findOffers(e, b, "u1", { kind: "products", query: "lamp", currency: "USD", max_price: "80" }, { fetchFn }); assert.equal(p.options.length, 1); assert.deepEqual([p.options[0].price, p.options[0].site], [usd(42), "lamps.example"]); assert.equal(sent[0][1].params.arguments.catalog.filters.price.max, 8000); assert.equal(sent[0][2].authorization, undefined);
  const f = await findOffers(e, b, "u1", { kind: "flights", from: "LIS", to: "JFK", start: "2027-01-05" }, { fetchFn, now: Date.UTC(2026, 11, 27) }); assert.deepEqual(f.options[0].price, { amount: 31050, currency: "EUR" }); assert.equal(f.options[0].cancel, "No refund"); assert.ok(f.options[0].facts.some((x) => x.label === "Stops" && x.value === "0"));
  const h = await findOffers(e, b, "u1", { kind: "hotels", latitude: 38.7, longitude: -9.1, start: "2027-01-05", end: "2027-01-07" }, { fetchFn, now: Date.UTC(2026, 11, 27) }); assert.deepEqual([h.options[0].of, h.options[0].rating], [10, 8.7]);
  assert.match((await findOffers(e, b, "u1", { kind: "flights", from: "Lisbon", to: "JFK", start: "2027-01-05" }, { fetchFn, now: Date.UTC(2026, 11, 27) })).error, /codes/); assert.match((await findOffers(e, b, "u1", { kind: "products", query: "x" }, { fetchFn: async () => { throw new Error("down"); } })).error, /didn't answer/);
  // Shown by their id: the price is the service's, whatever Mate writes.
  const ask = async (x) => (x.op === "found" ? { ok: true, options: [{ ...p.options[0] }].filter((o) => x.ids.includes(o.id)) } : purchaseAnswer(e, b, "u1", x, { perms: ALLOW, fetchFn: rates }));
  const t = await turn([say("", [call("options", { items: [{ name: "Lamp", found: p.options[0].id, price: "$1.00" }] }, "o1")]), say("ok")], { bucket: b, ask }); assert.equal(t.last("options").items[0].priceText, "$42.00");
});

test("MS17 the page's OK for an order: marked before it is pressed, for the total on the card only; not pressed = ready again; no answer = unsure; two devices press once; a price card presses nothing", async () => {
  const { handleCoder, GLOOPY_ID } = await import("../src/coder-routes.mjs"), bucket = bucketOf(), machine = []; let answer = { done: true, did: "Clicked “Place order”", title: "Thanks", url: "https://shop.example/ok" };
  const e = { ...env, CODER_ON: "on", CODER_USERS: "me@x.y, two@x.y", CODER_BUCKET: bucket }, deps = { authUser: async (q) => (q.headers.get("x-user") === "u2" ? { id: "u2", email: "two@x.y" } : { id: "u1", email: "me@x.y" }), fetchFn: rates, container: () => ({ fetch: async (q) => { const path = new URL(q.url).pathname; if (path === "/gloopy/approve") { machine.push(await q.json()); if (answer === "down") throw new Error("gone"); return Response.json(answer); } return Response.json({ ok: true }); } }) };
  const go = (p, body, user = "u1") => handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + p, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer ok", "content-type": "application/json", "x-user": user }, ...(body ? { body: JSON.stringify(body) } : {}) }), e, {}, deps), at = "projects/" + GLOOPY_ID + "/";
  await go("gloopy"); const mk = [...bucket.m.keys()].find((k) => k.startsWith("coder/u1/") && k.endsWith("/meta.json")), step = "Click the button “Place order”";
  const wait = (p) => bucket.put(mk, JSON.stringify({ ...bucket.read(mk), status: "idle", waiting: "approval", pending: { kind: "approval", id: "ap1", step, site: "shop.example", ...p } }));
  const start = async (over = {}) => (await purchaseAnswer(e, bucket, "u1", order({ again: true, ...over }), { perms: ALLOW, fetchFn: rates })).order, state = async (id) => (await readPurchases(bucket, "u1")).list.find((x) => x.id === id).status;
  let d, o = await start(); await wait({ purchase: o.id, order: "$49.00" }); await Promise.all([go(at + "approve", { id: "ap1", decision: "once" }), go(at + "approve", { id: "ap1", decision: "once" })]);
  assert.equal(machine.filter((m) => m.allow).length, 1, "pressed once"); assert.equal(await state(o.id), "placing");
  await purchaseAnswer(e, bucket, "u1", { op: "done", id: o.id, paid: true, looked: true }, { perms: ALLOW, fetchFn: rates });
  answer = { done: false, pressed: false, why: "the page changed since your last look" }; o = await start(); await wait({ purchase: o.id, order: "$49.00" }); await go(at + "approve", { id: "ap1", decision: "once" }); assert.equal(await state(o.id), "ready");
  machine.length = 0; await wait({ purchase: o.id, order: "$39.00" }); await go(at + "approve", { id: "ap1", decision: "once" }); assert.ok(machine.every((m) => !m.allow), "the card showed another total"); assert.equal(await state(o.id), "ready");
  answer = { done: false, why: "Timeout 30000ms exceeded" }; await wait({ purchase: o.id, order: "$49.00" }); d = await (await go(at + "approve", { id: "ap1", decision: "once" })).json(); assert.equal(await state(o.id), "placing", "it may have been pressed"); assert.match(d.project.note, /Never press it again/); assert.doesNotMatch(d.project.grant || "", /Place/); await unplacePurchase(bucket, "u1", o.id);
  answer = "down"; await wait({ purchase: o.id, order: "$49.00" }); await go(at + "approve", { id: "ap1", decision: "once" }); assert.equal(await state(o.id), "placing", "nobody knows: it stays so");
  // The person settles it on the page; another person has their own list and can't settle this one.
  assert.equal((await go(at + "purchases", { went: { id: o.id, paid: true } }, "u2")).status, 404); d = await (await go(at + "purchases", { went: { id: o.id, paid: false } })).json(); assert.equal(d.purchases[0].status, "failed"); assert.equal((await go(at + "purchases", { went: { id: o.id, paid: true } })).status, 409);
  await go("gloopy", null, "u2"); assert.deepEqual((await (await go(at + "purchases", null, "u2")).json()).purchases, []);
  // A dearer price: a yes is for that price, and nothing is pressed.
  machine.length = 0; await wait({ price: true, step: "Buy Lamp on shop.example for $42.00 (it was $30.00 when you chose it)" }); d = await (await go(at + "approve", { id: "ap1", decision: "once" })).json(); assert.deepEqual(machine, []); assert.match(d.project.grant, /^Buy Lamp/); assert.match(d.project.note, /Nothing is paid yet/);
  // The order's card before the person's card is asked for: a yes is written on that order, for the total it showed; a no ends it. Nothing is pressed.
  await bucket.put(mk, JSON.stringify({ ...bucket.read(mk), grant: "" })); const first = (id, total) => wait({ first: true, purchase: id, order: total, step: "Pay " + total + " on shop.example" }), of = async (id) => (await readPurchases(bucket, "u1")).list.find((x) => x.id === id); machine.length = 0; o = await start();
  await first(o.id, "$39.00"); d = await (await go(at + "approve", { id: "ap1", decision: "once" })).json(); assert.equal((await of(o.id)).yes, undefined); assert.match(d.project.note, /changed since the card was shown/);
  await first(o.id, "$49.00"); d = await (await go(at + "approve", { id: "ap1", decision: "once" })).json(); assert.equal((await of(o.id)).yes.total, "$49.00"); assert.equal((await of(o.id)).status, "ready"); assert.match(d.project.note, /use pay again now, exactly as you did/); assert.equal(d.project.grant || "", "", "no other step is allowed by it");
  await first(o.id, "$49.00"); d = await (await go(at + "approve", { id: "ap1", decision: "deny" })).json(); assert.equal((await of(o.id)).status, "cancelled"); assert.match(d.project.note, /their chat already says so/); assert.deepEqual(machine, []);
  o = await start(); await wait({ purchase: o.id, order: "$49.00" }); await go(at + "approve", { id: "ap1", decision: "deny" }); assert.equal((await of(o.id)).status, "cancelled", "Cancel at the last button too");
  // Payment accounts: listed, off, no key ever.
  d = await (await go(at + "wallets")).json(); assert.deepEqual(d.wallets.map((w) => w.ready), [false, false]); assert.equal((await go(at + "wallets", { connect: "link" })).status, 409);
});
