// The release notes (2026-12-15; whats-new.js): what counts as a note, and the publish's missing-notes check.
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { parseNotes, checkNotes, NOTES_DIR } = require("../whats-new.js");
const HERE = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

function notesDir(files) {
  const d = mkdtempSync(join(tmpdir(), "wn-notes-"));
  for (const [n, t] of Object.entries(files)) writeFileSync(join(d, n), t);
  return d;
}
test("WN2 the notes: only Fixed: and New: lines, grouped", () => {
  assert.deepEqual(parseNotes("Fixed: a\n- New: b\nnew:c\nNot: d\n  fixed :  e  "), { fixed: ["a", "e"], new: ["b", "c"] });
});

test("WN8 the publish's check: a missing or empty notes file stops it with a clear message", () => {
  const d = notesDir({ "0.1.52.md": "Fixed: x\n", "0.1.53.md": "just words\n" });
  assert.equal(checkNotes(d, "0.1.52"), null);
  assert.match(checkNotes(d, "0.1.54"), /release notes for version 0\.1\.54 are missing\. Add coder\/desktop\/release-notes\/0\.1\.54\.md/);
  assert.match(checkNotes(d, "0.1.53"), /has no lines starting "Fixed:" or "New:"/);
  assert.match(checkNotes(d, "x"), /Not a version number/);
  const bad = spawnSync(process.execPath, ["whats-new.js", "--check", "0.0.999"], { cwd: HERE, encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /::error::The release notes for version 0\.0\.999 are missing/);
  const yml = readFileSync(new URL("../../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  const step = yml.indexOf("Check this version's release notes (publish only)");
  assert.ok(step > 0 && step < yml.indexOf("Install the app's packages"), "checked before anything is built");
  assert.match(yml.slice(step, step + 200), /if: \$\{\{ inputs\.publish \}\}\n\s+run: node whats-new\.js --check "0\.1\.\$\{\{ github\.run_number \}\}"/);
});

test("WN9 the repository's notes are well formed; the app doesn't carry them", () => {
  const files = JSON.parse(read("package.json")).build.files;
  assert.ok(!files.some((f) => /whats-new|release-notes/.test(f)));
  const all = readdirSync(NOTES_DIR).filter((n) => n.endsWith(".md"));
  assert.ok(all.includes("0.1.65.md"));
  for (const n of all) assert.equal(checkNotes(NOTES_DIR, n.slice(0, -3)), null, n);
  const n65 = parseNotes(readFileSync(join(NOTES_DIR, "0.1.65.md"), "utf8"));
  assert.ok(n65.fixed.length + n65.new.length >= 1 && n65.fixed.length + n65.new.length <= 6);
  for (const t of [...n65.fixed, ...n65.new]) assert.doesNotMatch(t, /Claude|Anthropic|\p{Extended_Pictographic}/u);
});
