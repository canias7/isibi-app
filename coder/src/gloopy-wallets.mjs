// THE OWNER'S PAYMENT ACCOUNTS (2026-12-25): Link (by Stripe) and Shop Pay, each used the way its company offers it to agents:
//   the person connects it once, on its own page; for each order Mate asks it for a one-time card; the person approves that very order
//   (shop, items, total) on its page; the card then goes from here into the shop's payment form, as one from the Vault does. Mate, the
//   chat and the logs never have its number, and without the person's approval there is no card.
//   Link      https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/oauth   LINK_CLIENT_ID, LINK_CLIENT_SECRET, LINK_PUBLISHABLE_KEY
//   Shop Pay  https://shop.dev/docs/sign-in and /docs/spend-requests                    SHOP_PAY_CLIENT_ID, SHOP_PAY_CLIENT_SECRET
// Each is off until its keys are set, and says so. (1Password fills logins only, never cards, and is a closed preview: not here.)
import { getJson, updateJson } from "./coder-store.mjs";
import { bucketBlocked } from "./coder-account-scope.mjs";
import { seal, unseal, newNonce } from "./coder-github.mjs";
import { APP_NONCE, isAppNonce } from "./coder-appback.mjs";
import { shopCall } from "./gloopy-search.mjs";
import { cardAllowed } from "./gloopy-purchases.mjs";
import { moneyText, sameShop } from "../container/gloopy-shop.mjs";

