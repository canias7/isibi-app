// DELETE YOUR OWN ACCOUNT (owner, 2026-12-19: "let a person delete their own account from the app, the way Claude's account
// settings do"). The desktop app's Profile → Delete account asks here, with the person's sign-in:
//
//   POST /api/coder/account/delete   { confirm: "DELETE" }   → { ok, removed, signin: "deleted" | "blocked" }
//
// The usual checks first (coder-routes.mjs handleCoder: signed in through both steps, in CODER_USERS), then:
//   1. at most TRIES_MAX asks an hour per account (counted before anything else, a wrong confirmation too);
//   2. the typed confirmation must be exactly DELETE;
//   3. everything Coder keeps for THIS account only is deleted, with the same list as the workflow that deletes every
//      account (coder-account-scope.mjs, delete-accounts.mjs), narrowed to this one uid: its folder coder/<uid>/ (chats,
//      settings, memory, connectors and their sign-ins, plugins, profile, desktop sign-ins...), its records in Coder's
//      top-level folders (each found by the uid in its name, the uid it names inside, or the account's email), its
//      connectors (connectors/<uid>.json and what is beside it), the skills it sent to the Marketplace, its share records and its feedback. A record that several accounts share (a repository's list of who follows it) loses only
//      this account's entry. App-wide config, the voice samples and every other account's data are never touched;
//   4. the account's mark is kept (coder/deleted/<uid>.json, a uid and a time), so it can't sign in or call Coder again;
//   5. every session of the account is ended (Supabase's logout, scope global) and its desktop credentials stop working (they
//      need coder/<uid>/desktop-installs.json, gone with the folder);
//   6. the sign-in user itself is deleted from Supabase when the Worker has SUPABASE_SERVICE_KEY (Supabase's admin API).
//      Without it the sign-in user stays in Supabase, refused by the mark (step 4): "blocked".
// Files and chat folders on the person's computer are never reached from here.
import { eraseAlerts } from "./alerts-db.mjs";
import { closePlan } from "./plan-stripe.mjs";
import { PERSON_DIRS, SHARED_RECORD, CONNECTOR_KEY, ACCOUNT_ID, deletedKey } from "./coder-account-scope.mjs";
import { personKey } from "./coder-artifact-share.mjs";
import { codeCountKeyOf, sendCountKeyOf, mfaCountKeyOf } from "./coder-auth.mjs";
import { unseal, cancelGithub, githubReady } from "./coder-github.mjs";
import { signInsHeld } from "./coder-mcp.mjs";
import { cancelLetGo } from "./connector-signout.mjs";
import { SESSIONS, openSessions } from "./connector-sessions.mjs";
import { openDone } from "./signin-records.mjs";
import { leaveMarket, marketKeys } from "./skill-market.mjs";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const JSON_TYPE = { httpMetadata: { contentType: "application/json" } };
/** The word to type. */
export const CONFIRM_WORD = "DELETE";
/** Asks per account per hour. */
export const TRIES_MAX = 5;
export const TRIES_WINDOW_MS = 60 * 60 * 1000;
/** At most this many shared records read to find the account's (the rest are left; a second ask finds them). */
export const READS_MAX = 5000;
const triesKey = (uid) => "coder/" + uid + "/account-delete-tries.json";

async function listAll(bucket, prefix) {
  const out = [];
  let cursor;
  for (let i = 0; i < 10000; i++) {
    const page = await bucket.list({ prefix, ...(cursor ? { cursor } : {}), limit: 1000 });
    for (const o of (page && page.objects) || []) if (o && typeof o.key === "string") out.push(o.key);
    if (!page || !page.truncated || !page.cursor) break;
    cursor = page.cursor;
  }
  return out;
}
async function readJson(bucket, key) {
  try { const o = await bucket.get(key); if (!o) return null; return JSON.parse(await o.text()); } catch { return null; }
}
/** Whether a record is this account's by what it says inside. */
export function names(rec, uid) {
  if (!rec || typeof rec !== "object" || Array.isArray(rec)) return false;
  if (rec.uid === uid || rec.owner === uid || rec.u === uid) return true;
  return !!(rec.session && rec.session.user && rec.session.user.id === uid);
}
/** A record several accounts share, without this account: the record to write back, `null` to delete it, or `undefined`
 *  when it doesn't list this account at all. */
export function without(rec, uid) {
  if (Array.isArray(rec)) {
    if (!rec.some((x) => x && typeof x === "object" && x.uid === uid)) return undefined;
    const left = rec.filter((x) => !(x && typeof x === "object" && x.uid === uid));
    return left.length ? left : null;
  }
  if (rec && typeof rec === "object" && Array.isArray(rec.uids)) {
    if (!rec.uids.includes(uid)) return undefined;
    const left = rec.uids.filter((u) => u !== uid);
    return left.length ? { ...rec, uids: left } : null;
  }
  return undefined;
}

/** The keys that are this account's by their name alone: its folder, and its connectors beside it. (The trailing / keeps "abc"
 *  from matching "abcd/".) */
