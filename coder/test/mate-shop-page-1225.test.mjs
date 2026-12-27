// MATE'S SHOPPING ON THE REAL PAGE (2026-12-25; public/gloopy-shop.js), in a real browser against made-up answers: results and Choose,
// side by side, the receipt, a payment account's approval, Purchases and Payment accounts in the Vault, Spending limits. No network, no
// model. With SHOTS set to a folder it leaves its pictures there.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here", SHOTS = process.env.SHOTS || "";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const at = Date.now() - 20 * 60e3, usd = (n) => ({ amount: n * 100, currency: "USD" }), PIC = (n) => "/api/coder/gloopy-pic/sig" + n + "/x" + n;
const LAMPS = { type: "options", id: "op1", at, title: "Desk lamps under $60", kind: "product", items: [
  { id: "oaaaaaaaa", name: "Arc Desk Lamp, Brass", url: "https://lamps.example/arc", site: "lamps.example", from: "Lamps & Co", price: usd(49), priceText: "$49.00", note: "+ $6 shipping", rating: 4.6, reviews: 1288, cancel: "Free returns for 30 days", facts: [{ label: "Height", value: "42 cm" }, { label: "Arrives", value: "Tue 30 Dec" }], pic: PIC(1) },
  { id: "obbbbbbbb", name: "Studio Clamp Light with a very long name that goes on past the end of the line and then some more", url: "https://studio.example/clamp", site: "studio.example", price: usd(38.5), priceText: "$38.50", rating: 8.9, of: 10, facts: [{ label: "Height", value: "60 cm" }], pic: PIC(2) },
  { id: "occcccccc", name: "Paper Globe Lamp", url: "https://globe.example/p", site: "globe.example", priceText: "", facts: [] },
  { id: "odddddddd", name: "Mini Lamp", url: "https://mini.example/m", site: "mini.example", price: usd(20), priceText: "$20.00", gone: true, facts: [], pic: PIC(9) }] };
