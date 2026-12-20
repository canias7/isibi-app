// THE EMAIL RULE (2026-12-19, found live on the test copy: "a@b..com" was sent a code). One rule in three places: this
// file is the Worker's (coder-signin.mjs), and the same function, letter for letter, is in the desktop app's sign-in card
// (coder/desktop/voice-signin.js) and the website's sign-in (coder/public/auth.js); coder/test/email-rule-1219.test.mjs
// checks the three are the same text and runs one table of good and bad addresses through each.
//   • the name before @: letters (any language), digits and !#$%&'*+/=?^_`{|}~- , with dots between, never first, last
//     or two together; at most 64 characters;
//   • the domain: two or more labels of letters, digits and hyphens (no hyphen first or last, at most 63 each), ending in
//     2-24 letters;
//   • no spaces, no control characters, no quotes; at most 254 characters in all.
// Spaces around it are trimmed and it is lower-cased; "" when it isn't an email.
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

export { cleanEmail };
