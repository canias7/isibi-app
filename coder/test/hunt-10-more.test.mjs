// Bug hunt, area 10: branch names by git's own rules, a renamed repository, a review that could not start, undoing a merge, long commit titles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as B from "../container/coder-branch.mjs";
import * as SV from "../container/server.mjs";
import { ghCommands, commitWords } from "../container/coder-prref.mjs";
import { INPUT_CHECKS } from "../container/coder-inputs.mjs";
import { prBranches } from "../container/coder-servercall.mjs";
import { gitActionOf } from "../container/coder-commitscan.mjs";
import { reviewScript } from "../container/coder-agent.mjs";
import { branchNameOk } from "../src/coder-github.mjs";
import { finalText } from "../src/coder-mentions.mjs";
import { ONCE_PREFIX, reviewsAgain } from "../src/coder-ghcloud.mjs";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { handleGit, gitAccess } from "../src/coder-git.mjs";
import { saveConnection } from "../src/coder-github.mjs";

const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", ...a], { cwd, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
async function chat(names = []) {
  const top = await mkdtemp(join(tmpdir(), "hunt10m-")), seed = join(top, "seed"), hub = join(top, "hub"), bare = join(hub, "ana", "shop.git");
  await mkdir(seed); await mkdir(join(hub, "ana"), { recursive: true });
  git(seed, "init", "-q", "-b", "main"); await writeFile(join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  for (const n of names) git(seed, "branch", n);
  git(top, "clone", "-q", "--bare", seed, bare);
  const root = join(top, "w"), id = "shop-h10", dir = join(root, id), at = { dir, repo: "ana/shop", branch: "coder/" + id, token: "", remote: hub + "/", gitRoot: join(top, "g"), root, netWaits: [] };
  await mkdir(root);
  return { top, bare, dir, at, o: { gitDir: join(top, "g", id), remote: hub + "/", root }, end: () => rm(top, { recursive: true, force: true }) };
}
const ODD = ["fix#12", "ana@home", "c++", "feat/a=b,c", "café/naïve", "a;echo${IFS}hi", "it's", "x&y", "$(id)", "(draft)", "50%", "b".repeat(244)];

test("branch names: one check, git's own rules", () => {
  const ask = (n) => { try { execFileSync("git", ["check-ref-format", "--branch", n], { stdio: "ignore" }); return true; } catch { return false; } };
  for (const n of [...ODD, "main", "a.b", "HEAD", "a..b", "-a", "a/", "/a", "a//b", "a b", "a~1", "a^", "a:b", "a?", "a*", "a[b", "a\\b", "a.lock", "a.lock/b", ".a", "a/.b", "a.", "a@{b", "a\tb", "a\u007fb", "x@y"]) assert.equal(!!B.branchNameOk(n), ask(n), JSON.stringify(n));
  for (const n of ["@", "b".repeat(245), "", null, 7, "a\ud800"]) assert.equal(B.branchNameOk(n), "", String(n));
  assert.equal(branchNameOk, B.branchNameOk, "the server's is the same one");
});

test("branch names: every place takes the same names, and none runs as a command", { skip: process.platform === "win32" }, async () => {
  const c = await chat();
  try {
    git(c.top, "init", "-q", "-b", "main", "p"); const p = join(c.top, "p"); git(p, "commit", "-qm", "0", "--allow-empty");
    for (const n of ODD) {
      assert.equal(SV.extraRepos({ extra: [{ repo: "a/b", base: n, branch: n }] }).length, 1, n);
      assert.ok(INPUT_CHECKS.pull({ branch: n }).args, n); assert.ok(INPUT_CHECKS.pull_request({ title: "t", body: "b", base: n, branch: n }).args, n);
      assert.deepEqual(prBranches({ base: n, head: n }), { base: n, head: n });
      assert.match(SV.gitNote({ repo: "a/b", base: n, branch: n }), /GIT: the repo's main branch is /);
      const words = execFileSync("bash", ["-c", "printf '%s\\n' " + B.branchWord(n)]).toString(); assert.equal(words, n + "\n");
      assert.equal(execFileSync("bash", ["-c", "git() { printf '%s\\n' \"$@\"; }; " + ghCommands("pull", { branch: n })[1]]).toString(), "pull\norigin\n" + n + "\n");
      git(p, "branch", "-f", n); await writeFile(join(p, "new.txt"), "x\n"); assert.match(execFileSync("bash", ["-c", reviewScript(n)], { cwd: p }).toString(), /new files/);
    }
    for (const n of ["a..b", "-a", "a b", "b".repeat(245)]) { assert.equal(SV.extraRepos({ extra: [{ repo: "a/b", base: "main", branch: n }] }).length, 0, n); assert.ok(INPUT_CHECKS.pull({ branch: n }).error, n); assert.deepEqual(prBranches({ base: n }), {}); }
    assert.equal(gitActionOf("git push origin fix#12").ref, "fix#12"); assert.equal(gitActionOf('git push origin "$BRANCH"').ref, "HEAD", "a word the shell fills in is not a name");
  } finally { await c.end(); }
});

test("branch names: a cloud chat starts from one, saves to its own and compares with it", async () => {
  for (const base of ["fix#12", "a;echo${IFS}hi", "b".repeat(200)]) {
    const c = await chat([base]);
    try {
      const p = await SV.prepareRepo({ ...c.at, base }); assert.equal(p.ok, true, p.why);
      await writeFile(join(c.dir, "b.txt"), "x\n"); assert.equal((await SV.pushRepo({ ...c.at, message: "x" })).ok, true);
      assert.deepEqual((await SV.localChanges({ dir: c.dir, repo: "ana/shop", against: base, ...c.o, gitRoot: c.at.gitRoot })).files.map((f) => f.path), ["b.txt"]);
      assert.match((await SV.localPatch({ dir: c.dir, base, gitRoot: c.at.gitRoot, root: c.at.root, remote: c.at.remote })).patch, /b\.txt/);
    } finally { await c.end(); }
  }
});

test("branch names: in the pickers, and a chat can start from one; its address on GitHub is whole", async () => {
  const names = ["fix#12", "a+b", "ana@home", "b".repeat(150), "main"];
  let r = null;
  r = await ghRig({ github: async (path, init) => (/\/branches\?/.test(path) ? new Response(JSON.stringify(/page=1$/.test(path) ? names.map((name) => ({ name })) : [])) : r.g.api(path, init)) });
  try {
    for (const n of names.slice(0, 4)) r.g.git("push", "-q", r.g.bare, "main:refs/heads/" + n);
    assert.deepEqual((await r.json("github/branches?repo=ana%2Fshop")).branches.sort(), [...names].sort());
    const c = await r.json("projects", { method: "POST", body: { repo: REPO, base: "fix#12" } }); assert.equal(c.project && c.project.base, "fix#12", JSON.stringify(c));
    const at = "projects/" + c.project.id; assert.ok((await r.json(at + "/branches")).branches.includes("ana@home"));
    const b = await r.json(at + "/base", { method: "POST", body: { base: names[3] } }); assert.equal(b.project && b.project.base, names[3], JSON.stringify(b));
  } finally { r.stop(); }
  const t = finalText({ login: "ana", repo: REPO }, { branch: "fix#12/a", base: "main" }, [{ type: "user" }, { type: "done", text: "x" }, { type: "github", text: "Pushed to the branch fix#12/a" }]);
  assert.match(t, /\/tree\/fix%2312\/a /);
});

test("a renamed repository: git's requests follow GitHub's redirect, on github.com only; the login goes nowhere else", async () => {
  const m = new Map(), bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { objects: [], truncated: false }; } };
  const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", GITHUB_APP_CLIENT_ID: "a", GITHUB_APP_CLIENT_SECRET: "b", CODER_BUCKET: bucket }, uid = "user-1234567890abcdef", id = "shop-g1";
  await saveConnection(env, bucket, uid, { access: "ghu_REALLOGIN_0123456789" }, "ana");
  await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify({ id, repo: "ana/shop", base: "main", branch: "coder/" + id, turn: 3 }));
  const headers = Object.fromEntries((await gitAccess(env, uid, id, 3)).headers.map((h) => [h.slice(0, h.indexOf(": ")), h.slice(h.indexOf(": ") + 2)]));
  const ask = async (to, { post = false, status = 301 } = {}) => {
    const asked = [];
    const r = await handleGit(new Request("https://coder.gofarther.dev/api/coder/git/ana/shop.git/" + (post ? "git-upload-pack" : "info/refs?service=git-upload-pack"), { method: post ? "POST" : "GET", headers, ...(post ? { body: "0011want" } : {}) }), env, {
      fetchFn: async (u, i) => { asked.push({ u: String(u), auth: i.headers.authorization, method: i.method, body: i.body ? new TextDecoder().decode(i.body) : "", redirect: i.redirect }); const l = to(String(u)); return l ? new Response("", { status, headers: { location: l } }) : new Response("refs"); } });
    return { status: r.status, text: await r.text(), asked };
  };
  const moved = (u) => (u.includes("/ana/shop.git/") ? u.replace("/ana/shop.git/", "/ana/new-shop.git/") : "");
  for (const status of [301, 302, 307, 308]) { const r = await ask(moved, { status }); assert.equal(r.status, 200); assert.equal(r.text, "refs"); assert.equal(r.asked[1].u, "https://github.com/ana/new-shop.git/info/refs?service=git-upload-pack"); assert.ok(r.asked.every((x) => x.redirect === "manual")); }
  const p = await ask(moved, { post: true }); assert.deepEqual([p.status, p.asked[1].method, p.asked[1].body], [200, "POST", "0011want"]);
  assert.equal((await ask((u) => (u.includes("/ana/shop.git/") ? "/ana/new-shop.git/info/refs?service=git-upload-pack" : ""))).status, 200, "an address from the root");
  for (const bad of ["https://evil.example/ana/shop.git/info/refs?service=git-upload-pack", "http://github.com/ana/x.git/info/refs?service=git-upload-pack", "https://github.com.evil.example/ana/x.git/info/refs", "https://github.com:444/ana/x.git/info/refs", "https://a:b@github.com/ana/x.git/info/refs", "https://gist.github.com/ana/x.git/info/refs", "//evil.example/ana/x.git/info/refs", "https://github.com/login?return_to=x", "https://github.com/ana/x.git/git-receive-pack", "http://["]) {
    const r = await ask((u) => (u.includes("/ana/shop.git/") ? bad : "")); assert.equal(r.asked.length, 1, bad); assert.equal(r.status, 502, bad); assert.match(r.text, /GitHub sent/);
  }
  const loop = await ask((u) => u); assert.equal(loop.status, 502); assert.ok(loop.asked.length <= 5);
});

