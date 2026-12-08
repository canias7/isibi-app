// A FILE RULE WHOSE PATH ISN'T A VALID PATTERN (owner, 2026-12-08: match Claude Code). Claude Code's changelog: "Fixed one
// file permission rule with an uncompilable pattern (e.g. an unclosed `[`) ... such a deny rule now guards the literal path
// it spells". Before, Coder made `Edit(/src/[a.js)` a test nothing passed, so it blocked nothing.
import { test } from "node:test";
import assert from "node:assert/strict";

const F = await import("../container/coder-filerules.mjs");
const P = await import("../container/coder-perms.mjs");
const ctx = { root: "/w/proj", cwd: "/w/proj", home: "/h" };
const hit = (rule, path, kind = "deny", tool = "Edit") => F.fileRuleHit([rule], tool, path, kind, ctx);

test("a deny rule with an unclosed [ guards the literal path it spells", () => {
  assert.equal(hit("Edit(/src/[a.js)", "/w/proj/src/[a.js"), "Edit(/src/[a.js)");
  assert.equal(hit("Edit([x)", "/w/proj/deep/[x"), "Edit([x)");
  assert.equal(hit("Read(/[s/**)", "/w/proj/[s/k", "deny", "Read"), "Read(/[s/**)");
  // Only that path: not one the bracket would have matched.
  assert.equal(hit("Edit(/src/[a.js)", "/w/proj/src/a.js"), "");
  assert.equal(hit("Edit(/src/[a.js)", "/w/proj/src/b.js"), "");
});

test("an ask rule spelled so asks for that path too; an allow rule approves nothing", () => {
  assert.equal(hit("Edit(/src/[a.js)", "/w/proj/src/[a.js", "ask"), "Edit(/src/[a.js)");
  assert.equal(hit("Edit(/src/[a.js)", "/w/proj/src/[a.js", "allow"), "");
});

test("Edit and Write are refused on the literal path", () => {
  for (const tool of ["edit", "write"]) {
    const d = P.fileToolDecision(tool, "/w/proj/src/[a.js", { rules: { deny: ["Edit(/src/[a.js)"] }, root: "/w/proj", cwd: "/w/proj", home: "/h" });
    assert.equal(d.verdict, "deny", tool);
  }
});

test("valid and escaped bracket patterns are unchanged", () => {
  assert.equal(hit("Edit(/src/[ab].js)", "/w/proj/src/a.js"), "Edit(/src/[ab].js)");
  assert.equal(hit("Edit(/src/[ab].js)", "/w/proj/src/[ab].js"), "");
  assert.equal(hit("Edit(/src/\\[a.js)", "/w/proj/src/[a.js"), "Edit(/src/\\[a.js)");
});
