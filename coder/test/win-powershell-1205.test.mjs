// WINDOWS: GIT BASH AND POWERSHELL (2026-12-05, the owner approved building the PowerShell gaps; rows P2 to P43 and B95 to
// B97 of the Bash and PowerShell comparison). What is here runs on Linux:
//   - the Windows logic as plain functions, given a made-up Program Files tree on this disk and stand-in pwsh.exe and
//     powershell.exe files (W1 to W9);
//   - the real local runner told it is on Windows (W10 to W13): which tools it offers and what Coder is told;
//   - the start with no bash, for real, when a real PowerShell 7 is on this machine (W14 to W16: CODER_TEST_PWSH, or `pwsh`
//     on PATH, as on GitHub's Linux runners; skipped when there is none).
// Real Windows is tried by .github/workflows/test-windows.yml, which runs coder/test/win-real-1205.wintest.mjs there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, posix, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import * as W from "../container/coder-winshell.mjs";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as PS from "../container/coder-ps.mjs";
import * as H from "../container/coder-hooks.mjs";
import { ownScript, ownDirect } from "../container/coder-own.mjs";
import { localShellNote, localSystem, CODER_SYSTEM } from "../container/coder-agent.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(here, "..", rel), "utf8");
const SERVER = read("container/server.mjs");
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === "EPERM"); } };
/** These use this disk's own paths and a Linux runner: on a real Windows machine win-real-1205.wintest.mjs does the real thing. */
const nix = process.platform === "win32" ? { skip: "a stand-in test for Mac and Linux machines; real Windows runs win-real-1205.wintest.mjs" } : {};

/** Windows paths, answered from a list: `exists` for a made-up Windows disk. */
const disk = (...files) => { const set = new Set(files.map((f) => f.toLowerCase())); return (p) => set.has(String(p).toLowerCase()); };
const PF = "C:\\Program Files", PF86 = "C:\\Program Files (x86)";
const WINENV = { ProgramFiles: PF, "ProgramFiles(x86)": PF86, SystemRoot: "C:\\Windows", LOCALAPPDATA: "C:\\Users\\ana\\AppData\\Local", USERPROFILE: "C:\\Users\\ana" };
const SYS_PS = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";

// ── W1: Git Bash ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("W1 Git Bash is found the reference app's way: the path the person set, the default folders, then the git on PATH", () => {
  const std = PF + "\\Git\\bin\\bash.exe";
  // The default install locations, both of them.
  assert.deepEqual(W.findGitBash({ env: WINENV, exists: disk(std) }), { path: std, from: "default", warning: "" });
  assert.equal(W.findGitBash({ env: WINENV, exists: disk(PF86 + "\\Git\\bin\\bash.exe") }).path, PF86 + "\\Git\\bin\\bash.exe");
  // B96: the git on PATH, and the bin\bash.exe of that Git (cmd\git.exe, or mingw64\bin\git.exe).
  const d = "D:\\Tools\\Git";
  assert.deepEqual(W.findGitBash({ env: { ...WINENV, PATH: "C:\\x;" + d + "\\cmd" }, exists: disk(d + "\\cmd\\git.exe", d + "\\bin\\bash.exe") }), { path: d + "\\bin\\bash.exe", from: "git", warning: "" });
  assert.equal(W.findGitBash({ env: { ...WINENV, Path: d + "\\mingw64\\bin" }, exists: disk(d + "\\mingw64\\bin\\git.exe", d + "\\bin\\bash.exe") }).path, d + "\\bin\\bash.exe", "Windows' own spelling, Path");
  // ... but never a git a project placed there: in the folder the app started from, or below it under node_modules or a venv.
  const proj = "C:\\dev\\env\\myproject";
  assert.equal(W.findGitBash({ env: { ...WINENV, PATH: proj + "\\Git\\cmd" }, cwd: proj, exists: disk(proj + "\\Git\\cmd\\git.exe", proj + "\\Git\\bin\\bash.exe") }).path, proj + "\\Git\\bin\\bash.exe", "below the folder, no node_modules or venv in between: taken");
  assert.equal(W.findGitBash({ env: { ...WINENV, PATH: proj + "\\node_modules\\git\\cmd" }, cwd: proj, exists: disk(proj + "\\node_modules\\git\\cmd\\git.exe", proj + "\\node_modules\\git\\bin\\bash.exe") }).path, "", "under node_modules: skipped");
  assert.equal(W.findGitBash({ env: { ...WINENV, PATH: proj + "\\.venv\\Git\\cmd" }, cwd: proj, exists: disk(proj + "\\.venv\\Git\\cmd\\git.exe", proj + "\\.venv\\Git\\bin\\bash.exe") }).path, "", "under a virtual-environment folder: skipped");
  assert.equal(W.findGitBash({ env: { ...WINENV, PATH: proj }, cwd: proj, exists: disk(proj + "\\git.exe", "C:\\dev\\env\\bin\\bash.exe") }).path, "", "a git in the start folder itself: skipped");
  // B97: the setting, Coder's name first, then the reference app's.
  const mine = "E:\\Portable\\Git\\bin\\bash.exe";
  assert.deepEqual(W.findGitBash({ env: { ...WINENV, CODER_GIT_BASH_PATH: mine }, exists: disk(mine, std) }), { path: mine, from: "override", warning: "" });
  assert.equal(W.findGitBash({ env: { ...WINENV, CLAUDE_CODE_GIT_BASH_PATH: mine }, exists: disk(mine, std) }).path, mine);
  assert.equal(W.findGitBash({ env: { ...WINENV, CODER_GIT_BASH_PATH: mine, CLAUDE_CODE_GIT_BASH_PATH: "E:\\other\\bash.exe" }, exists: disk(mine, "E:\\other\\bash.exe") }).path, mine, "Coder's own name wins");
  // A path that does not exist, or a file not named bash.exe, sh.exe, bash or sh: passed over, looked for as if unset, and said.
  const gone = W.findGitBash({ env: { ...WINENV, CODER_GIT_BASH_PATH: "E:\\nope\\bash.exe" }, exists: disk(std) });
  assert.equal(gone.path, std); assert.match(gone.warning, /does not exist/);
  const launcher = W.findGitBash({ env: { ...WINENV, CODER_GIT_BASH_PATH: PF + "\\Git\\git-bash.exe" }, exists: disk(PF + "\\Git\\git-bash.exe", std) });
  assert.equal(launcher.path, std); assert.match(launcher.warning, /not a file named bash\.exe, sh\.exe, bash or sh/);
  assert.equal(W.findGitBash({ env: { ...WINENV, CODER_GIT_BASH_PATH: "E:\\G\\bin\\sh.exe" }, exists: disk("E:\\G\\bin\\sh.exe") }).from, "override");
  // Coder's own extra place, looked at last: Git installed for one user.
  assert.equal(W.findGitBash({ env: WINENV, exists: disk(WINENV.LOCALAPPDATA + "\\Programs\\Git\\bin\\bash.exe") }).from, "user");
  assert.deepEqual(W.findGitBash({ env: WINENV, exists: () => false }), { path: "", from: "", warning: "" });
});

