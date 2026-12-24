// GLOOPY'S HOST: ITS RECORDS (2026-12-24): one JSON file, written whole beside the old one and then put in its place, so a
// power cut leaves the old or the new, never half of one.
import { mkdirSync, readFileSync, writeFileSync, renameSync, openSync, fsyncSync, closeSync, existsSync } from "node:fs";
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

export function openStore(file) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  let data = null;
  if (existsSync(file)) {
    // (A record that can't be read stops the host: starting empty would lose which disk is whose.)
    try { data = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new Error("The host's record " + file + " can't be read (" + e.message + "). Put back a copy before starting."); }
  }
  data = { machines: {}, line: [], ...(data && typeof data === "object" ? data : {}) };
  return {
    data,
    save() {
      const tmp = file + ".new";
      writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
      const fd = openSync(tmp, "r"); try { fsyncSync(fd); } finally { closeSync(fd); }
      renameSync(tmp, file);
    },
  };
}
/** The same, in memory (tests). */
export const memoryStore = (data = {}) => ({ data: { machines: {}, line: [], ...data }, save() {} });
