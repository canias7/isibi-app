// DELETE THE CLOUD CHATS' DATA (owner, 2026-12-03: "just dont use cloudfare for the vm", and delete "anything that required
// fly.io"). Run by .github/workflows/delete-cloud-chats.yml:
//
//   node delete-cloud-chats.mjs list     prints counts and a few masked sample keys of what would go (the default; changes nothing)
//   node delete-cloud-chats.mjs delete   deletes them, only with CONFIRM=DELETE (the workflow passes its box, 2026-12-18)
//
// PUBLIC LOGS (2026-12-18): the workflow's log is public, so sample keys are printed through maskKey (uids and chat ids
// cut short, share ids and the names in Coder's top-level folders hidden).
//
// It talks to the R2 bucket through Cloudflare's own REST API (list, get and delete objects), with the
// CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID the other buttons use: no Worker route, no new key, nothing deployed.
//
// What it deletes (`plan` below, tested in test/delete-cloud-chats-1203.test.mjs):
//   1. every cloud chat: coder/<uid>/<chat>/... for each coder/<uid>/<chat>/meta.json whose record is a chat (its "id" is
//      <chat>) and is NOT marked where: "local" (Gloopy's chat, gloopy-main, is a cloud chat too); all its files go: events,
//      messages, transcripts, changes, checkpoints, pictures, live saves and the rest under that folder;
//   2. that chat's records elsewhere: its share link (coder-shared/<chat>.json naming it), its running-job and
//      background-command watches (coder/running-jobs/<uid>__<chat>__<turn>.json, coder/background-watch/<uid>__<chat>.json);
//   3. Fly-only records: coder/fly-machines/ (machine records and their ".making" locks from claimMaking), coder/fly-spares/
//      (spare machines and spares/claimed/), and each setup copy's record coder/<uid>/environments/<id>.cache.json.
// It never touches a local chat, or an account's own files (instructions, rules, memory, workflows, environments, connector
// tokens, GitHub links, Gloopy's settings and vault, plugins, pages): those are never inside a chat's folder, and the
// account folders below are refused by name even if one ever held a meta.json.
// (The old cloud memory, coder/<uid>/memory/ and instructions/, has its own button since 2026-12-16:
// delete-cloud-memory.mjs. This one still never touches it.)

import { maskKey } from "./delete-accounts.mjs";

/** An account's own folders: never a chat, whatever they hold. */
export const ACCOUNT_DIRS = new Set(["instructions", "rules", "memory", "workflows", "environments", "env", "artifacts", "gloopy", "plugin-zips", "newchat", "local-calls", "voice", "mate-voice", "mcp", "connectors", "github", "skills", "plugins", "mate-skill-files", "mate-skill-staged"]);
/** Coder's own folders at the top of coder/: never a person's. */
export const TOP_DIRS = new Set(["review", "people", "push", "logins", "signin-codes", "signin-sends", "page-links", "page-wakes", "trigger-hooks", "trigger-gh", "trigger-due", "running-jobs", "background-watch", "autofix-watch", "cron-due", "github-jobs", "github-threads", "github-branches", "github-reviews-again", "gloopy-hooks", "gloopy-due", "gloopy-coder", "gloopy-lines", "gloopy-watch", "gloopy-watch-gh", "gloopy-once", "alerts-kept", "skill-market", "fly-machines", "fly-spares"]);
export const FLY_PREFIXES = ["coder/fly-machines/", "coder/fly-spares/"];
const META = /^coder\/([^/]+)\/([^/]+)\/meta\.json$/;
const SETUP_COPY = /^coder\/([^/]+)\/environments\/[^/]+\.cache\.json$/;
const WATCH = /^coder\/running-jobs\/(.+)__(.+)__\d+\.json$/;
const BG = /^coder\/background-watch\/(.+)__(.+)\.json$/;
const SHARED = /^coder-shared\/([^/]+)\.json$/;

/** Whether a chat record may go: a chat's own record, not a local one. */
export const isCloudChat = (meta, chat) => !!meta && typeof meta === "object" && meta.id === chat && meta.where !== "local";

/**
 * What would be deleted, from every key in the bucket. `readJson(key)` reads a small record (a chat's meta.json, a share
 * link). Returns { chats, chatKeys, linked, fly, all } (all: every key to delete, once each).
 */
