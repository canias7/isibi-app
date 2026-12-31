// THE TEST COPY'S PAYMENTS, SET UP BY THE DEPLOY (2026-12-29): with Stripe's TEST key in the GitHub secret CODER_TEST_STRIPE_SECRET_KEY, a
// "test" deploy (test.gofarther.dev) makes everything else at Stripe by itself: the plans, the team seats and the pack with their
// prices (from src/plan-config.mjs, so they are never different), and the address Stripe sends its news to. Nothing is copied by hand.
//
// ONLY A TEST KEY: a live key is refused before anything is asked of Stripe, so no real money can move here. What is there already is
// used again; a price that changed in plan-config.mjs gets a new one. The address people pay on is told to Stripe too: Apple Pay and Google Pay
// show in the form on our own payment page only at an address it knows. The news' signing secret is told only when its address is
// made, so each deploy makes the address anew and takes the old one of ours away.
//
// THE MAIN SITE'S TRIAL (2026-12-30): `node stripe-test-setup.mjs live` does the same for gofarther.dev, with the same test key, while CODER_PLAN_TRIAL
// is "on" in wrangler.jsonc. The two sites share the prices; each has its own address for the news.
// THE TRIAL OVER (2026-12-31): the same step then looks whether the payment account's own keys are all there, and stops the deploy when one is not:
// a key that is left out would keep the trial's at the Worker. It is told which kind each is, never the key.
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PLANS, TEAM, PLAN, EVERY, PRICE_NAMES, planTrial, priceFor, pricesOf, teamPriceNames } from "./src/plan-config.mjs";
import { stripe, all } from "./src/plan-stripe.mjs";
import { stripJsonc } from "./test-copy.mjs";

const NEWS = "/api/coder/plan/webhook";
export const NEWS_URL = "https://test.gofarther.dev" + NEWS, LIVE_NEWS_URL = "https://gofarther.dev" + NEWS;
export const MARK = "go-farther-test-copy";
/** Stripe's tax kind for "software as a service, personal use" (docs.stripe.com/payments/managed-payments/eligibility). */
const KIND = "txcd_10103000";
export const EVENTS = Object.freeze(["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "customer.subscription.paused", "customer.subscription.resumed",
  "subscription_schedule.created", "subscription_schedule.updated", "subscription_schedule.released", "subscription_schedule.canceled", "subscription_schedule.completed",
  "checkout.session.completed", "checkout.session.async_payment_succeeded", "invoice.paid", "invoice.payment_failed", "charge.refunded",
  "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed", "customer.updated"]); // (customer.updated: a card changed on Stripe's page, for Settings > Billing)

/** Everything sold: [{ id, name, prices: [{ name (as in STRIPE_PRICES), cents, every }] }]. */
export const sold = () => [
  ...PLANS.map((p) => ({ id: p.id, name: "Go Farther " + p.name, prices: EVERY.map((e) => ({ name: p.id + "_" + e, cents: priceFor(p.cents, e), every: e })) })),
  ...TEAM.seats.map((x) => ({ id: "team_" + x.id, name: "Go Farther Team, " + x.name + " seat", prices: EVERY.map((e) => ({ name: "team_" + x.id + "_" + e, cents: priceFor(x.cents, e), every: e })) })),
  { id: "pack", name: "Go Farther, more use", prices: [{ name: "pack", cents: PLAN.packCents, every: "" }] },
];

const right = (p, w) => p.active !== false && p.currency === "usd" && p.unit_amount === w.cents && p.tax_behavior === "exclusive" && (w.every ? !!p.recurring && p.recurring.interval === w.every && (p.recurring.interval_count || 1) === 1 : !p.recurring);

