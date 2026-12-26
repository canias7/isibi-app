// Bug hunt, area 10: a local chat's changes (/diff and the Changes card, container/local-git.mjs), with real git in temporary repositories.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localGit } from "../container/local-git.mjs";

const env = { ...process.env, HOME: tmpdir(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
function repo(files) {
  const d = mkdtempSync(join(tmpdir(), "hunt10-"));
  const g = (...a) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", ...a], { cwd: d, env }).toString();
  g("init", "-q", "-b", "main");
  for (const [f, t] of Object.entries(files)) { mkdirSync(join(d, f, ".."), { recursive: true }); writeFileSync(join(d, f), t); }
  if (Object.keys(files).length) { g("add", "-A"); g("commit", "-qm", "first"); }
  return { d, g };
}
const ask = (path, cwd) => localGit(path, null, { cwd, env }).then((r) => r.body);
const by = (b) => Object.fromEntries(b.files.map((f) => [f.path, f]));

test("changes: names with accents, quotes and tabs, and a renamed file, keep their names and their lines", async () => {
  const { d, g } = repo({ "café.txt": "a\n", 'q"uote.txt': "a\n", "tab\tname.txt": "a\n", "old.txt": "one\ntwo\nthree\nfour\n" });
  try {
    for (const f of ["café.txt", 'q"uote.txt', "tab\tname.txt"]) appendFileSync(join(d, f), "b\n");
    g("mv", "old.txt", "new.txt"); appendFileSync(join(d, "new.txt"), "five\n");
    assert.deepEqual((await ask("/git/changes", d)).files.map((f) => f.path).sort(), ["café.txt", "new.txt", 'q"uote.txt', "tab\tname.txt"].sort());
    const m = by(await ask("/git/diff", d));
    for (const f of ["café.txt", 'q"uote.txt', "tab\tname.txt"]) assert.match(m[f].patch, /^\+b$/m, f);
    assert.equal(m["new.txt"].from, "old.txt");
    assert.match(m["new.txt"].patch, /^\+five$/m); assert.doesNotMatch(m["new.txt"].patch, /^\+one$/m, "a rename, not a new file");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("changes: a chat in a folder inside a repository sees that folder's changes, with their lines", async () => {
  const { d } = repo({ "top.txt": "a\n", "app/in.txt": "a\n" });
  try {
    appendFileSync(join(d, "top.txt"), "b\n"); appendFileSync(join(d, "app/in.txt"), "b\n"); writeFileSync(join(d, "app/new.txt"), "n\n");
    const m = by(await ask("/git/diff", join(d, "app")));
    assert.deepEqual(Object.keys(m).sort(), ["in.txt", "new.txt"]);
    assert.match(m["in.txt"].patch, /^\+b$/m); assert.match(m["new.txt"].patch, /^\+n$/m); assert.equal(m["new.txt"].add, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("changes: the person's own git settings (another diff program, colours, no prefixes) don't change what is shown", async () => {
  const { d, g } = repo({ "a.txt": "a\n" });
  try {
    appendFileSync(join(d, "a.txt"), "b\n");
    g("config", "diff.external", "false"); g("config", "color.ui", "always"); g("config", "diff.noprefix", "true");
    const f = (await ask("/git/diff", d)).files[0];
    assert.match(f.patch, /^\+\+\+ b\/a\.txt$/m); assert.match(f.patch, /^\+b$/m);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("changes: the branch has its name before the first commit; a repository inside the folder is no file", async () => {
  const { d } = repo({});
  try {
    writeFileSync(join(d, "a.txt"), "a\n"); mkdirSync(join(d, "inner")); execFileSync("git", ["init", "-q"], { cwd: join(d, "inner"), env });
    const c = await ask("/git/changes", d);
    assert.equal(c.branch, "main"); assert.deepEqual(c.files.map((f) => f.path), ["a.txt"]);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("changes: many changed files: past the most that is shown, no more gits are run; a file too large says so", async () => {
  const big = "x".repeat(99) + "\n", names = Array.from({ length: 30 }, (_, i) => "f" + String(i).padStart(2, "0") + ".txt");
  const { d } = repo(Object.fromEntries(["a-huge.txt", ...names].map((n) => [n, "a\n"])));
  try {
    writeFileSync(join(d, "a-huge.txt"), big.repeat(9000)); for (const n of names) writeFileSync(join(d, n), big.repeat(1000));
    let runs = 0;
    const { runIn } = await import("../container/local-git.mjs"), real = runIn(d, env);
    const b = (await localGit("/git/diff", null, { cwd: d, env, run: (...a) => { runs++; return real(...a); } })).body;
    assert.equal(b.files.length, 31); assert.equal(b.files[0].patch, "", "900 KB of lines is not sent"); assert.ok(b.files[1].patch);
    assert.ok(runs < 12, runs + " gits"); assert.ok(b.files.reduce((n, f) => n + f.patch.length, 0) < 900_000);
    assert.equal(existsSync(join(d, ".git", "index.lock")), false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
