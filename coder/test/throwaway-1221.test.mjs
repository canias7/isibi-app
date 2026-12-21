// THROW AWAY CHANGES: THE PERMISSIONS PAGE'S RISKY ROW FOR COMMANDS THAT THROW AWAY WORK NOT YET COMMITTED, OR DELETE MANY
// FILES AT ONCE (the owner, 2026-12-21, "A"). The row that was "git reset --hard, git clean -fd", widened: git checkout -- .,
// git restore, git stash drop and clear, git switch and git checkout with --force, find -delete and find -exec rm. Ask or Never
// only, Manual Ask and Auto Never, as every risky row. Real rule engine; the runner with a scripted model and checker (no AI call).
//  TA1 each command meets the row, written the tricky ways too (chains, pipes, variables in front, full paths, bash -c)
//  TA2 the harmless look-alikes do not (git checkout main, git checkout -b x, git restore --staged f, git stash, a plain find)
//  TA3 PowerShell: the git ones meet its row too; Get-ChildItem | Remove-Item stays Remove-Item's row
//  TA4 the row as the page shows it: its name and line, Ask or Never, Always allow refused; its id kept, so saved choices stay
//  TA5 through the runner, in Manual and in Auto: Ask asks (nothing thrown away when the answer is no), Never refuses
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import * as RUN from "../container/coder-local.mjs";
import { CMD_ROWS, startingChoices, rowChoices, changeToolChoice, cleanToolChoices } from "../container/coder-toolchoices.mjs";
import { bashDecision, psDecision, discardsWork } from "../container/coder-perms.mjs";
import { fakeParse } from "./ps-fake.mjs";

const CWD = "/work/shop";
const ROW = "cmd:bash:reset-hard", PS_ROW = "cmd:powershell:reset-hard";
const bashRows = CMD_ROWS.filter((r) => r.shell === "Bash"), psRows = CMD_ROWS.filter((r) => r.shell === "PowerShell");
/** The Bash rows a command meets: each row's rules as deny rules, one row at a time, through the real rule engine. */
const rowsOf = (cmd) => bashRows.filter((r) => r.rules.length && bashDecision(cmd, { mode: "default", rules: { deny: r.rules }, cwd: CWD, workdirs: [CWD], home: "/home/ana" }).verdict === "deny").map((r) => r.id.split(":")[2]);
const psRowsOf = (cmd) => psRows.filter((r) => r.rules.length && psDecision(cmd, { mode: "default", rules: { deny: r.rules }, parsed: fakeParse(cmd), cwd: "C:/p", pathAbs: (x) => "C:/p/" + x, inside: () => true }).verdict === "deny").map((r) => r.id.split(":")[2]);

const CAUGHT = [
  "git reset --hard", "git clean -fd",
  "git checkout -- .", "git checkout .", "git checkout -- a.txt", "git checkout -- src/a.js src/b.js", "git checkout ./src", "git checkout HEAD -- a.txt", "git checkout HEAD~1 -- src/x.js", "git checkout -f main", "git checkout --force main",
  "git switch --discard-changes main", "git switch -f main", "git switch main --discard-changes",
  "git restore a.txt", "git restore .", "git restore src/x.js", "git restore -- a.txt", "git restore --worktree a.txt", "git restore -W a.txt", "git restore --staged --worktree a.txt", "git restore -SW a.txt", "git restore --source=HEAD~1 a.txt", "git restore -s HEAD a.txt", "git restore \"file with space.txt\"",
  "git stash drop", "git stash drop stash@{1}", "git stash clear",
  "find . -delete", "find -delete", "find . -name '*.tmp' -delete", "find build -type f -delete -print", "find . -type f -exec rm {} \\;", "find . -exec rm -rf {} +", "find . -execdir rm {} \\;", "find . -exec /bin/rm -f {} \\;",
  // (the tricky ways: a chain, a pipe, a variable in front, a full path, bash -c, a wrapper)
  "cd src && git checkout -- .", "true; git restore a.txt", "echo y | git clean -fd", "FOO=1 git stash clear", "/usr/bin/git restore a.txt", "/usr/bin/find . -delete", "bash -c \"git restore .\"", "sh -c 'git checkout -- .'", "nice git stash drop", "timeout 9 find . -delete",
];
const NOT_CAUGHT = ["git checkout main", "git checkout -b x", "git checkout -B x", "git checkout feature/x", "git checkout --orphan y", "git switch main", "git switch -c new", "git restore --staged a.txt", "git restore -S a.txt", "git restore --staged .", "git stash", "git stash list", "git stash pop", "git reset --soft HEAD~1", "git reset HEAD a.txt", "find . -name '*.js'", "find . -exec grep x {} \\;", "find . -newer a.txt", "rm -f x"];

