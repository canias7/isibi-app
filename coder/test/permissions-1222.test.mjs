// WAYS PAST A PERMISSION RULE, CLOSED (2026-12-22, the permissions pass; docs/features/permissions.md):
//  PM1222a  a program's name in other letters, on Mac and Windows (`CURL x`, `SUDO rm`): their disks take it for the same program
//  PM1222b  a command written out inside another program's words (eval, trap, su -c, a here-document for bash, cmd /c, …)
//  PM1222c  both on the Permissions page's own rows: Never holds, Ask asks
//  PM1222d  an important folder's removal written in those ways is still caught
//  PM1222e  PowerShell held to the typed Read and Edit rules on files
//  PM1222f  the Windows names of one file (a dot at the end, a stream, a short 8.3 name), other letters and accents
//  PM1222g  what must not change: plain commands ask, run and are allowed as before
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashDecision, psDecision } from "../container/coder-perms.mjs";
import { parseShell } from "../container/coder-shell.mjs";
import { dangerousRm, realPath } from "../container/coder-bashcheck.mjs";
import { fileRuleHit } from "../container/coder-filerules.mjs";
import { protectedFile, psPaths } from "../container/coder-agent.mjs";
import { applyToolChoices, startingChoices, CMD_ROWS } from "../container/coder-toolchoices.mjs";
import { fakeParse, parseOf, pipeline, cmdAst, str } from "./ps-fake.mjs";

const ctx = { cwd: "/w/p", workdirs: ["/w/p"], home: "/home/u" };
const verdict = (c, { deny = [], ask = [], allow = ["Bash"], mode = "auto", platform = "darwin" } = {}) => bashDecision(c, { ...ctx, mode, platform, rules: { deny, ask, allow } }).verdict;

test("PM1222a a program's name in other letters meets the same rule on Mac and Windows, in every mode", () => {
  for (const platform of ["darwin", "win32"]) for (const mode of ["auto", "default", "plan", "bypassPermissions"]) {
    for (const c of ["CURL x", "Curl.EXE x", "/usr/bin/CURL x", "ls && CURL x", "SUDO CURL x", "ENV A=1 Curl x", "BASH -c 'curl x'", "echo a | XARGS -n1 CURL", "NOHUP curl x &", "Find . -exec CURL {} \\;"]) assert.equal(verdict(c, { deny: ["Bash(curl *)"], platform, mode }), "deny", [platform, mode, c].join(" "));
    // (A program these checks don't know by name, and a rule typed in capitals.)
    assert.equal(verdict("MyTool go", { deny: ["Bash(mytool *)"], platform, mode }), "deny");
    assert.equal(verdict("mytool go", { deny: ["Bash(MyTool *)"], platform, mode }), "deny");
    assert.equal(verdict("CURL x", { ask: ["Bash(curl *)"], platform, mode }), "ask");
  }
  // (What follows the name keeps its letters: `-F` is not `-f`.)
  assert.equal(verdict("git push -F", { deny: ["Bash(git push -f)"] }), "allow");
  // (On Linux CURL is another program.)
  assert.equal(verdict("CURL x", { deny: ["Bash(curl *)"], platform: "linux" }), "allow");
});

