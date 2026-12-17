// WRITE AFTER A PARTIAL VIEW, THEN A READ OF ANOTHER PART (the owner's live test in the desktop app, 2026-12-17, twice):
// Coder read lines2.txt (3,000 lines) with no offset or limit (lines 1-2000, a PARTIAL view), then lines 2500-2509, then
// an offset past its end, then wrote "short" over it: the write went through and the file was one line. Straight after the
// PARTIAL view the same write is refused. Why: every read made the file's record anew, without its PARTIAL mark.
// Now the lines a PARTIAL view left out stay owed (`owed`) through later reads of other parts, until every line has been
// seen (one whole read, or the parts read together) or Coder writes or edits the file itself. Claude Code's own Write let
// this sequence through when tried (2026-12-17), so this is stricter than Claude Code, on purpose. Edit is unchanged.
// The real tools script, one run per call, as Coder's machine runs it; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { addRange, rangesCover } from "../container/coder-tools.mjs";

const TOOLS = join(dirname(fileURLToPath(import.meta.url)), "..", "container", "coder-tools.mjs");
const LINES = Array.from({ length: 3000 }, (_, k) => "line " + (k + 1)).join("\n") + "\n";
const REFUSED = /^error: lines2\.txt has not been read yet\. Read it first before writing to it: you read only part of it \(a PARTIAL view\)/;
const WRITTEN = /^The file lines2\.txt has been updated successfully\./;

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pw1217-")));
  const home = join(top, "home"), proj = join(top, "proj"), seen = join(top, "seen");
  for (const d of [join(home, ".coder"), proj, seen]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "lines2.txt"), LINES);
  const tool = (name, args = {}) => {
    const r = spawnSync("node", ["--no-warnings", TOOLS, Buffer.from(JSON.stringify({ tool: name, args })).toString("base64")],
      { cwd: proj, encoding: "utf8", timeout: 60_000, env: { PATH: process.env.PATH, HOME: home, CODER_SEEN_DIR: seen, CODER_LOCAL: "1" } });
    return String(r.stdout || "");
  };
  const file = () => readFileSync(join(proj, "lines2.txt"), "utf8");
  return { tool, file, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}

test("PW1 the owner's steps: PARTIAL view, a read of lines 2500-2509, an offset past the end, then write: refused, the file whole", () => {
  const c = computer();
  try {
    assert.match(c.tool("read", { path: "lines2.txt" }), /\n\[PARTIAL view: lines 1-2000 of 3000 /);
    assert.match(c.tool("read", { path: "lines2.txt", offset: 2500, limit: 10 }), /^  2500\tline 2500\n[\s\S]*  2509\tline 2509\n\[lines 2500-2509 of 3000; read more with offset 2510/);
    assert.match(c.tool("read", { path: "lines2.txt", offset: 5000, limit: 5 }), /offset 5000 is past its end/);
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), REFUSED);
    assert.equal(c.file(), LINES, "untouched");
  } finally { c.done(); }
});

test("PW2 a PARTIAL view, then a read of another part: write still refused (a later part never clears it); straight after the view as before", () => {
  const c = computer();
  try {
    c.tool("read", { path: "lines2.txt" });
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), REFUSED);
    c.tool("read", { path: "lines2.txt", offset: 2500, limit: 10 });
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), REFUSED);
    c.tool("read", { path: "lines2.txt", offset: 1, limit: 5 });
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), REFUSED);
    assert.equal(c.file(), LINES);
  } finally { c.done(); }
});

test("PW3 an offset past the end straight after a PARTIAL view: write refused", () => {
  const c = computer();
  try {
    c.tool("read", { path: "lines2.txt" });
    assert.match(c.tool("read", { path: "lines2.txt", offset: 5000, limit: 5 }), /offset 5000 is past its end/);
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), REFUSED);
    assert.equal(c.file(), LINES);
  } finally { c.done(); }
});

test("PW4 the whole file read in one call after a PARTIAL view and a part: write goes through", () => {
  const c = computer();
  try {
    c.tool("read", { path: "lines2.txt" });
    c.tool("read", { path: "lines2.txt", offset: 2500, limit: 10 });
    assert.doesNotMatch(c.tool("read", { path: "lines2.txt", allow_large: true }), /PARTIAL view|\[lines /);
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), WRITTEN);
    assert.equal(c.file(), "short");
  } finally { c.done(); }
});

test("PW5 the rest read in parts (2001-2600, then 2601-3000): write goes through only once every line has been seen", () => {
  const c = computer();
  try {
    c.tool("read", { path: "lines2.txt" });
    c.tool("read", { path: "lines2.txt", offset: 2001, limit: 600 });
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), REFUSED, "lines 2601-3000 not seen yet");
    c.tool("read", { path: "lines2.txt", offset: 2601, limit: 400 });
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), WRITTEN);
  } finally { c.done(); }
});

test("PW6 a part seen before the file changed does not count: the rest is read again after the change", () => {
  const c = computer();
  try {
    c.tool("read", { path: "lines2.txt" });
    writeFileSync(join(c.proj, "lines2.txt"), LINES.replace("line 10\n", "line ten\n")); // same length, other lines
    c.tool("read", { path: "lines2.txt", offset: 2001, limit: 1000 });
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), REFUSED, "lines 1-2000 were seen before the change");
    c.tool("read", { path: "lines2.txt", offset: 1, limit: 2000 });
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), WRITTEN);
  } finally { c.done(); }
});

test("PW7 edit is unchanged: after a PARTIAL view and a read of another part it changes the file as before, and write may follow it", () => {
  const c = computer();
  try {
    c.tool("read", { path: "lines2.txt" });
    c.tool("read", { path: "lines2.txt", offset: 2500, limit: 10 });
    assert.match(c.tool("edit", { path: "lines2.txt", old_string: "line 2505\n", new_string: "line 2505 changed\n" }), /^The file lines2\.txt has been updated successfully\./);
    assert.match(c.file(), /\nline 2505 changed\n/);
    // Coder's own edit made the file's record whole again, as before (Claude Code's Edit leaves its Write free too).
    assert.match(c.tool("write", { path: "lines2.txt", content: "short" }), WRITTEN);
  } finally { c.done(); }
});

test("PW8 the ranges: merged, and covering only when every line is in", () => {
  assert.deepEqual(addRange([[1, 2000]], 2500, 2509), [[1, 2000], [2500, 2509]]);
  assert.deepEqual(addRange([[1, 2000], [2500, 2509]], 2001, 2499), [[1, 2509]]);
  assert.deepEqual(addRange([], 5, 4), []);
  assert.equal(rangesCover([[1, 2000], [2500, 2509]], 3000), false);
  assert.equal(rangesCover([[1, 3000]], 3000), true);
  assert.equal(rangesCover([], 0), true);
});
