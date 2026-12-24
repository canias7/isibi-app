// A GITHUB REPOSITORY FOR A LOCAL CHAT (2026-12-10; owner: "just like we had it, but instead of Cloud, Local"). The new
// local chat's folder menu offers the repositories GitHub lets Coder use; picking one has the desktop app clone it into
// ~/.coder/repos/<owner>__<repo> (or bring its copy up to date, never throwing local changes away), trust it, and the chat
// starts there. Private repositories use this computer's own git sign-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync, statSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
const require = createRequire(import.meta.url);
const { makeFolders, repoName } = require("../desktop/folders.js");

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const FOLDERS = readFileSync(new URL("../desktop/folders.js", import.meta.url), "utf8");
const G = (args, cwd) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "init.defaultBranch=main", ...args], { cwd, stdio: "pipe" }).toString();

test("GL1 repository names: only owner/repo as GitHub allows them", () => {
  assert.equal(repoName("ana/shop"), "ana/shop");
  assert.equal(repoName("Ana-1/my_shop.v2"), "Ana-1/my_shop.v2");
  assert.equal(repoName("ana/shop.git"), "ana/shop");
  for (const bad of ["", "ana", "ana/", "/shop", "../x", "ana/..", "ana/.", "ana/a..b", "-ana/shop", "ana/-x", "ana/.hidden", "ana/shop/x", "ana\\shop", "ana/sh op", "ana/shop;rm", "a_b/shop", "https://github.com/ana/shop", null, 5, "a".repeat(40) + "/x", "ana/" + "x".repeat(101)])
    assert.equal(repoName(bad), "", String(bad));
});

function setup() {
  const home = realpathSync.native(mkdtempSync(path.join(tmpdir(), "coder-gl-")));
  const origin = path.join(home, "origin.git"), work = path.join(home, "work");
  G(["init", "--bare", origin], home); G(["clone", origin, work], home);
  writeFileSync(path.join(work, "a.txt"), "1\n"); G(["add", "."], work); G(["commit", "-m", "one"], work); G(["push", "origin", "HEAD:main"], work);
  const f = makeFolders({ file: path.join(home, "app", "local-folders.json"), home, remote: () => origin });
  return { home, origin, work, f };
}

test("GL2 clone: mirror in ~/.coder/repos/<owner>__<repo>, the chat's own worktree under ~/.coder/worktrees, trusted, on the list; a bad name clones nothing", async () => {
  const { home, f } = setup();
  try {
    const r = await f.clone("ana/shop");
    assert.equal(path.dirname(r.path), path.join(home, ".coder", "worktrees", "ana__shop"));
    assert.ok(existsSync(path.join(home, ".coder", "repos", "ana__shop", ".git")));
    // (Not trusted by being cloned since 2026-12-13: the page asks "Trust this folder?" first. desktop/test/clone-trust-1213.)
    assert.equal(r.trusted, false); assert.equal(r.repo, "ana/shop"); assert.equal(r.branch, "main"); assert.equal(r.worktree, true);
    assert.equal(readFileSync(path.join(r.path, "a.txt"), "utf8"), "1\n");
    assert.equal(f.isTrusted(r.path), false);
    assert.equal(f.trust(r.path), true); assert.equal(f.isTrusted(r.path), true);
    assert.ok(f.recent().some((x) => x.path === r.path));
    const bad = await f.clone("../etc");
    assert.ok(bad.error); assert.equal(existsSync(path.join(home, ".coder", "repos", "..__etc")), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("GL3 already there: the mirror is fetched, never pulled; each pick is a fresh worktree from GitHub's newest", async () => {
  const { home, work, f } = setup();
  try {
    const r = await f.clone("ana/shop");
    writeFileSync(path.join(work, "a.txt"), "2\n"); G(["commit", "-am", "two"], work); G(["push", "origin", "HEAD:main"], work);
    const r2 = await f.clone("ana/shop");
    assert.notEqual(r2.path, r.path); assert.equal(r2.note, undefined);
    assert.equal(readFileSync(path.join(r2.path, "a.txt"), "utf8"), "2\n");
    // The first chat's copy is its own: untouched.
    writeFileSync(path.join(r.path, "a.txt"), "mine\n");
    writeFileSync(path.join(work, "a.txt"), "3\n"); G(["commit", "-am", "three"], work); G(["push", "origin", "HEAD:main"], work);
    const r3 = await f.clone("ana/shop");
    assert.equal(r3.note, undefined);
    assert.equal(readFileSync(path.join(r.path, "a.txt"), "utf8"), "mine\n");
    assert.equal(readFileSync(path.join(r3.path, "a.txt"), "utf8"), "3\n");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("GL4 a folder of that name that isn't a git copy is left alone; a failed clone leaves nothing", async () => {
  const { home, f } = setup();
  try {
    const p = path.join(home, ".coder", "repos", "ana__notes");
    mkdirSync(p, { recursive: true }); writeFileSync(path.join(p, "keep.txt"), "x");
    assert.ok((await f.clone("ana/notes")).error);
    assert.equal(readFileSync(path.join(p, "keep.txt"), "utf8"), "x");
    const g = makeFolders({ file: path.join(home, "app2.json"), home, remote: () => path.join(home, "nothing.git") });
    assert.ok((await g.clone("ana/gone")).error);
    assert.equal(existsSync(path.join(home, ".coder", "repos", "ana__gone")), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("GL5 wiring: local:clone in the app and preload; the page offers it only when the app can clone", () => {
  // (2026-12-10, gh-auto-1210: a pull request's branch may be named too, for @coder.)
  // (2026-12-10, gh-clone-token-1210: with the page's sign-in, so the app asks for a GitHub token for the clone itself.)
  assert.match(MAIN, /ipcMain\.handle\("local:clone", allowed\(\(r, br, a\) => fold\(\)\.clone\(String\(r \|\| ""\), String\(br \|\| ""\), \{ auth: /);
  assert.match(PRELOAD, /clone: \(repo, branch, a\) => ipcRenderer\.invoke\("local:clone", String\(repo \|\| ""\), String\(branch \|\| ""\), \{ token: /);
  // (2026-12-10, option E: the repositories as rows in the middle of the new chat, then the folder and No folder; no switch.)
  // (Since 2026-12-24 a new chat on this computer offers no repositories: they are Cloud's, runs-on-1224.)
  assert.doesNotMatch(PAGE, /data-clone=/);
  assert.doesNotMatch(PAGE, /data-nl-side/);
  assert.match(FOLDERS, /GIT_TERMINAL_PROMPT: "0"/);
  // (+ Repository removed, owner 2026-12-11: one chat, one repository, one branch.)
  assert.doesNotMatch(PAGE, /NL_EXTRA_MAX|nlAttachExtra|id="cdNlAddRepo"/);
  assert.match(FOLDERS, /"https:\/\/github\.com\/" \+ repo \+ "\.git"/);
});

// (GL6, picking a repository on this computer's new-chat screen, left on 2026-12-24.)
