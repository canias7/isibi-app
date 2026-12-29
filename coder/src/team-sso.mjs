// SIGNING IN THROUGH A COMPANY (2026-12-25). Supabase Auth speaks SAML with the company; this Worker decides who that lets in, and where.
//
//   the page or app     POST /api/auth/sso/start { email, h, from }     → { url }: the company's own page
//                       POST /api/coder/team/<id>/security/go           the same for somebody signed in, or to try it out
//   the company         → Supabase (it checks the signed answer) → GET /api/auth/sso/callback?s=&code=
//   here                the code and our verifier → a session; WHO it is is read again from Supabase, never from the address; the team
//                       is asked (team-secure.mjs ssoIn); only then does the session get the Worker's proof
//   the page or app     POST /api/auth/oauth/claim { id, k }, exactly as after Google's or GitHub's (coder-oauth.mjs)
//
// A company account opens its team and nothing else. It is never joined to the email account with the same address: that one's Personal
// place is reached with a code sent to the email, as before. Somebody signed in with their email account gets the company's pass for the
// session they already have, and the company's own session is ended at once.
//
// A company session comes with its team's place ({ id, uid }), so the page and the apps are in the team from the start, as after going
// there by the switch (auth.js, desktop/account.js). Anywhere else such a session is refused by the server ("personal", coder-auth.mjs).
//
// The key that manages company sign-ins (SUPABASE_SERVICE_KEY) is used in admin() alone; no answer or log line carries it or Supabase's words.
import { proofFor, sessionIdOf, companyOf, takeCount } from "./coder-auth.mjs";
import { DESKTOP_SCHEME, FLOW_MS, DONE_MS, notePage, sha256 } from "./coder-oauth.mjs";
import { sessionOf } from "./coder-signin.mjs";
import { accountDeleted, accountBlocked, BLOCKED_WORDS } from "./coder-account-scope.mjs";
import { cleanEmail } from "./coder-email.mjs";
import { openToEmail } from "./coder-open.mjs";
import { teamsOn, teamsSold } from "./team-config.mjs";
import { newPlace, sidHash, PlaceStop } from "./team-place.mjs";
import { paySeats, pushSeats, settleSeats } from "./team-stripe.mjs";
import { shutKey } from "./team-shared.mjs";
import { cleanDomain, teamOfDomain } from "./team-domains.mjs";
import { team } from "./team-ledger.mjs";
import { arrived, mayGo, ONE_BUSY, ONE_TEAM } from "./team-one.mjs";

const ID = /^[A-Za-z0-9_-]{43}$/, PROVIDER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const JSON_TYPE = { httpMetadata: { contentType: "application/json" } };
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const go = (to) => new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
const randomId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const readJson = async (bucket, key) => { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } };

export const START_TRIES = 300;
/** Everything a company sign-in needs on our side is there. */
export const ssoReady = (env) => teamsOn(env) && !!(env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_KEY);
/** What a company's side asks for: our name, and where its answers go. */
export const ourSide = (env) => ({ entity: env.SUPABASE_URL + "/auth/v1/sso/saml/metadata", acs: env.SUPABASE_URL + "/auth/v1/sso/saml/acs" });

/** The words for why somebody could not come in. */
export const SSO_WORDS = {
  domain: "Your company signed you in with an address outside the domains your team has proved. Ask your team’s admin.",
  other: "This company account is not the one your team knows you by. Ask your team’s admin to let the new one in.",
  removed: "You are not in this team any more. Ask your team’s admin to invite you again.",
  invite: "You are not in this team yet. Ask your team’s admin to invite you.",
  blocked: BLOCKED_WORDS,
  one: ONE_TEAM,
  busy: ONE_BUSY,
  seat: "Your team has no free place, and one could not be added. Ask your team’s admin.",
  full: "Your team is full. Ask your team’s admin.",
  unpaid: "Your team is read only until its admin pays, so nobody new can join just now.",
  ssooff: "Company sign-in is switched off for this team. Use an email code instead.",
  gone: "Company sign-in is switched off for this team. Use an email code instead.",
  refused: "Your company’s sign-in did not let you in. Try again, or ask your team’s admin.",
  failed: "Sign-in didn’t finish. Try again.",
  test: "The test didn’t finish. Check the values on your company’s side, then try again.",
  testdomain: "It works, but the address it sent is outside the domains your team has proved. Check which email your company’s side sends.",
  testold: "The set-up changed while you were testing. Test it again.",
};
const wordOf = (w) => (Object.hasOwn(SSO_WORDS, w) ? w : "failed");

