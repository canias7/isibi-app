// CODER'S WHOLE SERVER FOR THE TESTS (2026-12-22): worker.js as it is, with a bucket that behaves as R2 does and a stand-in for the
// sign-in service, so a test calls any address as the page, the desktop app or a stranger would. No network, no account, no paid call.
import { createHash } from "node:crypto";

/** R2's rules: a new version with each write, conditional writes, 1,000 names a list. `fail(op, key, n)`: true makes that call fail. */
export function r2() {
  const m = new Map(), b = { m, n: 0, ops: 0, fail: null, slow: 0 };
  const bytes = (v) => (typeof v === "string" ? new TextEncoder().encode(v) : v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : new TextEncoder().encode(String(v)));
  const step = async (op, key) => { b.ops++; await new Promise((r) => (b.slow ? setTimeout(r, b.slow) : setImmediate(r))); if (b.fail && b.fail(op, String(key), b.ops)) throw new Error("R2: internal error"); };
  const shown = (key, x) => ({ key, size: x.v.length, etag: x.etag, httpEtag: '"' + x.etag + '"', uploaded: x.at, httpMetadata: x.http, customMetadata: x.custom });
  const holds = (cond, cur) => {
    if (!cond) return true;
    const get = (k) => (typeof cond.get === "function" ? cond.get(k) : null);
    const match = get("if-match"), none = get("if-none-match");
    if (match !== null && match !== undefined && !(cur && ('"' + cur.etag + '"' === match || match === "*"))) return false;
    if (none && cur && (none === "*" || none === '"' + cur.etag + '"')) return false;
    if (cond.etagMatches && !(cur && cur.etag === cond.etagMatches)) return false;
    if (cond.etagDoesNotMatch && cur && (cond.etagDoesNotMatch === "*" || cond.etagDoesNotMatch === cur.etag)) return false;
    return true;
  };
  b.get = async (k, o = {}) => {
    await step("get", k); const x = m.get(String(k)); if (!x) return null;
    let v = x.v; if (o && o.range && typeof o.range === "object" && typeof o.range.get !== "function") { const s = o.range.offset || 0; v = v.slice(s, o.range.length ? s + o.range.length : undefined); }
    return { ...shown(k, x), body: new Blob([v]).stream(), text: async () => new TextDecoder().decode(v), json: async () => JSON.parse(new TextDecoder().decode(v)), arrayBuffer: async () => v.slice().buffer, writeHttpMetadata: (h) => { if (x.http && x.http.contentType) h.set("content-type", x.http.contentType); } };
  };
  b.head = async (k) => { await step("head", k); const x = m.get(String(k)); return x ? shown(k, x) : null; };
  b.put = async (k, v, o = {}) => {
    if (v && typeof v.getReader === "function") v = new Uint8Array(await new Response(v).arrayBuffer());
    await step("put", k); const cur = m.get(String(k)); if (!holds(o && o.onlyIf, cur)) return null;
    const x = { v: bytes(v), etag: "e" + ++b.n, at: new Date(), http: o && o.httpMetadata, custom: o && o.customMetadata }; m.set(String(k), x); return shown(k, x);
  };
  b.delete = async (k) => { await step("delete", k); for (const one of Array.isArray(k) ? k : [k]) m.delete(String(one)); };
  b.list = async ({ prefix = "", cursor, limit = 1000, delimiter } = {}) => {
    await step("list", prefix); let keys = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); const dirs = new Set();
    if (delimiter) keys = keys.filter((k) => { const i = k.indexOf(delimiter, prefix.length); if (i < 0) return true; dirs.add(k.slice(0, i + 1)); return false; });
    const from = cursor ? Number(cursor) : 0, part = keys.slice(from, from + limit), more = from + limit < keys.length;
    return { objects: part.map((k) => shown(k, m.get(k))), truncated: more, ...(more ? { cursor: String(from + limit) } : {}), delimitedPrefixes: [...dirs] };
  };
  b.read = (k) => (m.has(k) ? JSON.parse(new TextDecoder().decode(m.get(k).v)) : undefined);
  /** What is kept whose name or text has `word`, as one hash a name. */
  b.of = (word) => Object.fromEntries([...m].filter(([k]) => k.includes(word)).map(([k, x]) => [k, createHash("sha256").update(x.v).digest("hex")]));
  return b;
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const PEOPLE = {
  ana: { id: "aaaaaaaa-1111-4111-8111-111111111111", email: "ana@test.dev" },
  ben: { id: "bbbbbbbb-2222-4222-8222-222222222222", email: "ben@test.dev" },
  stranger: { id: "cccccccc-3333-4333-8333-333333333333", email: "who@else.dev" },
};
export const tokenOf = (name) => b64({ alg: "none" }) + "." + b64({ session_id: "sess-" + name, sub: PEOPLE[name].id }) + ".sig";
export const HOST = "https://gofarther.dev";

