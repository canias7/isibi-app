// Bug hunt, area 10: the limits of GitHub's lists and words, a cloud chat's files and its commits, each at its most and one over.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { branchNames, branchNameOk } from "../src/coder-github.mjs";
import { takeRoom, FIXES_PER_HOUR, FIXES_PER_HOUR_ALL, REVIEWS_PER_HOUR } from "../src/coder-ghcloud.mjs";
import { pullRefOf, ghWords } from "../container/coder-prref.mjs";
import { INPUT_CHECKS } from "../container/coder-inputs.mjs";
import { listWork, readWork, bytesOf, zipWork, madeWork, LINES_MAX, TEXT_MAX } from "../container/coder-cloudfiles.mjs";
import { commitFiles, COMMIT_FILES_MAX } from "../container/server.mjs";
import { ghRig } from "./fixtures/github-stand-in.mjs";

const J = (d) => new Response(JSON.stringify(d), { status: 200, headers: { "content-type": "application/json" } });
const paged = (all, asked = []) => async (u) => { asked.push(u); const q = new URL(u).searchParams, n = Number(q.get("per_page")) || 30, p = Number(q.get("page")) || 1; return J(all.slice((p - 1) * n, p * n)); };
const folder = async (f) => { const d = await mkdtemp(join(tmpdir(), "hunt10l-")); try { await f(d); } finally { await rm(d, { recursive: true, force: true }); } };

test("branches: every one of a repository, not only GitHub's first 100, to 1,000", async () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ name: "coder/a-" + i })).concat({ name: "develop" });
  for (const n of [0, 99, 100, 150]) { const r = await branchNames("t", "ana/shop", paged(mk(n))); assert.equal(r.ok, true); assert.equal(r.names.length, n + 1); assert.equal(r.names.at(-1), "develop"); assert.equal(r.more, undefined); }
  const many = await branchNames("t", "ana/shop", paged(mk(1500))); assert.equal(many.names.length, 1000); assert.equal(many.more, true);
  assert.equal((await branchNames("t", "ana/shop", async () => { throw new Error("away"); })).ok, false);
});

test("branches: a repository with over 100 of Coder's own still offers its others, in a chat too", async () => {
  let r = null; const all = [...Array.from({ length: 130 }, (_, i) => ({ name: "coder/a-" + String(i).padStart(3, "0") })), { name: "develop" }, { name: "main" }];
  r = await ghRig({ github: async (path, init) => (/\/branches\?/.test(path) ? paged(all)("https://x.y" + path) : r.g.api(path, init)) });
  try {
    const a = await r.json("github/branches?repo=ana%2Fshop"); assert.deepEqual(a.branches, ["main", "develop"], JSON.stringify(a).slice(0, 300));
    const c = await r.json("projects", { method: "POST", body: { repo: "ana/shop" } }); assert.ok(c.project, JSON.stringify(c));
    const b = await r.json("projects/" + c.project.id + "/branches?all=1"); assert.equal(b.branches.length, 132); assert.ok(b.branches.includes("develop"));
  } finally { r.stop(); }
});

test("a pull request's number, and a branch's name, at their limits", () => {
  for (const [v, n] of [[1, 1], ["#999999999", 999999999], [" 7 ", 7], ["ana/shop#7", 7], ["https://github.com/ana/shop/pull/7/files", 7]]) assert.equal(pullRefOf(v).n, n, String(v));
  for (const v of [0, -1, 1.5, "1000000000", "0", "#", "banana", {}, [], true, "ana/shop#0", "https://gitlab.com/a/b/pull/7"]) assert.ok(pullRefOf(v).error, JSON.stringify(v));
  for (const v of [undefined, null, "", "  "]) assert.equal(pullRefOf(v).none, true);
  assert.equal(branchNameOk("b".repeat(244)).length, 244);
  for (const v of ["b".repeat(245), "", "@", "a..b", "-a", "a/", "a b", "x.lock", null, 7]) assert.equal(branchNameOk(v), "", JSON.stringify(v));
});

test("the words a GitHub tool posts: at GitHub's limits whole, one over cut and said", () => {
  const at = ghWords("pull_request", { title: "t".repeat(256), body: "b".repeat(65_000) }); assert.deepEqual([at.args.title.length, at.args.body.length, at.cut], [256, 65_000, []]);
  const over = ghWords("pull_request", { title: "t".repeat(257), body: "b".repeat(65_001) }); assert.equal(over.args.title.length, 256); assert.equal(over.args.body.length, 65_000); assert.equal(over.cut.length, 2); assert.match(over.cut[0], /the title was cut to 256 characters \(1 left out\)/);
  const one = (n, body = "x") => INPUT_CHECKS.pr_comments({ pr: "7", summary: "", comments: Array.from({ length: n }, () => ({ path: "a.js", line: 1, body })) });
  assert.ok(one(1).args && one(100).args); assert.match(one(101).error, /at most 100 comments/); assert.match(one(0).error, /at least one/);
  assert.ok(one(100, "y".repeat(2000)).args); assert.match(one(100, "y".repeat(2001)).error, /200000 characters/);
});

