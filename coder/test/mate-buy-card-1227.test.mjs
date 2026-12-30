// THE ORDER CARD OF MATES (2026-12-27; public/gloopy-shop.js `order`): the product's photo, its name, the shop's real address, what it costs
// and the two buttons; and where its links and photos come from (the tool `pay`, checked by Coder's server). Fake shops, no network, no
// model, no money. With SHOTS set to a folder it leaves the pictures there.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CHECK_SYSTEM } from "../container/gloopy-check.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { orderItems, itemsShown, itemLink, couponOf } from "../container/gloopy-shop.mjs";
import { purchaseAnswer, readPurchases, picAddress } from "../src/gloopy-purchases.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";

// ── WHERE THE LINK AND THE PHOTO COME FROM ──
const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, NOW = Date.UTC(2026, 11, 27, 12), PERMS = { buy: "ask", book: "ask" };
const ask = (bucket) => (p) => purchaseAnswer(env, bucket, "u1", p, { perms: PERMS, now: NOW });
const LINK = "https://www.shop.example/lamp?size=m", PHOTO = "https://cdn.pictures.example/lamp.jpg";
const start = (items, more = {}) => ({ op: "start", site: "checkout.shop.example", kind: "buy", total: { amount: 4900, currency: "USD" }, what: "Lamp", items, delivery: "Tue", cancel: "not shown", byOwner: true, ...more });