const HOTELS = { type: "options", id: "op2", at, title: "Hotels in Lisbon, 3 to 5 May", kind: "hotel", items: [{ id: "oeeeeeeee", name: "Casa Azul", url: "https://casa.example", site: "casa.example", price: { amount: 12000, currency: "EUR" }, priceText: "€120.00", per: "night", rating: 9.1, of: 10, reviews: 640, cancel: "Free until 1 May", facts: [{ label: "Area", value: "Alfama" }], pic: PIC(3) }] };
const PAID = { type: "paid", id: "pd1", ok: true, kind: "buy", what: "Arc Desk Lamp, Brass", total: "$55.00", site: "lamps.example", purchase: "baaaaaaaa", payWith: "Visa ending 4242", delivery: "Arrives Tue 30 Dec", cancel: "Free returns for 30 days", note: "Order 1234" };
const buy = (id, what, total, status, more = {}) => ({ id, at: Date.now() - 86400e3 * more.d || at, status, kind: "buy", site: "lamps.example", shop: "Lamps & Co", what, items: [], total, ...more });
const LIMITS = { currency: "USD", each: { on: false, amount: "" }, month: { on: false, amount: "" } };
async function open(o = {}) {
  browser = browser || await require(pw).chromium.launch();
  const g = gloopys(), x = await oneSite(browser, { dark: false, gloopy: {}, ...(o.phone ? { width: 390, height: 844, on: false } : {}), ...o }), { p } = x, S = { asks: [], limits: structuredClone(LIMITS), list: o.list || [], wallets: o.wallets || [{ id: "link", name: "Link", by: "by Stripe", where: "People in the United States and Canada", ready: false, connected: false }, { id: "shop", name: "Shop Pay", by: "by Shopify", where: "For shops that don’t check out through Shopify", ready: false, connected: false }] };
  p.setDefaultTimeout(10_000); g.events[MAIN] = o.events || []; g.chats[0].turn = 3;
  const page = () => ({ ok: true, purchases: S.list, month: { total: S.list.length ? "$93.50" : "$0.00", all: true, left: S.limits.month.on ? "$106.50" : "" }, limits: S.limits, currencies: ["USD", "EUR", "GBP", "JPY"] });
  g.answer = (m, path, b) => {
    if (path.endsWith("/purchases")) { S.asks.push([m, b]); if (S.down) return { status: 500, body: { error: "Coder is having trouble. Try again." } }; if (b.limits) { for (const k of ["each", "month"]) if (b.limits[k].on && !/^\d+(\.\d+)?$/.test(b.limits[k].amount)) return { status: 400, body: { error: "Type an amount, such as 50." } }; S.limits = { currency: b.limits.currency, each: b.limits.each, month: b.limits.month }; } if (b.went) S.list.find((y) => y.id === b.went.id).status = b.went.paid ? "paid" : "failed"; return { status: 200, body: page() }; }
    if (path.endsWith("/wallets")) { S.asks.push([m, b]); const w = S.wallets.find((y) => y.id === (b.connect || b.disconnect)); if (b.connect) return { status: 200, body: { ok: true, url: "https://login.example/auth" } }; if (b.disconnect) w.connected = false; return { status: 200, body: { ok: true, wallets: S.wallets } }; }
    if (/\/(logins|signins)$/.test(path)) return { status: 200, body: { ok: true, sites: [], saved: [], logins: [] } }; if (path.endsWith("/cards")) return { status: 200, body: { ok: true, cards: [] } }; if (path.endsWith("/contacts")) return { status: 200, body: { ok: true, contacts: [] } }; if (path.endsWith("/secret")) return { status: 200, body: { ok: true, secrets: [] } };
    if (path.endsWith("/rules")) return { status: 200, body: { ok: true, rules: [], modes: [], words: {} } }; if (path.endsWith("/sites")) return { status: 200, body: { ok: true, sites: [], modes: [], words: {} } }; if (path.endsWith("/options")) return { status: 200, body: { ok: true, options: { monitor: true } } };
    return null;
  };
  await g.route(p);
  const hue = { 1: ["#d8c7a3", "#8a6d3b"], 2: ["#c9d3dc", "#3f5a70"], 3: ["#cfe0d6", "#2f6a52"] };
  await p.route("**/api/coder/gloopy-pic/**", (r) => { const n = /sig(\d)/.exec(r.request().url())[1]; return hue[n] ? r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="' + hue[n][0] + '"/><path d="M50 22l22 30H28zM47 52h6v26h-6zM36 78h28v5H36z" fill="' + hue[n][1] + '"/></svg>' }) : r.fulfill({ status: 404, body: "no picture" }); });
  await p.evaluate(() => window.GloopyView.attention());
  if (o.phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  if (o.phone) await p.evaluate(() => window.gfPhoneUI && window.dispatchEvent(new CustomEvent("gf:side", { detail: false }))); // (a phone opens on the list)
  await openFirst(p, MAIN);
  const name = (o.phone ? "phone" : "desktop") + (o.dark ? "-dark" : "-light");
  return { ...x, g, S, shot: async (n) => { if (!SHOTS) return; await p.waitForTimeout(300); await p.screenshot({ path: join(SHOTS, n + "-" + name + ".png") }); }, vault: async (tab) => { if (o.phone) { await p.click("#gfTabYou"); await p.click("#phYou .ph-gear"); await p.click('.ac-row[data-ac="general"]'); } else await p.click("#gfGear"); await p.click('.ac-row[data-ac="mate-settings"]'); await p.click('[data-gs-page="vault"]'); await p.click('[data-vault-tab="' + tab + '"]'); }, fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing wider than the screen"),
    end: async () => { assert.deepEqual(x.errors.filter((e) => !/404/.test(e)), []); await x.ctx.close(); } };
}
const chat = [{ type: "user", at, text: "Find me a desk lamp under $60" }, LAMPS, { type: "text", text: "I'd take the Arc: the best rated, and it's here Tuesday." }];
const looks = [{ dark: false }, { dark: true }, { phone: true }, { phone: true, dark: true }];

test("MSP1 results float as rows: picture, name, price, rating, where from, link; Choose once; side by side; no picture, no price and sold out are said", { skip }, async () => {
  for (const o of looks) {
    const x = await open({ ...o, events: chat }), { p, g } = x; await p.waitForSelector(".msp li");
    assert.equal(await p.locator(".msp li").count(), 4); const t = await p.innerText(".msp"); assert.match(t, /Desk lamps under \$60/); assert.match(t, /Lamps & Co · ★ 4\.6 \(1,288\)/); assert.match(t, /\$49\.00/); assert.match(t, /No price shown/); assert.match(t, /Sold out/); assert.match(t, /Prices read (?:at|on [A-Z][a-z]{2} \d?\d,) \d?\d:\d\d/);
    assert.deepEqual(await p.$eval(".msp", (e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopWidth, c.boxShadow]; }), ["rgba(0, 0, 0, 0)", "0px", "none"], "no card");
    const a = p.locator("a.msp-name").first(); assert.deepEqual([await a.getAttribute("href"), await a.getAttribute("rel")], ["https://lamps.example/arc", "noopener noreferrer nofollow"]);
    await p.waitForFunction(() => document.querySelectorAll(".msp li")[3].querySelector(".msp-pic svg")); assert.equal(await p.locator(".msp li img").count(), 2, "a picture that is missing is a plain sign"); await x.fits(); await x.shot("results");
    await p.click("[data-ms-side]"); await p.waitForSelector(".msp-side table"); assert.match(await p.innerText(".msp-side"), /Height[\s\S]*42 cm[\s\S]*60 cm/); await x.fits(); await x.shot("compare"); await p.click("[data-ms-side]");
    await p.evaluate(() => { const b = document.querySelector('[data-ms-id="oaaaaaaaa"]'); b.click(); b.click(); }); await p.waitForFunction(() => /I choose “Arc Desk Lamp, Brass”, \$49\.00 at lamps\.example$/m.test(document.querySelector("#gfGloopyApp").innerText)); assert.doesNotMatch(await p.innerText("#gfGloopyApp"), /option o/);
    const sent = g.posts.filter(([, path]) => path.endsWith("/message")); assert.equal(sent.length, 1, "two quick taps are one choice"); assert.match(sent[0][2].text, /\(option oaaaaaaaa\)$/); assert.match(await p.innerText(".msp li:first-child"), /Chosen/);
    await x.end();
  }
});
test("MSP2 a purchase's receipt, a hotel's row by the night, a payment account's approval with its page and an answer once", { skip }, async () => {
  for (const o of looks) {
    const x = await open({ ...o, events: [{ type: "user", at, text: "Buy the Arc, and find a hotel" }, PAID, HOTELS, { type: "paid", id: "pd2", ok: false, kind: "book", what: "Table for 2 at Casa", site: "casa.example", note: "No tables left at 19:30" }, { type: "wallet", id: "wl1", name: "Link", account: "link", url: "https://app.link.com/activity/approve/x", site: "studio.example", total: "$38.50", reason: "Studio Clamp Light", purchase: "bbbbbbbbb" }] }), { p, g } = x; await p.waitForSelector(".msp-wallet");
    const t = await p.innerText("#gfGloopyApp"); assert.match(t, /Bought: Arc Desk Lamp, Brass … \$55\.00/); assert.match(t, /lamps\.example · Visa ending 4242 · Arrives Tue 30 Dec · Free returns for 30 days · Order 1234/); assert.match(t, /€120\.00 \/ night/); assert.match(t, /Not booked: Table for 2 at Casa/);
    assert.equal(await p.getAttribute(".msp-wallet a", "href"), "https://app.link.com/activity/approve/x"); await x.fits(); await x.shot("receipt");
    await p.click(".msp-wallet .msp-btns button >> nth=0"); await p.waitForFunction(() => /I approved it in Link/.test(document.querySelector("#gfGloopyApp").innerText)); assert.equal(g.posts.filter(([, path]) => path.endsWith("/message")).length, 1); assert.equal(await p.locator(".msp-wallet .msp-btns").count(), 0);
    await x.end();
  }
});
test("MSP3 Vault, Purchases: loading, empty, an error and trying again; the list with dates and totals; one that isn't sure settled by the person", { skip }, async () => {
  let x = await open(); await x.vault("purchases"); await x.p.waitForFunction(() => /Nothing yet/.test(document.querySelector(".msp-purchases").innerText)); await x.shot("purchases-empty"); await x.end();
  x = await open(); x.S.down = true; await x.vault("purchases"); await x.p.waitForSelector(".msp-purchases [data-ms-again]"); await x.shot("purchases-error"); x.S.down = false; await x.p.click("[data-ms-again]"); await x.p.waitForFunction(() => /Nothing yet/.test(document.querySelector(".msp-purchases").innerText)); await x.end();
  for (const o of looks) {
    const list = [buy("bcccccccc", "Studio Clamp Light", "$38.50", "unsure", { site: "studio.example" }), buy("baaaaaaaa", "Arc Desk Lamp, Brass", "$55.00", "paid", { d: 1, items: [{ name: "Arc Desk Lamp, Brass", quantity: 1, price: "$49.00" }], delivery: "Tue 30 Dec", cancel: "Free returns for 30 days", payWith: "Visa ending 4242", note: "Order 1234" }), buy("bdddddddd", "Table for 2 at Casa", "", "paid", { kind: "book", d: 3, site: "casa.example", delivery: "Fri 2 Jan, 19:30" })];
    x = await open({ ...o, list }); const { p, S } = x; await x.vault("purchases"); await p.waitForSelector(".msp-buys li"); const t = await p.innerText(".msp-purchases"); assert.match(t, /This month: \$93\.50/); assert.ok(await p.$eval('[data-vault-tab="purchases"]', (e) => e.getBoundingClientRect().right <= e.parentNode.getBoundingClientRect().right + 1), "the open tab shows, on a phone too"); assert.match(t, /Not sure it went through/); assert.match(t, /Free/);
    await p.click('[data-ms-buy="baaaaaaaa"] summary'); assert.match(await p.innerText('[data-ms-buy="baaaaaaaa"]'), /Paid with\s+Visa ending 4242/); await x.fits(); await x.shot("purchases");
    await p.click('[data-ms-went][data-paid="1"]'); await p.waitForFunction(() => !document.querySelector("[data-ms-went]")); assert.deepEqual(S.asks.at(-1)[1], { went: { id: "bcccccccc", paid: true } }); assert.equal(await p.$eval('[data-ms-buy="baaaaaaaa"]', (e) => e.open), true, "what was open stays open");
    await p.fill("#gsVaultQ", "casa"); await p.waitForFunction(() => document.querySelectorAll(".msp-buys li").length === 1); await x.end();
  }
});
test("MSP4 Vault, Cards, Payment accounts: not available yet until set up; Connect goes to its page; Disconnect asks once more", { skip }, async () => {
  for (const o of looks) { const x = await open(o); await x.vault("cards"); await x.p.waitForSelector(".msp-accts li"); assert.equal((await x.p.innerText(".msp-accounts")).match(/Not available yet/g).length, 2); assert.equal(await x.p.locator(".msp-accts button").count(), 0); await x.fits(); await x.shot("accounts-off"); await x.end(); }
  const on = [{ id: "link", name: "Link", by: "by Stripe", where: "People in the United States and Canada", ready: true, connected: true, at }, { id: "shop", name: "Shop Pay", by: "by Shopify", where: "For shops that don’t check out through Shopify", ready: true, connected: false }];
  const x = await open({ wallets: on }), { p, S } = x; await x.vault("cards"); await p.waitForSelector('[data-ms-wal="link"]'); await x.shot("accounts-on");
  await p.click('[data-ms-wal="link"]'); assert.match(await p.innerText('[data-ms-wal="link"]'), /Disconnect it\?/); assert.equal(S.wallets[0].connected, true); await p.click('[data-ms-wal="link"]'); await p.waitForFunction(() => /^Connect$/.test(document.querySelector('[data-ms-wal="link"]').innerText));
  await p.route("https://login.example/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "their page" })); await p.click('[data-ms-wal="shop"]'); await p.waitForURL("https://login.example/auth"); assert.deepEqual(S.asks.at(-1)[1], { connect: "shop" }); await x.ctx.close();
});
test("MSP5 Permissions, Spending limits: off to start with; a switch asks for its amount, keeps it, and turns off again; a refused or failed change says so and changes nothing", { skip }, async () => {
  for (const o of looks) {
    const x = await open(o), { p, S } = x; if (o.phone) { await p.click("#gfGloopyApp #cdMenu"); await p.click("#gfSideBtn"); await p.click('.ph-pop [data-go="permissions"]'); } else await p.click("#glsPerm"); await p.waitForSelector(".msp-lims"); assert.equal(await p.locator("[data-ms-amt]").count(), 0, "off"); assert.equal(await p.locator('[data-ms-lim]:checked').count(), 0);
    await p.click('[data-ms-lim="each"]'); await p.waitForSelector('[data-ms-amt="each"]:focus'); await p.keyboard.type("lots"); await p.keyboard.press("Enter"); await p.waitForFunction(() => /Type an amount/.test(document.querySelector("[data-limits] .gls-err").innerText)); assert.equal(S.limits.each.on, false); assert.equal(await p.inputValue('[data-ms-amt="each"]'), "lots");
    await p.fill('[data-ms-amt="each"]', "80"); await p.keyboard.press("Enter"); await p.waitForFunction(() => document.querySelector("[data-limits] .gls-err").hidden); assert.deepEqual([S.limits.each.on, S.limits.each.amount], [true, "80"]);
    await p.click('[data-ms-lim="month"]'); await p.keyboard.type("200"); await p.keyboard.press("Enter"); await p.waitForFunction(() => /so far/.test(document.querySelector(".msp-lims").innerText)); await p.locator("[data-limits]").scrollIntoViewIfNeeded(); await x.fits(); await x.shot("limits");
    S.down = true; await p.click('[data-ms-lim="each"]'); await p.waitForFunction(() => !document.querySelector("[data-limits] .gls-err").hidden); assert.equal(await p.isChecked('[data-ms-lim="each"]'), true, "as the server has it"); S.down = false;
    await p.click('[data-ms-lim="each"]'); await p.waitForFunction(() => !document.querySelector('[data-ms-amt="each"]')); assert.equal(S.limits.each.on, false); await x.end();
  }
});
