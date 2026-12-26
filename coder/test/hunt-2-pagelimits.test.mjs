// THE LIMITS OF A PUBLISHED PAGE, each exactly at it, one over and far over: refused in words, with what was there before still there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeBucket, pageOf, ANA, BO } from "./hunt-2-fake.mjs";
import { commentChange, COMMENT_MAX, THREADS_MAX, REPLIES_MAX } from "../src/coder-artifact-comments.mjs";
import { STATE_KEYS_MAX, STATE_VALUE_MAX, STATE_BYTES_MAX, SAMPLE_INPUT_MAX, MCP_PER_HOUR } from "../src/coder-artifact-live.mjs";
import { makeInvite, readInvites, setPerson, readShare, rememberPerson, INVITES_MAX, SHARE_MAX } from "../src/coder-artifact-share.mjs";
import { dbChange, dbPass, serveArtifactDb, DB_DOC_MAX, DB_DOCS_MAX, DB_BYTES_MAX } from "../src/gloopy-pages.mjs";
import { BATCH_MAX } from "../src/coder-artifact-db.mjs";

test("comments: their length, how many, and the replies under one", async () => {
  const b = fakeBucket(), by = { uid: "u1", name: "Ana" }, c = (x) => commentChange(b, "u1", "p", by, x);
  const first = await c({ op: "add", text: "x".repeat(COMMENT_MAX) }); assert.equal(first.ok, true); assert.equal(first.thread.text.length, COMMENT_MAX, "whole");
  for (const n of [COMMENT_MAX + 1, 1e6]) assert.match((await c({ op: "add", text: "x".repeat(n) })).error, /at most 4,000/);
  for (const bad of [undefined, null, "", "  ", []]) assert.ok((await c({ op: "add", text: bad })).error, JSON.stringify(bad));
  const at = "coder/u1/artifacts/comments/p.json", key = b.m.has(at) ? at : [...b.m.keys()].find((k) => b.json(k).threads), one = b.json(key).threads[0];
  await b.put(key, JSON.stringify({ threads: [{ ...one, replies: Array.from({ length: REPLIES_MAX - 1 }, (_, i) => ({ ...one, id: "c" + String(i).padStart(8, "0"), text: "r" })) }, ...Array.from({ length: THREADS_MAX - 2 }, (_, i) => ({ ...one, id: "c" + String(1000 + i).padStart(8, "0") }))] }));
  assert.equal((await c({ op: "reply", thread: one.id, text: "last" })).ok, true); assert.match((await c({ op: "reply", thread: one.id, text: "over" })).error, /100 replies/);
  assert.equal((await c({ op: "add", text: "last" })).ok, true); assert.match((await c({ op: "add", text: "over" })).error, /200 comment threads/);
  assert.equal((await c({ op: "resolve", thread: one.id })).ok, true, "a full page's threads can still be resolved");
});

test("shared data: a value, the keys, and all of it", async () => {
  const fx = await pageOf({ state: {} }), set = (key, value) => fx.call(ANA, "page-cap/LINK", { cap: "state", op: "set", args: { key, value } }), at = "coder/u1/artifacts/state/" + fx.id + ".json";
  assert.equal((await set("a", "x".repeat(STATE_VALUE_MAX - 2))).status, 200); assert.equal((await set("a", "x".repeat(STATE_VALUE_MAX - 1))).status, 413); assert.equal((await set("a", "é".repeat(STATE_VALUE_MAX / 2))).status, 413, "counted in bytes");
  assert.equal(fx.bucket.json(at).a.value.length, STATE_VALUE_MAX - 2, "the one before stays");
  assert.equal((await set("k".repeat(100), 1)).status, 200); for (const k of ["k".repeat(101), "", "a b", null, {}, "__proto__"]) assert.equal((await set(k, 1)).data.code, "bad_key", String(k).slice(0, 9));
  await fx.bucket.put(at, JSON.stringify(Object.fromEntries(Array.from({ length: STATE_KEYS_MAX - 1 }, (_, i) => ["k" + i, { value: 1, version: 1 }]))));
  assert.equal((await set("last", 1)).status, 200); assert.equal((await set("over", 1)).status, 413); assert.equal((await set("k0", 2)).status, 200, "one of them can still change");
  await fx.bucket.put(at, JSON.stringify(Object.fromEntries(Array.from({ length: 16 }, (_, i) => ["k" + i, { value: "x".repeat(16_000), version: 1 }]))));
  const left = STATE_BYTES_MAX - fx.bucket.text(at).length; assert.equal((await set("fits", "x".repeat(left - 200))).status, 200); assert.equal((await set("over", "x".repeat(300))).status, 413); assert.equal(fx.bucket.json(at).over, undefined);
});

