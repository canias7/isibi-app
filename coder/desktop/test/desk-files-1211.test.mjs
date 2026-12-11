// THE CHANGES AND FILES PANES' BRIDGE (2026-12-11; desk-files.js): the folder's files, one file's text, its git changes.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeDeskFiles, repoOf } = require("../desk-files.js");
const { makeDesk } = require("../desk.js");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));
const only = (ok) => (f) => { if (f !== ok) throw new Error("Only a trusted folder can be used."); return f; };

test("DF1 the file list: sorted paths with /, .git and node_modules left out; a folder not trusted is refused", () => {
  const d = tmp("fl");
  mkdirSync(join(d, "src")); mkdirSync(join(d, "node_modules")); mkdirSync(join(d, ".git"));
  writeFileSync(join(d, "README.md"), "hi\n"); writeFileSync(join(d, "src", "a.js"), "1\n"); writeFileSync(join(d, "node_modules", "x.js"), ""); writeFileSync(join(d, ".git", "HEAD"), "");
  const F = makeDeskFiles({ trusted: only(d) });
  assert.deepEqual(F.filesList({ folder: d }), { files: ["README.md", "src/a.js"], cut: false });
  assert.throws(() => F.filesList({ folder: "/etc" }), /trusted/);
});

test("DF2 one file: its lines; a binary file says so; outside the folder is refused; big files cut at 5000 lines", () => {
  const d = tmp("fr");
  writeFileSync(join(d, "notes.md"), "# Tour\n\nApples\n"); writeFileSync(join(d, "pic.png"), Buffer.from([137, 80, 0, 1, 2]));
  writeFileSync(join(d, "big.txt"), Array.from({ length: 6000 }, (_, i) => "line " + i).join("\n"));
  const F = makeDeskFiles({ trusted: only(d) });
  const r = F.fileRead({ folder: d, file: "notes.md" });
  assert.equal(r.text, "# Tour\n\nApples"); assert.equal(r.lines, 3); assert.equal(r.binary, false); assert.equal(r.cut, false);
  assert.equal(F.fileRead({ folder: d, file: "pic.png" }).binary, true);
  const b = F.fileRead({ folder: d, file: "big.txt" });
  assert.equal(b.lines, 6000); assert.equal(b.cut, true); assert.equal(b.text.split("\n").length, 5000);
  assert.throws(() => F.fileRead({ folder: d, file: "../x" }), /inside the chat's folder/);
});

test("DF3 changes: against the main branch, with counts, the patch and new files; a folder without git says so", async () => {
  const d = tmp("gc");
  const g = (...a) => execFileSync("git", a, { cwd: d, stdio: "pipe" });
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t"); g("remote", "add", "origin", "git@github.com:ana/shop.git");
  writeFileSync(join(d, "a.txt"), "one\ntwo\n"); g("add", "."); g("commit", "-qm", "a");
  g("checkout", "-qb", "coder/x");
  writeFileSync(join(d, "a.txt"), "one\nTWO\nthree\n"); writeFileSync(join(d, "new.md"), "hello\nworld\n");
  const F = makeDeskFiles({ trusted: only(d) });
  const c = await F.changes({ folder: d });
  assert.equal(c.git, true); assert.equal(c.branch, "coder/x"); assert.equal(c.base, "main"); assert.equal(c.repo, "ana/shop");
  const a = c.files.find((f) => f.path === "a.txt"), n = c.files.find((f) => f.path === "new.md");
  assert.deepEqual([a.status, a.add, a.del], ["M", 2, 1]); assert.match(a.patch, /\+TWO/);
  assert.deepEqual([n.status, n.add, n.del], ["A", 2, 0]); assert.match(n.patch, /^@@ -0,0 \+1,2 @@\n\+hello/);
  const e = tmp("nogit");
  assert.deepEqual(await makeDeskFiles({ trusted: only(e) }).changes({ folder: e }), { ok: true, git: false, files: [] });
});

test("DF4 the remote's owner/name, and Open in with a file opens that file in an editor", async () => {
  assert.equal(repoOf("https://github.com/ana/shop.git"), "ana/shop");
  assert.equal(repoOf("git@github.com:ana/shop"), "ana/shop");
  assert.equal(repoOf("https://gitlab.com/a/b"), "");
  const d = tmp("oi"), runs = [];
  const desk = makeDesk({ folders: { isTrusted: (f) => f === d }, platform: "linux", env: { PATH: "/bin" }, exists: (f) => f === "/bin/code", spawn: (c, a) => { runs.push([c, a]); return { on() {}, unref() {} }; } });
  await desk.openIn({ folder: d, app: "vscode", file: "src/a.js" });
  assert.deepEqual(runs[0], ["/bin/code", [join(d, "src/a.js")]]);
  await assert.rejects(desk.openIn({ folder: d, app: "vscode", file: "../x" }), /inside the chat's folder/);
});

test("DF5 wired: preload, main and the packaged files", () => {
  const pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8"), main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  for (const k of ["filesList", "fileRead", "changes"]) { assert.match(pre, new RegExp(k + ': \\(o\\) => ipcRenderer\\.invoke\\("desk:' + k + '"')); assert.match(main, new RegExp('ipcMain\\.handle\\("desk:' + k + '", allowed')); }
  assert.match(pre, /"desk:open", \{ folder: [^}]*file: String/);
  assert.ok(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).build.files.includes("desk-files.js"));
});