// ── W2: PowerShell ────────────────────────────────────────────────────────────────────────────────────────────────────
test("W2 PowerShell: pwsh.exe (7) first, then Windows PowerShell 5.1, System32's own before one on PATH; on a Mac, pwsh on PATH and in Homebrew's folder", () => {
  const p7 = PF + "\\PowerShell\\7\\pwsh.exe";
  assert.deepEqual(W.findPowerShell({ platform: "win32", env: { ...WINENV, PATH: "C:\\a;D:\\ps" }, exists: disk("D:\\ps\\pwsh.exe", p7, SYS_PS) }), { path: "D:\\ps\\pwsh.exe", edition: "core", from: "PATH" });
  assert.deepEqual(W.findPowerShell({ platform: "win32", env: { ...WINENV, PATH: "C:\\a" }, exists: disk(p7, SYS_PS) }), { path: p7, edition: "core", from: "standard" }, "the MSI's folder, not on PATH");
  assert.equal(W.findPowerShell({ platform: "win32", env: WINENV, exists: disk(WINENV.LOCALAPPDATA + "\\Microsoft\\WindowsApps\\pwsh.exe", SYS_PS) }).edition, "core", "the Microsoft Store's");
  assert.equal(W.findPowerShell({ platform: "win32", env: WINENV, exists: disk(WINENV.USERPROFILE + "\\.dotnet\\tools\\pwsh.exe") }).edition, "core", "the .NET global tool's");
  assert.deepEqual(W.findPowerShell({ platform: "win32", env: { ...WINENV, PATH: "C:\\evil" }, exists: disk("C:\\evil\\powershell.exe", SYS_PS) }), { path: SYS_PS, edition: "desktop", from: "System32" }, "System32's wins over one earlier on PATH");
  assert.deepEqual(W.findPowerShell({ platform: "win32", env: { ...WINENV, PATH: "C:\\odd" }, exists: disk("C:\\odd\\powershell.exe") }), { path: "C:\\odd\\powershell.exe", edition: "desktop", from: "PATH" });
  assert.equal(W.findPowerShell({ platform: "win32", env: WINENV, exists: () => false }), null);
  // Mac and Linux: PowerShell 7 only, on PATH, then the usual places (P5: Homebrew's on an Apple Silicon Mac).
  assert.deepEqual(W.findPowerShell({ platform: "darwin", env: { PATH: "/usr/bin:/bin" }, exists: (p) => p === "/opt/homebrew/bin/pwsh" }), { path: "/opt/homebrew/bin/pwsh", edition: "core", from: "standard" });
  assert.deepEqual(W.findPowerShell({ platform: "linux", env: { PATH: "/home/ana/tools:/usr/bin" }, exists: (p) => p === "/home/ana/tools/pwsh" }), { path: "/home/ana/tools/pwsh", edition: "core", from: "PATH" });
  assert.equal(W.findPowerShell({ platform: "linux", env: { PATH: "/usr/bin" }, exists: () => false }), null);
});

// ── W3: the plan ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("W3 which tools a chat gets: Windows with Git Bash, both (PowerShell first); without, PowerShell alone; =0 turns it off; neither, a clear message; a Bash deny rule's effect", () => {
  const ps7 = { path: "C:\\ps\\pwsh.exe", edition: "core" }, ps5 = { path: SYS_PS, edition: "desktop" };
  // P4, P9: with Git Bash, both tools, PowerShell the primary shell; `!` commands and hooks stay in bash.
  const both = W.shellPlan({ platform: "win32", bash: "C:\\Git\\bin\\bash.exe", ps: ps7 });
  assert.deepEqual(both.tools, { bash: true, powershell: true });
  assert.equal(both.primary, "powershell"); assert.equal(both.noBash, false); assert.equal(both.defaultShell, "bash"); assert.equal(both.hookShell, "bash");
  // P6: =0 turns it off.
  assert.deepEqual(W.shellPlan({ platform: "win32", bash: "x", ps: ps7, usePs: "off" }).tools, { bash: true, powershell: false });
  // P2, P3: without Git Bash PowerShell is on by itself and bash is not offered; everything that needs a shell is PowerShell's.
  const alone = W.shellPlan({ platform: "win32", bash: "", ps: ps5 });
  assert.deepEqual(alone.tools, { bash: false, powershell: true });
  assert.equal(alone.noBash, true); assert.equal(alone.primary, "powershell"); assert.equal(alone.defaultShell, "powershell"); assert.equal(alone.hookShell, "powershell"); assert.equal(alone.edition, "desktop");
  const off = W.shellPlan({ platform: "win32", bash: "", ps: ps5, usePs: "off" });
  assert.deepEqual(off.tools, { bash: false, powershell: false }); assert.match(off.notes[0], /CODER_USE_POWERSHELL_TOOL is set to 0 and Git Bash was not found/);
  // P10: neither.
  const none = W.shellPlan({ platform: "win32", bash: "", ps: null });
  assert.deepEqual(none.tools, { bash: false, powershell: false });
  assert.match(none.error, /^Coder on Windows requires either Git for Windows \(for bash\) or PowerShell\./);
  assert.match(none.error, /git-scm\.com\/downloads\/win/); assert.match(none.error, /aka\.ms\/powershell/); assert.match(none.error, /CODER_GIT_BASH_PATH/);
  // P11: a Bash deny rule also turns PowerShell off on Windows with Git Bash, scoped or whole ...
  const scoped = W.shellPlan({ platform: "win32", bash: "x", ps: ps7, deny: W.bashDenyOf({ deny: ["Bash(git push *)"] }) });
  assert.deepEqual(scoped.tools, { bash: true, powershell: false }); assert.deepEqual(scoped.notes, [], "a scoped rule: PowerShell goes without a warning");
  const whole = W.shellPlan({ platform: "win32", bash: "x", ps: ps7, deny: W.bashDenyOf({ deny: ["Bash"] }) });
  assert.equal(whole.tools.powershell, false); assert.deepEqual(whole.notes, ["Denying Bash also turns off the PowerShell tool, so Coder has neither."]);
  assert.equal(W.bashDenyOf({ deny: ["Bash(*)"] }).whole, true);
  // ... unless the switch is set to 1, or a scoped PowerShell rule is there.
  assert.equal(W.shellPlan({ platform: "win32", bash: "x", ps: ps7, usePs: "on", deny: W.bashDenyOf({ deny: ["Bash(git push *)"] }) }).tools.powershell, true);
  assert.equal(W.shellPlan({ platform: "win32", bash: "x", ps: ps7, deny: W.bashDenyOf({ deny: ["Bash(git push *)", "PowerShell(git push *)"] }) }).tools.powershell, true);
  assert.equal(W.bashDenyOf({ deny: ["Bash(rm *)"], allow: ["PowerShell"] }).psScoped, false, "a bare PowerShell rule is not a scoped one");
  // Without Git Bash a Bash deny rule changes nothing: there is no bash to deny.
  assert.equal(W.shellPlan({ platform: "win32", bash: "", ps: ps7, deny: W.bashDenyOf({ deny: ["Bash"] }) }).tools.powershell, true);
  // P5: Mac and Linux, opt in, and only with a pwsh.
  const mac = (usePs, ps) => W.shellPlan({ platform: "darwin", bash: "sh", ps, usePs }).tools;
  assert.deepEqual(mac("", ps7), { bash: true, powershell: false });
  assert.deepEqual(mac("on", ps7), { bash: true, powershell: true });
  assert.deepEqual(mac("on", null), { bash: true, powershell: false });
  assert.equal(W.shellPlan({ platform: "linux", bash: "sh", ps: ps7, usePs: "on", deny: W.bashDenyOf({ deny: ["Bash(rm *)"] }) }).tools.powershell, true, "the Bash deny rule's effect is Windows' only");
  assert.equal(W.switchOf("1"), "on"); assert.equal(W.switchOf("0"), "off"); assert.equal(W.switchOf(" TRUE "), "on"); assert.equal(W.switchOf(undefined), ""); assert.equal(W.switchOf("maybe"), "");
});

