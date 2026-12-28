// The Worker's side of a Mate's chat, with everything kept in memory (as in mate-perms-1224 MP5): `go(path, body)`, `wait(pending)`: its
// chat waits on that card, `meta()`: what is kept of the chat. No network, no model.
import { handleCoder } from "../../src/coder-routes.mjs";
export async function mateServer() {
  const m = new Map(), etag = (v) => String(v.length), asked = [];
  const bucket = { m, get: async (k) => (m.has(k) ? { etag: etag(m.get(k)), json: async () => JSON.parse(m.get(k)), text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); return { etag: etag(String(v)) }; }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }), head: async (k) => (m.has(k) ? { etag: etag(m.get(k)) } : null) };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", XAI_API_KEY: "k", CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_BUCKET: bucket, GLOOPY_ON: "on", GLOOPY_USERS: "everyone", CODER_CONTAINER: {} };
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "u1", email: "me@x.y" }), container: () => ({ fetch: async (r) => { asked.push([new URL(r.url).pathname, await r.clone().json().catch(() => null)]); return Response.json({ ok: true }); } }) };
  const go = async (path, body) => { const r = await handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}), headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps); return { status: r.status, d: await r.json() }; };
  await go("gloopy"); const P = "projects/gloopy-main/", key = "coder/u1/gloopy-main/meta.json", meta = () => JSON.parse(m.get(key));
  return { go, P, m, asked, env, deps, meta, wait: (pending) => m.set(key, JSON.stringify({ ...meta(), status: "idle", waiting: "approval", pending: { kind: "approval", id: "ap1", site: "", ...pending } })) };
}
