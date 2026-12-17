// Glob's order, 2026-12-17: oldest first, as Claude Code's Glob ("Returns matching file paths sorted by modification time,
// oldest first."; ripgrep's --sort=modified). Grep's file list stays newest first (Claude Code's own Grep sorts that way).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";

const S = await import("../container/coder-search.mjs");
const hasRg = spawnSync("rg", ["--version"]).status === 0;
const insideOf = (root) => async (p) => {
  const rel = p === root ? "" : p.startsWith(root + "/") ? p.slice(root.length + 1) : null;
  if (rel === null) throw new Error("that path is outside the project");
  return { abs: p, rel };
};
const env = (d, extra = {}) => ({ base: d, inside: insideOf(d), ...extra });
function folder() {
  const d = mkdtempSync(join(tmpdir(), "go1217-"));
  mkdirSync(join(d, "src", "deep"), { recursive: true });
  const put = (p, month) => { writeFileSync(join(d, p), "TODO\n"); const t = new Date(Date.UTC(2026, month, 1)); utimesSync(join(d, p), t, t); };
  put("c-newest.js", 9); put("src/a-middle.js", 5); put("src/deep/b-oldest.js", 1); put("z-older.js", 3);
  return d;
}

test("GO1 Glob's description is Claude Code's current one, word for word", () => {
  assert.equal(S.GLOB_DESCRIPTION, 'Fast file pattern matching. Supports glob patterns like "**/*.js" or "src/**/*.ts". Returns matching file paths sorted by modification time, oldest first.');
  const sizes = readFileSync(new URL("../container/coder-toolsizes.mjs", import.meta.url), "utf8");
  assert.match(sizes, new RegExp('"Glob":\\{"instructions":' + S.GLOB_DESCRIPTION.length + ","), "the Tools page's size follows the new description");
});

test("GO2 Glob lists the oldest file first, whatever the names or folders", { skip: !hasRg }, async () => {
  const d = folder();
  const r = await S.globTool({ pattern: "**/*.js" }, env(d));
  assert.deepEqual(r.facts.filenames, ["src/deep/b-oldest.js", "z-older.js", "src/a-middle.js", "c-newest.js"]);
  assert.equal(r.text, "src/deep/b-oldest.js\nz-older.js\nsrc/a-middle.js\nc-newest.js");
  // A file touched now moves to the end.
  const now = new Date(); utimesSync(join(d, "src/deep/b-oldest.js"), now, now);
  assert.deepEqual((await S.globTool({ pattern: "**/*.js" }, env(d))).facts.filenames, ["z-older.js", "src/a-middle.js", "c-newest.js", "src/deep/b-oldest.js"]);
});

test("GO3 the 100 cap keeps the 100 oldest, and the note still counts the rest", { skip: !hasRg }, async () => {
  const d = mkdtempSync(join(tmpdir(), "go1217-cap-"));
  for (let k = 0; k < 120; k++) { const f = join(d, "f" + String(119 - k).padStart(3, "0") + ".txt"); writeFileSync(f, ""); const t = new Date(Date.UTC(2025, 0, 1, 0, k)); utimesSync(f, t, t); }
  const r = await S.globTool({ pattern: "*.txt" }, env(d));
  assert.equal(r.facts.filenames.length, 100);
  assert.deepEqual([r.facts.filenames[0], r.facts.filenames[99]], ["f119.txt", "f020.txt"], "by time, not by name");
  assert.match(r.text, /\(Showing 100 of 120 matching files; 20 more are not listed\./);
});

test("GO4 Grep's file list is unchanged: newest first, ties by name", { skip: !hasRg }, async () => {
  const d = folder();
  const t = new Date(Date.UTC(2026, 9, 1)); utimesSync(join(d, "z-older.js"), t, t);
  const r = await S.grepTool({ pattern: "TODO" }, env(d));
  assert.deepEqual(r.facts.filenames, ["c-newest.js", "z-older.js", "src/a-middle.js", "src/deep/b-oldest.js"]);
});

test("GO5 the search asks ripgrep for Claude Code's order (--sort=modified, not the reversed --sortr)", () => {
  const src = readFileSync(new URL("../container/coder-search.mjs", import.meta.url), "utf8");
  assert.ok(src.includes('"--sort=modified"'));
  assert.ok(!src.includes('"--sortr=modified"'));
});
