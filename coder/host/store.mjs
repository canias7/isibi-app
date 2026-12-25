// GLOOPY'S HOST: ITS RECORDS (2026-12-24): one JSON file, written whole beside the old one and then put in its place, so a
// power cut leaves the old or the new, never half of one. The one before stays beside it (.last), for a disk that damaged the newest.
import { mkdirSync, readFileSync, writeFileSync, renameSync, openSync, fsyncSync, closeSync, existsSync, linkSync, rmSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { dirname } from "node:path";

/**
 * WHOSE COMPUTER, AND OF WHICH KIND, in one word: Gloopy's is the account's id; another kind's has it after a colon
 * ("ann" · "ann:coder"). An account's id never has a colon (src/gloopy-link.mjs ACCOUNT_RE).
 */
export const partsOf = (id) => { const s = String(id), i = s.indexOf(":"); return i < 0 ? { account: s, kind: "gloopy" } : { account: s.slice(0, i), kind: s.slice(i + 1) }; };
/** A computer's name: made from whose it is, which it does not show. */
export const machineName = (id) => "gl-" + createHash("sha256").update("gloopy:" + id).digest("hex").slice(0, 20);
export const newKey = () => randomBytes(32).toString("hex");

/** A folder's own changes (a file renamed or gone in it) outlast a power cut from here on. */
export function settleDir(dir) { let fd; try { fd = openSync(dir, "r"); fsyncSync(fd); } catch { /* a disk that has no such thing */ } finally { if (fd !== undefined) closeSync(fd); } }

export function openStore(file, { log = () => {} } = {}) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const last = file + ".last", read = (f) => { const d = JSON.parse(readFileSync(f, "utf8")); if (!d || typeof d !== "object" || !d.machines) throw new Error("it is not a record"); return d; };
  let data = null, damaged = false;
  if (existsSync(file) || existsSync(last)) {
    // (With neither readable the host stops: starting empty would lose which disk is whose. What is on the disk itself is
    // compared with the records at each start: places.mjs.)
    try { data = read(file); } catch (e) {
      damaged = true;
      try { data = read(last); } catch { throw new Error("The host's record " + file + " can't be read (" + e.message + "). Put back a copy before starting."); }
      log("the newest records could not be read (" + e.message + "): the ones before are used");
    }
  }
  data = { machines: {}, line: [], ...(data && typeof data === "object" ? data : {}) };
  return {
    data,
    save() {
      const tmp = file + ".new";
      writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
      const fd = openSync(tmp, "r"); try { fsyncSync(fd); } finally { closeSync(fd); }
      // (Never the damaged one in place of the good one.)
      if (!damaged && existsSync(file)) { rmSync(last, { force: true }); try { linkSync(file, last); } catch { /* one copy, as before */ } }
      renameSync(tmp, file); damaged = false; settleDir(dirname(file));
    },
  };
}
/** The same, in memory (tests). */
export const memoryStore = (data = {}) => ({ data: { machines: {}, line: [], ...data }, save() {} });
