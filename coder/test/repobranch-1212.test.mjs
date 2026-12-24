// (The pick itself left the new-chat screen for a chat on this computer on 2026-12-24; Cloud has its own, runs-on-1224. What
// stays here is the desktop copy and the send that made such chats.)
// THE NEW-CHAT REPOSITORY AND BRANCH PICK (owner, 2026-12-12): a repository click clones nothing and makes no chat; the same
// card shows its branches (default first, a search, back); a branch click closes the card and shows "owner/repo · branch";
// only sending clones that branch ("Cloning owner/repo…" as the first step) and makes the chat; the footer shows repo · branch.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

test("RB1 source: a branch pick only remembers; the send clones the picked branch", () => {
  assert.match(fn("nlSend"), /DESKTOP_LOCAL\.clone\(gh\.repo, gh\.branch && gh\.branch !== gh\.def \? gh\.branch : ''/);
  assert.ok(JS.includes("<span class=\"cd-sf-sh\">Cloning ' + esc(S.nlPending.cloning) + '</span> '"));
});

test("RB2 desktop: the branch handed to clone is the one the chat's copy starts from", async () => {
  const { makeFolders } = require("../desktop/folders.js");
  const made = [], tmp = (n) => { const d = realpathSync.native(mkdtempSync(join(tmpdir(), "rb-" + n + "-"))); made.push(d); return d; };
  const ENV = { ...process.env, GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@x.y", GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@x.y", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" };
  const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
  try {
    const bare = tmp("bare"), seed = tmp("seed"), home = tmp("home");
    git(bare, "init", "-q", "--bare", "-b", "main");
    git(seed, "init", "-q", "-b", "main"); writeFileSync(join(seed, "a.txt"), "main\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "m"); git(seed, "push", "-q", bare, "main");
    git(seed, "switch", "-q", "-c", "dev"); writeFileSync(join(seed, "a.txt"), "dev\n"); git(seed, "commit", "-qam", "d"); git(seed, "push", "-q", bare, "dev");
    const run = (args, cwd, extra) => new Promise((res, rej) => { try { res(execFileSync("git", args, { cwd, env: { ...ENV, ...(extra || {}) }, stdio: ["ignore", "pipe", "pipe"] }).toString()); } catch (e) { rej(e); } });
    const f = makeFolders({ file: join(home, "app", "f.json"), home, git: run, remote: () => bare });
    const b = await f.branches("ana/shop");
    assert.deepEqual(b.branches, ["main", "dev"]); assert.equal(b.defaultBranch, "main");
    const r = await f.clone("ana/shop", "dev");
    assert.equal(r.branch, "dev"); assert.equal(readFileSync(join(r.path, "a.txt"), "utf8"), "dev\n");
    const d = await f.clone("ana/shop", "");
    assert.equal(d.branch, "main"); assert.equal(readFileSync(join(d.path, "a.txt"), "utf8"), "main\n");
  } finally { for (const d of made) rmSync(d, { recursive: true, force: true }); }
});

test("RB4 the chat is made with the cloned worktree and kind github", () => {
  assert.match(JS, /kind: L\.pickRepo \? 'github' : 'folder'/);
  assert.match(fn("nlSend"), /S\.local\.pick = f\.path; S\.local\.pickRepo = gh\.repo; S\.local\.pickBranch = f\.branch \|\| gh\.branch;/);
});
