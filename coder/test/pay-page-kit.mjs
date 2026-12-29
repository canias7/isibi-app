// The stand-in for Stripe in the browser, for the payment page's tests: its script, and the pretend Stripe (`S`) answering it. The page gets the
// real safety headers (src/coder-page.mjs), so the tests also show that they let the form in where it is used, and only there.
import { readFileSync } from "node:fs";
import { servePage } from "../src/coder-page.mjs";

const JS = readFileSync(new URL("./pay-js-stripe-fake.js", import.meta.url), "utf8"), usd = (c) => ({ amount: "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }), minorUnitsAmount: c });
/** The headers the Worker would send with the page at this address. */
export async function headersOf(env, url, ua) {
  const res = await servePage(new Request(url, { headers: { "user-agent": ua } }), { ...env, ASSETS: { fetch: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) } });
  return { "content-security-policy": res.headers.get("content-security-policy") };
}
/** `cents(price id)`; `o.tax`: automatic tax is on (10%, once there is a ZIP); `o.gone`: the script can't be loaded. → `o.asked`: what the script asked. */
export async function stripeInBrowser(ctx, S, cents, o = {}) {
  o.asked = [];
  await ctx.route("https://js.stripe.com/**", (r) => (o.gone ? r.abort() : r.fulfill({ contentType: "text/javascript", body: r.request().url() === "https://js.stripe.com/dahlia/stripe.js" ? JS : "" })));
  await ctx.route("https://api.stripe.com/pretend/**", async (r) => {
    const what = new URL(r.request().url()).pathname.split("/").at(-1), b = JSON.parse(r.request().postData()), s = S.sessions.find((x) => x.client_secret === b.secret), out = (d) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(d) });
    o.asked.push(what); if (!s) return out({ error: true });
    if (what === "address") { s.zip = b.zip; return out({}); }
    if (what === "confirm") { if (/0002$/.test(b.card)) return out({ error: "Your card was declined." }); const ok = S.pay(s.id); return out(ok ? { to: s.asked.return_url } : { error: "This page has expired." }); }
    const items = Object.values(s.asked.line_items).map((l) => ({ price: l.price, quantity: Number(l.quantity), subtotal: usd(cents(l.price) * Number(l.quantity)) })), sub = items.reduce((a, i) => a + i.subtotal.minorUnitsAmount, 0), known = !o.tax || !!s.zip, tax = o.tax && known ? Math.round(sub / 10) : 0;
    return out({ id: s.id, status: { type: s.status }, lineItems: items, tax: { status: known ? "ready" : "requires_billing_address", automaticTax: { enabled: !!o.tax } }, total: { subtotal: usd(sub), taxExclusive: usd(tax), taxInclusive: usd(0), discount: usd(0), total: usd(sub + tax) } });
  });
}
