// WHAT AN ACCOUNT'S DATA IS, IN CODER'S BUCKET (gofarther-coder). One list, used by both ways of deleting it:
//   - delete-accounts.mjs (the workflow that deletes EVERY account's data, owner 2026-12-12), and
//   - coder-account-delete.mjs (a person deleting their OWN account from the desktop app's Profile, owner 2026-12-19).
// Moved here from delete-accounts.mjs on 2026-12-19 so the Worker can use it (that script also runs `main()` with Node's
// `process`, which a Worker does not have).
//
// An account's data:
//   1. its folder coder/<uid>/...: all chats (local records and cloud), settings, instructions, memory, plugins, skills,
//      profile (me.json, me-photo), voice counters, connector tokens, GitHub links, environments, desktop sign-ins
//      (desktop-installs.json), Gloopy's data;
//   2. its records in Coder's top-level folders (PERSON_DIRS): people, logins, sign-in codes and sends, push subscriptions,
//      page links/invites/wakes, triggers, cron, running jobs and watches, GitHub jobs/threads/branches and auto-repos index,
//      code review settings and results, Gloopy's hooks and timers, sign-in (oauth) flows, wrong two-step codes counted
//      (mfa-tries), Fly leftovers;
//   3. share records coder-shared/<id>.json ({ uid, id }) and sent feedback coder-feedback/... (each names a uid);
//   4. its connectors (2026-12-26; coder-mcp.mjs), which are kept beside coder/: connectors/<uid>.json (the list, with its
//      sealed sign-ins), connectors/<uid>-settings.json, connectors/<uid>/... (the Mates' own), and connectors/pending/<state>.json, a sign-in
//      begun (whose it is stands in its sealed box). Only names of exactly these shapes: CONNECTOR_KEY.
// Kept, always: Coder's app-wide config (KEEP: the push key pair coder/push/vapid.json), any loose file at the top of coder/,
// coder-shared/'s sub-folders (the voice samples coder-shared/voice-samples/ and how often each Marketplace
// skill was added, coder-shared/mate-market/: app-wide, no names), and every key outside coder/,
// coder-shared/, coder-feedback/ and those of connectors/ (the old app's site files). Also kept: the marks of deleted accounts, coder/deleted/
// (DELETED_DIR: a uid and a time, nothing else), which stop a deleted account signing in again.

export const PREFIXES = ["coder/", "coder-shared/", "coder-feedback/", "connectors/"];
/** App-wide config: not about a person, kept. */
export const KEEP = new Set(["coder/push/vapid.json"]);
/** Coder's own top-level folders under coder/: everything in them is per person (keyed by uid, email, login or repo). */
export const PERSON_DIRS = new Set(["review", "people", "teams", "team-erase", "team-sso", "push", "logins", "signin-codes", "signin-sends", "mfa-tries", "page-links", "page-invites", "page-wakes", "trigger-hooks", "trigger-gh", "trigger-due", "running-jobs", "background-watch", "autofix-watch", "cron-due", "github-jobs", "github-threads", "github-branches", "github-reviews-again", "gh-auto-repos", "gloopy-hooks", "gloopy-due", "gloopy-waiting", "gloopy-runs", "gloopy-erase", "gloopy-coder", "gloopy-mates", "gloopy-lines", "gloopy-watch", "gloopy-watch-gh", "gloopy-once", "alerts-kept", "cloud-waiting", "cloud-drop", "oauth", "fly-machines", "fly-spares"]);
/** Where a deleted account's mark is kept: coder/deleted/<uid>.json { at }. Never deleted by either way of deleting. */
export const DELETED_DIR = "deleted";
/** A share record at the top of coder-shared/ (sub-folders such as voice-samples/ are app-wide, kept). */
export const SHARED_RECORD = /^coder-shared\/[^/]+\.json$/;

/** A key of somebody's connectors: [1] or [2] is the account; neither for a sign-in begun (connectors/pending/). */
export const CONNECTOR_KEY = /^connectors\/(?:pending\/[^/]+\.json|([\w-]{16,80}?)(?:-settings)?\.json|([\w-]{16,80})\/[^/]+)$/;

/** An account id that is safe to put in a key: a Supabase uid (a UUID: letters, digits, - and _), never empty or
 *  short enough to turn up by chance inside another key's name. */
export const ACCOUNT_ID = /^[\w-]{16,80}$/;
/** Where a deleted account's mark is kept. */
export const deletedKey = (uid) => "coder/" + DELETED_DIR + "/" + uid + ".json";
/**
 * Whether this account was deleted from the app (its mark is in coder/deleted/). Such an account is refused everywhere: its
 * calls (coder-auth.mjs authUser), its code and its Google or GitHub sign-in (coder-signin.mjs, coder-oauth.mjs) and its
 * renewals. When storage can't be read it counts as not deleted (nobody is signed out for a storage hiccup).
 */
export async function accountDeleted(env, uid) {
  const bucket = env && env.CODER_BUCKET;
  if (!bucket || typeof uid !== "string" || !ACCOUNT_ID.test(uid)) return false;
  try { return !!(await bucket.get(deletedKey(uid))); } catch { return false; }
}
/** What a deleted account is told when it tries to sign in again. */
export const DELETED_WORDS = "This account was deleted.";
