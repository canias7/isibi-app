// PICTURES IN THE FILES PANE, THE APP'S SIDE (2026-12-22; desk-files.js fileRead): which files are given as a picture, the plain
// line for the rest, the limits, and nothing outside the chat's folder. The pane itself: test/files-pictures-1222.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, rmSync, utimesSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const { makeDeskFiles, pictureKind, pictureSize, PIC_MAX, PIC_PIXELS } = createRequire(import.meta.url)("../desk-files.js");

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }, L = (n, k = 4) => { const b = Buffer.alloc(k); b.writeUIntLE(n, 0, k); return b; }, A = (t) => Buffer.from(t, "latin1");
const png = (w, h) => Buffer.concat([A("\x89PNG\r\n\x1a\n"), u32(13), A("IHDR"), u32(w), u32(h), Buffer.from([8, 6, 0, 0, 0])]);
const KINDS = {
  png: [png(12, 7), 12, 7],
  jpeg: [Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 6, 0xff, 0xc0, 1, 2, 0xff, 0xff, 0xc2, 0, 11, 8, 0, 7, 0, 12, 1, 1, 0x11, 0]), Buffer.alloc(9)]), 12, 7],
  gif: [Buffer.concat([A("GIF89a"), L(12, 2), L(7, 2), Buffer.alloc(3)]), 12, 7],
  bmp: [Buffer.concat([A("BM"), Buffer.alloc(12), L(40), L(12), L(0xfffffff9), Buffer.alloc(8)]), 12, 7],
  webp: [Buffer.concat([A("RIFF"), L(30), A("WEBPVP8X"), L(10), Buffer.alloc(4), L(11, 3), L(6, 3)]), 12, 7],
  avif: [Buffer.concat([u32(24), A("ftypmif1"), u32(0), A("mif1avif"), u32(20), A("ispe"), u32(0), u32(12), u32(7)]), 12, 7],
  ico: [Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0, 12, 7, 0, 0]), Buffer.alloc(12)]), 0, 0],
  svg: [Buffer.from('<?xml version="1.0"?>\n<!-- a <b> --><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x" [ <!ENTITY a "b"> ]>\n<svg xmlns="http://www.w3.org/2000/svg"/>'), 0, 0],
};
const dirs = (fn) => { const top = mkdtempSync(join(tmpdir(), "pic-")), dir = join(top, "proj"); mkdirSync(dir); try { return fn(dir, top); } finally { rmSync(top, { recursive: true, force: true }); } };
const F = makeDeskFiles({ trusted: (f) => { if (!String(f).endsWith("proj")) throw new Error("Only a trusted folder can be used."); return f; } });

test("FP1 each kind is told by its bytes, with its size, and given whole; an SVG keeps its text too", () => dirs((dir) => {
  for (const [kind, [buf, w, h]] of Object.entries(KINDS)) {
    assert.equal(pictureKind(buf), kind); assert.deepEqual(pictureSize(buf, kind), [w, h], kind);
    for (const ext of kind === "jpeg" ? ["jpg", "JPEG"] : [kind, kind.toUpperCase()]) {
      const file = "Ünï & b." + ext; writeFileSync(join(dir, file), buf);
      const r = F.fileRead({ folder: dir, file });
      assert.deepEqual([r.picture.kind, r.picture.size, r.picture.why, r.picture.is], [kind, buf.length, undefined, undefined], ext);
      assert.match(r.picture.url, /^data:image\/[a-z+-]+;base64,/); assert.ok(Buffer.from(r.picture.url.split(",")[1], "base64").equals(buf));
      assert.equal(r.binary, kind !== "svg");
      if (kind === "svg") assert.match(r.text, /<svg/);
    }
  }
  writeFileSync(join(dir, "w.svg"), Buffer.from('\ufeff<svg xmlns="http://www.w3.org/2000/svg"/>', "utf16le")); assert.ok(F.fileRead({ folder: dir, file: "w.svg" }).picture.url);
}));

