// FILES ATTACHED TO A MESSAGE, AT THEIR LIMITS: on this computer (coder-local.mjs) and in a cloud chat (src/coder-attach.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { attachName, keepAttached, attachedNote, ATTACH_FILE_MAX, ATTACH_MAX, ATTACH_PICS_KEEP } from "../container/coder-local.mjs";
import * as C from "../src/coder-attach.mjs";

const place = () => mkdtempSync(join(tmpdir(), "hunt6-up-"));
const b64 = (n) => Buffer.alloc(n, 65).toString("base64");

test("a name is kept in any language: a very long one is cut to what a disk takes, its ending kept", () => {
  const dir = place();
  try {
    const names = ["報告書".repeat(60) + ".xlsx", "a".repeat(400) + ".tar.gz", "😀".repeat(80) + ".png", "ünï 文.txt", ".env", "con.txt", "a/b\\c.txt", "", "..", "x\u202egnp.exe", "tab\there.txt"];
    const r = keepAttached(dir, { files: names.map((name) => ({ name, data: b64(3) })) });
    assert.deepEqual(r.missed, []);
    assert.equal(r.put.length, names.length);
    const kept = r.shown.map((x) => x.name);
    assert.match(kept[0], /^報告書.*\.xlsx$/); assert.match(kept[1], /a\.gz$/); assert.match(kept[2], /^😀+\.png$/u);
    assert.deepEqual(kept.slice(3), ["ünï 文.txt", "env", "_con.txt", "c.txt", "file", "file", "xgnp.exe", "tab_here.txt"]);
    for (const n of kept) assert.ok(Buffer.byteLength(n) <= 240 && n.isWellFormed(), n);
    assert.deepEqual(readdirSync(dir).filter((x) => x.startsWith("file")).sort(), ["file", "file (2)"], "two files of one name are both kept");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("on this computer: empty and 25 MB exactly are kept whole, a byte more is named; 20 a message, the rest counted; 4 pictures", () => {
  const dir = place();
  try {
    const r = keepAttached(dir, { files: [{ name: "none.txt", data: "" }, { name: "at.bin", data: b64(ATTACH_FILE_MAX) }, { name: "over.bin", data: b64(ATTACH_FILE_MAX + 1) }, { name: "bad.bin", data: "***" }, { name: "lost.bin" }] });
    assert.deepEqual(r.shown.map((x) => [x.name, x.size]), [["none.txt", 0], ["at.bin", ATTACH_FILE_MAX]]);
    assert.deepEqual(r.missed, ["over.bin (it is over 25 MB)", "bad.bin (it did not arrive)", "lost.bin (it did not arrive)"]);
    assert.equal(readFileSync(join(dir, "at.bin")).length, ATTACH_FILE_MAX);
    const files = (n) => Array.from({ length: n }, (_, i) => ({ name: "f" + i, data: b64(1) }));
    assert.equal(keepAttached(dir, { files: files(ATTACH_MAX) }).left, 0);
    const over = keepAttached(dir, { files: files(ATTACH_MAX + 1) });
    assert.deepEqual([over.put.length, over.left], [ATTACH_MAX, 1]);
    assert.match(attachedNote(over), /1 more file was attached to this message and left out/);
    const pic = { type: "image/png", data: b64(10) };
    assert.equal(keepAttached(dir, { images: [pic, pic, pic, pic, pic] }).pics.length, 4);
    for (let i = 0; i < 14; i++) keepAttached(dir, { images: [pic, pic, pic, pic], now: Date.UTC(2026, 0, 1, 0, 0, i) });
    assert.equal(readdirSync(dir).filter((f) => f.startsWith("picture-")).length, ATTACH_PICS_KEEP);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("in a cloud chat: 25 MB exactly is kept, a byte more and an empty file are refused in plain words; 200 files a chat; 20 a message", async () => {
  const m = new Map(), tags = new Map(); let n = 0;
  const bucket = {
    get: async (k) => { const v = m.get(k); return v === undefined ? null : { etag: tags.get(k), httpEtag: '"' + tags.get(k) + '"', body: v, text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), json: async () => JSON.parse(v), arrayBuffer: async () => v }; },
    head: async (k) => (m.has(k) ? { etag: tags.get(k) } : null),
    put: async (k, v) => { m.set(k, typeof v === "string" ? v : new Uint8Array(v)); tags.set(k, "e" + ++n); return { etag: tags.get(k) }; },
    delete: async (k) => { m.delete(k); },
  };
  const keep = (name, size, chat = "c1") => C.keepAttach(bucket, "u1", chat, { name, bytes: new Uint8Array(size) });
  assert.equal((await keep("at.bin", C.ATTACH_FILE_MAX)).size, C.ATTACH_FILE_MAX);
  assert.deepEqual(await keep("over.bin", C.ATTACH_FILE_MAX + 1), { error: "That file is over 25 MB." });
  assert.deepEqual(await keep("none.txt", 0), { error: "That file is empty." });
  assert.deepEqual(await keep("...", 1), { error: "That file has no name that can be kept." });
  for (let i = 0; i < C.ATTACH_KEPT_MAX; i++) assert.ok((await keep("f" + i, 1, "c2")).id, String(i));
  assert.match((await keep("one more", 1, "c2")).error, /already keeps as many attached files/);
  assert.equal(C.ATTACH_PER_MESSAGE, ATTACH_MAX, "the same number on this computer and in the cloud");
  assert.equal(C.ATTACH_FILE_MAX, ATTACH_FILE_MAX);
});
