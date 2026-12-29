// GLOOPY'S HOST: ENCRYPTED COPIES (2026-12-24) of the computers' files and browser sign-ins, in a folder on another disk.
// The key is GLOOPY_BACKUP_KEY, typed in by the owner and kept somewhere else too: without it a copy can't be opened.
//
// A copy is one file: "GLBAK1\n", 16 bytes of salt, then pieces of at most 1 MB, each [4 bytes: length and, in the top bit, whether
// it is the last][the piece, AES-256-GCM][16 bytes: its tag]. Each piece's number and last-mark are part of what is checked, so
// one that was changed, moved, or cut short is refused as a whole, before anything is put in place.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { accessSync, constants, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, statfsSync, realpathSync, openSync, fsyncSync, closeSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { Transform, PassThrough, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";
import { dirname, join, sep } from "node:path";
import { machineName, settleDir } from "./store.mjs";
import { copyOf } from "./disks.mjs";

const HEAD = Buffer.from("GLBAK1\n"), PIECE = 1 << 20;
export const KEY_MIN = 20;
const keyOf = (pass, salt) => { if (typeof pass !== "string" || pass.trim().length < KEY_MIN) throw new Error("GLOOPY_BACKUP_KEY is missing or shorter than " + KEY_MIN + " characters"); return scryptSync(pass.trim(), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 1 << 27 }); };
const nonceOf = (n, last) => { const b = Buffer.alloc(12); b[0] = last ? 1 : 0; b.writeBigUInt64BE(BigInt(n), 4); return b; };

export function sealer(pass) {
  const salt = randomBytes(16), key = keyOf(pass, salt);
  let buf = Buffer.alloc(0), n = 0;
  const piece = (data, last) => { const c = createCipheriv("aes-256-gcm", key, nonceOf(n++, last)); const body = Buffer.concat([c.update(data), c.final()]); const len = Buffer.alloc(4); len.writeUInt32BE((last ? 0x80000000 : 0) + body.length); return Buffer.concat([len, body, c.getAuthTag()]); };
  const t = new Transform({
    transform(d, _, cb) { buf = Buffer.concat([buf, d]); while (buf.length > PIECE) { this.push(piece(buf.subarray(0, PIECE), false)); buf = buf.subarray(PIECE); } cb(); },
    flush(cb) { this.push(piece(buf, true)); cb(); },
  });
  t.push(Buffer.concat([HEAD, salt]));
  return t;
}
export function opener(pass) {
  let buf = Buffer.alloc(0), key = null, n = 0, over = false;
  return new Transform({
    transform(d, _, cb) {
      try {
        buf = Buffer.concat([buf, d]);
        if (!key) { if (buf.length < HEAD.length + 16) return cb(); if (!buf.subarray(0, HEAD.length).equals(HEAD)) throw new Error("this is not a copy made by this program"); key = keyOf(pass, buf.subarray(HEAD.length, HEAD.length + 16)); buf = buf.subarray(HEAD.length + 16); }
        while (buf.length >= 4) {
          const x = buf.readUInt32BE(0), last = x >= 0x80000000, len = x % 0x80000000;
          if (over || len > PIECE) throw new Error("the copy is damaged");
          if (buf.length < 4 + len + 16) break;
          const c = createDecipheriv("aes-256-gcm", key, nonceOf(n++, last)); c.setAuthTag(buf.subarray(4 + len, 20 + len));
          let out; try { out = Buffer.concat([c.update(buf.subarray(4, 4 + len)), c.final()]); } catch { throw new Error("the copy is damaged, or the key is not the one it was made with"); }
          this.push(out); over = last; buf = buf.subarray(20 + len);
        }
        cb();
      } catch (e) { cb(e); }
    },
    flush(cb) { cb(over && !buf.length ? null : new Error("the copy is cut short")); },
  });
}

/** What to type when this program's service may not write in a folder (systemd lets it into its own ones only); any other error as it is. */
export const notWritable = (dir, e) => (["EROFS", "EACCES", "EPERM"].includes(e.code) ? new Error("the host's program may not write in " + dir + ". Type: sudo systemctl edit gloopy-host   and add the two lines [Service] and ReadWritePaths=-" + dir + "   then: sudo systemctl restart gloopy-host. (On a Linux disk the folder must be its own too: sudo chown gloopy " + dir + ")") : e);
/**
 * A folder outside the computers' own: refused inside it; `sameDisk` when it is on the same disk (no help if that one dies). On WSL this Linux's whole
 * disk is a file on `windowsDisk`, which looks like another one from here and is not (2026-12-29).
 */
