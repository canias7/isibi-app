// CONTINUE IN CLOUD AT ITS LIMITS (2026-12-25): how many files, how big, odd names, a part sent twice at once or cut off half-way, and
// the words, through the real desktop part, Worker route and cloud computer part. No AI, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { rig } from "./fixtures/cloud-rig.mjs";
import { makeHandoff as makePut, PACK_MAX } from "../container/coder-handoff.mjs";
import * as keys from "../container/coder-keyfiles.mjs";
import * as scan from "../container/coder-secretscan.mjs";
import { wordsOf, ONE_MAX, PART_MAX } from "../src/coder-handoff.mjs";
const { makeHandoff, TOTAL_MAX, FILE_MAX, PART } = createRequire(import.meta.url)("../desktop/cloud-handoff.js");

const box = (t) => { const d = mkdtempSync(path.join(tmpdir(), "hol-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const put = (d, f, b = "x\n") => { mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); writeFileSync(path.join(d, f), b); };
const maker = () => makeHandoff({ trusted: (f) => f, tools: async () => ({ ...keys, ...scan }) });
const pack = (files) => gzipSync(Buffer.concat([Buffer.from(JSON.stringify({ v: 1, files: files.map(([p, b]) => ({ p, n: Buffer.byteLength(b) })), gone: [] }) + "\n"), ...files.map(([, b]) => Buffer.from(b))]));
const NL = String.fromCharCode(10), BS = String.fromCharCode(92);

test("file sizes and counts: a file of 10 MB and 40 MB in all go, one byte more does not; 5,000 files go, 5,001 do not", async (t) => {
  const d = box(t), h = maker();
  put(d, "ten.bin", Buffer.alloc(FILE_MAX)); put(d, "over.bin", Buffer.alloc(FILE_MAX + 1)); put(d, "empty.txt", "");
  let L = await h.look({ folder: d }); assert.deepEqual(L.files.map((f) => f.p).sort(), ["empty.txt", "ten.bin"]); assert.match(L.left[0].why, /over 10 MB/);
  rmSync(path.join(d, "over.bin")); for (const n of [1, 2, 3]) put(d, "b" + n, Buffer.alloc(TOTAL_MAX / 4));
  L = await h.look({ folder: d }); assert.equal(L.size, TOTAL_MAX); assert.equal(L.big, undefined); assert.equal((await h.pack({ token: L.token })).ok, true);
  put(d, "one", "1"); L = await h.look({ folder: d }); assert.equal(L.big, true); assert.equal((await h.pack({ token: L.token })).ok, false);
  const e = box(t); for (let i = 0; i < 5000; i++) writeFileSync(path.join(e, "f" + i), "");
  L = await h.look({ folder: e }); assert.equal(L.count, 5000); assert.equal(L.big, undefined); assert.equal((await h.pack({ token: L.token })).ok, true);
  writeFileSync(path.join(e, "g"), ""); L = await h.look({ folder: e }); assert.equal(L.big, true); assert.equal(L.maxFiles, 5000);
  assert.equal((await maker().look({ folder: box(t) })).count, 0, "an empty folder");
});

test("the biggest pack there is arrives whole, in parts, even of files that don't get smaller", async (t) => {
  const d = box(t), at = box(t), to = box(t), h = maker(), m = makePut({ at }), body = randomBytes(FILE_MAX);
  for (const n of [1, 2, 3, 4]) put(d, "r" + n, body);
  const L = await h.look({ folder: d }), k = await h.pack({ token: L.token }); assert.ok(k.parts >= 10 && k.parts <= 40, String(k.parts)); assert.ok(k.size <= PACK_MAX);
  for (let n = 0; n < k.parts; n++) { const x = h.part({ token: L.token, n }); assert.ok(x.data.length <= PART_MAX); assert.equal((await m.part({ id: L.token, n, of: k.parts, data: x.data })).ok, true); }
  assert.equal(h.part({ token: L.token, n: k.parts }).ok, false);
  assert.deepEqual(await m.put(L.token, to), { files: 4, missed: [] }); for (const n of [1, 2, 3, 4]) assert.ok(readFileSync(path.join(to, "r" + n)).equals(body));
});

test("odd names: spaces, other languages and emoji go; names the cloud can't hold stay, with why, and never stop the rest", { skip: process.platform === "win32" ? "names Windows can't make" : false }, async (t) => {
  const d = box(t), at = box(t), to = box(t), h = maker(), m = makePut({ at });
  const fine = ["a b/c  d.txt", "متجر/ملف.txt", "日本語.md", "🚀.js", "-rf", "'quote' \"two\".txt", "$(x).sh", "two" + NL + "lines.txt", ".hidden", "é".repeat(127)];
  for (const f of fine) put(d, f, f); put(d, "back" + BS + "slash.txt"); mkdirSync(path.join(d, ".Git")); put(d, ".Git/x");
  const L = await h.look({ folder: d }); assert.deepEqual(L.files.map((f) => f.p).sort(), [...fine].sort());
  assert.deepEqual(L.left.map((f) => f.p).sort(), [".Git/x", "back" + BS + "slash.txt"].sort()); for (const f of L.left) assert.match(f.why, /name the cloud computer can’t use/);
  const k = await h.pack({ token: L.token }); assert.equal((await m.part({ id: L.token, n: 0, of: 1, data: h.part({ token: L.token, n: 0 }).data })).ok, true); assert.equal(k.parts, 1);
  assert.deepEqual(await m.put(L.token, to), { files: fine.length, missed: [] }); for (const f of fine) assert.equal(readFileSync(path.join(to, f), "utf8"), f);
});

test("a name of over 255 bytes, which only some computers can have: left out by the app; from an older app, said, and the rest go in", async (t) => {
  const name = "名".repeat(86), at = box(t), to = box(t), m = makePut({ at }), id = "ab".repeat(6);
  const h = makeHandoff({ trusted: (f) => f, tools: async () => ({ ...keys, ...scan }), git: async (_d, a) => { if (a[0] === "rev-parse" && a[1] === "--is-inside-work-tree") return "true"; if (a[0] === "ls-files" && a.includes("--cached")) return ["ok.txt", name, "d/".repeat(499) + "ab"].join(String.fromCharCode(0)); return ""; } });
  const d = box(t); put(d, "ok.txt"); const L = await h.look({ folder: d });
  assert.deepEqual(L.files.map((f) => f.p), ["ok.txt"]); assert.equal(L.left.length, 2); for (const f of L.left) assert.match(f.why, /too long/);
  await m.part({ id, n: 0, of: 1, data: pack([["a.txt", "1"], [name, "2"], ["b.txt", "3"]]).toString("base64") });
  assert.deepEqual(await m.put(id, to), { files: 2, missed: [], long: [name] }); assert.deepEqual(readdirSync(to).sort(), ["a.txt", "b.txt"]); assert.equal(readFileSync(path.join(to, "b.txt"), "utf8"), "3");
});

test("a part sent again while the first is on its way, and a computer that restarted half-way through one: the files arrive whole", async (t) => {
  const at = box(t), body = randomBytes(300_000), gz = pack([["f.bin", body]]), cut = Math.ceil(gz.length / 3), bit = (n) => gz.subarray(n * cut, (n + 1) * cut).toString("base64");
  let to = box(t), m = makePut({ at }), id = "12".repeat(6); const send = (n) => m.part({ id, n, of: 3, data: bit(n) });
  for (const n of [0, 1, 2]) for (const r of await Promise.all([send(n), send(n), send(n)])) assert.equal(r.ok, true);
  assert.equal((await send(0)).ok, true, "the first one, late");
  assert.deepEqual(await m.put(id, to), { files: 1, missed: [] }); assert.ok(readFileSync(path.join(to, "f.bin")).equals(body));
  // Cut off after it wrote half of the second part, before it noted it.
  to = box(t); id = "34".repeat(6); await send(0); appendFileSync(path.join(at, "handoff-" + id + ".gz"), gz.subarray(cut, cut + 1000)); m = makePut({ at });
  assert.equal((await send(1)).ok, true); assert.equal((await send(2)).ok, true); assert.deepEqual(await m.put(id, to), { files: 1, missed: [] }); assert.ok(readFileSync(path.join(to, "f.bin")).equals(body));
  for (const b of [{}, null, { id: "../x", n: 0, of: 1, data: "" }, { id, n: -1, of: 1, data: "" }, { id, n: 0, of: 41, data: "" }, { id, n: 1, of: 1, data: "" }, { id, n: 0.5, of: 1, data: "" }, { id, n: 0, of: 1 }]) assert.equal((await m.part(b)).ok, false, JSON.stringify(b));
});

test("the words at their limits: 20,000 characters each, the newest 1,000; other shapes are left out; a title of 80 characters", { timeout: 60000 }, async () => {
  assert.equal(wordsOf([{ who: "you", text: "a".repeat(ONE_MAX) }])[0].text.length, ONE_MAX); assert.equal(wordsOf([{ who: "you", text: "a".repeat(ONE_MAX + 1) }])[0].text.length, ONE_MAX + 1);
  assert.equal(wordsOf(Array.from({ length: 1001 }, (_, i) => ({ who: "you", text: "m" + i })))[0].text, "m1");
  for (const x of [null, undefined, "text", 5, {}, [null, 5, { who: "you" }, { who: "x", text: "y" }, { who: "you", text: "  " }]]) assert.deepEqual(wordsOf(x), []);
  const r = await rig(); try {
    const go = async (body) => { const id = await r.scratch(); const x = await r.json("projects/" + id + "/continue", { method: "POST", body }); return [x, r.meta(id), r.events(id)]; };
    let [x, m] = await go({ words: [], title: "🚀".repeat(81), files: 0 }); assert.equal(x.status, 200); assert.equal([...m.title].length, 80); assert.ok(!m.title.includes("\ufffd"));
    let e; [x, m, e] = await go({ words: "none", title: null, files: -5, pack: "../x" }); assert.equal(x.status, 200); assert.equal(m.handoff, undefined); assert.equal(e.length, 1);
    const id = await r.scratch(); for (const part of [{}, { id: "zz" }, { id: "ab".repeat(6), n: 0, of: 1 }, { id: "ab".repeat(6), n: 0, of: 1, data: "a".repeat(PART_MAX + 1) }]) assert.equal((await r.json("projects/" + id + "/continue", { method: "POST", body: { part } })).status, 400);
  } finally { r.stop(); }
});
