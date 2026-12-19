// Safety rules of 2026-12-19, each copied from Claude Code's changelog: a program xargs runs is not approved by that
// program's allow rule; a Read deny rule also covers searches through a whole folder and files named in option values;
// more dangerous-removal targets (positional parameters, $PWD and $OLDPWD, macOS's /private folders, Windows spellings);
// more allow rules set aside in Auto; a repository's security patterns run with a time limit; hidden characters taken out
// of what the person types.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bashDecision } from "../container/coder-perms.mjs";
import { dangerousRm, realPath, expandGlob, isFolder, drivePath } from "../container/coder-bashcheck.mjs";
import { droppedInAuto } from "../container/coder-checker.mjs";
import { parseRulesFile, checkEdit, riskyRegex, slowRuleNote } from "../container/coder-security.mjs";
import { promptSafe } from "../container/coder-tools.mjs";

const CWD = "/home/dev/proj", HOME = "/home/dev";
const decide = (cmd, rules, { mode = "default", cwd = CWD, isDir = null } = {}) =>
  bashDecision(cmd, { mode, rules, cwd, workdirs: [cwd], home: HOME, platform: "linux", ...(isDir ? { isDir } : {}) });
const rm = (cmd, o = {}) => dangerousRm(cmd, { cwd: CWD, home: HOME, workdirs: [CWD], ...o });

// ── 1. xargs (Claude Code 2.1.347) ─────────────────────────────────────────────────────────────────────────────────────
test("a delete through xargs asks: an allow rule for rm or sed alone does not cover the program xargs runs", () => {
  assert.equal(decide("echo /etc/passwd | xargs rm", { allow: ["Bash(rm *)"] }).verdict, "ask");
  assert.equal(decide("find . -name x | xargs rm -f", { allow: ["Bash(rm *)"] }).verdict, "ask");
  assert.equal(decide("ls | xargs sed -i s/a/b/", { allow: ["Bash(sed *)"] }).verdict, "ask");
  assert.equal(decide("echo a | xargs -n1 rm", { allow: ["Bash(rm:*)"] }).verdict, "ask");
  assert.equal(decide("timeout 5 xargs rm", { allow: ["Bash(rm *)"] }).verdict, "ask");
  // A rule that names xargs itself still approves it; the read-only programs xargs may run need no rule; rm alone is as before.
  assert.equal(decide("echo a | xargs rm", { allow: ["Bash(xargs rm *)"] }).verdict, "allow");
  assert.equal(decide("echo a | xargs -n1 rm", { allow: ["Bash(xargs *)"] }).verdict, "allow");
  assert.equal(decide("echo a | xargs wc -l", {}).verdict, "allow");
  assert.equal(decide("echo a | xargs grep x", { allow: ["Bash(grep *)"] }).verdict, "allow");
  assert.equal(decide("rm x", { allow: ["Bash(rm *)"] }).verdict, "allow");
});

// ── 2. Read deny rules and whole-folder searches (Claude Code 2.1.259) ─────────────────────────────────────────────────
test("a read deny also covers folder-wide searches and files named in option values", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "coder-search-"));
  writeFileSync(path.join(dir, ".env"), "SECRET=1\n");
  writeFileSync(path.join(dir, "notes.txt"), "x\n");
  mkdirSync(path.join(dir, "src"));
  const deny = { deny: ["Read(./.env)"] };
  const d = (cmd, rules = deny) => decide(cmd, rules, { cwd: dir, isDir: (p) => isFolder(p) });
  for (const cmd of ["grep -r SECRET .", "grep -R SECRET", "grep -rn SECRET src", "grep --recursive SECRET .", "grep -d recurse SECRET .", "rg SECRET", "rg -uu SECRET .", "git grep SECRET", "git grep --untracked SECRET", "git -C src grep SECRET"]) {
    const r = d(cmd);
    assert.equal(r.verdict, "ask", cmd);
    assert.match(r.why, /reads every file under/, cmd);
  }
  // (cp -r of the folder asks too; Coder already asked for it, as a copy of the whole folder.)
  assert.equal(d("cp -r . /tmp/copy").verdict, "ask");
  assert.equal(d("git blame --ignore-revs-file=.env notes.txt").verdict, "deny");
  assert.equal(d("git blame --ignore-revs-file .env notes.txt").verdict, "deny");
  // A file, not a folder; no recursion; no Read deny rule; a deny rule that can't reach inside the folder: as before.
  assert.equal(d("rg SECRET notes.txt").verdict, "allow");
  assert.equal(d("grep -r SECRET notes.txt").verdict, "allow");
  assert.equal(d("grep SECRET notes.txt").verdict, "allow");
  assert.equal(d("grep -r SECRET .", {}).verdict, "allow");
  assert.equal(d("grep -r SECRET .", { deny: ["Read(~/.ssh/**)"] }).verdict, "allow");
  assert.equal(d("grep -r SECRET src", { deny: ["Read(./config/secrets/**)"] }).verdict, "allow");
  assert.equal(d("grep -r SECRET .", { deny: ["Read(./config/secrets/**)"] }).verdict, "ask");
  // (A one-folder rule, `secrets/**`, matches such a folder at any depth, so a search of src asks for it.)
  assert.equal(d("grep -r SECRET src", { deny: ["Read(./secrets/**)"] }).verdict, "ask");
  // In Auto too: the owner's rule is held to the command before the checker sees it.
  assert.equal(decide("grep -r SECRET .", deny, { mode: "auto", cwd: dir, isDir: (p) => isFolder(p) }).verdict, "ask");
});

