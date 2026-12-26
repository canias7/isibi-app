// The small pieces the hunt-2 tests share: a bucket with versions and conditional writes, as the real one, and a published page.
import { artifactNow } from "../src/coder-artifacts.mjs";
import { rememberPerson } from "../src/coder-artifact-share.mjs";
import { pageLiveRoute } from "../src/coder-artifact-live.mjs";

export function fakeBucket() {
  const m = new Map(), enc = new TextEncoder(), dec = new TextDecoder();
  let n = 0;
  return {
    m, text: (k) => (m.has(k) ? dec.decode(m.get(k).v) : ""), json: (k) => (m.has(k) ? JSON.parse(dec.decode(m.get(k).v)) : null),
    async get(k) { const x = m.get(k); await null; return x ? { etag: x.etag, httpEtag: '"' + x.etag + '"', size: x.v.length, httpMetadata: x.meta, body: new Blob([x.v]).stream(), text: async () => dec.decode(x.v), arrayBuffer: async () => x.v.slice().buffer } : null; },
    async head(k) { const x = m.get(k); return x ? { etag: x.etag, size: x.v.length } : null; },
    async put(k, v, o = {}) {
      await null;
      const had = m.get(k), h = o.onlyIf;
      if (h && h.get("if-none-match") === "*" && had) return null;
      if (h && h.get("if-match") && (!had || '"' + had.etag + '"' !== h.get("if-match"))) return null;
      const x = { v: typeof v === "string" ? enc.encode(v) : new Uint8Array(v), etag: "e" + ++n, meta: o.httpMetadata || {} };
      m.set(k, x); return { etag: x.etag };
    },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
export const ANA = { id: "u1", email: "ana@test.dev" }, BO = { id: "u2", email: "bo@test.dev" }, CY = { id: "u3", email: "cy@test.dev" };
export async function pageOf(caps, extra = {}) {
  const bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev,bo@test.dev,cy@test.dev", APP_ORIGIN: "https://gofarther.dev", ...extra };
  for (const u of [ANA, BO, CY]) await rememberPerson(bucket, u);
  const publish = (more) => artifactNow(env, bucket, "u1", {}, { html: "<!doctype html><html><head><title>Plan</title></head><body>x</body></html>", title: "Plan", ...more }, { chat: "chat-one" });
  const r = await publish(caps ? { capabilities: caps } : {});
  if (!r.ok) throw new Error(JSON.stringify(r));
  const link = String(r.pageLink).split("/page/")[1];
  /** A page's call, as the signed-in `user`. */
  const call = async (user, path, body, deps = {}) => {
    const url = new URL("https://gofarther.dev/api/coder/" + path.replace("LINK", link));
    const req = new Request(url, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const a = await pageLiveRoute(req, env, bucket, url.pathname.slice("/api/coder/".length).split("/"), url, { who: async () => user, coderAs: async () => ({ status: 200, data: {} }), ...deps });
    return { status: a.status, data: await a.json().catch(() => ({})) };
  };
  return { bucket, env, id: r.id, link, publish, call };
}
