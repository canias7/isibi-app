// TWO-FACTOR AUTHENTICATION WITH AN AUTHENTICATOR APP (owner, 2026-12-19; approved mock-ups p1 and p3). Optional, TOTP only: no
// text messages, no passkeys, no recovery codes. Supabase Auth's own MFA does the codes (factors: enroll, challenge, verify,
// unenroll; a session that went through a code is at aal2). As for the email code, only this Worker talks to Supabase: the app
// and the page call these routes with their session and the Worker's proof (coder-auth.mjs).
//
//   POST /api/auth/mfa/status                           { on, needed }: is it on; does this session still need the code
//   POST /api/auth/mfa/enroll                           a new authenticator: { factorId, qr (an SVG picture), secret, uri }
//   POST /api/auth/mfa/enable  { factorId, code }       its first code turns it on → { session, proof } (aal2)
//   POST /api/auth/mfa/verify  { code, trust?: {key} }  the sign-in step → { session, proof, trust? }
//   POST /api/auth/mfa/trust   { trust, key, at, sig }  a trusted computer signs this session → { proof } (with its pass)
//   POST /api/auth/mfa/off     { code }                 a current code first, then it is turned off → { session, proof }
//
// Every code check is counted (5 per account per 15 minutes, coder-auth.mjs takeMfaTry) before Supabase is asked; Supabase also
// allows 15 challenges and verifications a minute. A right code clears the count. "Trust this computer for 30 days" is explained
// in coder-auth.mjs (makeTrust, makePass): a trust bound to the computer's own key, worth nothing on another machine.
import { openToEmail } from "./coder-open.mjs";
import { accountDeleted, accountBlocked, BLOCKED_WORDS } from "./coder-account-scope.mjs";
import { PROOF_HEADER, proofOk, proofFor, proofParts, sessionIdOf, aalOf, verifiedTotp, makeTrust, readTrust, makePass, readPass, trustText, keyHashOf, deviceSigOk, takeMfaTry, clearMfaCount, TRUST_SKEW_MS } from "./coder-auth.mjs";
import { sessionOf } from "./coder-signin.mjs";
import { secondStepOff } from "./team-secure-routes.mjs";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const MFA_ACTIONS = ["status", "enroll", "enable", "verify", "trust", "off"];
export const isMfaAction = (a) => typeof a === "string" && a.startsWith("mfa/") && MFA_ACTIONS.includes(a.slice(4));
/** The words the app shows. */
export const WORDS = {
  wrong: "That code didn't work. Enter the newest code from your authenticator app.",
  code: "Enter the 6-digit code from your authenticator app.",
  many: (m) => "Too many tries. Wait " + m + (m === 1 ? " minute" : " minutes") + ", then try again.",
  busy: "Too many tries at once. Try again in a minute.",
  already: "Two-factor is already on.",
  off: "Two-factor isn't on.",
  down: "Two-factor could not be reached. Try again in a minute.",
  signin: "Sign in again.",
};
/** The account's email as Coder allows it (the same list as coder-routes.mjs coderAllowed). */
const allowed = openToEmail;
/** Supabase's QR code as a picture the app can show: an SVG data URL (Supabase hands back the SVG itself). */
export function qrPicture(q) {
  const s = String(q || "");
  if (/^data:image\/svg\+xml[;,]/.test(s)) return s;
  if (/^\s*(<\?xml|<svg)/.test(s)) return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  return "";
}

