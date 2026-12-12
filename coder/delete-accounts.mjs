// DELETE EVERY CODER ACCOUNT'S DATA (owner, 2026-12-12: delete all Coder accounts and all their data, every person).
// Run by .github/workflows/delete-accounts.yml, modelled on delete-cloud-chats.mjs:
//
//   node delete-accounts.mjs list     prints counts per category and per person, bytes and sample keys (the default; changes nothing)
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
//   3. share links coder-shared/... and sent feedback coder-feedback/... (each names a person's uid).
// It keeps: Coder's app-wide config (KEEP: the push key pair coder/push/vapid.json), any loose file at the top of coder/,
// and every key outside coder/, coder-shared/ and coder-feedback/ (the old app's site files are never listed).

export const PREFIXES = ["coder/", "coder-shared/", "coder-feedback/"];
/** App-wide config: not about a person, kept. */
export const KEEP = new Set(["coder/push/vapid.json"]);
/** Coder's own top-level folders under coder/: everything in them is per person (keyed by uid, email, login or repo). */
export const PERSON_DIRS = new Set(["review", "people", "push", "logins", "signin-codes", "signin-sends", "page-links", "page-invites", "page-wakes", "trigger-hooks", "trigger-gh", "trigger-due", "running-jobs", "background-watch", "autofix-watch", "cron-due", "github-jobs", "github-threads", "github-branches", "gh-auto-repos", "gloopy-hooks", "gloopy-due", "oauth", "fly-machines", "fly-spares"]);

/** Which category a key falls in: { category, uid? } or null (kept). */
export function classify(key) {
  if (typeof key !== "string" || KEEP.has(key)) return null;
  if (key.startsWith("coder-shared/")) return { category: "coder-shared" };
  if (key.startsWith("coder-feedback/")) return { category: "coder-feedback" };
  const p = key.split("/");
  if (p[0] !== "coder" || p.length < 3 || !p[1]) return null; // a loose file at the top of coder/, or not Coder's
  if (PERSON_DIRS.has(p[1])) return { category: "coder/" + p[1] };
  return { category: "person folders", uid: p[1] };
}

/** What would be deleted. `sizes`: optional { key: bytes }. Returns { all, kept, categories, people, bytes }. */
export function plan(keys, sizes = {}) {
  const all = [], kept = [], categories = {}, people = {};
  let bytes = 0;
  for (const k of [...new Set(keys)].sort()) {
    const c = classify(k);
    if (!c) { kept.push(k); continue; }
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
  const p = plan(objs.map((o) => o.key), sizes);
  const mb = (n) => (n / 1048576).toFixed(2) + " MB";
  log(objs.length + " keys under " + PREFIXES.join(", "));
  for (const [c, v] of Object.entries(p.categories).sort()) log(c + ": " + v.keys + " keys, " + mb(v.bytes) + "\n" + v.sample.map((k) => "    " + k).join("\n"));
  log("People (coder/<uid>/): " + Object.keys(p.people).length);
  for (const [u, v] of Object.entries(p.people).sort()) log("  " + u + ": " + v.keys + " keys, " + mb(v.bytes));
  log("Kept: " + p.kept.length + (p.kept.length ? "\n" + p.kept.slice(0, 15).map((k) => "    " + k).join("\n") : ""));
  log("In all: " + p.all.length + " keys, " + mb(p.bytes) + " to delete.");
  if (mode !== "delete") { log("List only: nothing was deleted."); return { deleted: 0, failed: 0, plan: p }; }
  if (confirm !== "DELETE") { log("::error::Delete runs only when the box says DELETE. Nothing was deleted."); return { refused: true, deleted: 0, failed: 0, plan: p }; }
  let deleted = 0, failed = 0;
  for (const k of p.all) { if (await b.remove(k).catch(() => false)) deleted++; else { failed++; log("::warning::not deleted: " + k); } }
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
