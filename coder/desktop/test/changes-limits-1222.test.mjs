// CHANGES AND FILES AT THEIR LIMITS (2026-12-22; docs/features/settings-accounts-updates.md): every kind of change read from real
// repositories, a chat's folder inside a repository, no commit yet, the person's own git settings, a thousand files, and saving
// files with odd line ends or another encoding.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, rmSync, renameSync, symlinkSync, chmodSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

const require = createRequire(import.meta.url);
const { makeDeskFiles, keepEndings, statusList, numList, MAX_CHANGED } = require("../desk-files.js");
const WIN = process.platform === "win32";
const F = makeDeskFiles({ trusted: (f) => f });
const put = (d, f, t) => { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), t); };
function repo(files = {}, { commit = true } = {}) {
  const d = realpathSync.native(mkdtempSync(join(tmpdir(), "coder-cl-")));
  const g = (...a) => execFileSync("git", a, { cwd: d, stdio: "pipe" }).toString();
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t"); g("config", "user.name", "t"); g("config", "core.autocrlf", "false"); g("config", "commit.gpgsign", "false");
  for (const [f, t] of Object.entries(files)) put(d, f, t);
  if (commit) { g("add", "-A"); g("commit", "-qm", "one", "--allow-empty"); }
  return { d, g };
}
const by = (r) => Object.fromEntries(r.files.map((f) => [f.path, f]));
const LONG = Array.from({ length: 30 }, (_, i) => "line " + i).join("\n") + "\n";

test("CL1 every kind: new, changed, deleted, renamed (with what it was), binary, empty, no newline at the end", async () => {
  const { d, g } = repo({ "a.txt": "1\n2\n", "gone.txt": "x\ny\n", "src/old name.js": LONG, "pic.bin": Buffer.from([0, 1, 2]), "end.txt": "no newline" });
  put(d, "a.txt", "1\n2 changed\n"); rmSync(join(d, "gone.txt")); mkdirSync(join(d, "lib")); renameSync(join(d, "src/old name.js"), join(d, "lib/new name.js")); g("add", "-A");
  put(d, "pic.bin", Buffer.from([0, 9, 9])); put(d, "end.txt", "still none"); put(d, "fresh.txt", "a\nb\n"); put(d, "empty.txt", ""); put(d, "new.bin", Buffer.from([0, 5]));
  const r = await F.changes({ folder: d }), m = by(r);
  assert.deepEqual(Object.keys(m).sort(), ["a.txt", "empty.txt", "end.txt", "fresh.txt", "gone.txt", "lib/new name.js", "new.bin", "pic.bin"]);
  assert.deepEqual([m["a.txt"].status, m["a.txt"].add, m["a.txt"].del], ["M", 1, 1]); assert.match(m["a.txt"].patch, /^-2\n\+2 changed$/m);
  assert.deepEqual([m["gone.txt"].status, m["gone.txt"].add, m["gone.txt"].del], ["D", 0, 2]); assert.match(m["gone.txt"].patch, /^-x$/m);
  assert.deepEqual([m["lib/new name.js"].status, m["lib/new name.js"].from], ["R", "src/old name.js"]);
  assert.equal(m["pic.bin"].binary, true); assert.equal(m["new.bin"].binary, true);
  assert.deepEqual([m["empty.txt"].add, m["empty.txt"].patch], [0, ""], "an empty file has no added line");
  assert.match(m["end.txt"].patch, /\\ No newline at end of file/);
  assert.equal(m["fresh.txt"].add, 2);
});

test("CL2 a renamed file that also changed keeps its lines", async () => {
  const { d, g } = repo({ "one.md": LONG });
  renameSync(join(d, "one.md"), join(d, "two.md")); put(d, "two.md", LONG.replace("line 3\n", "line three\n")); g("add", "-A");
  const [f] = (await F.changes({ folder: d })).files;
  assert.deepEqual([f.path, f.from, f.status, f.add, f.del], ["two.md", "one.md", "R", 1, 1]);
  assert.match(f.patch, /^\+line three$/m);
});