async function ownKeys(bucket, uid) {
  const apps = (await listAll(bucket, "connectors/" + uid)).filter((k) => { const m = CONNECTOR_KEY.exec(k); return !!m && (m[1] || m[2]) === uid; });
  // (And its chats' sessions with their apps: connector-sessions.mjs.)
  // (And what it sent to the Marketplace: its records, their files and marks. skill-market.mjs.)
  return [...(await listAll(bucket, "coder/" + uid + "/")), ...apps, ...(await listAll(bucket, SESSIONS + uid + "/")), ...(await marketKeys(bucket, uid))];
}

/**
 * What to do for one account: { remove: [keys], rewrite: { key: record } }. Reads the bucket; changes nothing.
 * `email`: the account's email (its people record and sign-in counts are named from it).
 */
export async function planFor(env, bucket, uid, email = "") {
  if (!ACCOUNT_ID.test(String(uid || ""))) throw new Error("not an account id");
  const remove = new Set(), rewrite = {};
  // 1. Its own folder and its connectors.
  const own = new Set(await ownKeys(bucket, uid));
  for (const k of own) remove.add(k);
  // 2. Its records in Coder's top-level folders.
  const byName = new Set(), two = await mfaCountKeyOf(env, uid);
  if (two) byName.add(two);
  const e = String(email || "").trim().toLowerCase();
  if (e) {
    byName.add(await personKey(e));
    for (const k of [await codeCountKeyOf(env, e), await sendCountKeyOf(env, e)]) if (k) byName.add(k);
  }
  let reads = 0;
  const reviews = [];
  for (const dir of PERSON_DIRS) {
    // (Known by name alone, above: most of what is there are other people's files, which are never read for this.)
    if (dir === "skill-market") continue;
    const top = "coder/" + dir + "/";
    for (const k of await listAll(bucket, top)) {
      if (dir === "review") reviews.push(k);
      if (byName.has(k) || k.slice(top.length).includes(uid)) { remove.add(k); continue; }
      if (reads >= READS_MAX) continue;
      reads++;
      // (A sign-in begun or finished is sealed.)
      const raw = await readJson(bucket, k), rec = dir === "oauth" ? await openDone(env, raw) : raw;
      if (names(rec, uid)) { remove.add(k); continue; }
      const w = without(rec, uid);
      if (w === null) remove.add(k); else if (w !== undefined) rewrite[k] = w;
    }
  }
  // (What was found in the pull requests of a repository whose reviews are its own: such a record names only the repository.)
  for (const k of reviews) { const m = /^coder\/review\/(?:prs|jobs)\/(.+)__\d+\.json$/.exec(k); if (m && remove.has("coder/review/repos/" + m[1] + ".json")) remove.add(k); }
  // (A connector's sign-in it began and never finished: whose it is stands in its sealed box.)
  const begun = new Set();
  for (const k of await listAll(bucket, "connectors/pending/")) {
    if (!CONNECTOR_KEY.test(k) || reads >= READS_MAX) continue;
    reads++;
    const p = await unseal(env, ((await readJson(bucket, k)) || {}).box).catch(() => null);
    if (p && p.uid === uid) { begun.add(k); remove.add(k); }
  }
  // 3. Its share records and its feedback.
  for (const k of await listAll(bucket, "coder-shared/")) {
    if (!SHARED_RECORD.test(k) || reads >= READS_MAX) continue;
    reads++;
    if (names(await readJson(bucket, k), uid)) remove.add(k);
  }
  for (const k of await listAll(bucket, "coder-feedback/")) {
    if (reads >= READS_MAX) continue;
    reads++;
    const r = await readJson(bucket, k);
    if (names(r, uid)) remove.add(k);
    // (Somebody else's report about a skill of this account: theirs stays, without whose skill it was.)
    else if (r && r.skill && r.skill.uid === uid) rewrite[k] = { ...r, skill: { id: r.skill.id, name: r.skill.name } };
  }
  // (Never anything outside the account's own data: a last check on every key.)
  for (const k of [...remove]) if (!(own.has(k) || begun.has(k) || k.startsWith("coder-shared/") || k.startsWith("coder-feedback/") || [...PERSON_DIRS].some((d) => k.startsWith("coder/" + d + "/")))) remove.delete(k);
  return { remove: [...remove].sort(), rewrite };
}

/** The keys deleted, 1000 at a time; → how many could not be. */
async function removeAll(bucket, keys) {
  let failed = 0;
  for (let i = 0; i < keys.length; i += 1000) {
    const part = keys.slice(i, i + 1000);
    try { await bucket.delete(part); } catch { for (const k of part) { try { await bucket.delete(k); } catch { failed++; } } }
  }
  return failed;
}

