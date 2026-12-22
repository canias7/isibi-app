/**
 * FILES KEYS ARE KEPT IN, AND WHERE A FILE REALLY IS (2026-12-22, tool-by-tool BR14 and BR15): the one check of every file that
 * leaves this computer on Coder's word: file_upload (coder-chrome.mjs) and a page's files (coder-tools.mjs send_file).
 * Claude Code: "a file whose name or folder is one that credentials are kept under, such as .env, a .pem or .key file, or
 * anything under .ssh", and its uploads are "vetted" through links.
 *
 * Until 2026-12-22 the names were looked for with "/" only, so on Windows C:\app\.env, id_rsa and all of .ssh went through; and a
 * link in the folder was judged by its own name and place, so one that led outside, or to a key, was uploaded.
 */
import nodePath from "node:path";
import { lstatSync, statSync, realpathSync, openSync, fstatSync, readFileSync, closeSync, constants as FS } from "node:fs";
import { plainWinPath } from "./coder-winpath.mjs";

/** Names (a whole last part, a backup copy of one too: id_rsa.old, server.pem.bak, .env~). A key's public half (id_rsa.pub) is not one. */
const NAME_RE = /^(?:\.env(?:\..*)?|\.envrc|.*\.(?:pem|key|ppk|p12|pfx)|[._]netrc|\.npmrc|\.pypirc|\.pgpass|\.git-credentials|\.?credentials\.json|\.vault-token|\.terraformrc|credentials\.tfrc\.json|id_(?:rsa|dsa|xmss|ecdsa|ed25519|mldsa\w*)(?:_sk)?)(?:~|\.(?:bak|backup|old|orig|save|copy|swp|\d+))*$/i;
/** Folders: anything under one. */
const DIRS = new Set([".ssh", ".aws", ".gnupg", ".azure", ".okta", ".kube"]);
const DIRS_IN_CONFIG = new Set(["gcloud", "gh", "glab-cli"]);
/** A path's parts, however it is written: / or \, mixed; the dots and spaces Windows drops from a name's end, and a stream (.env::$DATA), taken off. */
const partsOf = (p) => String(plainWinPath(String(p ?? ""))).split(/[\\/]+/).filter(Boolean).map((x, i) => (i === 0 && /^[A-Za-z]:$/.test(x) ? x : x.replace(/:.*$/s, "").replace(/(.)[. ]+$/s, "$1"))).filter(Boolean);
/** Whether a path's name or folder is one keys are kept under. Any case: Windows and the Mac read .ENV as .env. */
export function isKeyPath(p) {
  const parts = partsOf(p).map((x) => x.toLowerCase());
  const last = parts[parts.length - 1] || "";
  if (NAME_RE.test(last)) return true;
  if (last === "config.json" && parts[parts.length - 2] === ".docker") return true;
  return parts.some((x, i) => DIRS.has(x) || (DIRS_IN_CONFIG.has(x) && parts[i - 1] === ".config"));
}
/** Where a file really is: every link on the way followed, and on Windows its long name (ENV~1 is .env). Throws when it isn't there. */
export const realOf = (p) => { try { return realpathSync.native(p); } catch (e) { if (e && (e.code === "ENOENT" || e.code === "ELOOP")) throw e; return realpathSync(p); } };

export const KEY_REFUSED = "its name or folder is where credentials are kept";
/**
 * ONE FILE TO UPLOAD, by the path as given and by where it really is: both inside `root`, neither a key's, neither under a Read
 * deny rule; a plain file with one name on the disk → { name, full (the real file), size, id } or { error }.
 */
export function vetFile(p, { root = "/", readDenied = () => false, P = nodePath, fs = { lstat: lstatSync, stat: statSync, real: realOf } } = {}) {
  const no = (why) => ({ error: "error: " + p + " " + why });
  const base = P.resolve(String(root || "/"));
  const full = P.isAbsolute(p) ? P.resolve(p) : P.resolve(base, p);
  const within = (dir, f) => { const r = P.relative(dir, f); return !!r && r !== ".." && !r.startsWith(".." + P.sep) && !P.isAbsolute(r); };
  let baseReal = base;
  try { baseReal = fs.real(base); } catch { /* as written */ }
  if (/[\u0000-\u001f\u007f]/.test(p)) return no("is refused: its path holds a control character");
  if (!within(base, full) && !within(baseReal, full)) return no("is not inside the working directory");
  if (isKeyPath(full)) return no("is refused: " + KEY_REFUSED);
  // (On Windows a colon past the drive names a stream inside a file, notes.txt:.env, never a file of its own.)
  if (P.sep === "\\" && full.replace(/^[A-Za-z]:/, "").includes(":")) return no("is refused: it names a stream inside a file, not a file");
  if (readDenied(full)) return no("is refused: a permission rule denies reading it");
  let real;
  try { real = fs.real(full); } catch { return { error: "error: there is no file at " + p }; }
  if (!within(baseReal, real)) return no("is refused: it leads outside the working directory through a link. Upload a file that is in the folder itself.");
  if (isKeyPath(real)) return no("is refused: it leads to a file whose " + KEY_REFUSED.replace(/^its /, ""));
  if (real !== full && readDenied(real)) return no("is refused: a permission rule denies reading the file it leads to");
  let st;
  try { st = fs.stat(real, { bigint: true }); } catch { return { error: "error: there is no file at " + p }; }
  if (!st.isFile()) return no("is not a file");
  if (Number(st.nlink) > 1) return no("is refused: it has more than one hard link (as in node_modules). Copy it and upload the copy.");
  return { name: P.basename(full), full: real, size: Number(st.size), id: st.dev + ":" + st.ino };
}
/** A vetted file's bytes: the very file that was checked, or an error when another was put in its place since. */
export function readVetted(f) {
  const fd = openSync(f.full, FS.O_RDONLY | (FS.O_NOFOLLOW || 0));
  try {
    const st = fstatSync(fd, { bigint: true });
    if (!st.isFile() || (f.id && f.id !== st.dev + ":" + st.ino) || Number(st.nlink) > 1 || Number(st.size) !== f.size) throw new Error(f.name + " changed while it was being uploaded: nothing was uploaded. Try again.");
    return readFileSync(fd);
  } finally { closeSync(fd); }
}
