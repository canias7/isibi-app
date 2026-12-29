// SIGN IN WITH APPLE, GOOGLE OR GITHUB (owner, 2026-12-11: the new sign-in card). Like the email code, it goes through
// this Worker only, so the session it gives gets the Worker's proof (coder-auth.mjs) and nothing else does.
//
//   GET  /api/auth/providers                       which of apple, google, github are switched on in Supabase
//   GET  /api/auth/oauth/start?provider=&h=&from=  to Supabase's /authorize, with PKCE (the verifier stays here)
//   GET  /api/auth/oauth/callback?s=&code=         Supabase sends the browser back: the code + verifier → a session
//   POST /api/auth/oauth/claim { id, k }           the page takes the session, once, with its own secret
//
// THE CHECKS:
// - PKCE: the code_verifier never leaves the Worker; Supabase's code alone is worth nothing.
// - state: each start has a random flow id (in redirect_to), kept 10 minutes in the bucket and used once.
// - the page's secret k: the page makes it and sends only its SHA-256 (h) to start. The session is handed out only to
//   whoever shows k, and the one-time id of the finished sign-in is only sent to the browser (or, in the desktop app,
//   through gofarther:// to the app on the same computer) that finished it. So a start link sent to someone else gets
//   its sender nothing, and nobody can be signed in to someone else's account.
// Who may use Coder (CODER_USERS) is checked on every Coder call, as for the email code.
import { FONT, FONT_FACE } from "./page-font.mjs";
import { proofFor, sessionIdOf } from "./coder-auth.mjs";
import { accountDeleted, DELETED_WORDS, accountBlocked, BLOCKED_WORDS } from "./coder-account-scope.mjs";
import { sessionOf } from "./coder-signin.mjs";

export const PROVIDERS = ["apple", "google", "github"];
export const PROVIDER_NAMES = { apple: "Apple", google: "Google", github: "GitHub" };
export const FLOW_MS = 10 * 60 * 1000;
export const DONE_MS = 3 * 60 * 1000;
export const DESKTOP_SCHEME = "gofarther";
const ID = /^[A-Za-z0-9_-]{43}$/;