// ── W4: a made-up Program Files tree on this disk ─────────────────────────────────────────────────────────────────────
test("W4 the runner's own look, on a made-up Windows disk in a temp folder with stand-in bash.exe, pwsh.exe and powershell.exe files", nix, () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "w4-")));
  const mk = (...p) => { const f = join(top, ...p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, "#!/bin/sh\necho stand-in\n"); chmodSync(f, 0o755); return f; };
  const rules = { P: posix, delim: ":" };
  try {
    const env = { ProgramFiles: join(top, "Program Files"), "ProgramFiles(x86)": join(top, "Program Files (x86)"), SystemRoot: join(top, "Windows"), LOCALAPPDATA: join(top, "Users", "ana", "AppData", "Local"), USERPROFILE: join(top, "Users", "ana"), PATH: join(top, "nothing") };
    // Nothing installed: PowerShell is the shell, and none is found either.
    let sh = RUN.localShell("win32", env, RUN.fileThere, rules);
    assert.equal(sh.shell, "powershell"); assert.equal(sh.bash, "");
    assert.deepEqual(RUN.localShells("win32", env, RUN.fileThere, rules), { bash: "", ps: null, noBash: true, gitBashWarning: "" });
    // Windows PowerShell 5.1 only (what every PC has).
    const ps5 = mk("Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    assert.deepEqual(RUN.localShells("win32", env, RUN.fileThere, rules), { bash: "", ps: { path: ps5, edition: "desktop", from: "System32" }, noBash: true, gitBashWarning: "" });
    // PowerShell 7 installed beside it: pwsh.exe wins.
    const ps7 = mk("Program Files", "PowerShell", "7", "pwsh.exe");
    assert.equal(RUN.localShells("win32", env, RUN.fileThere, rules).ps.path, ps7);
    // Git for Windows installed: bash, by its full path, its folder first on PATH.
    const bash = mk("Program Files", "Git", "bin", "bash.exe");
    sh = RUN.localShell("win32", env, RUN.fileThere, rules);
    assert.equal(sh.shell, "bash"); assert.equal(sh.bash, bash); assert.ok(sh.path.startsWith(dirname(bash) + ":"));
    const all = RUN.localShells("win32", env, RUN.fileThere, rules);
    assert.equal(all.bash, bash); assert.equal(all.noBash, false); assert.equal(all.ps.path, ps7);
    // A Git only on PATH, somewhere else.
    rmSync(join(top, "Program Files", "Git"), { recursive: true });
    mk("Tools", "PortableGit", "cmd", "git.exe"); const far = mk("Tools", "PortableGit", "bin", "bash.exe");
    assert.equal(RUN.localShell("win32", { ...env, PATH: join(top, "Tools", "PortableGit", "cmd") }, RUN.fileThere, rules).bash, far);
    // The old shape still holds (local-mode-1130b's test): Windows paths, the default folder.
    assert.equal(RUN.localShell("win32", { ProgramFiles: "C:\\PF", PATH: "x" }, (p) => /bash\.exe$/.test(p)).path, "C:\\PF\\Git\\bin;x");
    // A Mac: nothing changes, bash, the PATH as it is.
    assert.deepEqual(RUN.localShell("darwin", { PATH: "/usr/bin" }), { shell: "bash", path: "/usr/bin", bash: "", warning: "" });
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── W5: the tool's text for 5.1 and 7 ─────────────────────────────────────────────────────────────────────────────────
test("W5 the PowerShell tool's text has its edition's own part (7: && works; 5.1: no &&, no ternary, UTF-16 by default), and a local chat's wording", () => {
  const seven = PS.psDescription(), five = PS.psDescription({ edition: "desktop" });
  assert.match(seven, /PowerShell edition: PowerShell 7\+ \(pwsh\)\n   - Pipeline chain operators `&&` and `\|\|` ARE available/);
  assert.match(five, /PowerShell edition: Windows PowerShell 5\.1 \(powershell\.exe\)\n   - Pipeline chain operators `&&` and `\|\|` are NOT available/);
  assert.match(five, /To run B only if A succeeds: `A; if \(\$\?\) \{ B \}`/);
  assert.match(five, /Default file encoding is UTF-16 LE \(with BOM\)\. When writing files other tools will read, pass `-Encoding utf8`/);
  assert.match(five, /`ConvertFrom-Json` returns a PSCustomObject, not a hashtable/);
  assert.ok(!five.includes("ARE available"));
  assert.match(PS.psEditionText("unknown"), /unknown \u2014 assume Windows PowerShell 5\.1 for compatibility/);
  // The rest of the text is the same for both: one structure, the edition's part swapped.
  assert.equal(seven.replace(PS.psEditionText("core"), ""), five.replace(PS.psEditionText("desktop"), ""));
  assert.equal(PS.psDescription({ edition: "core" }), seven, "PowerShell 7's text is what it was");
  // P20, P28: on the person's own computer, no cloud time limit and no tools the chat does not list.
  const local = PS.psDescription({ local: true });
  assert.ok(!/30 minutes|2 hours/.test(local) && /On the owner's computer a background command has no time limit/.test(local));
  assert.ok(!/Use glob|Use grep/.test(local) && /Read files: Use read/.test(local));
  assert.ok(/Use glob/.test(seven) && /max 7200000ms \/ 2 hours/.test(seven), "the cloud's text keeps both");
  // The script on Windows: what PowerShell prints is UTF-8, and the folder it ended in is written as UTF-8 in 5.1 too.
  const win = PS.psScript("Get-ChildItem", { windows: true }), nix = PS.psScript("Get-ChildItem");
  assert.ok(win.startsWith("try { [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false) } catch {}; " + PS.PS_PREAMBLE + "Get-ChildItem\n"));
  assert.match(win, /\[System\.IO\.File\]::WriteAllText\(\$env:CODER_PS_CWD, \(Get-Location\)\.ProviderPath\)/);
  assert.ok(nix.startsWith(PS.PS_PREAMBLE + "Get-ChildItem\n") && /Set-Content -NoNewline -LiteralPath \$env:CODER_PS_CWD/.test(nix), "Mac and Linux: as it was");
  assert.match(PS.PS_PREAMBLE, /\$PSDefaultParameterValues\['Out-File:Encoding'\] = 'utf8'/, "5.1: > and >> write UTF-8");
  // Started with no shell in between: the reference app's flags, the script as one argument.
  assert.deepEqual(W.psDirectArgs("echo 'a b'\n\"q\""), ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "echo 'a b'\n\"q\""]);
  assert.deepEqual(W.psDirectArgs("x", { bypass: false }), ["-NoProfile", "-NonInteractive", "-Command", "x"]);
  assert.equal(W.psFileRun("C:\\Users\\O'Neil\\x.ps1"), ". 'C:\\Users\\O''Neil\\x.ps1'");
  // Mac and Linux: the pwsh that was found, by its path, through the chat's shell as before.
  assert.ok(PS.psCommand("ls", { exe: "/opt/homebrew/bin/pwsh" }).includes("exec '/opt/homebrew/bin/pwsh' -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "));
  assert.ok(PS.psCommand("ls").includes("exec pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "), "none given: `pwsh`, as it was");
});

// ── W6: cmd removals ──────────────────────────────────────────────────────────────────────────────────────────────────
test("W6 `cmd /c rd|rmdir|del|erase` on a system folder is refused in the PowerShell tool; a folder in the project is not", () => {
  const hit = (c, o) => W.cmdRemovalTarget(c, o);
  assert.equal(hit("cmd /c rd /s /q C:\\Users"), "C:\\Users");
  assert.equal(hit("cmd.exe /d /c rmdir /s /q C:\\"), "C:\\");
  assert.equal(hit("cmd /c del /q C:\\*"), "C:\\*", "a trailing wildcard counts as the folder it empties");
  assert.equal(hit('cmd /c rd /s /q "C:\\$name"'), "C:\\$name", "a PowerShell variable after literal text counts as empty");
  assert.equal(hit("cmd /c erase /q D:\\Data"), "D:\\Data", "a drive's top-level folder");
  assert.equal(hit("Write-Output hi; cmd /c \"rd /s /q C:\\Windows\""), "C:\\Windows");
  assert.equal(hit("cmd /c rd /s /q C:\\Users\\ana", { home: "C:\\Users\\ana" }), "C:\\Users\\ana", "the home folder");
  assert.equal(hit("cmd /c echo ok & rd /s /q C:\\Users"), "C:\\Users", "a second cmd command on the line");
  for (const fine of ["cmd /c del /q dist\\*", "cmd /c rd /s /q C:\\Users\\ana\\proj\\build", "cmd /c dir C:\\", "cmd /c rd /s /q .\\out", "rd /s /q C:\\Users", "Write-Output 'cmd /c nothing'"]) assert.equal(hit(fine, { home: "C:\\Users\\ana" }), "", fine);
  assert.equal(W.cmdRemovalDenied("C:\\Users"), "cmd removal on system path 'C:\\Users' is blocked. This path is protected from removal.");
  // The switch counts only from the environment the app was started with, never from a settings file's env block.
  assert.match(SERVER, /cmdRmOff: !!\(LOCAL_LAUNCH && LOCAL_ENV && \["CODER_DISABLE_POWERSHELL_CMD_RM_DENY", "CLAUDE_CODE_DISABLE_POWERSHELL_CMD_RM_DENY"\]\.some\(\(n\) => LOCAL_LAUNCH\.has\(n\) && varOn\(LOCAL_ENV\[n\]\)\)\)/);
});

// ── W7: hooks without Git Bash ────────────────────────────────────────────────────────────────────────────────────────
test("W7 hooks on Windows without Git Bash: a shell-form hook runs in PowerShell, started directly; one that fails blocks, in the reference app's words", () => {
  const ps = { path: "C:\\ps\\pwsh.exe", edition: "core" }, psArgs = (s) => W.psDirectArgs(s);
  // Shell form with no `shell`: PowerShell, its placeholders in PowerShell's own form, exit 2 passed on.
  const d = H.hookDirect({ type: "command", command: "& \"${CLAUDE_PROJECT_DIR}\\check.ps1\"", event: "PreToolUse" }, "<<m>>", "C:\\proj", { ps, psArgs });
  assert.equal(d.file, ps.path); assert.equal(d.splitMark, "<<m>>"); assert.equal(d.powershell, true);
  assert.deepEqual(d.args.slice(0, 5), ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command"]);
  assert.ok(d.args[5].startsWith("& \"${env:CLAUDE_PROJECT_DIR}\\check.ps1\"") && d.args[5].endsWith(H.PS_HOOK_EXIT2));
  assert.equal(d.env.CLAUDE_PROJECT_DIR, "C:\\proj"); assert.equal(d.env.CLAUDE_CODE_REMOTE, undefined);
  // Exec form: the program itself, no shell at all, the placeholder as the real path.
  assert.deepEqual(H.hookDirect({ type: "command", command: "node", args: ["${CLAUDE_PROJECT_DIR}/h.js", "--json"] }, "<<m>>", "C:\\proj", { ps, psArgs }), { file: "node", args: ["C:\\proj/h.js", "--json"], env: { CLAUDE_PROJECT_DIR: "C:\\proj", CODER_PROJECT_DIR: "C:\\proj" }, splitMark: "<<m>>" });
  assert.match(H.hookDirect({ type: "command", command: "echo hi" }, "<<m>>", "C:\\proj", {}).fail, /neither Git Bash nor PowerShell/);
  // The verdict. Elsewhere a failed hook is a notice; here it blocks, and says why.
  const hook = { type: "command", command: "guard.ps1" };
  try {
    assert.equal(H.hookResult("PreToolUse", { code: 1, stdout: "", stderr: "boom" }, hook).kind, "error", "with Git Bash: a non-blocking error, as before");
    H.setHooksNoGitBash(true);
    const failed = H.hookResult("PreToolUse", { code: 1, stdout: "", stderr: "boom" }, hook);
    assert.equal(failed.kind, "block");
    assert.equal(failed.reason, "failed; blocking because Git Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict.\nboom");
    assert.equal(H.hookResult("PermissionRequest", { timedOut: true }, hook).reason, "timed out; blocking because Git Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict.");
    assert.equal(H.hookResult("PreToolUse", { code: 3, stdout: '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow"}}', stderr: "" }, hook).kind, "block", "even with JSON that doesn't deny");
    assert.equal(H.hookResult("PreToolUse", { code: 0, stdout: "", stderr: "" }, hook).kind, "ok");
    assert.equal(H.hookResult("PreToolUse", { code: 2, stdout: "", stderr: "no" }, hook).reason, "no", "exit 2 is the hook's own verdict");
    // A command that is only quoted strings, which PowerShell prints instead of running.
    assert.match(H.hookResult("PreToolUse", { code: 1, stdout: "", stderr: "" }, { type: "command", command: "\"C:\\Tools\\guard.exe\"" }).reason, /verdict\. PowerShell started no program\.$/);
    assert.equal(H.psOnlyQuoted("& \"C:\\Tools\\guard.exe\""), false);
    // Not for other events, exec-form hooks, or a hook that says what a failure does.
    assert.equal(H.hookResult("PostToolUse", { code: 1, stdout: "", stderr: "x" }, hook).kind, "error");
    assert.equal(H.hookResult("PreToolUse", { code: 1, stdout: "", stderr: "x" }, { ...hook, args: ["a"] }).kind, "error");
    assert.equal(H.hookResult("PreToolUse", { code: 1, stdout: "", stderr: "x" }, { ...hook, onFailure: "continue" }).kind, "error");
    assert.match(H.hookResult("PreToolUse", { code: 1, stdout: "", stderr: "x" }, { ...hook, onFailure: "block" }).reason, /blocking because onFailure is "block"/);
  } finally { H.setHooksNoGitBash(false); }
  // "continue" written out is kept, so it is told apart from unset.
  const kept = H.hooksFrom({ hooks: { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "a", onFailure: "continue" }, { type: "command", command: "b" }] }] } });
  const list = kept.list || kept;
  assert.equal(list.find((h) => h.command === "a").onFailure, "continue"); assert.equal(list.find((h) => h.command === "b").onFailure, undefined);
});

