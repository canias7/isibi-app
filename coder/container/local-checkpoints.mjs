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
import { lstatSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, existsSync, openSync, closeSync, fstatSync, readSync, readdirSync, statSync, rmSync, constants } from "node:fs";
import { join, dirname } from "node:path";

/** The reference app's: "keeps file snapshots for the 100 most recent checkpoints in a session". */
export const CHECKPOINTS_MAX = 100;
/** A file bigger than this is not snapshotted (it is said as skipped when restored). */
export const SNAPSHOT_MAX = 10 * 1024 * 1024;
const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
const SHA = /^[0-9a-f]{64}$/;
/** Claude Code's retention sweep: a chat's snapshots go "about 30 days after the session last saved one", or cleanupPeriodDays. */
export const CHECKPOINT_KEEP_DAYS = 30;

/** A path a checkpoint may name: relative, under the folder, never in git's own folder. */
export function trackPathOk(p) {
  if (typeof p !== "string" || !p || p.length > 500 || /[\0\n\r]/.test(p) || p.startsWith("/") || /^[A-Za-z]:/.test(p) || p.includes("\\")) return false;
  return p.split("/").every((x) => x && x !== "." && x !== ".." && x !== ".git");
}

/**
 * The checkpoints of one chat in one folder. `root`: the project's lasting folder (localDataRoots' memRoot).
 */
export function makeCheckpoints({ root, folder, chat, max = CHECKPOINTS_MAX }) {
  if (!CHAT_ID.test(String(chat || ""))) throw new Error("bad chat");
  const dir = join(root, "checkpoints", chat), blobs = join(dir, "blobs"), indexFile = join(dir, "index.json");
  mkdirSync(blobs, { recursive: true, mode: 0o700 });
  let idx = { next: 1, entries: [], tracked: [], first: {} };
  try { const j = JSON.parse(readFileSync(indexFile, "utf8")); if (j && Array.isArray(j.entries)) idx = { next: Number(j.next) || 1, entries: j.entries, tracked: Array.isArray(j.tracked) ? j.tracked : [], first: j.first && typeof j.first === "object" && !Array.isArray(j.first) ? j.first : {} }; } catch { /* a new chat */ }
  // (An index from before 2026-12-08 has no `first`: each file's earliest snapshot still listed stands in for it.)
  for (const e of idx.entries) for (const [rel, s] of Object.entries(e.files || {})) if (s && s.blob && !Object.prototype.hasOwnProperty.call(idx.first, rel)) idx.first[rel] = s.blob;
  const save = () => { const tmp = indexFile + ".tmp"; writeFileSync(tmp, JSON.stringify(idx), { mode: 0o600 }); renameSync(tmp, indexFile); };

  // Every folder on the way a real folder (never a link); the file a plain one with one name, or not there.
  const where = (rel) => {
    const parts = rel.split("/");
    let at = folder;
    for (const d of parts.slice(0, -1)) {
      at = join(at, d);
      let st; try { st = lstatSync(at); } catch { return "absent"; }
      if (!st.isDirectory()) return "bad";
    }
    let st; try { st = lstatSync(join(folder, rel)); } catch { return "absent"; }
    return st.isFile() && st.nlink === 1 ? "file" : "bad";
  };
  const readPlain = (rel) => {
    const fd = openSync(join(folder, rel), constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try {
      const st = fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || st.size > SNAPSHOT_MAX) return null;
      const buf = Buffer.alloc(st.size); let off = 0;
      while (off < buf.length) { const n = readSync(fd, buf, off, buf.length - off, off); if (!n) break; off += n; }
      return { buf: buf.subarray(0, off), mode: st.mode & 0o777 };
    } finally { closeSync(fd); }
  };
  /** The file as it is now: { blob, mode }, { absent: true }, or { bad: true } (a link, a hard link, too big, unreadable). */
  const snap = (rel) => {
    const w = where(rel);
    if (w === "absent") return { absent: true };
    if (w === "bad") return { bad: true };
    let got; try { got = readPlain(rel); } catch { got = null; }
    if (!got) return { bad: true };
    const sha = createHash("sha256").update(got.buf).digest("hex");
    const f = join(blobs, sha);
    if (!existsSync(f)) writeFileSync(f, got.buf, { mode: 0o600 });
    if (!Object.prototype.hasOwnProperty.call(idx.first, rel)) idx.first[rel] = sha;
    return { blob: sha, mode: got.mode };
  };
  const sameAs = (s, rel) => {
    const now = snap(rel);
    if (s.absent || now.absent) return !!(s.absent && now.absent);
    if (s.bad || now.bad) return false;
    return s.blob === now.blob;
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
    /** Before a file tool changes `rel`: its state then, kept in this turn's checkpoint, and from now on it is tracked. */
    beforeEdit(rel) {
      const e = current();
      if (!e || !trackPathOk(rel) || Object.prototype.hasOwnProperty.call(e.files, rel)) return false;
      e.files[rel] = snap(rel);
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
          const after = nextE && nextE.files[rel] ? nextE.files[rel] : null;
          if (after) { if (!(s.absent && after.absent) && !(s.blob && after.blob === s.blob)) changed++; }
          else if (!sameAs(s, rel)) changed++;
        }
        let code = false;
        for (const [rel, s] of this.plan(e.id)) if (!sameAs(s, rel)) { code = true; break; }
        return { id: e.id, at: e.at, text: e.text, msg: e.msg, users: e.users, changed, code };
      });
    },
    /** Restore code to before checkpoint `id`: { ok, restored, skipped }. Nothing is committed. */
    restore(id) {
      if (!idx.entries.some((e) => e.id === id)) return { ok: false, why: "that checkpoint is gone" };
      const restored = [], skipped = [];
      for (const [rel, s] of this.plan(id)) {
        if (sameAs(s, rel)) continue;
        const w = where(rel);
        if (w === "bad" || s.bad) { skipped.push(rel); continue; }
        try {
          if (s.absent) { if (w === "file") { unlinkSync(join(folder, rel)); restored.push(rel); } continue; }
          const src = join(blobs, s.blob);
          if (!existsSync(src)) { skipped.push(rel); continue; }
          const to = join(folder, rel);
          mkdirSync(dirname(to), { recursive: true });
          if (where(rel) === "bad") { skipped.push(rel); continue; }
          const tmp = to + ".coder-restore-" + process.pid;
          writeFileSync(tmp, readFileSync(src), { mode: s.mode || 0o644 });
          renameSync(tmp, to);
          restored.push(rel);
        } catch { skipped.push(rel); }
      }
      return { ok: true, restored, skipped };
    },
    /** The conversation went back to before `id`: it and the later checkpoints go. */
    dropFrom(id) { idx.entries = idx.entries.filter((e) => e.id < id); save(); },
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
  if (home) files.push(join(home, ".claude", "settings.json"));
  if (folder) files.push(join(folder, ".claude", "settings.json"), join(folder, ".claude", "settings.local.json"));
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
