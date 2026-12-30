// A SHARED CHAT GIVES WHAT ITS PAGE SHOWS, AND ONLY THAT (2026-12-30): messages, answers, notes and each step's one line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sharedView } from "../src/coder-kept.mjs";
import * as R from "../src/coder-routes.mjs";

const bucketOf = () => {
  const m = new Map(), obj = (v) => ({ text: async () => v, json: async () => JSON.parse(v), httpEtag: "\"1\"", etag: "1" });
  return { m, get: async (k) => (m.has(k) ? obj(m.get(k)) : null), head: async (k) => (m.has(k) ? obj(m.get(k)) : null), put: async (k, v) => { m.set(k, String(v)); return obj(String(v)); }, delete: async (k) => { for (const x of [].concat(k)) m.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) };
};
const EVENTS = [
  { type: "user", text: "Look at the table", at: 1, images: ["PRIVATE-PICTURE"], files: [{ name: "PRIVATE-FILE" }] },
  { type: "think", text: "PRIVATE-THOUGHT", at: 2 },
  { type: "bash", id: "a", tool: "connector", verb: "Used", command: "Supabase: execute_sql", input: "{\"query\":\"PRIVATE-INPUT\"}", at: 3 },
  { type: "result", id: "a", code: 0, output: "PRIVATE-OUTPUT", change: { files: [{ path: "PRIVATE-CHANGE" }] } },
  { type: "bash", id: "b", tool: "bash", verb: "Ran", command: "npm test\nPRIVATE-SECOND-LINE", at: 4 },
  { type: "result", id: "b", code: 1, output: "PRIVATE-OUTPUT" },
  { type: "bash", id: "c", tool: "bash", verb: "Ran", command: "rm -r out", at: 5 },
  { type: "result", id: "c", code: -1, ran: false, output: "Not run: you said no." },
  { type: "permission", pid: "p1", what: "PRIVATE-CARD", at: 6 },
  { type: "note", text: "Saved", at: 7 }, { type: "note", text: "PRIVATE-USAGE", ctxUsage: { n: 1 } },
  { type: "chatmsg", from: "Other chat", kind: "peer", text: "Hello", chat: "PRIVATE-CHAT-ID", at: 8 },
  { type: "text", text: "PRIVATE-QUIET", quiet: true, at: 9 },
  { type: "done", text: "It has 3 rows.", usage: { cost: "PRIVATE-COST" }, at: 10 },
];

test("SV1 messages, answers, notes and one line for each step go out; what a step was given and what it printed do not", () => {
  const l = sharedView(EVENTS);
  assert.deepEqual(l.map((e) => e.type), ["user", "bash", "bash", "note", "chatmsg", "done"]);
  assert.deepEqual(l[1], { type: "bash", at: 3, verb: "Used", tool: "connector", command: "Supabase: execute_sql" });
  assert.deepEqual(l[2], { type: "bash", at: 4, verb: "Ran", tool: "bash", failed: true, command: "npm test" }, "a failed one says so; the rest of its command stays");
  assert.ok(!JSON.stringify(l).includes("PRIVATE"), JSON.stringify(l));
  assert.deepEqual(sharedView(l), l, "a chat's own copy, sent when it was shared, comes out as it went in");
  for (const odd of [null, undefined, "x", [null, 3, { type: "bash" }, { type: "user", text: 4 }]]) assert.doesNotThrow(() => sharedView(odd));
});

test("SV2 the link of a chat in the cloud gives the same: nothing else of the chat's record is in the answer", async () => {
  const bucket = bucketOf(), me = "user-1234567890abcdef", friend = "user-fedcba0987654321", id = "shop-b7s", k = (f) => "coder/" + me + "/" + id + "/" + f;
  await bucket.put(k("meta.json"), JSON.stringify({ id, title: "The table", turn: 1, status: "idle", visibility: "public" }));
  await bucket.put(k("events.json"), JSON.stringify(EVENTS)); await bucket.put("coder-shared/" + id + ".json", JSON.stringify({ id, uid: me }));
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y,friend@x.y", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev", CODER_PUBLIC_URL: "https://gofarther.dev" };
  const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/shared/" + id, { headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: friend, email: "friend@x.y" }), container: () => ({ fetch: async () => Response.json({ ok: true }) }) });
  const t = await r.text(); assert.equal(r.status, 200, t); assert.match(t, /It has 3 rows/); assert.match(t, /execute_sql/); assert.ok(!t.includes("PRIVATE"), t);
});