const NEWS = (g) => ({ action: "opened", number: 5, pull_request: g.prs[5] });
test("a code review that could not start is tried again: by the next news of the same commit, and by itself; once started, once only", async () => {
  let broken = true, r = null;
  r = await ghRig({ github: (path, init) => (broken && /\/pulls\/5\/files/.test(path) ? new Response("{}", { status: 502 }) : r.g.api(path, init)) });
  const g = r.g, reviews = () => g.jobs().filter((j) => j.kind === "review").length, deps = () => ({ coder: async (q, u) => (await import("../src/coder-routes.mjs")).handleCoder(q, r.env, { waitUntil() {} }, { ...r.deps, authUser: async () => u }), fetchFn: r.deps.fetchFn, repoSwitches: true, installToken: async () => "inst-token", allowed: () => true, only: () => true });
  try {
    r.deps.repoSwitches = true; // (these switches rest since 2026-12-27: this checks what is kept)
    await r.json("gh-auto/review", { method: "POST", body: { repo: REPO, on: true } });
    await g.hook("pull_request", NEWS(g)); assert.equal(reviews(), 0); assert.equal(r.keys(ONCE_PREFIX).length, 0, "not marked as done");
    const t = Date.now(); await reviewsAgain(r.env, deps(), t + 60_000); assert.equal(reviews(), 0);
    broken = false;
    await reviewsAgain(r.env, deps(), t + 40 * 60_000); assert.equal(reviews(), 1, "tried again by itself");
    await reviewsAgain(r.env, deps(), t + 90 * 60_000); await g.hook("pull_request", NEWS(g)); assert.equal(reviews(), 1);
  } finally { r.stop(); }
});
test("a code review that never can start is not tried for ever", async () => {
  let r = null, asked = 0;
  r = await ghRig({ github: (path, init) => (/\/pulls\/5\/files/.test(path) ? (asked++, new Response("{}", { status: 502 })) : r.g.api(path, init)) });
  try {
    r.deps.repoSwitches = true; // (these switches rest since 2026-12-27: this checks what is kept)
    await r.json("gh-auto/review", { method: "POST", body: { repo: REPO, on: true } }); await r.g.hook("pull_request", NEWS(r.g));
    const deps = { coder: async () => new Response("{}"), fetchFn: r.deps.fetchFn, repoSwitches: true, installToken: async () => "t", allowed: () => true }, t = Date.now();
    for (let k = 1; k < 30; k++) await reviewsAgain(r.env, deps, t + k * 3_600_000);
    assert.ok(asked > 1 && asked <= 8, String(asked)); assert.equal(r.keys("coder/github-reviews-again/").length, 0);
  } finally { r.stop(); }
});

