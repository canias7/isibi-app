// A LIVE PAGE'S BUTTONS AND VALUES (2026-12-29, src/mate-live.mjs): a button is held to the Permissions page's rows and to the spending limits, as a card
// is; a sign-in code in a value read from email is hidden. The real Worker's parts with pretend apps. No network, no AI call, nothing bought.
import { test } from "node:test";
import assert from "node:assert/strict";
import { liveFor, livePress, withLive } from "../src/mate-live.mjs";
import { purchasesPage } from "../src/gloopy-purchases.mjs";
import { place, ALLOW } from "./fixtures/mate-apps.mjs";

const PAGE = "pabcdefghij", BUYS = "coder/u1/gloopy/purchases.json", any = { type: "object", properties: {} }, tool = (name, title, more = {}) => ({ name, title, description: title, inputSchema: any, ...more });
async function page(perms = {}, limits = null) {
  const r = await place({ wallet: [tool("send_money", "Send money")], shop: [tool("place_order", "Place order"), tool("delete_all", "Delete all invoices")], gmail: [tool("search_threads", "Search", { annotations: { readOnlyHint: true } })] });
  const cs = await r.apps(), id = (n) => cs.find((c) => c.name === n).id; await r.perm("gmail", "search_threads", "allow");
  r.rows = (p) => r.b.put("coder/u1/gloopy/permissions.json", JSON.stringify({ ...ALLOW, ...p })); await r.rows(perms); if (limits) await r.b.put(BUYS, JSON.stringify({ list: [], limits: { currency: "USD", tz: "UTC", ...limits } }));
  const b = (i, plugin, t, input) => ({ id: i, name: i, plugin: id(plugin), tool: t, input }), now = { mail: { text: "Your verification code is 482913", at: 1 } };
  await r.b.put("coder/u1/gloopy/live/" + PAGE + ".json", JSON.stringify({ values: [{ id: "mail", name: "Last mail", plugin: id("Gmail"), tool: "search_threads", input: {}, pick: "0.snippet" }], buttons: [b("pay", "Wallet", "send_money", { to: "Ana", amount: "$500" }), b("small", "Wallet", "send_money", { to: "Ana", amount: "$5" }), b("order", "Shop", "place_order", { total: "$500" }), b("cart", "Shop", "place_order", { cart: "c1" }), b("del", "Shop", "delete_all", {})], now, ran: [] }));
  r.go = (body) => livePress({ env: r.env, bucket: r.b, uid: "u1", body, on: true, fetchFn: r.fetchFn, runJob: async () => Response.json({}), schedules: async () => ({ items: [] }) });
  r.run = async (button) => { r.calls.length = 0; const x = await r.go({ run: PAGE, button }); return [x.status, x.body.error || x.body.said, r.calls.length]; };
  r.window = async () => Object.fromEntries((await liveFor(r.b, "u1", PAGE, async () => ({ items: [] }), { fetchFn: r.fetchFn })).buttons.map((x) => [x.id, x.gone || x.what])); r.bought = async () => (await purchasesPage(r.b, "u1")).purchases.map((x) => [x.what, x.total, x.status]);
  return r;
}

test("LR1 a row on Never: the window says so in place of Run, and a press does nothing; on Ask, the press is the answer", async () => {
  const r = await page({ transfer: "deny", buy: "deny", delete: "deny" }), w = await r.window();
  assert.equal(w.pay, "Send money is set to Never in Permissions."); assert.equal(w.order, "Buy or pay is set to Never in Permissions.");
  for (const b of ["pay", "order", "del"]) { const x = await r.run(b); assert.equal(x[0], 403); assert.match(x[1], /is set to Never in Permissions\.$/); assert.equal(x[2], 0, b); }
  await r.rows({ transfer: "ask", buy: "ask", delete: "ask" }); for (const b of ["pay", "order", "del"]) assert.deepEqual(await r.run(b), [200, "Done.", 1]);
});
test("LR2 the spending limits: over them the window says it and it doesn't go; within them it goes, is listed and counts; with no price it says so first", async () => {
  const r = await page({}, { each: 5000, month: 10_000 }), w = await r.window();
  assert.equal(w.pay, "Uses Wallet: Send money. $500.00 is over your limit of $50.00 for one purchase, so it can’t go through. To let it through, raise the limit on the Permissions page first."); assert.match(w.order, /over your limit of \$50\.00/); assert.match(w.cart, /The price isn’t known, so your spending limits can’t check it\.$/); assert.equal(w.small, "Uses Wallet: Send money.");
  for (const b of ["pay", "order"]) { const x = await r.run(b); assert.equal(x[0], 403); assert.match(x[1], /^\$500\.00 is over your limit of \$50\.00 for one purchase/); assert.equal(x[2], 0); }
  assert.deepEqual(await r.run("small"), [200, "Done.", 1]); assert.deepEqual(await r.run("cart"), [200, "Done.", 1]); assert.deepEqual((await r.bought()).sort(), [["Place order", "", "paid"], ["To Ana", "$5.00", "paid"]]);
});
test("LR3 no answer after it was asked: it may have gone, counts, and isn't sent again until it is settled", async () => {
  const r = await page(); r.answer = () => new Response("upstream", { status: 504 }); const x = await r.run("small"); assert.equal(x[0], 502); assert.match(x[1], /It may have gone through, so it counts\. Look in Wallet before you press again/);
  assert.equal((await r.bought())[0][2], "placing"); r.answer = null; const y = await r.run("small"); assert.equal(y[2], 0); assert.match(y[1], /Settle it first, under Purchases in your Vault/);
  const n = await page(); n.answer = () => ({ isError: true, content: [{ type: "text", text: "Card declined" }] }); await n.run("small"); assert.equal((await n.bought())[0][2], "failed");
});
test("LR4 a sign-in code in a value from email is hidden: read now, kept from before, and in the page as it is served", async () => {
  const r = await page({ t_codes: "ask" }), mail = (snippet) => () => ({ content: [{ type: "text", text: JSON.stringify([{ id: "m1", from: "no-reply@bank.example", subject: "Hello", snippet }]) }] });
  assert.doesNotMatch(JSON.stringify(await liveFor(r.b, "u1", PAGE, async () => ({ items: [] }))), /482913/); assert.doesNotMatch((await withLive(r.b, "u1", PAGE, "<p data-live=mail></p>")).html, /482913/);
  r.answer = mail("Your verification code is 771204. Don't share it."); let v = (await r.go({ refresh: PAGE })).body.live.values[0]; assert.doesNotMatch(v.text, /771204/); assert.match(v.text, /Your verification code is •••••/); assert.doesNotMatch(JSON.stringify(r.b.read("coder/u1/gloopy/live/" + PAGE + ".json")), /771204/);
  const o = await page({ t_codes: "ask" }); o.answer = mail("Lunch on 12 March, table 4"); v = (await o.go({ refresh: PAGE })).body.live.values[0]; assert.equal(v.text, "Lunch on 12 March, table 4");
});