// ── W8: ending a command ──────────────────────────────────────────────────────────────────────────────────────────────
test("W8 a command is ended with its whole tree on Windows (taskkill /T /F), with its process group on Mac and Linux", () => {
  const ran = [], sent = [];
  assert.equal(S.killGroup(4242, "SIGKILL", { platform: "win32", run: (f, a, o) => { ran.push([f, ...a, o.windowsHide]); return { on() {}, unref() {} }; } }), true);
  assert.deepEqual(ran, [["taskkill", "/pid", "4242", "/T", "/F", true]]);
  S.killGroup(4242, "SIGTERM", { platform: "linux", kill: (p, s) => sent.push([p, s]) });
  assert.deepEqual(sent, [[-4242, "SIGTERM"]]);
  assert.equal(S.killGroup(1, "SIGKILL", { platform: "win32", run: () => { throw new Error("never"); } }), false, "never pid 1 or 0");
  assert.equal(S.killGroup(0, "SIGKILL", { platform: "linux", kill: () => { throw new Error("never"); } }), false);
  assert.throws(() => S.killGroup(99, "SIGKILL", { platform: "linux", kill: () => { throw new Error("ESRCH"); } }), /ESRCH/, "a group that is gone throws, as process.kill does");
  // No command of Coder's signals a group directly any more.
  assert.ok(!/process\.kill\(-(p\.pid|j\.pid|pid)\b/.test(SERVER.replace(/process\.kill\(WIN \? pid : -pid, 0\)/, "")));
});

// ── W9: paths, env files, own scripts ─────────────────────────────────────────────────────────────────────────────────
test("W9 Windows paths where the tools need them: Git Bash's folder names, the settings folders, the folder lists, Coder's own scripts with no shell", () => {
  assert.equal(W.msysToWin("/c/Users/ana/proj"), "C:\\Users\\ana\\proj");
  assert.equal(W.msysToWin("/d"), "D:\\"); assert.equal(W.msysToWin("/cygdrive/c/x y"), "C:\\x y"); assert.equal(W.msysToWin("C:/a/b"), "C:\\a\\b");
  assert.equal(W.msysToWin("/tmp/x"), "/tmp/x"); assert.equal(W.msysToWin("/home/ana"), "/home/ana");
  // The project's and the person's settings, the home folder and the working folders: the platform's own separator.
  assert.equal((SERVER.match(/inside = cd\.startsWith\(rr \+ sep\)/g) || []).length, 2);
  assert.ok(SERVER.includes("!f.startsWith(LOCAL_HOME + sep)") && SERVER.includes("real.startsWith(r + sep)"));
  // Folder lists handed to the file tools: ";" on Windows, where "C:\\x" holds a ":".
  assert.ok(SERVER.includes("CODER_OUTPUT_DIRS: [bgDir, outDir, AGENT_OUTPUT_DIR].join(delimiter)") && SERVER.includes("CODER_WORK_DIRS: addDirs.join(delimiter)"));
  const TOOLS = read("container/coder-tools.mjs");
  assert.ok(!/CODER_(WORK_DIRS|OUTPUT_DIRS|EXTRA_ROOTS) \|\| ""\)\.split\(":"\)/.test(TOOLS) && (TOOLS.match(/\|\| ""\)\.split\(delimiter\)/g) || []).length === 4);
  // A request file's path goes into a command as one word (a Windows path has backslashes, and often a space).
  assert.ok(SERVER.includes('command.replace("@REQUEST", shArg("@" + (WIN ? f.replace(/\\\\/g, "/") : f)))'));
  // Coder's own scripts (the file tools) with no shell: the same line read back.
  const exe = "C:\\Program Files\\Go Farther\\Go Farther.exe", script = "C:\\Users\\Ana Li\\AppData\\agent\\coder-tools.mjs";
  assert.deepEqual(ownDirect(ownScript(script, exe) + " eyJ0b29sIjoicmVhZCJ9+/=", exe), { file: exe, args: ["--no-warnings", script, "eyJ0b29sIjoicmVhZCJ9+/="], env: { ELECTRON_RUN_AS_NODE: "1" } });
  assert.deepEqual(ownDirect(ownScript(script, exe) + " '@C:/Users/Ana Li/req.json'", exe).args.pop(), "@C:/Users/Ana Li/req.json");
  assert.equal(ownDirect(ownScript(script, exe) + " a | b", exe), null, "anything a shell would have to read is not started this way");
  assert.equal(ownDirect("git status", exe), null);
  // The hooks' saved variables, read out of the env files for a PowerShell command with no bash to read them.
  const files = { a: "# set by a hook\nexport FOO=bar\nBAZ='two words'\ndeclare -x Q=\"a \\\"b\\\"\"\n\n", b: "PATHY=/usr/local/bin\nPLAIN=1\n", bad: "export PATH=\"$PATH:./node_modules/.bin\"\n" };
  const rd = (p) => files[p];
  assert.deepEqual(S.psEnvFromFiles(["a", "b"], { read: rd }), { FOO: "bar", BAZ: "two words", Q: 'a "b"', PATHY: "/usr/local/bin", PLAIN: "1" });
  assert.deepEqual(S.psEnvFromFiles(["a", "b"], { read: rd, windows: true }), { FOO: "bar", BAZ: "two words", Q: 'a "b"', PLAIN: "1" }, "on Windows, none whose value holds / or \\");
  assert.deepEqual(S.psEnvFromFiles(["a", "bad"], { read: rd }), {}, "one line of another kind: none of the variables");
  assert.deepEqual(S.psEnvFromFiles(["missing"], { read: () => { throw new Error("ENOENT"); } }), {});
});

