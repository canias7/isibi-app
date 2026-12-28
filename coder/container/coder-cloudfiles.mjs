// A CLOUD CHAT'S FILES, TO LOOK AT (2026-12-24): the list, one file's text, one file's bytes, all of them as a zip, and, for a chat
// started from scratch, what it made. Read only. This service runs as root and the folder is the chat's own commands' to fill, so
// a file is opened only as a plain file with one name, reached through no link; and files keys are kept in are left out
// (coder-keyfiles.mjs isKeyPath, the same rule as every file that leaves the machine).
import { constants } from "node:fs";
import { open, opendir, realpath, lstat, unlink, statfs } from "node:fs/promises";
import { join, basename } from "node:path";
import { deflateRaw } from "node:zlib";
import { promisify } from "node:util";
import { isKeyPath } from "./coder-keyfiles.mjs";

const deflate = promisify(deflateRaw);
/** Folders of parts that are fetched or made again, not the chat's work. */
export const SKIP_DIRS = new Set([".git", "node_modules", ".next", ".cache", ".venv", "__pycache__"]);
export const LIST_MAX = 5000, TEXT_MAX = 4 * 1024 * 1024, LINES_MAX = 5000, ONE_MAX = 25 * 1024 * 1024, ZIP_MAX = 30 * 1024 * 1024;
const MADE_FILES = 100, MADE_CHARS = 20000;

/** The folder's files, as paths with "/", folders in order: { files, cut, hidden } (`hidden`: how many hold keys). */
export async function listWork(dir, { max = LIST_MAX } = {}) {
  const files = []; let cut = false, hidden = 0;
  const walk = async (at, pre) => {
    const ents = [];
    try { for await (const e of await opendir(at)) { ents.push(e); if (ents.length > 20000) break; } } catch { return; }
    ents.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of ents) {
      if (cut) return;
      if (e.name === ".DS_Store" || e.name === ".git" || e.isSymbolicLink()) continue;
      const rel = pre ? pre + "/" + e.name : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) await walk(join(at, e.name), rel); continue; }
      if (!e.isFile()) continue;
      if (isKeyPath(rel)) { hidden++; continue; }
      if (files.length >= max) { cut = true; return; }
      files.push(rel);
    }
  };
  await walk(dir, "");
  return { files, cut, hidden };
}

