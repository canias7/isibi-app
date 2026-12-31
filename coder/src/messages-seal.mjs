// WHAT PEOPLE WRITE IN MESSAGES IS KEPT SEALED (2026-12-25): encrypted before it goes into the room's database or the bucket, so whoever
// looks into the storage sees scrambled bytes. Not end-to-end: the server holds the key, and opens things for the people in a chat.
//
// AES-256-GCM as for the GitHub sign-ins (coder-github.mjs), from the same secret, CODER_TOKEN_KEY. Each team has a key of its own,
// made from it with HKDF-SHA256, so nothing of one team opens in another. Each value has 12 new random bytes, and is tied (the
// "additional data") to its team, chat, record, writer and field: one put in another's place does not open. Kept as
//     version (1 byte) | the 12 random bytes | what is sealed, with its 16-byte seal
// as bytes in the bucket and as "gf1:" + base64 in the database. A new way or a new key is a new version number.
//
// A FILE is sealed in parts of 1 MB, each with its number and whether it is the last, so it is sealed and opened a part at a time (a
// Worker has 128 MB), any stretch of it can be asked for, and parts can't be moved, left out or cut off without it being seen.
import { keyBytes, b64, unb64 } from "./coder-github.mjs";

const VERSION = 1, IV = 12, TAG = 16;
export const MARK = "gf1:", PART = 1024 * 1024, MORE = 1 + IV + TAG;
/** `why`: "locked" (the key is not there, or is not the one these were sealed with) or "broken" (this one value does not open). */
export class SealStop extends Error { constructor(why) { super("messages seal: " + why); this.name = "SealStop"; this.why = why; } }

const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { ignoreBOM: true });

/** A team's own seal: { bytes, open, text, words }. `at`: what a value is and where it belongs. Throws "locked" when there is no key. */
export async function sealer(env, team) {
  let raw; try { raw = await keyBytes(env); } catch { throw new SealStop("locked"); }
  const base = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode("gofarther messages"), info: enc.encode("team messages v" + VERSION + "|" + team) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const how = (iv, at) => ({ name: "AES-GCM", iv, tagLength: TAG * 8, additionalData: enc.encode(JSON.stringify([VERSION, team, ...at])) });
  const S = {
    async bytes(b, at) {
      const iv = crypto.getRandomValues(new Uint8Array(IV)), ct = new Uint8Array(await crypto.subtle.encrypt(how(iv, at), key, b)), out = new Uint8Array(1 + IV + ct.length);
      out[0] = VERSION; out.set(iv, 1); out.set(ct, 1 + IV);
      return out;
    },
    async open(b, at) {
      if (b.length < MORE || b[0] !== VERSION) throw new SealStop("broken");
      try { return new Uint8Array(await crypto.subtle.decrypt(how(b.subarray(1, 1 + IV), at), key, b.subarray(1 + IV))); } catch { throw new SealStop("broken"); }
    },
    text: async (s, at) => MARK + b64(await S.bytes(enc.encode(s), at)),
    async words(s, at) { let b; try { b = unb64(s.slice(MARK.length)); } catch { throw new SealStop("broken"); } return dec.decode(await S.open(b, at)); },
  };
  return S;
}

const partAt = (at, i, last) => [...at, "part", i, last ? 1 : 0];
const parts = (size) => Math.ceil(size / PART);

/**
 * A FILE AS IT COMES IN, sealed a part at a time. The body is two bytes with the length of its name, the name, then the file (a name in the
 * address or a header would stand in the server's logs). `sent`: the body's length, when it was said (every browser says it): then the file
 * goes on to the bucket as it comes, and no more than a part or two of it is ever in memory; ten at once would be more than a Worker has.
 * → { name, size, head (its first bytes), bytes (sealed: all of them, or a stream of them) }, or { why: "bigfile" | "nofile" | "bad" }.
 */
