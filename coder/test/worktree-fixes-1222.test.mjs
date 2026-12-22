// THE WORKTREE FINDINGS OF 2026-12-22 FIXED (docs/tool-by-tool.md, section 18: GH17, GH18, GH19, GH24, GH26, GH27, GH28): the parts
// that can be tried anywhere, Windows' spellings among them. The whole way through (the real runner, a scripted model) is
// github-ai-scenarios.mjs wt-*, on Linux in github-limits-1222.test.mjs and on the Mac and Windows buttons (suite github-dry).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync, rmSync, symlinkSync, chmodSync, renameSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { IDENTITY_CHECK, boundHereScript, reenterCheckScript, sessionIsolationCheck, worktreeCommandCheck, protectedCheckouts, worktreeRootOf, samePlace, placeIn, worktreeBindStore, exitScript, exitFactsScript, exitState, goneExitScript, markOf, jobInWorktree } from "../container/coder-worktree.mjs";
import { worktreeHookPath, hookWorktreePath } from "../container/coder-hookevents.mjs";
import { agentWorktreeFinishScript } from "../container/coder-agents.mjs";
import { winFolderInUse, worktreeSettingsWith } from "../container/server.mjs";
import { userTurnSettings } from "../container/coder-local.mjs";

const POSIX = process.platform === "win32" ? "needs a Mac or Linux shell; the Windows button runs the whole way through" : false;
const made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), "wtfix-"))); made.push(d); return d; };
const ENV = { ...process.env, GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@b.c", GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@b.c" };
const git = (cwd, ...a) => { const r = spawnSync("git", a, { cwd, encoding: "utf8", env: ENV }); if (r.status !== 0) throw new Error(a.join(" ") + ": " + r.stderr); return r.stdout.trim(); };
const sh = (cwd, script, env = ENV) => markOf(spawnSync("/bin/sh", ["-c", script], { cwd, encoding: "utf8", env }).stdout);
function repo() {
  const d = join(tmp(), "app"); mkdirSync(d);
  git(d, "init", "-q", "-b", "main"); writeFileSync(join(d, "a.txt"), "a\n"); git(d, "add", "-A"); git(d, "commit", "-qm", "first");
  const wt = join(d, ".coder", "worktrees", "w1"); git(d, "worktree", "add", "-q", wt, "-b", "worktree-w1");
  return { d, wt };
}
const none = () => "";