test("CL3 names with accents, other alphabets, brackets, spaces and a leading colon: listed as they are, each with its own lines", async () => {
  const names = ["café.txt", "日本.md", "app/[id]/page.tsx", "app/i/page.tsx", "two  spaces .txt", ...(WIN ? [] : [":colon.txt", 'quo"te.txt', "tab\there.txt"])];
  const { d } = repo(Object.fromEntries(names.map((n) => [n, "old " + n + "\n"])));
  for (const n of names) put(d, n, "new " + n + "\n");
  put(d, "naïve new.txt", "hello\n");
  const m = by(await F.changes({ folder: d }));
  for (const n of names) { assert.ok(m[n], n); assert.match(m[n].patch, /^@@ /m, n); assert.ok(m[n].patch.includes("+new " + n), n); assert.equal(m[n].patch.split("diff --git ").length, 2, n + ": only its own lines"); }
  assert.equal(m["naïve new.txt"].add, 1);
});

test("CL4 a chat's folder inside a repository: that folder's files, by the folder's own names, with their lines", async () => {
  const { d } = repo({ "web/app.js": "1\n", "api/x.js": "1\n" });
  put(d, "web/app.js", "2\n"); put(d, "api/x.js", "2\n"); put(d, "web/new.js", "n\n");
  const m = by(await F.changes({ folder: join(d, "web") }));
  assert.deepEqual(Object.keys(m).sort(), ["app.js", "new.js"]);
  assert.match(m["app.js"].patch, /^\+2$/m);
});

test("CL5 no commit yet: what was added and what was not are both there, and the branch is named", async () => {
  const { d, g } = repo({ "a.txt": "1\n", "b.txt": "2\n" }, { commit: false });
  g("add", "a.txt");
  const r = await F.changes({ folder: d }), m = by(r);
  assert.equal(r.branch, "main"); assert.deepEqual(Object.keys(m).sort(), ["a.txt", "b.txt"]);
  assert.deepEqual([m["a.txt"].status, m["a.txt"].add], ["A", 1]);
});

test("CL6 the person's own git settings (colours always, other prefixes, their diff program) don't change what is read", async () => {
  const { d, g } = repo({ "a.txt": "1\n" });
  g("config", "color.ui", "always"); g("config", "diff.noprefix", "true"); g("config", "diff.external", WIN ? "cmd /c echo no" : "false");
  put(d, "a.txt", "2\n");
  const [f] = (await F.changes({ folder: d })).files;
  assert.equal(f.path, "a.txt"); assert.ok(!f.patch.includes("\u001b")); assert.match(f.patch, /^-1\n\+2$/m);
});

test("CL7 a file with a merge conflict is listed once, with its lines", async () => {
  const { d, g } = repo({ "a.txt": "base\n", "b.txt": "1\n" });
  g("checkout", "-qb", "side"); put(d, "a.txt", "side\n"); g("commit", "-qam", "s"); g("checkout", "-q", "main"); put(d, "a.txt", "main\n"); g("commit", "-qam", "m");
  try { g("merge", "side"); } catch { /* the conflict */ }
  put(d, "b.txt", "2\n");
  const r = await F.changes({ folder: d }), m = by(r);
  assert.equal(r.files.filter((f) => f.path === "a.txt").length, 1); assert.match(m["a.txt"].patch, /<<<<<<</); assert.match(m["b.txt"].patch, /^\+2$/m);
});

test("CL8 a file made runnable, one turned into a link, and a new link: never what the link points to", { skip: WIN && "links need rights on Windows" }, async () => {
  const { d } = repo({ "run.sh": "echo\n", "was.txt": "text\n", "z.txt": "1\n" });
  const secret = join(realpathSync(mkdtempSync(join(tmpdir(), "coder-out-"))), "secret.txt"); writeFileSync(secret, "do not show\n");
  chmodSync(join(d, "run.sh"), 0o755); rmSync(join(d, "was.txt")); symlinkSync("z.txt", join(d, "was.txt")); symlinkSync(secret, join(d, "out")); put(d, "z.txt", "2\n");
  const r = await F.changes({ folder: d }), m = by(r);
  assert.equal(JSON.stringify(r).includes("do not show"), false); assert.ok(m.out.patch.includes("+" + secret));
  assert.match(m["run.sh"].patch, /new mode 100755/); assert.match(m["z.txt"].patch, /^\+2$/m); assert.equal(m["was.txt"].status, "T");
});

