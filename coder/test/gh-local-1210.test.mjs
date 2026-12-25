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

// (GL2 to GL6, cloning a repository on this computer, left on 2026-12-24: clones and their GitHub sign-in are the cloud chats'.)
