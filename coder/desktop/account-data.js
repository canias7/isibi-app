// TWO ACCOUNTS ON ONE COMPUTER (2026-12-22; docs/features/settings-accounts-updates.md): what the app keeps about a person, apart
// from their account on the server, belongs to that account. When another account signs in, these files are put aside in
// userData/accounts/<account>/ and the new account's own come back, so nobody sees, hears or runs what is someone else's: the
// voice's talk, its past talks, picks and learned words, the scheduled tasks, the chats' timed prompts, the files chats sent and
// the record of which chats' files to keep. Signing out moves nothing (the same person signing in again finds everything as it was).
// (And what Coder did in their chats, the Activity page's list, which the chats write in ~/.coder: `also`, 2026-12-31.)
// What is the computer's stays for everyone who uses it: the trusted folders, the environments, Keep computer awake, the window's place.
//
// THE RECORD ITSELF UNREADABLE (written whole since 2026-12-22, so this takes a damaged disk): who has data put aside is read from
// the folders, so this computer still counts as shared and no other account's chats are swept.
//
// A move is two steps, and the step is written down first: a computer that stops in the middle goes on with it at the next start.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { writeWhole } = require("./keep-file.js");
const crypto = require("node:crypto");

const OWN_FILES = ["voice-transcript.json", "voice-past.json", "voice-transcript-screen.json", "voice-past-screen.json", "voice-transcript-coder.json", "voice-past-coder.json", "voice-picks.json", "voice-terms.json", "scheduled-tasks.json", "gloopy-folders.json", "scheduled-tasks.json.damaged", "session-crons.json", "sent-files.json", "chat-retention.json"];
const STATE = "account-data.json", DIR = "accounts";
/** An account's folder name: made from its id, never the id or the email itself. */
const nameOf = (uid) => crypto.createHash("sha256").update("go-farther-account:" + String(uid)).digest("hex").slice(0, 24);

/** `also`: files of theirs kept elsewhere on this computer, { name: its full path }. */
function makeAccountData({ dir, also = {}, fsx = fs }) {
  const file = path.join(dir, STATE);
  const read = () => { try { const v = JSON.parse(fsx.readFileSync(file, "utf8")); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } };
  const write = (v) => writeWhole(file, JSON.stringify(v), { fsx });
  const move = (from, to) => { if (!fsx.existsSync(from)) return; fsx.mkdirSync(path.dirname(to), { recursive: true }); fsx.renameSync(from, to); };
  // (One on another disk is copied over. One that can't be moved now, such as while a chat writes in it, stays where it is and stops nothing.)
  const moveSoft = (from, to) => { try { move(from, to); } catch (e) { if (!e || e.code !== "EXDEV") return; try { fsx.copyFileSync(from, to); fsx.unlinkSync(from); } catch { /* it stays */ } } };
  const isName = (x) => typeof x === "string" && /^[0-9a-f]{24}$/.test(x);
  const aside = () => { try { return fsx.readdirSync(path.join(dir, DIR)).filter(isName).slice(-200); } catch { return []; } };
  /** `uid` is the account signed in now. → true when another account's files were changed for its own. */
  function use(uid) {
    if (!uid) return false;
    const me = nameOf(uid);
    let s = read(), changed = false;
    // (A move that stopped halfway is finished first, whoever signs in now.)
    if (isName(s.from) && isName(s.to)) { finish(s); s = read(); changed = true; }
    const seen = (Array.isArray(s.seen) ? s.seen.filter(isName) : []).slice(-200);
    // (The first account since this was made, or the same one: what is here is its own.)
    if (!isName(s.now)) { write({ now: me, seen: [...new Set([...aside(), me])] }); return changed; }
    if (s.now === me) return changed;
    const next = { now: s.now, seen: [...new Set([...seen, s.now, me])], from: s.now, to: me, step: "out" };
    write(next); finish(next);
    return true;
  }
  function finish(s) {
    if (s.step !== "in") {
      for (const f of OWN_FILES) move(path.join(dir, f), path.join(dir, DIR, s.from, f));
      for (const [n, f] of Object.entries(also)) moveSoft(f, path.join(dir, DIR, s.from, n));
      s = { ...s, step: "in" }; write(s);
    }
    for (const f of OWN_FILES) move(path.join(dir, DIR, s.to, f), path.join(dir, f));
    for (const [n, f] of Object.entries(also)) if (!fsx.existsSync(f)) moveSoft(path.join(dir, DIR, s.to, n), f);
    write({ now: s.to, seen: s.seen });
  }
  /** Has more than one account been signed in here? (chat-retention.js: then a chat not on this account's list may be another's.) */
  return { use, isOther: (uid) => { const n = read().now; return !!uid && isName(n) && n !== nameOf(uid); }, shared: () => { const s = read().seen, n = Array.isArray(s) ? s.filter(isName).length : 0; return n > 1 || (!n && fsx.existsSync(file)) || (!n && aside().length > 0); } };
}

/** What is put aside of one of these files, for each account that is not signed in now: its text. */
function putAside(dir, file) {
  let all = []; try { all = fs.readdirSync(path.join(dir, DIR)); } catch { return []; }
  return all.map((a) => { try { return fs.readFileSync(path.join(dir, DIR, a, file), "utf8"); } catch { return ""; } }).filter(Boolean);
}

module.exports = { makeAccountData, putAside, OWN_FILES, nameOf };
