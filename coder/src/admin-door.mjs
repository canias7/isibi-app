/**
 * THE ADMIN SITE'S DOOR (2026-12-29). The admin site is another Worker with no storage, no keys and no database: all it can do is call the methods
 * below on this one, over a line inside Cloudflare that has no internet address (coder/entry.js, `AdminDoor`). So the list of methods is the whole
 * of what somebody who broke into that site could do or see: how things are, who has an account, the reports people sent, and blocking an account.
 * Never here: a chat's title or words, files, memory, connectors, keys, or the conversation added to a report.
 *
 * Each takes (env, one plain object) and answers { ok: true, … } or { ok: false, error: "plain words" }; none throws. Everything given is checked here
 * again, whatever the site checked. Everything stored that a person may have written is cut and cleaned on its way out.
 *
 * THE RECORD: coder-admin/log/<time, counted down>-<random>.json, one small file for each thing done, written BEFORE it is done: what can't be written
 * down isn't done. A second one says so when it then failed. Nothing here changes or deletes one, and the prefix is outside what the
 * workflows and an account's own deletion ever list (PREFIXES in coder-account-scope.mjs).
 *
 * WITH MANY ACCOUNTS (tried with 10,000) a call reads a bounded number of files, and answers a page and where to go on. A page may be short, or
 * empty, with more to come: `cursor` null is the only end.
 */
import { BLOCKED_DIR, blockedKey } from "./coder-account-scope.mjs";
import { personKey } from "./coder-artifact-share.mjs";
import { emailsOf } from "./coder-open.mjs";
import { getJson, putJson, readJson } from "./coder-store.mjs";
import { cleanEmail, team } from "./team-ledger.mjs";
import { listOf } from "./team-one.mjs";
import { isPlace } from "./team-place.mjs";
import { plansMode, planBy, teamsOn } from "./plan-config.mjs";
import { account } from "./plan-ledger.mjs";
import { gloopyCloudOf, TICK_KEY } from "./gloopy-cloud.mjs";
import { coderCloudOf } from "./coder-cloud.mjs";
import { skipMissed as skipMates } from "./gloopy-schedules.mjs";
import { skipMissed as skipCoder } from "./coder-schedules.mjs";
import { renewLines } from "./messages-config.mjs";

export const LOG_PREFIX = "coder-admin/log/";
export const NOTES = Object.freeze(["signed-in", "sign-in-refused", "passkey-added", "passkey-removed", "signed-out"]);
/** Pages of a list one call may go through (1,000 names each; about 100 when it gives the files' metadata too), and files it may read besides. */
export const PAGES = 20, READS = 300, ALL_PAGES = 240;
const WHY_MAX = 500, HEARD_MS = 3 * 60_000, WEEK = 7 * 86400_000, REPORTS = "coder-feedback/", PEOPLE = "coder/people/", BLOCKED = "coder/" + BLOCKED_DIR + "/";
const TROUBLE = "The app’s storage is having trouble. Try again in a minute.", ODD = "That request could not be read.", NOBODY = "No account has that id.";
const NOT_SET = "Nothing can be changed yet: the app does not know who its admins are (its setting ADMIN_EMAILS).", NOT_YOU = "Only an admin of the app can do that.";
/** An account's id: Supabase's own, a UUID, and no other shape. */
const UID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, REPORT_ID = /^fbr_[0-9a-f]{8,40}$/;

/** A mistake told as it is (never thrown out of a method). */
class Told extends Error {}
const told = (words) => { throw new Told(words); };
const door = (f) => async (env, args, how = {}) => {
  try {
    if (!env || !env.CODER_BUCKET) told("The app’s storage is not set up.");
    return { ok: true, ...(await f(env, given(args), how)) };
  } catch (e) {
    if (e instanceof Told) return { ok: false, error: e.message };
    console.log("admin door: " + String((e && e.name) || "error") + " " + String((e && e.code) || ""));
    return { ok: false, error: TROUBLE };
  }
};