/** One call to Supabase as its manager. { ok, status, d, code }. */
export async function admin(env, method, path, body, { fetchFn = fetch } = {}) {
  const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/admin/" + path, { method, headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: "Bearer " + env.SUPABASE_SERVICE_KEY, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
  let d = null; try { d = await r.json(); } catch { d = null; }
  return { ok: r.ok, status: r.status, d, code: String((d && (d.error_code || d.code)) || "") };
}
const asPerson = (env, token, method, path, fetchFn) => fetchFn(env.SUPABASE_URL + "/auth/v1/" + path, { method, headers: { apikey: env.SUPABASE_ANON_KEY, authorization: "Bearer " + token }, signal: AbortSignal.timeout(15000) });
const endSession = (env, token, fetchFn) => asPerson(env, token, "POST", "logout?scope=local", fetchFn).catch(() => null);

// Which team a company sign-in belongs to: written when it is made, never changed.
const ownerKey = (provider) => "coder/team-sso/" + provider + ".json";
export const keepProvider = (env, provider, id) => env.CODER_BUCKET.put(ownerKey(provider), JSON.stringify({ team: id }), JSON_TYPE);
export const forgetProvider = (env, provider) => env.CODER_BUCKET.delete(ownerKey(provider));
export async function teamOfProvider(env, provider) { const d = PROVIDER.test(provider) ? await readJson(env.CODER_BUCKET, ownerKey(provider)) : null; return (d && d.team) || ""; }

/**
 * SOMEBODY SIGNED IN THROUGH A COMPANY, AT THE TEAMS' OWN ADDRESSES (worker.js): their one team and nothing else. No other team's invite
 * can be used with the address a company gave them, no team made, and the address they are known by is the one in the team's record.
 */
export async function companyUser(env, user, pathname) {
  const id = teamsOn(env) ? await teamOfProvider(env, user.how.sso) : "", at = pathname.split("/")[4] || "";
  const m = id ? await team(env, id, "sec.mine", { uid: user.id }) : null;
  if (!m || !m.ok) throw new PlaceStop("gone");
  if (at && at !== id) throw new PlaceStop("personal");
  const out = { id: user.id, email: m.email }; Object.defineProperty(out, "how", { value: user.how });
  return out;
}

/** The team a typed address goes to through its company, or null. */
export async function companyDoor(env, email) {
  if (!ssoReady(env)) return null;
  const name = cleanDomain(String(email || "").split("@")[1]), id = name ? await teamOfDomain(env, name) : "";
  if (!id) return null;
  const d = await team(env, id, "sso.door", { domain: name });
  return d.ok ? { team: id, domain: name, ...d } : null;
}
/** The address that starts it at the company, or "". `flow`: what the callback needs to know, kept here and used once. */
export async function startFlow(env, origin, flow, { fetchFn = fetch, now = Date.now() } = {}) {
  const state = randomId(), verifier = randomId() + randomId();
  await env.CODER_BUCKET.put("coder/oauth/flow/" + state + ".json", JSON.stringify({ ...flow, from: ["desktop", "phone"].includes(flow.from) ? flow.from : "web", sso: true, verifier, x: now + FLOW_MS }), JSON_TYPE);
  let d = null;
  try {
    const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/sso", { method: "POST", headers: { "content-type": "application/json", apikey: env.SUPABASE_ANON_KEY }, body: JSON.stringify({ provider_id: flow.provider, redirect_to: origin + "/api/auth/sso/callback?s=" + state, skip_http_redirect: true, code_challenge: await sha256(verifier), code_challenge_method: "s256" }), signal: AbortSignal.timeout(15000) });
    d = r.ok ? await r.json() : null;
  } catch { d = null; }
  return d && typeof d.url === "string" && /^https:\/\/[^\s]+$/.test(d.url) ? d.url : "";
}

