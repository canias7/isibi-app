// The context panel's memory row reads "Memory files", not "Memory / CLAUDE.md" (the owner, 2026-11-30).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("CTX1 the context panel says Memory files", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /\['Memory files', 'Memory files'\]/);
  assert.doesNotMatch(js, /Memory \/ CLAUDE\.md/);
});
