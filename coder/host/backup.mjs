// GLOOPY'S HOST: ENCRYPTED COPIES (2026-12-24) of the computers' files and browser sign-ins, in a folder on another disk.
// The key is GLOOPY_BACKUP_KEY, typed in by the owner and kept somewhere else too: without it a copy can't be opened.
//
// A copy is one file: "GLBAK1\n", 16 bytes of salt, then pieces of at most 1 MB, each [4 bytes: length and, in the top bit, whether
// it is the last][the piece, AES-256-GCM][16 bytes: its tag]. Each piece's number and last-mark are part of what is checked, so
// one that was changed, moved, or cut short is refused as a whole, before anything is put in place.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream, mkdirSync, readdirSync, renameSync, rmSync, statSync, realpathSync, openSync, fsyncSync, closeSync } from "node:fs";
import { Transform, PassThrough } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";
import { join, sep } from "node:path";
import { machineName } from "./store.mjs";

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

/** A folder outside the computers' own: refused inside it; `sameDisk` when it is on the same disk (no help if that one dies). */
export function checkPlace(dir, dataDir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const real = realpathSync(dir), data = realpathSync(dataDir);
  if (real === data || real.startsWith(data + sep) || data.startsWith(real + sep)) throw new Error("the copies must go outside " + dataDir + ", on another disk");
  return { dir: real, sameDisk: statSync(real).dev === statSync(data).dev };
}
const mine = (name) => new RegExp("^" + name + "-\\d{8}T\\d{6}Z\\.glbak$");

export async function backupAll({ pool, driver, dir, dataDir, pass, keep = 7, only = null, now = () => new Date(), log = () => {} }) {
  keyOf(pass, Buffer.alloc(16));
  const place = checkPlace(dir, dataDir), out = [];
  for (const id of only ? [only] : pool.ids()) {
    const name = machineName(id), file = join(place.dir, name + "-" + now().toISOString().replace(/[-:]|\.\d+/g, "") + ".glbak"), part = file + ".part";
    // (Asleep first, so its files are whole; one with a job going on is left for the next time.)
    const r = await pool.alone(id, async (rec) => {
      const from = new PassThrough({ highWaterMark: 1 << 20 });
      const written = pipeline(from, createGzip({ level: 1 }), sealer(pass), createWriteStream(part, { mode: 0o600 }));
      const head = Buffer.from(JSON.stringify({ v: 1, id, driver: driver.name, at: Date.now() }) + "\n");
      from.write(head);
      try { await Promise.race([driver.copyOut(rec, from), written.then(() => new Promise(() => {}))]); from.end(); await written; }
      catch (e) { from.destroy(); await written.catch(() => {}); rmSync(part, { force: true }); throw e; }
      const fd = openSync(part, "r"); try { fsyncSync(fd); } finally { closeSync(fd); }
      renameSync(part, file);
      return { bytes: statSync(file).size };
    });
    if (r.ok) for (const old of readdirSync(place.dir).filter((f) => mine(name).test(f)).sort().slice(0, -keep)) rmSync(join(place.dir, old));
    log("copy of " + name + ": " + (r.ok ? Math.round(r.bytes / 1048576) + " MB" : r.why === "busy" ? "busy, next time" : r.say || r.why));
    out.push({ name, id, ...r, ...(r.ok ? { file } : {}) });
  }
  return { copies: out, ...(place.sameDisk ? { warning: "The copies are on the same disk as the computers: a broken disk would take both." } : {}) };
}

/** A copy put back in its account's computer. Read and checked whole first; nothing is changed by one that is damaged. */
export async function restore({ pool, driver, file, pass }) {
  const read = (to) => pipeline(createReadStream(file), opener(pass), createGunzip(), to);
  let head = "", said = false;
  await read(new Transform({ transform(d, _, cb) { if (!said) { head += d.subarray(0, 4096).toString("latin1"); said = head.includes("\n") || head.length > 4096; } cb(); } }));
  let h = null; try { h = JSON.parse(head.slice(0, head.indexOf("\n"))); } catch { h = null; }
  if (!h || h.v !== 1 || typeof h.id !== "string") throw new Error("this is not a copy made by this program");
  if (h.driver !== driver.name) throw new Error("this copy is of a " + h.driver + " computer and this host makes " + driver.name + " ones");
  return pool.putBack(h.id, async (rec) => {
    let skipped = false;
    const files = new Transform({ transform(d, _, cb) { if (!skipped) { const i = d.indexOf(10); if (i < 0) return cb(); skipped = true; d = d.subarray(i + 1); } cb(null, d); } });
    const got = read(files); got.catch(() => {});
    await driver.copyIn(rec, files);
    await got;
    return { name: rec.name };
  });
}
