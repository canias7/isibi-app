// A LOCAL CHAT'S CHECKPOINTS (2026-12-02; the reference app's checkpointing docs, read for this): "Claude Code tracks changes
// made by its file editing tools", "Every prompt you send that starts a turn creates a new checkpoint", "keeps file snapshots
// for the 100 most recent checkpoints", "saves checkpoints with the conversation, so you can still run /rewind after you
// resume". On the person's own computer Coder makes no commits in their folder (their git is theirs), so a local chat keeps
// its snapshots itself, in the project's lasting folder: ~/.coder/projects/<project>/checkpoints/<chat>/ (index.json and
// blobs/<sha256>). Only files Coder's file tools (write, edit, notebook_edit) changed are tracked; once tracked, a later change
// by a command is undone by a restore too ("Once Claude has edited a file with its file editing tools in your conversation,
// /rewind undoes changes that Bash commands make to that file afterward"). Links and hard-linked files are never restored
// ("skips any tracked path that is a symlink or hard link").
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, existsSync, openSync, closeSync, fstatSync, readSync, readdirSync, statSync, rmSync, chmodSync, realpathSync, constants } from "node:fs";
import { join, dirname, basename, resolve, relative, isAbsolute, parse, sep } from "node:path";
import { isFullPath } from "./coder-winpath.mjs";

/** The reference app's: "keeps file snapshots for the 100 most recent checkpoints in a session". */
export const CHECKPOINTS_MAX = 100;
/** A file bigger than this is not snapshotted (it is said as skipped when restored). */
export const SNAPSHOT_MAX = 10 * 1024 * 1024;
const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
const SHA = /^[0-9a-f]{64}$/;
/** Claude Code's retention sweep: a chat's snapshots go "about 30 days after the session last saved one", or cleanupPeriodDays. */
export const CHECKPOINT_KEEP_DAYS = 30;

/** A path a checkpoint may name: relative with "/" between its parts, under the folder; or a full path (FC10), for a file outside it. */
export function trackPathOk(p) {
  if (typeof p !== "string" || !p || p.length > 4096 || p.includes("\0")) return false;
  const parts = (isFullPath(p) ? p.replace(/^(?:[A-Za-z]:|\/{2}[^/]+\/[^/]+)?\/+/, "") : p).split("/");
  return parts.every((x) => x && x !== "." && x !== "..");
}
/** A key as one file whatever its case and accents' spelling, where the disk reads them the same (Windows, a Mac). */
const foldKey = (k) => k.normalize("NFC").toLowerCase();
/** What a failed write or delete is called in the answer. */
const failWhy = (e, what) => {
  const c = String((e && e.code) || "");
  if (c === "ENOSPC" || c === "EDQUOT") return "the disk is full";
  if (c === "EACCES" || c === "EPERM" || c === "EROFS") return "it could not be " + what + ": no permission, or another program has it open";
  if (c === "EBUSY" || c === "ETXTBSY") return "it could not be " + what + ": another program has it open";
  return "it could not be " + what + (c ? " (" + c + ")" : "");
};
const BAD_LINK = "it is a link", BAD_HARD = "it is a hard-linked file", BAD_DIR = "a folder on the way to it is a link", BAD_BIG = "it was too big to keep a copy of (over 10 MB)", BAD_READ = "it could not be read";
const NO_COPY = "the copy Coder kept of it is gone or damaged";

/**
 * The checkpoints of one chat in one folder. `root`: the project's lasting folder (localDataRoots' memRoot).
 *
 * WHICH FILES (2026-12-22, FC10 and FC25): every file Coder's file tools change, the reference app's rule. One in the folder is
 * kept by its name there, always with "/" (on Windows the path arrives as `src\\app.js`, and every file in a sub folder was
 * passed over without a word); one outside it by its full path, the folders on the way to it followed to where they really are.
 * `own(full)`: why a file is not put back though Coder changed it (its memory, git's own folder), or true for one of Coder's
 * working files, which is not followed at all.
 */