test("undo of a job whose save was a merge puts back the chat's files as they were before it", async () => {
  const c = await chat();
  try {
    await SV.prepareRepo({ ...c.at, base: "main" }); await writeFile(join(c.dir, "mine.txt"), "1\n"); assert.equal((await SV.pushRepo({ ...c.at, message: "mine" })).ok, true);
    const other = join(c.top, "other"); git(c.top, "clone", "-q", c.bare, other); await writeFile(join(other, "theirs.txt"), "2\n"); await writeFile(join(other, "a.txt"), "two\n"); git(other, "add", "-A"); git(other, "commit", "-qm", "theirs"); git(other, "push", "-q", "origin", "main");
    const inChat = (...a) => git(c.dir, "--git-dir", c.o.gitDir, "--work-tree", c.dir, ...a);
    inChat("fetch", "-q", c.bare, "+refs/heads/main:refs/remotes/origin/main"); inChat("merge", "-q", "--no-commit", "--no-ff", "origin/main");
    const p = await SV.pushRepo({ ...c.at, message: "Merge main" }); assert.equal(p.ok, true, p.why); assert.equal(inChat("rev-list", "--parents", "-n1", p.sha).split(" ").length, 3);
    const u = await SV.revertJob(c.dir, p.sha, c.o); assert.equal(u.code, 0, u.output);
    assert.equal(await readFile(join(c.dir, "a.txt"), "utf8"), "one\n"); assert.equal(await readFile(join(c.dir, "theirs.txt"), "utf8").catch(() => null), null); assert.equal(await readFile(join(c.dir, "mine.txt"), "utf8"), "1\n");
    // (An ordinary save as before.)
    await writeFile(join(c.dir, "mine.txt"), "3\n"); const q = await SV.pushRepo({ ...c.at, message: "more" }); assert.equal((await SV.revertJob(c.dir, q.sha, c.o)).code, 0); assert.equal(await readFile(join(c.dir, "mine.txt"), "utf8"), "1\n");
  } finally { await c.end(); }
});

