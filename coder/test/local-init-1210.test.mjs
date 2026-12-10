// 2026-12-10: a local chat's later messages are not cold starts, even in a folder without .git (Windows: 32 s "Initialized
// session" on the second message). Cloud machines keep the .git check.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { coldStart } from "../container/server.mjs";

test("local chat: only the runner's first message is cold", () => {
  assert.equal(coldStart({ firstSeen: true, local: true, hasGit: false }), true);
  assert.equal(coldStart({ firstSeen: false, local: true, hasGit: false }), false);
  assert.equal(coldStart({ firstSeen: false, local: true, hasGit: true }), false);
});
test("cloud machine: no project on disk is still cold; Gloopy never", () => {
  assert.equal(coldStart({ firstSeen: false, local: false, hasGit: false }), true);
  assert.equal(coldStart({ firstSeen: false, local: false, hasGit: true }), false);
  assert.equal(coldStart({ gloopy: true, firstSeen: true }), false);
});
test("the turn uses coldStart with LOCAL", () => {
  const src = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(src, /t\.cold = coldStart\(\{ gloopy, firstSeen, local: !!LOCAL/);
});