test("the page's database: a document, a batch, how many, and all of it", async () => {
  const b = fakeBucket(), db = (x) => dbChange(b, "u1", "abcdef", x), set = (doc, data) => db({ op: "set", collection: "rows", doc, data }), pad = (n) => ({ t: "x".repeat(n - 8) });
  assert.equal((await set("a", pad(DB_DOC_MAX))).ok, true); assert.match((await set("a", pad(DB_DOC_MAX + 1))).error, /at most 64 KB/); assert.equal((await db({ op: "get", collection: "rows", doc: "a" })).doc.t.length, DB_DOC_MAX - 8);
  assert.equal((await set("n".repeat(64), { n: 1 })).ok, true); assert.match((await set("n".repeat(65), { n: 1 })).error, /^doc/);
  const batch = (n, from = 0) => db({ op: "batch", writes: Array.from({ length: n }, (_, i) => ({ op: "set", collection: "many", doc: "d" + (from + i), data: { i } })) });
  assert.ok(!(await batch(BATCH_MAX)).error); assert.match((await batch(BATCH_MAX + 1)).error, /1 to 100/); assert.match((await batch(0)).error, /1 to 100/);
  for (let at = 100; at < DB_DOCS_MAX - 100; at += 100) assert.ok(!(await batch(100, at)).error, "from " + at);
  assert.ok(!(await batch(98, 900)).error, "exactly full"); assert.match((await set("over", { n: 1 })).error, /1000 documents/); assert.match((await batch(2, 5000)).error, /1000 documents/);
  assert.equal((await db({ op: "get", collection: "many", doc: "d5000" })).doc ?? null, null, "a refused batch wrote none of it"); assert.equal((await db({ op: "delete", collection: "many", doc: "d0" })).ok, true, "and there is a way out");
  const c = fakeBucket(); let r, n = 0; do r = await dbChange(c, "u1", "abcdef", { op: "set", collection: "big", doc: "d" + n, data: pad(60_000) }); while (!r.error && ++n < 40);
  assert.match(r.error, /1 MB/); assert.ok(n >= 16 && [...c.m.values()].every((x) => x.v.length <= DB_BYTES_MAX));
});

test("people and invite links: the last one, one over, and several at once for the last place", async () => {
  const fx = await pageOf(null, { CODER_USERS: "everyone" }), { bucket: b, env, id } = fx;
  for (let i = 0; i < SHARE_MAX + 2; i++) await rememberPerson(b, { id: "p" + i, email: "p" + i + "@test.dev" });
  const add = (i) => setPerson(env, b, "u1", id, "p" + i + "@test.dev", "viewer");
  for (let i = 0; i < SHARE_MAX - 1; i++) assert.equal((await add(i)).ok, true, "person " + i);
  const last = await Promise.all([add(SHARE_MAX - 1), add(SHARE_MAX), add(SHARE_MAX + 1)]);
  assert.equal(last.filter((x) => x.ok).length, 1); assert.match(last.find((x) => x.error).error, /at most 50 people/); assert.equal((await readShare(b, "u1", id)).length, SHARE_MAX);
  assert.equal((await setPerson(env, b, "u1", id, "p1@test.dev", "editor")).ok, true, "a full page's people can still change");
  for (let i = 0; i < INVITES_MAX - 1; i++) assert.equal((await makeInvite(b, "u1", id, "viewer")).ok, true);
  const links = await Promise.all([1, 2, 3].map(() => makeInvite(b, "u1", id, "viewer")));
  assert.equal(links.filter((x) => x.ok).length, 1); assert.match(links.find((x) => x.error).error, /at most 20 invite links/);
  assert.equal((await readInvites(b, "u1", id)).length, INVITES_MAX); assert.equal([...b.m.keys()].filter((k) => k.startsWith("coder/page-invites/")).length, INVITES_MAX, "none left that no list names");
});

