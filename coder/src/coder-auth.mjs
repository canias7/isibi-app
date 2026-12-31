// WHO IS ASKING (2026-11-05): Go Farther's Supabase sign-in,
// checked by Coder's own Worker.
//
// SIGN-IN IS A CODE WE EMAIL, NO PASSWORD (the owner, 2026-11-15: "no
// passwords, just email codes pls"; until then the password, then the code,
// since the audit of 2026-11-06). Both steps go through this Worker
// (coder-signin.mjs). But Supabase's address and its public key are in
// wrangler.jsonc, and this repository is public, so anyone could ask Supabase
// for a session straight away: with an account's old password, or with a code
// asked from Supabase directly. Supabase accepts those sessions as genuine. So a
// Supabase session is not enough here: the Worker also wants its own proof,
// which it hands out only at the end of its own code step.
//
//   the ticket  when a code is sent (15 minutes): "a code was sent to this
//               email here", needed to send the code to /api/auth/verify
//   the proof   after the code step: "this Supabase session was made through
//               the code step here", sent with every call in the x-coder-proof
//               header. Supabase keeps a session's id when it is refreshed, so
//               the proof lasts as long as the session.
//
// Both are signed with a key made from CODER_TOKEN_KEY. Without that key no
// ticket or proof can be made or accepted, so nobody can sign in (fail closed).
// Counts kept in the bucket close the rest (below): codes sent (5 per email
// per 15 minutes, 20 per internet address an hour, 100 in all an hour) and code
// checks (5 per email per 15 minutes).

import { accountDeleted, accountBlocked } from "./coder-account-scope.mjs";

import { splitPlace, isPlace, enterPlace, placeShut, PlaceStop, seenClear } from "./team-place.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();
/** How long the ticket of a sent code lasts. */
export const TICKET_MS = 15 * 60 * 1000;
/** The header the page sends the proof in. */
export const PROOF_HEADER = "x-coder-proof";

const b64url = (bytes) => { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
function unb64url(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("not base64url");
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0));
}