export const WALLETS = Object.freeze({
  link: { name: "Link", by: "by Stripe", where: "People in the United States and Canada", keys: ["LINK_CLIENT_ID", "LINK_CLIENT_SECRET", "LINK_PUBLISHABLE_KEY"], authorize: "https://login.link.com/auth", token: "https://login.link.com/auth/token", revoke: "https://login.link.com/auth/revoke", scope: "payment_methods.agentic userinfo:read" },
  shop: { name: "Shop Pay", by: "by Shopify", where: "For shops that don’t check out through Shopify", keys: ["SHOP_PAY_CLIENT_ID", "SHOP_PAY_CLIENT_SECRET"], authorize: "https://accounts.shop.app/oauth/authorize", token: "https://accounts.shop.app/oauth/token", revoke: "https://accounts.shop.app/oauth/revoke", scope: "openid personal_agent", resource: "https://mcp.shop.com" },
});
export const WALLET_COOKIE = "gf_wal", LINK_API = "https://api.link.com/spend_requests";
const KEY = (uid) => "coder/" + uid + "/gloopy/wallets.json", STATE_MS = 15 * 60e3;
export const walletReady = (env, id) => !!(WALLETS[id] && env && WALLETS[id].keys.every((k) => env[k]));
const line = (t, n) => String(t == null ? "" : t).replace(/[\p{Cf}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, n);
const b64u = (b) => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const redirectOf = (env) => String(env.CODER_PUBLIC_URL || "https://coder.gofarther.dev").replace(/\/+$/, "") + "/api/coder/gloopy-pay/callback";
const creds = (env, id) => (id === "link" ? { client_id: env.LINK_CLIENT_ID, client_secret: env.LINK_CLIENT_SECRET } : { client_id: env.SHOP_PAY_CLIENT_ID, client_secret: env.SHOP_PAY_CLIENT_SECRET });
const post = (env, id, url, form, fetchFn) => fetchFn(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", ...(id === "link" ? { authorization: "Bearer " + env.LINK_PUBLISHABLE_KEY } : {}) }, body: new URLSearchParams({ ...creds(env, id), ...form }).toString() });

/** What the page and Mate are told: { id, name, by, where, ready (its keys are set), connected, at }. */
export async function walletList(env, bucket, uid) {
  const d = (await getJson(bucket, KEY(uid), null)) || {};
  return Object.entries(WALLETS).map(([id, w]) => ({ id, name: w.name, by: w.by, where: w.where, ready: walletReady(env, id), connected: walletReady(env, id) && !!(d[id] && d[id].box), ...(d[id] && d[id].at ? { at: d[id].at } : {}) }));
}
/** Where the person connects it, and the value this browser keeps until it is back. */
export async function walletStart(env, uid, id, now = Date.now(), { app = false } = {}) {
  if (!walletReady(env, id)) return { error: (WALLETS[id] ? WALLETS[id].name : "That") + " isn’t set up yet." };
  const w = WALLETS[id], nonce = (app ? APP_NONCE : "") + newNonce(), verifier = b64u(crypto.getRandomValues(new Uint8Array(48)));
  const state = b64u(new TextEncoder().encode(JSON.stringify(await seal(env, { for: "wallet", uid, id, nonce, verifier, until: now + STATE_MS }))));
  const q = new URLSearchParams({ client_id: creds(env, id).client_id, redirect_uri: redirectOf(env), response_type: "code", scope: w.scope, state, code_challenge: b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))), code_challenge_method: "S256", ...(id === "link" ? { key: env.LINK_PUBLISHABLE_KEY } : {}), ...(w.resource ? { resource: w.resource } : {}) });
  return { url: w.authorize + "?" + q.toString().replace(/\+/g, "%20"), nonce };
}
/** What a return's sealed value says ({ uid, id, nonce, … }), or null. */
async function stateSaid(env, raw) {
  try { return await unseal(env, JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(raw || "").replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))))); } catch { return null; }
}
/** Started in the phone app (its browser sheet has none of the app's cookies): the return goes to the app, whose page finishes it signed in. */
export async function walletFromApp(env, raw) { const s = await stateSaid(env, raw); return !!(s && s.for === "wallet" && isAppNonce(s.nonce)); }
/** … finished there, only for the account that started it. → the wallet's id, or "" */
export async function walletFinish(env, bucket, uid, { code, state } = {}, o = {}) {
  const s = await stateSaid(env, state); if (!s || !isAppNonce(s.nonce) || !uid || s.uid !== uid) return "";
  return walletBack(env, bucket, new URL("https://app.invalid/?" + new URLSearchParams({ code: String(code || ""), state: String(state || "") })), s.nonce, o);
}
/** Its return (a plain visit): only in the browser that started it, once the wallet gives its keys. → the wallet's id, or "" */
export async function walletBack(env, bucket, url, cookie, { fetchFn = fetch, now = Date.now(), shut = async () => null } = {}) {
  try {
    const raw = String(url.searchParams.get("state") || ""), s = await unseal(env, JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))))), code = String(url.searchParams.get("code") || "");
    if (s.for !== "wallet" || !walletReady(env, s.id) || !(s.until > now) || !code || !cookie || s.nonce !== cookie || (await bucketBlocked(bucket, s.uid)) || (await shut(s.uid))) return "";
    const r = await post(env, s.id, WALLETS[s.id].token, { grant_type: "authorization_code", code, redirect_uri: redirectOf(env), code_verifier: s.verifier }, fetchFn), t = r.ok ? await r.json() : null;
    if (!t || !t.access_token || (s.id === "link" && typeof t.scope === "string" && !t.scope.includes("payment_methods.agentic"))) return "";
    const box = await seal(env, tokens(t, now));
    await updateJson(bucket, KEY(s.uid), (d) => ({ ...(d || {}), [s.id]: { box, at: now } }), { tries: 8 });
    return s.id;
  } catch { return ""; }
}
const tokens = (t, now, was = {}) => ({ access: String(t.access_token), refresh: String(t.refresh_token || was.refresh || ""), until: now + Math.max(60, Number(t.expires_in) || 3600) * 1000 });
/** The access key, renewed when it is about to end (the new one kept before it is used: the old one stops working at once), or "". */
async function tokenOf(env, bucket, uid, id, { fetchFn, now }) {
  const d = (await getJson(bucket, KEY(uid), null)) || {}, box = d[id] && d[id].box;
  if (!box || !walletReady(env, id)) return "";
  const t = await unseal(env, box);
  if (t.until - now > 120e3) return t.access;
  if (!t.refresh) return "";
  const r = await post(env, id, WALLETS[id].token, { grant_type: "refresh_token", refresh_token: t.refresh }, fetchFn), n = r.ok ? await r.json().catch(() => null) : null;
  if (n && n.access_token) { const next = tokens(n, now, t), sealed = await seal(env, next); await updateJson(bucket, KEY(uid), (x) => (x && x[id] ? { ...x, [id]: { ...x[id], box: sealed } } : undefined), { tries: 8 }); return next.access; }
  // (Two jobs at once: the other one may have renewed it a moment ago.)
  const again = ((await getJson(bucket, KEY(uid), null)) || {})[id];
  if (again && again.box && again.box.ct !== box.ct) return (await unseal(env, again.box)).access;
  if (r.status === 400 || r.status === 401) await updateJson(bucket, KEY(uid), (x) => { const { [id]: _gone, ...rest } = x || {}; return rest; });
  return "";
}
export async function walletForget(env, bucket, uid, id, { fetchFn = fetch } = {}) {
  const d = (await getJson(bucket, KEY(uid), null)) || {};
  if (!WALLETS[id] || !d[id]) return false;
  try { const t = await unseal(env, d[id].box); if (walletReady(env, id) && t.refresh) await post(env, id, WALLETS[id].revoke, { token: t.refresh, token_type_hint: "refresh_token" }, fetchFn); } catch { /* it is forgotten here all the same */ }
  await updateJson(bucket, KEY(uid), (x) => { const { [id]: _gone, ...rest } = x || {}; return rest; }, { tries: 8 });
  return true;
}