test("a question to Coder, and a viewer's connectors, in an hour", async () => {
  const fx = await pageOf({ sample: {}, mcp: { servers: [{ server: "Linear", tools: ["list_issues"] }] } }); fx.env.XAI_API_KEY = "test-key";
  const deps = { fetchFn: async () => Response.json({ output_text: "ok" }), callTool: async () => ({ text: "{}" }) }, ask = (input) => fx.call(ANA, "page-cap/LINK", { cap: "sample", op: "ask", args: { input } }, deps);
  assert.equal((await ask("x".repeat(SAMPLE_INPUT_MAX))).status, 200); assert.equal((await ask("x".repeat(SAMPLE_INPUT_MAX + 1))).status, 413); for (const bad of [undefined, "", 5, {}, [], [{ role: "assistant", content: "x" }], [null]]) assert.equal((await ask(bad)).status, 400, JSON.stringify(bad));
  await fx.bucket.put("connectors/u2.json", JSON.stringify([{ id: "c1", name: "Linear", url: "https://linear.test/mcp", tools: [{ name: "list_issues", description: "x", readOnly: true, inputSchema: { type: "object" } }] }]));
  await fx.call(ANA, "page-share/LINK", { who: "bo@test.dev", role: "viewer" });
  const mcp = (op) => fx.call(BO, "page-cap/LINK", { cap: "mcp", op, args: { server: "Linear", tool: "list_issues" } }, deps); await mcp("approve");
  let ok = 0, r; for (let i = 0; i < MCP_PER_HOUR + 1; i++) { r = await mcp("call"); if (r.status === 200) ok++; }
  assert.equal(ok, MCP_PER_HOUR); assert.equal(r.status, 429); assert.match(r.data.error, /120 times/);
});

test("the database by its signed address: too much sent at once is said to be too much, and exactly at the limit is taken", async () => {
  const fx = await pageOf({ db: { rules: [{ path: "rows", read: "view", write: "view" }] } }), k = await dbPass(fx.env, "u1", fx.id);
  const send = async (method, q, body) => { const url = new URL("https://gofarther.dev/api/coder/artifact-db/u1/" + fx.id + "?k=" + k + q), r = await serveArtifactDb(new Request(url, { method, body }), fx.env, fx.bucket, "u1", fx.id, url); return { status: r.status, ...(await r.json()) }; };
  const row = (n) => JSON.stringify({ t: "x".repeat(n - 8) }), put = (n) => send("PUT", "&collection=rows&doc=a", row(n));
  assert.equal((await put(DB_DOC_MAX)).status, 200);
  for (const n of [DB_DOC_MAX + 1, DB_DOC_MAX + 2, DB_BYTES_MAX * 3]) { const r = await put(n); assert.equal(r.status, 400); assert.match(r.error, /at most 64 KB/, n + " bytes"); }
  const r = await send("POST", "", JSON.stringify({ op: "batch", writes: [{ op: "set", collection: "rows", doc: "b", data: { t: "x".repeat(DB_BYTES_MAX) } }] })); assert.equal(r.status, 413); assert.match(r.error, /at most 1 MB/);
});