/** → { prices: STRIPE_PRICES in one line, secret: STRIPE_WEBHOOK_SECRET, made: how many prices were new, wallets: Stripe knows the address for Apple Pay and Google Pay } */
export async function setUp(key, { fetchFn = fetch, news: at = NEWS_URL } = {}) {
  if (!/^(sk|rk)_test_\w+$/.test(String(key || ""))) throw new Error("this is not a Stripe test key (it must begin with sk_test_): nothing was done");
  const env = { STRIPE_SECRET_KEY: key }, o = { fetchFn }, line = [];
  let made = 0;
  const products = await all(env, "/products", { active: true }, o), prices = await all(env, "/prices", { active: true }, o);
  for (const s of sold()) {
    const product = products.find((p) => p.metadata && p.metadata.made_by === MARK && p.metadata.sells === s.id)
      || await stripe(env, "POST", "/products", { name: s.name, tax_code: KIND, metadata: { made_by: MARK, sells: s.id } }, o);
    for (const w of s.prices) {
      const mine = prices.find((p) => p.lookup_key === "gf_" + w.name && (typeof p.product === "string" ? p.product : p.product && p.product.id) === product.id);
      let p = mine && right(mine, w) ? mine : null;
      if (!p) {
        p = await stripe(env, "POST", "/prices", { product: product.id, currency: "usd", unit_amount: w.cents, tax_behavior: "exclusive", lookup_key: "gf_" + w.name, transfer_lookup_key: true, ...(w.every ? { recurring: { interval: w.every } } : {}) }, o);
        made++;
      }
      line.push(w.name + "=" + p.id);
    }
  }
  const before = (await all(env, "/webhook_endpoints", {}, o)).filter((x) => x.url === at && x.metadata && x.metadata.made_by === MARK);
  const news = await stripe(env, "POST", "/webhook_endpoints", { url: at, enabled_events: Object.fromEntries(EVENTS.map((e, i) => [i, e])), api_version: "2026-04-22.dahlia", metadata: { made_by: MARK } }, o);
  if (!/^whsec_\w+$/.test(String(news.secret))) throw new Error("Stripe gave no signing secret");
  for (const x of before) await stripe(env, "DELETE", "/webhook_endpoints/" + x.id, null, o);
  // (Without it the page takes cards all the same, so a refusal here stops nothing.)
  let wallets = false;
  try {
    const name = new URL(at).hostname, known = (await all(env, "/payment_method_domains", { domain_name: name }, o)).find((x) => x.domain_name === name) || await stripe(env, "POST", "/payment_method_domains", { domain_name: name }, o);
    wallets = (known.enabled === false ? await stripe(env, "POST", "/payment_method_domains/" + known.id, { enabled: true }, o) : known).enabled !== false;
  } catch (e) { /* said by the caller */ }
  return { prices: line.join(","), secret: news.secret, made, wallets };
}

const varsOf = (text) => JSON.parse(stripJsonc(text)).vars || {}, on = (v) => String(v || "").trim().toLowerCase() === "on";
/** Is the main site's trial on, in these settings (wrangler.jsonc's text)? */
export const trialOn = (text) => planTrial(varsOf(text));
/** What the main site still needs, by the secrets' names, to sell for real with these settings; [] while the trial is on or plans are not. `key`, `news`: is the real one there ("true")? `prices`: STRIPE_PRICES. */
export function missingFor(text, { key, news, prices } = {}) {
  const v = varsOf(text), has = pricesOf({ STRIPE_PRICES: prices }), names = [...PRICE_NAMES, ...(on(v.CODER_TEAMS) ? teamPriceNames() : [])].filter((n) => !has[n]);
  if (planTrial(v) || !on(v.CODER_PLANS)) return [];
  return [...(key === "true" ? [] : ["STRIPE_SECRET_KEY (it must begin with sk_live_ or rk_live_)"]), ...(news === "true" ? [] : ["STRIPE_WEBHOOK_SECRET (it must begin with whsec_)"]), ...(names.length ? ["STRIPE_PRICES (without " + names.join(", ") + ")"] : [])];
}

// `node stripe-test-setup.mjs` (or `… live`): the key in STRIPE_SECRET_KEY; what was made goes to the deploy's next steps, never to the log.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const live = process.argv[2] === "live", text = live ? readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8") : "", E = process.env;
  if (live && !trialOn(text)) {
    const no = missingFor(text, { key: E.REAL_KEY, news: E.REAL_NEWS, prices: E.REAL_PRICES });
    if (no.length) { console.log("::error::The trial with fake money is over, but this is not in GitHub's secrets yet: " + no.join("; ") + ". Nothing was deployed: gofarther.dev is as it was."); process.exit(1); }
    console.log("The main site's trial with fake money is off: nothing to set up."); process.exit(0);
  }
  // (Said first: while the trial is on the real keys are never put in, also when the rest here doesn't work.)
  if (live) appendFileSync(E.GITHUB_ENV, "MADE_STRIPE_TRIAL=yes\n");
  try {
    const r = await setUp(process.env.STRIPE_SECRET_KEY, live ? { news: LIVE_NEWS_URL } : {});
    console.log("::add-mask::" + r.secret);
    appendFileSync(process.env.GITHUB_ENV, "MADE_STRIPE_WEBHOOK_SECRET=" + r.secret + "\nMADE_STRIPE_PRICES=" + r.prices + "\n");
    console.log("Stripe's test side is ready: " + r.prices.split(",").length + " prices (" + r.made + " new) and the address for its news.");
    if (!r.wallets) console.log("::warning::Stripe was not told the address for Apple Pay and Google Pay; cards work without it.");
  } catch (e) {
    // (On the main site a deploy is not held up by this: the keys it has stay, and still work.)
    console.log((live ? "::warning::" : "::error::") + "Setting up Stripe's test side: " + String((e && e.message) || e).slice(0, 200)); process.exit(live ? 0 : 1);
  }
}
