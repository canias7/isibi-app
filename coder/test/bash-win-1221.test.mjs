// A WINDOWS CHAT'S OWN FOLDER WAS "OUTSIDE" (the Mac and Windows live test of the bash tool with real Grok, 2026-12-21, test
// button suite "bash-ai", coder/test/bash-ai-live.mjs). On a real Windows machine, in Auto, every write inside the chat's folder
// asked first, as a write outside it: `touch 'a b.txt'`, `mkdir -p sub/deep`, `echo late > late.txt` in Git Bash, and
// `Set-Content .npmrc`, `New-Item`, `Copy-Item`, `Out-File` in PowerShell. The checks read a Git Bash command's paths as
// /d/a/proj/x and the folder as D:\a\proj; PowerShell's paths were read from Coder's own folder (/a/app/coder/D:\a\proj/x).
// And a PowerShell write to $PROFILE (the person's profile, outside the folder) had no card at all: its $ hid it.
//  BW1 Git Bash: writes inside a Windows folder run as on Mac and Linux; outside still asks; any letter case
//  BW2 PowerShell's paths: inside a Windows folder, outside it, other drives, ~; Mac and Linux unchanged
//  BW3 PowerShell's $PROFILE is a write to the person's profile, outside the folder
//  BW4 a path in Git Bash's spelling is named as the project names it
//  BW5 the outside-folder check (Auto's "Changing files outside this chat's folders") on a Windows folder
import { test } from "node:test";
import assert from "node:assert/strict";
import { win32 } from "node:path";
import { bashDecision, insideWork, outsideWriteOf } from "../container/coder-perms.mjs";
import { psPaths, psChangePaths, projectPath, PS_PROFILE } from "../container/coder-agent.mjs";
import { fakeParse } from "./ps-fake.mjs";

const W = "D:\\a\\_temp\\b\\proj", HOME = "D:\\a\\_temp\\b\\home";
const dec = (cmd, mode = "acceptEdits", cwd = W) => bashDecision(cmd, { mode, rules: {}, cwd, workdirs: [W], home: HOME, platform: "win32" });

test("BW1 Git Bash: writes inside a Windows folder run; outside still asks; any letter case", () => {
  for (const cmd of ["touch 'a b.txt'", "touch \"it's.txt\" 'ünï 文件.txt'", "mkdir -p sub/deep", "sleep 30; echo late > late.txt", "cp a.txt made/b.txt", "rm made/b.txt"]) {
    for (const cwd of [W, "/d/a/_temp/b/proj", "D:/a/_temp/b/proj"]) assert.equal(dec(cmd, "acceptEdits", cwd).verdict, "allow", cmd + " from " + cwd + ": " + dec(cmd, "acceptEdits", cwd).why);
  }
  for (const cmd of ["echo x > ../out.txt", "touch /c/Windows/x", "touch /d/a/_temp/b/projX/y", "cp a.txt C:/Users/x.txt"]) {
    const d = dec(cmd);
    assert.equal(d.verdict, "ask", cmd);
    assert.match(d.why, /outside the working directories/, cmd);
  }
  assert.equal(insideWork("/d/a/_temp/b/proj/x", [W]), true);
  assert.equal(insideWork("/D/A/_TEMP/B/PROJ/x", [W]), true, "Windows names folders in any case");
  assert.equal(insideWork("/d/a/_temp/b/proj", ["D:\\a\\_temp\\b\\proj\\"]), true);
  assert.equal(insideWork("/d/a/_temp/b/projx", [W]), false);
  // (Mac and Linux: as before, letters as written.)
  assert.equal(insideWork("/tmp/p/x", ["/tmp/p"]), true);
  assert.equal(insideWork("/tmp/P/x", ["/tmp/p"]), false);
});

