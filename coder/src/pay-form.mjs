// OUR OWN PAYMENT PAGE (2026-12-29): a plan is paid for at /plans/pay and a team at /team/new, on our own address and in our own look, with
// Stripe's form inside it (Checkout Sessions, `ui_mode: "form"`; docs.stripe.com/elements/embeddable-payment-form). The card is typed into
// Stripe's own frame: its number never touches this page or this server. The page itself is public/pay.js.
//
// `payForm` IS THE ONE PLACE THAT SAYS WHICH WAY SOMEBODY PAYS: here, or on Stripe's hosted page as before. On Stripe's page go: everybody
// while STRIPE_PUBLISHABLE_KEY is missing or is for the other mode than the secret key, and while Stripe is the seller of record
// (STRIPE_MANAGED: its pages say that only for the hosted page and the embedded page, not surely for the form: README.md, "Memberships");
// the desktop app always, because it opens the computer's browser, where nobody need be signed in; and packs.
import { stripe, managed } from "./plan-stripe.mjs";

const word = (env, k) => String((env && env[k]) || "").trim();
const mode = (key, kinds) => (new RegExp("^(?:" + kinds + ")_(test|live)_\\w+$").exec(key) || [])[1] || "";
/** The key the browser may have, when payment is on our own page; "" when it is on Stripe's. */
export function payForm(env) {
  const key = word(env, "STRIPE_PUBLISHABLE_KEY"), m = mode(key, "pk");
  return m && m === mode(word(env, "STRIPE_SECRET_KEY"), "sk|rk") && !managed(env) ? key : "";
}
/** Where a page to pay on ends: our own page's one address to come back to, or the hosted page's two. */
export const endsAt = (form, done, back) => (form ? { ui_mode: "form", return_url: done } : { success_url: done, cancel_url: back });
/** What our page needs to show Stripe's form. (`lasts`: how long it can be paid on, from now; the clock of the person's computer may be wrong.) */
export function formOf(env, s, until, now = Date.now()) {
  if (!/^cs_\w+$/.test(String(s.id)) || !s.client_secret) throw new Error("stripe: no form");
  return { id: s.id, secret: s.client_secret, key: payForm(env), until, lasts: Math.max(0, until - now) };
}
/** An open page's lines made these, all of them at once. → false: it can't be paid on any more (paid, run out, or closed). */
export const reline = (env, session, lines, o) => stripe(env, "POST", "/checkout/sessions/" + session, { line_items: Object.fromEntries(lines.map((l, i) => [i, l])) }, o).then(() => true, (e) => { if (e.status === 400 || e.status === 404) return false; throw e; });

// THE PAGE'S SAFETY HEADERS let Stripe's script and frames in at these two addresses only, and only when somebody can pay there. (Its script
// is loaded from js.stripe.com alone, as Stripe asks; hooks.stripe.com is a bank's own check of the person.)
export const PAY_PATHS = Object.freeze(["/plans/pay", "/team/new"]);
const JS = "https://js.stripe.com https://*.js.stripe.com";
export const paysHere = (request, env) => PAY_PATHS.includes(new URL(request.url).pathname.replace(/\/+$/, "")) && !/GoFarther(App|Desktop)\//.test(String(request.headers.get("user-agent") || "")) && !!payForm(env);
export const payCsp = (csp) => csp.replace("script-src 'self'", "script-src 'self' " + JS).replace("connect-src 'self'", "connect-src 'self' https://api.stripe.com") + "; frame-src 'self' " + JS + " https://hooks.stripe.com";