/** One more ask counted for this account: true when it may go on. */
async function takeTry(bucket, uid, now) {
  let c = await readJson(bucket, triesKey(uid));
  if (!c || !Number.isFinite(c.n) || !Number.isFinite(c.since) || now - c.since >= TRIES_WINDOW_MS) c = { n: 0, since: now };
  if (c.n >= TRIES_MAX) return false;
  await bucket.put(triesKey(uid), JSON.stringify({ n: c.n + 1, since: c.since }), JSON_TYPE);
  return true;
}

/**
 * POST /api/coder/account/delete. `user` is the signed-in account ({ id, email }), already checked by handleCoder.
 * deps: { fetchFn, now }.
 */
export async function accountDeleteRoute(request, env, bucket, user, { fetchFn = fetch, now = Date.now(), teams = null, later = null } = {}) {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  const uid = user && typeof user.id === "string" ? user.id : "";
  if (!ACCOUNT_ID.test(uid)) return json({ error: "sign in first" }, 401);
  if (!(await takeTry(bucket, uid, now))) return json({ error: "Too many tries. Wait an hour, then try again.", limit: true }, 429);
  let body = {};
  try { body = (await request.json()) || {}; } catch { body = {}; }
  if (!body || body.confirm !== CONFIRM_WORD) return json({ error: "Type DELETE to confirm." }, 400);

  // (`teams`, src/team-routes.mjs: an Owner hands over first. Only once all of this is sure do they leave any team: there is no way back in.)
  const no = teams ? await teams.may() : null;
  if (no) return json({ error: no }, 409);
  // ITS PLAN ENDS FIRST (2026-12-25, plan-stripe.mjs): nobody is charged for an account that is gone. Not told: nothing is deleted.
  try { if (teams) await teams.draft({ fetchFn }); await closePlan(env, uid, { fetchFn }); }
  catch { return json({ error: "Your plan could not be cancelled just now, so nothing was deleted. Try again in a minute." }, 502); }
  const late = teams ? await teams.leave() : null;
  if (late) return json({ error: late }, 409);
  const p = await planFor(env, bucket, uid, user.email), signedIn = await signInsHeld(bucket, uid).catch(() => new Map()), end = await openSessions(env, bucket, uid, { fetchFn }), hub = await readJson(bucket, "coder/" + uid + "/github.json");
  // ITS SKILLS LEAVE THE MARKETPLACE FIRST: nobody can add one from then on. Who had added one keeps their copy.
  try { await leaveMarket(bucket, uid); } catch { return json({ error: "Some of your data could not be deleted. Try again in a minute." }, 502); }
  for (const [k, v] of Object.entries(p.rewrite)) { try { await bucket.put(k, JSON.stringify(v), JSON_TYPE); } catch { /* left: a second ask tries again */ } }
  let failed = await removeAll(bucket, p.remove);
  if (failed) failed = await removeAll(bucket, p.remove); // (once more: deleting a key that is already gone is fine)
  // (Its alerts, in their database: after the old files, which they would be taken in from again. alerts-db.mjs.)
  if (!failed) await eraseAlerts(env, uid).catch(() => { failed = 1; });
  if (failed) return json({ error: "Some of your data could not be deleted. Try again in a minute." }, 502);
  // The mark: from now on this account is refused everywhere (coder-account-scope.mjs accountDeleted).
  await bucket.put(deletedKey(uid), JSON.stringify({ at: now }), JSON_TYPE);
  // (Its connectors' sign-ins, gone from here: cancelled at their services too, without waiting for them. 2026-12-29.)
  { const out = Promise.all([cancelLetGo(env, signedIn, new Map(), { fetchFn, first: end(true) }), hub && hub.box && githubReady(env) ? cancelGithub(env, hub, fetchFn) : false]); if (later) later(out); }
  // (Anything the app wrote while this ran: its own keys once more, now that nothing more can be written.)
  await ownKeys(bucket, uid).then((keys) => removeAll(bucket, keys)).catch(() => 0);
  // (And a skill approved in that same moment.)
  await leaveMarket(bucket, uid).catch(() => 0);
  await eraseAlerts(env, uid).catch(() => 0);

  // Every session ended, everywhere (Supabase's logout with scope global ends all of the account's renewal tokens).
  const h = request.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (token && env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    try { await fetchFn(env.SUPABASE_URL + "/auth/v1/logout?scope=global", { method: "POST", headers: { apikey: env.SUPABASE_ANON_KEY, authorization: "Bearer " + token, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10000) }); } catch { /* the mark refuses it anyway */ }
  }
  // The sign-in user itself, when the Worker may (SUPABASE_SERVICE_KEY, Supabase's admin API); otherwise refused by the mark.
  let signin = "blocked";
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) {
    try {
      const r = await fetchFn(env.SUPABASE_URL + "/auth/v1/admin/users/" + encodeURIComponent(uid), { method: "DELETE", headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: "Bearer " + env.SUPABASE_SERVICE_KEY }, signal: AbortSignal.timeout(10000) });
      if (r.ok || r.status === 404) signin = "deleted";
    } catch { /* blocked by the mark */ }
  }
  return json({ ok: true, removed: p.remove.length, signin });
}
