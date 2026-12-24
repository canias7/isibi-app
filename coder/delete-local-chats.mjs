// DELETE THE OLD LOCAL CHATS' DATA FROM CODER'S STORAGE (2026-12-24: a local chat's history is now kept on the person's own computer,
// desktop/chat-store.js and src/coder-kept.mjs, and the ones saved here before are not needed). Run by
// .github/workflows/delete-local-chats.yml:
//
//   node delete-local-chats.mjs list     prints counts and a few masked sample keys of what would go (the default; changes nothing)
//   node delete-local-chats.mjs delete   deletes them, only with CONFIRM=DELETE (the workflow passes its box)
//
// The log is public: sample keys are printed through maskKey, and it talks to the bucket as delete-cloud-chats.mjs does (r2).
//
// What it deletes (`plan` below, tested in test/delete-local-chats-1224.test.mjs):
//   1. every OLD LOCAL CHAT: coder/<uid>/<chat>/... for each coder/<uid>/<chat>/meta.json whose record is that chat's own ("id" is
//      <chat>), is marked where: "local" and is NOT marked kept; all its files go: record, steps, messages, side questions, cards;
//   2. that chat's copies elsewhere: its share link (coder-shared/<chat>.json naming it) and its Remote Control copy for the phone
//      (coder/<uid>/remote/<computer>/chat/<chat>.json).
// What it never touches: a chat whose history is on its computer (`kept`: its small record here is still needed, for its pull
// request, permission rules, pages and sharing), a cloud chat, Gloopy's chat, an account's own files (settings, memory, instructions,
// rules, connectors, plugins, schedules, pages) and anything outside Coder's keys. A record that can't be read is left, and counted.
//
// AN APP FROM BEFORE 2026-12-24 STILL KEEPS ITS CHATS HERE: run this once every computer has the newer app, or its chats go too.

import { maskKey } from "./delete-accounts.mjs";
import { r2, ACCOUNT_DIRS, TOP_DIRS } from "./delete-cloud-chats.mjs";

const META = /^coder\/([^/]+)\/([^/]+)\/meta\.json$/;
const PHONE = /^coder\/([^/]+)\/remote\/[^/]+\/chat\/([^/]+)\.json$/;
const SHARED = /^coder-shared\/([^/]+)\.json$/;
/** An account's own folders, never a chat (the ones delete-cloud-chats.mjs names, and the phone's). */
const NEVER = new Set([...ACCOUNT_DIRS, "remote"]);

/** A key as the public log may show it: a phone copy's name is its chat's id, so it is hidden too. */
const shown = (k) => (PHONE.test(k) ? maskKey(k).replace(/remote\/.*$/, "remote/…") : maskKey(k));

/** Whether a chat's record may go: a chat's own, a local one, and not one whose history is on its computer. */
export const isOldLocalChat = (meta, chat) => !!meta && typeof meta === "object" && meta.id === chat && meta.where === "local" && meta.kept === undefined && meta.kind !== "gloopy";

/** What would be deleted, from every key in the bucket -> { chats, kept, unread, chatKeys, linked, all }. A chat's record is last. */
export async function plan(keys, readJson) {
  const list = [...new Set(keys)].sort(), chats = [], gone = new Set();
  let kept = 0, unread = 0;
  for (const k of list) {
    const m = META.exec(k);
    if (!m || TOP_DIRS.has(m[1]) || NEVER.has(m[2])) continue;
    let meta; try { meta = await readJson(k); } catch { unread++; continue; }
    if (meta && meta.where === "local" && meta.kept !== undefined) kept++;
    if (!isOldLocalChat(meta, m[2])) continue;
    chats.push({ uid: m[1], chat: m[2] });
    gone.add(m[1] + "/" + m[2]);
  }
  const mine = list.filter((k) => { const p = k.split("/"); return p[0] === "coder" && p.length > 3 && gone.has(p[1] + "/" + p[2]); });
  // (The records after everything else: a delete that was cut off finds the rest of the chat again.)
  const chatKeys = [...mine.filter((k) => !META.test(k)), ...mine.filter((k) => META.test(k))];
  const linked = [];
  for (const k of list) {
    let w = PHONE.exec(k);
    if (w) { if (gone.has(w[1] + "/" + w[2])) linked.push(k); continue; }
    w = SHARED.exec(k);
    if (w) { const r = await readJson(k).catch(() => null); if (r && typeof r.uid === "string" && r.id === w[1] && gone.has(r.uid + "/" + r.id)) linked.push(k); }
  }
  return { chats, kept, unread, chatKeys, linked, all: [...new Set([...linked, ...chatKeys])] };
}

/** Run it: mode "list" or "delete" (only with confirm === "DELETE"). `b` is r2()'s client; `log` prints counts and masked keys only. */
export async function run(b, mode, confirm, log = console.log, bucket = "") {
  const keys = [...(await b.keys("coder/")), ...(await b.keys("coder-shared/"))];
  log((bucket ? bucket + ": " : "") + keys.length + " keys under coder/ and coder-shared/");
  const p = await plan(keys, (k) => b.readJson(k));
  const sample = (l) => l.slice(0, 5).map((k) => "    " + shown(k)).join("\n") || "    (none)";
  log("Old local chats: " + p.chats.length + " in " + new Set(p.chats.map((c) => c.uid)).size + " accounts");
  log("  their files: " + p.chatKeys.length + "\n" + sample(p.chatKeys));
  log("  their share links and phone copies: " + p.linked.length + "\n" + sample(p.linked));
  log("Left: " + p.kept + " small records of chats kept on their computers" + (p.unread ? ", and " + p.unread + " records that could not be read" : ""));
  log("In all: " + p.all.length + " keys of " + keys.length + "; " + (keys.length - p.all.length) + " kept.");
  if (mode !== "delete") { log("List only: nothing was deleted."); return { deleted: 0, failed: 0, plan: p }; }
  if (confirm !== "DELETE") { log("::error::Delete runs only when the box says DELETE. Nothing was deleted."); return { refused: true, deleted: 0, failed: 0, plan: p }; }
  let deleted = 0, failed = 0;
  // (A chat's record stays while any of its files could not be deleted, so the next press finds them.)
  const stuck = new Set();
  for (const k of p.all) {
    const m = META.exec(k), of = m || /^coder\/([^/]+)\/([^/]+)\//.exec(k);
    if (m && stuck.has(m[1] + "/" + m[2])) { failed++; continue; }
    if (await b.remove(k).catch(() => false)) deleted++;
    else { failed++; if (of) stuck.add(of[1] + "/" + of[2]); log("::warning::not deleted: " + shown(k)); }
  }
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
