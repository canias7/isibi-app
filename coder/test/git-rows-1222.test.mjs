// A GIT RULE IS NOT GOT PAST BY GIT'S OWN OPTIONS, NAMES OR ALIASES (2026-12-22; docs/features/permissions.md, coder-gitforms.mjs).
//  GO1 every git row of the Permissions page on Never and on Ask, in the Manual and Auto lists, Bash and PowerShell, with its command
//      written each way git takes it
//  GO2 rules typed by hand meet the same ways; wrappers, joined commands and what git runs for others too
//  GO3 an allow rule is never widened
//  GO4 aliases: made with -c, in the environment, and in the repository's or the person's own settings (real git)
//  GO5 a push that forces meets the force push row however it says so; a plain one does not
//  GO6 the push card, the GitHub chats' refusals and the secret scan see the same ways
//  GO8 the page: a git row set to Never while its card waits closes that card, however the command is written
//  GO7 commands that only look like one of these stay as they were
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { bashDecision, psDecision } from "../container/coder-perms.mjs";
import { applyToolChoices, startingChoices, CMD_ROWS } from "../container/coder-toolchoices.mjs";
import * as LG from "../container/local-git.mjs";
import { gitActionOf } from "../container/coder-commitscan.mjs";
import { fakeParse, parseOf, pipeline, cmdAst, str } from "./ps-fake.mjs";

const ctx = { cwd: "/w/p", workdirs: ["/w/p"], home: "/home/u" };
const bash = (c, rules, o = {}) => bashDecision(c, { ...ctx, mode: "auto", rules: { allow: ["Bash"], ask: [], deny: [], ...rules }, ...o });
const ps = (c, rules, o = {}) => psDecision(c, { mode: "auto", parsed: fakeParse(c), pathAbs: (x) => (x.startsWith("/") ? x : "/w/p/" + x), inside: () => true, cwd: "/w/p", home: "/home/u", dirs: ["/w/p"], rules: { allow: ["PowerShell"], ask: [], deny: [], ...rules }, ...o });
/** The ways to write `git REST`. */
const ways = (rest) => ["git -C . ", "git -C '../my dir' ", "git -c a.b=c ", "git --no-pager ", "git -p -C a -C b ", "git --git-dir=.git ", "git --git-dir .git --work-tree . ", "git --exec-path=/x ", "git --namespace x ", "git.exe ", "/usr/bin/git -C . ", "git -c a.b=c --no-optional-locks "].map((g) => g + rest);
const ROW = { "git-commit": ["commit -m x", "add ."], "git-push": ["push", "push origin main"], "force-push": ["push -f", "push origin main --force", "push --force-with-lease origin x"], "reset-hard": ["reset --hard HEAD~1", "clean -fd", "checkout -- .", "restore a.txt", "stash drop", "switch -f main"] };

