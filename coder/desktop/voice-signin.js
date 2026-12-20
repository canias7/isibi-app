// SIGN-IN IN THE VOICE VIEW (owner, 2026-12-19: "the sign in will be through the voice, not through Coder"; voice first,
// stage 2). Signed out, the voice view shows one dark card over the desktop: Google, GitHub, or an email and then the 6-digit
// code we email. Once in, the card goes, the voice greets the person once, and Coder opens signed in with the same session.
// The rules with no screen, loaded twice: by the main process and the tests (require), and by the voice overlay (voice.html,
// as a plain script: window.VoiceSignin). The card itself is voice-card.js; the session is account.js (main process).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.VoiceSignin = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const CODE_LEN = 6;
  const PROVIDERS = Object.freeze(["google", "github"]);
  const PROVIDER_NAMES = Object.freeze({ google: "Google", github: "GitHub" });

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
   *  plainly; this is the card's safety net for an answer from an older Worker. */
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
  /** The six boxes after `text` was typed or pasted into box `at`: the digits fill from there on; the rest are kept. */
  function fillBoxes(boxes, at, text) {
    const out = Array.from({ length: CODE_LEN }, (_, i) => digitsOf((boxes || [])[i]).slice(0, 1));
    const d = digitsOf(text);
    let i = Math.max(0, Math.min(CODE_LEN - 1, Number(at) || 0));
    for (const c of d) { if (i >= CODE_LEN) break; out[i++] = c; }
    return { boxes: out, next: Math.min(i, CODE_LEN - 1), full: out.every((c) => c.length === 1) };
  }
  const codeOf = (boxes) => (boxes || []).map((c) => digitsOf(c).slice(0, 1)).join("");

  /**
   * THE CARD'S STEPS. "start": Google, GitHub, or the email. "code": the six boxes. "waiting": a provider's sign-in is open in
   * the browser ("Waiting for your browser…", Cancel). "mfa": two-factor (2026-12-19), the authenticator app's six digits.
   * "in": signed in, the card is gone. → the next step for an event.
   */
  const STEPS = Object.freeze(["start", "code", "waiting", "mfa", "in"]);
  function next(step, event) {
    const s = STEPS.includes(step) ? step : "start";
    switch (event) {
      case "sent": return s === "start" || s === "code" ? "code" : s;      // a code was emailed (or a new one)
      case "another": return s === "code" ? "start" : s;                    // Use another email
      case "restart": return s === "code" ? "start" : s;                    // the code's ticket ran out: back to the email
      case "browser": return s === "start" ? "waiting" : s;                 // Continue with Google / GitHub
      case "cancel": case "failed": return s === "waiting" ? "start" : s;   // Cancel, or the browser's sign-in didn't finish
      case "twofactor": return s === "in" ? s : "mfa";                      // signed in, but the authenticator app's code is needed
      case "signedin": return "in";
      case "signedout": return "start";
      default: return s;
    }
  }

  /** The first name of a profile or provider name ("Chris Smith" → "Chris"); "" when there is none. Never from the email. */
  function firstName(name) {
    const w = String(name == null ? "" : name).trim().split(/\s+/)[0] || "";
    return w.length <= 40 && !/[@<>{}]/.test(w) ? w : "";
  }
  /** The voice's one greeting after signing in (owner's words): by first name when known. */
  function greeting(first) {
    const f = firstName(first);
    return (f ? "Hi " + f + ", you're in." : "Hi, you're in.") + " What are we working on today?";
  }

  /** "Lost your phone? Contact us": the same contact as the Privacy page. */
  const CONTACT_PATH = "privacy#contact";
  return { CONTACT_PATH, CODE_LEN, PROVIDERS, PROVIDER_NAMES, cleanEmail, plainSigninError, digitsOf, fillBoxes, codeOf, STEPS, next, firstName, greeting };
});