// ── The real runner, told it is on Windows ────────────────────────────────────────────────────────────────────────────
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "wps1205-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(join(proj, "sub"), { recursive: true });
  writeFileSync(join(proj, "a.txt"), "one\n");
  return { top, home, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}
async function runner(c, steps, more = {}, env = {}) {
  const sent = [];
  let i = 0;
  const send = async (req) => { sent.push(req); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s; };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: { PATH: process.env.PATH, HOME: c.home, USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", ...env }, platform: "linux", ...more });
  return { r, sent };
}
async function turn(r, body, { until = (st) => st && st.result } = {}) {
  const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 1600 && !until(st); k++) { st = (await r.call("GET", "/state?project=" + body.project + "&since=0")).body; await sleep(25); }
  return st;
}
const names = (req) => (req.tools || []).map((t) => t.function.name);
const toolOf = (req, name) => (req.tools || []).find((t) => t.function.name === name);
const sysOf = (req) => String(req.messages[0].content);
const notes = (st) => (st.events || []).filter((e) => e.type === "note").map((e) => e.text);
const lastTool = (req) => { const m = req.messages[req.messages.length - 1]; return m.role === "tool" ? String(m.content) : ""; };
const PS5 = { path: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", edition: "desktop" };
const PS7 = { path: "C:\\Program Files\\PowerShell\\7\\pwsh.exe", edition: "core" };

test("W10 Windows without Git Bash: the PowerShell tool is on by itself, bash and monitor are not offered, and Coder is told (5.1 gets its own text)", nix, async () => {
  const c = computer();
  const { r, sent } = await runner(c, [say("ok")], { platform: "win32", shells: { bash: "", ps: PS5, noBash: true, gitBashWarning: "" } });
  try {
    const st = await turn(r, { project: "local-w10", text: "hi" });
    assert.equal(st.result.status, "done");
    const n = names(sent[0]);
    assert.ok(n.includes("powershell") && !n.includes("bash") && !n.includes("monitor"), n.join(","));
    assert.match(toolOf(sent[0], "powershell").function.description, /PowerShell edition: Windows PowerShell 5\.1 \(powershell\.exe\)/);
    assert.match(sysOf(sent[0]), /SHELL: this Windows computer has no bash \(Git for Windows is not installed\), so there is no bash tool in this chat\. Every command runs in PowerShell/);
    assert.match(sysOf(sent[0]), /\nShell: powershell\n/);
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("W11 Windows without Git Bash: =0 in the project's settings turns PowerShell off, and neither shell found gives the install message; a bash call is refused with the reason", nix, async () => {
  const c = computer();
  mkdirSync(join(c.proj, ".coder"), { recursive: true });
  writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_USE_POWERSHELL_TOOL: "0" } }));
  const a = await runner(c, [say("ok")], { platform: "win32", shells: { bash: "", ps: PS7, noBash: true, gitBashWarning: "" } });
  try {
    const st = await turn(a.r, { project: "local-w11a", text: "hi", rules: { allow: [], trust: true } });
    const n = names(a.sent[0]);
    assert.ok(!n.includes("powershell") && !n.includes("bash"), n.join(","));
    assert.ok(notes(st).some((t) => /CODER_USE_POWERSHELL_TOOL is set to 0 and Git Bash was not found/.test(t)), JSON.stringify(notes(st)));
  } finally { a.r.endCommands(); await a.r.close(); }
  rmSync(join(c.proj, ".coder"), { recursive: true });
  const b = await runner(c, [callTool("bash", { command: "ls" }), say("No shell here.")], { platform: "win32", shells: { bash: "", ps: null, noBash: true, gitBashWarning: "The Git Bash path that was set (E:\\nope\\bash.exe) does not exist, so it was passed over and Git Bash was looked for as usual." } });
  try {
    const st = await turn(b.r, { project: "local-w11b", text: "hi" });
    assert.equal(st.result.status, "done");
    assert.ok(!names(b.sent[0]).includes("powershell") && !names(b.sent[0]).includes("bash"));
    assert.ok(notes(st).some((t) => t.startsWith("Coder on Windows requires either Git for Windows (for bash) or PowerShell.")), JSON.stringify(notes(st)));
    assert.ok(notes(st).some((t) => /Git Bash path that was set/.test(t)), "an override that was passed over is said");
    assert.match(lastTool(b.sent[1]), /^Coder on Windows requires either Git for Windows \(for bash\) or PowerShell\./, "the call that was made anyway says the same");
    assert.match(sysOf(b.sent[0]), /SHELL: Coder on Windows requires either Git for Windows[\s\S]*You cannot run commands in this chat/);
  } finally { b.r.endCommands(); await b.r.close(); c.done(); }
});