export function checkPlace(dir, dataDir, windowsDisk = "") {
  try { mkdirSync(dir, { recursive: true, mode: 0o700 }); accessSync(dir, constants.W_OK); }
  catch (e) { throw notWritable(dir, e); }
  const real = realpathSync(dir), data = realpathSync(dataDir);
  if (real === data || real.startsWith(data + sep) || data.startsWith(real + sep)) throw new Error("the copies must go outside " + dataDir + ", on another disk");
  return { dir: real, sameDisk: statSync(real).dev === statSync(data).dev || (!!windowsDisk && (real === windowsDisk || real.startsWith(windowsDisk + sep))) };
}
const mine = (name) => new RegExp("^" + name + "-\\d{8}T\\d{6}Z\\.glbak$");

/** One copy, opened and read whole into `to`: throws when anything in it is not as it was written. */
export const readCopy = (file, pass, to, { signal } = {}) => pipeline(createReadStream(file), opener(pass), createGunzip(), to, { signal });
/** A copy's first line said, the computer's files passed on. */
export function onlyFiles() { let past = false; return new Transform({ transform(d, _, cb) { if (!past) { const i = d.indexOf(10); if (i < 0) return cb(); past = true; d = d.subarray(i + 1); } cb(null, d); } }); }
const summed = () => { const h = createHash("sha256"); let n = 0; return { through: () => new Transform({ transform(d, _, cb) { h.update(d); n += d.length; cb(null, d); } }), into: () => new Writable({ write(d, _, cb) { h.update(d); n += d.length; cb(); } }), get said() { return h.digest("hex") + " " + n; } }; };
/**
 * A COMPUTER'S FILES WRITTEN TO `file`, AND CHECKED (2026-12-25): what is on the disk is read back, opened with the key and
 * compared with what went in, before it gets its name. Anything wrong, or `signal`: no file, and an error. Answers its bytes.
 */
export async function writeCopy({ driver, rec, id = rec.id, file, pass, signal }) {
  const part = file + ".part", from = new PassThrough({ highWaterMark: 1 << 20 }), went = summed(), came = summed();
  try {
    const written = pipeline(from, went.through(), createGzip({ level: 1 }), sealer(pass), createWriteStream(part, { mode: 0o600 }), { signal });
    from.write(Buffer.from(JSON.stringify({ v: 1, id, driver: driver.name, at: Date.now() }) + "\n"));
    try { await Promise.race([driver.copyOut(rec, from), written.then(() => new Promise(() => {}))]); from.end(); await written; }
    catch (e) { from.destroy(); await written.catch(() => {}); throw e; }
    const fd = openSync(part, "r"); try { fsyncSync(fd); } finally { closeSync(fd); }
    await readCopy(part, pass, came.into(), { signal });
    if (went.said !== came.said) throw new Error("the copy does not read back as it was written");
    renameSync(part, file); settleDir(dirname(file));
    return statSync(file).size;
  } catch (e) { rmSync(part, { force: true }); throw e; }
}
/** Whether a copy can be opened with this key (its first piece only: quick). */
export async function opensWith(file, pass) {
  const say = opener(pass), from = createReadStream(file, { end: PIECE + 64 });
  try { return await new Promise((ok) => { say.once("data", () => ok(true)); say.once("error", () => ok(false)); from.once("error", () => ok(false)); from.pipe(say); }); } finally { from.destroy(); say.destroy(); }
}

