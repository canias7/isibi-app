// FOR THE MATES' SKILLS' TESTS (2026-12-26): one account's calls to /mate-skills on a bucket in memory, a storage that can be made to fail, and
// zips made by hand, lies and all.
import { deflateRawSync } from "node:zlib";
import { bucket } from "../team-fakes.mjs";
import { handleMateSkills } from "../../src/mate-skills.mjs";
import { handleCoderSkills } from "../../src/coder-skills-page.mjs";
import { crc32 } from "../../src/mate-skill-read.mjs";

/** The bucket, with `fail(what, key)` → true where it breaks. */
export function shaky() {
  const b = bucket(), s = { fail: () => false };
  for (const what of ["get", "put", "delete", "list"]) { const real = b[what].bind(b); b[what] = async (k, ...a) => { if (s.fail(what, what === "list" ? k.prefix : k)) throw new Error("storage is down"); return real(k, ...a); }; }
  // (Conditional writes one after the other, as the live storage does them: the fake reads its version before it has the bytes.)
  const put = b.put; let line = Promise.resolve(); b.put = (...a) => { const r = line.then(() => put(...a)); line = r.catch(() => {}); return r; };
  return { b, s };
}
/** `o`: { env, check, side: "coder" for /coder-skills } */
export function person(b, id = "u1", more = {}, o = {}) {
  const user = { id, email: id + "@x.y", ...more };
  const p = { id, user, now: undefined, async raw(method, path, body) {
    const url = new URL("https://gofarther.dev/api/coder/" + (o.side === "coder" ? "coder-skills" : "mate-skills") + path), parts = url.pathname.replace(/^\/api\/coder\//, "").split("/").filter(Boolean);
    return (o.side === "coder" ? handleCoderSkills : handleMateSkills)(new Request(url, { method, ...(body === undefined ? {} : { body: typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body), duplex: "half" }) }), b, user, parts, { ...(p.now ? { now: p.now } : {}), ...(o.env ? { env: o.env } : {}), ...(o.check ? { check: o.check } : {}) });
  }, async call(...a) { const r = await p.raw(...a); return { status: r.status, ...(await r.json()) }; } };
  p.list = () => p.call("GET", ""); p.one = (x) => p.call("GET", "/" + x); p.make = (o = {}) => p.call("POST", "", { name: "A skill", when: "sometimes", text: "Do it.", ...o });
  p.save = (s, o) => p.call("PUT", "/" + s.id, { name: s.name, when: s.when, text: "Do it.", rev: s.rev, ...o });
  p.up = (name, bytes = "hello") => p.call("POST", "/upload?name=" + encodeURIComponent(name), bytes); p.read = (name, bytes) => p.call("POST", "/read?name=" + encodeURIComponent(name), bytes);
  return p;
}
/** A zip of [{ name, body, ...lies }]: `raw` name bytes, `usize`, `crc`, `method`, `flags`, `mode`. */
export function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const f of files) {
    const body = Buffer.from(f.body ?? ""), method = f.method ?? 8, data = method === 8 ? deflateRawSync(body) : body, name = f.raw || Buffer.from(f.name), crc = f.crc ?? crc32(body), usize = f.usize ?? body.length, flags = f.flags ?? 0x800;
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(flags, 6); l.writeUInt16LE(method, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(usize, 22); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(usize, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(((f.mode ?? 0o100644) << 16) >>> 0, 38); c.writeUInt32LE(at, 42);
    parts.push(l, name, data); dir.push(c, name); at += 30 + name.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, d, e]));
}
export const MD = (name = "Trip notes", when = "When I travel", text = "Write it down.") => "---\nname: " + name + "\ndescription: " + when + "\n---\n\n" + text + "\n";
