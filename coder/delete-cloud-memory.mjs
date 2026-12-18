// DELETE THE OLD CLOUD MEMORY (owner, 2026-12-16: "Yes delete it, the stuff in the cloud"). Local chats keep their memory on
// the person's own computer now (~/.coder/, the folder's CODER.md and .coder/), so what the cloud chats kept in Coder's
// storage can go. Run by .github/workflows/delete-cloud-memory.yml, modelled on delete-cloud-chats.mjs and delete-accounts.mjs:
//
//   node delete-cloud-memory.mjs list     per account: keys and bytes in memory/ and instructions/, sample key names
//                                          (never an object's contents); the default, changes nothing
//   node delete-cloud-memory.mjs delete   deletes them (the workflow runs this only when its box says DELETE)
//
// Same approach as the other buttons: Cloudflare's R2 REST API with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID
// (never printed), the bucket gofarther-coder. Nothing is deployed for it.
//
// What it deletes (`plan` below, tested in test/delete-cloud-memory-1216.test.mjs), for every account folder coder/<uid>/:
//   1. the old auto memory: coder/<uid>/memory/... (each repository's <slug>.md index and <slug>.files.json topic files;
//      src/coder-routes.mjs memoryKey, memoryFilesKey);
//   2. the personal instructions and rules from the Memory page: coder/<uid>/instructions/... (CODER.md, rules.json and
//      edited.json; src/coder-memory.mjs personalKey, personalRulesKey, personalEditedKey).
// It never touches anything else: chats (local or cloud), settings, workflows, environments, connectors, GitHub links,
// plugins, pages, Gloopy's data (its notes coder/<uid>/gloopy/<id>.md and its rules too), Coder's top-level folders.
// coder/<uid>/rules/<folder>.json is listed but KEPT: those are the permission rules (Always allow / Ask / Never, the
// working folders and trust) for each folder, and local chats still read them (src/coder-routes.mjs rulesOf, rulesScope).

import { TOP_DIRS } from "./delete-cloud-chats.mjs";
import { PERSON_DIRS, r2, shortUid } from "./delete-accounts.mjs";

export { r2 };
export const PREFIX = "coder/";
/** What goes: an account's folders that held the cloud memory. */
export const GONE_DIRS = ["memory", "instructions"];
/** Listed so the owner sees them, never deleted: the permission rules local chats still use. */
export const SHOWN_DIRS = ["rules"];
/** Coder's own top-level folders: never a person's (both lists, so a folder either knows is refused). */
const NOT_PEOPLE = new Set([...TOP_DIRS, ...PERSON_DIRS]);

/** A uid as printed: its start only (shared with delete-accounts.mjs and delete-cloud-chats.mjs since 2026-12-18). */
export { shortUid };

/** Which account folder a key falls in: { uid, dir } for coder/<uid>/<dir>/<something>, or null. */
export function classify(key) {
  if (typeof key !== "string") return null;
  const p = key.split("/");
  if (p[0] !== "coder" || p.length < 4 || !p[1] || !p[3] || NOT_PEOPLE.has(p[1])) return null;
  if (!GONE_DIRS.includes(p[2]) && !SHOWN_DIRS.includes(p[2])) return null;
  return { uid: p[1], dir: p[2] };
}

/**
 * What would be deleted. `sizes`: optional { key: bytes }. Returns { all, bytes, people, shown }:
 * all (the keys to delete, once each), people ({ uid: { memory|instructions|rules: { keys, bytes, sample } } }),
 * shown (the rules/ keys: listed, kept).
 */
export function plan(keys, sizes = {}) {
  const all = [], shown = [], people = {};
  let bytes = 0;
  for (const k of [...new Set(keys)].sort()) {
    const c = classify(k);
    if (!c) continue;
    const n = Number(sizes[k]) || 0;
    const d = ((people[c.uid] ||= {})[c.dir] ||= { keys: 0, bytes: 0, sample: [] });
    d.keys++; d.bytes += n; if (d.sample.length < 5) d.sample.push(k);
    if (GONE_DIRS.includes(c.dir)) { all.push(k); bytes += n; } else shown.push(k);
  }
  return { all, bytes, people, shown };
}

/** Run it: mode "list" or "delete" (delete only with confirm === "DELETE"). `log` prints names and sizes, never contents. */
export async function run(b, mode, confirm, log = console.log) {
  const objs = await b.list(PREFIX);
  const p = plan(objs.map((o) => o.key), Object.fromEntries(objs.map((o) => [o.key, o.size])));
  const kb = (n) => (n / 1024).toFixed(1) + " KB";
  const short = (k) => { const x = k.split("/"); x[1] = shortUid(x[1]); return x.join("/"); };
  log(objs.length + " keys under " + PREFIX);
  log("Accounts with cloud memory: " + Object.keys(p.people).length);
  for (const [u, dirs] of Object.entries(p.people).sort()) {
    log("  " + shortUid(u) + ":");
    for (const d of [...GONE_DIRS, ...SHOWN_DIRS]) {
      const v = dirs[d];
      if (!v) continue;
      log("    " + d + "/: " + v.keys + " keys, " + kb(v.bytes) + (SHOWN_DIRS.includes(d) ? " (kept: permission rules, not memory)" : "") + "\n" + v.sample.map((k) => "      " + short(k)).join("\n"));
    }
  }
  log("Kept, listed only: " + p.shown.length + " permission-rule keys in rules/.");
  log("In all: " + p.all.length + " keys, " + kb(p.bytes) + " to delete.");
  if (mode !== "delete") { log("List only: nothing was deleted."); return { deleted: 0, failed: 0, plan: p }; }
  if (confirm !== "DELETE") { log("::error::Delete runs only when the box says DELETE. Nothing was deleted."); return { refused: true, deleted: 0, failed: 0, plan: p }; }
  let deleted = 0, failed = 0;
  for (const k of p.all) { if (await b.remove(k).catch(() => false)) deleted++; else { failed++; log("::warning::not deleted: " + short(k)); } }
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