// ── WHAT IS GIVEN ── (each field read once, as its own plain value: nothing inherited, no object, no function)
const given = (x) => {
  if (x === undefined || x === null) return {};
  if (typeof x !== "object" || Array.isArray(x)) return told(ODD);
  const out = Object.create(null);
  for (const k of ["q", "cursor", "limit", "uid", "why", "by", "state", "id", "done", "what"]) {
    const d = Object.getOwnPropertyDescriptor(x, k), v = d ? d.value : undefined;
    if (v === undefined || v === null) continue;
    if (!["string", "number", "boolean"].includes(typeof v) || (typeof v === "string" && v.length > 4000)) told(ODD);
    out[k] = v;
  }
  return out;
};
// (Control and format characters: line breaks that aren't there, and marks that turn the reading order round.)
const line = (t, max) => String(typeof t === "string" ? t.slice(0, max * 4) : "").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max).toWellFormed();
const text = (t, max) => String(typeof t === "string" ? t.slice(0, max * 2) : "").replace(/\r\n?/g, "\n").replace(/[^\n\t\P{C}]|[\p{Zl}\p{Zp}]/gu, " ").trim().slice(0, max).toWellFormed();
const time = (t) => (typeof t === "number" && Number.isFinite(t) && t > 0 && t < 8.64e15 ? Math.floor(t) : null);
const uploaded = (o) => time(Number(new Date((o && o.uploaded) || 0)));
const accountId = (a) => (typeof a.uid === "string" && UID.test(a.uid) ? a.uid : told("That is not an account id."));
const reportId = (a) => (typeof a.id === "string" && REPORT_ID.test(a.id) ? a.id : told("That is not a report’s id."));
const pageSize = (a) => { if (a.limit === undefined) return 50; return Number.isInteger(a.limit) && a.limit >= 1 && a.limit <= 50 ? a.limit : told("A page holds 1 to 50."); };
const cursorOf = (a, rx) => { if (a.cursor === undefined) return ""; return typeof a.cursor === "string" && rx.test(a.cursor) ? a.cursor : told("That page can’t be found. Start again from the first one."); };
const whyOf = (a) => { const w = typeof a.why === "string" ? line(a.why, WHY_MAX + 1) : ""; return !w ? told("Say why: it goes on the record.") : w.length > WHY_MAX ? told("Say why in at most " + WHY_MAX + " characters.") : w; };

// ── WHO MAY ──
const adminsOf = (env) => emailsOf(env.ADMIN_EMAILS).filter((e) => cleanEmail(e) === e);
/** For a change: an admin by the app's own setting, or nothing is done. */
const byOf = (env, a) => {
  const list = adminsOf(env), by = typeof a.by === "string" ? cleanEmail(a.by) : "";
  if (!list.length) told(NOT_SET);
  return by && list.includes(by) ? by : told(NOT_YOU);
};
/** For a look: whoever the site names must be an admin (one it doesn't name is let look). */
const mayLook = (env, a) => { if (a.by !== undefined && adminsOf(env).length) byOf(env, a); };

// ── THE RECORD ──
const LAST = 9_999_999_999_999;
const random = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** Written once and never over another one. Answers its id. */
async function record(env, { by, what, target = null, why = null }, now) {
  for (let i = 0; i < 5; i++) {
    const id = String(LAST - now).padStart(13, "0") + "-" + random();
    const wrote = await env.CODER_BUCKET.put(LOG_PREFIX + id + ".json", JSON.stringify({ at: now, by, what, target, why }), { httpMetadata: { contentType: "application/json" }, onlyIf: new Headers({ "if-none-match": "*" }) });
    if (wrote !== null) return id;
  }
  throw new Error("record");
}
/** What was written down could not be done: said too. (That can fail with the same storage; the first line then stands alone, and the answer says it failed.) */
const failed = (env, line, now) => record(env, line, now).catch(() => console.log("admin door: a failure could not be written down"));

// ── PEOPLE ──
/**
 * Who an account is stands in coder/people/<hash of the email>.json (coder-artifact-share.mjs rememberPerson), written the first time it uses Coder. Its
 * uid, email and times are in the file's own metadata too, so a list gives them; a file from before that is read, at most READS for one call.
 */