/** Why the order is made, in the words its page shows the person (Link asks for at least 100 characters, Shop for 100 to 500). */
const about = (o) => ("Buying " + line(o.what, 160) + " from " + o.site + " for " + moneyText(o.total) + ", which you asked Mate, your assistant in Go Farther, to order for you. The card made for this works for this purchase only.").replace(/https?:\S+/g, "").slice(0, 480);
const itemsFor = (o) => (o.items && o.items.length ? o.items : [{ name: o.what }]);
const link = async (token, path, { method = "GET", body, fetchFn }) => { const r = await fetchFn(LINK_API + path, { method, redirect: "error", signal: AbortSignal.timeout(20_000), headers: { authorization: "Bearer " + token, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), d = await r.json().catch(() => null); if (!r.ok || !d) throw new Error(line((d && d.error && d.error.message) || "it answered " + r.status, 200)); return d; };
const https = (u, host) => { try { const x = new URL(u); return x.protocol === "https:" && host.test(x.hostname) ? x.href : ""; } catch { return ""; } };
/** Asks the wallet to have the person approve an order, or how that stands → { url, name } (theirs to approve) | { ready } | { error }. */
export async function walletAsk(env, bucket, uid, id, orderId, { fetchFn = fetch, now = Date.now() } = {}) {
  const w = WALLETS[id];
  if (!w) return { error: "there is no such payment account" };
  if (!walletReady(env, id)) return { error: w.name + " isn't set up in Go Farther yet" };
  const ok = await cardAllowed(bucket, uid, orderId, "", { now, fetchFn, any: true });
  if (ok.error) return ok;
  const o = ok.order, mark = id + "|" + o.total.amount + o.total.currency, token = await tokenOf(env, bucket, uid, id, { fetchFn, now }).catch(() => "");
  if (!token) return { error: w.name + " isn't connected: the owner connects it in the Vault, Cards" };
  try {
    // (The one asked for already, for this very order and total: never a second one.)
    const all = (await getJson(bucket, KEY(uid), null)) || {}, had = all.asked && all.asked[o.id];
    if (had && had.mark === mark) {
      const s = await stateOf(id, token, had.ref, fetchFn);
      if (s === "approved") return { ready: true, name: w.name };
      if (s === "waiting") return { url: had.url, name: w.name };
      if (!had.over) { await keep(bucket, uid, o.id, { ...had, over: true }); return { error: w.name + ": the owner didn't approve this order (" + s + "). Don't ask for it again unless they want to" }; }
    }
    let ref = "", url = "";
    // (Its key is the order and its total: a request sent twice makes one.)
    if (id === "link") { const r = await link(token, "", { method: "POST", fetchFn, body: { idempotency_key: "mate-" + o.id + "-" + o.at, credential_type: "card", amount: o.total.amount, currency: o.total.currency.toLowerCase(), merchant_name: o.shop || o.site, merchant_url: "https://" + o.site, context: about(o), line_items: itemsFor(o).map((i) => ({ name: i.name, quantity: i.quantity || 1 })), totals: [{ type: "total", display_text: "Total", amount: o.total.amount }], request_approval: true } }); ref = String(r.id || ""); url = https(r.approval_url, /(?:^|\.)link\.com$/); }
    else { const r = await shopCall("create_spend_request", { spend_request: { business: { name: o.shop || o.site, url: "https://" + o.site }, currency: o.total.currency, line_items: itemsFor(o).map((i) => ({ item: { title: i.name }, quantity: i.quantity || 1 })), totals: [{ type: "total", amount: o.total.amount }], approval_limit: o.total.amount, context: { intent: about(o) } }, meta: { "idempotency-key": crypto.randomUUID() } }, { token, fetchFn }); ref = String(r.id || ""); url = https(r.continue_url, /(?:^|\.)(?:shop\.app|shop\.com)$/); }
    if (!ref || !url) return { error: w.name + " gave no page to approve this on" };
    await keep(bucket, uid, o.id, { mark, ref, url, id, at: now });
    return { url, name: w.name };
  } catch (e) { return { error: w.name + " couldn't be used (" + line(e && e.message, 160) + ")" }; }
}
const keep = (bucket, uid, orderId, x) => updateJson(bucket, KEY(uid), (d) => ({ ...(d || {}), asked: Object.fromEntries([...Object.entries((d && d.asked) || {}).filter(([k]) => k !== orderId), [orderId, x]].slice(-30)) }), { tries: 8 });
async function stateOf(id, token, ref, fetchFn) {
  const s = id === "link" ? (await link(token, "/" + encodeURIComponent(ref), { fetchFn })).status : (await shopCall("get_spend_request", { id: ref }, { token, fetchFn })).status;
  return ["approved", "consumed"].includes(s) ? "approved" : ["created", "pending_approval", "requires_action", "pending"].includes(s) ? "waiting" : line(s, 40) || "unknown";
}
/** THE ONE-TIME CARD, for Mate's computer to type in and for nothing else: only for an approved order that is ready, at that shop. */
export async function walletCard(env, bucket, uid, id, orderId, site, { fetchFn = fetch, now = Date.now() } = {}) {
  const w = WALLETS[id], ok = await cardAllowed(bucket, uid, orderId, site, { now, fetchFn });
  if (!w || ok.error) return { error: ok.error || "there is no such payment account" };
  const token = await tokenOf(env, bucket, uid, id, { fetchFn, now }).catch(() => ""), had = ((((await getJson(bucket, KEY(uid), null)) || {}).asked) || {})[orderId];
  if (!token || !had || had.id !== id || had.mark !== id + "|" + ok.order.total.amount + ok.order.total.currency || !sameShop(ok.order.site, site)) return { error: "the owner hasn't approved this order in " + w.name };
  try {
    if ((await stateOf(id, token, had.ref, fetchFn)) !== "approved") return { error: "the owner hasn't approved this order in " + w.name };
    const r = id === "link" ? await link(token, "/" + encodeURIComponent(had.ref) + "?include=card", { fetchFn }) : await shopCall("get_spend_request", { id: had.ref, include: "card" }, { token, fetchFn });
    const c = r.card || {}, k = c.credential || c, a = c.billing_address || {}, number = String(k.number || "").replace(/\D/g, "");
    if (number.length < 12) return { error: w.name + " gave no card" };
    return { ok: true, id: "", label: w.name + " (one-time card ending " + number.slice(-4) + ")", number, month: Number(k.exp_month || k.expiry_month) || 0, year: Number(k.exp_year || k.expiry_year) || 0, cvc: String(k.cvc || k.verification_value || k.cvv || ""), name: line(a.name || k.name || [a.first_name, a.last_name].filter(Boolean).join(" "), 100), postal: line(a.postal_code || a.zip, 12) };
  } catch (e) { return { error: w.name + " gave no card (" + line(e && e.message, 120) + ")" }; }
}
