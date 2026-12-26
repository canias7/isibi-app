// A LOCAL CHAT'S CHECKPOINTS AT THEIR LIMITS: files at, under and over the size kept, 100 checkpoints, odd names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, truncateSync, symlinkSync, rmSync, readdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeCheckpoints, SNAPSHOT_MAX, CHECKPOINTS_MAX } from "../container/local-checkpoints.mjs";

const place = () => { const top = realpathSync(mkdtempSync(join(tmpdir(), "hunt6-cp-"))), folder = join(top, "proj"), root = join(top, "kept"); mkdirSync(folder); return { top, folder, root, f: (n) => join(folder, n), end: () => rmSync(top, { recursive: true, force: true }) }; };

test("a file with no copy (over 10 MB, a link) is counted as changed only in the turn that changed it", () => {
  const c = place();
  try {
    writeFileSync(c.f("big.bin"), ""); truncateSync(c.f("big.bin"), SNAPSHOT_MAX + 1);
    writeFileSync(c.f("real.txt"), "r"); symlinkSync("real.txt", c.f("link.txt"));
    const cp = makeCheckpoints({ root: c.root, folder: c.folder, chat: "local-aaaa1111" });
    cp.begin({ text: "one" }); cp.beforeEdit("big.bin"); cp.beforeEdit("link.txt");
    truncateSync(c.f("big.bin"), SNAPSHOT_MAX + 5);
    cp.begin({ text: "two" }); cp.begin({ text: "three" }); cp.begin({ text: "four" });
    assert.deepEqual(cp.list().map((x) => x.changed), [1, 0, 0, 0]);
    assert.deepEqual(cp.list().map((x) => x.code), [true, false, false, false]);
  } finally { c.end(); }
});

test("10 MB exactly is kept and put back; one byte more is named as skipped, not lost", () => {
  const c = place();
  try {
    writeFileSync(c.f("at.bin"), Buffer.alloc(SNAPSHOT_MAX, 65)); writeFileSync(c.f("over.bin"), Buffer.alloc(SNAPSHOT_MAX + 1, 65));
    writeFileSync(c.f("ünï 文 😀.txt"), "old\r\n"); writeFileSync(c.f("empty.txt"), "");
    const names = ["at.bin", "over.bin", "ünï 文 😀.txt", "empty.txt", "new file.txt"];
    const cp = makeCheckpoints({ root: c.root, folder: c.folder, chat: "local-aaaa1111" });
    const id = cp.begin({ text: "x".repeat(5000) });
    for (const n of names) { cp.beforeEdit(n); writeFileSync(c.f(n), "changed"); }
    const r = cp.restore(id);
    assert.deepEqual([r.restored.sort(), r.skipped, r.kept], [["at.bin", "empty.txt", "ünï 文 😀.txt"], ["over.bin"], ["new file.txt"]]);
    assert.match(r.why["over.bin"], /big/);
    assert.equal(readFileSync(c.f("at.bin")).length, SNAPSHOT_MAX);
    assert.equal(readFileSync(c.f("ünï 文 😀.txt"), "utf8"), "old\r\n");
    assert.equal(readFileSync(c.f("empty.txt"), "utf8"), "");
    assert.equal(readFileSync(c.f("over.bin"), "utf8"), "changed");
    assert.equal(cp.list()[0].text.length, 300);
  } finally { c.end(); }
});

test("the 100 newest checkpoints stay; the oldest of them still puts back the file, and copies nothing names are gone", () => {
  const c = place();
  try {
    writeFileSync(c.f("a.txt"), "v0");
    const cp = makeCheckpoints({ root: c.root, folder: c.folder, chat: "local-aaaa1111" });
    for (let i = 1; i <= CHECKPOINTS_MAX + 1; i++) { cp.begin({ text: "t" + i }); cp.beforeEdit("a.txt"); writeFileSync(c.f("a.txt"), "v" + i); }
    // (Read again from the disk, as after the app was closed.)
    const again = makeCheckpoints({ root: c.root, folder: c.folder, chat: "local-aaaa1111" });
    const list = again.list();
    assert.equal(list.length, CHECKPOINTS_MAX);
    assert.equal(list[0].text, "t2");
    assert.equal(again.restore(1).ok, false);
    assert.deepEqual(again.restore(list[0].id).restored, ["a.txt"]);
    assert.equal(readFileSync(c.f("a.txt"), "utf8"), "v1");
    assert.equal(readdirSync(join(cp.dir, "blobs")).length, CHECKPOINTS_MAX + 1, "each kept version and the first one");
    assert.ok(existsSync(c.f("a.txt")));
  } finally { c.end(); }
});