async function* everybody(bucket, { after = "", budget, part = "" }) {
  let cursor, startAfter = after ? PEOPLE + after + ".json" : undefined;
  do {
    if (budget.pages-- <= 0) return void (budget.out = true);
    const page = await bucket.list({ prefix: PEOPLE + part, include: ["customMetadata"], ...(cursor ? { cursor } : startAfter ? { startAfter } : {}) });
    const old = (page.objects || []).filter((o) => !(o.customMetadata && o.customMetadata.uid)), read = new Map();
    for (const o of page.objects || []) {
      const at = o.key.slice(PEOPLE.length, -5), m = o.customMetadata || {};
      if (m.uid) { yield { at, ...personIn({ uid: m.uid, email: decoded(m.email) }, m, o) }; continue; }
      if (!read.has(o.key)) {
        // (Twenty at a time.)
        const some = old.slice(old.indexOf(o), old.indexOf(o) + 20);
        if ((budget.reads -= some.length) < 0) return void (budget.out = true);
        await Promise.all(some.map(async (x) => read.set(x.key, await getJson(bucket, x.key, null).catch((e) => { if (e.code === "bad") return null; throw e; }))));
      }
      yield { at, ...personIn(read.get(o.key), {}, o) };
    }
    cursor = page.truncated ? page.cursor : undefined; startAfter = undefined;
  } while (cursor);
}
/**
 * All of them at once, for looking one up, searching and counting: { list, whole }. The names are hashes, so the sixteen first letters are as many equal
 * parts, listed six at a time. Kept for twenty seconds (`fresh`: a few seconds). `whole` false: there are more than one call may read (about 20,000).
 */
const kept = new WeakMap(), KEEP_MS = 20_000, FRESH_MS = 3000;
async function everyone(bucket, { fresh = false } = {}) {
  const had = kept.get(bucket);
  if (had && Date.now() - had.at < (fresh ? FRESH_MS : KEEP_MS)) return had;
  const budget = { pages: ALL_PAGES, reads: READS }, parts = [..."0123456789abcdef"], got = new Map();
  await Promise.all(Array.from({ length: 6 }, async () => { for (let d; (d = parts.shift()); ) { const l = []; for await (const p of everybody(bucket, { budget, part: d })) if (p.uid) l.push(p); got.set(d, l); } }));
  const all = { at: Date.now(), list: [...got.keys()].sort().flatMap((d) => got.get(d)), whole: !budget.out };
  if (all.whole) kept.set(bucket, all);
  return all;
}
const decoded = (s) => { try { return decodeURIComponent(String(s || "")); } catch { return ""; } };
const personIn = (rec, m, o) => (rec && typeof rec.uid === "string" && UID.test(rec.uid) && !isPlace(rec.uid)
  ? { uid: rec.uid, email: line(rec.email, 254), firstSeenAt: time(Number(m.first)) || uploaded(o), lastSeenAt: time(Number(m.seen)) } : { uid: "" });
/** One person by their address, or null. */
async function byEmail(bucket, email) {
  const key = await personKey(email), o = await bucket.get(key);
  if (!o) return null;
  let rec = null; try { rec = JSON.parse(await o.text()); } catch { return null; }
  const p = personIn(rec, o.customMetadata || {}, o);
  return p.uid ? p : null;
}
/** The people behind some account ids: Map uid → person. Their own profile says the address when it has it; else the list is gone through. */
async function byIds(bucket, uids, how) {
  const left = new Set([...uids].filter((u) => typeof u === "string" && UID.test(u) && !isPlace(u))), out = new Map();
  await Promise.all([...left].map(async (uid) => {
    const prof = await getJson(bucket, "coder/" + uid + "/profile.json", null).catch(() => null), email = prof ? cleanEmail(prof.email) : "", p = email ? await byEmail(bucket, email) : null;
    if (p && p.uid === uid) { out.set(uid, p); left.delete(uid); }
  }));
  if (left.size) for (const p of (await everyone(bucket, how)).list) if (left.has(p.uid)) out.set(p.uid, p);
  return out;
}
const markOf = async (bucket, uid) => { const m = (await readJson(bucket, blockedKey(uid)).catch((e) => { if (e.code === "bad") return { value: {} }; throw e; })).value; return m && typeof m === "object" ? m : null; };
const blockedOf = (m) => (m ? { at: time(m.at), why: line(m.why, WHY_MAX) } : null);
const shown = async (env, p) => {
  const [mark, l] = await Promise.all([markOf(env.CODER_BUCKET, p.uid), listOf(env.CODER_BUCKET, p.uid).catch(() => ({ teams: [] }))]);
  return { uid: p.uid, email: p.email, firstSeenAt: p.firstSeenAt, lastSeenAt: p.lastSeenAt, blocked: blockedOf(mark), team: teamsOn(env) && l.teams.length > 0 && (await placesOf(env, p.uid, l.teams).then((x) => x.length > 0, () => true)) };
};
/** An account's places in teams, as they are now. */
async function placesOf(env, uid, ids) {
  if (!teamsOn(env)) return [];
  const teams = ids || (await listOf(env.CODER_BUCKET, uid)).teams;
  const got = await Promise.all(teams.filter((t) => /^[0-9a-f]{12}$/.test(t)).slice(0, 50).map((id) => team(env, id, "member", { uid })));
  return got.map((r) => r.person && r.person.place).filter(isPlace);
}

