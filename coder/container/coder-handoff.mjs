// CONTINUE IN CLOUD, THE CLOUD COMPUTER'S PART (2026-12-25; desktop/cloud-handoff.js packs, src/coder-handoff.mjs passes on): the files
// of a folder on the person's computer, kept until the chat's first message has made its folder, then put in it once.
//
//   POST /handoff { project, id, n, of, data }   the pack in parts, base64, in order; a part sent twice is taken once
//
// The pack is gzip: a line of JSON, { v, files: [{ p, n, x }], gone: [p] }, and the files' bytes one after another.
//
// ITS PATHS ARE NOT TRUSTED: none out of the folder, none in .git, and never through a link (the folder may be a repository with links
// of its own in it), since this is written by root and handed to the chat's user.
import { appendFile, chmod, lchown, lstat, mkdir, readFile, rm, stat, truncate, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";

export const PACK_MAX = 48 * 1024 * 1024, OUT_MAX = 64 * 1024 * 1024;
export const PACK_LOST = "The files from your computer are not on the cloud computer. Open the chat on your computer and choose Continue in cloud again.";
const okPath = (p) => typeof p === "string" && p.length > 0 && p.length < 1000 && !p.includes("\0") && !p.includes("\\") && p.split("/").every((x) => x && x !== "." && x !== ".." && x.toLowerCase() !== ".git");

export function makeHandoff({ at, owner = null }) {
  const pack = (id) => join(at, "handoff-" + id + ".gz"), done = join(at, "handoff-done");
  const has = (p) => stat(p).then((s) => s.size, () => -1);
  // (One part at a time: the page sends one again when its answer didn't come, and the first may still be on its way.)
  let line = Promise.resolve();
  return {
    part(b) { const r = line.then(() => this.take(b || {})); line = r.catch(() => {}); return r; },
    async take({ id, n, of, data }) {
      if (!/^[a-f0-9]{8,64}$/.test(String(id)) || !Number.isInteger(n) || !Number.isInteger(of) || n < 0 || n >= of || of > 40 || typeof data !== "string") return { ok: false, why: "bad part" };
      const b = Buffer.from(data, "base64"), f = pack(id), meta = f + ".n"; await mkdir(at, { recursive: true });
      // (How many parts are here, and how long they are together: what a restart cut off half-way through a part is taken off again.)
      const [got, size] = (await readFile(meta, "utf8").catch(() => "0 0")).split(" ").map((x) => Number(x) || 0);
      if (n < got) return { ok: true, got };
      if (n > got) return { ok: false, why: "a part is missing", got };
      if (size + b.length > PACK_MAX) return { ok: false, why: "too big" };
      if (n === 0) await writeFile(f, b, { mode: 0o600 }); else { if ((await has(f)) > size) await truncate(f, size); await appendFile(f, b); }
      await writeFile(meta, (n + 1) + " " + (size + b.length), { mode: 0o600 });
      return { ok: true, got: n + 1 };
    },
    /** The pack put in the chat's folder, once: { files } | { already } | { lost } | { why }. */
    async put(id, dir) {
      if (!/^[a-f0-9]{8,64}$/.test(String(id))) return { why: "bad pack" };
      if ((await readFile(done, "utf8").catch(() => "")) === id) return { already: true };
      if ((await has(pack(id))) < 0) return { lost: true };
      let raw, head; try { raw = await promisify(gunzip)(await readFile(pack(id)), { maxOutputLength: OUT_MAX }); const nl = raw.indexOf(10); head = JSON.parse(raw.subarray(0, nl).toString("utf8")); raw = raw.subarray(nl + 1); } catch { return { why: "The files from your computer arrived damaged. Continue in cloud again from the chat on your computer." }; }
      const files = Array.isArray(head.files) ? head.files : [], own = async (p) => { if (owner) await lchown(p, owner.uid, owner.gid); };
      let total = 0; for (const f of files) { if (!f || !okPath(f.p) || !Number.isInteger(f.n) || f.n < 0) return { why: "The files from your computer have a name that can’t be used here." }; total += f.n; }
      if (total !== raw.length) return { why: "The files from your computer arrived damaged. Continue in cloud again from the chat on your computer." };
      /** The folder a file goes in, made when it isn't there; "" when a link or a file is in the way. */
      const parent = async (p, make) => { let d = dir; for (const b of p.split("/").slice(0, -1)) { d = join(d, b); let s = await lstat(d).catch(() => null); if (!s) { if (!make) return ""; await mkdir(d, { mode: 0o755 }); await own(d); s = await lstat(d); } if (!s.isDirectory()) return ""; } return d; };
      const missed = [], long = []; let off = 0, wrote = 0;
      for (const p of Array.isArray(head.gone) ? head.gone : []) if (okPath(p)) { const d = await parent(p, false); if (d) { const x = join(dir, p), s = await lstat(x).catch(() => null); if (s && !s.isDirectory()) await unlink(x); } }
      for (const f of files) {
        const b = raw.subarray(off, off += f.n), x = join(dir, f.p);
        // (A name this disk can't hold, over 255 bytes: that file is said, and the rest go in.)
        if (f.p.split("/").some((y) => Buffer.byteLength(y) > 255)) { long.push(f.p); continue; }
        const d = await parent(f.p, true), s = d ? await lstat(x).catch(() => null) : null;
        if (!d || (s && s.isDirectory())) { missed.push(f.p); continue; }
        if (s) await unlink(x); // (never written through: a link there is taken away, not followed)
        await writeFile(x, b, { flag: "wx", mode: 0o644 }); await chmod(x, f.x ? 0o755 : 0o644); await own(x); wrote++;
      }
      await writeFile(done, id, { mode: 0o600 }); await rm(pack(id), { force: true }); await rm(pack(id) + ".n", { force: true });
      return { files: wrote, missed, ...(long.length ? { long } : {}) };
    },
  };
}
