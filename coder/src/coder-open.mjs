// WHO CODER IS OPEN TO, in one place (2026-12-24): the emails in CODER_USERS, with commas; the word "everyone" on that list
// opens it to any account, new ones too. An empty list is nobody. Sign-in's own limits (coder-signin.mjs) and each account's
// daily calls (coder-local.mjs) hold either way.
export const EVERYONE = "everyone";
export const emailsOf = (raw) => String(raw || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
/** Whether this email may use Coder. */
export function openToEmail(env, email) {
  const e = String(email || "").trim().toLowerCase();
  if (!e || !e.includes("@")) return false;
  const on = emailsOf(env && env.CODER_USERS);
  return on.includes(EVERYONE) || on.includes(e);
}