/** One account whole: counts and yes or no, nothing it wrote. */
async function wholePerson(env, uid, { fetchFn } = {}) {
  const bucket = env.CODER_BUCKET, prefix = "coder/" + uid + "/";
  let p = (await byIds(bucket, [uid], { fresh: true })).get(uid) || null, chats = 0, some = false, last = null, cursor, pages = 0;
  do {
    const page = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects || []) {
      some = true; const rest = o.key.slice(prefix.length);
      if (/^[a-z0-9][a-z0-9-]{2,60}\/meta\.json$/.test(rest)) chats++;
      if (rest === "desktop-installs.json" || rest.startsWith("local-calls/")) last = Math.max(last || 0, uploaded(o) || 0) || null;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && ++pages < PAGES);
  if (!p && !some && !(await markOf(bucket, uid))) return null;
  p = p || { uid, email: "", firstSeenAt: null, lastSeenAt: null };
  const has = async (link) => { const s = link ? await link.status(uid).catch(() => null) : null; return s && typeof s.state === "string" ? s.state !== "none" : null; };
  const how = fetchFn ? { fetchFn } : {};
  const [base, mates, coder, plan] = await Promise.all([shown(env, { ...p, lastSeenAt: Math.max(p.lastSeenAt || 0, last || 0) || null }), has(gloopyCloudOf(env, how)), has(coderCloudOf(env, how)), planOf(env, uid)]);
  return { ...base, chats: cursor ? null : chats, computers: { mates, coder }, plan };
}
async function planOf(env, uid) {
  if (plansMode(env) === "off") return null;
  const v = (await account(env, uid, "view").catch(() => null) || {}).view;
  if (!v) return null;
  if (v.state === "free") return "Free of charge";
  const p = v.plan ? planBy(v.plan) : null, name = p ? p.name : v.plan === "team" ? "Team" : "";
  return ["active", "ending", "past_due"].includes(v.state) && name ? name + (v.state === "ending" ? " (ends soon)" : v.state === "past_due" ? " (payment late)" : "") : "None";
}

/** How many files a prefix has, or null when there are more than one call may count. `of(o)`: only these. */
async function count(bucket, prefix, of) {
  let n = 0, cursor, pages = 0;
  do {
    if (pages++ >= PAGES) return null;
    const page = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects || []) if (of(o)) n++;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return n;
}

// ── THE METHODS ──
/** How things are. */
export const overview = door(async (env, a, { now = Date.now() } = {}) => {
  mayLook(env, a);
  const bucket = env.CODER_BUCKET;
  const people = async () => {
    const { list, whole } = await everyone(bucket), first = new Map(list.map((p) => [p.uid, p.firstSeenAt]));
    if (!whole) return { total: await count(bucket, PEOPLE, () => true), newWeek: null };
    return { total: first.size, newWeek: [...first.values()].includes(null) ? null : [...first.values()].filter((t) => now - t < WEEK).length };
  };
  const reports = async () => { const l = await reportList(bucket); return l.whole ? { open: l.list.filter((r) => !r.done).length, total: l.list.length } : { open: null, total: null }; };
  const [who, blocked, sent, tick] = await Promise.all([people(), count(bucket, BLOCKED, (o) => !isPlace(o.key.slice(BLOCKED.length, -5))), reports(), getJson(bucket, TICK_KEY, null)]);
  const set = !!(gloopyCloudOf(env) || coderCloudOf(env)), heard = time(Number(tick && tick.at));
  return { people: { ...who, blocked }, reports: sent, cloud: { set, lastHeardAt: heard, on: set && heard !== null && now - heard < HEARD_MS }, plans: plansMode(env), teams: teamsOn(env) ? "on" : "off", at: now };
});

