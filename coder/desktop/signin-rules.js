// SIGNING IN, THE RULES WITH NO SCREEN (2026-12-19): what an email and a code must look like, and the server's errors in plain words.
// The session is account.js; the card is the page's own (coder/public/auth.js).
"use strict";

const CODE_LEN = 6;
const PROVIDERS = Object.freeze(["google", "github", "apple"]);

/** The email as it is sent: trimmed and lower case, or "" when it isn't one. The same rule, letter for letter, as the
 *  Worker's (coder/src/coder-email.mjs) and the website's (coder/public/auth.js), 2026-12-19: "a@b..com" is not one. */
// EMAIL-RULE-START
function cleanEmail(s) {
  const e = String(s == null ? "" : s).trim().toLowerCase();
  if (!e || e.length > 254) return "";
  const at = e.lastIndexOf("@");
  if (at < 1 || at > 64) return "";
  const atom = "[\\p{L}\\p{M}0-9!#$%&'*+/=?^_`{|}~-]+", label = "[\\p{L}\\p{M}0-9](?:[\\p{L}\\p{M}0-9-]{0,61}[\\p{L}\\p{M}0-9])?";
  const rule = new RegExp("^" + atom + "(?:\\." + atom + ")*@(?:" + label + "\\.)+\\p{L}{2,24}$", "u");
  return rule.test(e) ? e : "";
}
// EMAIL-RULE-END
/** Supabase's sign-in errors in plain words, "" for anything else. The same function, letter for letter, as the Worker's
 *  (coder/src/coder-signin-words.mjs) and the website's (coder/public/auth.js), 2026-12-20: the Worker already says them
 *  plainly; this is a safety net for an answer from an older Worker. */
// SIGNIN-WORDS-START
function plainSigninError(raw) {
  const s = String(raw == null ? "" : raw).toLowerCase().replace(/\s+/g, " ").trim();
  if (!s) return "";
  const secs = /request this after (\d+) seconds?/.exec(s);
  if (secs) { const n = Math.max(1, Number(secs[1])); return "Wait " + n + (n === 1 ? " second" : " seconds") + ", then send a new code."; }
  if (/totp|mfa_verification_failed|mfa_challenge_expired|mfa_factor_not_found/.test(s)) return "That code didn't work. Enter the newest code from your authenticator app.";
  if (/session_not_found|session from session_id|refresh token not found|invalid refresh token|invalid jwt|bad_jwt/.test(s)) return "Sign in again.";
  if (/otp_expired|token has expired|expired or is invalid|invalid or has expired|invalid otp|invalid token|token not found|user not found|invalid login|otp has expired/.test(s)) return "That code isn't right. Check it, or send a new one.";
  if (/rate limit|rate_limit|too many requests|over_request|over_email_send|over_sms_send/.test(s)) return "Too many codes right now. Wait a few minutes, then try again.";
  if (/email_not_confirmed|email not confirmed/.test(s)) return "This email isn't confirmed yet. Send a new code and enter it.";
  if (/email_address_invalid|unable to validate email|email address .*is invalid|invalid format/.test(s)) return "Enter a valid email.";
  if (/user_banned|user is banned/.test(s)) return "This account can't sign in.";
  if (/signup_disabled|otp_disabled|signups not allowed|email_provider_disabled|email logins are disabled|email_address_not_authorized|address not authorized/.test(s)) return "Sign-in by email isn't open to this address.";
  if (/error sending|smtp|unexpected_failure/.test(s)) return "The code could not be sent. Try again in a minute.";
  return "";
}
// SIGNIN-WORDS-END
/** Only the digits of what was typed or pasted, at most six ("482 913", "482-913" and "Code: 482913" all work). */
function digitsOf(s) { return String(s == null ? "" : s).replace(/\D+/g, "").slice(0, CODE_LEN); }
module.exports = { CODE_LEN, PROVIDERS, cleanEmail, plainSigninError, digitsOf };
