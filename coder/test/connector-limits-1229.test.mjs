// THE SPENDING LIMITS HOLD WHAT IS BOUGHT THROUGH A CONNECTED APP (2026-12-29, buyStep in container/coder-agent.mjs, src/gloopy-purchases.mjs): as they hold
// an order in the browser and money that is sent. The real list of purchases, pretend apps. No network, no AI call, nothing bought.
import { test } from "node:test";
import assert from "node:assert/strict";
import { purchaseAnswer, readPurchases, purchasesPage } from "../src/gloopy-purchases.mjs";
import { priceGiven, moneyWent } from "../container/gloopy-money.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { place, turn, ALLOW } from "./fixtures/mate-apps.mjs";

const LIMITS = { each: 5000, month: 12_000, currency: "USD", tz: "UTC" }, KEY = "coder/u1/gloopy/purchases.json";
const buy = (amount, to = "Lunch for six") => ({ verdict: { decision: "ask", kind: "buy", why: "This buys lunch.", money: { to, amount } } });
async function book(limits = LIMITS, perms = ALLOW) { const b = bucketOf(); await b.put(KEY, JSON.stringify({ list: [], limits: limits || {} })); return { b, shop: (p) => purchaseAnswer({}, b, "u1", p, { perms, fetchFn: async () => new Response("", { status: 404 }) }), list: async () => (await readPurchases(b, "u1")).list }; }
const run = (k, args, more = {}) => turn("Lunch: Place order", Array.isArray(args) ? args : [args], { perm: "allow", deps: { shop: k.shop, ...(more.mcp ? { mcp: more.mcp } : {}), ...(more.ask ? { ask: more.ask } : {}) }, ...more });