const enc = new TextEncoder();
const b64url = (bytes) => { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const randomId = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (text) => b64url(await crypto.subtle.digest("SHA-256", enc.encode(String(text))));
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const go = (to) => new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** A small page in the computer's browser (desktop sign-in), in the card's look. */
export function notePage(title, text, link) {
  const body = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Go Farther</title><link rel="icon" href="/icons/icon-192.png"><style>${FONT_FACE}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f7f7;font:15px ${FONT};color:#1a1a1a}.c{max-width:340px;background:#fff;border:1px solid #ededed;border-radius:16px;padding:28px;margin:16px}h1{font-size:20px;margin:0 0 8px}p{color:#727272;line-height:1.5;margin:0 0 14px}a{display:inline-block;background:#1a1a1a;color:#fff;border-radius:99px;padding:10px 18px;text-decoration:none;font-weight:600}</style></head><body><div class="c"><h1>${esc(title)}</h1><p>${esc(text)}</p>${link ? `<a href="${esc(link)}">Open Go Farther</a>` : ""}</div></body></html>`;
  return new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; form-action 'none'; frame-ancestors 'none'", "referrer-policy": "no-referrer" } });
}

/** Which providers Supabase has switched on: { apple, google, github } (all false when it can't be asked). */
export async function providersOn(env, fetchFn = fetch) {
  const out = { apple: false, google: false, github: false };
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return out;
  try {
    const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/settings", { headers: { apikey: env.SUPABASE_ANON_KEY }, signal: AbortSignal.timeout(8000) });
    const d = r.ok ? await r.json() : {};
    for (const p of PROVIDERS) out[p] = !!(d && d.external && d.external[p] === true);
  } catch { /* off */ }
  return out;
}

export const isOAuthPath = (p) => p === "/api/auth/providers" || /^\/api\/auth\/oauth\/(start|callback|claim)$/.test(p);

export async function handleOAuth(request, env, { fetchFn = fetch, now = Date.now() } = {}) {
  const url = new URL(request.url);
  const bucket = env.CODER_BUCKET;
  const what = url.pathname.replace(/^\/api\/auth\//, "");
  if (what === "providers") {
    if (request.method !== "GET") return json({ error: "method" }, 405);
    return json({ providers: await providersOn(env, fetchFn) });
  }
  const ready = !!(env.SUPABASE_URL && env.SUPABASE_ANON_KEY && bucket);
  if (what === "oauth/start") {
    if (request.method !== "GET") return json({ error: "method" }, 405);
    const provider = url.searchParams.get("provider") || "";
    const h = url.searchParams.get("h") || "";
    const desktop = url.searchParams.get("from") === "desktop";
    const back = (code) => desktop ? notePage("Sign-in didn't start", code === "off" ? (PROVIDER_NAMES[provider] || "This") + " sign-in isn't set up yet. Go back to the app and use email for now." : "Go back to the app and try again.") : go("/#gf_oauth_" + (code === "off" ? "off=" + encodeURIComponent(provider) : "error=1"));
    if (!PROVIDERS.includes(provider) || !ID.test(h)) return back("bad");
    if (!ready) return back("bad");
    if (!(await providersOn(env, fetchFn))[provider]) return back("off");
    const state = randomId();
    const verifier = randomId() + randomId();
    await bucket.put("coder/oauth/flow/" + state + ".json", JSON.stringify({ h, provider, desktop, verifier, x: now + FLOW_MS }), { httpMetadata: { contentType: "application/json" } });
    const redirectTo = url.origin + "/api/auth/oauth/callback?s=" + state;
    const q = new URLSearchParams({ provider, redirect_to: redirectTo, code_challenge: await sha256(verifier), code_challenge_method: "s256" });
    return go(env.SUPABASE_URL + "/auth/v1/authorize?" + q.toString());
  }
  if (what === "oauth/callback") {
    if (request.method !== "GET") return json({ error: "method" }, 405);
    const state = url.searchParams.get("s") || "";
    const code = url.searchParams.get("code") || "";
    let flow = null;
    if (ready && ID.test(state)) {
      const key = "coder/oauth/flow/" + state + ".json";
      const o = await bucket.get(key);
      if (o) { try { flow = JSON.parse(await o.text()); } catch { flow = null; } await bucket.delete(key); if (flow && flow.sso) flow = null; } // used once
    }
    const fail = (desk) => desk ? notePage("Sign-in didn't finish", "Go back to the app and try again.") : go("/#gf_oauth_error=1");
    if (!flow || !(now < flow.x) || !code || code.length > 512) return fail(flow && flow.desktop);
    let s = null;
    try {
      const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/token?grant_type=pkce", { method: "POST", headers: { "content-type": "application/json", apikey: env.SUPABASE_ANON_KEY }, body: JSON.stringify({ auth_code: code, code_verifier: flow.verifier }), signal: AbortSignal.timeout(15000) });
      s = r.ok ? sessionOf(await r.json()) : null;
    } catch { s = null; }
    // (An account deleted from the app can't sign in again, with Google or GitHub either. 2026-12-19.)
    if (s && (await accountDeleted(env, s.user.id))) return flow.desktop ? notePage(DELETED_WORDS, "It can't be signed in to again.") : go("/#gf_oauth_error=1");
    // (Nor a blocked one, 2026-12-29. Storage that can't be read: not finished.)
    const blocked = s ? await accountBlocked(env, s.user.id).catch(() => null) : false;
    if (blocked) return flow.desktop ? notePage("This account is blocked", BLOCKED_WORDS.slice(BLOCKED_WORDS.indexOf(". ") + 2)) : go("/#gf_oauth_error=blocked");
    if (blocked === null) return fail(flow.desktop);
    const proof = s ? await proofFor(env, sessionIdOf(s.access_token)) : "";
    if (!s || !proof) return fail(flow.desktop);
    const id = randomId();
    await bucket.put("coder/oauth/done/" + id + ".json", JSON.stringify({ h: flow.h, session: s, proof, x: now + DONE_MS }), { httpMetadata: { contentType: "application/json" } });
    if (flow.desktop) {
      const link = DESKTOP_SCHEME + "://signin?id=" + id;
      const res = notePage("Signed in", "Go back to the Go Farther app. If it didn't open, press the button.", link);
      return new Response(res.body, { status: 302, headers: { ...Object.fromEntries(res.headers), location: link } });
    }
    return go("/#gf_oauth=" + id);
  }
  if (what === "oauth/claim") {
    if (request.method !== "POST") return json({ error: "method" }, 405);
    let body = {};
    try { body = (await request.json()) || {}; } catch { body = {}; }
    const id = typeof body.id === "string" ? body.id : "";
    const k = typeof body.k === "string" ? body.k : "";
    if (!ready || !ID.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(k)) return json({ error: "Sign-in didn't finish. Try again." }, 400);
    const key = "coder/oauth/done/" + id + ".json";
    const o = await bucket.get(key);
    let d = null;
    if (o) { try { d = JSON.parse(await o.text()); } catch { d = null; } }
    if (!d || !(now < d.x)) { if (o) await bucket.delete(key); return json({ error: "Sign-in didn't finish. Try again." }, 401); }
    if (d.h !== (await sha256(k))) return json({ error: "Sign-in didn't finish. Try again." }, 401);
    await bucket.delete(key); // once
    if (await accountBlocked(env, d.session && d.session.user && d.session.user.id)) return json({ error: BLOCKED_WORDS, blocked: true }, 403);
    return json({ ok: true, session: d.session, proof: d.proof, ...(d.team ? { team: d.team, place: d.place } : {}) });
  }
  return json({ error: "not found" }, 404);
}