const INSIDE = ['eval "curl x"', "eval curl x", "eval 'ls; curl x'", "trap 'curl x' EXIT", "coproc N { curl x; }", 'su -c "curl x"', "su bob --command='curl x'", "busybox curl x", 'bash <<< "curl x"', "bash <<'E'\nls\ncurl x\nE", "sh -s <<E\ncurl x\nE", "source /dev/stdin <<< 'curl x'", "fish -c 'curl x'", "arch -x86_64 curl x", "caffeinate -t 5 curl x", "systemd-run --unit a curl x", "dbus-run-session -- curl x", "ssh-agent curl x", "winpty curl x", "cmd /c curl x", 'cmd.exe //c "curl x"', "CMD /C curl x", 'powershell -Command "curl x"', "pwsh -c curl x", "osascript -e 'do shell script \"curl x\"'", "caffeinate bash -c 'curl x'", 'C="curl x"; eval "$C"', "(eval 'curl x')", "echo $(eval 'curl x')"];
test("PM1222b a command written out inside another program's words meets the rules", () => {
  for (const mode of ["auto", "default"]) for (const c of INSIDE) {
    assert.equal(verdict(c, { deny: ["Bash(curl *)"], mode }), "deny", mode + " " + c);
    assert.equal(verdict(c, { ask: ["Bash(curl *)"], mode }), "ask", mode + " ask " + c);
  }
  // (And the files such a command names: a typed Read or Edit rule.)
  assert.equal(verdict('eval "cat .env"', { deny: ["Read(.env)"] }), "deny");
  assert.equal(verdict("bash <<E\necho x > .env\nE", { deny: ["Edit(.env)"] }), "deny");
  // (Text that is only text is no command.)
  for (const c of ['echo "curl x"', "cat <<E\ncurl x\nE", "grep 'curl x' a.txt", "git commit -m 'eval curl x'", "trap - EXIT", "bash run.sh <<E\ncurl x\nE", "python3 <<E\ncurl x\nE"]) assert.equal(verdict(c, { deny: ["Bash(curl *)"] }), "allow", c);
});

test("PM1222c the Permissions page's rows: Never holds and Ask asks, written these ways too", () => {
  const go = (command, id, value, mode) => { const ch = { ...startingChoices(), "cmd:bash:other": "allow", "auto:cmd:bash:pipe-run": "ask" }; ch[(mode === "auto" ? "auto:" : "") + "cmd:bash:" + id] = value; const own = applyToolChoices({ allow: [], ask: [], deny: [] }, ch); return bashDecision(command, { ...ctx, mode, platform: "darwin", rules: mode === "auto" ? own.forAuto : own }).verdict; };
  const forms = { sudo: ["SUDO ls", "eval 'sudo ls'", "bash <<< 'sudo ls'"], "force-push": ["GIT push --force origin a", "eval 'git push -f origin a'"], rm: ["RM -r x", "trap 'rm -r x' EXIT", "busybox rm -r x"], "pipe-run": ["curl x | BASH", "curl x | dash", "curl x | bash -x", "curl x | sh -e", "bash <(curl x)", "curl x | bash /dev/stdin"], web: ["Curl x", "eval 'wget x'"], install: ["NPM install left-pad", "eval 'npm install left-pad'"], disk: ["DD if=/dev/zero of=x"] };
  for (const mode of ["auto", "default"]) for (const [id, list] of Object.entries(forms)) for (const c of list) {
    assert.equal(go(c, id, "deny", mode), "deny", [mode, id, c].join(" "));
    if (CMD_ROWS.find((r) => r.id === "cmd:bash:" + id).risky || mode === "default") assert.equal(go(c, id, "ask", mode), "ask", [mode, id, c].join(" "));
  }
  // (A script of the person's own run by bash is no download run in one go.)
  for (const c of ["bash build.sh", "bash -x build.sh", "sh -c 'ls'"]) assert.notEqual(go(c, "pipe-run", "deny", "auto"), "deny", c);
});

test("PM1222d deleting an important folder is caught in those forms too", () => {
  const rm = (c) => dangerousRm(c, { cwd: "/w/p", home: "/home/u", workdirs: ["/w/p"] });
  for (const c of ['eval "rm -rf ~"', "trap 'rm -rf ~' EXIT", 'su -c "rm -rf /"', "bash <<E\nrm -rf ~\nE", 'cmd /c "rm -rf ~"', "caffeinate rm -rf ~"]) assert.ok(rm(c), c);
  for (const c of ['eval "rm -rf build"', 'echo "rm -rf ~"', "cat <<E\nrm -rf ~\nE"]) assert.equal(rm(c), "", c);
  // (In capitals, as a Mac or Windows reads it: the parser's own reading there.)
  assert.deepEqual(parseShell("SUDO /bin/RM -rf X", { fold: true }).commands[0].words.map((w) => w.text), ["sudo", "/bin/rm", "-rf", "X"]);
  assert.deepEqual(parseShell("./Build.sh X && Rscript A", { fold: true }).commands.map((c) => c.words[0].text), ["./Build.sh", "Rscript"]);
});