/** The company account just signed in, from Supabase's own record of it: { uid, sub, email } or null. */
async function whoCame(env, token, provider, fetchFn) {
  const r = await asPerson(env, token, "GET", "user", fetchFn), u = r.ok ? await r.json() : null;
  if (!u || typeof u.id !== "string" || companyOf(u, token) !== provider) return null;
  const ids = (Array.isArray(u.identities) ? u.identities : []).filter((i) => i && i.provider === "sso:" + provider && i.identity_data).sort((a, b) => String(b.last_sign_in_at || "").localeCompare(String(a.last_sign_in_at || "")));
  const d = ids.length ? ids[0].identity_data : null, sub = d ? String(d.sub || ids[0].id || "") : "", email = d ? cleanEmail(String(d.email || "")) : "";
  return sub ? { uid: u.id, sub: sub.slice(0, 300), email, name: typeof d.name === "string" ? d.name : "" } : null;
}
/** The team's answer, with a seat bought first when it lets people join by themselves and has none free. */
async function letIn(env, id, args, fetchFn) {
  let r = await team(env, id, "sso.in", args);
  for (let i = 0; i < 6 && r.why === "seat" && r.need && teamsSold(env); i++) {
    const paid = await paySeats(env, id, (p) => Object.fromEntries(Object.keys(p).map((k) => [k, Math.max(p[k], r.need[k])])), { fetchFn }).catch(() => ({ why: "card" }));
    if (paid.why === "busy") await new Promise((ok) => setTimeout(ok, 700)); else if (paid.why) break;
    r = await team(env, id, "sso.in", args);
  }
  if (r.why === "seat") r = await team(env, id, "sso.in", { ...args, last: true }); // (refused for good: on the Owner's list)
  if (r.ok) {
    // (As when an invite is accepted, team-routes.mjs: their shared pages open again, and their seat is on the next bill.)
    await env.CODER_BUCKET.delete(shutKey(r.place)).catch(() => {});
    await pushSeats(env, id, r.uid).catch(() => {});
    if (teamsSold(env)) await settleSeats(env, id, { fetchFn }).catch((e) => console.log("team seats: " + String(e.message).slice(0, 120)));
  }
  return r;
}