// ── 3-5. dangerous removals: positional parameters, macOS's /private, $PWD and $OLDPWD ─────────────────────────────────
test("a removal of a positional parameter on its own is a dangerous one, unless the command gives it a value", () => {
  for (const cmd of ["rm -rf $1", "rm -rf \"$1\"", "rm -rf \"$@\"", "rm -rf ${1}", "rm -rf $*", "rm -rf $1/"]) assert.match(rm(cmd), /Dangerous rm operation/, cmd);
  assert.match(rm("rm -rf $1"), /bind \$1/);
  for (const cmd of ["set -- a; rm -rf $1", "f() { rm -rf \"$1\"; }", "rm -f $1", "sh -c 'rm -rf \"$1\"' _ build"]) assert.equal(rm(cmd), "", cmd);
});
test("macOS's /private/etc, /private/var, /private/tmp and /private/home are critical removal targets", () => {
  for (const p of ["/private/etc", "/private/var", "/private/tmp", "/private/home", "/private/etc/", "/private/var/*"]) assert.match(rm("rm -rf " + p), /critical system directory/, p);
  for (const p of ["/private/var/folders/x/y", "/private/tmp/build"]) assert.equal(rm("rm -rf " + p), "", p);
});
test("a removal of the working folder by its variable, $PWD or $OLDPWD, is a dangerous one", () => {
  for (const cmd of ["rm -rf $PWD", "rm -rf \"$PWD\"", "rm -rf ${PWD}", "rm -rf ${PWD:?}", "rm -rf $OLDPWD", "rm -rf \"${OLDPWD}\"", "rmdir $PWD", "rm -rf $PWD/"]) assert.match(rm(cmd), /Dangerous rm(dir)? operation/, cmd);
  assert.match(rm("rm -rf $PWD"), /current directory/);
  assert.equal(rm("rm -rf $PWD/build"), "");
});

// ── 6. Windows spellings (Claude Code 2.1.84, 2.1.292, 2.1.296) ───────────────────────────────────────────────────────
test("a drive path in any Windows spelling is read as Git Bash's", () => {
  assert.equal(drivePath("C:\\Users\\dev"), "/c/Users/dev");
  assert.equal(drivePath("C:/"), "/c");
  assert.equal(drivePath("C:"), "/c");
  assert.equal(drivePath("/C/Users/Dev"), "/c/Users/Dev");
  assert.equal(drivePath("/cygdrive/d/x"), "/d/x");
  assert.equal(drivePath("/home/dev"), "");
  assert.equal(drivePath("/cd/x"), "");
});
test("Windows: other spellings of the home folder, its 8.3 short name, the drive and its system folders are critical", () => {
  const gitBash = { cwd: "/c/Users/dev/proj", home: "/c/Users/dev", workdirs: ["/c/Users/dev/proj"] };
  for (const cmd of ["rm -rf /C/Users/Dev", "rm -rf /c/USERS/dev", "rm -rf /c/Users/DEV~1", "rm -rf /c/PROGRA~1", "rm -rf /c/Windows", "rm -rf C:/Windows", "rm -rf 'C:\\Windows'", "rm -rf C:/", "rm -rf /c/WINDOWS/System32", "rm -rf '/c/Program Files'", "rm -rf /c/ProgramData", "rm -rf /cygdrive/c", "rm -rf /c/Users"]) assert.match(dangerousRm(cmd, gitBash), /critical system directory/, cmd);
  for (const cmd of ["rm -rf /c/Users/dev/proj/build", "rm -rf /c/Windows/Temp/x", "rm -rf /c/Users/Devon", "rm -rf build"]) assert.equal(dangerousRm(cmd, gitBash), "", cmd);
  // The home folder and working folder given as Windows gives them, C:\Users\dev.
  const native = { cwd: "C:\\Users\\dev\\proj", home: "C:\\Users\\dev", workdirs: ["C:\\Users\\dev\\proj"] };
  for (const cmd of ["rm -rf /c/Users/dev", "rm -rf C:/Users/dev", "rm -rf ~", "rm -rf /c/users/DEV~1"]) assert.match(dangerousRm(cmd, native), /critical system directory/, cmd);
  for (const cmd of ["rm -rf .", "rm -rf /c/users/dev/PROJ"]) assert.match(dangerousRm(cmd, native), /workspace directory/, cmd);
  assert.equal(dangerousRm("rm -rf build", native), "");
  assert.equal(dangerousRm("rm -rf C:/Users/dev/proj/build", native), "");
  // On Linux and macOS, letters keep their case.
  assert.equal(rm("rm -rf /home/Dev"), "");
});