test("W12 Windows with Git Bash: both tools, PowerShell first; a Bash deny rule turns PowerShell off; =0 leaves bash alone", nix, async () => {
  const c = computer();
  const shells = { bash: "C:\\Program Files\\Git\\bin\\bash.exe", ps: PS7, noBash: false, gitBashWarning: "" };
  const a = await runner(c, [say("ok")], { platform: "win32", shells });
  try {
    const st = await turn(a.r, { project: "local-w12a", text: "hi" });
    const n = names(a.sent[0]);
    assert.ok(n.includes("bash") && n.includes("powershell") && n.indexOf("powershell") < n.indexOf("bash"), n.join(","));
    assert.match(toolOf(a.sent[0], "powershell").function.description, /PowerShell edition: PowerShell 7\+ \(pwsh\)/);
    assert.match(sysOf(a.sent[0]), /SHELL: on this Windows computer PowerShell is the primary shell: run commands with the powershell tool[\s\S]*The bash tool \(Git Bash\) is there for POSIX scripts/);
    assert.deepEqual(notes(st).filter((t) => /PowerShell|Git Bash/.test(t)), []);
    // A scoped Bash deny rule: PowerShell is off for the chat, without a warning; bash stays.
    // (Each turn's own first request: a turn can send more than one, so the index is taken before it.)
    const k2 = a.sent.length;
    const st2 = await turn(a.r, { project: "local-w12b", text: "hi", rules: { allow: [], deny: ["Bash(git push *)"] } });
    const n2 = names(a.sent[k2]);
    assert.ok(n2.includes("bash") && !n2.includes("powershell"), n2.join(","));
    assert.deepEqual(notes(st2).filter((t) => /Denying Bash/.test(t)), []);
    // ... kept on by a scoped PowerShell rule.
    const k3 = a.sent.length;
    await turn(a.r, { project: "local-w12c", text: "hi", rules: { allow: [], deny: ["Bash(git push *)", "PowerShell(git push *)"] } });
    assert.ok(names(a.sent[k3]).includes("powershell"));
    // The whole Bash tool denied: the warning.
    const k4 = a.sent.length;
    const st4 = await turn(a.r, { project: "local-w12d", text: "hi", rules: { allow: [], deny: ["Bash"] } });
    assert.ok(notes(st4).includes("Denying Bash also turns off the PowerShell tool, so Coder has neither."), JSON.stringify(notes(st4)));
    assert.ok(!names(a.sent[k4]).includes("powershell"));
  } finally { a.r.endCommands(); await a.r.close(); c.done(); }
});

test("W13 a Mac or Linux computer is as it was: bash first, PowerShell only when switched on, and then the pwsh that was found is the one run", nix, async () => {
  const c = computer();
  const fake = join(c.top, "brew", "bin"); mkdirSync(fake, { recursive: true });
  writeFileSync(join(fake, "pwsh"), "#!/bin/sh\necho stand-in\n"); chmodSync(join(fake, "pwsh"), 0o755);
  // Not switched on: no PowerShell tool, whatever is installed.
  const a = await runner(c, [say("ok")], {}, { PATH: process.env.PATH + ":" + fake });
  try {
    await turn(a.r, { project: "local-w13a", text: "hi" });
    const n = names(a.sent[0]);
    assert.ok(n.includes("bash") && !n.includes("powershell"), n.join(","));
    assert.ok(!/SHELL: /.test(sysOf(a.sent[0])), "no Windows words on a Linux computer");
  } finally { a.r.endCommands(); await a.r.close(); }
  // Switched on in the project's settings, pwsh in a folder on PATH that is none of the old three.
  mkdirSync(join(c.proj, ".coder"), { recursive: true });
  writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" } }));
  const b = await runner(c, [say("ok")], { shells: { bash: "", ps: { path: join(fake, "pwsh"), edition: "core", from: "PATH" }, noBash: false, gitBashWarning: "" } }, { PATH: process.env.PATH + ":" + fake });
  try {
    await turn(b.r, { project: "local-w13b", text: "hi", rules: { allow: [], trust: true } });
    const n = names(b.sent[0]);
    assert.ok(n.includes("powershell") && n.indexOf("bash") < n.indexOf("powershell"), n.join(","));
    assert.ok(!/30 minutes/.test(toolOf(b.sent[0], "powershell").function.description), "P20: no cloud time limit in a local chat's PowerShell text");
  } finally { b.r.endCommands(); await b.r.close(); c.done(); }
  assert.equal(localShellNote({ platform: "darwin", noBash: false, psPrimary: false }), "");
  assert.ok(!/SHELL: /.test(localSystem(CODER_SYSTEM, { platform: "linux", folder: "/x", shell: "/bin/zsh" })));
});

// ── The start with no bash, for real ──────────────────────────────────────────────────────────────────────────────────
const REAL = (() => {
  const set = String(process.env.CODER_TEST_PWSH || "");
  if (set && RUN.fileThere(set)) return set;
  const found = W.findPowerShell({ platform: process.platform, env: process.env, exists: RUN.fileThere });
  return found ? found.path : "";
})();
const realOpts = process.platform === "win32" ? nix : REAL ? {} : { skip: "no PowerShell 7 on this machine (set CODER_TEST_PWSH to a pwsh to run these)" };
const direct = (c, steps, env = {}) => runner(c, steps, { platform: "win32", shells: { bash: "", ps: { path: REAL, edition: "core" }, noBash: true, gitBashWarning: "" } }, env);