test("CL9 a very long file: its true count, its lines cut; more files than are shown are counted, from few git calls", async () => {
  const { d } = repo(Object.fromEntries([["big.txt", "x\n"], ...Array.from({ length: 300 }, (_, i) => ["f/" + i + ".txt", "1\n"])]));
  put(d, "big.txt", Array.from({ length: 60000 }, (_, i) => "a line of text " + i).join("\n") + "\n"); for (let i = 0; i < 300; i++) put(d, "f/" + i + ".txt", "2\n");
  put(d, "new-long.txt", Array.from({ length: 7000 }, (_, i) => "n" + i).join("\n") + "\n");
  let calls = 0; const { gitRun } = require("../desk-files.js");
  const G = makeDeskFiles({ trusted: (f) => f, git: (c, a) => { calls++; return gitRun(c, a); } });
  const r = await G.changes({ folder: d }), m = by(r);
  assert.equal(m["big.txt"].add, 60000); assert.equal(m["big.txt"].cut, true); assert.ok(m["big.txt"].patch.length <= 400000);
  assert.equal(m["new-long.txt"].add, 7000, "all its lines are counted, not only the 5000 shown"); assert.equal(m["f/299.txt"].add, 1);
  assert.ok(calls < 20, calls + " git calls");
  for (let i = 0; i < MAX_CHANGED; i++) writeFileSync(join(d, "n" + i), "");
  const q = await F.changes({ folder: d });
  assert.equal(q.files.length, MAX_CHANGED); assert.equal(q.more, 302);
});

test("CL10 git that fails says so instead of 'no changes'; a folder without git is as before", async () => {
  const bad = makeDeskFiles({ trusted: (f) => f, git: async (_c, a) => { if (a.includes("--is-inside-work-tree")) return "true\n"; if (a.includes("diff")) throw Object.assign(new Error("x"), { stderr: "fatal: bad object HEAD" }); return ""; } });
  const r = await bad.changes({ folder: tmpdir() }); assert.match(r.error, /couldn't list the changes: bad object HEAD/);
  const d = realpathSync(mkdtempSync(join(tmpdir(), "coder-ng-"))); assert.deepEqual(await F.changes({ folder: d }), { ok: true, git: false, files: [] });
});

test("CL11 git's lists read whole: renames, copies, numbers", () => {
  assert.deepEqual(statusList("M\0a\0R100\0b\0c\0D\0d\0"), [{ status: "M", path: "a" }, { status: "R", from: "b", path: "c" }, { status: "D", path: "d" }]);
  assert.deepEqual(numList("1\t2\ta\tb\0" + "3\t0\t\0old\0new\0-\t-\tpic\0"), [{ path: "a\tb", add: 1, del: 2, binary: false }, { path: "new", from: "old", add: 3, del: 0, binary: false }, { path: "pic", add: 0, del: 0, binary: true }]);
  assert.deepEqual([statusList(""), numList("")], [[], []]);
});

test("CL12 saving keeps each line's own end; only new and changed lines take the usual one", () => {
  assert.equal(keepEndings("a\r\nb\nc\nd\n", "a\nb\nC\nd\n"), "a\r\nb\nC\nd\n");
  assert.equal(keepEndings("a\r\nb\r\nc\n", "a\nx\nb\nc\n"), "a\r\nx\r\nb\r\nc\n");
  assert.equal(keepEndings("a\r\nb\r\n", "a\nb\nc\n"), "a\r\nb\r\nc\r\n");
  assert.equal(keepEndings("a\rb\r", "a\nB\n"), "a\rB\r");
  assert.equal(keepEndings("", "a\nb"), "a\nb"); assert.equal(keepEndings("one", "one\ntwo"), "one\ntwo");
  const { d } = repo();
  put(d, "m.txt", "a\r\nb\nc\n"); const o = F.fileRead({ folder: d, file: "m.txt" });
  assert.deepEqual(F.fileWrite({ folder: d, file: "m.txt", text: "a\nb\nc!", expect: o.text }), { ok: true, file: "m.txt" });
  assert.equal(readFileSync(join(d, "m.txt"), "utf8"), "a\r\nb\nc!\n");
});

test("CL13 a file in another encoding is shown but never saved over; UTF-8 with accents and a mark at its start is saved as it is", () => {
  const { d } = repo();
  const latin = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]); put(d, "old.txt", latin);
  assert.equal(F.fileRead({ folder: d, file: "old.txt" }).other, true);
  assert.throws(() => F.fileWrite({ folder: d, file: "old.txt", text: "cafe", force: true }), /isn't UTF-8/); assert.ok(readFileSync(join(d, "old.txt")).equals(latin));
  put(d, "u.txt", "\ufeffcafé 😀\n"); const r = F.fileRead({ folder: d, file: "u.txt" }); assert.equal(r.other, undefined);
  F.fileWrite({ folder: d, file: "u.txt", text: r.text + "!", expect: r.text }); assert.equal(readFileSync(join(d, "u.txt"), "utf8"), "\ufeffcafé 😀!\n");
});