export function makeCheckpoints({ root, folder, chat, max = CHECKPOINTS_MAX, platform = process.platform, own = null }) {
  if (!CHAT_ID.test(String(chat || ""))) throw new Error("bad chat");
  const win = platform === "win32", loose = win || platform === "darwin";
  const dir = join(root, "checkpoints", chat), blobs = join(dir, "blobs"), indexFile = join(dir, "index.json");
  mkdirSync(blobs, { recursive: true, mode: 0o700 });
  let idx = { next: 1, entries: [], tracked: [], first: {} };
  try { const j = JSON.parse(readFileSync(indexFile, "utf8")); if (j && Array.isArray(j.entries)) idx = { next: Number(j.next) || 1, entries: j.entries, tracked: Array.isArray(j.tracked) ? j.tracked : [], first: j.first && typeof j.first === "object" && !Array.isArray(j.first) ? j.first : {} }; } catch { /* a new chat */ }
  // (An index from before 2026-12-08 has no `first`: each file's earliest snapshot still listed stands in for it.)
  for (const e of idx.entries) for (const [rel, s] of Object.entries(e.files || {})) if (s && s.blob && !Object.prototype.hasOwnProperty.call(idx.first, rel)) idx.first[rel] = s.blob;
  // (A disk that is full never costs the message: the checkpoints stay in this runner's memory.)
  const save = () => { const tmp = indexFile + ".tmp"; try { writeFileSync(tmp, JSON.stringify(idx), { mode: 0o600 }); renameSync(tmp, indexFile); } catch { /* the next one saves it */ } };

  const slashed = (p) => (win ? p.replace(/\\/g, "/") : p);
  const fullOf = (rel) => (isFullPath(rel) ? rel : join(folder, rel));
  /** The name a file is kept by (see above), or "" for one that is not followed. */
  const keyOf = (p) => {
    if (typeof p !== "string" || !p || p.includes("\0")) return "";
    const q = slashed(p), full = resolve(isAbsolute(q) ? q : join(folder, q));
    let rel = relative(folder, full);
    if (!rel) return "";
    if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
      // (Where its folder really is: what is there of it, its links followed; the rest as named.)
      let at = dirname(full); const rest = [basename(full)];
      for (;;) { try { at = realpathSync.native(at); break; } catch { const up = dirname(at); if (up === at) return ""; rest.unshift(basename(at)); at = up; } }
      const real = join(at, ...rest), back = relative(folder, real);
      rel = back && back !== ".." && !back.startsWith(".." + sep) && !isAbsolute(back) ? back : real;
    }
    const key = slashed(rel);
    if (!trackPathOk(key)) return "";
    // (`SRC\App.js` and `src/app.js` are one file on Windows and on most Macs: kept once, or an undo would put the older
    // one back and then the newer one over it. Two files that differ by case alone, on a disk that allows it, stay two.)
    if (loose && !idx.tracked.includes(key)) {
      const same = idx.tracked.find((t) => foldKey(t) === foldKey(key) && sameFile(t, key));
      if (same) return same;
    }
    return key;
  };
  const sameFile = (a, b) => {
    const at = (k) => { try { return lstatSync(fullOf(k), { bigint: true }); } catch { return null; } };
    const x = at(a), y = at(b);
    return !x || !y || (x.ino === y.ino && x.dev === y.dev);
  };
  const ownWhy = (rel) => (typeof own === "function" ? own(fullOf(rel)) : "");

  // Every folder on the way a real folder (never a link); the file a plain one with one name, or not there. (Only "there is
  // nothing there" counts as not there: a file that could not be looked at was taken for a missing one, and an undo then
  // deleted it. 2026-12-22.) -> { is: "file" | "absent" | "bad", why }
  const where = (rel) => {
    const full = fullOf(rel), top = isFullPath(rel) ? parse(full).root : folder;
    const nothing = (e) => e && (e.code === "ENOENT" || e.code === "ENOTDIR");
    let at = top;
    for (const d of relative(top, dirname(full)).split(sep).filter(Boolean)) {
      at = join(at, d);
      let st; try { st = lstatSync(at); } catch (e) { return nothing(e) ? { is: "absent" } : { is: "bad", why: BAD_READ }; }
      if (st.isSymbolicLink()) return { is: "bad", why: BAD_DIR };
      if (!st.isDirectory()) return { is: "bad", why: "a file is where its folder was" };
    }
    let st; try { st = lstatSync(full); } catch (e) { return nothing(e) ? { is: "absent" } : { is: "bad", why: BAD_READ }; }
    if (st.isFile() && st.nlink === 1) return { is: "file" };
    return { is: "bad", why: st.isSymbolicLink() ? BAD_LINK : st.isFile() ? BAD_HARD : st.isDirectory() ? "a folder is in its place" : "it is not a plain file" };
  };
  const readPlain = (rel) => {
    const fd = openSync(fullOf(rel), constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try {
      const st = fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1) return { why: BAD_READ };
      if (st.size > SNAPSHOT_MAX) return { why: BAD_BIG };
      const buf = Buffer.alloc(st.size); let off = 0;
      while (off < buf.length) { const n = readSync(fd, buf, off, buf.length - off, off); if (!n) break; off += n; }
      return { buf: buf.subarray(0, off), mode: st.mode & 0o777 };
    } finally { closeSync(fd); }
  };
  const shaOf = (buf) => createHash("sha256").update(buf).digest("hex");
  /** A snapshot's bytes, or null when they are gone or not the ones that were kept. */
  const blobOf = (sha) => { try { const b = readFileSync(join(blobs, sha)); return shaOf(b) === sha ? b : null; } catch { return null; } };
  /** What tells whether a file with no copy (a link, one too big) changed at all: its size, time and number on the disk. */
  const stampOf = (rel) => { try { const st = lstatSync(fullOf(rel), { bigint: true }); return st.size + "." + st.mtimeNs + "." + st.ino; } catch { return ""; } };
  /** The file as it is now: { blob, mode }, { absent: true }, or { bad: true, why } (a link, a hard link, too big, unreadable). */
  const snap = (rel, { keep = true } = {}) => {
    const w = where(rel);
    if (w.is === "absent") return { absent: true };
    if (w.is === "bad") return { bad: true, why: w.why, at: stampOf(rel) };
    let got; try { got = readPlain(rel); } catch { got = { why: BAD_READ }; }
    if (!got.buf) return { bad: true, why: got.why, at: stampOf(rel) };
    const sha = shaOf(got.buf);
    if (!keep) return { blob: sha, mode: got.mode };
    const f = join(blobs, sha);
    // (Written whole or not at all, and a damaged one written again: a copy cut short by a crash was kept for good.)
    let have = false; try { have = statSync(f).size === got.buf.length; } catch { have = false; }
    if (!have) {
      const tmp = f + ".tmp";
      try { writeFileSync(tmp, got.buf, { mode: 0o600 }); renameSync(tmp, f); }
      catch (e) { try { unlinkSync(tmp); } catch { /* none */ } return { bad: true, why: "Coder could not keep a copy of it: " + failWhy(e, "saved"), at: stampOf(rel) }; }
    }
    if (!Object.prototype.hasOwnProperty.call(idx.first, rel)) idx.first[rel] = sha;
    return { blob: sha, mode: got.mode };
  };
  const sameAs = (s, rel) => {
    if (s.bad) return !!s.at && s.at === stampOf(rel);
    const now = snap(rel, { keep: false });
    if (s.absent || now.absent) return !!(s.absent && now.absent);
    if (now.bad) return false;
    return s.blob === now.blob && !(s.perm && s.mode !== now.mode);
  };
  /**
   * DROPPING OLD CHECKPOINTS' SNAPSHOTS (2026-12-08, Claude Code's: "Discarding an older checkpoint deletes the snapshot files
   * that no remaining checkpoint references, except each file's first snapshot"). Only blob names are touched; a blob any
   * remaining checkpoint names, or a file's first, stays.
   */
  const prune = () => {
    const keep = new Set(Object.values(idx.first));
    for (const e of idx.entries) for (const s of Object.values(e.files || {})) if (s && s.blob) keep.add(s.blob);
    let names; try { names = readdirSync(blobs); } catch { return 0; }
    let gone = 0;
    for (const n of names) if (SHA.test(n) && !keep.has(n)) { try { unlinkSync(join(blobs, n)); gone++; } catch { /* left */ } }
    return gone;
  };
  const current = () => idx.entries[idx.entries.length - 1] || null;
  /** Put `buf` where `rel` is, whole or not at all. (Windows doesn't rename over a read-only file: made writable first.) */
  const putBack = (rel, buf, mode) => {
    const to = fullOf(rel), tmp = to + ".coder-restore-" + process.pid;
    mkdirSync(dirname(to), { recursive: true });
    try {
      writeFileSync(tmp, buf, { mode });
      chmodSync(tmp, mode);
      try { renameSync(tmp, to); } catch (e) { if (!win || !["EPERM", "EACCES"].includes(e && e.code)) throw e; chmodSync(to, 0o666); renameSync(tmp, to); }
    } catch (e) { try { unlinkSync(tmp); } catch { /* none */ } throw e; }
  };

  return {
    dir,
    /** A new checkpoint, as a prompt starts a turn: every tracked file as it is now. */
    begin({ text = "", msg = null, users = null } = {}) {
      const e = { id: idx.next++, at: Date.now(), text: String(text || "").slice(0, 300), msg: Number.isInteger(msg) ? msg : null, users: Number.isInteger(users) ? users : null, files: {} };
      for (const rel of idx.tracked) e.files[rel] = snap(rel);
      idx.entries.push(e);
      let dropped = false;
      while (idx.entries.length > max) { idx.entries.shift(); dropped = true; }
      save();
      if (dropped) prune();
      return e.id;
    },
    /** Before a file tool changes `p` (from the folder, or in full): its state then, kept in this turn's checkpoint, and from now on it is tracked. */
    beforeEdit(p) {
      const e = current(), rel = e ? keyOf(p) : "";
      if (!rel || ownWhy(rel) === true || Object.prototype.hasOwnProperty.call(e.files, rel)) return false;
      e.files[rel] = snap(rel);
      if (!idx.tracked.includes(rel)) idx.tracked.push(rel);
      save();
      return true;
    },
    /**
     * A file as it was before something other than a file tool changed it (a skill's script, mate-skill-run.mjs keepBefore), kept in
     * this turn's checkpoint after the change: `before` is { buf, mode } or { absent: true }; `perm`: its permissions were changed, so an undo looks at those too (`sameAs`). From now on it is tracked. → whether an undo can put it back.
     */
    keep(p, before) {
      const e = current(), rel = e ? keyOf(p) : "";
      if (!rel || ownWhy(rel) || !before) return false;
      const perms = () => { if (before.perm === true) for (const y of idx.entries) if (y.files[rel] && y.files[rel].blob) y.files[rel].perm = true; };
      if (Object.prototype.hasOwnProperty.call(e.files, rel)) { perms(); if (before.perm === true) save(); return !e.files[rel].bad; }
      if (before.absent === true) e.files[rel] = { absent: true };
      else {
        if (!Buffer.isBuffer(before.buf) || before.buf.length > SNAPSHOT_MAX) return false;
        const sha = shaOf(before.buf), f = join(blobs, sha), tmp = f + ".tmp";
        try { if (!blobOf(sha)) { writeFileSync(tmp, before.buf, { mode: 0o600 }); renameSync(tmp, f); } } catch { try { unlinkSync(tmp); } catch { /* none */ } return false; }
        if (!Object.prototype.hasOwnProperty.call(idx.first, rel)) idx.first[rel] = sha;
        e.files[rel] = { blob: sha, mode: before.mode || 0o644 }; perms();
      }
      if (!idx.tracked.includes(rel)) idx.tracked.push(rel);
      save();
      return true;
    },
    /** What each file goes back to when restoring to before checkpoint `id`: the earliest snapshot at or after it. */
    plan(id) {
      const out = new Map();
      for (const e of idx.entries) if (e.id >= id) for (const [rel, s] of Object.entries(e.files)) if (!out.has(rel)) out.set(rel, s);
      return out;
    },
    /**
     * The rewind list: each checkpoint with its prompt and how many tracked files changed during its turn, whatever changed
     * them ("Under each prompt, the rewind menu counts changes to files Claude had already edited, whatever made them").
     * `code`: whether restoring to it has anything to put back ("The two code restore options appear only when the selected
     * checkpoint has tracked file changes to revert").
     */
    list() {
      return idx.entries.map((e, i) => {
        const nextE = idx.entries[i + 1];
        let changed = 0;
        for (const [rel, s] of Object.entries(e.files)) {
          if (ownWhy(rel)) continue;
          const after = nextE && nextE.files[rel] ? nextE.files[rel] : null;
          // (One with no copy, a link or a file too big, is told by its size and time: it was counted as changed in every turn.)
          if (after) { if (!(s.absent && after.absent) && !(s.blob && after.blob === s.blob && !(s.perm && after.mode !== s.mode)) && !(s.bad && after.bad && s.at && s.at === after.at)) changed++; }
          else if (!sameAs(s, rel)) changed++;
        }
        let code = false;
        for (const [rel, s] of this.plan(e.id)) if (!ownWhy(rel) && !sameAs(s, rel)) { code = true; break; }
        return { id: e.id, at: e.at, text: e.text, msg: e.msg, users: e.users, changed, code };
      });
    },
    /**
     * Restore code to before checkpoint `id`: { ok, restored, skipped, why, kept }. Nothing is committed.
     * `skipped`: the files that are not as they were then, each with its reason in `why` (by name).
     * NOTHING IS DELETED WHEN A FILE COULD NOT BE PUT BACK (2026-12-22, FC11; the reference app's 2.1.331: "Kept N files created
     * since then, because a restore failed"): the files come back first, and the ones made since are removed only when every one
     * did; else they stay, in `kept`. (Its memory and git's own folder, left alone on purpose, hold nothing up.)
     */
    restore(id) {
      if (!idx.entries.some((e) => e.id === id)) return { ok: false, why: "that checkpoint is gone" };
      const restored = [], skipped = [], kept = [], why = {}, made = [];
      let failed = false;
      const skip = (rel, reason) => { skipped.push(rel); why[rel] = reason || BAD_READ; failed = true; };
      for (const [rel, s] of this.plan(id)) {
        if (sameAs(s, rel)) continue;
        const mine = ownWhy(rel);
        if (mine) { if (mine !== true) { skipped.push(rel); why[rel] = mine; } continue; }
        if (s.bad) { skip(rel, s.why || "it was a link, a hard-linked file, or too big to keep a copy of"); continue; }
        const w = where(rel);
        if (w.is === "bad") { skip(rel, w.why); continue; }
        if (s.absent) { made.push(rel); continue; }
        const buf = blobOf(s.blob);
        if (!buf) { skip(rel, NO_COPY); continue; }
        try { const now = s.perm ? snap(rel, { keep: false }) : null; if (now && now.blob === s.blob) chmodSync(fullOf(rel), s.mode); else putBack(rel, buf, s.mode || 0o644); restored.push(rel); } catch (e) { skip(rel, failWhy(e, "written")); }
      }
      for (const rel of made) {
        if (failed) { kept.push(rel); continue; }
        try { unlinkSync(fullOf(rel)); restored.push(rel); } catch (e) { skipped.push(rel); why[rel] = failWhy(e, "deleted"); }
      }
      return { ok: true, restored, skipped, why, kept };
    },
    /**
     * The conversation went back to before `id`: it and the later checkpoints go. (What they knew of a file that is not as it
     * was before `id`, one that could not be put back or a conversation rewound without its code, goes to the checkpoint
     * before it, which holds the same moment: an undo from there still reaches it. 2026-12-22.)
     */
    dropFrom(id) {
      const plan = this.plan(id);
      idx.entries = idx.entries.filter((e) => e.id < id);
      const last = current();
      if (last) for (const [rel, s] of plan) if (!Object.prototype.hasOwnProperty.call(last.files, rel) && !sameAs(s, rel)) last.files[rel] = s;
      save();
    },
    /** A /compact or a summary: earlier messages are no longer where the checkpoints say (code restore stays). */
    compacted() { for (const e of idx.entries) e.msg = null; save(); },
    /** A /clear: the rewind list starts again from here (the files stay as they are). */
    clear() { idx.entries = []; save(); },
    get entries() { return idx.entries; },
  };
}