const okRel = (f) => typeof f === "string" && f.length > 0 && f.length < 2000 && !/[\\\0]/.test(f) && !f.startsWith("/") && f.split("/").every((x) => x && x !== "." && x !== "..");
const KEYS_WHY = "This file holds keys, so it isn’t shown.", GONE_WHY = "That file isn’t there any more.", ODD_WHY = "This file can’t be shown.";
/** One file, opened safely → { fh, size } or { why }. The handle is checked after it is opened: a folder swapped for a link meanwhile is seen. */
async function openWork(dir, rel) {
  if (!okRel(rel)) return { why: ODD_WHY };
  if (isKeyPath(rel) || rel.split("/").includes(".git")) return { why: KEYS_WHY };
  let fh = null; const no = async (why) => { if (fh) await fh.close().catch(() => {}); return { why }; };
  try {
    const top = await realpath(dir), full = join(top, rel);
    fh = await open(full, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const st = await fh.stat();
    if (!st.isFile() || st.nlink !== 1) return no(ODD_WHY);
    if ((await realpath("/proc/self/fd/" + fh.fd).catch(() => realpath(full))) !== full) return no(ODD_WHY);
    return { fh, size: st.size };
  } catch (e) { return no(e && e.code === "ENOENT" ? GONE_WHY : ODD_WHY); }
}
async function take(fh, n) { const buf = Buffer.alloc(n); let at = 0; while (at < n) { const { bytesRead } = await fh.read(buf, at, n - at, at); if (!bytesRead) break; at += bytesRead; } return buf.subarray(0, at); }

/** One file's text: { ok, file, size, text, lines, cut } or { ok, file, size, binary: true }, or { ok: false, why }. */
export async function readWork(dir, rel) {
  const o = await openWork(dir, rel); if (!o.fh) return { ok: false, why: o.why };
  try {
    const buf = await take(o.fh, Math.min(o.size, TEXT_MAX));
    if (buf.subarray(0, 8000).includes(0)) return { ok: true, file: rel, size: o.size, binary: true };
    const all = buf.toString("utf8").replace(/\r\n/g, "\n").split("\n");
    if (all.length > 1 && all[all.length - 1] === "") all.pop();
    return { ok: true, file: rel, size: o.size, text: all.slice(0, LINES_MAX).join("\n"), lines: all.length, cut: all.length > LINES_MAX || o.size > TEXT_MAX };
  } finally { await o.fh.close().catch(() => {}); }
}
/** One file whole, to save: { ok, name, bytes } or { ok: false, why }. */
export async function bytesOf(dir, rel, { max = ONE_MAX } = {}) {
  const o = await openWork(dir, rel); if (!o.fh) return { ok: false, why: o.why };
  try {
    if (o.size > max) return { ok: false, big: true, why: "This file is over " + max / 1048576 + " MB, so it can’t be downloaded here." };
    return { ok: true, name: basename(rel), bytes: await take(o.fh, o.size) };
  } finally { await o.fh.close().catch(() => {}); }
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** Everything the list shows, as a zip: { ok, bytes, count, hidden } or { ok: false, why }. Never over `max` before packing. */
export async function zipWork(dir, { max = ZIP_MAX } = {}) {
  const l = await listWork(dir);
  const big = { ok: false, big: true, why: "These files are too many for one download (over " + max / 1048576 + " MB or " + LIST_MAX.toLocaleString("en-US") + " files). Download the ones you need from Files." };
  if (l.cut) return big;
  if (!l.files.length) return { ok: false, none: true, why: "There are no files yet." };
  const parts = [], dirs = []; let at = 0, total = 0, count = 0;
  for (const rel of l.files) {
    const f = await bytesOf(dir, rel, { max: max - total });
    if (f.big) return big;
    if (!f.ok) continue; // (gone, or changed into something else, since it was listed)
    total += f.bytes.length;
    const name = Buffer.from(rel, "utf8"), small = await deflate(f.bytes), pack = small.length < f.bytes.length, body = pack ? small : f.bytes;
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x0800, 2); h.writeUInt16LE(pack ? 8 : 0, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(33, 8);
    h.writeUInt32LE(crc32(f.bytes), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(f.bytes.length, 18); h.writeUInt16LE(name.length, 22);
    const mode = (await lstat(join(dir, rel)).catch(() => ({ mode: 0o644 }))).mode & 0o111 ? 0o100755 : 0o100644;
    const tail = Buffer.alloc(14); tail.writeUInt32LE((mode << 16) >>> 0, 6); tail.writeUInt32LE(at, 10);
    dirs.push(Buffer.from("PK\x01\x02\x14\x03", "latin1"), h, tail, name);
    parts.push(Buffer.from("PK\x03\x04", "latin1"), h, name, body); at += 30 + name.length + body.length; count++;
  }
  const size = dirs.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1"); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return { ok: true, bytes: Buffer.concat([...parts, ...dirs, end]), count, hidden: l.hidden };
}

/** What a chat started from scratch made: every file it has, as new, in the shape See changes shows (GitHub's compare). */
export async function madeWork(dir) {
  const l = await listWork(dir), files = [];
  for (const rel of l.files.slice(0, MADE_FILES)) {
    const f = await readWork(dir, rel); if (!f.ok) continue;
    if (f.binary) { files.push({ path: rel, add: 0, del: 0, patch: "" }); continue; }
    const lines = f.text === "" ? [] : f.text.split("\n");
    files.push({ path: rel, add: f.lines === 1 && f.text === "" ? 0 : f.lines, del: 0, patch: lines.length ? ("@@ -0,0 +1" + (f.lines > 1 ? "," + f.lines : "") + " @@\n" + lines.map((x) => "+" + x).join("\n")).slice(0, MADE_CHARS) : "" });
  }
  return { ok: true, files, more: l.files.length - Math.min(l.files.length, MADE_FILES), hidden: l.hidden };
}

// ── MATES' STORAGE (2026-12-28; src/mate-storage.mjs) ──
export const STORED_MAX = 3000, STORED_LOOK = 20000;
/** The disk a folder is on: { used, total } in bytes, or null. */
export const diskOf = (dir) => statfs(dir).then((f) => ({ used: (f.blocks - f.bfree) * f.bsize, total: f.blocks * f.bsize }), () => null);
/**
 * The work folder's files for the Storage page: { stored: [[path, bytes, changed]], newest first, cut, disk: { used, total } | null }. Hidden files and
 * folders, folders of fetched parts, links and files that hold keys are left out. `disk`: the whole disk the folder is on.
 */
export async function storedWork(dir, { max = STORED_MAX, look = STORED_LOOK } = {}) {
  const out = []; let cut = false, n = 0;
  const walk = async (at, pre) => {
    let d; try { d = await opendir(at); } catch { return; }
    const into = [];
    try {
      for await (const e of d) {
        if (++n > look) { cut = true; break; }
        if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
        const rel = pre ? pre + "/" + e.name : e.name;
        if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) into.push([join(at, e.name), rel]); continue; }
        if (!e.isFile() || isKeyPath(rel) || !okRel(rel)) continue;
        const st = await lstat(join(at, e.name)).catch(() => null);
        if (st && st.isFile() && st.nlink === 1) out.push([rel, st.size, Math.round(st.mtimeMs)]);
      }
    } catch { /* the folder went away meanwhile */ }
    for (const [p, r] of into) { if (cut) return; await walk(p, r); }
  };
  await walk(dir, "");
  out.sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1));
  return { stored: out.slice(0, max), cut: cut || out.length > max, disk: await diskOf(dir) };
}
/** One file of the work folder deleted: { ok } or { ok: false, why, gone? }. Its folder is opened first and checked, and the file is deleted through that handle, so a folder swapped for a link meanwhile leads nowhere. */
export async function removeWork(dir, rel) {
  if (!okRel(rel)) return { ok: false, why: ODD_WHY };
  if (isKeyPath(rel) || rel.split("/").some((x) => x.startsWith("."))) return { ok: false, why: "This file can’t be deleted here." };
  let fh = null;
  try {
    const top = await realpath(dir), parts = rel.split("/"), name = parts.pop(), full = join(top, ...parts);
    fh = await open(full, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_DIRECTORY);
    const at = "/proc/self/fd/" + fh.fd;
    if ((await realpath(at)) !== full || !(await lstat(at + "/" + name)).isFile()) return { ok: false, why: "This file can’t be deleted here." };
    await unlink(at + "/" + name);
    return { ok: true };
  } catch (e) { return e && e.code === "ENOENT" ? { ok: false, gone: true, why: GONE_WHY } : { ok: false, why: "This file can’t be deleted here." }; }
  finally { if (fh) await fh.close().catch(() => {}); }
}