test("TA1 each command that throws away changes meets the Throw away changes row, written the tricky ways too", () => {
  for (const cmd of CAUGHT) assert.ok(rowsOf(cmd).includes("reset-hard"), cmd + " met " + rowsOf(cmd).join(","));
  // (find -exec rm is the rm row's too: a command of two kinds meets both, and the stricter decides, a Never first.)
  assert.deepEqual(rowsOf("find . -exec rm {} \\;"), ["rm", "reset-hard"]);
  // (Claude Code's own check, the git status it shows the checker, reads the git ones as throwing work away too.)
  for (const cmd of CAUGHT.filter((c) => /^git (checkout|restore|stash|reset|clean)/.test(c) && !/switch/.test(c))) assert.ok(discardsWork(cmd), cmd);
});

test("TA2 the harmless look-alikes do not: switching branch, making one, taking a file out of the next commit, a stash, a plain find", () => {
  for (const cmd of NOT_CAUGHT) assert.equal(rowsOf(cmd).includes("reset-hard"), false, cmd + " met " + rowsOf(cmd).join(","));
  assert.deepEqual(rowsOf("git restore --staged a.txt"), []);
});

test("TA3 PowerShell: the git ones meet its row; Get-ChildItem | Remove-Item is Remove-Item's row, counted once", () => {
  for (const cmd of ["git checkout -- .", "git checkout .", "git restore a.txt", "git restore --worktree a.txt", "git stash drop", "git stash clear", "git reset --hard", "git clean -fd", "git switch -f main"]) assert.ok(psRowsOf(cmd).includes("reset-hard"), cmd + " → " + psRowsOf(cmd).join(","));
  // (PowerShell matches without minding case: --staged's short form -S stays out.)
  for (const cmd of ["git checkout main", "git checkout -b x", "git restore --staged a.txt", "git restore -S a.txt", "git stash"]) assert.equal(psRowsOf(cmd).includes("reset-hard"), false, cmd);
  assert.deepEqual(psRowsOf("Get-ChildItem build -Recurse | Remove-Item -Recurse -Force"), ["rm"]);
});

test("TA4 the row as the page shows it: a plain name, the commands in its line, Ask or Never only, Manual Ask and Auto Never", () => {
  for (const id of [ROW, PS_ROW]) {
    const row = CMD_ROWS.find((r) => r.id === id);
    assert.equal(row.name, "Throw away changes");
    assert.match(row.line, /git reset --hard, git clean, git checkout -- \., git restore, git stash drop/);
    assert.equal(row.risky, true);
    for (const list of ["manual", "auto"]) assert.deepEqual(rowChoices(row, list), ["ask", "deny"]);
    const s = startingChoices();
    assert.equal(s[id], "ask"); assert.equal(s["auto:" + id], "deny");
    assert.equal(changeToolChoice({}, id, "allow").error, "Throw away changes can only be Ask or Never.");
    assert.equal(changeToolChoice({}, id, "allow", "auto").error, "Throw away changes can only be Ask or Never.");
    assert.equal(changeToolChoice({}, id, "deny").choices[id], "deny");
    assert.equal(changeToolChoice({}, id, "ask", "auto").choices["auto:" + id], "ask");
  }
  assert.match(CMD_ROWS.find((r) => r.id === ROW).line, /find -delete/);
  // (A choice saved on the old "git reset --hard, git clean -fd" row stays: same id. A stored Always allow is read as Ask.)
  assert.equal(cleanToolChoices({ v: 2, [ROW]: "deny" })[ROW], "deny");
  assert.equal(cleanToolChoices({ v: 2, [ROW]: "allow" })[ROW], "ask");
  assert.equal(CMD_ROWS.filter((r) => r.name === "Throw away changes").length, 2, "one row per shell, not a second one");
});