/** cleanupPeriodDays (whole days, 1 to 3650) from the person's ~/.claude/settings.json, then the folder's .claude files; later wins. */
export function cleanupDaysFrom({ home = "", folder = "" } = {}) {
  let days = null;
  const files = [];
  if (home) files.push(join(home, ".coder", "settings.json"));
  if (folder) files.push(join(folder, ".coder", "settings.json"), join(folder, ".coder", "settings.local.json"));
  for (const f of files) {
    try {
      const st = lstatSync(f);
      if (!st.isFile() || st.size > 1_000_000) continue;
      const j = JSON.parse(readFileSync(f, "utf8"));
      if (j && Number.isInteger(j.cleanupPeriodDays) && j.cleanupPeriodDays >= 1 && j.cleanupPeriodDays <= 3650) days = j.cleanupPeriodDays;
    } catch { /* none, or not JSON */ }
  }
  return days;
}

/**
 * THE RETENTION SWEEP (2026-12-08, Claude Code's: "deletes a session's file snapshots ... by default about 30 days after the
 * session last saved one. To keep snapshots longer, set cleanupPeriodDays"). `root`: the project's lasting folder. A chat's
 * checkpoints folder goes whole once its index.json and newest blob are older than `days`; `skip` (the chats open now) stay.
 */
export function sweepOldCheckpoints({ root, days = null, now = Date.now(), skip = [] } = {}) {
  const keepDays = Number.isInteger(days) && days >= 1 ? days : CHECKPOINT_KEEP_DAYS;
  const base = join(root, "checkpoints"), cutoff = now - keepDays * 86_400_000, gone = [];
  let chats; try { chats = readdirSync(base); } catch { return gone; }
  for (const chat of chats) {
    if (!CHAT_ID.test(chat) || skip.includes(chat)) continue;
    const dir = join(base, chat);
    try { if (!lstatSync(dir).isDirectory()) continue; } catch { continue; }
    let last = 0;
    try { last = Math.max(last, statSync(join(dir, "index.json")).mtimeMs); } catch { /* none */ }
    try { for (const n of readdirSync(join(dir, "blobs"))) { try { last = Math.max(last, lstatSync(join(dir, "blobs", n)).mtimeMs); } catch { /* gone */ } } } catch { /* none */ }
    if (!last || last >= cutoff) continue;
    try { rmSync(dir, { recursive: true, force: true }); gone.push(chat); } catch { /* left */ }
  }
  return gone;
}
