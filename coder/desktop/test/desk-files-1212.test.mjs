// SAVING A FILE EDITED IN FILES, AND SHOW IN FINDER (owner, 2026-12-12; desk-files.js fileWrite and revealPath).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeDeskFiles, isViewOnly } = require("../desk-files.js");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));
const only = (ok) => (f) => { if (f !== ok) throw new Error("Only a trusted folder can be used."); return f; };

test("DW1 a text file inside the folder is saved, keeping its last newline and its Windows line ends", () => {
  const d = tmp("fw");
  writeFileSync(join(d, "notes.md"), "one\ntwo\n"); writeFileSync(join(d, "win.txt"), "a\r\nb\r\n");
  const F = makeDeskFiles({ trusted: only(d) });
  assert.deepEqual(F.fileWrite({ folder: d, file: "notes.md", text: "one\nTWO", expect: "one\ntwo" }), { ok: true, file: "notes.md" });
  assert.equal(readFileSync(join(d, "notes.md"), "utf8"), "one\nTWO\n");
  F.fileWrite({ folder: d, file: "win.txt", text: "a\nB", expect: "a\nb" });
  assert.equal(readFileSync(join(d, "win.txt"), "utf8"), "a\r\nB\r\n");
});

test("DW2 changed on disk since opened: nothing written, { changed }; force saves over it", () => {
  const d = tmp("fc");
  writeFileSync(join(d, "a.txt"), "theirs\n");
  const F = makeDeskFiles({ trusted: only(d) });
  assert.deepEqual(F.fileWrite({ folder: d, file: "a.txt", text: "mine", expect: "old" }), { ok: false, changed: true, file: "a.txt" });
  assert.equal(readFileSync(join(d, "a.txt"), "utf8"), "theirs\n");
  assert.equal(F.fileWrite({ folder: d, file: "a.txt", text: "mine", expect: "old", force: true }).ok, true);
  assert.equal(readFileSync(join(d, "a.txt"), "utf8"), "mine\n");
});

test("DW3 refused: outside the folder, a folder not trusted, a binary file, text with NUL, a new file, view-only settings, a link out", () => {
  const d = tmp("fr"), out = tmp("out");
  writeFileSync(join(d, "pic.png"), Buffer.from([137, 80, 0, 1])); writeFileSync(join(out, "x.txt"), "x\n"); writeFileSync(join(d, "ok.txt"), "ok\n");
  mkdirSync(join(d, ".claude")); writeFileSync(join(d, ".claude", "settings.json"), "{}"); writeFileSync(join(d, ".mcp.json"), "{}");
  symlinkSync(out, join(d, "linked"));
  const F = makeDeskFiles({ trusted: only(d) });
  assert.throws(() => F.fileWrite({ folder: d, file: "../out/x.txt", text: "y" }), /inside/);
  assert.throws(() => F.fileWrite({ folder: out, file: "x.txt", text: "y" }), /trusted/);
  assert.throws(() => F.fileWrite({ folder: d, file: "pic.png", text: "y" }), /Only text/);
  assert.throws(() => F.fileWrite({ folder: d, file: "ok.txt", text: "a\0b" }), /Only text/);
  assert.throws(() => F.fileWrite({ folder: d, file: "new.txt", text: "y" }), /no file/);
  assert.throws(() => F.fileWrite({ folder: d, file: ".mcp.json", text: "y" }), /view only/);
  assert.throws(() => F.fileWrite({ folder: d, file: ".claude/settings.json", text: "y" }), /view only/);
  assert.throws(() => F.fileWrite({ folder: d, file: "linked/x.txt", text: "y" }), /inside/);
  assert.equal(readFileSync(join(out, "x.txt"), "utf8"), "x\n");
  for (const f of [".mcp.json", ".claude/settings.json", ".coder/settings.json", ".coder/settings.local.json"]) assert.equal(isViewOnly(f), true, f);
  for (const f of ["src/.mcp.json", "settings.json", ".coder/rules.md"]) assert.equal(isViewOnly(f), false, f);
});

test("DW4 Show in Finder: the full path of a file inside the folder only", () => {
  const d = tmp("rv");
  writeFileSync(join(d, "a.txt"), "a");
  const F = makeDeskFiles({ trusted: only(d) });
  assert.equal(F.revealPath({ folder: d, file: "a.txt" }), join(d, "a.txt"));
  assert.throws(() => F.revealPath({ folder: d, file: "../x" }), /inside/);
  assert.throws(() => F.revealPath({ folder: d, file: "gone.txt" }), /no file/);
});

test("DW5 the app's bridge: fileWrite and reveal go through allowed(), and Show in Finder uses shell.showItemInFolder", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8"), pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  assert.match(main, /ipcMain\.handle\("desk:fileWrite", allowed\(/);
  assert.match(main, /ipcMain\.handle\("desk:reveal", allowed\(\(o\) => \{ shell\.showItemInFolder\(dfiles\(\)\.revealPath/);
  assert.match(pre, /fileWrite: \(o\) => ipcRenderer\.invoke\("desk:fileWrite"/);
  assert.match(pre, /reveal: \(o\) => ipcRenderer\.invoke\("desk:reveal"/);
});
