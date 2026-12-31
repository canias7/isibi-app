// SIGN-IN THROUGH CODER'S WORKER (2026-11-05, the owner: "remove the stuff that
// are browser stuff and put it server side"). The page used to call Supabase
// itself; now it calls /api/auth/* here, and only the Worker talks to Supabase.
// The page keeps only its own session (the tokens Supabase hands back).
//
//   POST /api/auth/signin   { email }                         a code emailed; a ticket
//   POST /api/auth/verify   { email, code, type, ticket }     the emailed code → a session and its proof
//   POST /api/auth/signup   { email }                         the same as signin (a page from before still calls it)
//   POST /api/auth/refresh  { refresh_token, proof }          a fresh session (and the proof, if it was valid)
//   POST /api/auth/logout   (Bearer token)                    the session ended
//
// A CODE WE EMAIL, NO PASSWORD (the owner, 2026-11-15: "no passwords, just
// email codes pls"; the password step of the audit of 2026-11-06 is gone): the
// email gets a code, and the code signs in. A new email's first code makes its
// account (Supabase's own sign-in by code), so there is no separate sign-up. A
// password sent by a page from before is not read.
//
// STILL THROUGH THIS WORKER ONLY (the audit, 2026-11-06): the code is only
// taken with the ticket of a code sent here, and only a session made by this
// code step gets the Worker's proof, without which Coder's routes answer "Sign
// in again." (coder-auth.mjs). Each email gets 5 codes sent and 5 code checks
// per 15 minutes, each network (an internet address) 20 codes an hour and the whole sign-in
// 100 codes an hour, counted before Supabase is asked; only CODER_USERS' emails
// are sent one (2026-12-18). Both counts are kept in
// CODER_BUCKET, so without the bucket nobody can sign in (fail closed).
import { openToEmail } from "./coder-open.mjs";
import { companyDoor, afterCode } from "./team-sso.mjs";
import { accountDeleted, DELETED_WORDS, accountBlocked, BLOCKED_WORDS } from "./coder-account-scope.mjs";
import { cleanEmail } from "./coder-email.mjs";
import { plainSigninError, supabaseErrorText } from "./coder-signin-words.mjs";
import { claimsOf, makeTicket, readTicket, proofFor, proofOk, proofReady, sessionIdOf, takeCodeTry, takeSendTry, takeIpTry, takeAllTry, clearCodeCount } from "./coder-auth.mjs";
import { forgetDevices } from "./coder-push-out.mjs";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
// (The email rule, 2026-12-19: one rule here, in the desktop card and on the website; see coder-email.mjs. A broken address
// such as "a@b..com" is refused with a 400 before anything is counted or Supabase is asked.)
/**
 * WHO CODER IS OPEN TO (2026-12-18): while Coder is being tested only the emails in CODER_USERS may use it (coder-routes.mjs
 * coderAllowed), so only they are sent a code, and only they get an account made. Any other email is answered exactly as
 * one that was sent a code (the page asks for the code), but nothing is sent and nothing is made, and no code works for it.
 * With `everyone` on that list (2026-12-24) any email gets a code, and its account.
 */
const listed = openToEmail;
const tooMany = (go, what) => {
  if (go.off) return json({ error: "sign-in is not set up" }, 503);
  if (go.wait) { const m = Math.ceil(go.wait / 60000); return json({ error: "Too many " + what + ". Wait " + m + (m === 1 ? " minute" : " minutes") + ", then try again." }, 429); }
  if (!go.ok) return json({ error: "Too many tries at once. Try again in a minute." }, 429);
  return null;
};

/** What the page keeps of a Supabase answer: the tokens, when they end, who it is. */
export function sessionOf(d) {
  if (!d || typeof d.access_token !== "string") return null;
  const expires_at = d.expires_at ? Number(d.expires_at) * 1000 : Date.now() + (Number(d.expires_in) || 3600) * 1000;
  const u = d.user || {};
  // (THE NAME THE ACCOUNT GAVE, when there is one (the sign-in provider's): for the desktop app's greeting, "Hi Chris, you're in."
  //  2026-12-19, voice first stage 2. Nothing else of Supabase's user is passed on.)
  const m = u.user_metadata && typeof u.user_metadata === "object" ? u.user_metadata : {};
  const name = String(m.full_name || m.name || m.user_name || "").replace(/\s+/g, " ").trim().slice(0, 80);
  return { access_token: d.access_token, refresh_token: String(d.refresh_token || ""), expires_at, user: { id: String(u.id || ""), email: String(u.email || ""), ...(name ? { name } : {}) } };
}

