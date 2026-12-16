// THE MEMORY PAGE EDITS (owner, 2026-12-16: "SURE LET IT EDIT TOO"; memory.js write / remove). The reference app's /memory
// opens any instruction or memory file to edit and creates a missing one first; auto memory notes are "plain markdown you can
// edit or delete at any time"; its desktop file pane does not save over a file that changed on disk without asking. Only these
// files: ~/.coder/CODER.md, ~/.coder/rules/**.md, a trusted folder's CODER.md, .coder/CODER.md, CODER.local.md,
// .coder/rules/**.md and its auto memory folder's .md files. Never through a link, never outside, never too big.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, existsSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeMemory, memoryDir, FILE_MAX } = require("../memory.js");
const here = fileURLToPath(new URL(".", import.meta.url));
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-me-" + n + "-")));
const setup = () => {
  const d = tmp("x"), home = join(d, "home"), shop = join(d, "shop"), other = join(d, "other");
  for (const x of [home, shop, other]) mkdirSync(x);
  return { d, home, shop, other, m: makeMemory({ home, isTrusted: (f) => f === shop }) };
};
const read = (f) => readFileSync(f, "utf8");

test("ME1 personal instructions: a missing ~/.coder/CODER.md is created; an edit needs the text it started from; Save over it", () => {
  const { d, home, m } = setup();
  try {
    const f = join(home, ".coder", "CODER.md");
    assert.deepEqual(m.write({ where: "personal", text: "Be brief.\n", base: null }), { ok: true });
    assert.equal(read(f), "Be brief.\n");
    assert.equal(m.instructions("").personal, "Be brief.\n");
    assert.deepEqual(m.write({ where: "personal", text: "Be brief. Plain words.\n", base: "Be brief.\n" }), { ok: true });
    // Changed on disk meanwhile: left alone, with what is there now.
    writeFileSync(f, "Changed elsewhere.\n");
    const r = m.write({ where: "personal", text: "Mine.\n", base: "Be brief. Plain words.\n" });
    assert.equal(r.ok, false); assert.equal(r.changed, true); assert.equal(r.now, "Changed elsewhere.\n");
    assert.match(r.why, /changed on this computer since you opened it/);
    assert.equal(read(f), "Changed elsewhere.\n");
    // A "new" file that is there by now is a change too; deleted meanwhile, too.
    assert.equal(m.write({ where: "personal", text: "x", base: null }).changed, true);
    rmSync(f);
    assert.match(m.write({ where: "personal", text: "x", base: "Changed elsewhere.\n" }).why, /deleted on this computer/);
    // Save over it (check false): written whatever is there.
    writeFileSync(f, "Other.\n");
    assert.deepEqual(m.write({ where: "personal", text: "Mine.\n", base: "nope", check: false }), { ok: true });
    assert.equal(read(f), "Mine.\n");
    // Personal instructions are not deleted here.
    assert.equal(m.remove({ where: "personal" }).ok, false);
    assert.equal(existsSync(f), true);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("ME2 rules: personal and the folder's, new ones (a folder's in a sub folder too), edited, deleted", () => {
  const { d, home, shop, m } = setup();
  try {
    assert.deepEqual(m.write({ where: "rule", name: "testing.md", text: "Run npm test.\n", base: null }), { ok: true });
    assert.equal(read(join(home, ".coder", "rules", "testing.md")), "Run npm test.\n");
    assert.deepEqual(m.instructions("").rules, { "testing.md": "Run npm test.\n" });
    // A new rule whose name is taken: not written over.
    assert.equal(m.write({ where: "rule", name: "testing.md", text: "other", base: null }).changed, true);
    assert.deepEqual(m.write({ where: "prule", folder: shop, name: "api/errors.md", text: "---\npaths: src/api/**\n---\nReturn JSON errors.\n", base: null }), { ok: true });
    assert.equal(read(join(shop, ".coder", "rules", "api", "errors.md")), "---\npaths: src/api/**\n---\nReturn JSON errors.\n");
    assert.deepEqual(Object.keys(m.instructions(shop).projectRules), ["api/errors.md"]);
    assert.deepEqual(m.remove({ where: "prule", folder: shop, name: "api/errors.md" }), { ok: true });
    assert.equal(existsSync(join(shop, ".coder", "rules", "api", "errors.md")), false);
    assert.deepEqual(m.remove({ where: "rule", name: "testing.md" }), { ok: true });
    assert.equal(existsSync(join(home, ".coder", "rules", "testing.md")), false);
    assert.deepEqual(m.remove({ where: "rule", name: "testing.md" }), { ok: true, gone: true }, "already gone");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("ME3 a folder's instruction files: CODER.md, .coder/CODER.md and CODER.local.md only; created when missing; never deleted here", () => {
  const { d, shop, m } = setup();
  try {
    for (const n of ["CODER.md", ".coder/CODER.md", "CODER.local.md"]) {
      assert.deepEqual(m.write({ where: "project", folder: shop, name: n, text: "From " + n, base: null }), { ok: true }, n);
      assert.equal(read(join(shop, ...n.split("/"))), "From " + n);
    }
    assert.deepEqual(m.instructions(shop).project, { "CODER.md": "From CODER.md", ".coder/CODER.md": "From .coder/CODER.md", "CODER.local.md": "From CODER.local.md" });
    for (const bad of ["README.md", ".coder/settings.json", "../CODER.md", "sub/CODER.md", "AGENTS.md", ""]) assert.equal(m.write({ where: "project", folder: shop, name: bad, text: "x", base: null }).ok, false, bad);
    assert.equal(existsSync(join(shop, "README.md")), false);
    assert.equal(m.remove({ where: "project", folder: shop, name: "CODER.md" }).ok, false);
    assert.equal(existsSync(join(shop, "CODER.md")), true);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("ME4 auto memory notes: edited and deleted in the folder's own memory folder", () => {
  const { d, home, shop, m } = setup();
  try {
    const dir = memoryDir(home, shop);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "MEMORY.md"), "- [Tests](tests.md)\n"); writeFileSync(join(dir, "tests.md"), "---\nname: Tests\n---\nnpm test\n");
    assert.deepEqual(m.write({ where: "auto", folder: shop, name: "tests.md", text: "---\nname: Tests\n---\nnpm test -- --watch=false\n", base: "---\nname: Tests\n---\nnpm test\n" }), { ok: true });
    assert.equal(m.list(shop).files["tests.md"], "---\nname: Tests\n---\nnpm test -- --watch=false\n");
    assert.deepEqual(m.remove({ where: "auto", folder: shop, name: "tests.md" }), { ok: true });
    assert.deepEqual(Object.keys(m.list(shop).files), ["MEMORY.md"]);
    assert.deepEqual(m.write({ where: "auto", folder: shop, name: "MEMORY.md", text: "", base: "- [Tests](tests.md)\n" }), { ok: true });
    assert.equal(read(join(dir, "MEMORY.md")), "");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("ME5 the guard rails: a trusted full path only, no '..', no link on the way or as the file, size cap, text only, known kinds only", () => {
  const { d, home, shop, other, m } = setup();
  try {
    // Folder: trusted, full path.
    for (const folder of [other, "shop", "", join(shop, ".."), undefined]) {
      assert.equal(m.write({ where: "project", folder, name: "CODER.md", text: "x", base: null }).ok, false, String(folder));
      assert.equal(m.write({ where: "prule", folder, name: "a.md", text: "x", base: null }).ok, false, String(folder));
      assert.equal(m.write({ where: "auto", folder, name: "a.md", text: "x", base: null }).ok, false, String(folder));
      assert.equal(m.remove({ where: "auto", folder, name: "a.md" }).ok, false, String(folder));
    }
    assert.equal(existsSync(join(other, "CODER.md")), false);
    // Names: no "..", no backslash, no hidden part, .md only, 5 parts at most, no sub folder for a memory note.
    for (const bad of ["../x.md", "a/../b.md", "..", "a\\b.md", ".x.md", "a/.h/b.md", "x.txt", "x", "/abs.md", "a//b.md", "a/b/c/d/e/f.md", "x".repeat(101) + ".md"]) {
      assert.equal(m.write({ where: "rule", name: bad, text: "x", base: null }).ok, false, "rule " + bad);
      assert.equal(m.write({ where: "prule", folder: shop, name: bad, text: "x", base: null }).ok, false, "prule " + bad);
      assert.equal(m.remove({ where: "rule", name: bad }).ok, false, "remove " + bad);
    }
    assert.equal(m.write({ where: "auto", folder: shop, name: "a/b.md", text: "x", base: null }).ok, false);
    assert.equal(existsSync(join(d, "x.md")), false);
    // Links: the folder's .coder, its rules folder, a sub folder, the file; and ~/.coder/rules.
    const out = join(d, "outside"); mkdirSync(out);
    symlinkSync(out, join(shop, ".coder"));
    assert.equal(m.write({ where: "project", folder: shop, name: ".coder/CODER.md", text: "x", base: null }).ok, false);
    assert.equal(m.write({ where: "prule", folder: shop, name: "a.md", text: "x", base: null }).ok, false);
    assert.equal(existsSync(join(out, "CODER.md")), false); assert.equal(existsSync(join(out, "rules")), false);
    rmSync(join(shop, ".coder")); mkdirSync(join(shop, ".coder"));
    symlinkSync(out, join(shop, ".coder", "rules"));
    assert.equal(m.write({ where: "prule", folder: shop, name: "a.md", text: "x", base: null }).ok, false);
    assert.equal(existsSync(join(out, "a.md")), false);
    rmSync(join(shop, ".coder", "rules")); mkdirSync(join(shop, ".coder", "rules", "web"), { recursive: true });
    writeFileSync(join(out, "secret.md"), "keep");
    symlinkSync(join(out, "secret.md"), join(shop, ".coder", "rules", "web", "link.md"));
    assert.match(m.write({ where: "prule", folder: shop, name: "web/link.md", text: "x", base: "keep" }).why, /link or not a plain file/);
    assert.equal(m.remove({ where: "prule", folder: shop, name: "web/link.md" }).ok, false);
    assert.equal(read(join(out, "secret.md")), "keep");
    symlinkSync(join(out, "nothing"), join(shop, "CODER.md"));
    assert.equal(m.write({ where: "project", folder: shop, name: "CODER.md", text: "x", base: null }).ok, false, "a dangling link");
    assert.equal(existsSync(join(out, "nothing")), false);
    mkdirSync(join(home, ".coder"), { recursive: true }); symlinkSync(out, join(home, ".coder", "rules"));
    assert.equal(m.write({ where: "rule", name: "a.md", text: "x", base: null }).ok, false);
    assert.equal(existsSync(join(out, "a.md")), false);
    // Size, text, kinds.
    assert.match(m.write({ where: "personal", text: "x".repeat(FILE_MAX + 1), base: null }).why, /too long/);
    assert.equal(m.write({ where: "personal", text: 5, base: null }).ok, false);
    assert.equal(m.write({ where: "personal", base: null }).ok, false);
    for (const where of ["", "settings", "home", "PERSONAL", undefined]) assert.equal(m.write({ where, folder: shop, name: "CODER.md", text: "x", base: null }).ok, false, String(where));
    assert.equal(m.write(null).ok, false); assert.equal(m.remove(null).ok, false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("ME6 wired into the app: two handlers, this site's own pages only; the bridge passes only plain fields", () => {
  const main = readFileSync(join(here, "..", "main.js"), "utf8"), preload = readFileSync(join(here, "..", "preload.js"), "utf8");
  assert.match(main, /ipcMain\.handle\("local:memwrite", allowed\(\(o\) => memo\(\)\.write\(memArgs\(o\)\)\)\);/);
  assert.match(main, /ipcMain\.handle\("local:memdelete", allowed\(\(o\) => memo\(\)\.remove\(memArgs\(o\)\)\)\);/);
  assert.match(main, /const memArgs = \(o\) => \(\{ folder: String\(/);
  assert.match(preload, /memWrite: \(o\) => ipcRenderer\.invoke\("local:memwrite", \{ folder: String\(/);
  assert.match(preload, /memDelete: \(o\) => ipcRenderer\.invoke\("local:memdelete", \{ folder: String\(/);
  // (Every handler goes through `allowed`, which refuses a page that is not the app's own.)
  assert.match(main, /const allowed = \(f\) => \(e, arg\) => \{ if \(!fromApp\(e\)\) throw new Error\("not allowed"\);/);
});