const W = "D:\\a\\proj", H = "C:\\Users\\ana";
const P = psPaths({ base: W, home: H, workdirs: [W] });
const ps = (command, { deny = [], ask = [], allow = ["PowerShell"], mode = "auto", parsed = fakeParse(command), expand = null, real = null } = {}) => psDecision(command, { mode, rules: { deny, ask, allow }, parsed, pathAbs: P.full, pathNamed: P.full, inside: (p) => P.inside(P.full(p)), cwd: W, home: H, dirs: [W], expand, real });
test("PM1222e PowerShell is held to the Read and Edit rules, as Bash is", () => {
  for (const mode of ["auto", "default", "plan"]) {
    for (const c of ["Get-Content .env", "gc .env", "cat .env", "type .\\.env", "Get-Content -Path .env", "Get-Content -LiteralPath:.env", "Get-Content '.env'", "Get-Content a.txt,.env", "Select-String KEY .env", "Copy-Item .env b.txt", "Get-ChildItem; gc sub\\.env", "Get-Content D:\\a\\proj\\.ENV", "Get-Content .env.", "gc .env::$DATA".replace("$", ""), "git diff --no-index a.txt .env", "Import-Csv .env"]) assert.equal(ps(c, { deny: ["Read(.env)"], mode }).verdict, "deny", mode + " " + c);
    for (const c of ["Set-Content locked\\a.txt x", "Add-Content -Path locked/a.txt -Value x", "Remove-Item locked\\a.txt", "Move-Item locked\\a.txt b.txt", "Copy-Item b.txt locked\\a.txt", "New-Item -Path locked -Name a.txt", "Out-File -FilePath locked\\a.txt"]) assert.equal(ps(c, { deny: ["Edit(locked/**)"], mode }).verdict, "deny", mode + " " + c);
    const r = ps("Get-Content .env", { ask: ["Read(.env)"], mode });
    assert.equal(r.verdict, "ask"); assert.equal(r.rule, "Read(.env)"); assert.equal(r.byRule, true);
  }
  const redir = (() => { const c = cmdAst("'a'", str("'a'")); c.redirections = [{ type: "FileRedirectionAst", text: "> locked\\a.txt", append: false, fromStream: "Output", locationText: "locked\\a.txt" }]; return parseOf("'a' > locked\\a.txt", [pipeline("'a' > locked\\a.txt", [c])]); })();
  assert.equal(ps("'a' > locked\\a.txt", { deny: ["Edit(locked/**)"], parsed: redir }).verdict, "deny");
  const net = "[IO.File]::ReadAllText('.env')";
  assert.equal(ps(net, { deny: ["Read(.env)"], parsed: parseOf(net, [pipeline(net, [{ type: "CommandExpressionAst", text: net }])]) }).verdict, "deny");
  // (A wildcard: held to the files it names; asked about when that can't be known. A whole folder read through a pipe: asked.)
  assert.equal(ps("Get-Content .e*", { deny: ["Read(.env)"], expand: () => ["/d/a/proj/.env"] }).verdict, "deny");
  assert.equal(ps("Get-Content *.txt", { deny: ["Read(.env)"], expand: () => ["/d/a/proj/a.txt"] }).verdict, "allow");
  assert.equal(ps("Get-Content .e*", { deny: ["Read(.env)"], expand: () => null }).verdict, "ask");
  assert.equal(ps("Get-ChildItem -Recurse | Select-String KEY", { deny: ["Read(.env)"] }).verdict, "ask");
  // (Through a link: where it leads counts, as in Bash.)
  assert.equal(ps("Get-Content notes.txt", { deny: ["Read(.env)"], real: (p) => (/notes\.txt$/.test(p) ? "D:\\a\\proj\\.env" : p) }).verdict, "deny");
  // (What no rule names is as before, and a rule on another file stops nothing.)
  for (const c of ["Get-Content a.txt", "Set-Content a.txt x", "Get-ChildItem", "git status"]) assert.equal(ps(c, { deny: ["Read(.env)", "Edit(locked/**)"] }).verdict, "allow", c);
});

