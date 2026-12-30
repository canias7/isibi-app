// DELETE EVERY CODER ACCOUNT'S DATA (owner, 2026-12-12: delete all Coder accounts and all their data, every person).
// Run by .github/workflows/delete-accounts.yml, modelled on delete-cloud-chats.mjs:
//
//   node delete-accounts.mjs list     prints counts per category and per person and bytes (the default; changes nothing)
//   node delete-accounts.mjs delete   deletes them (the workflow runs this only when its box says DELETE)
//
// Same approach as delete-cloud-chats.mjs: Cloudflare's R2 REST API with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
// Sign-in accounts in Supabase are deleted separately; this is Coder's own storage, the bucket gofarther-coder.
//
// What it deletes (`plan` below, tested in test/delete-accounts-1212.test.mjs):
//   1. every person's folder coder/<uid>/...: all chats (local records and cloud), settings, instructions, memory, plugins,
//      skills, profile (me.json, me-photo), voice counters, connector tokens, GitHub links, environments, Gloopy's data;
//   2. every per-person record in Coder's top-level folders (PERSON_DIRS): people, logins, sign-in codes and sends, push
//      subscriptions, page links/invites/wakes, triggers, cron, running jobs and watches, GitHub jobs/threads/branches and
//      auto-repos index, code review settings and results, Gloopy's hooks and timers, sign-in (oauth) flows, Fly leftovers;
//   3. share records coder-shared/<id>.json ({ uid, id }: a shared chat or onboarding guide) whose record names an account,
//      and sent feedback coder-feedback/... (each names a person's uid);
//   4. every account's connectors (2026-12-26): connectors/<uid>.json, connectors/<uid>-settings.json, connectors/<uid>/...
//      the sign-ins begun, connectors/pending/..., and the chats' sessions, connectors/sessions/... (names of exactly these shapes: CONNECTOR_KEY).
// It keeps: Coder's app-wide config (KEEP: the push key pair coder/push/vapid.json), any loose file at the top of coder/,
// coder-shared/'s sub-folders (2026-12-18: the voice samples coder-shared/voice-samples/, made by coder-voice-live.mjs and
// paid to make again, are app-wide), the marks of accounts deleted from the app (coder/deleted/, 2026-12-19), a share record that can't be read or names no account, and every key outside
// coder/, coder-shared/, coder-feedback/ and those of connectors/ (the old app's site files are never listed).
//
// PUBLIC LOGS (2026-12-18): the workflow's log is public, so nothing printed holds a full uid, a chat id, a page link, an
// invite token or any other key's secret part: counts, bytes, shortened uids (shortUid) and masked keys (maskKey) only.

// (The list of what an account's data is, and what is kept, is in src/coder-account-scope.mjs since 2026-12-19: the desktop
// app's own "Delete account" uses the same list for one account. Re-exported here for this script's tests.)
import { PREFIXES, KEEP, PERSON_DIRS, SHARED_RECORD, CONNECTOR_KEY, DELETED_DIR, BLOCKED_DIR } from "./src/coder-account-scope.mjs";
export { PREFIXES, KEEP, PERSON_DIRS, SHARED_RECORD, DELETED_DIR, BLOCKED_DIR };

/** A uid (or any id) as printed in a public log: its start only. */
export const shortUid = (uid) => (String(uid).length > 8 ? String(uid).slice(0, 8) + "…" : String(uid));

/**
 * A key as printed in a public log: Coder's own folder names as they are, a person's uid and every name below it cut short,
 * and the names in Coder's top-level folders, coder-shared/ and coder-feedback/ (page links, invite tokens, sign-in codes,
 * share ids...) hidden.
 */
export function maskKey(key) {
  const p = String(key).split("/");
  if (p[0] === "coder-shared" || p[0] === "coder-feedback") return p.length > 2 ? p.slice(0, -1).join("/") + "/…" : p[0] + "/…";
  if (p[0] !== "coder" || p.length < 3) return p.length > 1 ? p[0] + "/…" : "…";
  if (PERSON_DIRS.has(p[1]) || p[1] === DELETED_DIR || p[1] === BLOCKED_DIR) return "coder/" + p[1] + "/…";
  return ["coder", shortUid(p[1]), ...(p.length > 3 ? [shortUid(p[2])] : []), ...p.slice(p.length > 3 ? 3 : 2)].join("/");
}

/** Which category a key falls in: { category, uid? } or null (kept). */
export function classify(key) {
  if (typeof key !== "string" || KEEP.has(key)) return null;
  if (key.startsWith("coder-shared/")) return SHARED_RECORD.test(key) ? { category: "coder-shared" } : null;
  if (key.startsWith("coder-feedback/")) return { category: "coder-feedback" };
  if (key.startsWith("connectors/")) return CONNECTOR_KEY.test(key) ? { category: "connectors" } : null;
  const p = key.split("/");
  if (p[0] !== "coder" || p.length < 3 || !p[1]) return null; // a loose file at the top of coder/, or not Coder's
  if (p[1] === DELETED_DIR) return null; // (a deleted account's mark: kept, so it can't sign in again; 2026-12-19)
  if (p[1] === BLOCKED_DIR) return null; // (a blocked account's mark: kept, so deleting its data doesn't open it again; 2026-12-29)
  if (PERSON_DIRS.has(p[1])) return { category: "coder/" + p[1] };
  return { category: "person folders", uid: p[1] };
}

