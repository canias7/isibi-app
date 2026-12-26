// PAGES AT EVERY LIMIT (2026-12-26): at it, and one over it. What Coder's own tool sends is at its limits in pages-limits-1221.
import test from "node:test";
import assert from "node:assert/strict";
import { site, WORKER, ORIGIN } from "./pages-harness-1222.mjs";
const { artifactNow } = await import("../src/coder-artifacts.mjs");
const { FILES_LIMITS } = await import("../src/coder-artifact-files.mjs");
const { ASSETS_MAX, SAMPLE_PER_HOUR } = await import("../src/coder-artifact-live.mjs");
const { PAGE_TYPES } = await import("../src/coder-page-types/index.mjs");
const { dbConfigProblem } = await import("../src/coder-artifact-db.mjs");
const html = (b = "x") => "<!doctype html><html><head><title>T</title></head><body>" + b + "</body></html>";
const on = (name, fn) => test(name, { timeout: 180_000 }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
const as = (s, who, body, extra = {}) => artifactNow(s.env, s.bucket, s.people[who].id, { kind: "coder" }, body, { chat: "chat-one", ...extra });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const put = (s, key, v) => s.bucket.put(key, JSON.stringify(v));
const store = (s, p, kind) => "coder/" + s.people.ana.id + "/artifacts/" + kind + "/" + p.id + ".json";
const cap = (me, p) => async (c, op, args) => { const r = await me.api("/page-cap/" + p.linkId, { cap: c, op, args }); return r.data.ok ? "ok" : r.status + " " + r.data.code + ": " + r.data.error; };

on("LM1 the page's shared values: key 100 letters, value 16 KB, 500 keys, 256 KB in all", async (s) => {
  const p = await s.publish("ana", "T", html(), { capabilities: { state: {} } }), me = await s.person("ana"), c = cap(me, p);
  const set = (key, value, more) => c("state", "set", { key, value, ...more });
  assert.equal(await set("k".repeat(100), 1), "ok");
  for (const bad of ["k".repeat(101), "", undefined, "a b", 7e9 + "é", "__proto__", {}]) assert.match(await set(bad, 1), /1 to 100 letters/);
  assert.equal(await set("v", "x".repeat(16 * 1024 - 2)), "ok");
  assert.match(await set("v", "x".repeat(16 * 1024 - 1)), /413.*at most 16 KB/);
  assert.match(await set("v", "é".repeat(8 * 1024)), /at most 16 KB/);
  assert.match(await set("v", 1, { version: 9 }), /409 conflict/);
  assert.equal(await set("none"), "ok");
  assert.match(await c("state", "nonsense", { key: "v" }), /get, set, delete or list/);
  await put(s, store(s, p, "state"), Object.fromEntries(many(499, (i) => ["k" + i, { value: 1, version: 1 }])));
  assert.equal(await set("last", 1), "ok"); assert.match(await set("over", 1), /at most 500 keys/); assert.equal(await set("last", 2), "ok");
  await put(s, store(s, p, "state"), Object.fromEntries(many(15, (i) => ["k" + i, { value: "x".repeat(16_300), version: 1 }])));
  assert.equal(await set("a", "x".repeat(10_000)), "ok"); assert.match(await set("b", "x".repeat(9000)), /at most 256 KB/);
});

on("LM2 the page's database: names 64, a document 64 KB, 1,000 documents, 1 MB, a batch of 100, filters 10, limit 1,000", async (s) => {
  const p = await s.publish("ana", "T", html(), { capabilities: { db: {} } }), me = await s.person("ana"), c = cap(me, p);
  const set = (doc, data, collection = "c") => c("db", "set", { collection, doc, data });
  assert.equal(await set("d".repeat(64), { a: 1 }, "c".repeat(64)), "ok");
  assert.match(await set("d".repeat(65), {}), /1 to 64/); assert.match(await set("d", {}, "c".repeat(65)), /1 to 64|not found/);
  for (const bad of [undefined, null, [], "x", 3]) assert.match(await set("d", bad), /JSON object/);
  assert.equal(await set("d", { t: "x".repeat(64 * 1024 - 8) }), "ok"); assert.match(await set("d", { t: "x".repeat(64 * 1024 - 7) }), /at most 64 KB/);
  const writes = (n) => many(n, (i) => ({ op: "set", collection: "b", doc: "w" + i, data: { i } }));
  assert.equal(await c("db", "batch", { writes: writes(100) }), "ok"); assert.match(await c("db", "batch", { writes: writes(101) }), /1 to 100/); assert.match(await c("db", "batch", { writes: [] }), /1 to 100/);
  const q = (query) => c("db", "query", { collection: "b", query });
  assert.equal(await q({ where: many(10, () => ["i", ">", 1]), limit: 1000 }), "ok");
  assert.match(await q({ where: many(11, () => ["i", ">", 1]) }), /at most 10/); assert.match(await q({ limit: 1001 }), /1 to 1000/); assert.match(await q({ limit: 0 }), /1 to 1000/);
  assert.equal(await q({ where: [["i", "in", many(30, Number)]] }), "ok"); assert.match(await q({ where: [["i", "in", many(31, Number)]] }), /at most 30/);
  await put(s, store(s, p, "db"), { c: Object.fromEntries(many(999, (i) => ["d" + i, {}])) });
  assert.equal(await set("last", {}), "ok"); assert.match(await set("over", {}), /at most 1000 documents/); assert.equal(await set("last", { a: 2 }), "ok");
  await put(s, store(s, p, "db"), { c: Object.fromEntries(many(16, (i) => ["d" + i, { t: "x".repeat(63_000) }])) });
  assert.match(await set("over", { t: "x".repeat(60_000) }), /at most 1 MB/);
  assert.equal(dbConfigProblem({ rules: many(50, (i) => ({ path: "p" + i, read: "view", write: "owner" })) }), ""); assert.match(dbConfigProblem({ rules: many(51, (i) => ({ path: "p" + i, read: "view", write: "owner" })) }), /50/);
});

on("LM3 a document over 64 KB sent to the page's own address is told so, not that it is no object", async (s) => {
  const { dbPass } = await import("../src/gloopy-pages.mjs");
  const p = await s.publish("ana", "T", html(), { capabilities: { db: { rules: [{ path: "book", read: "view", write: "view" }] } } }), uid = s.people.ana.id, k = await dbPass(s.env, uid, p.id);
  const send = async (method, body) => { const r = await WORKER.fetch(new Request(ORIGIN + "/api/coder/artifact-db/" + uid + "/" + p.id + "?k=" + k + "&collection=book&doc=a", { method, body: JSON.stringify(body) }), s.env, { waitUntil() {} }); return r.status + " " + ((await r.json()).error || "ok"); };
  assert.equal(await send("PUT", { t: "x".repeat(64 * 1024 - 8) }), "200 ok");
  assert.match(await send("PUT", { t: "x".repeat(64 * 1024 - 7) }), /at most 64 KB/);
  assert.match(await send("POST", { op: "batch", writes: many(17, (i) => ({ op: "set", collection: "book", doc: "d" + i, data: { t: "x".repeat(64_000) } })) }), /at most 1 MB/);
});

on("LM4 a long document, a full sheet and a full board can be changed on the page, as long as their type allows", async (s) => {
  const me = await s.person("ana"), items = many(300, (i) => ({ id: "i" + i, kind: "box", x: i, y: 1, w: 180, h: 80, text: "x".repeat(600), color: "" }));
  for (const [type, collection, doc, data] of [["docs", "doc", "main", { markdown: "x".repeat(200_000) }], ["sheets", "sheet", "cells", { cells: Object.fromEntries(many(5000, (i) => [String.fromCharCode(65 + (i % 26)) + (1 + Math.floor(i / 26)), "some text " + i])) }], ["whiteboard", "board", "main", { items, arrows: [] }]]) {
    const p = await as(s, "ana", { op: "publish", type, title: type }), c = cap(me, { linkId: p.pageLink.split("/page/")[1] });
    assert.equal(await c("db", "set", { collection, doc, data }), "ok", type);
    assert.match(await c("db", "set", { collection, doc, data: { t: "x".repeat(1024 * 1024) } }), /at most 1 MB|at most 1,?024 KB/, type);
    assert.match(await c("db", "set", { collection: "other", doc, data: { t: "x".repeat(70_000) } }), /at most 64 KB/, type);
    assert.equal((await as(s, "ana", { op: "db", id: p.id, dbOp: "set", collection, doc: "copy", data })).ok, true, type + " from the chat");
  }
});

on("LM5 comments: 4,000 characters, 100 replies, 200 threads", async (s) => {
  const p = await s.publish("ana", "T", html()), me = await s.person("ana");
  const say = async (b) => { const r = await me.api("/page-comments/" + p.linkId, b); return r.status === 200 ? "ok" : r.data.error; };
  assert.equal(await say({ op: "add", text: "x".repeat(4000) }), "ok"); assert.match(await say({ op: "add", text: "x".repeat(4001) }), /at most 4,000 characters; this one has 4,001/);
  for (const t of ["", "  ", undefined]) assert.match(await say({ op: "add", text: t }), /Write a comment/);
  const t = (i, n = 0) => ({ id: "c" + String(i).padStart(8, "0"), by: { uid: "u", name: "ana" }, at: 1, text: "t", resolved: false, replies: many(n, (j) => ({ id: "r" + j, by: { uid: "u", name: "ana" }, at: 1, text: "r" })) });
  await put(s, store(s, p, "comments"), { threads: [...many(198, (i) => t(i)), t(198, 99)] });
  assert.equal(await say({ op: "reply", thread: "c00000198", text: "a" }), "ok"); assert.match(await say({ op: "reply", thread: "c00000198", text: "b" }), /100 replies already/);
  assert.equal(await say({ op: "add", text: "a" }), "ok"); assert.match(await say({ op: "add", text: "b" }), /200 comment threads already/);
  assert.match(await say({ op: "reply", thread: "nope", text: "a" }), /not there/);
});

on("LM6 files people add: 100 a page, 100 MiB, the kinds taken; questions: 8,000 characters, 20 an hour", async (s) => {
  const p = await s.publish("ana", "T", html(), { capabilities: { assets: {}, sample: {} } }), me = await s.person("ana");
  const up = async (n, type = "text/plain") => { const r = await WORKER.fetch(new Request(ORIGIN + "/api/coder/page-cap/" + p.linkId + "?cap=assets&op=upload&name=a.txt", { method: "POST", headers: { authorization: "Bearer " + s.people.ana.token, "x-coder-proof": s.people.ana.proof, "content-type": type, origin: ORIGIN }, body: new Uint8Array(n) }), s.env, { waitUntil() {} }); const d = await r.json(); return d.ok ? "ok" : r.status + " " + d.error; };
  assert.equal(await up(1), "ok"); assert.match(await up(0), /1 byte to 32 MiB/); assert.match(await up(3, "application/x-msdownload"), /can't be added/);
  assert.equal(await up(32 * 1024 * 1024), "ok"); assert.match(await up(32 * 1024 * 1024 + 1), /32 MiB/);
  const f = (i, size = 1) => ({ id: "f" + String(i).padStart(10, "0"), name: "a", contentType: "text/plain", size, at: 1, by: "u" });
  await put(s, store(s, p, "assets"), many(ASSETS_MAX - 1, (i) => f(i))); assert.equal(await up(1), "ok"); assert.match(await up(1), /at most 100 files and 100 MiB/);
  await put(s, store(s, p, "assets"), [f(1, 100 * 1024 * 1024 - 5)]); assert.equal(await up(5), "ok"); assert.match(await up(1), /at most 100 files and 100 MiB/);
  s.env.XAI_API_KEY = "";
  assert.match(await cap(me, p)("sample", "ask", { input: "hi" }), /not available/);
  s.env.XAI_API_KEY = "test"; // (Refused before any call goes out.)
  for (const input of [undefined, [], 5, [{ role: "assistant", content: "x" }]]) assert.match(await cap(me, p)("sample", "ask", { input }), /400/);
  assert.match(await cap(me, p)("sample", "ask", { input: "x".repeat(8001) }), /at most 8000 characters/);
  await put(s, store(s, p, "sample"), many(SAMPLE_PER_HOUR, () => Date.now() - 1000));
  assert.match(await cap(me, p)("sample", "ask", { input: "x".repeat(8000) }), /429.*20 times/);
});

on("LM7 publishing: 20 a minute, 255 files a publish, 511 a version, a text file 32 MiB, a binary one 15 MiB, a path 512", async (s) => {
  const b64 = (n) => Buffer.alloc(n, 120).toString("base64"), one = b64(1);
  let now = Date.now(); const pub = (b) => as(s, "ana", { op: "publish", title: "T", html: html(), force: true, ...b }, { now: (now += 61_000) });
  const p = await pub({ files: Object.fromEntries(many(255, (i) => ["a" + i + ".txt", { data: one }])) }); assert.equal(p.ok, true);
  const files = (n, pre) => ({ id: p.id, files: Object.fromEntries(many(n, (i) => [pre + i + ".txt", { data: one }])) });
  assert.match((await pub(files(256, "b"))).error, /255/);
  assert.equal((await pub(files(255, "b"))).ok, true); assert.match((await pub(files(1, "c"))).error, /511/);
  const big = async (name, n) => { const r = await pub({ files: { [name]: { data: b64(n) } } }); return r.ok ? "ok" : r.error; };
  assert.equal(await big("a.txt", FILES_LIMITS.text), "ok"); assert.match(await big("a.txt", FILES_LIMITS.text + 1), /32/);
  assert.equal(await big("a.png", FILES_LIMITS.binary), "ok"); assert.match(await big("a.png", FILES_LIMITS.binary + 1), /15/);
  assert.equal(await big("p".repeat(508) + ".txt", 1), "ok"); assert.match(await big("p".repeat(509) + ".txt", 1), /not a published path/);
  let n = 0; const at = now + 200_000; while ((await as(s, "ana", { op: "publish", title: "T", html: html(String(n)) }, { now: at + n })).ok && n < 40) n++;
  assert.equal(n, 20);
});

on("LM8 sharing: 50 people a page, a name of 200 letters, every role; an unknown one is refused", async (s) => {
  const p = await s.publish("ana", "T", html()), me = await s.person("ana"), key = "coder/" + s.people.ana.id + "/artifacts/share/" + p.id + ".json";
  const add = async (who, role) => { const r = await me.api("/page-share/" + p.linkId, { who, role }); return r.status === 200 ? "ok" : r.data.error; };
  for (const role of ["viewer", "commenter", "editor"]) assert.equal(await add("bo@example.com", role), "ok");
  for (const role of ["owner", "boss", 5, null, undefined]) assert.notEqual(await add("cy@example.com", role), "ok");
  for (const who of ["", undefined, "x".repeat(201), "ana@example.com", "nobody@example.com"]) assert.notEqual(await add(who, "viewer"), "ok");
  const was = JSON.parse(await (await s.bucket.get(key)).text()), rows = many(49, (i) => ({ uid: "u" + i, email: "u" + i + "@example.com", name: "u" + i, role: "viewer", at: 1 }));
  await put(s, key, Array.isArray(was) ? rows : { ...was, people: rows });
  assert.equal(await add("bo@example.com", "viewer"), "ok"); assert.match(await add("cy@example.com", "viewer"), /50/); assert.equal(await add("bo@example.com", "editor"), "ok");
  for (const v of [0, 2, -1, 1.5, "x"]) assert.equal((await me.api("/page-share/" + p.linkId, { shareVersion: v })).status, 400, String(v));
});

test("LM9 a page's data over its type's limit is refused or, where it is cut to fit, the publish says what was left out", async () => {
  const { typedPublish } = await import("../src/coder-page-types/index.mjs");
  const go = async (type, data) => { const r = await typedPublish({ get: async () => null }, "u", { type, data }, null, []); return r.error || r.cut || "ok"; };
  const src = [{ id: "s", name: "S" }], dash = (x) => ({ sources: src, numbers: [{ label: "N", value: 1, source: "s" }], ...x });
  const L = {
    docs: [["markdown", (n) => ({ markdown: "x".repeat(n) }), 200_000]],
    sheets: [["rows", (n) => ({ table: many(n, () => ["a"]) }), 500], ["columns", (n) => ({ table: [many(n, () => "a")] }), 26], ["cells", (n) => ({ table: many(Math.ceil(n / 25), (r) => many(Math.min(25, n - r * 25), () => "a")) }), 5000], ["a cell", (n) => ({ cells: { A1: "x".repeat(n) } }), 1000]],
    slides: [["slides", (n) => ({ slides: many(n, () => ({ layout: "title", title: "a" })) }), 100], ["bullets", (n) => ({ slides: [{ layout: "bullets", title: "a", bullets: many(n, () => "b") }] }), 12], ["notes", (n) => ({ slides: [{ layout: "title", title: "a", notes: "x".repeat(n) }] }), 4000]],
    dashboard: [["sources", (n) => dash({ sources: [...src, ...many(n - 1, (i) => ({ id: "x" + i, name: "x" }))] }), 50], ["numbers", (n) => ({ sources: src, numbers: many(n, () => ({ label: "N", value: 1, source: "s" })) }), 24], ["charts", (n) => dash({ charts: many(n, () => ({ title: "C", source: "s", labels: ["a"], series: [{ values: [1] }] })) }), 12], ["tables", (n) => dash({ tables: many(n, () => ({ title: "T", source: "s", columns: ["a"], rows: [["b"]] })) }), 8], ["points of a chart", (n) => dash({ files: { "f.csv": "a,b\n" + many(n, (i) => i + ",1").join("\n") }, charts: [{ from: { file: "f.csv", x: "a", y: ["b"] } }] }), 400], ["columns of a table", (n) => dash({ files: { "f.csv": many(n, (i) => "c" + i).join(",") + "\n" + many(n, () => 1).join(",") }, tables: [{ from: { file: "f.csv" } }] }), 20], ["files", (n) => dash({ files: { "f.csv": "a\n" + "x".repeat(n - 2) } }), 2 * 1024 * 1024]],
    whiteboard: [["items", (n) => ({ items: many(n, () => ({ text: "a" })) }), 300], ["arrows", (n) => ({ items: [{ id: "a", text: "a" }, { id: "b", text: "b" }], arrows: many(n, () => ({ from: "a", to: "b" })) }), 300]],
    design: [["artboards", (n) => ({ artboards: many(n, () => ({ layers: [{ kind: "rect" }] })) }), 30], ["layers", (n) => ({ artboards: [{ layers: many(n, () => ({ kind: "rect" })) }] }), 300]],
    "design-system": [["components", (n) => ({ name: "D", tokens: { light: { accent: "#111111", bg: "#ffffff", text: "#111111" } }, components: many(n, (i) => ({ name: "C" + i, kind: "card" })) }), 2040]],
    data: [["rows", (n) => ({ columns: ["a"], rows: many(n, () => ["1"]) }), 5000], ["columns", (n) => ({ columns: many(n, (i) => "c" + i), rows: [["1"]] }), 50], ["a cell", (n) => ({ columns: ["a"], rows: [["x".repeat(n)]] }), 500]],
    motion: [["layers", (n) => ({ layers: many(n, () => ({ kind: "rect", keys: [{ t: 0 }] })) }), 100], ["keys", (n) => ({ layers: [{ kind: "rect", keys: many(n, (i) => ({ t: i / 100 })) }] }), 60]],
  };
  assert.deepEqual(Object.keys(L).sort(), Object.keys(PAGE_TYPES).sort());
  const wrong = [];
  for (const [type, rows] of Object.entries(L)) for (const [what, make, max] of rows) {
    const at = await go(type, make(max)), over = await go(type, make(max + 1));
    if (at !== "ok") wrong.push(type + ", " + what + " at " + max + ": " + at);
    if (!over.replace(/,/g, "").includes(max === 2 * 1024 * 1024 ? "2 MB" : String(max))) wrong.push(type + ", " + what + " over " + max + ": " + over);
  }
  assert.deepEqual(wrong, []);
});

on("LM10 a publish that cut something says so in its result", async (s) => {
  const r = await as(s, "ana", { op: "publish", type: "slides", data: { slides: [{ layout: "bullets", title: "A", bullets: many(13, (i) => "b" + i) }] } });
  assert.equal(r.ok, true); assert.match(r.text, /bullets has 13 entries: only the first 12 were kept/);
  assert.ok(!/were kept/.test((await as(s, "ana", { op: "publish", id: r.id, title: "Again", force: true })).text));
});

