// EACH GITHUB CHAT ITS OWN WORKTREE (owner, 2026-12-11): the wiring around desktop/folders.js clone (its own tests are in
// desktop/test/chat-worktree-1211.test.mjs).
//   CWP1 a chat's worktree under ~/.coder/worktrees/<owner>__<repo>/<id> is a GitHub chat (chat-kind.mjs and the page alike).
//   (CWP2 and CWP5, the repository card's branch step, left with the card on 2026-12-24: a chat on this computer picks a folder.)
//   CWP3 the app's calls: branches, dropWorktree, claimWorktree, worktreeState, removeWorktree; the sweep at start.
//   CWP4 removing a chat removes its worktree and names what would be lost; local.js notes the chat's worktree.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { clonedRepoOf, chatKind, addProblem } from "../container/chat-kind.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const LOCAL = readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8");

test("CWP1 a chat's own worktree is a GitHub chat; nothing else under .coder counts", () => {
  assert.equal(clonedRepoOf("/Users/ana/.coder/worktrees/ana__shop/2026-12-11-ab12cd34"), "ana/shop");
  assert.equal(clonedRepoOf("C:\\Users\\ana\\.coder\\worktrees\\ana__shop\\2026-12-11-ab12cd34"), "ana/shop");
  assert.equal(clonedRepoOf("/Users/ana/.coder/repos/ana__shop"), "ana/shop");
  for (const p of ["/Users/ana/.coder/worktrees/ana__shop", "/Users/ana/.coder/worktrees/ana__shop/..", "/Users/ana/.coder/repos/ana__shop/sub", "/Users/ana/shop"]) assert.equal(clonedRepoOf(p), "", p);
  assert.equal(chatKind("", "/Users/ana/.coder/worktrees/ana__shop/x1"), "github");
  assert.equal(addProblem("github", "/Users/ana/.coder/worktrees/ana__blog/x2"), "");
  // (The page reads folders the same way.)
  const f = PAGE.slice(PAGE.indexOf("  function copyRepoOf(x) {"), PAGE.indexOf("  const NL_CARET = "));
  const copyRepoOf = new Function(f + "; return copyRepoOf;")();
  assert.equal(copyRepoOf("/Users/ana/.coder/worktrees/ana__shop/x1"), "ana/shop");
  assert.equal(copyRepoOf("/Users/ana/.coder/repos/ana__shop/sub"), "");
  assert.match(PAGE, /const clonedRepoOf = \(x\) => copyRepoOf\(x\);/);
});

test("CWP3 the app's calls and the sweep as it starts", () => {
  for (const ch of ["branches", "dropWorktree", "claimWorktree", "worktreeState", "removeWorktree"]) {
    assert.match(MAIN, new RegExp('ipcMain\\.handle\\("local:' + ch + '", allowed\\('), ch);
    assert.match(PRELOAD, new RegExp(ch + ': \\(.*ipcRenderer\\.invoke\\("local:' + ch + '"'), ch);
  }
  assert.match(MAIN, /fold\(\)\.sweepLoose\(envList\(\)\.paths\(\)\)/);
  assert.match(MAIN, /local:branches", allowed\(\(r, a\) => fold\(\)\.branches\(String\(r \|\| ""\), \{ auth: \(repo\) => loc\(\)\.gitToken\(/);
});

test("CWP4 removing a chat removes its worktree and says what would be lost; local.js notes the chat's worktree", () => {
  const rm = PAGE.slice(PAGE.indexOf("  async function removeChat(id) {"), PAGE.indexOf("  // EACH CHAT ITS OWN MESSAGE BOX"));
  assert.match(rm, /DESKTOP_LOCAL\.worktreeState\(x\.id\)/);
  assert.match(rm, /Changes not committed will be lost: /);
  assert.match(rm, / not on GitHub stay on ' \+ \(st\.inside \? 'their branches' : 'the branch ' \+ wt\.branch\)/);
  assert.match(rm, /if \(ghOwn\) await Promise\.resolve\(\)\.then\(\(\) => DESKTOP_LOCAL\.removeWorktree\(id\)\)/);
  assert.match(LOCAL, /folders\.worktreeInfo\(folder\)/);
  assert.match(LOCAL, /envs\.noteWorktree\(chat, \{ path: own\.path, root: own\.root, branch: "coder\/"/);
});
