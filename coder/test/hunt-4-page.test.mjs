// THE PLANS PAGE, FROM THE BUG HUNT (2026-12-26): the real page with a stand-in for its server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 90000 };
const JS = readFileSync(new URL("../public/plans.js", import.meta.url), "utf8"), BILL = readFileSync(new URL("../public/billing.js", import.meta.url), "utf8"), ROWS = readFileSync(new URL("../public/account.js", import.meta.url), "utf8"); // (account.js draws the rows of every Settings page.)
const V = (state, x = {}) => ({ ok: true, on: true, notice: 80, state, plan: state === "none" ? null : { id: "pro", name: "Pro", every: "month", price: "$20" }, end: Date.now() + 864e6, parts: {}, stopped: null, packs: { left: 0, count: 0 }, save: 17, gives: [], bills: true, plans: [{ id: "pro", name: "Pro", head: "h", about: "a", use: "u", price: { month: "$20", year: "$200" } }], team: { price: {}, kinds: [], gives: [], most: 100 }, ...x });
async function open(kind, first) {
  const b = await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }), p = await b.newPage(), errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await p.route("https://gofarther.test/**", (r) => r.fulfill({ contentType: "text/html", body: "<body></body>" })); await p.goto("https://gofarther.test/plans");
  await p.addScriptTag({ content: ROWS }); await p.addScriptTag({ content: BILL }); await p.addScriptTag({ content: JS });
  // Each request waits until it is answered by its place in the line.
  await p.evaluate(([k, v]) => { window.asks = []; gfPlan.use((path, init) => new Promise((ok) => { asks.push({ path, body: init && init.body, ok: (data, status = 200) => ok({ status, data }) }); }), (w) => document.body.append(w)); asks[0].ok(v); return new Promise((r) => setTimeout(r, 50)).then(() => { gfPlan.show(k); }); }, [kind, first]);
  const answer = async (i, v, status) => { await p.waitForFunction((n) => window.asks.length > n, i); await p.evaluate(([n, x, s]) => { asks[n].ok(x, s); return new Promise((r) => setTimeout(r, 50)); }, [i, v, status]); };
  return { b, p, errors, answer, text: () => p.innerText("body"), asks: () => p.evaluate(() => asks.map((a) => a.path)) };
}
test("back from the payment page to a page the browser kept: its buttons work again", skip, async () => {
  const { b, p, errors, answer, asks } = await open("plans", V("none")); try {
    await answer(1, V("none")); await p.evaluate(() => { document.querySelector('[data-pl="get:pro"]').click(); });
    // (Leaving is answered with nothing to show, so the page stays as one kept by the browser would.)
    await p.route("https://checkout.stripe.com/**", (r) => r.fulfill({ status: 204, body: "" }));
    await answer(2, { ok: true, url: "https://checkout.stripe.com/c/x" }); assert.equal(await p.locator('[data-pl="get:pro"]').isDisabled(), true);
    await p.evaluate(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); }); assert.equal(await p.locator('[data-pl="get:pro"]').isDisabled(), false); assert.equal(await p.locator('[data-pl="get:pro"]').innerText(), "Get Pro");
    await p.waitForFunction(() => window.asks.length > 3); assert.equal((await asks())[3], "/plan?fresh=1"); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test("a slow, older answer does not take the place of what was just done", skip, async () => {
  const { b, p, errors, answer, text } = await open("billing", V("active")); try {
    await p.click('[data-pl="row:cancel"]'); await p.click('[data-pl="cancel"]'); await answer(2, V("ending")); assert.match(await text(), /won’t renew/);
    await answer(1, V("active")); assert.match(await text(), /won’t renew/); assert.doesNotMatch(await text(), /Renews on/);
    await p.evaluate(() => { gfPlan.show("plan"); }); await answer(4, V("ended")); assert.match(await text(), /has ended/, "a newer one does"); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test("Contact sales: a message longer than it may be is kept whole in its box, and the page says so", skip, async () => {
  const { b, p, errors, answer, text } = await open("plans", V("none")); try {
    await answer(1, V("none")); await p.click('[data-pl="side:business"]'); await p.click('[data-pl="sales"]'); await p.fill("#pl_message", "x".repeat(4001)); await p.click('[data-pl="send"]');
    await answer(2, { error: "What you need can be at most 4,000 characters. This is 4,001." }, 400); assert.match(await text(), /at most 4,000/); assert.equal((await p.inputValue("#pl_message")).length, 4001); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
