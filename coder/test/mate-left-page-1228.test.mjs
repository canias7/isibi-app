// THE SAME FIXES AS A PERSON SEES THEM (2026-12-28, with mate-left-1228): the real page with a made-up Mate, at 1280 and at 390, light and dark;
// and the Mate's own real browser on a page with date boxes and an order. LEFT_SHOTS: a folder for pictures. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { pw } from "./fixtures/mate-sure-page.mjs";
import { withBrowser } from "./fixtures/mate-browser-pages.mjs";
import { turn, call, say, page, click } from "./fixtures/mate-cards.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";
import { hasBrowser } from "../container/gloopy-browser.mjs";

const need = process.env.CODER_TESTS_NEED_BROWSER === "1", skip = pw || need ? false : "no browser here", TR = "gloopy-chat-travel000001", SHOTS = process.env.LEFT_SHOTS || "", G = "#gfGloopyApp ";
const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"]));
const asks = async (step, o) => (await turn([step, say("no")], { permissions: ALLOW, called: "Travel", ...o })).asked[0];
let browser; test.before(async () => { if (pw) browser = await createRequire(import.meta.url)(pw).chromium.launch(); }); test.after(() => browser && browser.close());

for (const dark of [false, true]) for (const phone of [false, true]) {
  const as = (phone ? "390" : "1280") + (dark ? "-dark" : "");
  /** The chat of a Mate called Travel, ending in `event`. */
  const chat = async (name, event, fn) => {
    const g = gloopys(), c = g.chats.find((x) => x.id === TR); g.events[TR] = [{ type: "user", at: Date.now() - 9e4, text: "Please do it." }, { type: "text", text: "I’m on it.", at: Date.now() - 6e4 }, { ...event, id: "a1", at: Date.now() }];
    if (["approval", "signin", "pay"].includes(event.type)) { c.pending = { id: "a1", kind: event.type, step: event.step || "" }; c.waiting = event.type; }
    const x = await oneSite(browser, { dark, gloopy: {}, ...(phone ? { on: false, width: 390, height: 844, scale: 2, touch: true } : { width: 1280, height: 800 }) }), { p } = x; p.setDefaultTimeout(15_000);
    try {
      await g.route(p); await p.evaluate(() => window.GloopyView.attention());
      if (phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
      await p.waitForSelector(G + "#cdForm", { state: "attached" }); await p.evaluate((id) => window.GloopyView.show(id), TR); await p.waitForFunction(() => /on it\./.test(document.querySelector("#gfGloopyApp").innerText)); await p.waitForTimeout(500);
      if (phone) await p.evaluate(() => { if (window.gfPhoneUI && window.gfPhoneUI.listOpen()) window.dispatchEvent(new CustomEvent("gf:side", { detail: false })); });
      await fn(p, g); if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, name + "-" + as + ".png") }); }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing is wider than the page"); assert.deepEqual(x.errors, []);
    } finally { await x.ctx.close(); }
  };
  test("MP1 the cards, " + as + ": the certificate, a file a command writes (its command behind a press), an order to cancel", { skip, timeout: 180_000 }, async () => {
    await chat("certificate", await asks(say("", [call("bash", { command: "curl -k https://a.example/list.csv -o list.csv" })])), async (p) => {
      const t = await p.innerText(G + ".gls-ok"); assert.match(t, /really a\.example/); assert.deepEqual(await p.$$eval(G + ".gls-ok .cd-secret-btns button", (l) => l.map((b) => b.textContent)), ["Don’t do it", "Go on without it"]);
    });
    await chat("file-by-command", await asks(say("", [call("bash", { command: "curl -o December-bill.pdf https://cityelectric.com/bills/december.pdf" })]), { permissions: { ...ALLOW, t_write: "ask" } }), async (p) => {
      assert.match(await p.innerText(G + ".gls-ok"), /Write this file\?[\s\S]*December-bill\.pdf[\s\S]*It comes from cityelectric\.com\.[\s\S]*Show the command/); assert.equal(await p.locator(G + ".gls-cmd pre").isVisible(), false);
      if (SHOTS) await p.screenshot({ path: join(SHOTS, "file-by-command-closed-" + as + ".png") });
      await p.click(G + ".gls-cmd summary"); assert.match(await p.innerText(G + ".gls-cmd pre"), /^curl -o December-bill\.pdf/);
    });
    const about = page("shop.example", { role: "button", name: "Cancel order", near: "Order #4417 Garden chair", nearHeading: "Garden chair" });
    await chat("cancel-order", await asks(click, { about, verdict: { decision: "allow", kind: "delete", forever: "yes", gone: "order 4417", why: "It cancels." } }), async (p) => {
      assert.match(await p.innerText(G + ".gls-ok"), /Cancel this order\?[\s\S]*On shop\.example[\s\S]*Order 4417: Garden chair\.[\s\S]*This can’t be undone\./); assert.deepEqual(await p.$$eval(G + ".gls-ok .cd-secret-btns button", (l) => l.map((b) => b.textContent)), ["Don’t cancel", "Cancel order"]);
    });
  });
  test("MP2 the forms and the lines, " + as + ": this Mate's name, and switches for the Vault", { skip, timeout: 180_000 }, async () => {
    await chat("sign-in", { type: "signin", site: "shop.example", reason: "To see your orders", url: "https://shop.example/login" }, async (p) => {
      const t = await p.innerText(G + ".cd-secret:has(#cdSignSave)"); assert.match(t, /Travel/); assert.doesNotMatch(t, /\bMate\b|untick/i); assert.match(t, /turn that off below/);
      const s = p.locator(G + "#cdSignSave"); assert.deepEqual(await s.evaluate((e) => [e.getAttribute("role"), e.checked, e.offsetWidth, getComputedStyle(e).appearance]), ["switch", true, 36, "none"]); await s.click(); assert.equal(await s.isChecked(), false); await p.locator(G + ".cd-sign-save").locator("span").click(); assert.equal(await s.isChecked(), true);
    });
    await chat("sign-in-empty", { type: "signin", site: "shop.example", reason: "To see your orders", url: "https://shop.example/login", user: "Email" }, async (p) => {
      const sent = []; p.on("request", (q) => { if (q.method() === "POST" && /hunter2/.test(q.postData() || "")) sent.push(q.url()); }); const go = p.locator(G + "[data-signin]"), u = p.locator(G + "#cdSignUser");
      await p.fill(G + "#cdSignPass", "hunter2-made-up"); await go.click(); await p.waitForTimeout(300); assert.equal(sent.length, 0, "nothing goes with the email empty"); assert.deepEqual(await u.evaluate((e) => [e === document.activeElement, e.getAttribute("aria-invalid")]), [true, "true"]); assert.equal(await p.locator(G + "#cdSignPass").inputValue(), "hunter2-made-up", "what was typed stays");
      await u.fill("sam@practice.example"); assert.equal(await u.getAttribute("aria-invalid"), null); await go.click(); await p.waitForTimeout(300); assert.equal(sent.length, 1);
    });
    await chat("card", { type: "pay", site: "shop.example", total: "$41.00", reason: "The garden chair", url: "https://shop.example/pay" }, async (p) => {
      const t = await p.innerText(G + ".cd-secret:has(#cdPaySave)"); assert.match(t, /Travel/); assert.doesNotMatch(t, /\bMate\b/); assert.deepEqual(await p.locator(G + "#cdPaySave").evaluate((e) => [e.getAttribute("role"), e.offsetWidth]), ["switch", 36]);
    });
    await chat("paused", { type: "paused", why: "Mate was going round in circles on one page." }, async (p) => { const t = await p.innerText(G); assert.match(t, /Travel was going round in circles/); assert.doesNotMatch(t, /Mate was going/); });
  });
}