test("GO1 every git row on Never and Ask holds, whatever git's own options, in both lists and both shells", () => {
  const rows = CMD_ROWS.filter((r) => !r.fixed && (r.rules || []).some((x) => /\(git /.test(x)));
  assert.equal(rows.length, 8, "a new git row: add it here");
  for (const row of rows) {
    const key = row.id.split(":").pop(), list = ROW[key]; assert.ok(list, row.id);
    const run = row.shell === "PowerShell" ? ps : bash;
    for (const auto of [false, true]) for (const value of ["deny", ...(auto && !row.risky && !row.autoAsk ? [] : ["ask"])]) { // (An everyday row has no Ask in Auto.)
      const choices = { ...startingChoices() };
      for (const r of CMD_ROWS) if (!r.fixed) for (const p of ["", "auto:"]) choices[p + r.id] = "allow";
      choices[(auto ? "auto:" : "") + row.id] = value;
      const all = applyToolChoices({ allow: [], ask: [], deny: [] }, choices), rules = auto ? { ...all, ...all.forAuto } : all;
      for (const c of list.flatMap(ways)) { const v = run(c, rules, { mode: auto ? "auto" : "default" }); assert.ok(v.verdict === value, [row.id, auto ? "auto" : "manual", value, c, v.verdict].join(" | ")); }
    }
  }
});

test("GO2 typed rules: git push:*, exact ones, wrappers, joined commands, git-push, and what git runs for others", () => {
  for (const rule of ["git push:*", "git push *", "git push", "git push origin main"]) for (const c of ways(rule === "git push" ? "push" : "push origin main")) {
    assert.equal(bash(c, { deny: ["Bash(" + rule + ")"] }).verdict, "deny", rule + " | " + c);
    assert.equal(bash(c, { ask: ["Bash(" + rule + ")"] }).verdict, "ask", rule + " | " + c);
    assert.equal(ps(c, { deny: ["PowerShell(" + rule + ")"] }).verdict, "deny", "PS " + rule + " | " + c);
  }
  const no = (c, o) => assert.equal(bash(c, { deny: ["Bash(git push:*)"] }, o).verdict, "deny", c);
  for (const c of ["GIT_DIR=.git git push", "GIT_DIR=.git GIT_WORK_TREE=. git -C . push", "env GIT_DIR=x git -C . push", "sudo git -C . push", "nice git --no-pager push", "ls && git -C . push", "(git -C . push)", "echo $(git -C . push)", "bash -c 'git -C . push'", "eval 'git -C . push'", "echo . | xargs git -C . push", "O=-C; git $O . push", "git $OPTS push", "git -C \"$PWD\" push", "git-push", "/usr/lib/git-core/git-push origin", "git send-pack o main", "git subtree push --prefix=a o main",
    "git rebase -x 'git push' main", "git rebase --exec='git -C . push' main", "git submodule foreach 'git push'", "git submodule foreach --recursive git -C . push", "git -C . bisect run git push"]) no(c);
  for (const c of ["GIT -C . push", "Git.exe push"]) no(c, { platform: "win32" });
  const exe = "& 'C:\\Program Files\\Git\\cmd\\git.exe' -C . push";
  assert.equal(ps(exe, { deny: ["PowerShell(git push:*)"] }, { parsed: parseOf(exe, [pipeline(exe, [cmdAst(exe, str("'C:\\Program Files\\Git\\cmd\\git.exe'"), str("-C"), str("."), str("push"))])]) }).verdict, "deny");
  for (const c of ["cmd /c git push", "cmd /c git -C . push", "bash -c 'git --no-pager push'", "GIT -C . PUSH"]) assert.equal(ps(c, { deny: ["PowerShell(git push:*)"] }).verdict, "deny", c);
});

test("GO3 an allow rule is never widened: git's options that can run a program still ask", () => {
  const mode = "default", a = (c, r) => bash(c, { allow: [r] }, { mode }).verdict;
  for (const c of ["git -c core.pager=/tmp/x tag v1", "git -c core.sshCommand=x tag v1", "git --exec-path=/tmp/x tag v1", "git --git-dir=/x tag v1", "git -p tag v1", "git -c alias.z=tag z v1", "git --config-env=core.pager=X tag v1"]) assert.equal(a(c, "Bash(git tag *)"), "ask", c);
  for (const c of ["git -c core.pager=/tmp/x status", "git --exec-path=/tmp/x status", "git -c core.fsmonitor=/tmp/x status"]) { assert.equal(a(c, "Bash(git status)"), "ask", c); assert.equal(a(c, "Bash(git status:*)"), "ask", c); }
  assert.equal(ps("git -c core.pager=x tag v1", { allow: ["PowerShell(git tag *)"] }, { mode }).verdict, "ask");
  // (As before: a plain -C with a folder inside, and the command itself.)
  assert.deepEqual(["git tag v1", "git -C sub tag v1"].map((c) => a(c, "Bash(git tag *)")), ["allow", "allow"]);
});

test("GO4 aliases that can be seen: -c, the environment, an earlier git config, the repository's and the person's settings", () => {
  const top = mkdtempSync(join(tmpdir(), "gitrows-")), home = join(top, "home"), repo = join(top, "repo"), sub = join(repo, "sub");
  try {
    for (const d of [home, sub]) mkdirSync(d, { recursive: true });
    const env = { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: "1" }, git = (...a) => execFileSync("git", ["-C", repo, ...a], { env });
    execFileSync("git", ["init", "-q", repo], { env });
    git("config", "alias.p", "push"); git("config", "alias.pf", "-c a.b=c push -f"); git("config", "alias.two", "p"); git("config", "alias.sh", "!f() { git push \"$@\"; }; f"); git("config", "alias.l", "log --oneline"); git("config", "alias.loop", "loop");
    writeFileSync(join(home, ".gitconfig"), "[alias]\n\tmine = push\n[include]\n\tpath = more.cfg\n"); writeFileSync(join(home, "more.cfg"), "[alias]\n\tinc = push origin\n"); writeFileSync(join(top, "x.cfg"), "[alias]\n\text = push\n");
    const gitAlias = (n, w, at) => LG.gitAliasAt(n, w, { cwd: at, home, env });
    const v = (c, deny = "Bash(git push *)", o = {}) => bashDecision(c, { cwd: repo, workdirs: [repo], home, mode: "auto", rules: { allow: ["Bash"], ask: [], deny: [deny] }, gitAlias, ...o }).verdict;
    for (const c of ["git p", "git P origin", "git two", "git pf", "git sh", "git mine", "git inc", "git -C sub p", "cd sub && git p", "cd / && git -C " + repo + " p", "cd / && git --git-dir=" + join(repo, ".git") + " p", "cd / && GIT_DIR=" + join(repo, ".git") + " git p", "git -c include.path=" + join(top, "x.cfg") + " ext", "sudo git --no-pager p"]) assert.equal(v(c), "deny", c);
    assert.equal(v("git pf", "Bash(git push --force *)"), "deny"); assert.notEqual(v("git p", "Bash(git push --force *)"), "deny");
    for (const c of ["git l", "git loop", "git nothing", "git status"]) assert.notEqual(v(c), "deny", c);
    assert.equal(ps("git p", { deny: ["PowerShell(git push *)"] }, { gitAlias: (n, w) => gitAlias(n, w, repo) }).verdict, "deny");
    // (Written in the command itself: no settings needed.)
    const none = { gitAlias: null };
    for (const c of ["git -c alias.x=push x", "git -c alias.X=push x origin", "git -c 'alias.x=!git push' x", "git -c alias.a=b -c alias.b=push a", "git -c alias.x.command=push x", "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.x GIT_CONFIG_VALUE_0=push git x", "export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.x GIT_CONFIG_VALUE_0=push; git x", "V=push git --config-env=alias.x=V x", "git config alias.x push && git x", "git config --global alias.x '!git push' ; git x", "A=push; git -c alias.x=$A x"]) assert.equal(v(c, undefined, none), "deny", c);
    assert.equal(ps("$env:GIT_CONFIG_COUNT=1; $env:GIT_CONFIG_KEY_0='alias.x'; $env:GIT_CONFIG_VALUE_0='push'; git x", { deny: ["PowerShell(git push *)"] }).verdict, "deny");
    assert.equal(ps("git -c alias.x=push x", { deny: ["PowerShell(git push *)"] }).verdict, "deny");
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("GO5 a push that forces, however it says so; a plain push is not one; reset --hard in any place", () => {
  const f = (c, r = "Bash(git push --force *)") => bash(c, { deny: [r] }).verdict;
  for (const c of ["git push -f", "git push -uf origin x", "git push origin --force main", "git push origin +main", "git push --mirror", "git push --force-with-lease=main:abc", "git push --force-if-includes o", "git -C . push origin +main"]) assert.equal(f(c), "deny", c);
  for (const c of ["git push", "git push -u origin feature", "git push --follow-tags", "git push origin a:b", "git -C . push origin main"]) assert.notEqual(f(c), "deny", c);
  for (const c of ["git reset -q --hard", "git reset HEAD~1 --hard", "git -C . reset --har"]) assert.equal(f(c, "Bash(git reset --hard *)"), "deny", c);
  assert.notEqual(f("git reset --soft HEAD~1", "Bash(git reset --hard *)"), "deny");
});

test("GO6 the push card, a GitHub chat's refusals and the secret scan see them too", () => {
  for (const c of ways("push origin x")) {
    assert.ok(LG.aiPushWhy(c), c); assert.equal(LG.plainGitPush(c), true, c); assert.equal(LG.plainGitPush(c + " -f"), false, c);
    assert.match(LG.aiPushRefusedWhy(c + " --force"), /never force/, c); assert.match(LG.aiPushRefusedWhy(c.replace(/x$/, "main")), /main or master/, c);
    assert.equal(gitActionOf(c).push, true, c);
  }
  assert.equal(gitActionOf("git -C '../my dir' push").dir, "../my dir");
  for (const c of ["git status", "git stash push", "git log push", "mygit push", "echo git-push", "legit push", "git -C push status"]) assert.equal(LG.aiPushWhy(c), "", c);
});

test("GO7 what only looks like one stays as it was", () => {
  for (const c of ["git stash push", "git log --grep push", "git -C push status", "git -c a=push status", "git commit -m 'git push'", "echo git -C . push", "git branch push", "git config alias.x push", "git rebase main", "git submodule status"]) assert.notEqual(bash(c, { deny: ["Bash(git push *)"] }).verdict, "deny", c);
  for (const c of ["git checkout main", "git -C . checkout -b x", "git -C . status"]) assert.notEqual(bash(c, { deny: ["Bash(git checkout -- *)", "Bash(git push *)"] }).verdict, "deny", c);
});

test("GO8 the page: the git push row fits a waiting card for each way of writing it, and no other row's", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), i = src.indexOf("  const permNorm ="), j = src.indexOf("  /** The cards waiting in the chats");
  const fits = new Function(src.slice(i, j) + "; return permRowFitsCard;")();
  for (const [shell, tool] of [["Bash", "bash"], ["PowerShell", "powershell"]]) {
    const row = CMD_ROWS.find((r) => r.shell === shell && /git-push$/.test(r.id)), add = CMD_ROWS.find((r) => r.shell === shell && /git-commit$/.test(r.id));
    for (const c of ways("push origin x")) { assert.equal(fits(row, { tool, lines: [c] }, CMD_ROWS), true, c); assert.equal(fits(add, { tool, lines: [c] }, CMD_ROWS), false, c); }
    for (const c of ["git -C push status", "legit push", "git stash push"]) assert.equal(fits(row, { tool, lines: [c] }, CMD_ROWS), false, c);
  }
});
