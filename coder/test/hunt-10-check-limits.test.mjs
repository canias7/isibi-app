// Bug hunt, area 10: what the look for keys and the security review could not read is said, never passed over. Real git; no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import * as S from "../container/coder-commitscan.mjs";
import * as SR from "../container/coder-secreview.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { unreadNote } from "../src/coder-routes.mjs";
import { pushRepo, prepareRepo } from "../container/server.mjs";

const skip = { skip: process.platform === "win32" ? "a POSIX shell" : false };
const KEY = "ghp_" + "R7kQ2mZx9VbT4nLw8HsY3cJd6FgP1aEu5oWi";
const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", ...a], { cwd, maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const repo = async (f) => { const d = realpathSync(mkdtempSync(join(tmpdir(), "hunt10c-"))); try { git(d, "init", "-q", "-b", "main"); git(d, "config", "user.name", "a"); git(d, "config", "user.email", "a@b.c"); git(d, "commit", "-qm", "0", "--allow-empty"); await f(d); } finally { rmSync(d, { recursive: true, force: true }); } };
const sh = (cwd) => async (c) => { try { return execFileSync("bash", ["-c", c], { cwd, maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).toString(); } catch (e) { return String(e.stdout || ""); } };
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id = "b1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const many = (d, n) => { mkdirSync(join(d, "n"), { recursive: true }); for (let i = 0; i < n; i++) writeFileSync(join(d, "n", "f" + String(i).padStart(4, "0")), "x\n"); };

/** One turn that runs `command`; the cards it asked with, and what Coder and the page were told of the command. */
async function job(work, command, { answer = null, noAsk = false } = {}) {
  const events = [], cards = [], seen = []; let n = 0;
  const steps = [say("", [call("bash", { command })]), say("ok")];
  await runCoder({
    send: async (q) => { seen.push(q); return steps[Math.min(n++, 1)]; }, exec: async (x) => ({ code: 0, output: await sh(work)(x.command) }), emit: (e) => events.push(e),
    here: () => work, root: work, home: dirname(work), where: (p) => (p.startsWith("/") ? p : work + "/" + p),
    ...(noAsk ? { scheduledTurn: true } : { ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return answer; } }),
  }, { text: "commit it", mode: "auto", local: { folder: work, home: dirname(work), platform: "linux" }, rules: { allow: [], ask: [], deny: [] } });
  const told = seen.flatMap((q) => q.messages).filter((m) => m.role === "tool" && m.tool_call_id === "b1").map((m) => String(m.content))[0] || "";
  return { cards, told, shown: String((events.find((e) => e.type === "result" && e.id === "b1") || {}).output || "") };
}
const commits = (d) => Number(git(d, "rev-list", "--count", "HEAD"));
const ADD = "git add -A && git commit -qm x";

test("key check: 500 new files are read whole; one more asks first, in the other asks' way", skip, async () => {
  await repo(async (d) => {
    many(d, 500); const ok = await job(d, ADD); assert.equal(ok.cards.length, 0); assert.equal(commits(d), 2);
  });
  await repo(async (d) => {
    many(d, 503);
    const no = await job(d, ADD, { answer: { choice: "no" } });
    assert.equal(no.cards.length, 1); assert.equal(commits(d), 1, "not committed");
    const c = no.cards[0]; assert.equal(c.tool, "secret_scan"); assert.deepEqual(c.hits, []); assert.equal(c.strict, true);
    assert.match(c.why, /^This change is too large to check fully for keys\. Not checked: 3 more new files\./);
    assert.match(no.told, /^Not run: .*too large to check fully for keys/);
    const yes = await job(d, ADD, { answer: { choice: "yes" } }); assert.equal(yes.cards.length, 1); assert.equal(commits(d), 2);
  });
});

test("key check: more than 8 MB, and more than 500 commits to push, ask; a key found is still named with it", skip, async () => {
  await repo(async (d) => {
    writeFileSync(join(d, "a.js"), "const t = \"" + KEY + "\";\n"); writeFileSync(join(d, "big.txt"), "some words here\n".repeat(600_000));
    const r = await job(d, ADD, { answer: { choice: "no" } });
    assert.equal(r.cards.length, 1); assert.equal(r.cards[0].hits.length, 1); assert.match(r.cards[0].why, /too large to check fully for keys\. Not checked: everything past the first 8 MB\./);
    assert.match(r.told, /a\.js line 1: GitHub PAT/); assert.match(r.told, /everything past the first 8 MB/);
  });
  await repo(async (d) => {
    const bare = d + "-bare"; git(d, "init", "-q", "--bare", bare); git(d, "remote", "add", "origin", bare);
    try {
      const at = git(d, "rev-parse", "HEAD"); let s = "";
      for (let i = 0; i < 502; i++) s += "commit refs/heads/main\ncommitter a <a@b.c> " + (1700000000 + i) + " +0000\ndata 1\nc\n" + (i ? "" : "from " + at + "\n") + "\n";
      execFileSync("git", ["fast-import", "--quiet"], { cwd: d, input: s });
      const r = await S.scanCommand("git push", sh(d)); assert.deepEqual(r.left, ["3 older commits"]);
    } finally { rmSync(bare, { recursive: true, force: true }); }
  });
});

