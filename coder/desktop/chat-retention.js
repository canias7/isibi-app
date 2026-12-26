// KEEP CHATS FOR, ON THIS COMPUTER (owner-approved, 2026-12-19; the Worker's side is src/coder-retention.mjs). Claude Code's
// cleanupPeriodDays sweep deletes a session's files on the computer "once they're older than cleanupPeriodDays" (30 days by
// default) and "doesn't delete the memory files". A local chat keeps these files of its own, in the project's lasting folder
// ~/.coder/projects/<project>/ (container/coder-local.mjs localDataRoots):
//   <chat>.earlier.json, <chat>.agents/, <chat>.out/, <chat>.seen/, <chat>.plans/, <chat>.plan.json,
//   checkpoints/<chat>/, background/<chat>/, git/<chat>.<anything>
//   <chat>.transcript/, and the files of a chat whose making or delete was cut off (<chat>.steps.jsonl, <chat>.messages.jsonl
//   with no <chat>.chat.json)
// and /tmp/coder-scratch/<chat>/ (Mac and Linux). Those are what go, and nothing else: never memory/, project.json,
// worktree-chats.json, ~/.coder/settings.json, CODER.md, rules, plugins, skills, the chat's own folder or a worktree with work in it.
//
// (ANOTHER ACCOUNT'S CHATS ARE NEVER SWEPT, 2026-12-22: once a second account has signed in on this computer, a chat that isn't
// on the list may be the other account's, so only a chat this account was once seen to have goes; account-data.js keeps each
// account's own record. A record from the released version (no `ever`) can't say whether a second account used this computer, so
// a chat it doesn't name is left too, `old`; 2026-12-22, docs/features/updating.md.)
//
// (A CHAT WHOSE HISTORY IS KEPT HERE, 2026-12-24, chat-store.js: while its <chat>.chat.json is there it is never "off the
// account", whatever the server's list says: only that store's own sweep deletes it, and forgetOne then takes the rest.)
//
// The page gives this the account's setting (`keep`, `asked`) and the account's chats as the list said (`known`, every id the
// server still has), the chats the server just deleted (`deleted`) and this device's pins. A chat's files go:
//   - at once, when the server says it deleted the chat;
//   - else when the chat is no longer on the account, its files were last changed before the cutoff, and the person has
//     answered the first-time notice.
// Never for a chat with a runner open on this computer (working, or waiting on a question or an approval), or a pinned one.
// Forever deletes nothing. Kept in userData/chat-retention.json, so the app sweeps again when it starts.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { writeWhole } = require("./keep-file.js");

const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
const KEEP = [7, 30, 90, 365, "forever"];
const DAY_MS = 86_400_000;
/** The most chats of each list the page hands over (preload.js retention). */
const LIST_MAX = 20000;
const HISTORY = [".steps.jsonl", ".messages.jsonl"], RECORD = ".chat.json";
/** A chat's own entries in a project's lasting folder: [folder under the project ("" for the project itself), name test]. */
const OWN = (chat) => [
  ["", (n) => n === chat + ".earlier.json" || n === chat + ".agents" || n === chat + ".out" || n === chat + ".seen" || n === chat + ".plans" || n === chat + ".plan.json" || n === chat + ".transcript" || HISTORY.some((x) => n === chat + x || n === chat + x + ".part")],
  ["checkpoints", (n) => n === chat],
  ["background", (n) => n === chat],
  ["git", (n) => n === chat || n.startsWith(chat + ".")],
];
/** Every chat id that has files in a project's lasting folder. */
function chatsIn(dir, fsx = fs) {
  const ids = new Set();
  const names = (d) => { try { return fsx.readdirSync(d); } catch { return []; } };
  for (const n of names(dir)) { const m = /^([a-z0-9][a-z0-9-]{2,40})\.(earlier\.json|agents|out|seen|plans|plan\.json|transcript|(?:steps|messages)\.jsonl(?:\.part)?)$/.exec(n); if (m) ids.add(m[1]); }
  for (const n of names(path.join(dir, "checkpoints"))) if (CHAT_ID.test(n)) ids.add(n);
  for (const n of names(path.join(dir, "background"))) if (CHAT_ID.test(n)) ids.add(n);
  for (const n of names(path.join(dir, "git"))) { const id = n.split(".")[0]; if (CHAT_ID.test(id)) ids.add(id); }
  return ids;
}