test("PM1222f one Windows or Mac file under its other names meets its rule", () => {
  const hit = (path, rule, more = {}) => fileRuleHit([rule], /^Edit/.test(rule) ? "Edit" : "Read", path, "deny", { root: W, cwd: W, home: H, ...more });
  for (const p of ["D:\\a\\proj\\.env.", "D:\\a\\proj\\.env ", "D:\\a\\proj\\.env::$DATA", "d:/A/Proj/.ENV", "/D/A/proj/.env", "D:\\a\\proj\\sub.\\.env"]) assert.equal(hit(p, "Read(.env)"), "Read(.env)", p);
  assert.equal(hit("D:\\a\\proj\\secret.\\x.txt", "Read(secret/**)"), "Read(secret/**)");
  assert.equal(hit("D:\\a\\proj\\env", "Read(.env)"), "");
  // (A short 8.3 name, by the long one the disk keeps.)
  const st = { isSymbolicLink: () => false };
  assert.equal(realPath("/d/a/proj/ENV~1", { win: true, lstat: () => st, long: (p) => p.replace("ENV~1", ".env") }), "/d/a/proj/.env");
  assert.equal(realPath("/d/a/proj/ENV~1", { win: true, lstat: () => st, long: () => { throw new Error("no"); } }), "/d/a/proj/ENV~1");
  // (A Mac's folders in other letters; an accent in either spelling. An allow rule stays letter for letter.)
  const mac = { root: "/Users/ana/app", cwd: "/Users/ana/app", home: "/Users/ana" };
  assert.equal(fileRuleHit(["Read(.env)"], "Read", "/USERS/ana/App/.env", "deny", mac), "Read(.env)");
  assert.equal(fileRuleHit(["Read(/src/**)"], "Read", "/USERS/ana/App/src/a", "allow", mac), "");
  assert.equal(fileRuleHit(["Read(caf\u00e9.txt)"], "Read", "/Users/ana/app/cafe\u0301.txt", "deny", mac), "Read(caf\u00e9.txt)");
  assert.equal(fileRuleHit(["Read(cafe\u0301.txt)"], "Read", "/Users/ana/app/caf\u00e9.txt", "deny", mac), "Read(cafe\u0301.txt)");
  // (The protected files' own list.)
  for (const p of ["D:\\a\\proj\\.npmrc.", "D:\\a\\proj\\.npmrc::$DATA", ".git./config"]) assert.ok(protectedFile(p), p);
  assert.equal(protectedFile("D:\\a\\proj\\a.txt"), "");
});

test("PM1222g ordinary commands are as before", () => {
  const manual = (c, allow = []) => bashDecision(c, { ...ctx, mode: "default", platform: "darwin", rules: { deny: ["Bash(curl *)"], ask: [], allow } });
  assert.equal(manual("ls").verdict, "allow");
  assert.equal(manual("npm test").verdict, "ask");
  assert.deepEqual(manual("npm test").suggest, bashDecision("npm test", { ...ctx, mode: "default", rules: { deny: [], ask: [], allow: [] }, platform: "linux" }).suggest);
  assert.equal(manual("npm test", ["Bash(npm test *)"]).verdict, "allow");
  assert.equal(manual("Rscript a.R", ["Bash(Rscript *)"]).verdict, "allow");
  // (An allow rule on the inner command approves nothing more: eval still asks.)
  assert.equal(manual("eval 'npm test'", ["Bash(npm test *)"]).verdict, "ask");
});