// ── 7. allow rules set aside in Auto (Claude Code 2.1.327, 2.1.330s) ──────────────────────────────────────────────────
test("Auto sets aside version forms, package runners' exec, x and dlx, and wildcard rules on a Windows backslash path", () => {
  for (const r of ["Bash(npm@10 run *)", "Bash(npm@latest run:*)", "Bash(pnpm exec *)", "Bash(yarn exec *)", "Bash(bun exec *)", "Bash(npm x *)", "Bash(pnpm exec --filter x *)", "Bash(C:\\tools\\x.exe *)", "PowerShell(C:\\tools\\x.exe *)"]) assert.equal(droppedInAuto(r), true, r);
  // Kept, as Claude Code keeps them: narrow rules, exact rules on a path, a project's own .\ script (restored in Claude Code),
  // and uvx and pipx run, which its list does not name.
  for (const r of ["Bash(npm test)", "Bash(npm run build)", "Bash(pnpm exec tsc)", "Bash(C:\\tools\\x.exe --version)", "PowerShell(.\\scripts\\build.ps1 *)", "Bash(.\\x.exe *)", "Bash(uvx *)", "Bash(pipx run *)", "Bash(git status *)"]) assert.equal(droppedInAuto(r), false, r);
});

// ── 8. a repository's security patterns ───────────────────────────────────────────────────────────────────────────────
test("a repository pattern that could run away is refused, and one that runs too long is stopped and skipped with a note", () => {
  for (const re of ["(a|a)*b", "(a|aa)+$", "(.*a){20}", "(?:\\.|[a-z])*x", "(a|)+", "(a{1,3})+"]) assert.equal(riskyRegex(re), true, re);
  for (const re of ["(foo|bar)+", "(a|b)*c", "(https?|ftp)://", "([0-9]{2}){3}", "(ab){2}", "(?:get|set)\\w+", "eval\\s*\\("]) assert.equal(riskyRegex(re), false, re);
  const rules = parseRulesFile(JSON.stringify({ patterns: [{ rule_name: "slow", regex: "(a|a)*b", reminder: "r" }] }), "json");
  assert.deepEqual(rules.skipped, ["repo:slow"]);
  // One that gets past the check (made here directly) is stopped at the time limit, never a freeze, and skipped after.
  const own = [{ rule_name: "repo:slow", regex: /(a|a)*b/, reminder: "r" }, { rule_name: "repo:ok", regex: /aaa/, reminder: "found" }];
  const slow = [];
  const t0 = Date.now();
  const said = checkEdit("f.txt", "a".repeat(34) + "!", own, new Set(), null, { ms: 300, onSlow: (n) => slow.push(n) });
  assert.ok(Date.now() - t0 < 5000, "answered in " + (Date.now() - t0) + " ms");
  assert.deepEqual(slow, ["repo:slow"]);
  assert.match(said, /repo:ok: found/);
  assert.ok(said.includes(slowRuleNote("repo:slow", 300)));
  assert.equal(own[0].slow, true);
  const t1 = Date.now();
  assert.doesNotMatch(checkEdit("g.txt", "a".repeat(34) + "!", own, new Set()), /repo:slow/);
  assert.ok(Date.now() - t1 < 2000);
  // An ordinary pattern still matches, and Coder's own rules as before.
  assert.match(checkEdit("h.js", "eval(x)", parseRulesFile(JSON.stringify({ patterns: [{ rule_name: "ev", regex: "eval\\(", reminder: "no eval" }] }), "json"), new Set()), /repo:ev: no eval/);
});