export async function plan(keys, readJson) {
  const list = [...new Set(keys)].sort();
  const chats = [];
  const gone = new Set();
  for (const k of list) {
    const m = META.exec(k);
    if (!m || TOP_DIRS.has(m[1]) || ACCOUNT_DIRS.has(m[2])) continue;
    const meta = await readJson(k).catch(() => null);
    // (A record that can't be read is kept: only a chat known to be a cloud one goes.)
    if (!isCloudChat(meta, m[2])) continue;
    chats.push({ uid: m[1], chat: m[2], kind: meta.kind === "gloopy" ? "gloopy" : "chat" });
    gone.add(m[1] + "/" + m[2]);
  }
  const chatKeys = list.filter((k) => { const p = k.split("/"); return p[0] === "coder" && p.length > 3 && gone.has(p[1] + "/" + p[2]); });
  const linked = [];
  for (const k of list) {
    let w = WATCH.exec(k) || BG.exec(k);
    if (w && gone.has(w[1] + "/" + w[2])) { linked.push(k); continue; }
    w = SHARED.exec(k);
    if (w) { const r = await readJson(k).catch(() => null); if (r && typeof r.uid === "string" && r.id === w[1] && gone.has(r.uid + "/" + r.id)) linked.push(k); }
  }
  const fly = list.filter((k) => FLY_PREFIXES.some((p) => k.startsWith(p)) || SETUP_COPY.test(k));
  const all = [...new Set([...chatKeys, ...linked, ...fly])];
  return { chats, chatKeys, linked, fly, all };
}

// ── THE BUCKET, THROUGH CLOUDFLARE'S REST API ──
export function r2(account, token, bucket, fetchFn = fetch) {
  const base = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/r2/buckets/" + encodeURIComponent(bucket) + "/objects";
  const h = { authorization: "Bearer " + token };
  const objectUrl = (key) => base + "/" + key.split("/").map(encodeURIComponent).join("/");
  return {
    async keys(prefix) {
      const out = [];
      let cursor = "";
      for (let i = 0; i < 100000; i++) {
        const q = new URLSearchParams({ prefix, per_page: "1000" });
        if (cursor) q.set("cursor", cursor);
        const r = await fetchFn(base + "?" + q, { headers: h });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j || j.success === false) throw new Error("listing " + prefix + " failed (" + r.status + ")");
        for (const o of j.result || []) if (o && typeof o.key === "string") out.push(o.key);
        const info = j.result_info || {};
        if (!info.is_truncated || !info.cursor) break;
        cursor = info.cursor;
      }
      return out;
    },
    async readJson(key) {
      const r = await fetchFn(objectUrl(key), { headers: h });
      if (!r.ok) throw new Error("read failed");
      return JSON.parse(await r.text());
    },
    async remove(key) {
      const r = await fetchFn(objectUrl(key), { method: "DELETE", headers: h });
      return r.ok || r.status === 404;
    },
  };
}

/**
 * Run it: mode "list" or "delete" (delete only with confirm === "DELETE", as delete-accounts.mjs). `b` is r2()'s client.
 * `log` prints counts and masked sample keys only (the log is public).
 */
export async function run(b, mode, confirm, log = console.log, bucket = "") {
  const keys = [...(await b.keys("coder/")), ...(await b.keys("coder-shared/"))];
  log((bucket ? bucket + ": " : "") + keys.length + " keys under coder/ and coder-shared/");
  const p = await plan(keys, (k) => b.readJson(k));
  const sample = (l) => l.slice(0, 5).map((k) => "    " + maskKey(k)).join("\n") || "    (none)";
  log("Cloud chats: " + p.chats.length + " (" + p.chats.filter((c) => c.kind === "gloopy").length + " of them Mate's) in " + new Set(p.chats.map((c) => c.uid)).size + " accounts");
  log("  their files: " + p.chatKeys.length + "\n" + sample(p.chatKeys));
  log("  their share links and job watches: " + p.linked.length + "\n" + sample(p.linked));
  log("Fly-only records (machines, locks, spares, setup copies): " + p.fly.length + "\n" + sample(p.fly));
  log("In all: " + p.all.length + " keys of " + keys.length + "; " + (keys.length - p.all.length) + " kept.");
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
  const r = await run(r2(account, token, bucket), mode, CONFIRM, console.log, bucket);
  if (r.refused || r.failed) process.exit(1);
}

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) main().catch((e) => { console.log("::error::" + String((e && e.message) || e)); process.exit(1); });