test("auto-fix and reviews an hour: the last one goes, the next waits, an hour later there is room", async () => {
  const r = await ghRig(), now = Date.now(); let n = 0;
  try {
    const take = (pr, at = now) => takeRoom(r.bucket, "u1", "ana/shop", pr, at);
    for (let i = 0; i < FIXES_PER_HOUR; i++) assert.equal(await take(1), true); assert.equal(await take(1), false);
    for (let i = FIXES_PER_HOUR; i < FIXES_PER_HOUR_ALL; i++) assert.equal(await take(2 + (n++ % 5)), true); assert.equal(await take(9), false);
    for (let i = 0; i < REVIEWS_PER_HOUR; i++) assert.equal(await take(0), true); assert.equal(await take(0), false);
    assert.equal(await take(1, now + 3_600_001), true);
  } finally { r.stop(); }
});

test("a cloud chat's files: the list, a file's lines and size, a download and the zip, each at its most and one over", () => folder(async (d) => {
  for (let i = 0; i < 6; i++) await writeFile(join(d, "f" + i), "x");
  assert.deepEqual([(await listWork(d, { max: 6 })).cut, (await listWork(d, { max: 5 })).cut, (await listWork(d, { max: 5 })).files.length], [false, true, 5]);
  await writeFile(join(d, "l"), "a\n".repeat(LINES_MAX)); assert.equal((await readWork(d, "l")).cut, false);
  await writeFile(join(d, "l"), "a\n".repeat(LINES_MAX + 1)); { const f = await readWork(d, "l"); assert.equal(f.cut, true); assert.equal(f.lines, LINES_MAX + 1); assert.equal(f.text.split("\n").length, LINES_MAX); }
  await writeFile(join(d, "b"), "z".repeat(TEXT_MAX)); assert.equal((await readWork(d, "b")).cut, false);
  await writeFile(join(d, "b"), "z".repeat(TEXT_MAX + 1)); assert.equal((await readWork(d, "b")).cut, true);
  assert.equal((await bytesOf(d, "b", { max: TEXT_MAX + 1 })).ok, true); assert.match((await bytesOf(d, "b", { max: TEXT_MAX })).why, /over 4 MB/);
  assert.equal((await readWork(d, "gone")).ok, false); for (const x of ["", "../x", "/etc/passwd", "a\0", 7, null]) assert.equal((await readWork(d, x)).ok, false);
  const all = 6 + 2 * (LINES_MAX + 1) + TEXT_MAX + 1; assert.equal((await zipWork(d, { max: all })).ok, true); assert.match((await zipWork(d, { max: all - 1 })).why, /too many for one download/);
}));

test("what a chat from scratch made: 100 files are shown, and the rest counted; a repository's commit names 1,000", () => folder(async (root) => {
  const d = join(root, "p"), o = { gitDir: join(root, "g"), root }; await mkdir(d);
  const git = (...a) => execFileSync("git", ["--git-dir=" + o.gitDir, "--work-tree=" + d, "-c", "user.name=a", "-c", "user.email=a@b.c", ...a], { cwd: d });
  for (let i = 0; i < 100; i++) await writeFile(join(d, "f" + i), "x\n"); assert.deepEqual([(await madeWork(d)).files.length, (await madeWork(d)).more], [100, 0]);
  await writeFile(join(d, "g"), "x\n"); assert.deepEqual([(await madeWork(d)).files.length, (await madeWork(d)).more], [100, 1]);
  await mkdir(join(d, "m")); git("init", "-q"); git("commit", "-qm", "0", "--allow-empty");
  for (let i = 101; i < COMMIT_FILES_MAX; i++) await writeFile(join(d, "m", "f" + i), "x\n");
  git("add", "-A"); git("commit", "-qm", "1"); { const c = await commitFiles(d, o); assert.equal(c.files.length, COMMIT_FILES_MAX); assert.equal(c.filesCut, undefined); }
  await writeFile(join(d, "n"), "x"); git("add", "-A"); git("commit", "-q", "--amend", "-m", "1"); { const c = await commitFiles(d, o); assert.equal(c.files.length, COMMIT_FILES_MAX); assert.equal(c.filesCut, true); }
}));