/** The server. `ask(who, method, path, body, more)` → { status, headers, text, json }; `who`: a name in PEOPLE, "noproof:<name>" or "". */
export async function server({ env: more = {}, assets = null, outside = null } = {}) {
  const { default: worker } = await import("../worker.js");
  const { proofFor } = await import("../src/coder-auth.mjs");
  const bucket = r2(), calls = [], waits = [];
  const env = { CODER_ON: "on", CODER_USERS: "ana@test.dev,ben@test.dev", CODER_MODEL: "default", SUPABASE_URL: "https://auth.test", SUPABASE_ANON_KEY: "anon", APP_ORIGIN: HOST, CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "test-key-not-real", CODER_BUCKET: bucket, ...(assets ? { ASSETS: assets } : {}), ...more };
  const S = { env, bucket, calls, worker, authDown: false };
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init = {}) => {
    const url = String(u && u.url ? u.url : u), h = new Headers((init && init.headers) || (u && u.headers) || {});
    calls.push({ url, init });
    if (url.startsWith("https://auth.test/")) {
      if (S.authDown) throw new Error("down");
      if (url.endsWith("/auth/v1/user")) { const name = Object.keys(PEOPLE).find((n) => h.get("authorization") === "Bearer " + tokenOf(n)); return name ? Response.json({ ...PEOPLE[name], factors: [] }) : Response.json({ error: "bad jwt" }, { status: 401 }); }
      return Response.json({ error: "no" }, { status: 400 });
    }
    if (outside) { const r = await outside(url, init); if (r) return r; }
    throw new Error("no network in this test: " + url.slice(0, 80));
  };
  S.close = () => { globalThis.fetch = real; };
  const proofs = {}; for (const n of Object.keys(PEOPLE)) proofs[n] = await proofFor(env, "sess-" + n);
  S.head = (who) => { const bare = String(who || "").replace(/^noproof:/, ""); return !bare ? {} : { authorization: "Bearer " + tokenOf(bare), ...(who === bare ? { "x-coder-proof": proofs[bare] } : {}) }; };
  S.ask = async (who, method, path, body, extra = {}) => {
    const headers = { ...S.head(who), ...(body !== undefined && !(extra["content-type"]) ? { "content-type": "application/json" } : {}), ...extra };
    const raw = body === undefined || method === "GET" || method === "HEAD" ? undefined : typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body);
    const ctx = { waitUntil: (p) => waits.push(Promise.resolve(p).catch(() => {})), passThroughOnException() {} };
    let res, threw = "";
    try { res = await worker.fetch(new Request(HOST + path, { method, headers, body: raw, redirect: "manual" }), env, ctx); } catch (e) { threw = String((e && e.stack) || e); }
    if (threw) return { status: 0, threw, headers: new Headers(), text: "", json: null };
    const text = await res.text().catch((e) => "(body: " + e + ")");
    let j = null; try { j = JSON.parse(text); } catch { j = null; }
    await Promise.all(waits.splice(0));
    return { status: res.status, headers: res.headers, text, json: j, threw: "" };
  };
  return S;
}