// ── TA5: the runner ──────────────────────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const isSuggest = (req) => { const m = req && Array.isArray(req.messages) ? req.messages[req.messages.length - 1] : null; return !!(m && typeof m.content === "string" && m.content.startsWith("(Note from Coder's app, not the owner: do not answer or use any tool. Write only the message the owner")); };

test("TA5 through the runner, Manual and Auto: Ask asks (and a no throws nothing away), Never refuses; Always allow is not offered", { timeout: 300_000 }, async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ta1221-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  const g = (...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: proj });
  writeFileSync(join(proj, "a.txt"), "hello\n"); mkdirSync(join(proj, "build")); writeFileSync(join(proj, "build", "x.tmp"), "x");
  g("init", "-q", "-b", "main"); g("add", "."); g("commit", "-q", "-m", "one");
  writeFileSync(join(proj, "a.txt"), "work not committed\n"); g("stash", "push", "-q", "-m", "kept"); writeFileSync(join(proj, "a.txt"), "work not committed\n");
  const box = { queue: [], checker: 0 };
  const send = async (req) => {
    if (isSuggest(req)) return say("NONE");
    if (CHECKER.test(JSON.stringify(req.messages || []))) { box.checker++; return say('{"decision":"allow"}'); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@example.com", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@example.com" }, platform: "linux" });
  let n = 0;
  const turn = async (mode, command, page = {}) => {
    const project = "local-ta" + (++n);
    box.queue = [callTool("bash", { command }), say("Done.")]; box.checker = 0;
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const answered = new Set();
    for (let k = 0; k < 2400 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: "no", pid }); }
      await sleep(10);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [];
    return (ev.some((e) => e.type === "permission") ? "ask" : ev.filter((e) => e.type === "result").some((e) => e.ran !== false) ? "ran" : "refused");
  };
  const untouched = () => {
    assert.equal(readFileSync(join(proj, "a.txt"), "utf8"), "work not committed\n");
    assert.equal(readFileSync(join(proj, "build", "x.tmp"), "utf8"), "x");
    assert.match(String(g("stash", "list").stdout), /kept/);
  };
  try {
    for (const cmd of ["git checkout -- .", "git restore a.txt", "git stash drop", "git stash clear", "find build -delete", "find build -type f -exec rm {} \\;", "cd . && git checkout -- a.txt"]) {
      assert.equal(await turn("default", cmd), "ask", "Manual, its starting Ask · " + cmd);
      assert.equal(await turn("auto", cmd), "refused", "Auto, its starting Never · " + cmd);
      assert.equal(await turn("auto", cmd, { ["auto:" + ROW]: "ask" }), "ask", "Auto on Ask asks too · " + cmd);
      assert.equal(await turn("default", cmd, { [ROW]: "deny" }), "refused", "Manual on Never · " + cmd);
      // (Always allow saved somehow is read as Ask: it never runs unasked.)
      assert.equal(await turn("default", cmd, { [ROW]: "allow", "cmd:bash:other": "allow", "cmd:bash:rm": "allow", guardAll: "off" }), "ask", "Always allow is Ask · " + cmd);
      untouched();
    }
    // (The look-alikes stay Any other command: Manual's Ask there, Auto's Always allow with the checker; nothing thrown away.)
    assert.equal(await turn("auto", "git restore --staged a.txt"), "ran");
    assert.equal(await turn("auto", "git stash list"), "ran");
    untouched();
  } finally { try { r.endCommands(); await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); }
});
