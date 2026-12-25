// CHATS ON THIS COMPUTER WORK ON FOLDERS ONLY (2026-12-24): GitHub is the cloud chats'. The desktop app no longer clones a repository,
// asks for a GitHub token or starts a task on a GitHub event; what it did before stays on disk and in the lists.
//   FO1  the app offers the page no clone, no branch list and no GitHub event, and asks Coder's server for no token.
//   FO2  a task saved with a GitHub event: listed as it was, never started by the clock, Run now and an edit still work; none is made anew.
//   FO3  Remote Control's sync carries nothing of GitHub, and a server that still answers `gh` changes nothing.
//   FO4  a chat that began on a repository: its copy is trusted, its work is seen, and nothing takes it away.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, realpathSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { oldCopy } from "./fixtures/old-copy.mjs";

const require = createRequire(import.meta.url);
const { makeFolders } = require("../folders.js"), S = require("../scheduled.js"), { makeRemote } = require("../remote.js");
const made = [], tmp = () => { const d = realpathSync.native(mkdtempSync(path.join(tmpdir(), "fo-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const here = fileURLToPath(new URL("../", import.meta.url)); // (.pathname is "/D:/..." on Windows)

test("FO1 no clone, no branch list, no GitHub event and no token in the app; its own git stays", () => {
  const read = (f) => readFileSync(path.join(here, f), "utf8");
  for (const f of readdirSync(here).filter((x) => x.endsWith(".js"))) assert.doesNotMatch(read(f), /local:clone|local:branches|sched:event|git-token|githubAuthEnv|x-access-token/, f);
  const f = makeFolders({ file: path.join(tmp(), "f.json"), home: tmp() });
  assert.equal(f.clone, undefined); assert.equal(f.branches, undefined);
  assert.equal(typeof f.worktreeState, "function"); assert.equal(typeof f.drop, "function"); assert.equal(typeof f.claim, "function");
  assert.equal(typeof require("../git-path.js").bundledGit, "function", "the Git the Windows app carries");
});

test("FO2 a task that started on a GitHub event is kept: listed, never run by the clock, run by hand, edited; no new one", () => {
  const d = tmp(), folder = path.join(d, "shop"), file = path.join(d, "t.json"), runs = []; mkdirSync(folder);
  const at = new Date(2026, 11, 24, 12, 0).getTime(); let now = at;
  const make = () => S.makeScheduled({ dataFile: file, home: path.join(d, "h"), now: () => now, deliver: (r) => { runs.push(r); return true; } });
  const s0 = make(); assert.equal(s0.create({ name: "triage", prompt: "Triage what happened.", folder, mode: "auto", schedule: { kind: "manual" } }).ok, true);
  const saved = JSON.parse(readFileSync(file, "utf8")); saved.tasks[0].schedule = { kind: "github", repo: "ana/shop", events: ["issues.opened"] }; writeFileSync(file, JSON.stringify(saved));
  const s = make(), t = s.list()[0];
  assert.deepEqual(t.schedule, { kind: "github", repo: "ana/shop", events: ["issues.opened"] }); assert.equal(t.prompt, "Triage what happened.");
  for (let i = 0; i < 50; i++) { now += 3600_000; s.tick(); }
  assert.equal(runs.length, 0); assert.equal(s.fireEvent, undefined); assert.equal(s.githubTasks, undefined);
  assert.equal(s.runNow("triage").ok, true); assert.equal(runs[0].prompt, "Triage what happened.");
  assert.equal(s.edit("triage", { folder, schedule: t.schedule, mode: "auto", prompt: "Sort the issues." }).ok, true, "its words can change");
  assert.equal(s.list()[0].schedule.kind, "github");
  assert.equal(s.edit("triage", { folder, schedule: { kind: "daily", time: "09:00" }, mode: "auto" }).ok, true, "or it can have a time");
  assert.match(s.create({ name: "again", prompt: "x", folder, schedule: { kind: "github", repo: "ana/shop", events: ["push"] } }).error, /can't start on a GitHub event\. Make it a cloud task/);
});

test("FO3 Remote Control's sync asks for nothing of GitHub, and an answer that has it is taken without a word", async () => {
  const d = tmp(), sent = [];
  const r = makeRemote({ file: path.join(d, "r.json"), local: { credential: () => "c" }, server: "https://x.test", fetchFn: async (u, o) => { sent.push(JSON.parse(o.body)); return new Response(JSON.stringify({ ok: true, commands: [], gh: [{ id: "1", kind: "fix" }], poll: 5000 })); } });
  const a = await r.sync({ token: "t", chats: [], app: true, gh: true, ghDone: ["1"] });
  assert.equal(a.ok, true); assert.deepEqual(a.commands, []); assert.equal("gh" in a, false);
  assert.equal("gh" in sent[0], false); assert.equal("ghDone" in sent[0], false);
});

test("FO4 a chat that began on a repository: its copy opens as a trusted folder, its work is counted and never swept", async () => {
  const home = tmp(), from = tmp(), file = path.join(home, "app", "f.json"), f = makeFolders({ file, home });
  const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=A", "-c", "user.email=a@test.dev", ...a], { cwd, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
  git(from, "init", "-q", "-b", "main"); writeFileSync(path.join(from, "a.txt"), "one\n"); git(from, "add", "-A"); git(from, "commit", "-qm", "one");
  const c = oldCopy({ f, file, home, from }); assert.equal(f.trust(c.path), true);
  git(c.path, "switch", "-q", "-c", "coder/local-aaaa1"); writeFileSync(path.join(c.path, "b.txt"), "two\n"); git(c.path, "add", "-A"); git(c.path, "commit", "-qm", "two");
  const g = makeFolders({ file, home });
  assert.equal(g.isTrusted(c.path), true); assert.equal(g.problem(c.path), "");
  assert.deepEqual(await g.worktreeState(c.path), { files: [], unpushed: 1 });
  await g.sweepLoose(new Set(), Date.now() + 90 * 86400_000);
  assert.equal(await g.drop(c.path), false); assert.ok(existsSync(path.join(c.path, "b.txt"))); assert.match(git(c.path, "log", "-1", "--format=%s"), /two/);
});