test("CL1 the price is what the call itself says, whole; anything else isn't known", () => {
  const usd = (n) => ({ amount: n, currency: "USD" }), p = (a, amount) => priceGiven(a, amount && { amount });
  assert.deepEqual(p({ total: "$500" }, "$500.00"), usd(50_000)); assert.deepEqual(p({ total: 500, currency: "USD" }, "$500"), usd(50_000)); assert.deepEqual(p({ amount_cents: 5000, currency: "usd" }, "$50"), usd(5000)); assert.deepEqual(p({ price: "$12" }), usd(1200));
  for (const [a, m] of [[{ cart: "c1" }, "unknown"], [{ total: 500 }, "500"], [{ amount: 5000, currency: "usd" }, "$50"], [{ amount: 5000, currency: "usd" }], [{ price: "$10", quantity: 3 }, "$10"], [{ items: [{ price: "$10" }, { price: "$20" }] }, "$10"], [{ total: "$500" }, "$5"]]) assert.equal(p(a, m), null, JSON.stringify(a));
  assert.deepEqual([{ text: "ok" }, { isError: true, text: "error: card declined" }, { isError: true, text: "error: upstream 504 gateway" }, { isError: true, text: "error: it timed out" }, null].map(moneyWent), ["paid", "no", "", "", ""]);
});
test("CL1b a subtotal, the price of one with how many in other words or with shipping beside it, one line of several, and \"$2k\" are never taken for the whole price", () => {
  const usd = (n) => ({ amount: n, currency: "USD" }), p = (a, amount) => priceGiven(a, amount && { amount });
  for (const [a, m] of [[{ subtotal: "$40", tip: "$6" }, "$40"], [{ price: "$10", num_tickets: 4 }, "$10"], [{ price: "$10", numberOfGuests: 4 }, "$10"], [{ price: "$10", adults: 2, children: 2 }, "$10"], [{ price: "$10", item_quantity: "3" }, "$10"], [{ price: "$10", shipping: "$5" }, "$10"], [{ units: [{ amount: "$10" }, { amount: "$10" }] }, "$10"], [{ total: "$2k" }, "$2k"], [{ total: "$2k" }, "$2"]])
    for (const said of [m, undefined]) assert.equal(p(a, said), null, JSON.stringify(a) + " " + said);
  assert.deepEqual(p({ subtotal: "$40", tip: "$6", total: "$46" }), usd(4600)); assert.deepEqual(p({ units: [{ amount: "$10" }, { amount: "$10" }], total: "$20" }), usd(2000)); assert.deepEqual(p({ units: [{ amount: "$10" }] }), usd(1000)); assert.deepEqual(p({ total: "$40", num_tickets: 4, shipping: "$5" }, "$40"), usd(4000)); assert.deepEqual(p({ price: "$10", num_tickets: 1, tip: 0, discount: "$2" }), usd(1000)); assert.deepEqual(p({ price: "$10", account: 7, order_no: 12 }), usd(1000));
});
test("CL2 over the limit for one purchase, or for the month: not placed, and the Mate is told both amounts; within them it is bought and listed", async () => {
  const k = await book(); let t = await run(k, { total: "$500" }, buy("$500"));
  assert.equal(t.ran.length, 0); assert.equal(t.card, undefined); assert.match(t.told(), /^not done: \$500\.00 is over the owner's limit of \$50\.00 for one purchase\. Nothing was paid\./); assert.equal((await k.list()).length, 0);
  for (const what of ["Lunch", "Cake"]) { t = await run(k, { total: "$45" }, buy("$45", what)); assert.equal(t.ran.length, 1); }
  assert.deepEqual((await k.list()).map((x) => [x.kind, x.shop, x.what, x.total.amount, x.status]), [["buy", "Lunch", "Lunch", 4500, "paid"], ["buy", "Lunch", "Cake", 4500, "paid"]]);
  t = await run(k, { total: "$40" }, buy("$40", "Pizza")); assert.equal(t.ran.length, 0); assert.match(t.told(), /\$40\.00 would go over the owner's limit of \$120\.00 for this month \(\$90\.00 of it is used\)/);
  assert.equal((await purchasesPage(k.b, "u1")).month.total, "$90.00");
});
test("CL3 no price in the call: asked on a card though everything is on Always allow, and the card says why; with no limit it goes as before", async () => {
  const k = await book(); let t = await run(k, { cart: "c1" }, buy("unknown"));
  assert.equal(t.ran.length, 0); assert.equal(t.card.why, "The price isn’t known, so your spending limits can’t check it."); assert.equal(t.card.every, true); assert.equal(t.card.cat, "buy"); assert.equal(t.out.approvalRequest.purchase, (await k.list())[0].id);
  const free = await book({}); t = await run(free, { cart: "c1" }, buy("unknown")); assert.equal(t.ran.length, 1); assert.equal(t.card, undefined); const l = (await purchasesPage(free.b, "u1")).purchases; assert.deepEqual([l.length, l[0].status, l[0].total, l[0].noPrice], [1, "paid", "", true]);
  t = await run(free, { total: "$900" }, buy("$900", "Chair")); assert.equal(t.ran.length, 1); assert.equal(t.card, undefined); t = await run(free, { total: "$900" }, buy("$900", "Chair")); assert.equal(t.ran.length, 1, "nothing new is asked");
});
test("CL4 a tool on Ask: its card says when it is over the limit; within it, as before", async () => {
  const k = await book(); let t = await run(k, { total: "$500" }, { ...buy("$500"), perm: "ask" });
  assert.match(t.card.why, /^Your Permissions page says to ask first\. \$500\.00 is over your limit of \$50\.00 for one purchase, so it can’t go through\. To let it through, raise the limit on the Permissions page first\.$/);
  t = await run(k, { total: "$20" }, { ...buy("$20"), perm: "ask" }); assert.equal(t.card.why, "Your Permissions page says to ask first."); assert.ok(t.out.approvalRequest.purchase);
});
test("CL5 an answer that never came counts as maybe bought, and nothing more is bought there until it is settled; a plain no doesn't count", async () => {
  const k = await book(); let t = await run(k, { total: "$30" }, { ...buy("$30"), mcp: async () => ({ text: "error: it timed out", isError: true }) });
  assert.match(t.told(), /It isn't known whether this went through, so it counts as if it did\. Never do it again/); assert.equal((await k.list())[0].status, "placing"); assert.equal((await purchasesPage(k.b, "u1")).month.total, "$30.00");
  t = await run(k, { total: "$5" }, buy("$5", "Tea")); assert.equal(t.ran.length, 0); assert.match(t.told(), /may already have gone through/);
  const n = await book(); t = await run(n, { total: "$30" }, { ...buy("$30"), mcp: async () => ({ text: "error: card declined", isError: true }) }); assert.equal((await n.list())[0].status, "failed"); assert.equal((await purchasesPage(n.b, "u1")).month.total, "$0.00");
});
test("CL6 two of them in one go are added up; Buy on Never is never", async () => {
  const k = await book({ ...LIMITS, month: 6000 }), t = await run(k, [{ total: "$40" }, { total: "$40", note: "b" }], buy("$40")); assert.equal(t.ran.length, 1); assert.match(t.told("k2"), /for this month/);
  const no = await run(await book(), { total: "$5" }, { ...buy("$5"), permissions: { ...ALLOW, buy: "deny" } }); assert.equal(no.ran.length, 0); assert.match(no.told(), /the owner's settings never allow this/);
});
test("CL7 the card's Allow: within the limits as they are then, written as bought; over them nothing is asked of the app", async () => {
  const r = await place({ lunch: [{ name: "place_order", title: "Place order", description: "Orders lunch", inputSchema: { type: "object", properties: { total: { type: "string" } } } }] });
  const limits = async (each) => r.b.put(KEY, JSON.stringify({ ...(r.b.read(KEY) || { list: [] }), limits: { ...LIMITS, each } })); await limits(5000);
  const ask = async (cid, total, then) => { const { order } = await purchaseAnswer(r.env, r.b, "u1", { op: "start", app: true, site: "lunch", shop: "Lunch", kind: "buy", what: "Lunch " + total, total: { amount: total * 100, currency: "USD" }, asks: true }, { perms: ALLOW }); await r.send("lunch"); await r.end({ approvalRequest: { id: cid, kind: "connector", step: "Use Lunch: place_order", site: "Lunch", url: "", purchase: order.id, connector: { tool: "mcp__lunch__place_order", args: { total: "$" + total } } } }, [{ type: "approval", id: cid, kind: "connector", request: true }]); if (then) await then(); return r.press(cid, "once"); };
  assert.equal((await ask("a1", 500)).status, 200); assert.equal(r.calls.length, 0); assert.match(r.meta().note, /\$500\.00 is over the owner's limit of \$50\.00/);
  await ask("a2", 40); assert.equal(r.calls.length, 1); assert.deepEqual(r.b.read(KEY).list.filter((x) => x.status !== "ready").map((x) => [x.what, x.status]), [["Lunch 40", "paid"]]);
  await ask("a3", 70, () => limits(60_000)); assert.equal(r.calls.length, 2, "the limit was raised while the card waited"); assert.equal(r.b.read(KEY).list.at(-1).status, "paid");
});
test("CL8 the same with a Mate on the person's own computer, where the card waits in the turn", async () => {
  const here = (ask) => ({ ask, local: { folder: "/tmp" }, gloopyHere: { places: [], platform: "linux", home: "/tmp", folder: "/tmp", dirs: [] } }), card = (t) => t.events.find((e) => e.type === "permission"), k = await book();
  let t = await run(k, { total: "$500" }, { ...buy("$500"), ...here(async () => ({ choice: "yes" })) }); assert.equal(t.ran.length, 0); assert.match(t.told(), /over the owner's limit of \$50\.00/); assert.equal(card(t), undefined);
  t = await run(k, { cart: "c1" }, { ...buy("unknown"), ...here(async () => ({ choice: "no" })) }); assert.equal(t.ran.length, 0); assert.match(JSON.stringify(card(t)), /The price isn’t known, so your spending limits can’t check it\./);
  t = await run(k, { total: "$500" }, { ...buy("$500"), ...here(async () => ({ choice: "yes" })), perm: "ask" }); assert.equal(t.ran.length, 0); assert.match(JSON.stringify(card(t)), /\$500\.00 is over your limit of \$50\.00 for one purchase/); assert.match(t.told(), /over the owner's limit/);
  t = await run(k, { total: "$30" }, { ...buy("$30"), ...here(async () => ({ choice: "yes" })) }); assert.equal(t.ran.length, 1); assert.equal((await k.list()).at(-1).status, "paid");
});
