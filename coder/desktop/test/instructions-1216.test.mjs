// THE INSTRUCTION FILES ON THIS COMPUTER, FOR THE MEMORY PAGE (owner, 2026-12-16: the cloud copy of the personal
// instructions is no longer used; memory.js instructions). View only: ~/.coder/CODER.md and ~/.coder/rules always, a trusted
// folder's CODER.md, .coder/CODER.md, CODER.local.md and .coder/rules; plain files only; nothing written.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeMemory, FILE_MAX } = require("../memory.js");
const here = fileURLToPath(new URL(".", import.meta.url));
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));

test("IN1 the personal files and a trusted folder's own; an untrusted folder gives only the personal ones", () => {
  const d = tmp("in1"), home = join(d, "home"), shop = join(d, "shop"), blog = join(d, "blog");
  mkdirSync(join(home, ".coder", "rules"), { recursive: true });
  mkdirSync(join(shop, ".coder", "rules", "api"), { recursive: true });
  mkdirSync(blog);
  writeFileSync(join(home, ".coder", "CODER.md"), "Plain English.");
  writeFileSync(join(home, ".coder", "rules", "tone.md"), "Short.");
  writeFileSync(join(shop, ".coder", "CODER.md"), "Shop rules.");
  writeFileSync(join(shop, ".coder", "rules", "api", "errors.md"), "JSON errors.");
  writeFileSync(join(shop, ".coder", "rules", "big.md"), "x".repeat(FILE_MAX + 1));
  writeFileSync(join(blog, "CODER.md"), "Blog.");
  const m = makeMemory({ home, isTrusted: (f) => f === shop });
  const x = m.instructions(shop);
  assert.equal(x.ok, true);
  assert.equal(x.personal, "Plain English.");
  assert.deepEqual(x.rules, { "tone.md": "Short." });
  assert.deepEqual(x.project, { ".coder/CODER.md": "Shop rules." });
  assert.deepEqual(x.projectRules, { "api/errors.md": "JSON errors.", "big.md": "" }, "a file over the limit is listed without its text");
  assert.deepEqual(x.skipped.map((y) => [y.where, y.name]), [["prule", "big.md"]], "and said to be too long (2026-12-22; it was left out with no word)");
  assert.match(x.skipped[0].why, /too long to show here/);
  const y = m.instructions(blog);
  assert.equal(y.project, undefined);
  assert.match(y.why, /not one you trusted/);
  assert.equal(y.personal, "Plain English.");
  const before = readdirSync(shop).sort();
  m.instructions(shop);
  assert.deepEqual(readdirSync(shop).sort(), before, "nothing written");
});

test("IN2 the bridge: preload gives local.instructions, main answers it through the same trusted-folder check", () => {
  const preload = readFileSync(join(here, "..", "preload.js"), "utf8"), main = readFileSync(join(here, "..", "main.js"), "utf8");
  assert.match(preload, /instructions: \(o\) => ipcRenderer\.invoke\("local:instructions", \{ folder: String\(\(o && o\.folder\) \|\| ""\) \}\)/);
  assert.match(main, /ipcMain\.handle\("local:instructions", allowed\(\(o\) => memo\(\)\.instructions\(String\(\(o && o\.folder\) \|\| ""\)\)\)\);/);
});