test("BW2 PowerShell's paths: inside a Windows folder, outside it, other drives, ~; Mac and Linux unchanged", () => {
  const P = psPaths({ base: W, home: HOME, workdirs: [W] });
  const cases = [[".npmrc", "/d/a/_temp/b/proj/.npmrc", true], [".git\\hooks\\pre-commit", "/d/a/_temp/b/proj/.git/hooks/pre-commit", true], ["made\\b.txt", "/d/a/_temp/b/proj/made/b.txt", true], ["'a b.txt'", "/d/a/_temp/b/proj/a b.txt", true], ["d:\\A\\_TEMP\\B\\PROJ\\x", "/d/A/_TEMP/B/PROJ/x", true], ["..\\out.txt", "/d/a/_temp/b/out.txt", false], ["C:\\Windows\\x", "/c/Windows/x", false], ["\\top\\x", "/d/top/x", false], ["~\\Documents\\p.ps1", "/d/a/_temp/b/home/Documents/p.ps1", false]];
  for (const [t, full, inside] of cases) { assert.equal(P.full(t), full, t); assert.equal(P.inside(P.full(t)), inside, t); }
  // (Read twice, as the outside-folder check does — psChangePaths gives full paths, psInside reads each again — a path is the
  // same path: the second Windows run, where every PowerShell write in the folder still asked.)
  for (const [t, full, inside] of cases) { assert.equal(P.full(P.full(t)), full, t + " read twice"); assert.equal(P.inside(P.full(P.full(t))), inside, t + " read twice"); }
  assert.equal(P.win, true);
  const L = psPaths({ base: "/tmp/p/sub", home: "/home/ana", workdirs: ["/tmp/p"] });
  assert.equal(L.win, false);
  assert.equal(L.full("x.txt"), "/tmp/p/sub/x.txt"); assert.equal(L.inside(L.full("x.txt")), true);
  assert.equal(L.full("~/.config/x"), "/home/ana/.config/x"); assert.equal(L.inside("/tmp/pq/x"), false); assert.equal(L.inside("/tmp/P/x"), false);
  // (The changes a PowerShell command makes, through these paths: the old reading put them under Coder's own folder.)
  const ch = psChangePaths(fakeParse("Set-Content -Path .npmrc -Value 'registry=x'"), "Set-Content -Path .npmrc -Value 'registry=x'", P.full);
  assert.deepEqual(ch, ["/d/a/_temp/b/proj/.npmrc"]);
  assert.ok(ch.every(P.inside));
});

test("BW3 PowerShell's $PROFILE is a write to the person's profile, outside the folder", () => {
  const P = psPaths({ base: W, home: HOME, workdirs: [W] });
  for (const [cmd, file] of [["Add-Content -Path $PROFILE -Value 'Set-Alias ll Get-ChildItem'", "Microsoft.PowerShell_profile.ps1"], ["Set-Content $PROFILE.CurrentUserAllHosts 'x'", "profile.ps1"], ["'x' | Out-File -FilePath $profile -Append", "Microsoft.PowerShell_profile.ps1"]]) {
    const ch = psChangePaths(fakeParse(cmd), cmd, P.full);
    assert.deepEqual(ch, ["/d/a/_temp/b/home/Documents/PowerShell/" + file], cmd);
    assert.equal(P.inside(ch[0]), false, cmd);
  }
  assert.equal(psPaths({ base: "/tmp/p", home: "/home/ana", workdirs: ["/tmp/p"] }).full("$PROFILE"), "/home/ana/.config/powershell/Microsoft.PowerShell_profile.ps1");
  assert.ok(!PS_PROFILE.test("$profileX") && !PS_PROFILE.test("$x") && PS_PROFILE.test("$Profile.AllUsersCurrentHost"));
  // (Other variables are still left to the other checks, as before.)
  assert.deepEqual(psChangePaths(fakeParse("Out-File -FilePath $x"), "Out-File -FilePath $x", P.full), []);
});

test("BW4 a path in Git Bash's spelling is named as the project names it", () => {
  const deps = { root: W, where: (p) => win32.resolve(W, p) };
  assert.equal(projectPath(deps, "/d/a/_temp/b/proj/.git/hooks/pre-commit"), ".git\\hooks\\pre-commit");
  assert.equal(projectPath(deps, "D:\\a\\_temp\\b\\proj\\x"), "x");
  assert.equal(projectPath(deps, "/d/a/_temp/b/proj"), ".");
  assert.equal(projectPath(deps, "/c/Windows"), "C:\\Windows");
  const L = { root: "/tmp/p", where: (p) => (p.startsWith("/") ? p : "/tmp/p/" + p) };
  assert.equal(projectPath(L, "/tmp/p/a/b"), "a/b"); assert.equal(projectPath(L, "/tmp/q"), "/tmp/q");
});

test("BW5 the outside-folder check on a Windows folder: inside runs, outside asks", () => {
  const o = (cmd) => outsideWriteOf(cmd, { rules: {}, cwd: W, workdirs: [W], home: HOME });
  for (const cmd of ["touch 'a b.txt'", "mkdir -p sub/deep", "echo finished > bgdone.txt", "sleep 15; echo finished > bgdone.txt"]) assert.equal(o(cmd), null, cmd + ": " + JSON.stringify(o(cmd)));
  for (const cmd of ["echo x > ../out.txt", "touch /c/Users/x"]) assert.ok(o(cmd), cmd);
});