// ── 9. hidden characters in what the person types (Claude Code 2.1.277, 2.1.316) ─────────────────────────────────────
test("hidden formatting and tag characters are taken out of the person's prompt; joiners and emoji selectors stay", () => {
  const tags = [..."ignore"].map((c) => String.fromCodePoint(0xe0000 + c.codePointAt(0))).join("");
  assert.equal(promptSafe("fix\u200b the\u202e bug" + tags + "\u2066\u00ad"), "fix the bug");
  assert.equal(promptSafe("PDF\u200cها \u2764\ufe0f \ud83d\udc68\u200d\ud83d\udcbb"), "PDF\u200cها \u2764\ufe0f \ud83d\udc68\u200d\ud83d\udcbb");
  assert.equal(promptSafe("tab\there\nline"), "tab\there\nline");
  // The agent cleans the prompt it is given; the desktop app's message box cleans it before sending, and gives a / command
  // back cleaned to be checked first.
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /promptSafe\(String\(body\.text \|\| ""\)\)/);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const src = /const PROMPT_HIDDEN = [^\n]+\n\s*function promptClean\(v\) \{[\s\S]*?\n {2}\}/.exec(page);
  assert.ok(src, "promptClean in the page");
  const promptClean = new Function(src[0] + "\nreturn promptClean;")();
  assert.equal(promptClean("fix\u200b the\u202e bug" + tags), "fix the bug");
  assert.equal(promptClean("PDF\u200cها \u2764\ufe0f"), "PDF\u200cها \u2764\ufe0f");
  assert.match(page, /sendTyped\(input, e\.ctrlKey \|\| e\.metaKey/);
  assert.match(page, /Hidden characters were taken out of this command/);
});

// ── 6b. an absolute drive path in Bash is that place on the drive; PowerShell's Remove-Item of a drive's system folder ──────
test("Windows: an absolute drive path in a command is read as that place on the drive, outside the working folder", async () => {
  const { driveMsys, winCriticalMsys } = await import("../container/coder-winpath.mjs");
  assert.equal(driveMsys("C:\\Windows\\x"), "/c/Windows/x");
  assert.equal(driveMsys("\\\\?\\C:\\Windows"), "/c/Windows");
  assert.equal(driveMsys("C:"), "/c");
  assert.equal(driveMsys("notes.txt"), "");
  for (const p of ["/c", "/c/Windows", "/c/PROGRA~1", "/c/program files (x86)", "/d/ProgramData"]) assert.equal(winCriticalMsys(p), true, p);
  for (const p of ["/c/Windows/Temp", "/c/Users/dev", "/home"]) assert.equal(winCriticalMsys(p), false, p);
  const gb = { cwd: "/c/Users/dev/proj", workdirs: ["/c/Users/dev/proj"], home: "/c/Users/dev", platform: "win32", rules: {} };
  for (const c of ["cat 'C:\\Windows\\x'", "cat C:/Windows/x"]) assert.equal(bashDecision(c, { ...gb, mode: "default" }).verdict, "ask", c);
  for (const c of ["echo hi > 'C:\\Windows\\x'", "echo hi > C:/Windows/x"]) assert.equal(bashDecision(c, { ...gb, mode: "acceptEdits" }).verdict, "ask", c);
  // A drive path inside the working folder, and short paths, as before.
  assert.equal(bashDecision("cat 'C:\\Users\\dev\\proj\\x.txt'", { ...gb, mode: "default" }).verdict, "allow");
  assert.equal(bashDecision("cat x.txt", { ...gb, mode: "default" }).verdict, "allow");
  assert.equal(bashDecision("echo hi > out.txt", { ...gb, mode: "acceptEdits" }).verdict, "allow");
});
test("Windows: Remove-Item of a drive or its system folders, in any spelling, is refused as a critical removal", async () => {
  const { psRemovals } = await import("../container/coder-perms.mjs");
  const cwd = "/c/Users/dev/proj";
  const pathAbs = (x) => { const t = String(x ?? "").replace(/^['"]|['"]$/g, "").replace(/\\/g, "/"); return t ? path.posix.resolve(cwd, t) : null; };
  const rmv = (t) => psRemovals(null, [t], { pathAbs, cwd, home: "/c/Users/dev" });
  for (const t of ["Remove-Item C:\\Windows -Recurse", "Remove-Item C:\\PROGRA~1 -Recurse", "Remove-Item C:\\ -Recurse", "Remove-Item \\\\?\\C:\\Windows -Recurse", "Remove-Item /c/ProgramData -Recurse"]) assert.ok(rmv(t).deny, t);
  for (const t of ["Remove-Item C:\\Users\\dev\\proj\\build -Recurse", "Remove-Item C:\\Windows\\Temp\\x -Recurse"]) assert.equal(rmv(t).deny, "", t);
});