function makeChatRetention({ file, home, running = () => [], scratchRoot = process.platform === "win32" ? "" : "/tmp/coder-scratch", now = () => Date.now(), fsx = fs, shared = () => false } = {}) {
  const projects = home ? path.join(home, ".coder", "projects") : "";
  const read = () => { try { const v = JSON.parse(fsx.readFileSync(file, "utf8")); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
  const write = (v) => { try { writeWhole(file, JSON.stringify(v), { fsx }); } catch { /* next time */ } };
  const lst = (p) => { try { return fsx.lstatSync(p); } catch { return null; } };
  /** The newest change time of an entry and what is directly in it (0 when it is not there). */
  const lastOf = (p) => {
    const st = lst(p); if (!st) return 0;
    let t = st.mtimeMs;
    if (st.isDirectory()) { let names = []; try { names = fsx.readdirSync(p); } catch { names = []; } for (const n of names) { const s = lst(path.join(p, n)); if (s) t = Math.max(t, s.mtimeMs); } }
    return t;
  };
  /** Each project folder and the paths of one chat's own entries in it. */
  const projectDirs = () => { if (!projects) return []; let names = []; try { names = fsx.readdirSync(projects); } catch { names = []; } return names.map((n) => path.join(projects, n)).filter((d) => { const s = lst(d); return s && s.isDirectory() && !s.isSymbolicLink(); }); };
  const entriesOf = (dir, chat) => {
    const out = [];
    for (const [sub, test] of OWN(chat)) {
      const d = sub ? path.join(dir, sub) : dir;
      let names = []; try { names = fsx.readdirSync(d); } catch { names = []; }
      for (const n of names) if (test(n)) out.push(path.join(d, n));
    }
    return out;
  };
  /** Removes one chat's own files everywhere on this computer → how many entries went. */
  function forgetOne(chat) {
    if (!CHAT_ID.test(String(chat || ""))) return 0;
    let n = 0;
    const rm = (p) => { try { fsx.rmSync(p, { recursive: true, force: true }); n++; } catch { /* left for the next sweep */ } };
    for (const dir of projectDirs()) for (const p of entriesOf(dir, chat)) rm(p);
    if (scratchRoot) { const s = path.join(scratchRoot, chat); if (lst(s)) rm(s); }
    return n;
  }
  /** Whether the chat's history is kept on this computer: its record is there (one that can't be looked at counts as there). */
  const keptHere = (chat) => projectDirs().some((d) => { try { fsx.lstatSync(path.join(d, chat + RECORD)); return true; } catch (e) { return !(e && (e.code === "ENOENT" || e.code === "ENOTDIR")); } });
  const busy = () => new Set((typeof running === "function" ? running() : []) || []);

  /**
   * The page's word: { keep, asked, known: [ids], deleted: [ids], pinned: [ids] }. Saves the setting, then sweeps.
   * → { keep, asked, forgot: [ids] }.
   */
  function apply(o = {}) {
    // (No setting, or one this version doesn't know, a newer page's say: nothing is deleted by age, and the last one stays.)
    const old = read();
    if (!KEEP.includes(o.keep)) return { keep: KEEP.includes(old.keep) ? old.keep : 30, asked: old.asked === true, forgot: [] };
    const keep = o.keep;
    const asked = o.asked === true;
    const ids = (a) => (Array.isArray(a) ? a.map(String).filter((x) => CHAT_ID.test(x)) : []);
    const s = { keep, asked, pinned: ids(o.pinned).slice(0, LIST_MAX), at: now() };
    // (The account's list is kept only when it came: a call without it sweeps nothing by age.)
    if (old.old === true || (Array.isArray(old.known) && !Array.isArray(old.ever))) s.old = true;
    // (A list as long as the page hands over, preload.js, may have been cut: a chat it doesn't name may still be the account's, so nothing
    //  goes by age.)
    if (Array.isArray(o.known)) { if (o.known.length < LIST_MAX) s.known = ids(o.known); }
    else if (Array.isArray(old.known)) s.known = old.known;
    // (Every chat this account ever had here: `ever`.)
    s.ever = [...new Set([...(Array.isArray(o.known) ? ids(o.known) : Array.isArray(s.known) ? s.known : []), ...ids(old.ever || old.known)])].slice(0, 40000);
    write(s);
    const forgot = [];
    const open = busy(), pins = new Set(s.pinned);
    for (const id of ids(o.deleted).slice(0, LIST_MAX)) if (!open.has(id) && !pins.has(id) && !keptHere(id) && forgetOne(id) > 0) forgot.push(id);
    forgot.push(...sweep().forgot);
    return { keep, asked, forgot };
  }
  /** The age sweep, with the last setting the page gave (also as the app starts). → { forgot: [ids] }. */
  // (`start`, as the app starts: the list is the one from the last time, so a chat whose files changed after it was read, one made
  // since, is left for the next list to say. A clock that had jumped ahead made it look old. 2026-12-22.)
  function sweep({ start = false } = {}) {
    const s = read(), forgot = [];
    if (!KEEP.includes(s.keep) || s.keep === "forever" || s.asked !== true || !Array.isArray(s.known)) return { forgot };
    const cutoff = now() - s.keep * DAY_MS, known = new Set(s.known), pins = new Set(Array.isArray(s.pinned) ? s.pinned : []), open = busy();
    const ever = new Set(Array.isArray(s.ever) ? s.ever : s.known), many = shared() || s.old === true || !Array.isArray(s.ever);
    const all = new Map();
    for (const dir of projectDirs()) for (const id of chatsIn(dir, fsx)) { const t = Math.max(...entriesOf(dir, id).map(lastOf), 0); all.set(id, Math.max(all.get(id) || 0, t)); }
    for (const [id, last] of all) {
      if (known.has(id) || pins.has(id) || open.has(id) || keptHere(id) || (many && !ever.has(id))) continue;
      if (!last || last >= cutoff || (start && Number(s.at) > 0 && last > Number(s.at))) continue;
      if (forgetOne(id) > 0) forgot.push(id);
    }
    return { forgot };
  }
  return { apply, sweep: () => sweep({ start: true }), forgetOne, get: () => { const s = read(); return { keep: KEEP.includes(s.keep) ? s.keep : 30, asked: s.asked === true }; } };
}

module.exports = { makeChatRetention, chatsIn, KEEP, DAY_MS };
