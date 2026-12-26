// READ: pictures under another kind's name, files that are no picture, and a part of a very big file with allow_large.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS = fileURLToPath(new URL("../container/coder-tools.mjs", import.meta.url));
const MARK = "\u0000coder-pictures\u0000";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CABzGMSjNgCRYAt8pjnQuW8k0AAAAASUVORK5CYII=", "base64");
const HAS_CONVERT = spawnSync("convert", ["-version"]).status === 0;
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "hunt6-read-"));
  const read = (args, env = {}) => { const r = spawnSync(process.execPath, [TOOLS, Buffer.from(JSON.stringify({ tool: "read", args })).toString("base64")], { cwd: dir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CODER_LOCAL: "1", ...env } }); return { code: r.status, out: r.stdout }; };
  return { dir, read, end: () => rmSync(dir, { recursive: true, force: true }) };
}
const pics = (r) => { assert.ok(r.out.startsWith(MARK), r.out.slice(0, 300)); return JSON.parse(r.out.slice(MARK.length)); };
const big = () => { const w = 100, h = 100, b = Buffer.from(PNG); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }; // (only its header is read without ImageMagick)

test("a picture saved under another kind's name is shown as what it is", { skip: !HAS_CONVERT }, () => {
  const s = setup();
  try {
    const png = execFileSync("convert", ["-size", "100x60", "xc:red", "png:-"]), webp = execFileSync("convert", ["-size", "100x60", "xc:red", "jpeg:-"]);
    writeFileSync(join(s.dir, "shot.jpg"), png);
    writeFileSync(join(s.dir, "photo.png"), webp);
    const a = pics(s.read({ path: "shot.jpg" })), b = pics(s.read({ path: "photo.png" }));
    assert.match(a.text, /shot\.jpg \(100×60, PNG/);
    assert.equal(a.pictures[0].type, "image/png");
    assert.match(b.text, /photo\.png \(100×60, JPEG/);
    assert.ok(a.thumb && b.thumb);
  } finally { s.end(); }
});

test("with no ImageMagick: the picture's real kind is named, and a file that is no picture is refused, not sent", () => {
  const s = setup(), none = { PATH: join(s.dir, "no-programs") };
  try {
    writeFileSync(join(s.dir, "shot.jpg"), big());
    assert.equal(pics(s.read({ path: "shot.jpg" }, none)).pictures[0].type, "image/png");
    writeFileSync(join(s.dir, "lfs.png"), "version https://git-lfs.github.com/spec/v1\noid sha256:00\n");
    const r = s.read({ path: "lfs.png" }, none);
    assert.equal(r.code, 1);
    assert.match(r.out, /^error: lfs\.png cannot be shown: it could not be opened as a picture$/);
    writeFileSync(join(s.dir, "empty.png"), "");
    assert.match(s.read({ path: "empty.png" }, none).out, /^error: empty\.png is empty/);
  } finally { s.end(); }
});

test("a part of a file over 20 MB is read with allow_large as without it", () => {
  const s = setup();
  try {
    writeFileSync(join(s.dir, "big.log"), "hello line of text\n".repeat(1_150_000));
    const plain = s.read({ path: "big.log", offset: 5, limit: 2 }), large = s.read({ path: "big.log", offset: 5, limit: 2, allow_large: true });
    assert.equal(large.code, 0, large.out);
    assert.equal(large.out, plain.out);
    assert.match(large.out, /^ {5}5\thello line of text\n {5}6\t/);
    // (And its room is the larger one.)
    assert.equal(s.read({ path: "big.log", offset: 1, limit: 20_000 }).code, 1);
    assert.equal(s.read({ path: "big.log", offset: 1, limit: 20_000, allow_large: true, max_chars: 1_000_000 }).code, 0);
  } finally { s.end(); }
});
