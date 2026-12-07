// The sandbox's bare-repository rules (2026-12-07; Claude Code's sandboxing.md "Protected paths" and
// "When the sandbox deletes HEAD, objects, or refs").
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { bareRepoPaths, bareRepoSnapshot, bareRepoCleanup, seatbeltProfile, seatbeltProfileStrict, bwrapPlan, fullConfig } from "../container/coder-local-sandbox.mjs";

const fresh = () => realpathSync(mkdtempSync(join(tmpdir(), "barerepo-")));
const cfg = () => fullConfig({ enabled: true });

test("macOS profiles deny top-level HEAD, objects and refs", () => {
  const f = fresh();
  for (const prof of [seatbeltProfile(cfg(), { folder: f, home: "/h", tmp: "/t" }), seatbeltProfileStrict(cfg(), { folder: f, home: "/h", tmp: "/t" })])
    for (const n of ["HEAD", "objects", "refs"]) assert.ok(prof.includes('(subpath "' + join(f, n) + '")'), n);
});

test("config: a file always, a folder only beside HEAD; hooks only beside HEAD", () => {
  const f = fresh();
  mkdirSync(join(f, "config"));
  assert.ok(!bareRepoPaths(f).includes(join(f, "config")));
  writeFileSync(join(f, "HEAD"), "ref: refs/heads/main\n");
  assert.ok(bareRepoPaths(f).includes(join(f, "config")));
  assert.ok(bareRepoPaths(f).includes(join(f, "hooks")));
  const g = fresh(); writeFileSync(join(g, "config"), "x");
  assert.ok(bareRepoPaths(g).includes(join(g, "config")));
  assert.ok(!bareRepoPaths(g).includes(join(g, "hooks")));
});

test("Linux holds existing entries read-only and makes no placeholder for missing ones", () => {
  const f = fresh(); writeFileSync(join(f, "HEAD"), "x");
  const plan = bwrapPlan(cfg(), { folder: f, home: "/nonexistent-h", tmp: "/tmp" });
  assert.ok(plan.args.join(" ").includes("--ro-bind " + join(f, "HEAD") + " " + join(f, "HEAD")));
  assert.ok(!plan.held.some((h) => /\/(objects|refs)$/.test(h.dest)));
});

test("cleanup deletes a new HEAD but keeps a pre-existing one", () => {
  const a = fresh(); const snapA = bareRepoSnapshot(a);
  writeFileSync(join(a, "HEAD"), "x");
  assert.deepEqual(bareRepoCleanup(a, snapA).map((d) => d.action), ["deleted"]);
  assert.ok(!existsSync(join(a, "HEAD")));
  const b = fresh(); writeFileSync(join(b, "HEAD"), "x"); const snapB = bareRepoSnapshot(b);
  assert.deepEqual(bareRepoCleanup(b, snapB), []);
  assert.ok(existsSync(join(b, "HEAD")));
});

test("cleanup: new folders deleted when empty, kept with contents; renamed to quarantine beside an old HEAD", () => {
  const a = fresh(); const s = bareRepoSnapshot(a);
  mkdirSync(join(a, "objects")); mkdirSync(join(a, "refs")); writeFileSync(join(a, "refs", "keep"), "1");
  bareRepoCleanup(a, s);
  assert.ok(!existsSync(join(a, "objects"))); assert.ok(existsSync(join(a, "refs", "keep")));
  const b = fresh(); writeFileSync(join(b, "HEAD"), "x"); const sb = bareRepoSnapshot(b);
  mkdirSync(join(b, "objects")); writeFileSync(join(b, "objects", "o"), "1");
  const d = bareRepoCleanup(b, sb);
  assert.equal(d[0].action, "renamed"); assert.match(d[0].to, /^objects\.coder-sandbox-quarantine-[0-9a-f]{12}$/);
  assert.ok(existsSync(join(b, d[0].to, "o"))); assert.ok(!existsSync(join(b, "objects")));
});

test("a real repository (with .git) is untouched", () => {
  const f = fresh();
  execFileSync("git", ["init", "-q", f]);
  const s = bareRepoSnapshot(f);
  assert.deepEqual(bareRepoCleanup(f, s), []);
  assert.ok(existsSync(join(f, ".git", "HEAD")));
  assert.deepEqual(readdirSync(f), [".git"]);
  assert.deepEqual(bareRepoPaths(f, { existingOnly: true }), []);
});
