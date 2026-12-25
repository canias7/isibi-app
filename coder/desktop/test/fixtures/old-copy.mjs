// A CHAT'S COPY OF A GITHUB REPOSITORY, AS THE APP MADE THEM FROM 2026-12-10 TO 2026-12-24. Nothing makes one any more, but they are
// still on people's computers with their work in them, so what looks after them is tested on copies made the same way: a mirror in
// ~/.coder/repos/<owner>__<repo>, a git worktree of its own in ~/.coder/worktrees/<owner>__<repo>/<id>, and its line in the folder list.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

// (Without the machine's own git settings, as the tests that look at the copy: Git for Windows writes other line endings there, and every file looked changed.)
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1" }, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

/** `f`: makeFolders' answer; `file`: its list; `from`: the repository standing for GitHub's. -> { path, trusted, repo } */
export function oldCopy({ f, file, home, from, repo = "ana/shop" }) {
  const name = repo.replace("/", "__"), mirror = path.join(home, ".coder", "repos", name), top = path.join(home, ".coder", "worktrees", name);
  mkdirSync(path.dirname(mirror), { recursive: true }); mkdirSync(top, { recursive: true });
  if (!existsSync(mirror)) git(path.dirname(mirror), "clone", "-q", "--", from, mirror); else git(mirror, "fetch", "-q", "--prune", "origin");
  const at = path.join(top, new Date().toISOString().slice(0, 10) + "-" + randomBytes(4).toString("hex"));
  git(mirror, "worktree", "add", "-q", "--detach", at, "refs/remotes/origin/HEAD");
  const p = realpathSync.native(at), trusted = f.repoTrusted(repo);
  let list = []; try { list = JSON.parse(readFileSync(file, "utf8")); } catch { list = []; }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify([{ path: p, trusted, at: Date.now(), repo, worktree: true }, ...list]));
  return { path: p, trusted, repo };
}
