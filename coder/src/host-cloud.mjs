// THE OWN HOST, AS THIS WORKER REACHES IT (2026-12-24): what Gloopy's computers (gloopy-cloud.mjs) and Coder's cloud chats
// (coder-cloud.mjs) share: the signed requests, the waiting lines and the lists under a key.
//
//   GLOOPY_HOST_URL     the host's address (its Cloudflare tunnel), https
//   GLOOPY_HOST_SECRET  a secret, typed in by hand here and on the host: the same on both
//
// Each product has its own switch and its own list of accounts, beside this.
import { signAsk, checkAsk, checkAnswer, secretOk, TO_HOST, TO_WORKER } from "./gloopy-link.mjs";
import { updateJson } from "./coder-store.mjs";
import { emailsOf, openToEmail, EVERYONE } from "./coder-open.mjs";

/** The host waits up to 75 seconds for a computer to start; Cloudflare gives up on a silent answer at 100. */
const ASK_MS = 95_000;
const AT_ONCE = 5;
export { emailsOf };
/**
 * Whom a product's cloud is open to: the emails on its list. The word "everyone" on it (2026-12-24) is everyone Coder itself is
 * open to (CODER_USERS), so nobody is added twice. Never wider than that, and an empty list is still nobody.
 */
export function openTo(list, env) {
  const on = emailsOf(list);
  return (user) => { const e = String((user && user.email) || "").trim().toLowerCase(); return !!e && e !== EVERYONE && (on.includes(e) || (on.includes(EVERYONE) && openToEmail(env, e))); };
}
export const reply = (o, status) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
/** A request's body, or null as soon as it is over `max` bytes: the rest is never kept in this Worker's memory. */
export async function bodyUpTo(request, max) {
  if (Number(request.headers.get("content-length")) > max) return null;
  const parts = []; let n = 0;
  if (request.body) for (const r = request.body.getReader(); ;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { await r.cancel().catch(() => {}); return null; } parts.push(value); }
  const out = new Uint8Array(n); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const read = (r) => { try { return JSON.parse(new TextDecoder().decode(r.body)); } catch { return {}; } };

/**
 * One kind of machine on the host ("gloopy" or "coder"), or null when something it needs is missing. `shortWords(w)`: why there
 * is no machine now, in words. The account in each signed request is the signed-in one's id, and the host picks the machine by it.
 */
export function hostLink(env, kind, { fetchFn = fetch, now = Date.now, shortWords = () => "" } = {}) {
  if (!env || !secretOk(env.GLOOPY_HOST_SECRET)) return null;
  let base = "";
  try { const u = new URL(String(env.GLOOPY_HOST_URL || "")); if (u.protocol === "https:" || u.hostname === "127.0.0.1") base = u.origin; } catch { base = ""; }
  if (!base) return null;
  const secret = env.GLOOPY_HOST_SECRET;
  const waiting = (w) => reply({ waiting: true, why: w.why, ...(w.place ? { place: w.place } : {}), ...(w.turn ? { turn: true } : {}), error: shortWords(w) }, 503);
  /** One signed request; what comes back unsigned is not the host's, and counts as the host being away. */
  async function ask(uid, method, path, { body = null, headers = {}, signal } = {}) {
    let r;
    try {
      const signed = await signAsk(secret, TO_HOST, { method, path, account: uid, body }, { now: now() });
      r = await fetchFn(base + path, { method, headers: { ...headers, ...signed }, body: body === null ? undefined : body, redirect: "manual", signal: signal || AbortSignal.timeout(ASK_MS) });
      const stream = r.headers.get("x-gl-state") === "stream";
      const bytes = stream ? null : new Uint8Array(await r.arrayBuffer());
      const own = await checkAnswer(secret, TO_HOST, { nonce: signed["x-gl-nonce"], status: r.status, headers: r.headers, body: bytes });
      if (!own) {
        let why = ""; try { why = String(JSON.parse(new TextDecoder().decode(bytes)).why || ""); } catch { why = ""; }
        console.warn("gloopy host: no answer of its own (" + r.status + (why ? ", " + why : "") + ")");
        return { state: "away" };
      }
      return { state: r.headers.get("x-gl-state"), status: r.status, headers: r.headers, body: stream ? r.body : bytes };
    } catch (e) { console.warn("gloopy host: not reached (" + String((e && e.message) || e).slice(0, 120) + ")"); return { state: "away" }; }
  }
  return {
    /** The account's machine, used as the cloud machines were: fetch(new Request("http://coder/state?…")). `at`: a path before. */
    box: (uid, at = "") => ({
      async fetch(req) {
        const u = new URL(req.url), headers = {};
        for (const k of ["content-type", "accept"]) { const v = req.headers.get(k); if (v) headers[k] = v; }
        const body = req.method === "GET" || req.method === "HEAD" ? null : new Uint8Array(await req.arrayBuffer());
        const r = await ask(uid, req.method, "/v1/" + kind + "/box" + at + u.pathname + u.search, { body, headers });
        if (r.state === "away") return waiting({ why: "offline" });
        if (r.state === "waiting") return waiting(read(r));
        const type = r.headers.get("content-type") || "application/json";
        return new Response(r.body, { status: r.status, headers: { "content-type": type, "cache-control": r.state === "stream" ? "no-cache, no-transform" : "no-store" } });
      },
    }),
    /** { state, place, old? } from the host's own records (never wakes it), or null when the host is away. */
    async status(uid) { const r = await ask(uid, "GET", "/v1/" + kind + "/status", { signal: AbortSignal.timeout(8000) }); return r.state === "host" && r.status === 200 ? read(r) : null; },
    async awake(uid) { const s = await this.status(uid); return !!s && s.state === "awake"; },
    async renew(uid, how) { const r = await ask(uid, "POST", "/v1/" + kind + "/renew", { body: JSON.stringify({ do: how }) }); return r.state === "host" ? read(r) : { ok: false, why: "offline" }; },
    async erase(uid) { const r = await ask(uid, "POST", "/v1/erase", { body: "{}" }); return r.state === "host" ? read(r) : { ok: false, why: "offline" }; },
    /** A tick's signature: { ok, at } or { ok: false }. */
    check: (request, body) => checkAsk(secret, TO_WORKER, { method: request.method, path: new URL(request.url).pathname, headers: request.headers, body }, { now: now() }),
  };
}

export async function readJson(bucket, key) { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } }
export async function keysUnder(bucket, prefix) {
  const out = []; let cursor;
  do { const page = await bucket.list({ prefix, cursor }); out.push(...(page.objects || [])); cursor = page.truncated ? page.cursor : undefined; } while (cursor);
  return out;
}
export const some = async (list, f) => { for (let i = 0; i < list.length; i += AT_ONCE) await Promise.all(list.slice(i, i + AT_ONCE).map((x) => f(x).catch(() => {}))); };