test("key check: an answer cut off on its way counts as not read; a small change has nothing left", skip, async () => {
  await repo(async (d) => {
    writeFileSync(join(d, "a.txt"), "one\n");
    assert.deepEqual((await S.scanCommand(ADD, sh(d))).left, []);
    const cut = await S.scanCommand(ADD, async (c) => (await sh(d)(c)).slice(0, 40)); assert.equal(cut.left.length, 1);
  });
});

test("key check: where no one can answer, the commit is made and its result says what was not checked; a key still stops it", skip, async () => {
  await repo(async (d) => {
    many(d, 501);
    const r = await job(d, ADD, { noAsk: true }); assert.equal(commits(d), 2);
    for (const t of [r.told, r.shown]) assert.match(t, /too large to check fully for keys\. Not checked: 1 more new file\./);
    many(d, 0); writeFileSync(join(d, "k.js"), "const t = \"" + KEY + "\";\n");
    const k = await job(d, ADD, { noAsk: true }); assert.equal(commits(d), 2); assert.match(k.told, /no one is here/);
  });
});

test("cloud save: files over 2 MB, not read for keys, are named; a picture or another file that is not text is not", async () => {
  const top = mkdtempSync(join(tmpdir(), "hunt10u-")), at = (n) => join(top, n);
  try {
    for (const n of ["seed", "hub/ana", "w"]) mkdirSync(at(n), { recursive: true });
    git(at("seed"), "init", "-q", "-b", "main"); git(at("seed"), "commit", "-qm", "0", "--allow-empty"); git(top, "clone", "-q", "--bare", at("seed"), at("hub/ana/shop.git"));
    const o = { dir: join(at("w"), "shop-1"), repo: "ana/shop", branch: "coder/shop-1", token: "", remote: at("hub") + "/", gitRoot: at("g"), root: at("w"), netWaits: [] };
    assert.equal((await prepareRepo({ ...o, base: "main" })).ok, true);
    const M2 = 2 * 1024 * 1024;
    writeFileSync(join(o.dir, "at.csv"), "a".repeat(M2)); writeFileSync(join(o.dir, "over.csv"), "a".repeat(M2 + 1)); writeFileSync(join(o.dir, "pic.png"), Buffer.alloc(M2 + 5));
    const p = await pushRepo({ ...o, message: "Data" });
    assert.equal(p.ok, true, p.why); assert.deepEqual(p.unread, [{ path: "over.csv", size: M2 + 1 }]);
    assert.equal(unreadNote(p.unread), "Not checked for keys (over 2 MB): over.csv."); assert.equal(unreadNote(undefined), "");
    assert.match(unreadNote(Array.from({ length: 11 }, (_, i) => ({ path: "f" + i }))), /f7 and 3 more\.$/);
    assert.equal((await pushRepo({ ...o, message: "Again" })).unread, undefined);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("a push in the middle of a turn says which files were not checked for keys", async () => {
  const events = [], seen = []; let n = 0;
  await runCoder({ send: async (q) => { seen.push(q); return [say("", [call("push_branch", { message: "Data" })]), say("ok")][Math.min(n++, 1)]; }, emit: (e) => events.push(e), exec: async () => ({ code: 0, output: "" }),
    pushNow: async () => ({ ok: true, pushed: true, changed: true, sha: "a".repeat(40), unread: [{ path: "over.csv", size: 3e6 }], extra: [{ repo: "ana/api", ok: true, pushed: true, unread: [{ path: "b.sql", size: 3e6 }] }] }) }, { text: "push it", repo: "ana/shop", mode: "bypassPermissions" });
  const out = String((events.find((e) => e.type === "result" && e.id === "b1") || {}).output || "");
  assert.match(out, /Not checked for keys \(over 2 MB\): over\.csv, b\.sql \(ana\/api\)/);
});

test("security review: how many changed files were left out is said, with findings and without", async () => {
  await repo(async (d) => {
    const base = await SR.snapshotTree(d);
    for (let i = 0; i < 33; i++) writeFileSync(join(d, "f" + i + ".js"), "let a = " + i + ";\n");
    const run = (v) => SR.runReview({ base, dir: d, ask: async () => say(JSON.stringify(v)) });
    const clean = await run({ hasVulnerabilities: false, vulnerabilities: [] });
    assert.equal(clean.status, "clean"); assert.equal(clean.files.length, 30); assert.equal(clean.left, 3);
    assert.equal(SR.leftNote(clean), "Security review: no issues found in the 30 files it read. 3 of the 33 changed files were left out.");
    const bad = await run({ hasVulnerabilities: true, vulnerabilities: [{ filePath: "f1.js", line: 1, category: "x", explanation: "Bad.", fix: "Fix it", severity: "high" }] });
    assert.match(SR.findingsNote(bad.findings, bad), /3 of the 33 changed files were left out\. Want me to fix it\?$/);
    for (let i = 30; i < 33; i++) rmSync(join(d, "f" + i + ".js"));
    const at = await run({ hasVulnerabilities: false, vulnerabilities: [] }); assert.equal(at.left, 0); assert.equal(SR.leftNote(at), "");
    // (Past the size of the whole, a file is left out too.)
    for (let i = 0; i < 5; i++) writeFileSync(join(d, "f" + i + ".js"), "let a = 1;\n".repeat(3000));
    const big = await run({ hasVulnerabilities: false, vulnerabilities: [] }); assert.ok(big.left > 0, String(big.left)); assert.equal(big.files.length + big.left, 30);
    await base.done();
  });
});
