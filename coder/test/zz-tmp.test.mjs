import { test } from "node:test";
const ART = await import("../src/coder-artifacts.mjs");
const KEY = { CODER_TOKEN_KEY: "k".repeat(40) };
const m = new Map();
const bucket = { async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer.slice(0) }; }, async put(k, v) { m.set(k, typeof v === "string" ? v : new Uint8Array(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
test("x", async () => {
  const api = (b) => ART.artifactNow(KEY, bucket, "u1", { kind: "coder" }, b, { chat: "c1" });
  const a = await api({ op: "publish", title: "V", html: "<title>V</title><p>one</p>" });
  console.log(JSON.stringify(a).slice(0, 300));
  const id = a.id;
  await api({ op: "publish", id, title: "V", html: "<title>V</title><p>two</p>" });
  await api({ op: "publish", id, title: "V", html: "<title>V</title><p>three</p>" });
  const post = async (body) => (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify(body) }), KEY, bucket, "u1")).json();
  console.log(JSON.stringify(await post({ versions: id })));
  const r = await post({ restore: id, version: 1 }); console.log(JSON.stringify(r).slice(0, 400));
  console.log(JSON.stringify(await post({ versions: id })));
  console.log([...m.keys()].join("\n"));
});
