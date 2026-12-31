// SECRETS IN A COMMIT OR A PUSH, HOWEVER THE COMMAND IS WRITTEN (2026-12-31; what is scanned and the card: secret-commit-1219.test.mjs).
//   CW1  a commit that names its files, in another folder, twice in one command, by an alias; a push of several branches, all of them or the tags
//   CW2  a file the same command writes before it commits it; one git ignores, or doesn't take, gives no card
//   CW3  "It's fine, continue" is a yes to the commit or the push: whatever else the command does is still asked about
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, rmSync, realpathSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import * as S from "../container/coder-commitscan.mjs";
import { gitAliasAt } from "../container/local-git.mjs";

const made = []; after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "cw-" + n + "-"))); made.push(d); return d; };
const ENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
// (A made-up key of the shape of a real one, worked out while the test runs; none is written here.)
let drawn = 0;
const key = () => "gh" + "p_" + createHash("sha512").update("commit scan " + drawn++).digest("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 36);
/** A repository with a copy it pushes to, and another repository in its folder "shop". `kind`: where a key is waiting. */
function repo(kind) {
  const work = tmp("work"), bare = tmp("bare"), shop = path.join(work, "shop"), K = "const k = '" + key() + "';\n";
  git(bare, "init", "-q", "--bare", "-b", "main");
  for (const d of [work, shop]) { mkdirSync(d, { recursive: true }); git(d, "init", "-q", "-b", "main"); git(d, "config", "user.name", "Ana"); git(d, "config", "user.email", "ana@x.y"); writeFileSync(path.join(d, "a.js"), "one\n"); git(d, "add", "a.js"); git(d, "commit", "-qm", "first"); }
  appendFileSync(path.join(work, ".git/info/exclude"), "shop\n.env\n");
  git(work, "remote", "add", "origin", bare); git(work, "push", "-q", "-u", "origin", "main"); git(work, "config", "alias.ci", "commit"); git(work, "config", "alias.pub", "push origin");
  if (kind === "file") appendFileSync(path.join(work, "a.js"), K);
  if (kind === "shop") appendFileSync(path.join(shop, "a.js"), K);
  if (kind === "commit") { appendFileSync(path.join(work, "a.js"), K); git(work, "commit", "-qam", "k"); }
  if (kind === "side" || kind === "tag") { git(work, "checkout", "-qb", "side"); appendFileSync(path.join(work, "a.js"), K); git(work, "commit", "-qam", "k"); git(work, "checkout", "-q", "main"); if (kind === "tag") { git(work, "tag", "v1", "side"); git(work, "branch", "-qD", "side"); } }
  return work;
}
const scan = async (kind, command, more = {}) => {
  const work = repo(kind), run = async (s) => spawnSync("bash", ["-c", s], { cwd: work, env: ENV, encoding: "utf8", maxBuffer: 1 << 28 }).stdout;
  return S.scanCommand(command, run, { alias: (n, w, dir) => gitAliasAt(n, w, { cwd: dir ? path.resolve(work, dir) : work, home: work }), ...more });
};
const found = async (kind, list) => { for (const c of list) { const r = await scan(kind, c); assert.ok(r && r.hits.length === 1, c + " → " + JSON.stringify(r && r.hits)); } };
const quiet = async (kind, list) => { for (const c of list) { const r = await scan(kind, c); assert.ok(!r || !r.hits.length, c + " → " + JSON.stringify(r && r.hits)); } };

test("CW1 every commit and push of a command is looked at, in its own folder", async () => {
  await found("file", ["git commit -m x a.js", "git commit a.js -m x", "git commit -m x -- a.js", "git commit --only a.js -m x", "git commit . -m 'Fix a'", "git commit --amend --no-edit a.js", "git stage a.js && git commit -m x", "git ci -am x", "G=git; $G commit -am x", "if true; then git commit -am x; fi", "git commit -am \"$(cat <<'M'\nFix & tidy; more\nM\n)\""]);
  await found("shop", ["cd shop; git commit -am x", "cd shop\ngit commit -am x", "(cd shop && git commit -am x)", "pushd shop && git commit -am x", "git commit -am y; cd shop && git commit -am x", "git --git-dir=shop/.git --work-tree=shop commit -am x", "cd shop && git commit -m x a.js"]);
  await found("commit", ["git push", "git push origin HEAD:other", "git pub main", "git push origin $(git branch --show-current)", "git push && echo ok"]);
  await found("side", ["git push origin side", "git push origin main side", "git push --all", "git push --mirror origin", "git push origin 'refs/heads/*:refs/heads/*'", "git checkout side && git push", "git merge side && git push"]);
  await found("tag", ["git push --tags"]);
  await quiet("file", ["git commit -m x", "git push", "git status", "git push origin --delete old"]);
  await quiet("shop", ["git commit -am x", "git add -A && git commit -m x"]);
  // PowerShell's folders are written with a backslash.
  assert.equal((await scan("shop", "cd .\\shop; git commit -am x", { ps: true })).hits.length, 1);
});

test("CW2 a file the command writes before it commits it is looked at; one that stays out of the commit is not", async () => {
  await found("", ["echo \"k='" + key() + "'\" > n.js && git add -A && git commit -m x", "cat > n.js <<'E'\nk='" + key() + "'\nE\ngit add n.js && git commit -m x && git push", "echo \"k='" + key() + "'\" >> a.js; git commit -am x", "printf \"k='" + key() + "'\" | tee n.js; git add n.js; git commit -m x", "cd shop && echo \"k='" + key() + "'\" > n.js && git add . && git commit -m x"]);
  await quiet("", ["echo \"k='" + key() + "'\" > .env && git add -A && git commit -m x", "echo \"k='" + key() + "'\" > ../n.js && git add -A && git commit -m x", "echo \"k='" + key() + "'\" > n.js && git commit -am x", "echo hello > n.js && git add -A && git commit -m x", "echo \"k='" + key() + "'\" > n.js"]);
});

// ── the runner ──────────────────────────────────────────────────────────────────────────────────────────────────────
const A = await import("../container/coder-agent.mjs");
const say = (content, command = "") => ({ message: { role: "assistant", content, ...(command ? { tool_calls: [{ id: "b1", type: "function", function: { name: "bash", arguments: JSON.stringify({ command }) } }] } : {}) }, usage: { in: 1, out: 1 } });
async function job(command, answers) {
  const work = repo("file"), steps = [say("", command), say("Done.")], events = [], cards = []; let n = 0, k = 0;
  const run = (s) => { const r = spawnSync("bash", ["-c", s], { cwd: work, env: ENV, encoding: "utf8", maxBuffer: 1 << 28 }); return { code: r.status, output: r.stdout + r.stderr }; };
  await A.runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)], exec: async (x) => run(x.command), emit: (e) => events.push(e),
    here: () => work, root: work, home: path.dirname(work), where: (p) => (p.startsWith("/") ? p : work + "/" + p),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return answers[k++] || null; },
  }, { text: "commit it", mode: "default", local: { folder: work, home: path.dirname(work), platform: "linux" }, rules: { allow: [], ask: [], deny: [] } });
  return { cards, commits: Number(git(work, "rev-list", "--count", "HEAD")), made: existsSync(path.join(work, "made")) };
}

test("CW3 continuing with the commit is a yes to the commit: the rest of the command has its own card", async () => {
  const one = await job("git commit -am x", [{ choice: "yes" }]);
  assert.deepEqual([one.cards.map((c) => c.tool), one.commits], [["secret_scan"], 2]);
  const all = await job("git add -A && git commit -m x && git status", [{ choice: "yes" }]);
  assert.deepEqual([all.cards.map((c) => c.tool), all.commits], [["secret_scan"], 2]);
  const no = await job("git commit -am x && touch made", [{ choice: "yes" }, { choice: "no" }]);
  assert.deepEqual([no.cards.map((c) => c.tool), no.commits, no.made], [["secret_scan", "bash"], 1, false]);
  assert.match(no.cards[1].what || no.cards[1].desc || JSON.stringify(no.cards[1]), /touch made/);
  const yes = await job("git commit -am x && touch made", [{ choice: "yes" }, { choice: "yes" }]);
  assert.deepEqual([yes.cards.length, yes.commits, yes.made], [2, 2, true]);
});