/** Two texts compared in constant time (the audit, 2026-11-06): how long the check takes never tells how much of a guess was right. */
export function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a.length || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// THE PROOF KEY: HMAC-SHA256 of a fixed label with CODER_TOKEN_KEY, so it is
// never the key itself (that one also locks the GitHub tokens). A key that is
// missing, or too short to be the real one, counts as no key.
async function proofKey(env) {
  const secret = String((env && env.CODER_TOKEN_KEY) || "");
  if (secret.length < 32) return null;
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", base, enc.encode("coder-auth-proof-v1"));
  return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
const mac = async (key, text) => b64url(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
/** Whether proofs can be made and checked at all (CODER_TOKEN_KEY is set). */
export async function proofReady(env) { return !!(await proofKey(env)); }

/**
 * The `session_id` claim of a Supabase access token (its middle part, base64url
 * JSON), or "". Read without checking the signature: Supabase itself checks the
 * token (authUser), or it has just handed it to the Worker (verify, refresh).
 */
export function sessionIdOf(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return "";
  try {
    const claims = JSON.parse(dec.decode(unb64url(parts[1])));
    const sid = claims && claims.session_id;
    return typeof sid === "string" && sid.length > 0 && sid.length <= 200 ? sid : "";
  } catch { return ""; }
}

/** The proof for one Supabase session, or "" when it cannot be made (no key, no session id). */
export async function proofFor(env, sessionId) {
  const key = await proofKey(env);
  if (!key || typeof sessionId !== "string" || !sessionId) return "";
  return mac(key, "session:" + sessionId);
}
/**
 * A proof's two parts (two-factor, 2026-12-19): the sign-in proof itself, and after a "." the TWO-FACTOR PASS a trusted computer
 * gets for this session (makePass below), or "". A proof without a pass is just the proof, as before.
 */
export function proofParts(proof) {
  // (After a "~": the team whose place the call is for, team-place.mjs. It is no part of the proof.)
  const s = splitPlace(proof).proof;
  const i = s.indexOf(".");
  return i < 0 ? { base: s, pass: "" } : { base: s.slice(0, i), pass: s.slice(i + 1) };
}
/** Whether `proof` is the Worker's proof for this session (its first part: a two-factor pass after it is checked apart). */
export async function proofOk(env, sessionId, proof) {
  if (typeof proof !== "string" || !proof) return false;
  const want = await proofFor(env, sessionId);
  return !!want && sameText(want, proofParts(proof).base);
}

// WRONG CODES ARE COUNTED (the audit, 2026-11-06, after review). The emailed
// code is all that stands between anyone and an account, and a ticket can be
// used for 15 minutes. So each email gets 5 code checks per 15 minutes, counted
// before Supabase is asked, whatever the ticket; a right code clears the count
// and a new code sent does not.
// The count is changed only if nobody changed it in between (R2 checks the
// etag, If-Match, or that there is none yet, If-None-Match), so guesses sent all
// at once cannot all slip through.
/** Code checks allowed per email in CODE_WINDOW_MS. */
export const CODE_TRIES = 5;
export const CODE_WINDOW_MS = 15 * 60 * 1000;
/** Where one email's count is kept (the email itself is not in the name). */
export async function codeCountKeyOf(env, email) {
  const key = await proofKey(env);
  return key ? "coder/signin-codes/" + (await mac(key, "codes:" + email)) + ".json" : "";
}
const JSON_TYPE = { httpMetadata: { contentType: "application/json" } };
/**
 * One more of a count kept under `key` (`tries` per `windowMs`): `{ ok: true }`;
 * `{ wait }` (ms) when that many were taken in the window; `{ busy: true }`
 * when too many came at once; `{ off: true }` without a bucket or key.
 */
async function takeOne(env, key, tries, windowMs, now) {
  const bucket = env && env.CODER_BUCKET;
  if (!bucket || !key) return { off: true };
  for (let i = 0; i < 4; i++) {
    const o = await bucket.get(key);
    let c = null;
    if (o) { try { c = JSON.parse(await o.text()); } catch { c = null; } }
    const live = !!c && Number.isFinite(c.n) && Number.isFinite(c.since) && c.since > 0 && now - c.since < windowMs;
    const n = live ? c.n : 0;
    const since = live ? c.since : now;
    if (n >= tries) return { wait: Math.max(1, since + windowMs - now) };
    const onlyIf = new Headers(o ? { "if-match": o.httpEtag || '"' + o.etag + '"' } : { "if-none-match": "*" });
    let wrote;
    try { wrote = await bucket.put(key, JSON.stringify({ n: n + 1, since }), { ...JSON_TYPE, onlyIf }); }
    catch {
      // R2 refused the condition itself (2026-11-06: never tried against the live
      // bucket before shipping): count without it. The count must never be what
      // stops the owner signing in.
      await bucket.put(key, JSON.stringify({ n: n + 1, since }), JSON_TYPE).catch(() => {});
      return { ok: true };
    }
    if (wrote !== null) return { ok: true };
  }
  return { busy: true };
}
/** One code check taken for this email (CODE_TRIES per CODE_WINDOW_MS): takeOne's answer. */
export async function takeCodeTry(env, email, now = Date.now()) {
  return takeOne(env, await codeCountKeyOf(env, email), CODE_TRIES, CODE_WINDOW_MS, now);
}
// CODES SENT ARE COUNTED TOO (2026-11-15, with sign-in by code alone): each
// email gets 5 codes per 15 minutes, counted before Supabase is asked to send
// one, so nobody can flood an inbox (or Coder's emails) from the sign-in card.
// Supabase also waits a minute between two codes for the same email.
/** Codes sent per email in SEND_WINDOW_MS. */
export const SEND_TRIES = 5;
export const SEND_WINDOW_MS = 15 * 60 * 1000;
/** Where one email's count of codes sent is kept (the email itself is not in the name). */
export async function sendCountKeyOf(env, email) {
  const key = await proofKey(env);
  return key ? "coder/signin-sends/" + (await mac(key, "sends:" + email)) + ".json" : "";
}
/** One code sent to this email (SEND_TRIES per SEND_WINDOW_MS): takeOne's answer. */
export async function takeSendTry(env, email, now = Date.now()) {
  return takeOne(env, await sendCountKeyOf(env, email), SEND_TRIES, SEND_WINDOW_MS, now);
}
// CODES ASKED FOR FROM ONE PLACE, AND IN ALL (2026-12-18): besides each email's count, each internet address (Cloudflare's
// cf-connecting-ip) may ask for IP_SEND_TRIES codes an hour, whatever the emails, and the whole sign-in sends at most
// ALL_SEND_TRIES codes an hour. Counted the same way (takeOne), before Supabase is asked; the address itself is not in the
// record's name.
export const IP_SEND_TRIES = 20;
export const IP_SEND_WINDOW_MS = 60 * 60 * 1000;
export const ALL_SEND_TRIES = 100;
export const ALL_SEND_WINDOW_MS = 60 * 60 * 1000;
/**
 * THE NETWORK AN INTERNET ADDRESS IS IN (2026-12-31): an IPv4 address is one. Of an IPv6 address, the first half (its /64):
 * a home, an office or a phone is given all the addresses under it and changes among them by itself, so it is one there too.
 */
export function networkOf(ip) {
  const s = String(ip || "").trim().toLowerCase();
  if (!s.includes(":") || s.includes(".")) return s;
  const [a, b] = s.split("%")[0].split("::"), left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
/** Where one network's count of codes asked for is kept. */
export async function ipCountKeyOf(env, ip) {
  const key = await proofKey(env);
  return key && ip ? "coder/signin-ips/" + (await mac(key, "ip:" + networkOf(ip))) + ".json" : "";
}
/** One code asked for from this address (IP_SEND_TRIES per IP_SEND_WINDOW_MS): takeOne's answer. */
export async function takeIpTry(env, ip, now = Date.now()) {
  return takeOne(env, await ipCountKeyOf(env, ip), IP_SEND_TRIES, IP_SEND_WINDOW_MS, now);
}
/** One code sent by the whole sign-in (ALL_SEND_TRIES per ALL_SEND_WINDOW_MS): takeOne's answer. */
export async function takeAllTry(env, now = Date.now()) {
  return takeOne(env, (await proofKey(env)) ? "coder/signin-all/sends.json" : "", ALL_SEND_TRIES, ALL_SEND_WINDOW_MS, now);
}
/** A right code: the count starts again. */
export async function clearCodeCount(env, email) {
  const key = await codeCountKeyOf(env, email);
  if (key && env.CODER_BUCKET) await env.CODER_BUCKET.put(key, JSON.stringify({ n: 0, since: 0 }), JSON_TYPE);
}

/** The ticket of a sent code: which email it was sent to here, which kind of code, until when. */
export async function makeTicket(env, email, type, now = Date.now()) {
  const key = await proofKey(env);
  if (!key) return "";
  const payload = b64url(enc.encode(JSON.stringify({ e: String(email), t: String(type), x: now + TICKET_MS })));
  return payload + "." + (await mac(key, "ticket:" + payload));
}
/** How long a ticket for the desktop app's link lasts (the page gives the app a new one while it is open). */
export const ROUTE_TICKET_MS = 12 * 60 * 60 * 1000;
/**
 * A TICKET FOR THE DESKTOP APP'S LINK TO GLOOPY'S COMPUTER (2026-11-11: routing Gloopy's browser through the owner's
 * computer): whose Gloopy, which time the switch was turned on (`ver`: turning it off makes every earlier ticket
 * worthless), until when. Signed with the proof key, like the sign-in's ticket.
 */
export async function makeRouteTicket(env, uid, ver, now = Date.now()) {
  const key = await proofKey(env);
  if (!key || typeof uid !== "string" || !uid) return "";
  const payload = b64url(enc.encode(JSON.stringify({ u: uid, v: Number.isInteger(ver) ? ver : 0, x: now + ROUTE_TICKET_MS })));
  return payload + "." + (await mac(key, "route:" + payload));
}
/** `{ uid, ver, expires }` for a genuine link ticket that has not run out; null otherwise. */
export async function readRouteTicket(env, ticket, now = Date.now()) {
  const m = /^([A-Za-z0-9_-]{1,2000})\.([A-Za-z0-9_-]{43})$/.exec(typeof ticket === "string" ? ticket : "");
  const key = m ? await proofKey(env) : null;
  if (!key || !sameText(await mac(key, "route:" + m[1]), m[2])) return null;
  let p;
  try { p = JSON.parse(dec.decode(unb64url(m[1]))); } catch { return null; }
  if (!p || typeof p.u !== "string" || !p.u || !Number.isInteger(p.v) || !Number.isFinite(p.x) || !(now < p.x)) return null;
  if (await placeShut(env, p.u)) return null;
  return { uid: p.u, ver: p.v, expires: p.x };
}

/** `{ email, type, expires }` for a genuine ticket that has not run out; null when it is forged, changed, old or malformed. */
export async function readTicket(env, ticket, now = Date.now()) {
  const m = /^([A-Za-z0-9_-]{1,2000})\.([A-Za-z0-9_-]{43})$/.exec(typeof ticket === "string" ? ticket : "");
  const key = m ? await proofKey(env) : null;
  if (!key || !sameText(await mac(key, "ticket:" + m[1]), m[2])) return null;
  let p;
  try { p = JSON.parse(dec.decode(unb64url(m[1]))); } catch { return null; }
  if (!p || typeof p.e !== "string" || (p.t !== "email" && p.t !== "signup") || !Number.isFinite(p.x) || !(now < p.x)) return null;
  return { email: p.e, type: p.t, expires: p.x };
}

/**
 * `{ id, email }` for a user signed in through both steps here. Otherwise:
 * `null` (no token, or Supabase says it is not a valid session),
 * `{ signin: true }` (a genuine Supabase session without the Worker's proof:
 * made straight with Supabase, or from before 2026-11-06), or
 * `{ down: true }` (Supabase could not be asked, so nobody is signed out for it).
 * Only `id` means signed in.
 */
export async function authUser(request, env, { fetchFn = fetch, own = false } = {}) {
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  let u;
  try {
    // Supabase checks the token: its signature, that it has not run out, and
    // that its session has not been ended. Only then is its session id trusted.
    const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/user", {
      headers: { Authorization: "Bearer " + token, apikey: env.SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(10000),
    });
    if (r.status >= 500 || r.status === 429) return { down: true };
    if (!r.ok) return null;
    u = await r.json();
  } catch { return { down: true }; }
  if (!u || typeof u.id !== "string") return null;
  // THE WORKER'S PROOF for this very session (the audit, 2026-11-06).
  const proof = request.headers.get(PROOF_HEADER) || "";
  if (!(await proofOk(env, sessionIdOf(token), proof))) return { signin: true };
  // A DELETED ACCOUNT (2026-12-19, coder-account-delete.mjs): its token may live on for up to an hour; it is refused at once.
  // A BLOCKED ONE (2026-12-29, admin-door.mjs): refused the same, with its own words. (Both marks read at once; storage that can't be read: nobody is
  // let in and nobody is signed out.)
  const [gone, blocked] = await Promise.all([accountDeleted(env, u.id), accountBlocked(env, u.id).catch(() => null)]);
  if (gone) return { signin: true, deleted: true };
  if (blocked === null) return { down: true };
  if (blocked) throw new PlaceStop("blocked");
  // TWO-FACTOR (2026-12-19, coder-twofactor.mjs): an account with an authenticator app turned on needs a session that went
  // through its code (Supabase's aal2), or this computer's trust for 30 days (a pass for this very session). Otherwise
  // `{ mfa: true }`: the app asks for the code.
  if (!(await twoFactorOk(env, u, token, proof, nowMs()))) return { mfa: true };
  // (A place's id is never a sign-in's, 2026-12-25: one that looks like it is no account of ours.)
  if (isPlace(u.id)) return null;
  const company = companyOf(u, token);
  // (A company account's address is only what a company said: the team knows its people's own, enterPlace. Never this one.)
  const user = seenClear({ id: u.id, email: typeof u.email === "string" && !company ? u.email : "" });
  // HOW THEY SIGNED IN (2026-12-25, team-secure.mjs): for the teams that ask. Not listed with the user, so it is never passed on.
  Object.defineProperty(user, "how", { value: { sid: sessionIdOf(token), two: verifiedTotp(u).length > 0, sso: company } });
  // IN A TEAM'S PLACE (2026-12-25, team-place.mjs): the team is asked whether this person is in it now. Not in it: PlaceStop is
  // thrown, so no route can go on as if it were their Personal place. (`own`: a route about the person themselves.)
  const at = splitPlace(proof).team;
  // (Signed in through a company: that opens its team only, never a Personal place, whichever address the account has.)
  if (company && !at && !own) throw new PlaceStop("personal");
  return at && !own ? enterPlace(env, user, at, request) : user;
}

// ── TWO-FACTOR AUTHENTICATION WITH AN AUTHENTICATOR APP (owner, 2026-12-19: optional, TOTP only; coder-twofactor.mjs) ──
// Supabase Auth's own MFA does the codes: a verified "totp" factor on the account, and a session that went through its code is
// at assurance level 2 (the `aal` claim of its access token, "aal2"; `amr` lists "totp"). The Worker reads the account's
// factors from Supabase's /user answer (authUser asks it anyway) and the token's `aal`, after Supabase has checked the token.
//
// TRUST THIS COMPUTER FOR 30 DAYS: the computer makes its own key pair (ECDSA P-256; the desktop app keeps the private key sealed
// with the system's keychain, Electron safeStorage; a browser keeps it as a non-extractable WebCrypto key in IndexedDB). After a
// right code with the switch on, the Worker hands it a TRUST: signed by the Worker, naming the account, the factor and the
// SHA-256 of the computer's public key, for 30 days. The trust is worth nothing alone: at each new sign-in the computer signs
// this session's id with its private key, and only then does the Worker give a PASS for that one session (until the trust ends).
// A session token stolen to another machine, even with the trust, can't get a pass there (no private key); a pass is bound to
// its session, so it doesn't help another session; turning two-factor off and on again makes a new factor, so every trust and
// pass made for the old one stops working.
/** How long a computer is trusted after a right code with the switch on. */
export const TRUST_MS = 30 * 24 * 60 * 60 * 1000;
/** How far the computer's clock may be from the Worker's when it signs a session for its pass. */
export const TRUST_SKEW_MS = 5 * 60 * 1000;
const nowMs = () => Date.now();

/** The claims of a Supabase access token (read without the signature: Supabase has checked the token first), or {}. */
export function claimsOf(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return {};
  try { const c = JSON.parse(dec.decode(unb64url(parts[1]))); return c && typeof c === "object" ? c : {}; } catch { return {}; }
}
/** The session's assurance level: "aal2" when it went through a second factor, else "aal1" (no claim means aal1). */
export const aalOf = (token) => (claimsOf(token).aal === "aal2" ? "aal2" : "aal1");
/** The company sign-in (its id at Supabase) an account or this session came from, or "". Read from what only Supabase writes. */
export function companyOf(user, token) {
  const of = (v) => (typeof v === "string" && v.startsWith("sso:") ? v.slice(4) : ""), m = (user && user.app_metadata) || {};
  const id = of(m.provider) || of((Array.isArray(m.providers) ? m.providers : []).find((p) => of(p))) || of(((Array.isArray(user && user.identities) ? user.identities : []).find((i) => i && of(i.provider)) || {}).provider);
  if (id) return id;
  const amr = claimsOf(token).amr, saml = (Array.isArray(amr) ? amr : []).find((a) => a && a.method === "sso/saml");
  return saml ? String(saml.provider || "unknown") : "";
}
/** One more of any other count kept in the bucket, by a name it hides: takeOne's answer. */
export async function takeCount(env, folder, what, tries, windowMs, now = Date.now()) {
  const key = await proofKey(env);
  return takeOne(env, key && what ? "coder/" + folder + "/" + (await mac(key, folder + ":" + what)) + ".json" : "", tries, windowMs, now);
}
/** The account's verified authenticator-app factors, from Supabase's /user answer. */
export function verifiedTotp(user) {
  const f = user && Array.isArray(user.factors) ? user.factors : [];
  return f.filter((x) => x && typeof x.id === "string" && x.factor_type === "totp" && x.status === "verified");
}
async function signed(env, label, obj) {
  const key = await proofKey(env);
  if (!key) return "";
  const payload = b64url(enc.encode(JSON.stringify(obj)));
  return payload + "." + (await mac(key, label + payload));
}
async function opened(env, label, token) {
  const m = /^([A-Za-z0-9_-]{1,2000})\.([A-Za-z0-9_-]{43})$/.exec(typeof token === "string" ? token : "");
  const key = m ? await proofKey(env) : null;
  if (!key || !sameText(await mac(key, label + m[1]), m[2])) return null;
  try { const p = JSON.parse(dec.decode(unb64url(m[1]))); return p && typeof p === "object" ? p : null; } catch { return null; }
}
/** A computer's trust for 30 days: { u: account, f: factor, k: SHA-256 of its public key, x: until }. */
export async function makeTrust(env, { uid, factor, keyHash }, at = nowMs()) {
  if (!uid || !factor || !keyHash) return "";
  return signed(env, "mfa-trust:", { u: uid, f: factor, k: keyHash, x: at + TRUST_MS });
}
export async function readTrust(env, token, at = nowMs()) {
  const p = await opened(env, "mfa-trust:", token);
  return p && typeof p.u === "string" && typeof p.f === "string" && typeof p.k === "string" && Number.isFinite(p.x) && at < p.x ? p : null;
}
/** A pass for one session of a trusted computer: { s: session id, u, f, x: the trust's end }. */
export async function makePass(env, { sid, uid, factor, until }) {
  if (!sid || !uid || !factor || !Number.isFinite(until)) return "";
  return signed(env, "mfa-pass:", { s: sid, u: uid, f: factor, x: until });
}
export async function readPass(env, token, at = nowMs()) {
  const p = await opened(env, "mfa-pass:", token);
  return p && typeof p.s === "string" && typeof p.u === "string" && typeof p.f === "string" && Number.isFinite(p.x) && at < p.x ? p : null;
}
/** What the computer signs for a pass: this session, this account, when (ms). */
export const trustText = (sid, uid, at) => "go-farther-trust-v1\n" + sid + "\n" + uid + "\n" + at;
/** SHA-256 of a public key (SPKI, base64url), base64url. */
export async function keyHashOf(spki) { return b64url(await crypto.subtle.digest("SHA-256", enc.encode(String(spki || "")))); }
/** Whether `sig` (base64url, IEEE P1363 r||s) is the computer's ECDSA P-256 signature of `text` with this public key. */
export async function deviceSigOk(spki, sig, text) {
  try {
    if (typeof spki !== "string" || spki.length > 400 || typeof sig !== "string" || sig.length > 200) return false;
    const k = await crypto.subtle.importKey("spki", unb64url(spki), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, unb64url(sig), enc.encode(text));
  } catch { return false; }
}
/**
 * Whether this session may use Coder as far as two-factor goes: no verified factor (two-factor is off), a session at aal2, or
 * a genuine pass for this very session, account and a factor still verified, not run out.
 */
export async function twoFactorOk(env, user, token, proof, at = nowMs()) {
  const two = verifiedTotp(user);
  if (!two.length || aalOf(token) === "aal2") return true;
  const pass = await readPass(env, proofParts(proof).pass, at);
  return !!pass && pass.s === sessionIdOf(token) && pass.u === user.id && two.some((f) => f.id === pass.f);
}
// WRONG CODES ARE COUNTED HERE TOO: 5 code checks per account per 15 minutes (sign-in step, turning on, turning off), before
// Supabase is asked; Supabase also allows 15 challenges and verifications a minute per address.
export const MFA_TRIES = 5;
export const MFA_WINDOW_MS = 15 * 60 * 1000;
export async function mfaCountKeyOf(env, uid) {
  const key = await proofKey(env);
  return key && uid ? "coder/mfa-tries/" + (await mac(key, "mfa:" + uid)) + ".json" : "";
}
export async function takeMfaTry(env, uid, at = Date.now()) {
  return takeOne(env, await mfaCountKeyOf(env, uid), MFA_TRIES, MFA_WINDOW_MS, at);
}
export async function clearMfaCount(env, uid) {
  const key = await mfaCountKeyOf(env, uid);
  if (key && env.CODER_BUCKET) await env.CODER_BUCKET.put(key, JSON.stringify({ n: 0, since: 0 }), JSON_TYPE);
}