/** AN ACCOUNT'S WAITING LINE: <prefix><uid>.json, which chats wait for a machine, first come first served. */
export function waitingLine(prefix, idOk) {
  const keyOf = (uid) => prefix + uid + ".json";
  const list = async (bucket, uid) => { const d = await readJson(bucket, keyOf(uid)); return d && Array.isArray(d.chats) ? d.chats.filter((x) => x && idOk(String(x.id))) : []; };
  return {
    read: list,
    /** A chat joins the line (once). True when it was not in it. */
    async join(bucket, user, id, why, now = Date.now()) {
      let joined = false;
      await updateJson(bucket, keyOf(user.id), (d) => {
        const chats = d && Array.isArray(d.chats) ? d.chats : [];
        joined = !chats.some((x) => x && x.id === id);
        return { uid: user.id, email: String(user.email || ""), chats: joined ? [...chats, { id, at: now, why }] : chats.map((x) => (x.id === id ? { ...x, why } : x)) };
      });
      return joined;
    },
    async leave(bucket, uid, id) {
      if (!(await list(bucket, uid)).some((x) => x.id === id)) return;
      const r = await updateJson(bucket, keyOf(uid), (d) => (d && Array.isArray(d.chats) ? { ...d, chats: d.chats.filter((x) => x && x.id !== id) } : undefined));
      if (r && r.value && Array.isArray(r.value.chats) && !r.value.chats.length) await bucket.delete(keyOf(uid)).catch(() => {});
    },
  };
}
/** What a chat kept is sent now, through its own route: "sent", "waiting" (still no machine), or "none" (nothing to send, or it is gone). */
export async function flushChat(coder, user, id) {
  const r = await coder(new Request("https://gofarther.dev/api/coder/projects/" + id + "/queue", { method: "POST", headers: { "content-type": "application/json" }, body: '{"flush":true}' }), user).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : {};
  if (r && r.status === 404) return "none";
  if (d.waiting === true) return "waiting";
  if (d.sent === true) return "sent";
  // (Nothing left to send, or that chat works already and sends it itself when it ends.)
  return d.ok === true ? "none" : "failed";
}