export async function backupAll({ pool, driver, dir, dataDir, pass, keep = 7, only = null, leaveGb = 0, windowsDisk = "", freeGb = (d) => { const s = statfsSync(d); return (s.bavail * s.bsize) / 2 ** 30; }, now = () => new Date(), log = () => {} }) {
  keyOf(pass, Buffer.alloc(16));
  if (pool.disks) pool.disks.mustBeHere(dir);
  const place = checkPlace(dir, dataDir, windowsDisk), out = [];
  if (pool.disks) pool.disks.remember(place.dir, !place.sameDisk);
  for (const f of readdirSync(place.dir)) if ((copyOf(f) || {}).part) rmSync(join(place.dir, f), { force: true }); // (one a power cut left half way)
  /** On the computers' own disk: a copy that doesn't fit would fill it, and a full one damages every computer's files. */
  const roomFor = async (gb) => { if (place.sameDisk && leaveGb && (await freeGb(place.dir)) < gb + leaveGb) throw new Error("no room for its copy on this disk"); };
  for (const id of only ? [only] : pool.ids()) {
    const name = machineName(id), named = (at) => join(place.dir, name + "-" + at.toISOString().replace(/[-:]|\.\d+/g, "") + ".glbak");
    let file = named(now()), r;
    const away = pool.places && pool.places.awayFile(id);
    if (away) {
      // (Put away: its copy is made and checked already, and is the same kind of file.)
      file = named(new Date(away.at));
      try { if (!existsSync(file)) { await roomFor(statSync(away.file).size / 2 ** 30); await copyFile(away.file, file + ".part"); const fd = openSync(file + ".part", "r"); try { fsyncSync(fd); } finally { closeSync(fd); } renameSync(file + ".part", file); settleDir(place.dir); } r = { ok: true, bytes: statSync(file).size, away: true }; }
      catch (e) { rmSync(file + ".part", { force: true }); r = { ok: false, why: "error", say: String(e.message).slice(0, 300) }; }
    } else {
      // (Asleep first, so its files are whole; one with a job going on is left for the next time.)
      r = await pool.alone(id, async (rec) => { if (rec.made === false) return { ok: false, why: "empty" }; await roomFor((driver.usedGb && driver.usedGb(rec)) || 0); return { bytes: await writeCopy({ driver, rec, id, file, pass }) }; });
      if (r.why === "empty") continue;
    }
    // (Its account was deleted meanwhile.)
    if (r.ok && !pool.ids().includes(id)) { rmSync(file, { force: true }); continue; }
    if (r.ok) for (const old of readdirSync(place.dir).filter((f) => mine(name).test(f)).sort().slice(0, -keep)) rmSync(join(place.dir, old));
    log("copy of " + name + ": " + (r.ok ? Math.round(r.bytes / 1048576) + " MB" : r.why === "busy" ? "busy, next time" : r.say || r.why));
    out.push({ name, id, ...r, ...(r.ok ? { file } : {}) });
  }
  return { copies: out, ...(place.sameDisk ? { warning: "The copies are on the same disk as the computers: a broken disk would take both." } : {}) };
}

/** A copy put back in its account's computer. Read and checked whole first; nothing is changed by one that is damaged. */
export async function restore({ pool, driver, file, pass }) {
  if (typeof file !== "string" || !file) throw new Error("say which copy: gloopy-host restore <file>");
  try { accessSync(file, constants.R_OK); } catch (e) { throw new Error(e.code === "EACCES" ? "the host's program may not read " + file + ". Put it outside /home, then: sudo chown gloopy " + file : "there is no file " + file + " (one in /home is not seen from here: put it somewhere else)"); }
  let head = "", said = false;
  await readCopy(file, pass, new Writable({ write(d, _, cb) { if (!said) { head += d.subarray(0, 4096).toString("latin1"); said = head.includes("\n") || head.length > 4096; } cb(); } }));
  let h = null; try { h = JSON.parse(head.slice(0, head.indexOf("\n"))); } catch { h = null; }
  if (!h || h.v !== 1 || typeof h.id !== "string") throw new Error("this is not a copy made by this program");
  if (h.driver !== driver.name) throw new Error("this copy is of a " + h.driver + " computer and this host makes " + driver.name + " ones");
  const r = await pool.putBack(h.id, async (rec) => { await copyBack({ driver, rec, file, pass });
    // (A reset from before is not this copy's: at its next start its first program would clear the files just put back.)
    if (rec.renewKeep) rec.renewKeep = "all"; delete rec.renewLater;
    return { name: rec.name }; });
  return r.why === "accounts" ? { ...r, say: "every place is taken: make maxComputers bigger in host.json, then sudo gloopy-host install and sudo systemctl restart gloopy-host. Nothing was changed" } : r;
}
/** A copy's files into this computer (its place is made already). */
export async function copyBack({ driver, rec, file, pass }) {
  const files = onlyFiles(), got = readCopy(file, pass, files); got.catch(() => {});
  await driver.copyIn(rec, files);
  await got;
}