test("WF26a on Windows a worktree chat is kept out of the main checkout, in every spelling of its path", () => {
  for (const [wt, main] of [["D:/a/proj/.coder/worktrees/x", "D:/a/proj"], ["/d/a/proj/.coder/worktrees/x", "D:/a/proj"], ["C:/made/x", "D:/a/proj"]]) {
    const iso = { wt, mains: [main], real: none, home: "D:\\a" };
    for (const p of ["D:\\a\\proj\\README.md", "D:/a/proj/README.md", "d:\\A\\Proj\\readme.md", "/d/a/proj/README.md", "/D/a/proj/README.md", "/cygdrive/d/a/proj/README.md", "\\\\?\\D:\\a\\proj\\README.md", "~\\proj\\README.md", "D:\\a\\proj\\.coder\\worktrees\\x\\..\\y\\f"]) {
      const no = sessionIsolationCheck("write", { file_path: p }, iso);
      assert.match(String(no), /isolated in the worktree/, wt + " " + p);
      assert.match(no, /main checkout D:\\a\\proj\. Refusing/, "named as Windows names it");
    }
    for (const c of ["git -C D:/a/proj commit -m x", "git -C 'D:\\a\\proj' commit -m x", "git -C /d/a/proj status", "git --git-dir=D:/a/proj/.git log", "GIT_DIR=/d/a/proj/.git git log", "cd 'D:\\a\\proj' && git commit -m x", "cd /d/a/proj && ls", "(cd D:/a/proj; git commit -m x)"]) assert.match(String(sessionIsolationCheck("bash", { command: c }, iso)), /isolated in the worktree/, wt + " " + c);
    for (const c of ["Set-Location D:\\a\\proj; git commit", "cd 'D:/a/proj'", "set-location -LiteralPath \"D:\\a\\proj\""]) assert.match(String(sessionIsolationCheck("bash", { command: c }, { ...iso, ps: true })), /isolated in the worktree/, c);
    const inside = wt.replace(/^\/d\//, "D:/");
    for (const p of [inside + "/README.md", inside.replace(/\//g, "\\") + "\\src\\a.js", "D:\\elsewhere\\f", "README.md", "src\\a.js"]) assert.equal(sessionIsolationCheck("write", { file_path: p }, iso), null, wt + " " + p);
    for (const c of ["git status", "git -C src log", "cd src && git add -A", "git -C '" + inside.replace(/\//g, "\\") + "' status"]) assert.equal(sessionIsolationCheck("bash", { command: c }, iso), null, c);
  }
  // A helper in a worktree of its own: the same check.
  const top = "D:\\a\\proj", h = { wt: "D:/a/proj/.coder/worktrees/agent-1", mains: protectedCheckouts(top), real: none };
  assert.match(worktreeCommandCheck("git -C D:/a/proj commit -m x", h), /subagent is isolated/);
  assert.equal(worktreeCommandCheck("git commit -m x", h), null);
});

test("WF26b a short path, the person's own home and a linked name of the main checkout are followed too", { skip: POSIX }, () => {
  const { d, wt } = repo(), link = join(tmp(), "link"); symlinkSync(d, link);
  const iso = { wt, mains: [d], home: join(d, "..") };
  assert.match(sessionIsolationCheck("write", { file_path: "../../../a.txt" }, { ...iso, cwd: wt }), /main checkout/);
  assert.match(sessionIsolationCheck("write", { file_path: "~/app/a.txt" }, iso), /main checkout/);
  assert.match(sessionIsolationCheck("write", { file_path: join(link, "a.txt") }, iso), /main checkout/);
  assert.match(sessionIsolationCheck("write", { file_path: join(link, "new", "b.txt") }, iso), /main checkout/);
  assert.match(sessionIsolationCheck("bash", { command: "cd ~/app && git commit -m x" }, iso), /main checkout|shared checkout/);
  assert.match(sessionIsolationCheck("bash", { command: "git -C " + link + " commit -m x" }, iso), /main checkout/);
  assert.equal(sessionIsolationCheck("write", { file_path: join(link, ".coder/worktrees/w1/a.txt") }, iso), null, "the worktree itself by the link");
  assert.equal(sessionIsolationCheck("write", { file_path: "a.txt" }, { ...iso, cwd: join(wt, "src") }), null);
});

test("WF17 a GitHub chat's own copy: its main checkout is the shared copy, not the home folder; the innermost worktree is found", () => {
  assert.deepEqual(protectedCheckouts("/home/ana/.coder/worktrees/ana__shop/2026-ab"), ["/home/ana/.coder/worktrees/ana__shop/2026-ab", "/home/ana/.coder/repos/ana__shop"]);
  assert.deepEqual(protectedCheckouts("/x/app/.coder/worktrees/c1"), ["/x/app/.coder/worktrees/c1", "/x/app"]);
  assert.deepEqual(protectedCheckouts("D:\\x\\app\\.coder\\worktrees\\c1"), ["D:\\x\\app\\.coder\\worktrees\\c1", "D:\\x\\app"]);
  assert.deepEqual(worktreeRootOf("/home/ana/.coder/worktrees/ana__shop/2026-ab/.coder/worktrees/side/src"), { wt: "/home/ana/.coder/worktrees/ana__shop/2026-ab/.coder/worktrees/side", main: "/home/ana/.coder/worktrees/ana__shop/2026-ab" });
  assert.deepEqual(worktreeRootOf("D:\\x\\app\\.coder\\worktrees\\c1\\src"), { wt: "D:/x/app/.coder/worktrees/c1", main: "D:/x/app" });
});

test("WF18a the record of a chat's worktree keeps its main checkouts, and knows a folder in any spelling", () => {
  const f = join(tmp(), "b.json"), b = worktreeBindStore(f);
  b.put("c1", { wt: "/d/out", made: false, base: "", orig: "/d/a/proj", mains: ["D:/a/proj"], hook: true });
  assert.deepEqual((({ at, ...r }) => r)(b.get("c1")), { wt: "/d/out", made: false, base: "", orig: "/d/a/proj", mains: ["D:/a/proj"], hook: true });
  assert.deepEqual(b.others("c2", "D:\\out"), ["c1"]);
  assert.ok(samePlace("D:/a", "/d/A/") && !samePlace("/d/a", "/d/A") && placeIn("D:\\a\\b", "/d/a") && !placeIn("/x/ab", "/x/a") && !samePlace("", ""));
  assert.ok(jobInWorktree({ cwd: "D:\\a\\wt\\src" }, "D:/a/wt") && jobInWorktree({ command: "cd 'D:\\a\\wt' && x" }, "D:/a/wt") && !jobInWorktree({ cwd: "D:\\a\\wt2" }, "D:/a/wt"));
});

test("WF18b the folder deleted by hand: a branch with commits stays, one without goes; discard takes it", { skip: POSIX }, () => {
  const go = (commit, discard) => { const { d, wt } = repo(); if (commit) { writeFileSync(join(wt, "b"), "b"); git(wt, "add", "-A"); git(wt, "commit", "-qm", "own"); } rmSync(wt, { recursive: true }); const m = sh(d, goneExitScript({ wt, main: d, base: "main", remove: true, discard })); assert.equal(m.kind, "LEFT"); assert.doesNotMatch(git(d, "worktree", "list"), /w1/); return [m.rest.split("|").slice(1).join("|"), /worktree-w1/.test(git(d, "branch"))]; };
  assert.deepEqual(go(false, false), ["0|1|worktree-w1", false]);
  assert.deepEqual(go(true, false), ["1|0|worktree-w1", true]);
  assert.deepEqual(go(true, true), ["1|1|worktree-w1", false]);
});

test("WF19 the owner's own worktree settings reach the chat, the project's over them", () => {
  const own = userTurnSettings({ worktree: { baseRef: "head", symlinkDirectories: ["node_modules"], sparsePaths: ["src"] }, model: "x" });
  assert.deepEqual(own, { worktree: { baseRef: "head", symlinkDirectories: ["node_modules"], sparsePaths: ["src"] } });
  assert.deepEqual(worktreeSettingsWith(own, null), { baseRef: "head", symlinkDirectories: ["node_modules"], sparsePaths: ["src"] });
  assert.deepEqual(worktreeSettingsWith(own, { baseRef: "fresh", symlinkDirectories: [], sparsePaths: ["docs"] }), { baseRef: "fresh", symlinkDirectories: ["node_modules"], sparsePaths: ["src", "docs"] });
  assert.equal(worktreeSettingsWith({}, null), null);
});

test("WF27 a WorktreeCreate hook's path on Windows, in each spelling", () => {
  const at = (p, cwd = "D:\\a\\proj") => worktreeHookPath([{ code: 0, stdout: p + "\r\n" }], cwd);
  for (const p of ["D:\\made\\hk", "D:/made/hk", "/d/made/hk", "..\\..\\made\\hk", "../../made/hk"]) assert.deepEqual(at(p), { path: "/d/made/hk" }, p);
  assert.match(at("D:\\made\\..\\hk").error, /segment/);
  assert.match(at("\\\\server\\share\\hk").error, /network path/);
  assert.match(at("//server/share/hk").error, /network path/);
  assert.deepEqual(at("/made/hk", "/x/proj"), { path: "/made/hk" });
  assert.deepEqual(at("made\\hk", "/x/proj"), { path: "/x/proj/made\\hk" }, "a Mac's or Linux's name may hold a backslash");
  assert.equal(hookWorktreePath("/d/made/hk", "D:\\a\\proj"), "D:\\made\\hk");
  assert.equal(hookWorktreePath("/d/made/hk", "/x"), "/d/made/hk");
});

test("WF28a a folder Windows won't rename is in use, and nothing is left renamed", async () => {
  const d = tmp(), wt = join(d, "wt"); mkdirSync(wt); writeFileSync(join(wt, "f"), "x");
  const wait = async () => {}, busy = () => { throw Object.assign(new Error("x"), { code: "EPERM" }); };
  assert.equal(await winFolderInUse(wt, { wait }), false);
  assert.equal(readFileSync(join(wt, "f"), "utf8"), "x");
  assert.equal(await winFolderInUse(wt, { wait, rename: busy }), true);
  let n = 0; assert.equal(await winFolderInUse(wt, { wait, rename: (a, b) => { if (++n < 3) busy(); renameSync(a, b); } }), false, "a scanner's moment is waited out");
  n = 0; assert.equal(await winFolderInUse(wt, { wait, rename: (a, b) => { if (++n > 1 && n < 9) busy(); renameSync(a, b); } }), false);
  assert.ok(existsSync(join(wt, "f")), "its name given back though it took a few tries");
  assert.equal(await winFolderInUse(join(d, "none"), { wait }), false);
});

test("WF28b a removal git refuses leaves the worktree whole and the commands in it; one that stops half way is finished, or said", { skip: POSIX }, () => {
  const a = repo(); git(a.d, "worktree", "lock", a.wt);
  const r = spawnSync("/bin/sh", ["-c", exitScript({ top: a.wt, main: a.d, branch: "worktree-w1", remove: true }).replace(/\|\| exit "\$__cwc"$/, "") + "; pwd"], { cwd: a.wt, encoding: "utf8", env: ENV });
  assert.match(r.stdout, /ERR git could not remove the worktree: .*lock/);
  assert.equal(r.stdout.trim().split("\n").pop(), a.wt, "still there");
  assert.ok(existsSync(join(a.wt, "a.txt")) && /worktree-w1/.test(git(a.d, "branch")));
  // (A git that forgets the worktree and leaves its folder, as Windows' does while a program holds it.)
  const half = (rmWorks) => {
    const b = repo(), bin = tmp(), real = spawnSync("/bin/sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
    writeFileSync(join(bin, "git"), "#!/bin/sh\nif [ \"$1 $2\" = 'worktree remove' ]; then rm=/bin/rm; $rm -rf '" + b.d + "/.git/worktrees/w1'; echo 'Permission denied' >&2; exit 255; fi\nexec " + real + " \"$@\"\n"); chmodSync(join(bin, "git"), 0o755);
    if (!rmWorks) { writeFileSync(join(bin, "rm"), "#!/bin/sh\nexit 1\n"); chmodSync(join(bin, "rm"), 0o755); }
    const m = sh(b.wt, exitScript({ top: b.wt, main: b.d, branch: "worktree-w1", remove: true }), { ...ENV, PATH: bin + delimiter + ENV.PATH });
    return [m.kind, m.rest === b.d, existsSync(b.wt)];
  };
  assert.deepEqual(half(true), ["OK", true, false]);
  assert.deepEqual(half(false), ["PART", true, true]);
});

test("WFrisk commits on the worktree's own branch count when another branch is checked out there; a helper's worktree git can't read is kept", { skip: POSIX }, () => {
  const { d, wt } = repo();
  writeFileSync(join(wt, "b"), "b"); git(wt, "add", "-A"); git(wt, "commit", "-qm", "own"); git(wt, "switch", "-q", "-c", "other", "main");
  for (const base of ["main", ""]) { const st = exitState(sh(wt, exitFactsScript({ base })).rest); assert.equal(st.commits, 1); assert.equal(st.own, "worktree-w1"); }
  const h = repo(); writeFileSync(join(h.wt, "work.txt"), "w");
  const idx = git(h.wt, "rev-parse", "--path-format=absolute", "--git-path", "index"); writeFileSync(idx, "broken");
  assert.equal(sh(h.d, agentWorktreeFinishScript({ path: h.wt, branch: "worktree-w1" })).kind, "KEPT");
  assert.ok(existsSync(join(h.wt, "work.txt")));
});

test("WFmac the identity check's case patterns open with \"(\", as it runs inside $( ), which a Mac's bash 3.2 can't read otherwise", { skip: POSIX }, () => {
  for (const m of IDENTITY_CHECK.matchAll(/(?:\bin|;;) ([^\s;]+)/g)) if (m[1] !== "esac") assert.ok(m[1].startsWith("("), m[1]);
  const { d, wt } = repo();
  assert.deepEqual(sh(d, boundHereScript({ wt, main: d })), { kind: "HERE", rest: wt + "|worktree-w1|" + d });
  assert.equal(sh(d, boundHereScript({ wt: wt + "x", main: d })).kind, "GONE");
  assert.equal(sh(wt, reenterCheckScript()).kind, "FINE");
  writeFileSync(join(wt, ".git"), "gitdir: " + d + "/.git\n");
  assert.equal(sh(wt, reenterCheckScript()).kind, "REFUSED");
  assert.equal(sh(d, boundHereScript({ wt, main: d })).kind, "REFUSED");
});