export const isSsoPath = (p) => /^\/api\/auth\/sso\/(start|callback)$/.test(p);
export async function handleSso(request, env, { fetchFn = fetch, now = Date.now(), remember = async () => {} } = {}) {
  const url = new URL(request.url), start = url.pathname.endsWith("/start");
  if (request.method !== (start ? "POST" : "GET")) return json({ error: "method" }, 405);
  if (start) {
    let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
    // (`domain`: the link on a company's own page of apps, where nobody has typed an address: APP/?company=<domain>.)
    const email = cleanEmail(typeof b.email === "string" ? b.email : "a@" + String(b.domain || "")), h = String(b.h || "");
    if (!email || !ID.test(h)) return json({ error: "Enter a valid email." }, 400);
    const ip = String(request.headers.get("cf-connecting-ip") || "").slice(0, 64);
    if (ip && ssoReady(env)) { const t = await takeCount(env, "sso-starts", ip, START_TRIES, 60 * 60 * 1000, now); if (t.wait) return json({ error: "Too many tries from this network. Try again later." }, 429); }
    const d = await companyDoor(env, email);
    if (!d) return json({ error: SSO_WORDS.ssooff, off: true }, 409);
    const to = await startFlow(env, url.origin, { h, from: b.from, team: d.team, provider: d.provider, ver: d.ver }, { fetchFn, now });
    return to ? json({ ok: true, url: to }) : json({ error: "Your company’s sign-in could not be reached. Try again in a minute." }, 502);
  }
  const state = url.searchParams.get("s") || "", code = url.searchParams.get("code") || "";
  let f = null;
  if (ssoReady(env) && ID.test(state)) { const key = "coder/oauth/flow/" + state + ".json"; f = await readJson(env.CODER_BUCKET, key); if (f) await env.CODER_BUCKET.delete(key); }
  if (f && !(f.sso && now < f.x)) f = null;
  const back = (w, ok) => {
    const word = ok ? "ok" : wordOf(w);
    // (Finished in a browser beside the app: the page there sends them back. The phone's opens the app; the computer's is told in words.)
    if (f && f.from === "phone") return notePage(ok ? "All done" : f.test ? "The test didn’t pass" : "Sign-in didn’t finish", ok ? "Go back to the Go Farther app." : SSO_WORDS[word], DESKTOP_SCHEME + "://back?n=" + randomId()); // (the app uses each link once)
    if (f && f.from === "desktop") return notePage(ok ? "All done" : f.test ? "The test didn’t pass" : "Sign-in didn’t finish", ok ? "Go back to the Go Farther app." : SSO_WORDS[word]);
    return go(f && f.test ? "/team/settings#gf_sso_test=" + word : "/#gf_sso=" + word);
  };
  if (!f) return back("failed");
  if (!code || code.length > 512) return back(f.test ? "test" : url.searchParams.get("error") ? "refused" : "failed");
  let s = null;
  try {
    const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/token?grant_type=pkce", { method: "POST", headers: { "content-type": "application/json", apikey: env.SUPABASE_ANON_KEY }, body: JSON.stringify({ auth_code: code, code_verifier: f.verifier }), signal: AbortSignal.timeout(15000) });
    s = r.ok ? sessionOf(await r.json()) : null;
  } catch { s = null; }
  if (!s) return back(f.test ? "test" : "failed");
  let keep = false;
  try {
    const me = await whoCame(env, s.access_token, f.provider, fetchFn);
    if (!me) return back(f.test ? "test" : "failed");
    for (const uid of new Set([me.uid, f.link && f.link.uid])) if (await accountBlocked(env, uid)) return back("blocked");
    if (f.test) {
      const t = await team(env, f.team, "sso.tested", { uid: f.link.uid, provider: f.provider, ver: f.ver, email: me.email }, now);
      return back(t.why === "domain" ? "testdomain" : t.why === "old" ? "testold" : "test", t.ok);
    }
    if (await accountDeleted(env, me.uid)) return back("removed");
    if (me.email && !openToEmail(env, me.email)) return back("invite"); // (no address sent: the team says so, and lists it)
    const sid = f.link ? f.link.sid : await sidHash(sessionIdOf(s.access_token));
    // (One team for each person: somebody new here who is in another one leaves that first. src/team-one.mjs)
    const person = { uid: f.link ? f.link.uid : me.uid, email: me.email }, there = (await team(env, f.team, "has", person, now)).has;
    const stop = there ? "" : await mayGo(env, env.CODER_BUCKET, person, f.team, now);
    if (stop) return back(stop);
    let r;
    try { r = await letIn(env, f.team, { ...me, provider: f.provider, sid, link: f.link ? { uid: f.link.uid, email: f.link.email } : null, place: newPlace(f.team) }, fetchFn);
      if (r.ok) await remember(env, person.uid, f.team);
    } finally { if (!there) await arrived(env.CODER_BUCKET, person, f.team); }
    if (!r.ok) return back(r.why);
    if (f.link) return back("", true);
    const proof = await proofFor(env, sessionIdOf(s.access_token));
    if (!proof) return back("failed");
    const id = randomId();
    // (The address shown is the one the team knows, not whatever the account was first made with.)
    await env.CODER_BUCKET.put("coder/oauth/done/" + id + ".json", JSON.stringify({ h: f.h, session: { ...s, user: { ...s.user, email: me.email } }, proof, place: { id: r.team.id, uid: r.place }, team: r.team, x: now + DONE_MS }), JSON_TYPE);
    keep = true;
    if (f.from === "web") return go("/#gf_oauth=" + id);
    const link = DESKTOP_SCHEME + "://signin?id=" + id, res = notePage("Signed in", f.from === "phone" ? "Go back to the Go Farther app." : "Go back to the Go Farther app. If it didn't open, press the button.", link);
    // (On a phone the button is pressed: its browser may not open an app by itself, and would show nothing at all.)
    if (f.from === "phone") return res;
    return new Response(res.body, { status: 302, headers: { ...Object.fromEntries(res.headers), location: link } });
  } catch (e) { console.log("team sso callback failed: " + String((e && e.name) || "error")); return back("failed"); }
  finally { if (!keep) await endSession(env, s.access_token, fetchFn); }
}
/** After a right email code (coder-signin.mjs): somebody who only ever came in through a company that no longer signs people in finds their team again. */
export async function afterCode(env, session, { now = Date.now(), remember = async () => {} } = {}) {
  if (!teamsOn(env)) return;
  const name = cleanDomain(String(session.user.email || "").split("@")[1]), id = name ? await teamOfDomain(env, name) : "";
  if (!id) return;
  const r = await team(env, id, "sso.mail", { account: session.user.id, email: session.user.email }, now);
  if (r.team) await remember(env, session.user.id, id);
}
