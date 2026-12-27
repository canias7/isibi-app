// A permission changed on the Permissions page while cloud chats work (2026-12-27): each working cloud chat, a scheduled task's
// too, is told at once; a finished one, a local one and another account's are not; and a page that can't be told still saves.
import test from "node:test";
import assert from "node:assert/strict";
const { handleCoder } = await import("../src/coder-routes.mjs");
const { WATCH_PREFIX } = await import("../src/coder-watch.mjs");
const uid = "user-1234567890abcdef", other = "user-abcdef1234567890";

function setUp({ fail = false } = {}) {
  const m = new Map(), posted = [];
  const bucket = { async get(k) { return m.has(k) ? { etag: "e", text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); return { etag: "e" }; }, async delete(k) { m.delete(k); },
    // (Two to a page: every page of the list is read.)
    async list({ prefix = "", cursor } = {}) { const l = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(), at = Number(cursor || 0); return { objects: l.slice(at, at + 2).map((key) => ({ key })), truncated: at + 2 < l.length, cursor: String(at + 2) }; } };
  const chat = (id, o = {}, who = uid) => { m.set("coder/" + who + "/" + id + "/meta.json", JSON.stringify({ id, repo: "ana/shop", base: "main", branch: "coder/" + id, turn: 1, status: "running", at: Date.now(), ...o })); m.set(WATCH_PREFIX + who + "__" + id + "__1", "{}"); };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_BUCKET: bucket };
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: uid, email: "me@x.y" }),
    container: (name) => ({ fetch: async (req) => { if (fail) throw new Error("gone"); posted.push({ name, path: new URL(req.url).pathname, body: await req.json() }); return Response.json({ ok: true }); } }) };
  const set = (body) => handleCoder(new Request("https://gofarther.dev/api/coder/tool-choices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), env, { waitUntil() {} }, deps);
  return { m, posted, chat, set };
}

test("PR1 every working cloud chat is told the new choice, with its folder's rules; the others are not", async () => {
  const x = setUp();
  x.chat("shop-a1"); x.chat("shop-a2", { repo: "ana/blog" }); x.chat("shop-a3", { jobFromGithub: true });
  x.chat("shop-b1", { status: "done" }); x.chat("shop-b2", { where: "local" }); x.chat("mate-b3", { kind: "gloopy" }); x.chat("shop-c1", {}, other);
  x.m.set("coder/" + uid + "/rules/ana__shop.json", JSON.stringify({ allow: ["Bash(npm test *)"], ask: [], deny: [] }));
  const r = await x.set({ id: "cmd:bash:npm", value: "deny", list: "manual" });
  assert.equal(r.status, 200, await r.clone().text());
  const saved = (await r.json()).choices, told = x.posted.filter((p) => p.path === "/rules");
  assert.deepEqual(told.map((p) => p.name).sort(), ["shop-a1", "shop-a2", "shop-a3"].map((i) => uid + "-" + i));
  const of = (id) => told.find((p) => p.body.project === id).body.rules;
  for (const id of ["shop-a1", "shop-a2", "shop-a3"]) for (const [k, v] of Object.entries(saved)) assert.deepEqual(of(id).toolsPage[k], v, id + " " + k);
  assert.deepEqual(of("shop-a1").allow, ["Bash(npm test *)"]); assert.deepEqual(of("shop-a2").allow, []);
  // (A job started from GitHub is given only what the person chose, as at its start.)
  assert.ok(Object.keys(of("shop-a1").toolsPage).length > Object.keys(of("shop-a3").toolsPage).length);
});

test("PR2 a choice that is refused tells nobody; a chat that can't be reached doesn't stop the save", async () => {
  const x = setUp(); x.chat("shop-a1");
  assert.equal((await x.set({ id: "no-such-row", value: "deny" })).status, 400); assert.equal(x.posted.length, 0);
  const y = setUp({ fail: true }); y.chat("shop-a1");
  assert.equal((await y.set({ id: "cmd:bash:npm", value: "deny", list: "manual" })).status, 200);
});