test("W14 real PowerShell, started with no bash in between: output, a pipeline, a file in another alphabet, the folder carrying over, an exit code, Coder's file tools, a bash call refused", realOpts, async () => {
  const c = computer();
  const { r, sent } = await direct(c, [
    callTool("powershell", { command: "Write-Output hello-from-ps; Set-Location sub" }, "p1"),
    callTool("powershell", { command: "(Get-Location).Path; 'a','b','c' | ForEach-Object { $_.ToUpper() } | Select-Object -Last 2" }, "p2"),
    callTool("powershell", { command: "Set-Content -Path 'naïve-файл.txt' -Value 'héllo ✓'; Get-Content 'naïve-файл.txt'; Get-ChildItem -Name" }, "p3"),
    callTool("powershell", { command: "Write-Output before; exit 7" }, "p4"),
    callTool("read", { file_path: join(c.proj, "a.txt") }, "p5"),
    callTool("write", { file_path: join(c.proj, "made.txt"), content: "written by the file tool\n" }, "p6"),
    callTool("powershell", { command: "$env:CODER_PS_CWD; [Console]::In.ReadToEnd().Length; $env:NO_COLOR" }, "p7"),
    callTool("bash", { command: "ls" }, "p8"),
    say("Done."),
  ]);
  try {
    const st = await turn(r, { project: "local-w14", text: "go" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 400));
    assert.match(lastTool(sent[1]), /^hello-from-ps\n/);
    assert.match(lastTool(sent[1]), /Working directory: .*proj\/sub \(was .*proj\)/, "the folder it ended in carries over");
    assert.equal(lastTool(sent[2]).trim(), join(c.proj, "sub") + "\nB\nC", "the next command starts there; the pipeline ran");
    assert.equal(lastTool(sent[3]).trim(), "héllo ✓\nnaïve-файл.txt");
    assert.ok(existsSync(join(c.proj, "sub", "naïve-файл.txt")));
    assert.match(lastTool(sent[4]), /Exit code 7/); assert.match(lastTool(sent[4]), /before/);
    assert.match(lastTool(sent[5]), /one/, "Coder's read tool, started with no shell");
    assert.equal(readFileSync(join(c.proj, "made.txt"), "utf8"), "written by the file tool\n", "and its write tool");
    const p7 = lastTool(sent[7]).trim().split("\n");
    assert.match(p7[0], /ps-cwd-[0-9a-f]+\.txt$/); assert.equal(p7[1], "0", "stdin is the null device: end-of-file at once"); assert.equal(p7[2], "1");
    assert.match(lastTool(sent[8]), /^Git Bash was not found on this computer, so there is no bash here and the command was not started\. Run it with the powershell tool instead/);
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("W15 real PowerShell with no bash: a background command is started and stopped; `cmd /c rd` on a system folder is refused; your own ! command runs in PowerShell", realOpts, async () => {
  const c = computer();
  const { r, sent } = await direct(c, [
    callTool("powershell", { command: "Start-Sleep -Seconds 300", run_in_background: true }, "b1"),
    callTool("powershell", { command: "cmd /c rd /s /q C:\\Users" }, "b2"),
    say("Started."),
    say("Seen."),
  ]);
  try {
    const st = await turn(r, { project: "local-w15", text: "start it" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 300));
    assert.match(lastTool(sent[1]), /Command running in background with ID: job1/);
    const job = [...S.JOBS.values()].find((j) => j.project === "local-w15" && !j.end);
    assert.ok(job && alive(job.pid), "it is running");
    assert.match(lastTool(sent[2]), /cmd removal on system path 'C:\\Users' is blocked/);
    assert.equal((await r.call("POST", "/bgstop", { project: "local-w15", id: job.id })).body.ok, true);
    for (let k = 0; k < 200 && alive(job.pid); k++) await sleep(25);
    assert.equal(alive(job.pid), false, "stopped");
    // The person's own command, with !: PowerShell is the shell for it here (defaultShell falls back to it when there is no bash).
    const st2 = await turn(r, { project: "local-w15b", text: "", shell: "Write-Output mine-$(1+1)" });
    assert.equal(st2.result.status, "done");
    assert.ok(JSON.stringify(st2.events).includes("mine-2"), JSON.stringify(st2.events).slice(-900));
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("W16 real PowerShell with no bash: a shell-form hook runs in PowerShell with the event on its stdin; one that fails blocks the call, in the reference app's words", realOpts, async () => {
  const c = computer();
  const log = join(c.top, "hook.log");
  const hooks = { PreToolUse: [{ matcher: "PowerShell", hooks: [{ type: "command", command: "$in = [Console]::In.ReadToEnd() | ConvertFrom-Json; Add-Content -Path '" + log + "' -Value ($in.tool_name + ':' + $in.tool_input.command); if ($in.tool_input.command -match 'forbidden') { Write-Error 'not this one'; exit 1 }" }] }] };
  // (A local chat's hooks are the person's own: ~/.claude/settings.json.)
  writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ hooks }));
  const { r, sent } = await direct(c, [
    callTool("powershell", { command: "Write-Output allowed-one" }, "h1"),
    callTool("powershell", { command: "Write-Output forbidden-one" }, "h2"),
    say("Done."),
  ]);
  try {
    const st = await turn(r, { project: "local-w16", text: "go" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 300));
    assert.match(lastTool(sent[1]), /allowed-one/);
    assert.equal(readFileSync(log, "utf8").trim().split("\n")[0].trim(), "PowerShell:Write-Output allowed-one", "the hook got the event's JSON on its stdin");
    assert.match(lastTool(sent[2]), /blocking because Git Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict\./);
    assert.ok(!/forbidden-one\n/.test(lastTool(sent[2]).replace(/Write-Output forbidden-one/g, "")), "the command did not run");
  } finally { r.endCommands(); await r.close(); c.done(); H.setHooksNoGitBash(false); }
});

test("W19 Windows with Git Bash, for real pieces: a bash command runs in bash, and a PowerShell command is still started directly, never through bash", realOpts, async () => {
  const c = computer();
  const { r, sent } = await runner(c, [
    callTool("bash", { command: "echo from-bash-$((20+1)) && cd sub" }, "m1"),
    callTool("powershell", { command: "Write-Output \"from-ps-$(20+2)\"; (Get-Location).Path; (Get-Process -Id $PID).Parent.ProcessName" }, "m2"),
    say("Done."),
  ], { platform: "win32", shells: { bash: "C:\\Program Files\\Git\\bin\\bash.exe", ps: { path: REAL, edition: "core" }, noBash: false, gitBashWarning: "" } });
  try {
    const st = await turn(r, { project: "local-w19", text: "go" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 300));
    assert.match(lastTool(sent[1]), /^from-bash-21/);
    const ps = lastTool(sent[2]).trim().split("\n");
    assert.equal(ps[0], "from-ps-22");
    assert.equal(ps[1], join(c.proj, "sub"), "it starts where the bash command left the folder");
    assert.ok(!/^(bash|sh|zsh)$/.test(ps[2]), "its parent is Coder's runner, not a shell: " + ps[2]);
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("W20 on a Linux computer with the sandbox on, a PowerShell command is started inside it (a stand-in bwrap that records the call, then runs it)", realOpts, async () => {
  const c = computer();
  const bin = join(c.top, "bin"), log = join(c.top, "bwrap.log");
  mkdirSync(bin, { recursive: true });
  // (The engine's start-up check, `--help` and a run of `true`, is answered without being written down.)
  // The stand-in: writes down that it was called, drops its own flags up to `--`, and runs what follows.
  writeFileSync(join(bin, "bwrap"), "#!/bin/sh\n[ \"$1\" = --help ] && exit 0\nfor last; do :; done\n[ \"$last\" = true ] && exit 0\necho called >> '" + log + "'\nwhile [ $# -gt 0 ] && [ \"$1\" != \"--\" ]; do shift; done\nshift\nexec \"$@\"\n");
  chmodSync(join(bin, "bwrap"), 0o755);
  writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ sandbox: { enabled: true }, env: { CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" } }));
  mkdirSync(join(c.proj, ".coder"), { recursive: true });
  writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" } }));
  const { r, sent } = await runner(c, [callTool("powershell", { command: "Write-Output \"boxed-$env:CODER_SANDBOX\"" }, "x1"), callTool("bash", { command: "echo bash-$CODER_SANDBOX" }, "x2"), say("Done.")], { shells: { bash: "", ps: { path: REAL, edition: "core", from: "standard" }, noBash: false, gitBashWarning: "" } }, { PATH: bin + ":" + process.env.PATH });
  try {
    const st = await turn(r, { project: "local-w20", text: "go", rules: { allow: [], trust: true } });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 300));
    assert.ok(names(sent[0]).includes("powershell"), names(sent[0]).join(","));
    assert.match(lastTool(sent[1]), /^boxed-1/, "the PowerShell command ran inside the sandbox: " + lastTool(sent[1]));
    assert.match(lastTool(sent[2]), /^bash-1/, "as a bash command does");
    assert.equal(readFileSync(log, "utf8").trim().split("\n").length, 2, "one sandbox start for each");
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("W21 the switch from the person's own environment and their own settings file works on Windows too: 0 turns PowerShell off, 1 keeps it on beside a Bash deny rule", nix, async () => {
  const noBash = { bash: "", ps: PS7, noBash: true, gitBashWarning: "" }, withBash = { bash: "C:\\Program Files\\Git\\bin\\bash.exe", ps: PS7, noBash: false, gitBashWarning: "" };
  const offered = async (shells, env, settings, rules, id) => {
    const c = computer();
    if (settings) writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify(settings));
    const { r, sent } = await runner(c, [say("ok")], { platform: "win32", shells }, env);
    try { const st = await turn(r, { project: id, text: "hi", rules: { allow: [], ...rules } }); return { n: names(sent[0]), notes: notes(st) }; }
    finally { r.endCommands(); await r.close(); c.done(); }
  };
  // Without Git Bash: 0 where the app was started, by Coder's name or the reference app's, or in ~/.claude/settings.json.
  for (const [env, settings, id] of [[{ CODER_USE_POWERSHELL_TOOL: "0" }, null, "local-w21a"], [{ CLAUDE_CODE_USE_POWERSHELL_TOOL: "0" }, null, "local-w21b"], [{}, { env: { CLAUDE_CODE_USE_POWERSHELL_TOOL: "0" } }, "local-w21c"]]) {
    const got = await offered(noBash, env, settings, {}, id);
    assert.ok(!got.n.includes("powershell") && !got.n.includes("bash"), id + ": " + got.n.join(","));
    assert.ok(got.notes.some((t) => /CODER_USE_POWERSHELL_TOOL is set to 0 and Git Bash was not found/.test(t)), id + ": " + JSON.stringify(got.notes));
  }
  // Nothing set: on by itself.
  assert.ok((await offered(noBash, {}, null, {}, "local-w21d")).n.includes("powershell"));
  // With Git Bash: 0 leaves bash alone; 1 keeps PowerShell on beside a Bash deny rule.
  const off = await offered(withBash, { CODER_USE_POWERSHELL_TOOL: "0" }, null, {}, "local-w21e");
  assert.ok(off.n.includes("bash") && !off.n.includes("powershell"), off.n.join(","));
  const kept = await offered(withBash, { CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" }, null, { deny: ["Bash(git push *)"] }, "local-w21f");
  assert.ok(kept.n.includes("bash") && kept.n.includes("powershell"), kept.n.join(","));
});

test("W17 the low-level start: a program with no shell, its stdin a file, its errors after the mark, the folder it wrote down, stopped at its limit", nix, async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "w17-")));
  try {
    writeFileSync(join(top, "in.json"), '{"n":41}');
    const cwdFile = join(top, "cwd.txt"), gone = join(top, "tidy-me.txt");
    writeFileSync(gone, "x");
    const prog = "let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>{console.log('got',JSON.parse(s).n+1,process.argv[1],process.env.EXTRA);console.error('to-stderr');require('fs').writeFileSync(process.env.CWD_FILE,process.cwd());process.exit(3)})";
    const r = await S.execIn(top, "ignored: there is no shell to read this", 20, { uid: null, gid: null, kill: true, follow: true, direct: { file: process.execPath, args: ["-e", prog, "a b\"c"], env: { EXTRA: "yes", CWD_FILE: cwdFile }, stdinFile: join(top, "in.json"), splitMark: "<<mark>>", cwdFile, tidy: [gone] } });
    assert.equal(r.code, 3);
    assert.equal(r.output, 'got 42 a b"c yes\n\n<<mark>>\nto-stderr\n', "one argument stays one argument; errors come after the mark");
    assert.deepEqual(H.splitHookOut(r.output, "<<mark>>"), { stdout: 'got 42 a b"c yes\n', stderr: "to-stderr\n" });
    assert.equal(existsSync(gone), false, "its temp files are tidied");
    const ok = await S.execIn(top, "", 20, { uid: null, gid: null, kill: true, follow: true, direct: { file: process.execPath, args: ["-e", "require('fs').writeFileSync(process.argv[1], process.cwd())", cwdFile], cwdFile } });
    assert.equal(ok.code, 0); assert.equal(ok.ended, top, "the folder it ended in, read from the file its script wrote");
    const slow = await S.execIn(top, "", 1, { uid: null, gid: null, kill: true, direct: { file: process.execPath, args: ["-e", "setTimeout(()=>{}, 60000)"] } });
    assert.equal(slow.timedOut, true, "ended at its time limit");
    const missing = await S.execIn(top, "", 5, { uid: null, gid: null, kill: true, direct: { file: join(top, "no-such-program.exe"), args: [] } });
    assert.match(missing.output, /could not start the command/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("W18 the sandbox covers a PowerShell command on Mac and Linux; on Windows the person is told it does not run there", () => {
  // (Since the flows piece, 2026-12-05: not the person's own ! command, `own`, and the call also carries `outside`.)
  assert.match(SERVER, /if \(LOCAL_SANDBOX && !tool && !hook && !direct && !own\) \{[^]{0,400}const w = await LOCAL_SANDBOX\.wrap\(ps \? asked : command, \{ shell: t\.shell \|\| "bash", cwd: t\.cwd, ps: !!ps, /);
  assert.match(SERVER, /prefix: tool \? "" : ps && t\.psPrefix !== undefined \? \(psBoxed \? t\.psPrefixBare : t\.psPrefix\) : t\.prefix/, "a sandboxed PowerShell command gets none of the hooks' saved variables");
  assert.ok(SERVER.includes("The sandbox is switched on in your settings, but it does not run on Windows: PowerShell and bash commands run outside it here."));
  // Nothing a person sees names the reference app.
  for (const text of [W.NO_SHELL_WINDOWS, W.BASH_DENY_NO_SHELL, PS.psDescription({ edition: "desktop", local: true }), localShellNote({ platform: "win32", noBash: true, psPrimary: true }), localShellNote({ platform: "win32", noBash: false, psPrimary: true })]) assert.ok(!/claude|anthropic/i.test(text), text.slice(0, 80));
  void win32;
});