test("a long commit message in the middle of a turn: its title ends at a word, the whole of it is in the body", async () => {
  const at120 = "a".repeat(59) + " " + "b".repeat(60), long = "Change how the cart adds up its prices so that every discount " + "is counted once for each product in it ".repeat(4).trim();
  assert.deepEqual(commitWords(at120), { title: at120, body: "" }); assert.deepEqual(commitWords(""), { title: "Changes by Coder", body: "" });
  const w = commitWords(long); assert.ok(w.title.length <= 120 && w.title.endsWith("…")); assert.ok(long.startsWith(w.title.slice(0, -1) + " ")); assert.equal(w.body, long);
  assert.deepEqual(commitWords("Fix the cart\n\n" + long), { title: "Fix the cart", body: long });
  const one = commitWords("x".repeat(300)); assert.equal(one.title, "x".repeat(119) + "…"); assert.equal(one.body.length, 300);
  const emoji = commitWords("🙂".repeat(100)); assert.ok(emoji.title.isWellFormed());
  const c = await chat();
  try {
    await SV.prepareRepo({ ...c.at, base: "main" }); await writeFile(join(c.dir, "b.txt"), "x\n");
    const all = long + "\n\n" + "More about it. ".repeat(200).trim();
    const p = await SV.pushMidTurn({ body: { repo: "ana/shop", branch: c.at.branch }, project: "shop-h10", root: c.at.root, gitRoot: c.at.gitRoot, gitVia: false, remote: c.at.remote, message: all, quiet: async () => () => {} });
    assert.equal(p.ok, true, p.why); const m = git(c.bare, "log", "-1", "--format=%B", c.at.branch);
    assert.match(m.split("\n")[0], /…$/); assert.ok(m.includes(all), m);
  } finally { await c.end(); }
});
