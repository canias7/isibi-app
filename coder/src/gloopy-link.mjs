// THE LINK BETWEEN CODER'S WORKER AND GLOOPY'S HOST (2026-12-24; coder/host): the machine that runs one computer for each
// account. Both sides hold one secret, GLOOPY_HOST_SECRET, typed in by hand on each; it is never sent. Every request, in
// either direction, carries a signature over: which direction it goes, the method, the path with its query, the account it
// is about, when it was made, a number used once, and its body. So nobody in between (or who finds the host's address) can
// make a request, change one, or send an old one again:
//   · wrong key, or anything changed                     → "signature"
//   · made more than LINK_WINDOW_MS ago (or from now)     → "clock"
//   · seen before (the host remembers for the window)     → "repeated"
//   · made before the host started (its memory is empty)  → "clock"
// The answers are signed too, tied to the request they answer, so an answer from anything else at that address (a tunnel's
// error page, another program) is never taken for the host's.
// The same file runs on Cloudflare and in Node: only WebCrypto, nothing else.

/** The direction of a request: each has a key of its own, so one can never be passed off as the other. */
export const TO_HOST = "to-host", TO_WORKER = "to-worker";
export const LINK_WINDOW_MS = 60_000;
/** Shorter secrets are refused outright: the link stays closed. */
export const SECRET_MIN = 32;
const V = "gloopy-link-1";
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const secretOk = (s) => typeof s === "string" && s.trim().length >= SECRET_MIN;

const bytesOf = (b) => (b === null || b === undefined ? new Uint8Array(0) : typeof b === "string" ? enc.encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b));
export const bodyHash = async (b) => hex(await crypto.subtle.digest("SHA-256", bytesOf(b)));

const keys = new Map(); // (secret + use → its key; a handful at most)
async function keyFor(secret, use) {
  if (!secretOk(secret)) throw new Error("GLOOPY_HOST_SECRET is missing or too short");
  const id = use + "\n" + secret.trim();
  let k = keys.get(id);
  if (!k) {
    const base = await crypto.subtle.importKey("raw", enc.encode(secret.trim()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const raw = await crypto.subtle.sign("HMAC", base, enc.encode(V + "\nkey\n" + use));
    k = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    if (keys.size > 20) keys.clear();
    keys.set(id, k);
  }
  return k;
}
const sign = async (secret, use, parts) => hex(await crypto.subtle.sign("HMAC", await keyFor(secret, use), enc.encode(parts.join("\n"))));
/** (WebCrypto's own check: it takes the same time whatever is wrong.) */
async function check(secret, use, parts, sig) {
  if (!/^[0-9a-f]{64}$/.test(String(sig || ""))) return false;
  const raw = Uint8Array.from(sig.match(/../g).map((x) => parseInt(x, 16)));
  return crypto.subtle.verify("HMAC", await keyFor(secret, use), raw, enc.encode(parts.join("\n")));
}
const newNonce = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const get = (h, k) => String((typeof h.get === "function" ? h.get(k) : h[k]) || "");
export const ACCOUNT_RE = /^[\w-]{1,100}$/;

const askParts = (dir, q) => [V, "ask", dir, q.method, q.path, q.account, q.at, q.nonce, q.hash];
/** The headers that sign a request. `path` with its query; `account` may be "" (a request about none). */
export async function signAsk(secret, dir, { method = "GET", path, account = "", body = null }, { now = Date.now(), nonce = newNonce() } = {}) {
  const hash = await bodyHash(body);
  const at = String(now);
  return { "x-gl-account": account, "x-gl-at": at, "x-gl-nonce": nonce, "x-gl-hash": hash, "x-gl-sig": await sign(secret, dir, askParts(dir, { method: method.toUpperCase(), path, account, at, nonce, hash })) };
}
/**
 * A request's headers alone, before any of its body is read (2026-12-24): what is signed holds the body's hash, so a stranger's
 * request is refused without keeping a byte of it. { ok, account, nonce, at, hash } or { ok: false, why }. Not enough by
 * itself: checkAsk also looks at the body, the clock and the number used once.
 */
export async function checkAskHead(secret, dir, { method = "GET", path, headers }) {
  const no = (why) => ({ ok: false, why });
  if (!secretOk(secret)) return no("secret");
  const account = get(headers, "x-gl-account"), at = get(headers, "x-gl-at"), nonce = get(headers, "x-gl-nonce"), hash = get(headers, "x-gl-hash");
  if (!/^\d{10,16}$/.test(at) || !/^[0-9a-f]{32}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(hash) || (account && !ACCOUNT_RE.test(account))) return no("signature");
  // (The signature first: a stranger learns nothing about the clock or what was seen.)
  if (!(await check(secret, dir, askParts(dir, { method: method.toUpperCase(), path, account, at, nonce, hash }), get(headers, "x-gl-sig")))) return no("signature");
  return { ok: true, account, nonce, at: Number(at), hash };
}
/**
 * A request checked: { ok, account, nonce, at } or { ok: false, why }. `seen`: noncesSeen() for a side that can remember;
 * `notBefore`: nothing made before this is taken (the host's start).
 */
export async function checkAsk(secret, dir, { method = "GET", path, headers, body = null }, { now = Date.now(), seen = null, notBefore = 0 } = {}) {
  const no = (why) => ({ ok: false, why });
  const h = await checkAskHead(secret, dir, { method, path, headers });
  if (!h.ok) return h;
  if ((await bodyHash(body)) !== h.hash) return no("signature");
  if (Math.abs(now - h.at) > LINK_WINDOW_MS || h.at < notBefore) return no("clock");
  if (seen && !seen.first(h.nonce, now)) return no("repeated");
  return { ok: true, account: h.account, nonce: h.nonce, at: h.at };
}

const STREAM = "stream";
const answerParts = (dir, nonce, status, state, hash) => [V, "answer", dir, nonce, String(status), state, hash];
/** The headers that sign an answer. `body` null: a stream, whose pieces are not covered (only that the host began it). */
export async function signAnswer(secret, dir, { nonce, status, state = "", body = null }) {
  const hash = body === null ? STREAM : await bodyHash(body);
  return { "x-gl-state": state, "x-gl-answer": await sign(secret, dir, answerParts(dir, nonce, status, state, hash)) };
}
/** Whether an answer is the other side's own, to the request `nonce`. */
export async function checkAnswer(secret, dir, { nonce, status, headers, body = null }) {
  const hash = body === null ? STREAM : await bodyHash(body);
  return check(secret, dir, answerParts(dir, nonce, status, get(headers, "x-gl-state"), hash), get(headers, "x-gl-answer")).catch(() => false);
}

/** The numbers used once, remembered for as long as a request carrying one could still pass the clock check. */
export function noncesSeen({ keepMs = LINK_WINDOW_MS * 2 + 5000, max = 200_000 } = {}) {
  const at = new Map();
  let swept = 0;
  return {
    get size() { return at.size; },
    first(nonce, now = Date.now()) {
      if (now - swept > 10_000) { swept = now; for (const [n, t] of at) { if (now - t > keepMs) at.delete(n); else break; } }
      if (at.has(nonce)) return false;
      // (Full: refused, never forgotten early. That many signed requests in two minutes is not a person.)
      if (at.size >= max) return false;
      at.set(nonce, now);
      return true;
    },
  };
}