test("FP2 empty, too big, too many pixels and not a picture: a plain line and no bytes; another kind's name is shown and said", () => dirs((dir) => {
  const why = (file, buf) => { writeFileSync(join(dir, file), buf); const p = F.fileRead({ folder: dir, file }).picture; assert.equal(p.url, undefined, file); return p.why; };
  assert.equal(why("a.png", ""), "This file is empty."); assert.equal(why("a.svg", ""), "This file is empty.");
  assert.equal(why("b.png", Buffer.concat([png(5, 5), Buffer.alloc(PIC_MAX)])), "This picture is 21 MB. Files shows pictures up to 20 MB.");
  assert.equal(why("c.png", png(20000, 5001)), "This picture is 20,000 × 5,001 pixels. Files shows pictures up to 100 million pixels.");
  writeFileSync(join(dir, "d.png"), png(20000, 5000)); assert.ok(F.fileRead({ folder: dir, file: "d.png" }).picture.url, "at the limit: " + PIC_PIXELS);
  assert.equal(why("e.JPG", "just words"), "This file isn’t a picture, though its name ends in .JPG.");
  assert.equal(why("f.svg", "<html><svg/></html>"), "This file isn’t an SVG picture, though its name ends in .svg.");
  writeFileSync(join(dir, "g.png"), KINDS.jpeg[0]); const g = F.fileRead({ folder: dir, file: "g.png" }).picture; assert.equal(g.is, "jpeg"); assert.match(g.url, /^data:image\/jpeg/);
  writeFileSync(join(dir, "h.bin"), KINDS.png[0]); assert.deepEqual(F.fileRead({ folder: dir, file: "h.bin" }), { ok: true, file: "h.bin", binary: true });
  writeFileSync(join(dir, "i.txt"), "<svg/>"); assert.equal(F.fileRead({ folder: dir, file: "i.txt" }).picture, undefined);
  // A file made to keep a pattern busy, and cut ones.
  const t = Date.now(); assert.equal(pictureKind(Buffer.from("<!---->".repeat(9000))), ""); assert.ok(Date.now() - t < 500);
  for (const [k, [b]] of Object.entries(KINDS)) for (let n = 0; n < b.length; n++) { const c = b.subarray(0, n); pictureSize(c, pictureKind(c) || k); }
}));

test("FP3 nothing outside the chat's folder: .., an untrusted folder, a link to a file or through a folder; a link inside is fine", (t) => dirs((dir, top) => {
  writeFileSync(join(top, "secret.png"), KINDS.png[0]); mkdirSync(join(top, "out")); writeFileSync(join(top, "out", "s.svg"), KINDS.svg[0]); mkdirSync(join(dir, "in")); writeFileSync(join(dir, "in", "ok.png"), KINDS.png[0]);
  assert.throws(() => F.fileRead({ folder: dir, file: "../secret.png" }), /inside the chat's folder/);
  assert.throws(() => F.fileRead({ folder: top, file: "secret.png" }), /trusted folder/);
  assert.throws(() => F.fileRead({ folder: dir, file: "none.png" }), /There is no file none.png/);
  mkdirSync(join(dir, "dir.png")); assert.throws(() => F.fileRead({ folder: dir, file: "dir.png" }), /There is no file/);
  try { symlinkSync(join(top, "out"), join(dir, "way"), "junction"); symlinkSync(join(dir, "in"), join(dir, "near"), "junction"); } catch { return t.skip("no links here"); }
  assert.ok(F.fileRead({ folder: dir, file: "near/ok.png" }).picture.url);
  const p = F.fileRead({ folder: dir, file: "way/s.svg" }).picture; assert.equal(p.url, undefined); assert.match(p.why, /outside the chat’s folder/);
  try { symlinkSync(join(top, "secret.png"), join(dir, "l.png"), "file"); } catch { return; } // (Windows asks for a right to make one)
  assert.equal(F.fileRead({ folder: dir, file: "l.png" }).picture.url, undefined);
}));

test("FP4 one the page already has isn't read again; one that changed is; Changes never carries a picture's bytes", async () => {
  const top = mkdtempSync(join(tmpdir(), "pic-")), dir = join(top, "proj"); mkdirSync(dir);
  try {
    writeFileSync(join(dir, "a.png"), png(2, 2)); const have = F.fileRead({ folder: dir, file: "a.png" }).picture.stamp;
    assert.deepEqual(F.fileRead({ folder: dir, file: "a.png", have }), { ok: true, file: "a.png", same: true });
    writeFileSync(join(dir, "a.png"), png(3, 3)); utimesSync(join(dir, "a.png"), 5, 5); assert.ok(F.fileRead({ folder: dir, file: "a.png", have }).picture.url);
    const G = makeDeskFiles({ trusted: (f) => f, git: async (cwd, a) => (a.includes("--is-inside-work-tree") ? "true" : a.includes("--others") ? "a.png\0" : "") });
    assert.ok(!JSON.stringify(await G.changes({ folder: dir })).includes("base64"));
  } finally { rmSync(top, { recursive: true, force: true }); }
  assert.match(readFileSync(new URL("../preload.js", import.meta.url), "utf8"), /desk:fileRead", \{[^}]*have: String/);
});