/**
 * What would be deleted. `sizes`: optional { key: bytes }. `sharedOwners`: optional { "coder-shared/<id>.json": uid }, the uid
 * each share record names (read by `run`); when given, a share record goes only if it names an account (a non-empty uid).
 * Returns { all, kept, categories, people, bytes }.
 */
export function plan(keys, sizes = {}, sharedOwners = null) {
  const all = [], kept = [], categories = {}, people = {};
  let bytes = 0;
  for (const k of [...new Set(keys)].sort()) {
    const c = classify(k);
    if (!c) { kept.push(k); continue; }
    if (c.category === "coder-shared" && sharedOwners) { const u = sharedOwners[k]; if (typeof u !== "string" || !u) { kept.push(k); continue; } }
    all.push(k);
    const n = Number(sizes[k]) || 0;
    bytes += n;
    const cat = (categories[c.category] ||= { keys: 0, bytes: 0, sample: [] });
    cat.keys++; cat.bytes += n; if (cat.sample.length < 5) cat.sample.push(k);
    if (c.uid) { const u = (people[c.uid] ||= { keys: 0, bytes: 0 }); u.keys++; u.bytes += n; }
  }
  return { all, kept, categories, people, bytes };
}

// ── THE BUCKET, THROUGH CLOUDFLARE'S REST API ──
export function r2(account, token, bucket, fetchFn = fetch) {
  const base = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/r2/buckets/" + encodeURIComponent(bucket) + "/objects";
  const h = { authorization: "Bearer " + token };
  const objectUrl = (key) => base + "/" + key.split("/").map(encodeURIComponent).join("/");
  return {
    /** Every key under a prefix, with its size: [{ key, size }]. */
    async list(prefix) {
      const out = [];
      let cursor = "";
      for (let i = 0; i < 100000; i++) {
        const q = new URLSearchParams({ prefix, per_page: "1000" });
        if (cursor) q.set("cursor", cursor);
        const r = await fetchFn(base + "?" + q, { headers: h });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j || j.success === false) throw new Error("listing " + prefix + " failed (" + r.status + ")");
        for (const o of j.result || []) if (o && typeof o.key === "string") out.push({ key: o.key, size: Number(o.size) || 0 });
        const info = j.result_info || {};
        if (!info.is_truncated || !info.cursor) break;
        cursor = info.cursor;
      }
      return out;
    },
    /** A small JSON record (a share record's { uid, id }); null when it can't be read. */
    async readJson(key) {
      const r = await fetchFn(objectUrl(key), { headers: h });
      if (!r.ok) return null;
      try { return JSON.parse(await r.text()); } catch { return null; }
    },
    async remove(key) {
      const r = await fetchFn(objectUrl(key), { method: "DELETE", headers: h });
      return r.ok || r.status === 404;
    },
  };
}

/** Run it: mode "list" or "delete" (delete only with confirm === "DELETE"). `log` prints. */
export async function run(b, mode, confirm, log = console.log) {
  const objs = [];
  for (const p of PREFIXES) objs.push(...(await b.list(p)));
  const sizes = Object.fromEntries(objs.map((o) => [o.key, o.size]));
  // Each share record's uid, when the bucket can read it (a record that can't be read is kept).
  let owners = null;
  if (typeof b.readJson === "function") {
    owners = {};
    for (const o of objs) if (SHARED_RECORD.test(o.key)) { const r = await b.readJson(o.key).catch(() => null); owners[o.key] = r && typeof r.uid === "string" ? r.uid : ""; }
  }
  const p = plan(objs.map((o) => o.key), sizes, owners);
  const mb = (n) => (n / 1048576).toFixed(2) + " MB";
  log(objs.length + " keys under " + PREFIXES.join(", "));
  for (const [c, v] of Object.entries(p.categories).sort()) log(c + ": " + v.keys + " keys, " + mb(v.bytes));
  log("People (coder/<uid>/): " + Object.keys(p.people).length);
  for (const [u, v] of Object.entries(p.people).sort()) log("  " + shortUid(u) + ": " + v.keys + " keys, " + mb(v.bytes));
  log("Kept: " + p.kept.length + (p.kept.length ? "\n" + p.kept.slice(0, 15).map((k) => "    " + maskKey(k)).join("\n") : ""));
  log("In all: " + p.all.length + " keys, " + mb(p.bytes) + " to delete.");
  if (mode !== "delete") { log("List only: nothing was deleted."); return { deleted: 0, failed: 0, plan: p }; }
  if (confirm !== "DELETE") { log("::error::Delete runs only when the box says DELETE. Nothing was deleted."); return { refused: true, deleted: 0, failed: 0, plan: p }; }
  let deleted = 0, failed = 0;
  for (const k of p.all) { if (await b.remove(k).catch(() => false)) deleted++; else { failed++; log("::warning::not deleted: " + maskKey(k)); } }
  log("Deleted " + deleted + " keys." + (failed ? " " + failed + " could not be deleted: press again." : ""));
  return { deleted, failed, plan: p };
}

async function main() {
  const mode = process.argv[2] === "delete" ? "delete" : "list";
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, CONFIRM } = process.env;
  const bucket = process.env.BUCKET || "gofarther-coder";
  if (!token || !account) { console.log("::error::CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed."); process.exit(1); }
  console.log("Bucket " + bucket);
  const r = await run(r2(account, token, bucket), mode, CONFIRM);
  if (r.refused || r.failed) process.exit(1);
}

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) main().catch((e) => { console.log("::error::" + String((e && e.message) || e)); process.exit(1); });