/** People, a page at a time, in the order of their files (no order a person would know). */
export const people = door(async (env, a) => {
  mayLook(env, a);
  const bucket = env.CODER_BUCKET, limit = pageSize(a), after = cursorOf(a, /^[0-9a-f]{64}$/), q = a.q === undefined ? "" : typeof a.q === "string" ? line(a.q, 255).toLowerCase() : told(ODD);
  if (q.length > 254) told("That is too long to look for.");
  const page = (list, cursor) => Promise.all(list.map((p) => shown(env, p))).then((l) => ({ people: l, cursor }));
  // (A whole address, or an account's id: only that one.)
  if (q && !after) {
    const one = cleanEmail(q) ? await byEmail(bucket, q) : null;
    if (one) return page([one], null);
    const p = UID.test(q) ? (await byIds(bucket, [q])).get(q) : null;
    if (p) return page([p], null);
  }
  // (Looking for a part of an address: in all of them, or, with more than one call may read, as far as it gets.)
  const all = q ? await everyone(bucket) : null, budget = { pages: PAGES, reads: READS - 60 }, from = all && all.whole ? all.list.filter((p) => p.at > after) : everybody(bucket, { after, budget });
  const out = []; let last = after, more = false;
  for await (const p of from) {
    const fits = p.uid && (!q || p.email.toLowerCase().includes(q));
    if (fits && out.length === limit) { more = true; break; }
    last = p.at; if (fits) out.push(p);
  }
  return page(out, (more || budget.out) && /^[0-9a-f]{64}$/.test(last) ? last : null);
});

/** One account: counts only. */
export const person = door(async (env, a, how) => { mayLook(env, a); return { person: (await wholePerson(env, accountId(a), how)) || told(NOBODY) }; });

/**
 * BLOCK: written down, then its mark (once: of two at the same moment one wins, and the other is told), then one for each of its places in teams. What it
 * had running is put to sleep and its open Messages lines are closed after that; were that to fail, the next minute's tick does it.
 */
export const block = door(async (env, a, { now = Date.now(), later, ...how } = {}) => {
  const by = byOf(env, a), uid = accountId(a), why = whyOf(a), bucket = env.CODER_BUCKET;
  if (isPlace(uid)) told("That is a place in a team, not an account.");
  // (Never an admin's own, by any way it is known: the address on the account, or the account behind an admin's address.)
  const [who, prof, mine] = await Promise.all([wholePerson(env, uid, how), getJson(bucket, "coder/" + uid + "/profile.json", null), Promise.all(adminsOf(env).map((e) => byEmail(bucket, e)))]);
  if (!who) told(NOBODY);
  if ([who.email, prof && prof.email].some((e) => adminsOf(env).includes(cleanEmail(e))) || mine.some((p) => p && p.uid === uid)) told("This is an admin’s own account. It can’t be blocked.");
  let mark = await markOf(bucket, uid);
  const places = await placesOf(env, uid).catch(() => null);
  const missing = async (list) => { const got = await Promise.all(list.map((p) => markOf(bucket, p))); return list.filter((_, i) => !got[i]); };
  if (mark && places && !(await missing(places)).length) told("This account is blocked already.");
  const entry = await record(env, { by, what: "block", target: uid, why }, now);
  const no = async (reason, words) => { await failed(env, { by, what: "block-failed", target: uid, why: reason }, now); return told(words); };
  if (!mark) {
    const value = { at: now, why, entry, places: places || [] };
    let wrote;
    try { wrote = await bucket.put(blockedKey(uid), JSON.stringify(value), { httpMetadata: { contentType: "application/json" }, onlyIf: new Headers({ "if-none-match": "*" }) }); }
    catch { wrote = undefined; }
    // (No answer, or somebody else's was there first: looked at.)
    if (!wrote) {
      const is = await markOf(bucket, uid).catch(() => undefined);
      if (is === undefined) return no("Storage did not answer. It may or may not be blocked.", "It isn’t known whether that worked: the app’s storage did not answer. Look at the account again in a minute.");
      if (!is) return no("Storage did not take it.", TROUBLE);
      if (is.entry !== entry) return no("It was blocked already.", "This account is blocked already.");
    }
    mark = value;
  } else if (places) await putJson(bucket, blockedKey(uid), { ...mark, places: [...new Set([...(Array.isArray(mark.places) ? mark.places : []), ...places])] });
  const put = await Promise.all((places || []).map((p) => putJson(bucket, blockedKey(p), { at: now, of: uid }).then(() => true, () => false)));
  const after = Promise.all([rest(env, [uid, ...(places || [])], how), ...(places || []).map((p) => renewLines(env, p.slice(0, 8) + p.slice(9, 13)))]).catch(() => {});
  if (typeof later === "function") later(after); else await after;
  if (!places || put.includes(false)) return no("The account is blocked. Its place in a team is not yet.", "The account is blocked, but its place in a team is not yet. Press Block again.");
  return { person: { ...who, blocked: { at: time(mark.at), why: line(mark.why, WHY_MAX) } } };
});
/** Their computers in the cloud sleep now, not in a minute. */
const rest = (env, uids, { fetchFn } = {}) => Promise.all([gloopyCloudOf(env, fetchFn ? { fetchFn } : {}), coderCloudOf(env, fetchFn ? { fetchFn } : {})].filter(Boolean).flatMap((link) => uids.map(async (uid) => { const s = await link.status(uid); if (s && s.state !== "none") await link.renew(uid, "rest"); }))).catch(() => {});