export async function sealFile(S, body, { max, sent = 0, at }) {
  if (!body) return { why: "nofile" };
  const r = body.getReader(); let left = new Uint8Array(0);
  const more = async () => { const x = await r.read(); if (x.done) return false; if (!left.length) left = x.value; else { const j = new Uint8Array(left.length + x.value.length); j.set(left); j.set(x.value, left.length); left = j; } return true; };
  const need = async (n) => { while (left.length < n) if (!(await more())) return false; return true; };
  if (!(await need(2))) return { why: "bad" };
  const long = 2 + left[0] * 256 + left[1]; if (long > 4002 || !(await need(long))) { await r.cancel().catch(() => {}); return { why: "bad" }; }
  const name = dec.decode(left.subarray(2, long)); left = left.subarray(long);
  if (sent) {
    const size = sent - long, stop = async (why) => { await r.cancel().catch(() => {}); return { why }; };
    if (size < 1) return stop("nofile");
    if (size > max) return stop("bigfile");
    if (!(await need(Math.min(32, size)))) return stop("bad");
    const head = left.slice(0, Math.min(32, size)), count = parts(size); let i = 0;
    const s = new ReadableStream({
      async pull(c) {
        try {
          const part = new Uint8Array(Math.min(PART, size - i * PART)); let have = 0;
          while (have < part.length) { if (!left.length && !(await more())) throw new Error("the file was cut off"); const n = Math.min(left.length, part.length - have); part.set(left.subarray(0, n), have); have += n; left = left.subarray(n); }
          c.enqueue(await S.bytes(part, partAt(at, i, i === count - 1)));
          if (++i === count) c.close();
        } catch (e) { c.error(e); await r.cancel().catch(() => {}); }
      },
      cancel: (e) => r.cancel(e).catch(() => {}),
    }, { highWaterMark: 0 });
    // (The bucket takes a stream only when its length is known.)
    return { name, size, head, bytes: typeof FixedLengthStream === "function" ? s.pipeThrough(new FixedLengthStream(size + count * MORE)) : s };
  }
  const most = max, out = new Uint8Array(most + parts(most) * MORE), part = new Uint8Array(Math.min(PART, most));
  let head = null, size = 0, have = 0, i = 0, to = 0;
  const shut = async (last) => { if (!head) head = part.slice(0, Math.min(have, 32)); const x = await S.bytes(part.subarray(0, have), partAt(at, i++, last)); out.set(x, to); to += x.length; have = 0; };
  for (;;) {
    while (left.length) {
      if (size + left.length > most) { await r.cancel().catch(() => {}); return { why: "bigfile" }; }
      // (A full part is sealed only when there is more after it: which one is the last is part of the seal.)
      if (have === part.length) await shut(false);
      const n = Math.min(left.length, part.length - have); part.set(left.subarray(0, n), have); have += n; size += n; left = left.subarray(n);
    }
    if (!(await more())) break;
  }
  if (size) await shut(true);
  return { name, size, head: head || new Uint8Array(0), bytes: out.subarray(0, to) };
}

/** Which bytes of the sealed file hold the bytes `from` to `to` of a file: { offset, length }, for the bucket. */
export function sealedRange(size, from, to) {
  const a = Math.floor(from / PART), b = Math.floor(to / PART), whole = size + parts(size) * MORE, offset = a * (PART + MORE);
  return { offset, length: Math.min(whole, (b + 1) * (PART + MORE)) - offset };
}
/** The bytes `from` to `to` of a file, opened a part at a time from `body`, which begins at the part `from` is in. Throws at the first part that does not open. */
async function* opened(S, body, { size, at, from, to }) {
  const r = body.getReader(), count = parts(size);
  try {
    let left = new Uint8Array(0), done = false;
    for (let i = Math.floor(from / PART); i * PART <= to; i++) {
      const want = Math.min(PART, size - i * PART) + MORE, box = new Uint8Array(want); let have = 0;
      while (have < want) {
        if (!left.length) { const x = done ? { done: true } : await r.read(); if (x.done) { done = true; throw new SealStop("broken"); } left = x.value; }
        const n = Math.min(left.length, want - have); box.set(left.subarray(0, n), have); have += n; left = left.subarray(n);
      }
      const b = await S.open(box, partAt(at, i, i === count - 1));
      yield b.subarray(Math.max(0, from - i * PART), Math.min(b.length, to - i * PART + 1));
    }
  } finally { await r.cancel().catch(() => {}); }
}
/** The same, as a body to answer with. The first part is opened before anything is answered. */
export async function openStream(S, body, o) {
  const it = opened(S, body, o); let next = await it.next();
  const s = new ReadableStream({
    async pull(c) { try { if (next === null) next = await it.next(); if (next.done) return c.close(); c.enqueue(next.value); next = null; } catch (e) { c.error(e); } },
    async cancel() { await it.return(); },
  }, { highWaterMark: 0 });
  // (With its length known, the answer says how long it is.)
  return typeof FixedLengthStream === "function" ? s.pipeThrough(new FixedLengthStream(o.to - o.from + 1)) : s;
}
/** A whole file, opened. */
export async function openFile(S, body, { size, at }) {
  const out = new Uint8Array(size); let n = 0;
  for await (const b of opened(S, body, { size, at, from: 0, to: size - 1 })) { out.set(b, n); n += b.length; }
  return out;
}

// WHAT EACH VALUE IS TIED TO.
export const AT = Object.freeze({
  msg: (m, field) => ["message", m.chat, m.id, m.uid, m.kind, field],
  react: (m, uid) => ["reaction", m.chat, m.id, uid],
  chat: (chat) => ["chat", chat, "name"],
  file: (f, field) => ["file", f.chat, f.id, f.uid, field],
  job: (j, field) => ["ask", j.chat, j.id, j.uid, field],
  pic: (chat) => ["picture", chat],
  share: (chat, id) => ["shared", chat, id],
  room: ["room"],
});