test("BC1 an item's page is only ever the shop's own, over https; anything else is left out, on Mate's computer and again on the server", async () => {
  assert.equal(itemLink(LINK, "checkout.shop.example"), LINK);
  const bad = ["javascript:alert(1)", "http://shop.example/lamp", "https://evil.example/lamp", "https://shop.example.evil.example/lamp", "https://ana:pw@shop.example/lamp", "https://shop.example/" + "a".repeat(2100), "data:text/html,x", "shop.example/lamp", "", null, 7, { a: 1 }];
  for (const link of bad) {
    assert.equal(itemLink(link, "shop.example"), "", String(link).slice(0, 40)); assert.equal(itemsShown(orderItems([{ name: "Lamp", link }]), "shop.example")[0].link, undefined);
    const r = await ask(bucketOf())(start([{ name: "Lamp", link, picture: link === bad[2] ? "http://cdn.example/a.jpg" : link }])); assert.equal(r.ok, true, "the order itself goes on"); assert.equal(r.order.items[0].link, undefined, String(link).slice(0, 40)); if (!/^https:\/\/(?:evil|shop\.example\.evil)/.test(String(link))) assert.equal(r.order.items[0].pic, undefined);
  }
  // (An address with something of the owner's taken out of it is no address.)
  assert.deepEqual(orderItems([{ name: "Lamp", link: "https://shop.example/?k=SECRET", picture: PHOTO }], (t) => t.replace("SECRET", "[hidden]")), [{ name: "Lamp", picture: PHOTO }]);
  // Two shops on one service are two shops.
  assert.equal(itemLink("https://other.myshopify.com/lamp", "mine.myshopify.com"), "");
});
test("BC2 the photo only by the signed address through Coder; what the order leaves out comes from the results shown of that shop; an order without either stays as it was", async () => {
  const b = bucketOf(), q = ask(b), r = await q(start([{ name: "Lamp", quantity: 1, price: "$42.00", link: LINK, picture: PHOTO }]));
  assert.deepEqual(r.order.items, [{ name: "Lamp", quantity: 1, price: "$42.00", link: LINK, pic: await picAddress(env, PHOTO) }]); assert.match(r.order.items[0].pic, /^\/api\/coder\/gloopy-pic\//); assert.doesNotMatch(JSON.stringify(await readPurchases(b, "u1")), /cdn\.pictures/, "never the shop's own picture address");
  assert.deepEqual((await q({ op: "open", site: "shop.example" })).order.items, r.order.items, "the card is made from what was written down");
  const c = bucketOf(), k = ask(c); assert.match((await k({ op: "offers", options: [{ id: "oabcdefgh", name: "Desk Lamp", url: "https://shop.example/desk", price: { amount: 4200, currency: "USD" }, picture: PHOTO }, { id: "obbbbbbbb", name: "Rug", url: "https://rugs.example/rug", price: null, picture: PHOTO }] })).options[0].pic, /gloopy-pic/);
  const it = async (items, more) => (await k(start(items, more))).order.items.map((x) => [x.link || "", !!x.pic]);
  assert.deepEqual(await it([{ name: "desk lamp" }]), [["https://shop.example/desk", true]], "by its name"); assert.deepEqual(await it([{ name: "The lamp, brass", price: "$42.00" }], { chosen: ["oabcdefgh"] }), [["https://shop.example/desk", true]], "the one they chose");
  assert.deepEqual(await it([{ name: "Rug" }]), [["", false]], "another shop's result is not this one's"); assert.deepEqual(await it([{ name: "Bulb" }, { name: "Desk Lamp", price: "$42.00" }], { chosen: ["oabcdefgh"] }), [["", false], ["https://shop.example/desk", true]]);
});

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const PAGE = "Your order\nLamp $42.00\nDelivery $7.00\nTotal $49.00", ELS = { e1: { name: "Card number", tag: "input", type: "", card: "number" }, e9: { name: "Place order", tag: "button", type: "submit" } };
async function job(steps, { here = false, answer = "no", perms = {}, page = PAGE, kind = "buy", bucket = bucketOf(), said = "buy the lamp" } = {}) {
  const events = [], clicks = []; let i = 0, o = null;
  const browser = { words: async () => page, describe: async (ref) => ({ host: "checkout.shop.example", url: "https://checkout.shop.example/pay", title: "Checkout", element: ref ? ELS[ref] || null : null, frameHost: "checkout.shop.example" }), act: async (a) => { if (a.action === "click") clicks.push(a.ref); return { text: "Address: https://checkout.shop.example/pay\nTitle: Checkout\n\n" + PAGE }; }, payWithSaved: async () => ({ ok: true, label: "Visa ending 4242" }) };
  const out = await runCoder({ send: async (r) => (!(r.tools || []).length ? say(JSON.stringify({ decision: "allow", why: "This places the order.", kind: String(r.messages[0].content).startsWith(CHECK_SYSTEM) ? kind : "none" })) : steps[Math.min(i++, steps.length - 1)]), exec: async () => ({ code: 0, output: "" }), browser, shop: ask(bucket), shopChat: "gloopy", order: { get: () => o, set: (x) => { o = x; }, done: () => { o = null; } }, emit: (e) => events.push(e), ...(here ? { ask: async () => ({ choice: answer }) } : {}) },
    { text: said, system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: perms, savedCards: [{ id: "c1", label: "Visa ending 4242", default: true, code: true }], ...(here ? { local: { folder: "/tmp" }, gloopyHere: { places: [], platform: "linux", home: "/tmp", folder: "/tmp", dirs: [] } } : {}) });
  return { out, events, clicks, last: (t) => events.filter((e) => e.type === t).at(-1) };
}
const pay = (item, more = {}) => say("", [call("pay", { number_ref: "e1", total: "$49.00", currency: "USD", reason: "Lamp", items: [item], ship_to: "12 Main St, Austin", delivery: "Tuesday", cancellation: "Free returns for 30 days", ...more }, "p1")]);
const book = (more = {}) => say("", [call("pay", { kind: "book", reason: "Table for 2 at Luca", items: [{ name: "Luca, table for 2", link: "https://shop.example/luca", picture: PHOTO }], booked_for: "Ana Ruiz", delivery: "Fri, Jan 1, 7:15 PM", cancellation: "Free cancellation until Fri, 3:00 PM", ...more }, "p1")]);
const press = say("", [call("browser", { action: "click", ref: "e9" }, "k1")]);
test("BC3 from the tool to the card, in the cloud and on the person's own computer: buying asks from the start, with the same order in both", async () => {
  const item = { name: "Lamp", quantity: 1, price: "$42.00", link: LINK, picture: PHOTO }, props = GLOOPY_TOOLS.find((t) => t.function.name === "pay").function.parameters.properties.items.items.properties; assert.ok(props.link && props.picture);
  const want = { total: "$49.00", reason: "Lamp", items: [{ name: "Lamp", quantity: 1, price: "$42.00", link: LINK, pic: await picAddress(env, PHOTO) }], shipTo: "12 Main St, Austin", payWith: "Visa ending 4242", delivery: "Tuesday", cancel: "Free returns for 30 days" };
  const c = await job([pay(item), press, say("x")]); assert.deepEqual(c.clicks, [], "nothing is pressed before the person's Pay"); const a = c.last("approval"); assert.equal(a.site, "checkout.shop.example"); assert.deepEqual(a.order, want);
  assert.deepEqual(c.last("pay").items, want.items, "the card that went in says the same"); assert.doesNotMatch(JSON.stringify(c.events), /cdn\.pictures/);
  const no = await job([pay(item), press, say("x")], { here: true }), p = no.last("permission"); assert.deepEqual(no.clicks, []); assert.deepEqual([p.tool, p.kind, p.site], ["gloopy", "step", "checkout.shop.example"]); assert.deepEqual(p.order, want);
  assert.deepEqual((await job([pay(item), press, say("x")], { here: true, answer: "yes" })).clicks, ["e9"], "Pay presses it");
  // Without the new fields, and with another site's link: the order as before.
  for (const x of [{ name: "Lamp", quantity: 1, price: "$42.00" }, { ...item, link: "https://evil.example/lamp", picture: "http://cdn.example/x.jpg" }]) assert.deepEqual((await job([pay(x), press, say("x")])).last("approval").order.items, [{ name: "Lamp", quantity: 1, price: "$42.00" }]);
});
test("BC3c a discount code goes from the tool to the card, in the cloud and on the person's own computer, and into what is kept; none leaves the order as it was", async () => {
  assert.deepEqual([couponOf({ code: " WINTER10 ", off: "-$6.40" }), couponOf({ code: "A", off: "−€5,00" }), couponOf({ code: "A", off: "($3.00)" }), couponOf({ code: "A", off: "free shipping" }), couponOf({ code: "", off: "$5" }), couponOf(null)], [{ code: "WINTER10", off: "$6.40" }, { code: "A", off: "€5,00" }, { code: "A", off: "$3.00" }, { code: "A" }, null, null]);
  const item = { name: "Lamp", quantity: 1, price: "$42.00" }, more = { coupon: "WINTER10", coupon_off: "-$6.40" }, want = { code: "WINTER10", off: "$6.40" };
  assert.deepEqual((await job([pay(item, more), press, say("x")])).last("approval").order.coupon, want); assert.deepEqual((await job([pay(item, more), press, say("x")], { here: true })).last("permission").order.coupon, want);
  assert.equal("coupon" in (await job([pay(item), press, say("x")])).last("approval").order, false);
  const b = bucketOf(), r = await ask(b)(start([item], { coupon: { code: "W".repeat(500), off: "$1" } })); assert.equal(r.order.coupon.code.length, 60); assert.equal((await readPurchases(b, "u1")).list[0].coupon.off, "$1");
  assert.match(GLOOPY_SYSTEM, /discount code the shop itself shows may be used without asking/); assert.match(CHECK_SYSTEM, /putting in or taking out a discount code/);
});
test("BC4 a price that went up: its card has the item's page and photo too", async () => {
  const bucket = bucketOf(); await ask(bucket)({ op: "offers", options: [{ id: "oabcdefgh", name: "Lamp", url: LINK, price: { amount: 3000, currency: "USD" }, picture: PHOTO }] });
  const o = (await job([pay({ name: "Lamp", price: "$42.00", picture: PHOTO }), say("x")], { bucket, said: "I choose “Lamp” (option oabcdefgh)" })).last("approval").order; assert.deepEqual([o.was, o.now, o.items[0].link, !!o.items[0].pic, o.items[0].picture], ["$30.00", "$42.00", LINK, true, undefined]);
});

test("BC5b a booking, free or not: the same card in the cloud and on their own computer, from the start; one that costs money is under both settings, with one card", async () => {
  const free = "Luca\nFri, Jan 1, 7:15 PM\nTable for 2", o = { total: "", reason: "Table for 2 at Luca", kind: "book", under: "Ana Ruiz", items: [{ name: "Luca, table for 2", link: "https://shop.example/luca", pic: await picAddress(env, PHOTO) }], delivery: "Fri, Jan 1, 7:15 PM", cancel: "Free cancellation until Fri, 3:00 PM" };
  const a = await job([book(), press, say("x")], { page: free, kind: "book" }); assert.deepEqual(a.clicks, []); assert.deepEqual(a.last("approval").order, o); assert.deepEqual([a.out.approvalRequest.order, a.out.approvalRequest.book], ["Free", true]);
  const h = await job([book(), press, say("x")], { page: free, kind: "book", here: true, answer: "yes" }); assert.deepEqual(h.last("permission").order, o); assert.deepEqual(h.clicks, ["e9"]);
  assert.deepEqual((await job([book(), press, say("x")], { page: free, kind: "book", perms: { book: "allow", buy: "ask" } })).clicks, ["e9"], "a free one is not a purchase");
  // Never said to be free while the page names a total.
  const n = await job([book(), press, say("x")], { kind: "book" }); assert.deepEqual(n.clicks, []); assert.equal(n.last("approval"), undefined); assert.match(JSON.stringify(n.out.messages), /the page shows a total of \$49\.00/);
  // With a price: whichever of the two asks, whatever the check called the step; once. Both on Allow: none. Either on Never: not done.
  for (const [perms, kind, cards] of [[{ book: "ask", buy: "allow" }, "buy", 1], [{ book: "allow", buy: "ask" }, "book", 1], [{ book: "ask", buy: "ask" }, "book", 1], [{ book: "allow", buy: "allow" }, "buy", 0]]) for (const here of [false, true]) {
    const a = await job([book({ total: "$49.00" }), press, say("x")], { perms, kind, here, answer: "yes" }), l = a.events.filter((e) => ["approval", "permission"].includes(e.type)); assert.equal(l.length, cards, JSON.stringify([perms, kind, here])); if (cards) assert.deepEqual([l[0].order.total, l[0].order.kind], ["$49.00", "book"]); assert.deepEqual(a.clicks, cards && !here ? [] : ["e9"]);
  }
  for (const perms of [{ book: "deny", buy: "allow" }, { book: "allow", buy: "deny" }]) { const a = await purchaseAnswer(env, bucketOf(), "u1", start([], { kind: "book" }), { perms, now: NOW }); assert.match(a.error, /never allows this/); }
});

// ── THE CARD ON THE REAL PAGE ──
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url), SHOTS = process.env.SHOTS || "";
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })(), skip = pw ? false : "no browser here";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const PIC = (n) => "/api/coder/gloopy-pic/sig" + n + "/x" + n, at = Date.now() - 6e4;
const bag = (x) => '<g transform="translate(' + x + ' 0)"><path d="M84 30h50l7 12v96a8 8 0 0 1-8 8H85a8 8 0 0 1-8-8V42z" fill="#6b4329"/><path d="M84 30h50l-3-13H87z" fill="#55341f"/><rect x="77" y="66" width="64" height="48" fill="#f7f1e6"/><text x="109" y="94" font-family="sans-serif" font-size="12" font-weight="800" text-anchor="middle" fill="#3f2616">COFFEE</text></g>';
const DRAWN = { 1: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 290 160" width="290" height="160"><rect width="290" height="160" fill="#e6ddd0"/>' + bag(0) + bag(73) + "</svg>", 3: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 290 160" width="290" height="160"><rect width="290" height="160" fill="#2f3b36"/><rect y="112" width="290" height="48" fill="#3f2f25"/><g fill="#e9c27a"><path d="M62 46a13 13 0 0 1 26 0zM132 36a13 13 0 0 1 26 0zM202 46a13 13 0 0 1 26 0z"/></g><ellipse cx="145" cy="112" rx="78" ry="13" fill="#f4efe6"/><path d="M67 112v14c0 8 156 8 156 0v-14" fill="#e3dccf"/></svg>', 2: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><rect width="100" height="100" fill="#dfe5e8"/><path d="M22 30h56L50 78z" fill="#f8f8f6" stroke="#8b979c" stroke-width="2"/></svg>' };
const ITEM = { name: "House blend, 12 oz", quantity: 2, price: "$31.00", link: "https://bluehillcoffee.com/products/house-blend", pic: PIC(1) };
const ORDER = { total: "$31.00", reason: "Two bags of the house blend", items: [ITEM], shipTo: "12 Main St, Austin", payWith: "Visa ending 4242", delivery: "Thursday, free", cancel: "Not shown" };
const card = (order = {}, more = {}) => ({ type: "approval", id: "ap1", at, step: "Click the button “Place order”", site: "bluehillcoffee.com", url: "https://bluehillcoffee.com/checkout", why: "", order: { ...ORDER, ...order }, ...more });
const C = "#gfGloopyApp .cd-order ";
async function open(e, { W = 1280, dark = false, after = [], live = true, said = null } = {}) {
  browser = browser || await require(pw).chromium.launch(); const phone = W < 700;
  const g = gloopys(), x = await oneSite(browser, { dark, gloopy: {}, scale: 2, width: W, height: phone ? 844 : 860, ...(phone ? { on: false } : {}) }), { p } = x; p.setDefaultTimeout(10_000);
  g.events[MAIN] = [{ type: "user", at, text: said ? said[0] : e.order.kind === "book" ? "Book a table for 2 at Luca on Friday at 7" : "Buy me the same coffee as last time" }, { type: "text", text: said ? said[1] : e.order.kind === "book" ? "They have 7:15 PM on Friday." : "I found it. It's still $15.50 a bag." }, e, ...after]; Object.assign(g.chats[0], { turn: 3, pending: live ? { id: "ap1", step: e.step } : null });
  await g.route(p); await p.route("**/api/coder/gloopy-pic/**", (r) => { const s = DRAWN[/sig(\d)/.exec(r.request().url())[1]]; return s ? r.fulfill({ status: 200, contentType: "image/svg+xml", body: s }) : r.fulfill({ status: 404, body: "no picture" }); });
  await p.evaluate(() => window.GloopyView.attention());
  if (phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => { document.querySelector('.gf-tab[data-agent="gloopy"]').click(); if (window.gfPhoneUI) window.dispatchEvent(new CustomEvent("gf:side", { detail: false })); }); } else await p.click('.gf-place[data-place="assistant"]');
  await openFirst(p, MAIN); await p.waitForSelector(C + ".mso-in");
  return { ...x, g, rows: () => p.$$eval(C + ".mso-row", (l) => l.map((n) => [n.children[0].textContent, n.children[1].textContent])), text: () => p.innerText(C),
    fits: async () => assert.deepEqual(await p.evaluate((s) => { const c = document.querySelector(s), r = c.getBoundingClientRect(); return [document.documentElement.scrollWidth <= innerWidth, r.left >= 0 && r.right <= innerWidth, [...c.querySelectorAll("*")].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.left < r.left - 1 || b.right > r.right + 1); }).map((n) => n.className)]; }, C.trim()), [true, true, []]),
    shot: async (n) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, n + (phone ? "-p" : "-c") + (dark ? "-dark" : "") + (W === 320 ? "-320" : "") + ".png") }); } }, end: async () => { assert.deepEqual(x.errors.filter((y) => !/404/.test(y)), []); await x.ctx.close(); } };
}
test("BC5 one thing: its photo over the card's width, name, the shop's real address, the rows known, Pay over Cancel; at 320, 390 and 1280, light and dark", { skip }, async () => {
  for (const o of [{ W: 1280 }, { W: 390 }, { W: 320 }, { W: 1280, dark: true }, { W: 390, dark: true }]) {
    const x = await open(card(), o), { p } = x; await p.waitForFunction((s) => document.querySelector(s).naturalWidth > 0, C + ".mso-pic img");
    assert.equal((await x.text()).replace(/\s+/g, " ").trim(), "House blend, 12 oz × 2 bluehillcoffee.com Arrives Thursday, free Ship to 12 Main St, Austin Pay with Visa ending 4242 Pay $31.00 Cancel", "nothing else: no small line, no total twice, no rule that isn't known");
    const b = await p.evaluate((s) => { const c = document.querySelector(s), r = (q) => c.querySelector(q).getBoundingClientRect(), k = c.getBoundingClientRect(), i = r(".mso-pic"), [y, n] = [r(".cd-card-yes"), r(".cd-card-no")]; return { w: k.width, pic: [i.width === k.width, i.height, i.top === k.top], fit: getComputedStyle(c.querySelector("img")).objectFit, full: y.width === n.width && y.width > k.width - 40, over: y.bottom < n.top, dark: [getComputedStyle(c.querySelector(".cd-card-yes")).backgroundColor, getComputedStyle(c.querySelector(".cd-card-no")).backgroundColor] }; }, C.trim());
    assert.equal(Math.round(b.w), o.W === 320 ? 253 : 290); /* (on the narrowest phone it is as wide as a message, beside the small logo: 2026-12-30) */ assert.deepEqual([b.pic, b.fit, b.full, b.over], [[true, 160, true], "contain", true, true]); assert.deepEqual(b.dark, o.dark ? ["rgb(239, 239, 239)", "rgb(38, 38, 38)"] : ["rgb(30, 30, 30)", "rgb(255, 255, 255)"]);
    const links = await p.$$eval(C + "a", (l) => l.map((a) => [a.href, a.target, a.rel, a.getAttribute("aria-label") || a.innerText.trim()])); assert.deepEqual(links, [[ITEM.link, "_blank", "noopener noreferrer", "House blend, 12 oz, on bluehillcoffee.com"], [ITEM.link, "_blank", "noopener noreferrer", "bluehillcoffee.com"]]);
    await x.fits(); await x.shot("one"); await x.end();
  }
});
test("BC6 the photo opens the product in a new tab; by keyboard: photo, address, Pay, Cancel; Pay is Allow once, Cancel is No, once each", { skip }, async () => {
  const x = await open(card()), { p, g } = x; await p.context().route("https://bluehillcoffee.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>House blend</title>" }));
  const [tab] = await Promise.all([p.context().waitForEvent("page"), p.click(C + ".mso-pic")]); await tab.waitForURL(ITEM.link); assert.equal(await tab.evaluate(() => window.opener), null); await tab.close();
  await p.focus(C + ".mso-pic"); const on = []; for (let i = 0; i < 4; i++) { on.push(await p.evaluate(() => document.activeElement.className + (document.activeElement.dataset.approve ? ":" + document.activeElement.dataset.approve : ""))); await p.keyboard.press("Tab"); } assert.deepEqual(on, ["mso-pic", "mso-at", "cd-card-yes:once", "cd-card-no:deny"]);
  await p.focus(C + ".cd-card-yes"); await p.keyboard.press("Enter"); await p.waitForTimeout(300); const sent = g.posts.filter((y) => y[1].endsWith("/approve")); assert.deepEqual(sent.map((y) => [y[2].id, y[2].decision]), [["ap1", "once"]]); await x.end();
  const y = await open(card()); await y.p.click(C + ".cd-card-no"); await y.p.waitForTimeout(300); assert.deepEqual(y.g.posts.filter((z) => z[1].endsWith("/approve")).map((z) => z[2].decision), ["deny"]); await y.end();
});
test("BC7 several things: a list, each with its picture, page and price, and the total", { skip }, async () => {
  const items = [{ ...ITEM }, { name: "Paper filters, size 2, 100 of them", price: "$6.00", link: "https://bluehillcoffee.com/products/filters", pic: PIC(2) }, { name: "Scoop", price: "$4.00", pic: PIC(9) }];
  for (const W of [1280, 390, 320]) {
    const x = await open(card({ items, total: "$41.00", reason: "Coffee and what goes with it" }), { W }), { p } = x; await p.waitForFunction((s) => document.querySelectorAll(s + ".mso-th svg").length === 1, C);
    assert.deepEqual(await p.$$eval(C + ".mso-items li", (l) => l.map((n) => [n.querySelector(".mso-n").textContent, n.querySelector("b").textContent, (n.querySelector("a") || {}).href || "", n.querySelectorAll("img").length])), [["House blend, 12 oz × 2", "$31.00", ITEM.link, 1], ["Paper filters, size 2, 100 of them", "$6.00", items[1].link, 1], ["Scoop", "$4.00", "", 0]]);
    assert.equal(await p.locator(C + ".mso-pic").count(), 0); assert.equal(await p.getAttribute(C + ".mso-at", "href"), "https://bluehillcoffee.com/"); assert.deepEqual((await x.rows()).at(-1), ["Total", "$41.00"]); assert.match(await x.text(), /^Coffee and what goes with it/); await x.fits(); await x.shot("many"); await x.end();
  }
});
test("BC7b a discount code has its own row right over the total, for one thing and for several, and stays once paid", { skip }, async () => {
  for (const W of [1280, 390, 320]) for (const [order, n] of [[{ items: [{ name: "Trail jacket", price: "$64.00" }], total: "$57.60" }, "coupon"], [{ items: [{ ...ITEM }, { name: "Scoop", price: "$4.00" }], total: "$28.60", reason: "Coffee and a scoop" }, "coupon-many"]]) {
    const x = await open(card({ ...order, coupon: { code: "WINTER10", off: "$6.40" } }), { W, ...(n === "coupon" ? { said: ["Buy me the trail jacket in medium", "Found it. The shop’s page had a 10% off code, so I used it."] } : {}) }); assert.deepEqual((await x.rows()).slice(-2), [["Coupon WINTER10", "−$6.40"], ["Total", order.total]]); await x.fits(); await x.shot(n); await x.end();
  }
  const x = await open(card({ coupon: { code: "<b>X</b>".repeat(7) } }), { W: 320 }); assert.deepEqual((await x.rows()).find((r) => /^Coupon/.test(r[0])), ["Coupon " + "<b>X</b>".repeat(7), "Used"]); await x.fits(); await x.end();
});
test("BC8 no photo, one that doesn't load, no link, an order from before: the card starts at the name, and the address opens the shop", { skip }, async () => {
  for (const W of [1280, 390]) { const x = await open(card({ items: [{ ...ITEM, pic: undefined }] }), { W }); assert.equal(await x.p.locator(C + ".mso-pic").count(), 0); assert.equal(await x.p.getAttribute(C + ".mso-at", "href"), ITEM.link); await x.fits(); await x.shot("nophoto"); await x.end(); }
  let x = await open(card({ items: [{ ...ITEM, pic: PIC(9) }] })); await x.p.waitForFunction((s) => !document.querySelector(s + ".mso-pic"), C); assert.equal(await x.p.$eval(C.trim(), (c) => c.firstElementChild.className), "mso-in"); await x.end();
  // (A link that isn't https, or a picture from anywhere but Coder, in an event is never put on the page.)
  x = await open(card({ items: [{ name: "Lamp", price: "$31.00", link: "javascript:alert(1)", pic: "https://cdn.example/a.jpg" }] })); assert.deepEqual(await x.p.$$eval(C + "a", (l) => l.map((a) => a.href)), ["https://bluehillcoffee.com/"]); assert.equal(await x.p.locator(C + "img").count(), 0); await x.end();
  x = await open(card({}, { order: { total: "$31.00", reason: "Coffee" } })); assert.equal((await x.text()).replace(/\s+/g, " ").trim(), "Coffee bluehillcoffee.com Pay $31.00 Cancel"); await x.end();
});
test("BC9 everything else it had: delivery and tax in the total, the cancellation rule, the check's words, whose rule asks, a new price, until when, a booking; long words fit", { skip }, async () => {
  let x = await open(card({ total: "$38.20", cancel: "Free returns for 30 days" }, { why: "This places the order and charges your card.", bySite: "bluehillcoffee.com", expires: Date.now() + 6e5 }));
  assert.deepEqual((await x.rows()).slice(-3), [["Cancellation", "Free returns for 30 days"], ["Price", "$31.00"], ["Total", "$38.20"]]); assert.match(await x.text(), /This places the order and charges your card\.\s+Your setting for bluehillcoffee\.com says to ask first\.\s+Waits for you until/); await x.end();
  x = await open(card({ items: [{ ...ITEM, price: "$15.50" }] })); assert.equal((await x.rows()).some((r) => r[0] === "Total"), false, "two at $15.50 are $31.00"); await x.end();
  x = await open(card({ was: "$25.00", now: "$31.00" }, { kind: "price" })); assert.deepEqual((await x.rows()).slice(-3), [["Was", "$25.00"], ["Now", "$31.00"], ["Total", "$31.00"]]); assert.equal(await x.p.innerText(C + ".cd-card-yes"), "Go on at $31.00"); await x.end();
  x = await open(card({ kind: "book", items: undefined, reason: "Table for 2 at Casa", delivery: "Fri 2 Jan, 19:30" })); assert.deepEqual((await x.rows())[0], ["When", "Fri 2 Jan, 19:30"]); await x.end();
  const long = "Averyveryverylongnamewithnospaces".repeat(4); x = await open(card({ items: [{ ...ITEM, name: long, price: "$1,234,567,890.00" }, { name: "B " + long, price: "$1.00", pic: PIC(2) }], total: "$1,234,567,891.00", shipTo: long, payWith: long }, { site: "checkout." + "a-long-shop-name".repeat(3) + ".example" }), { W: 320 }); await x.fits(); await x.end();
});
test("BC10 answered: the buttons go and the card says how it was paid, or that nothing was charged; with the total, which was on the button", { skip }, async () => {
  const paid = { type: "paid", id: "pd1", ok: true, kind: "buy", what: ORDER.reason, total: "$31.00", site: "bluehillcoffee.com", purchase: "baaaaaaaa", payWith: "Visa ending 4242", note: "Order 1234" }, yes = { type: "user", at, text: "Allowed: Place the order" };
  for (const W of [1280, 390]) { const x = await open(card(), { W, live: false, after: [yes, paid] }); assert.equal(await x.p.locator(C + "button").count(), 0); assert.match(await x.text(), /Total\s+\$31\.00\s+Paid with Visa ending 4242\s*$/); await x.fits(); await x.shot("paid"); await x.end(); }
  let x = await open(card(), { live: false, after: [{ type: "user", at, text: "Cancelled the order on bluehillcoffee.com" }] }); assert.match(await x.text(), /Cancelled\. Nothing was charged\.\s*$/); assert.equal(await x.p.locator(C + "button").count(), 0); await x.end();
  x = await open(card({ payWith: undefined }), { live: false, after: [yes, { ...paid, payWith: undefined }] }); assert.match(await x.text(), /\sPaid\s*$/); assert.doesNotMatch(await x.text(), /your card|Pay with/, "how it was paid is not made up"); await x.end();
  x = await open(card(), { live: false, after: [yes, { ...paid, what: "Another order" }] }); assert.doesNotMatch(await x.text(), /Paid with/, "another order's receipt is not this one's"); await x.end();
});
test("BC11 a Mate on the person's own computer has the very same card, with its own answers", { skip }, async () => {
  const x = await open(card()), r = await x.p.evaluate((e) => {
    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), ask = (o) => { const d = document.createElement("div"); d.innerHTML = window.gloopyHereAsk({ ...e, type: "permission", tool: "gloopy", kind: "step", pid: "p1", perm: "buy" }, { esc, short: String, line: { verb: "x", detail: [] }, live: true, end: (o2, no) => (no ? "<p>Cancelled. Nothing was charged.</p>" : ""), ...o }); return d; };
    const plain = (d) => { d.querySelectorAll("button").forEach((b) => { for (const a of [...b.attributes]) if (a.name.startsWith("data-")) b.removeAttribute(a.name); }); return d.innerHTML; }, mine = document.createElement("div"); mine.innerHTML = document.querySelector("#gfGloopyApp .cd-order").outerHTML;
    const live = ask({}), acts = [...live.querySelectorAll("button")].map((b) => [b.textContent, b.dataset.permPid, b.dataset.permChoice]);
    return { acts, same: plain(live) === plain(mine), no: ask({ live: false, ans: { choice: "no" } }).textContent, gone: ask({ live: false, ans: null }).textContent, other: ask({}).querySelectorAll(".mso").length };
  }, card()); assert.deepEqual(r.acts, [["Pay $31.00", "p1", "yes"], ["Cancel", "p1", "no"]]); assert.equal(r.same, true); assert.match(r.no, /Cancelled\. Nothing was charged\.$/); assert.match(r.gone, /No longer waiting$/); await x.end();
});
const TABLE = { kind: "book", total: "", reason: "Table for 2 at Luca", under: "Ana Ruiz", items: [{ name: "Luca, table for 2", link: "https://lucasaustin.com/", pic: PIC(3) }], shipTo: undefined, payWith: undefined, delivery: "Fri, Jan 1, 7:15 PM", cancel: "Free cancellation until Fri, 3:00 PM" };
test("BC12 a booking has the same card: When, Name, Cancel free until, Price, then Book it; with its price on the button when it costs; and what became of it", { skip }, async () => {
  const at2 = { site: "lucasaustin.com" }, one = (x) => x.text().then((t) => t.replace(/\s+/g, " ").trim());
  for (const W of [1280, 390, 320]) { const x = await open(card(TABLE, at2), { W }); await x.p.waitForFunction((s) => document.querySelector(s).naturalWidth > 0, C + ".mso-pic img"); assert.equal(await one(x), "Luca, table for 2 lucasaustin.com When Fri, Jan 1, 7:15 PM Name Ana Ruiz Cancel free until Fri, 3:00 PM Price Free Book it Cancel"); assert.deepEqual(await x.p.$$eval(C + "button", (l) => l.map((b) => b.dataset.approve)), ["once", "deny"]); await x.fits(); await x.shot("book"); await x.end(); }
  let x = await open(card({ ...TABLE, total: "$120.00", payWith: "Visa ending 4242", cancel: "No refunds" }, at2)); assert.equal(await one(x), "Luca, table for 2 lucasaustin.com When Fri, Jan 1, 7:15 PM Name Ana Ruiz Pay with Visa ending 4242 Cancellation No refunds Price $120.00 Book for $120.00 Cancel"); await x.end();
  const done = { type: "paid", id: "pd1", ok: true, kind: "book", what: TABLE.reason, total: "", site: "lucasaustin.com", purchase: "baaaaaaaa" };
  x = await open(card(TABLE, at2), { live: false, after: [{ type: "user", at, text: "Book it on lucasaustin.com" }, done] }); assert.match(await one(x), /Price Free Booked$/); await x.end();
  x = await open(card({ ...TABLE, total: "$120.00" }, at2), { live: false, after: [{ ...done, total: "$120.00", payWith: "Visa ending 4242" }] }); assert.match(await one(x), /Price \$120\.00 Booked, paid with Visa ending 4242$/); await x.end();
  x = await open(card(TABLE, at2), { live: false, after: [{ type: "user", at, text: "Cancelled the booking on lucasaustin.com" }] }); assert.match(await one(x), /Cancelled\. Nothing was booked\.$/); await x.end();
});