/** UNBLOCK: written down; what came due meanwhile is passed over, so it does not all start at once; then the marks go. Everything else is as it was. */
export const unblock = door(async (env, a, { now = Date.now(), ...how } = {}) => {
  const by = byOf(env, a), uid = accountId(a), why = whyOf(a), bucket = env.CODER_BUCKET;
  if (isPlace(uid)) told("That is a place in a team, not an account.");
  const mark = await markOf(bucket, uid);
  if (!mark) told("This account isn’t blocked.");
  await record(env, { by, what: "unblock", target: uid, why }, now);
  try {
    const places = [...new Set([...(Array.isArray(mark.places) ? mark.places : []), ...(await placesOf(env, uid).catch(() => []))])].filter(isPlace);
    for (const id of [uid, ...places]) { await skipMates(bucket, id, now); await skipCoder(bucket, id, now); }
    // (The account's own mark last: until it is gone, all of it stays shut.)
    for (const p of places) await bucket.delete(blockedKey(p));
    await bucket.delete(blockedKey(uid));
  } catch (e) {
    await failed(env, { by, what: "unblock-failed", target: uid, why: "Storage did not take it. The account is still blocked." }, now);
    throw e;
  }
  return { person: { ...((await wholePerson(env, uid, how).catch(() => null)) || { uid, email: "", firstSeenAt: null, lastSeenAt: null, team: false, chats: null, computers: { mates: null, coder: null }, plan: null }), blocked: null } };
});