export async function handleMfa(request, env, { fetchFn = fetch, now = Date.now() } = {}) {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: "sign-in is not set up" }, 503);
  const action = new URL(request.url).pathname.replace(/^\/api\/auth\/mfa\/?/, "");
  if (!MFA_ACTIONS.includes(action)) return json({ error: "not found" }, 404);
  let body = {};
  try { body = (await request.json()) || {}; } catch { body = {}; }
  const h = request.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  const proof = request.headers.get(PROOF_HEADER) || "";
  if (!token) return json({ error: WORDS.signin, signin: true }, 401);
  const call = async (method, path, payload, tok = token) => {
    const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/" + path, {
      method,
      headers: { apikey: env.SUPABASE_ANON_KEY, authorization: "Bearer " + tok, ...(payload ? { "content-type": "application/json" } : {}) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(15000),
    });
    let d = {};
    try { d = await r.json(); } catch { d = {}; }
    return { ok: r.ok, status: r.status, d };
  };
  try {
    // WHO IS ASKING: Supabase checks the token; the Worker's proof for this session (a session made outside the Worker's own
    // sign-in can't set up or pass two-factor either); not a deleted account; only accounts Coder is open to.
    const me = await call("GET", "user");
    if (me.status >= 500 || me.status === 429) return json({ error: WORDS.down }, 503);
    const u = me.ok ? me.d : null;
    if (!u || typeof u.id !== "string") return json({ error: WORDS.signin, signin: true }, 401);
    const sid = sessionIdOf(token);
    if (!sid || !(await proofOk(env, sid, proof))) return json({ error: WORDS.signin, signin: true }, 401);
    if (await accountDeleted(env, u.id)) return json({ error: WORDS.signin, signin: true }, 401);
    // (A blocked one, 2026-12-29. 409 for a trusted computer: at a 403 the app forgets the trust, which is good again once the account is opened.)
    if (await accountBlocked(env, u.id)) return json({ error: BLOCKED_WORDS, blocked: true }, action === "trust" ? 409 : 403);
    if (!allowed(env, u.email)) return json({ error: "Coder is not open to this account yet." }, 403);
    const two = verifiedTotp(u);
    const aal = aalOf(token);
    const passOk = async () => { const p = await readPass(env, proofParts(proof).pass, now); return !!p && p.s === sid && p.u === u.id && two.some((f) => f.id === p.f); };

    if (action === "status") {
      const needed = two.length > 0 && aal !== "aal2" && !(await passOk());
      // (Lost, and their team's owner asked a day ago for it to come off: team-secure-routes.mjs.)
      if (needed && (await secondStepOff(env, u.id, token, { fetchFn, now }).catch(() => false))) return json({ ok: true, on: false, needed: false });
      return json({ ok: true, on: two.length > 0, needed });
    }

    /** One code check counted for this account: null when it may go on, else the refusal. */
    const count = async () => {
      const go = await takeMfaTry(env, u.id, now);
      if (go.off) return json({ error: "sign-in is not set up" }, 503);
      if (go.wait) return json({ error: WORDS.many(Math.ceil(go.wait / 60000)) }, 429);
      if (!go.ok) return json({ error: WORDS.busy }, 429);
      return null;
    };
    /** A challenge and its code for this factor → { s: the new session } or { res: the refusal }. */
    const check = async (factorId, code) => {
      const ch = await call("POST", "factors/" + encodeURIComponent(factorId) + "/challenge", {});
      if (!ch.ok || typeof (ch.d && ch.d.id) !== "string") return { res: json({ error: ch.status === 429 ? WORDS.busy : WORDS.down }, ch.status === 429 ? 429 : 502) };
      const v = await call("POST", "factors/" + encodeURIComponent(factorId) + "/verify", { challenge_id: ch.d.id, code });
      const s = v.ok ? sessionOf(v.d) : null;
      // (A wrong code is 400, not 401: the app's 401 means "renew the session", which a wrong code doesn't need.)
      if (!s) return { res: json({ error: v.status === 429 ? WORDS.busy : v.status >= 500 ? WORDS.down : WORDS.wrong, ...(v.status >= 400 && v.status < 500 && v.status !== 429 ? { wrong: true } : {}) }, v.status === 429 ? 429 : v.status >= 500 ? 502 : 400) };
      return { s };
    };
    /** A right code: the count starts again, and the new session gets its proof. */
    const done = async (s, extra = {}) => {
      await clearMfaCount(env, u.id);
      // (Whoever has a second step, or makes one, has not lost it: a team's reset that is waiting is over.)
      await secondStepOff(env, u.id, token, { used: true, fetchFn, now }).catch(() => false);
      const p = await proofFor(env, sessionIdOf(s.access_token));
      if (!p) return json({ error: "Sign-in did not finish. Try again." }, 502);
      return json({ ok: true, session: s, proof: p, ...extra });
    };
    const code = typeof body.code === "string" ? body.code.replace(/\s+/g, "") : "";

    if (action === "enroll") {
      if (two.length) return json({ error: WORDS.already }, 409);
      // (A box opened before and never finished leaves an unverified factor: it goes first, so the new one can be made.)
      for (const f of Array.isArray(u.factors) ? u.factors : []) if (f && f.factor_type === "totp" && f.status !== "verified" && typeof f.id === "string") await call("DELETE", "factors/" + encodeURIComponent(f.id)).catch(() => null);
      const e = await call("POST", "factors", { factor_type: "totp", friendly_name: "Go Farther", issuer: "Go Farther" });
      const t = e.ok && e.d && e.d.totp ? e.d.totp : null;
      const qr = t ? qrPicture(t.qr_code) : "";
      if (!t || typeof e.d.id !== "string" || !qr || typeof t.secret !== "string") return json({ error: e.status === 429 ? WORDS.busy : "Two-factor could not be set up. Try again in a minute." }, e.status === 429 ? 429 : 502);
      return json({ ok: true, factorId: e.d.id, qr, secret: t.secret, uri: String(t.uri || "") });
    }
    const noCode = action !== "trust" && !/^\d{6}$/.test(code) ? json({ error: WORDS.code }, 400) : null;

    if (action === "enable") {
      if (two.length) return json({ error: WORDS.already }, 409);
      const id = typeof body.factorId === "string" ? body.factorId : "";
      const f = (Array.isArray(u.factors) ? u.factors : []).find((x) => x && x.id === id && x.factor_type === "totp");
      if (noCode) return noCode;
      if (!f) return json({ error: "Start again: close the box and open it again." }, 400);
      const no = await count(); if (no) return no;
      const r = await check(id, code);
      return r.res || done(r.s);
    }
    if (!two.length) return json({ error: WORDS.off }, 409);

    if (action === "verify") {
      if (noCode) return noCode;
      const no = await count(); if (no) return no;
      const r = await check(two[0].id, code);
      if (r.res) return r.res;
      // TRUST THIS COMPUTER FOR 30 DAYS: the computer's public key, kept by its SHA-256 in the trust.
      const key = body.trust && typeof body.trust.key === "string" && /^[A-Za-z0-9_-]{40,400}$/.test(body.trust.key) ? body.trust.key : "";
      const trust = key ? await makeTrust(env, { uid: u.id, factor: two[0].id, keyHash: await keyHashOf(key) }, now) : "";
      return done(r.s, trust ? { trust } : {});
    }
    if (action === "trust") {
      // A TRUSTED COMPUTER at a new sign-in: its trust (for this account and a factor still on), its public key (the one the
      // trust names) and its signature of this session, made just now. Then a pass for this session, until the trust ends.
      const t = await readTrust(env, body.trust, now);
      const key = typeof body.key === "string" ? body.key : "";
      const at = Number(body.at);
      const bad = () => json({ error: "This computer isn't trusted any more. Enter the code.", untrusted: true }, 403);
      if (!t || t.u !== u.id || !two.some((f) => f.id === t.f) || !key || (await keyHashOf(key)) !== t.k) return bad();
      if (!Number.isFinite(at) || Math.abs(now - at) > TRUST_SKEW_MS) return bad();
      if (!(await deviceSigOk(key, String(body.sig || ""), trustText(sid, u.id, at)))) return bad();
      const pass = await makePass(env, { sid, uid: u.id, factor: t.f, until: t.x });
      if (!pass) return json({ error: "Sign-in did not finish. Try again." }, 502);
      return json({ ok: true, proof: proofParts(proof).base + "." + pass, until: t.x });
    }
    if (action === "off") {
      // A CURRENT CODE FIRST, always (even on a session already at aal2); Supabase then removes the factor, which needs aal2.
      if (noCode) return noCode;
      const no = await count(); if (no) return no;
      const r = await check(two[0].id, code);
      if (r.res) return r.res;
      for (const f of two) {
        const d = await call("DELETE", "factors/" + encodeURIComponent(f.id), null, r.s.access_token);
        if (!d.ok) return json({ error: "Two-factor could not be turned off. Try again in a minute." }, 502);
      }
      return done(r.s);
    }
  } catch {
    return json({ error: WORDS.down }, 502);
  }
  return json({ error: "not found" }, 404);
}