/** A failure in plain words (2026-12-20): Supabase's own text is never passed on ("Token has expired or is invalid" was shown
 *  on the desktop card). Each Supabase error Coder knows gets its plain words (coder-signin-words.mjs); any other, `fallback`. */
function why(d, fallback) {
  return plainSigninError(supabaseErrorText(d)) || fallback;
}
/** The words for a wrong (or run out) email code. Supabase answers both the same way. */
export const WRONG_CODE = "That code isn't right. Check it, or send a new one.";

export async function handleSignin(request, env, { fetchFn = fetch, remember } = {}) {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: "sign-in is not set up" }, 503);
  const action = new URL(request.url).pathname.replace(/^\/api\/auth\/?/, "");
  let body = {};
  try { body = (await request.json()) || {}; } catch { body = {}; }
  if (!body || typeof body !== "object") body = {};
  const gotrue = async (path, payload, token) => {
    const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/" + path, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: env.SUPABASE_ANON_KEY, ...(token ? { authorization: "Bearer " + token } : {}), ...(request.headers.get("cf-connecting-ip") ? { "x-forwarded-for": request.headers.get("cf-connecting-ip") } : {}) },
      body: JSON.stringify(payload || {}),
      signal: AbortSignal.timeout(15000),
    });
    let d = {};
    try { d = await r.json(); } catch { d = {}; }
    return { ok: r.ok, status: r.status, d };
  };
  const email = typeof body.email === "string" ? cleanEmail(body.email) : "";
  try {
    // THE CODE IS SENT (sign-in, and sign-up for an email that has no account yet).
    if (action === "signin" || action === "signup") {
      if (!email) return json({ error: "Enter a valid email." }, 400);
      // No proof key or bucket, no sign-in (fail closed), before Supabase is asked anything.
      if (!(await proofReady(env)) || !env.CODER_BUCKET) return json({ error: "sign-in is not set up" }, 503);
      // THIS ADDRESS'S COMPANY SIGNS ITS PEOPLE IN (2026-12-25, team-sso.mjs): said by the server to a page that knows the step and
      // did not ask for a code all the same (`company`: true). A code still opens the person's own account and Personal place.
      const door = body.company === true ? await companyDoor(env, email).catch(() => null) : null;
      if (door) return json({ ok: true, step: "company", domain: door.domain });
      // CODES FROM ONE INTERNET ADDRESS (20 an hour, 2026-12-18), then FIVE CODES PER EMAIL PER 15 MINUTES, counted before
      // Supabase is asked to send one.
      const ip = String(request.headers.get("cf-connecting-ip") || "").slice(0, 64);
      if (ip) { const no = tooMany(await takeIpTry(env, ip), "codes from this network"); if (no) return no; }
      const no = tooMany(await takeSendTry(env, email), "codes for this email");
      if (no) return no;
      // (Not open to this email: answered as if sent, nothing sent or made. See `listed`.)
      if (!listed(env, email)) return json({ ok: true, step: "code", type: "email", ticket: await makeTicket(env, email, "email") });
      // AT MOST 100 CODES AN HOUR IN ALL (2026-12-18), however many emails and addresses ask.
      const all = tooMany(await takeAllTry(env), "codes right now");
      if (all) return all;
      // Supabase's sign-in by code: a new email's account is made with its first code.
      const c = await gotrue("otp", { email, create_user: true });
      if (!c.ok) return json({ error: why(c.d, "The code could not be sent. Try again in a minute.") }, c.status === 429 ? 429 : 502);
      // The ticket says a code was sent to this email here; the code is only taken with it.
      return json({ ok: true, step: "code", type: "email", ticket: await makeTicket(env, email, "email") });
    }
    if (action === "verify") {
      const code = typeof body.code === "string" ? body.code.replace(/[\s-]+/g, "") : ""; // ("123 456", as some mail apps copy it)
      const type = body.type === "signup" ? "signup" : "email";
      if (!email || !/^\d{4,10}$/.test(code)) return json({ error: "Enter the code from the email." }, 400);
      // ONLY WITH THE TICKET OF A CODE SENT HERE (the audit, 2026-11-06): genuine,
      // not run out, for this email and this kind of code. Supabase is not asked otherwise.
      const t = await readTicket(env, body.ticket);
      if (!t || t.email !== email || t.type !== type) return json({ error: "Start again: enter your email.", restart: true }, 401);
      // FIVE CODE CHECKS PER EMAIL PER 15 MINUTES (the audit, 2026-11-06, after
      // review), taken before Supabase is asked; a new code sent does not reset them.
      const go = await takeCodeTry(env, email);
      if (go.off) return json({ error: "sign-in is not set up" }, 503);
      if (go.wait) { const m = Math.ceil(go.wait / 60000); return json({ error: "Too many tries with the code. Wait " + m + (m === 1 ? " minute" : " minutes") + ", then start again.", restart: true }, 429); }
      if (!go.ok) return json({ error: "Too many tries at once. Try again in a minute." }, 429);
      // (An email Coder is not open to was sent no code: none works, and Supabase is not asked.)
      if (!listed(env, email)) return json({ error: WRONG_CODE }, 401);
      const r = await gotrue("verify", { type, email, token: code });
      const s = r.ok ? sessionOf(r.d) : null;
      // (Supabase down is not a wrong code; its other refusals in plain words, a wrong code when it says nothing Coder knows.)
      if (!s && (r.ok || r.status >= 500)) return json({ error: "Sign-in could not be reached. Try again." }, 502);
      if (!s) return json({ error: why(r.d, WRONG_CODE) }, r.status === 429 ? 429 : 401);
      // (An account deleted from the app can't sign in again: no proof for it. 2026-12-19.)
      if (await accountDeleted(env, s.user.id)) return json({ error: DELETED_WORDS, deleted: true }, 403);
      // (A blocked one can't either, and is told so. 2026-12-29. Storage that can't be read: nobody comes in just now.)
      if (await accountBlocked(env, s.user.id)) return json({ error: BLOCKED_WORDS, blocked: true }, 403);
      // THE PROOF that this session was made through the code step here.
      const proof = await proofFor(env, sessionIdOf(s.access_token));
      if (!proof) return json({ error: "Sign-in did not finish. Try again." }, 502);
      // A right code: the count starts again.
      await clearCodeCount(env, email);
      await afterCode(env, s, { remember }).catch(() => {});
      return json({ ok: true, session: s, proof });
    }
    if (action === "refresh") {
      const rt = typeof body.refresh_token === "string" ? body.refresh_token : "";
      if (!rt || rt.length > 512) return json({ error: "no session" }, 400);
      const r = await gotrue("token?grant_type=refresh_token", { refresh_token: rt });
      const s = r.ok ? sessionOf(r.d) : null;
      // ONLY SUPABASE'S REFUSAL ENDS THE SESSION. Busy (429, a rate limit) or down
      // (5xx) only means "not now": the page keeps the session and tries again
      // later (the audit, 2026-11-06, after review).
      const ended = r.status >= 400 && r.status < 500 && r.status !== 429;
      if (!s) return json(ended ? { error: "the session ended", ended: true } : { error: "The session could not be renewed. Try again in a minute.", ended: false }, ended ? 401 : 502);
      if (await accountDeleted(env, s.user.id)) return json({ error: "the session ended", ended: true }, 401);
      if (await accountBlocked(env, s.user.id)) return json({ error: BLOCKED_WORDS, ended: true, blocked: true }, 401);
      // THE PROOF CARRIES OVER (the audit, 2026-11-06): Supabase keeps a session's
      // id when it refreshes it, so a proof valid for the new token is handed back;
      // any other is left out (and the page signs in again).
      const keep = await proofOk(env, sessionIdOf(s.access_token), body.proof);
      return json({ ok: true, session: s, ...(keep ? { proof: body.proof } : {}) });
    }
    if (action === "logout") {
      const h = request.headers.get("authorization") || "";
      const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
      // SUPABASE'S REAL ANSWER (L-server-16; Claude Code's /logout "retr[ies] revoking the login, and ... say[s] where to
      // revoke it if the server doesn't confirm"): tried again once when it is down or out of reach; a session already gone
      // (401/403/404) counts as signed out.
      if (!token) return json({ ok: true });
      let r = await gotrue("logout", {}, token).catch(() => null);
      if (!r || r.status >= 500) r = await gotrue("logout", {}, token).catch(() => null);
      // (Every session is over: its devices get no notifications from here. Only when Supabase took the token: then it says whose it is. 2026-12-31.)
      if (r && r.ok) await forgetDevices(env, String(claimsOf(token).sub || "")).catch((e) => console.log("coder: devices after sign-out: " + String((e && e.name) || e)));
      if (r && (r.ok || r.status === 401 || r.status === 403 || r.status === 404)) return json({ ok: true });
      return json({ ok: true, revoked: false, status: r ? r.status : 0 });
    }
  } catch {
    return json({ error: "Sign-in could not be reached. Try again." }, 502);
  }
  return json({ error: "not found" }, 404);
}