// ── REPORTS ── (what people send with "Send feedback"; whether one is done is a file beside it, so what they wrote is never rewritten)
const doneKey = (id) => REPORTS + id + ".done.json", reportKey = (id) => REPORTS + id + ".json";
/** Every report by its file's own time, newest first: [{ id, at, done }]. `whole` false: there are more than one call may go through. */
async function reportList(bucket) {
  const all = new Map(), done = new Set(); let cursor, pages = 0;
  do {
    if (pages++ >= PAGES) return { list: [], whole: false };
    const page = await bucket.list({ prefix: REPORTS, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects || []) { const m = /^(fbr_[0-9a-f]{8,40})(\.done)?\.json$/.exec(o.key.slice(REPORTS.length)); if (m && m[2]) done.add(m[1]); else if (m) all.set(m[1], uploaded(o) || 0); }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { list: [...all].map(([id, at]) => ({ id, at, done: done.has(id) })).sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1)), whole: true };
}
const reportOut = (id, r, done, people) => ({ id, at: time(Number(r.at)), title: line(r.title, 200), area: line(r.area, 80), email: (people.get(r.uid) || {}).email || null, uid: typeof r.uid === "string" && UID.test(r.uid) ? r.uid : "", done, hasConversation: Array.isArray(r.transcript) && r.transcript.length > 0 });
const readReport = async (bucket, id) => { const r = await getJson(bucket, reportKey(id), null).catch((e) => { if (e.code === "bad") return null; throw e; }); return r && typeof r === "object" ? r : null; };
const wholeReport = async (env, id) => {
  const bucket = env.CODER_BUCKET, r = await readReport(bucket, id);
  if (!r) told("That report isn’t there any more.");
  const [mark, who] = await Promise.all([bucket.get(doneKey(id)), byIds(bucket, [r.uid])]), v = r.env && typeof r.env === "object" ? r.env : {};
  return { ...reportOut(id, r, !!mark, who), details: text(r.details, 8000), version: line(v.version, 100), os: line(v.os, 200), model: line(v.model, 80) };
};
export const reports = door(async (env, a) => {
  mayLook(env, a);
  const bucket = env.CODER_BUCKET, limit = pageSize(a), state = a.state === undefined ? "open" : a.state, cur = cursorOf(a, /^\d{1,14}-fbr_[0-9a-f]{8,40}$/);
  if (!["open", "done", "all"].includes(state)) told(ODD);
  const { list, whole } = await reportList(bucket);
  if (!whole) told("There are more reports than can be shown here.");
  const at = Number(cur.split("-")[0]), id = cur.slice(cur.indexOf("-") + 1), rest = list.filter((r) => (state === "all" || r.done === (state === "done")) && (!cur || r.at < at || (r.at === at && r.id < id)));
  const page = rest.slice(0, limit), got = await Promise.all(page.map((r) => readReport(bucket, r.id))), who = await byIds(bucket, new Set(got.filter(Boolean).map((r) => r.uid))), end = page.at(-1);
  return { reports: page.map((r, i) => (got[i] ? reportOut(r.id, got[i], r.done, who) : null)).filter(Boolean), cursor: rest.length > limit ? end.at + "-" + end.id : null };
});
export const report = door(async (env, a) => { mayLook(env, a); return { report: await wholeReport(env, reportId(a)) }; });
export const reportDone = door(async (env, a, { now = Date.now() } = {}) => {
  const by = byOf(env, a), id = reportId(a), bucket = env.CODER_BUCKET;
  if (typeof a.done !== "boolean") told(ODD);
  const r = await wholeReport(env, id);
  if (r.done === a.done) return { report: r };
  await record(env, { by, what: a.done ? "report-done" : "report-open", target: id }, now);
  // (With the uid: it goes with the report when its account is deleted.)
  try { if (a.done) await putJson(bucket, doneKey(id), { uid: r.uid, at: now }); else await bucket.delete(doneKey(id)); }
  catch (e) { await failed(env, { by, what: "report-failed", target: id, why: "Storage did not take it." }, now); throw e; }
  return { report: { ...r, done: a.done } };
});

// ── WHAT WAS DONE ──
/** The record, newest first. (A person's address is looked up as it is now, not kept here: it goes when their account does.) */
export const history = door(async (env, a) => {
  mayLook(env, a);
  const bucket = env.CODER_BUCKET, limit = pageSize(a), cur = cursorOf(a, /^\d{13}-[0-9a-f]{16}$/);
  const page = await bucket.list({ prefix: LOG_PREFIX, limit: limit + 1, ...(cur ? { startAfter: LOG_PREFIX + cur + ".json" } : {}) });
  const ids = (page.objects || []).map((o) => o.key.slice(LOG_PREFIX.length, -5)), now = ids.slice(0, limit);
  const got = await Promise.all(now.map((id) => getJson(bucket, LOG_PREFIX + id + ".json", null).catch((e) => { if (e.code === "bad") return {}; throw e; })));
  const who = await byIds(bucket, new Set(got.map((e) => e && e.target).filter((t) => typeof t === "string" && !REPORT_ID.test(t))));
  const entries = now.map((id, i) => { const e = got[i] || {}; return { id, at: time(e.at) || time(LAST - Number(id.slice(0, 13))), by: line(e.by, 254), what: line(e.what, 40), target: typeof e.target === "string" ? line(e.target, 80) : null, targetEmail: (who.get(e.target) || {}).email || null, why: typeof e.why === "string" ? line(e.why, WHY_MAX) : null }; });
  return { entries, cursor: ids.length > limit || page.truncated ? now.at(-1) || null : null };
});
/** The site's own events. (Somebody refused is written down by the address they came with, or none.) */
export const note = door(async (env, a, { now = Date.now() } = {}) => {
  if (!NOTES.includes(a.what)) told("That is not something the record takes.");
  const by = typeof a.by === "string" ? cleanEmail(a.by) : "";
  if (!by && a.what !== "sign-in-refused") told("Say who.");
  await record(env, { by, what: a.what }, now);
  return {};
});

/** Every method there is. The entrypoint has these and nothing else (coder/entry.js; test/admin-door-1229.test.mjs holds the two together). */
export const METHODS = Object.freeze({ overview, people, person, block, unblock, reports, report, reportDone, history, note });
