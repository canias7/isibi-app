// SIGN-IN IN PLAIN WORDS (2026-12-20, found live in the desktop app against the test copy: a wrong email code showed
// Supabase's own "Token has expired or is invalid"). Supabase's sign-in errors are never shown as Supabase words them: this
// turns each one Coder knows into plain words, and "" for anything else (the Worker then says its own fallback). One
// function in three places, like the email rule: this file is the Worker's (coder-signin.mjs, coder-twofactor.mjs), and the
// same function, letter for letter, is in the desktop app's sign-in card (coder/desktop/voice-signin.js) and the website's
// sign-in (coder/public/auth.js), as a safety net for an answer from an older Worker. coder/test/signin-words-1220.test.mjs
// checks the three are the same text.
// Supabase answers a wrong code and a code that has run out the same way (error_code "otp_expired", "Token has expired or is
// invalid"), so both get the wrong-code words.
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

/** Every word of a Supabase error answer, for plainSigninError: its code first, then its message. */
function supabaseErrorText(d) {
  if (!d || typeof d !== "object") return "";
  return ["error_code", "error", "error_description", "msg", "message"].map((k) => (typeof d[k] === "string" ? d[k] : "")).filter(Boolean).join(" ").slice(0, 600);
}

export { plainSigninError, supabaseErrorText };
