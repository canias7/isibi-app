// THE FILES PANE'S OWN SIDE AT ITS LIMITS (desk-files.js): files ending in an empty line, the 5,000 files and lines, 4 MB, odd
// names, links out of the folder.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeDeskFiles, MAX_LINES } = require("../desk-files.js");
const place = () => { const top = realpathSync.native(mkdtempSync(join(tmpdir(), "hunt6-fp-"))), d = join(top, "proj"); mkdirSync(d); return { top, d, F: makeDeskFiles({ trusted: (f) => f }), end: () => rmSync(top, { recursive: true, force: true }) }; };

test("a file ending in empty lines is saved without a false \"changed on disk\", and keeps them", () => {
  const { d, F, end } = place();
  try {
    for (const [name, was, now] of [["a.txt", "one\n\n", "ONE\n\n"], ["b.txt", "one\r\n\r\n\r\n", "ONE\r\n\r\n\r\n"], ["c.txt", "one", "ONE"], ["d.txt", "\n", "ONE\n"], ["e.txt", "", "ONE"], ["f.txt", "one\n", "ONE\n"]]) {
      writeFileSync(join(d, name), was);
      const r = F.fileRead({ folder: d, file: name });
      const text = r.text.includes("one") ? r.text.replace("one", "ONE") : "ONE";
      assert.deepEqual(F.fileWrite({ folder: d, file: name, text, expect: r.text }), { ok: true, file: name }, name);
      assert.equal(readFileSync(join(d, name), "utf8"), now, name);
    }
    writeFileSync(join(d, "g.txt"), "theirs\n\n");
    assert.equal(F.fileWrite({ folder: d, file: "g.txt", text: "x", expect: "theirs\n\n\n" }).changed, true);
  } finally { end(); }
});

test("5,000 files are all listed with nothing said to be left out; one more is", () => {
  const { d, F, end } = place();
  try {
    for (let i = 0; i < 5000; i++) writeFileSync(join(d, "f" + i), "");
    mkdirSync(join(d, "zz")); mkdirSync(join(d, "node_modules")); writeFileSync(join(d, "node_modules", "x"), "");
    let r = F.filesList({ folder: d });
    assert.deepEqual([r.files.length, r.cut], [5000, false]);
    writeFileSync(join(d, "zz", "last"), "");
    r = F.filesList({ folder: d });
    assert.deepEqual([r.files.length, r.cut], [5000, true]);
  } finally { end(); }
});

test("5,000 lines are shown whole, one more is cut and said; 4 MB is shown and saved, a byte more is a part", () => {
  const { d, F, end } = place();
  try {
    writeFileSync(join(d, "at"), "x\n".repeat(MAX_LINES)); writeFileSync(join(d, "over"), "x\n".repeat(MAX_LINES + 1));
    let r = F.fileRead({ folder: d, file: "at" }); assert.deepEqual([r.lines, r.cut], [5000, false]);
    r = F.fileRead({ folder: d, file: "over" }); assert.deepEqual([r.lines, r.cut, r.text.split("\n").length], [5001, true, 5000]);
    const MB4 = 4 * 1024 * 1024;
    writeFileSync(join(d, "m4"), "y".repeat(MB4)); writeFileSync(join(d, "m5"), "y".repeat(MB4 + 1));
    r = F.fileRead({ folder: d, file: "m4" }); assert.deepEqual([r.text.length, r.cut, r.part], [MB4, false, undefined]);
    assert.equal(F.fileWrite({ folder: d, file: "m4", text: "z".repeat(MB4), expect: r.text }).ok, true);
    assert.throws(() => F.fileWrite({ folder: d, file: "m4", text: "z".repeat(MB4 + 1), force: true }), /too big to save here/);
    r = F.fileRead({ folder: d, file: "m5" }); assert.deepEqual([r.cut, r.part], [true, true]);
  } finally { end(); }
});

test("a name starting with two dots opens; a link out of the folder is not shown as text, one inside it is", () => {
  const { top, d, F, end } = place();
  try {
    writeFileSync(join(d, "..notes"), "n\n"); writeFileSync(join(top, "secret.txt"), "s\n"); writeFileSync(join(d, "real.txt"), "r\n");
    symlinkSync(join(top, "secret.txt"), join(d, "out.txt")); symlinkSync(join(d, "real.txt"), join(d, "in.txt")); symlinkSync(top, join(d, "up"));
    assert.equal(F.fileRead({ folder: d, file: "..notes" }).text, "n");
    assert.equal(F.fileRead({ folder: d, file: "in.txt" }).text, "r");
    assert.equal(F.fileWrite({ folder: d, file: "..notes", text: "m", expect: "n" }).ok, true); assert.equal(readFileSync(join(d, "..notes"), "utf8"), "m\n");
    assert.throws(() => F.fileWrite({ folder: d, file: "up/secret.txt", text: "x", force: true }), /inside the chat's folder can be saved/); assert.equal(readFileSync(join(top, "secret.txt"), "utf8"), "s\n");
    for (const f of ["out.txt", "up/secret.txt"]) assert.throws(() => F.fileRead({ folder: d, file: f }), /a link to a file outside the chat’s folder/);
    for (const f of ["..", "../secret.txt", "", "."]) assert.throws(() => F.fileRead({ folder: d, file: f }), /inside the chat's folder/);
  } finally { end(); }
});
