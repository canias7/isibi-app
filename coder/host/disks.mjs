// WHERE THE COPIES ARE, AND THE COPIES OF ACCOUNTS THAT ARE GONE (2026-12-25). When an account is deleted, its nightly copies and the
// copies its computers were put away in go too. A disk that is not connected at that moment is remembered (host.json, `gone`:
// computers' names, never whose they were) and done as soon as it is back, also after a restart.
//
// ONLY THAT ACCOUNT'S FILES: a file goes only when its whole name is one this program gives (backup.mjs, places.mjs) with exactly that
// computer's name in it, and only from the folder itself. A link of that name goes, never what it leads to; a folder stays.
//
// WHICH DISK IT IS: under a folder like /mnt/d/copies there may be another disk, or none (then it is an empty folder of this
// machine's own disk). So the first copy leaves a small mark in the folder (.gloopy-copies), and a disk counts only by its mark.
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { settleDir } from "./store.mjs";

const MARK = ".gloopy-copies", COPY = /^(gl-[0-9a-f]{20})-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.glbak(\.part)?$/;
/** A nightly copy's computer and time, from its file's whole name; null for any other file. */
export const copyOf = (f) => { const m = COPY.exec(f); return m && { name: m[1], at: Date.UTC(m[2], m[3] - 1, m[4], m[5], m[6], m[7]), part: !!m[8] }; };
const list = (dir) => { try { return readdirSync(dir); } catch { return null; } };
const real = (dir) => { try { return realpathSync(dir); } catch { return ""; } };
function markIn(dir) {
  let fd; try { fd = openSync(join(dir, MARK), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); if (!fstatSync(fd).isFile()) return ""; return (/^[0-9a-f]{16}$/.exec(readFileSync(fd, "utf8").trim()) || [""])[0]; } catch { return ""; } finally { if (fd !== undefined) closeSync(fd); }
}
/** The disk a folder is on; of one that is not there, the disk it would be made on. */
const deviceOf = (dir) => { for (let d = dir; ; d = dirname(d)) { try { return statSync(d).dev; } catch { if (d === dirname(d)) return 0; } } };

/** `data`: the host's records; `save` throws when they can't be written; `wipeAway(name, file)`: places.mjs. */
export function makeDisks({ config, data, save, now, log, wipeAway }) {
  const disks = () => (data.copyDisks ||= []), gone = () => (data.gone ||= []);
  const known = (dir, id) => disks().find((d) => d.dir === dir && d.id === id);
  /** A folder copies are in: known from now on, with its mark. */
  function remember(dir, apart) {
    let id = markIn(dir);
    if (!id) { const fresh = randomBytes(8).toString("hex"); try { writeFileSync(join(dir, MARK), fresh + "\n", { mode: 0o600, flag: "wx" }); settleDir(dir); id = fresh; } catch { /* a disk that takes no more: known by its folder */ } }
    if (known(dir, id)) return;
    disks().push({ dir, id, apart: !!apart });
    // (What waited for a disk never seen before: this is it.)
    if (id) for (const g of gone()) for (const w of g.on) if (w.dir === dir && !w.id) w.id = id;
    data.copyDisks = disks().filter((d) => d.id || d.dir !== dir || !id);
  }
  /** The folder in the settings, when copies of before are in it. */
  function adopt() {
    const dir = config.backupDir && real(config.backupDir);
    if (!dir || known(dir, markIn(dir)) || !(list(dir) || []).some(copyOf)) return;
    remember(dir, deviceOf(dir) !== deviceOf(config.dataDir)); save();
  }
  /** Before copies are written: an empty folder where the other disk should be would fill this machine's own. */
  function mustBeHere(dir) {
    const at = real(dir) || dir;
    if (disks().some((d) => d.dir === at && d.apart) && !known(at, markIn(at)) && deviceOf(at) === deviceOf(config.dataDir)) throw new Error("the disk for the copies (" + dir + ") is not connected");
  }
  const isHere = (d) => (d.id ? markIn(d.dir) === d.id : !!markIn(d.dir) || (list(d.dir) || []).some(copyOf));
  function wipe(dir, name, at, alive) {
    for (const f of list(dir) || []) {
      const c = copyOf(f); if (!c || c.name !== name || (alive && c.at > at)) continue;
      const s = lstatSync(join(dir, f)); if (s.isDirectory()) continue;
      rmSync(join(dir, f)); // (a link: only itself)
    }
    settleDir(dir);
  }
  /** These computers' copies are to go: written down first, so that nothing is forgotten. Throws when it can't be. */
  function note(names) {
    adopt();
    const on = disks().map(({ dir, id }) => ({ dir, id })), set = config.backupDir && (real(config.backupDir) || config.backupDir);
    if (set && !on.some((d) => d.dir === set)) on.push({ dir: set, id: "" });
    const files = new Map(Object.values(data.machines).filter((m) => m.away).map((m) => [m.name, m.away.file])), was = gone();
    data.gone = [...was.filter((g) => !names.includes(g.name)), ...names.map((name) => { const old = was.find((g) => g.name === name); return { name, at: now(), on: [...on, ...((old && old.on) || []).filter((w) => !on.some((d) => d.dir === w.dir && d.id === w.id))], away: files.get(name) || (old && old.away) || true }; })];
    try { save(); } catch (e) { data.gone = was; throw e; }
  }
  /** What it was put away in is gone already (pool.mjs erase). */
  const wiped = (name) => { for (const g of gone()) if (g.name === name) g.away = false; };
  /** What can be done now. Each minute, at the start, and right after an account was deleted. */
  function look() {
    try { adopt(); } catch { /* at the next look */ }
    if (!gone().length) return;
    const before = JSON.stringify(gone()), names = new Set(Object.values(data.machines).map((m) => m.name));
    for (const g of gone()) {
      const alive = names.has(g.name);
      if (g.away) { try { if (wipeAway(g.name, typeof g.away === "string" ? g.away : "", alive ? g.at : Infinity)) g.away = false; } catch (e) { log("a deleted account's copy could not be deleted yet: " + e.message); } }
      g.on = g.on.filter((d) => { try { if (!isHere(d)) return true; wipe(d.dir, g.name, g.at, alive); return false; } catch (e) { log("a deleted account's copy could not be deleted yet: " + e.message); return true; } });
    }
    data.gone = gone().filter((g) => g.away || g.on.length);
    if (JSON.stringify(data.gone) === before) return;
    log(data.gone.length ? "copies of deleted accounts wait for a disk that is not connected" : "the copies of deleted accounts are gone");
    try { save(); } catch { /* done again at the next start: nothing is there any more */ }
  }
  return { remember, mustBeHere, note, wiped, look, /** The folders still waited for. */ waits: () => [...new Set(gone().flatMap((g) => [...g.on.map((d) => d.dir), ...(g.away ? ["where computers are put away"] : [])]))] };
}