test("MP3 in the Mate's real browser: a plain date goes into a date box, a month box and a time box; an unclear one is said with the form; the row beside \"Cancel order\" is read", { skip: hasBrowser() || need ? false : "no browser here", timeout: 180_000 }, () => withBrowser(async ({ act, ref, hub, open }) => {
  const vals = async () => (await act({ action: "look" })).text;
  await open("/us"); let r = await act({ action: "type", ref: ref("Day"), text: "03/05/2027" }); assert.doesNotMatch(r.text, /Couldn't/); assert.match(await vals(), /2027-03-05/);
  r = await act({ action: "type", ref: ref("Day"), text: "April 6, 2027" }); assert.match(await vals(), /2027-04-06/);
  r = await act({ action: "type", ref: ref("Month"), text: "March 2028" }); assert.match(await vals(), /2028-03/); r = await act({ action: "type", ref: ref("Time"), text: "3:30 PM" }); assert.match(await vals(), /15:30/);
  await open("/plain"); r = await act({ action: "type", ref: ref("Day"), text: "03/05/2027" }).then((x) => x.text, (e) => String(e.message)); assert.match(r, /2027-03-05/); assert.match(r, /May 3, 2027/);
  await open("/orders"); const a = await hub.describe(ref("Cancel order")); assert.match(a.element.near, /4417/); assert.equal(a.element.nearHeading, "Garden chair");
}, {
  "/us": "<html lang=en-US><title>US</title><label>Day <input type=date></label><label>Month <input type=month></label><label>Time <input type=time></label><output id=o></output><script>document.addEventListener('input', () => { document.querySelector('#o').textContent = [...document.querySelectorAll('input')].map((i) => i.value).join(' | '); });</script>",
  "/plain": "<html><title>Plain</title><label>Day <input type=date></label>",
  "/orders": "<html lang=en><title>Your orders</title><h1>Your orders</h1><ul><li><h3>Garden chair</h3><p>Order #4417</p><button>Cancel order</button></li><li><h3>Lamp</h3><p>Order #4418</p><button>Details</button></li></ul>",
}));
