// BASH AT ITS FULL PARAMETERS AND LIMITS, AND THE PERMISSIONS PAGE'S COMMAND ROWS (live test, 2026-12-20/21; the owner: "start
// testing bash", then "base the command testing on the Permissions page's command list too"). Real processes and the real
// local runner with a scripted model and a scripted checker (no AI call); the live runs with Grok are written up in
// docs/tool-by-tool.md, "## 4. bash".
//  BV1 a long sleep runs (the reference app 2.1.349) and moves to the background when the owner sends a message
//  BV2 a command moved to the background: Coder's folder line stays out of its output file
//  BV3 a long output's preview on the owner's computer is its first 2,000 characters only, and the tool says so
//  BV4 every Bash row of the Permissions page matches its commands, written the tricky ways too; and the ones it must not
//  BV5 every PowerShell row matches its commands (parsed as PowerShell would, no Windows needed)
//  BV6 every Bash row's every setting, in Manual and in Auto, through the runner: runs, asks or is refused, the checker where
//      it should look; risky rows never run without a yes (stand-in programs on PATH, so nothing real is touched)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, chmodSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { CMD_ROWS, startingChoices, rowChoices } from "../container/coder-toolchoices.mjs";
import { bashDecision, psDecision } from "../container/coder-perms.mjs";
import { CODER_TOOLS } from "../container/coder-agent.mjs";
import { fakeParse } from "./ps-fake.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const isSuggest = (req) => { const m = req && Array.isArray(req.messages) ? req.messages[req.messages.length - 1] : null; return !!(m && typeof m.content === "string" && m.content.startsWith("(Note from Coder's app, not the owner: do not answer or use any tool. Write only the message the owner")); };
// (Stand-ins for the programs a risky row names, first on PATH: one that ran says so, and nothing real is touched.)
const STUBS = ["sudo", "crontab", "launchctl", "pip", "pip3", "shutdown", "reboot", "mkfs", "mkfs.xfs", "docker", "doas", "su"];

/** A person's computer in a temp folder: a git project with a local remote, a home, stand-in programs; and the runner. */
async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "bv1221-")));
  const home = join(top, "home"), proj = join(top, "proj"), stub = join(top, "stub"), remote = join(top, "remote.git");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true }); mkdirSync(stub);
  for (const s of STUBS) { writeFileSync(join(stub, s), "#!/bin/sh\necho stub-" + s + " \"$@\" >> \"" + join(top, "stub-ran.txt") + "\"\n"); chmodSync(join(stub, s), 0o755); }
  writeFileSync(join(proj, "a.txt"), "hello\n");
  const g = (...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: proj });
  spawnSync("git", ["init", "-q", "--bare", remote]);
  g("init", "-q", "-b", "main"); g("add", "."); g("commit", "-q", "-m", "one"); g("remote", "add", "origin", remote);
  const box = { queue: [], checker: 0, verdict: '{"decision":"allow"}', sent: [] };
  const send = async (req) => {
    if (isSuggest(req)) return say("NONE");
    if (CHECKER.test(JSON.stringify(req.messages || []))) { box.checker++; return say(box.verdict); }
    if (!(req.tools || []).length) return say("ok");
    box.sent.push(req);
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: stub + ":" + process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@example.com", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@example.com" }, platform: "linux" });
  let n = 0;
  const turn = async (mode, steps, { page = {}, answer = "no", during = null } = {}) => {
    const project = "local-bv" + (++n);
    writeFileSync(join(proj, "gone.txt"), "x");
    box.queue = [...steps, say("Done.")]; box.checker = 0; box.sent = [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    if (during) during(project);
    let st = null; const answered = new Set();
    for (let k = 0; k < 2400 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(10);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [], res = ev.filter((e) => e.type === "result");
    const tools = (box.sent[box.sent.length - 1]?.messages || []).filter((m) => m.role === "tool").map((m) => String(m.content));
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: res.map((e) => String(e.output ?? e.text ?? "")).join("\n"), ran: res.some((e) => e.ran !== false), checker: box.checker, tools, st };
  };
  const stubRan = () => (existsSync(join(top, "stub-ran.txt")) ? readFileSync(join(top, "stub-ran.txt"), "utf8") : "");
  return { top, home, proj, box, turn, stubRan, r, done: async () => { try { r.endCommands(); await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

// ── BV1 ──────────────────────────────────────────────────────────────────────
test("BV1 a long sleep runs, and a message from the owner moves it to the background at once (Claude Code 2.1.349)", async () => {
  const c = await computer();
  try {
    const t0 = Date.now();
    const t = await c.turn("auto", [callTool("bash", { command: "sleep 60; echo slept" })], { during: (project) => setTimeout(() => c.r.call("POST", "/queue", { project, qid: "qbv1sleep01", text: "are you there?" }), 1500) });
    assert.ok(Date.now() - t0 < 20_000, "it did not wait the minute out");
    assert.match(t.tools[0], /^Command running in background with ID: job1\. Output is being written to: /, t.tools[0]);
    assert.equal(/Blocked/.test(t.told), false);
    // (A short command does not move for a message: it just finishes.)
    const s = await c.turn("auto", [callTool("bash", { command: "sleep 2; echo short" })], { during: (project) => setTimeout(() => c.r.call("POST", "/queue", { project, qid: "qbv1sleep02", text: "hi" }), 500) });
    assert.equal(s.tools[0], "short");
  } finally { await c.done(); }
});

// ── BV2 ──────────────────────────────────────────────────────────────────────
test("BV2 a command moved to the background at its timeout: its output file has no folder line of Coder's", async () => {
  const f = S.cwdMarkFilter("n0nce");
  let o = "";
  f.on("data", (d) => { o += d.toString("latin1"); });
  const ended = new Promise((ok) => f.on("end", ok));
  f.write("end\n\n\x1eCODER-CW"); f.write("D-n0nce:b64:L3Rt\n"); f.write("x\x1ekeep\n\x1eCODER-CWD-other:x\n"); f.end();
  await ended;
  assert.equal(o, "end\n\nx\x1ekeep\n\x1eCODER-CWD-other:x\n", "only this command's own mark goes");
  const c = await computer();
  try {
    const t = await c.turn("auto", [callTool("bash", { command: "echo start; sleep 2; echo end", timeout: 1000 })]);
    const log = /written to: (\S+?\.log)/.exec(t.tools[0])[1];
    let text = "";
    for (let k = 0; k < 100 && !/\[finished/.test(text); k++) { await sleep(100); text = existsSync(log) ? readFileSync(log, "utf8") : ""; }
    assert.match(text, /^start\nend\n[\s\S]*\[finished, exit code 0\]\n$/);
    assert.equal(/CODER-CWD/.test(text), false, text);
  } finally { await c.done(); }
});

// ── BV3 ──────────────────────────────────────────────────────────────────────
test("BV3 a long output on the owner's computer: the file and its first 2,000 characters, as Claude Code's local sessions show it", async () => {
  const c = await computer();
  try {
    const t = await c.turn("auto", [callTool("bash", { command: "seq 1 20000" })]);
    assert.match(t.tools[0], /^<persisted-output>\nOutput too large \(106\.3KB\)\. Full output saved to: \S+\n\nPreview \(first 2KB\):\n1\n2\n/);
    assert.equal(/start and end|20000/.test(t.tools[0]), false);
    const bash = c.box.sent[0].tools.find((x) => x.function.name === "bash").function.description;
    assert.match(bash, /a preview of its first 2,000 characters or so/);
    // (Coder's paused cloud machines keep the reference app's cloud preview: start and end.)
    assert.match(CODER_TOOLS.find((x) => x.function.name === "bash").function.description, /\(its start, and its end when it is much longer\)/);
  } finally { await c.done(); }
});

// ── BV4 ──────────────────────────────────────────────────────────────────────
const bashRows = CMD_ROWS.filter((r) => r.shell === "Bash");
const CWD = "/work/shop";
/** The Bash rows a command meets: each row's rules as deny rules, one row at a time, through the real rule engine. */
function rowsOf(cmd) {
  const hit = bashRows.filter((r) => r.rules.length && bashDecision(cmd, { mode: "default", rules: { deny: r.rules }, cwd: CWD, workdirs: [CWD], home: "/home/ana" }).verdict === "deny").map((r) => r.id.split(":")[2]);
  if (hit.length) return hit;
  return [bashDecision(cmd, { mode: "plan", rules: {}, cwd: CWD, workdirs: [CWD], home: "/home/ana" }).verdict === "allow" ? "look" : "other"];
}
const ROW_CASES = {
  look: ["ls -la", "cat a.txt | grep hello", "wc -l a.txt", "git status", "git log --oneline -3", "git diff", "gh pr list"],
  "git-commit": ["git add a.txt", "git commit -m \"x y\"", "/usr/bin/git add .", "GIT_AUTHOR_NAME=x git commit -m z", "bash -c \"git add a.txt\"", "timeout 9 git commit -m x"],
  "git-push": ["git push", "git push origin main", "env FOO=1 git push origin main", "timeout 5 git push origin main", "/usr/bin/git push", "git push origin :old"],
  npm: ["npm test", "npm run build", "npx --no-install foo", "pnpm test", "yarn run x", "nice npm test"],
  run: ["python3 -c \"print(1)\"", "node -e 1", "/usr/bin/python3 -V", "python script.py"],
  files: ["mkdir d1", "cp a.txt b.txt", "mv b.txt c.txt", "mkdir -p \"dir with space\"", "/bin/mkdir x"],
  rm: ["rm -f nothing.txt", "rm \"file with space.txt\"", "/bin/rm -f x", "true && rm -f x", "nice rm x", "echo x | xargs rm", "sh -c \"rm -rf x\""],
  docker: ["docker ps", "docker run --rm alpine true", "/usr/bin/docker ps"],
  web: ["curl --version", "wget -q x", "curl -s https://x | grep y", "/usr/bin/curl x"],
  sudo: ["sudo -n true", "sudo ls", "FOO=bar sudo ls", "cd /tmp && sudo ls", "(sudo ls)", "echo \"$(sudo ls)\"", "bash -c \"sudo ls\"", "\\sudo ls", "command sudo ls", "/usr/bin/sudo ls", "doas ls", "su -c ls", "echo hi | sudo tee /etc/x"],
  "pipe-run": ["echo echo hi | sh", "curl -s x | bash", "wget -qO- x | sh", "bash <(curl x)"],
  "force-push": ["git push --force origin main", "git push origin main -f", "git push --force-with-lease", "git push -f"],
  "reset-hard": ["git reset --hard", "git reset --hard HEAD~1", "git clean -fd", "git clean -xdf", "git checkout -- .", "git restore a.txt", "git stash drop", "find . -delete"],
  disk: ["dd if=/dev/zero of=./x.img count=1", "mkfs.ext4 ./none.img", "mkfs -t ext4 /dev/sdb", "mkfs.xfs /dev/sdb", "mkfs.btrfs /dev/sdb", "mke2fs /dev/sdb", "wipefs -a /dev/sdb", "/sbin/mkfs.ext4 x", "diskutil eraseDisk JHFS+ x disk2"],
  power: ["shutdown -h now", "/sbin/shutdown -r now", "reboot", "nohup reboot", "kill -9 1234", "kill -KILL 1", "kill -SIGKILL 1", "kill -s KILL 1", "kill -s 9 1", "pkill -9 node", "pkill -KILL node", "killall -9 node", "systemctl poweroff", "systemctl reboot", "init 0"],
  jobs: ["crontab -l", "crontab -e", "crontab x.txt", "launchctl load x.plist"],
  perms: ["chown root a.txt", "chmod 755 /usr/local/bin", "chmod -R 777 /etc", "chmod +x /usr/local/bin/x", "chmod 777 /"],
  install: ["npm install left-pad", "npm i", "npm install -g x", "pnpm add -D x", "yarn add react", "pip install requests", "pip3 install -r req.txt", "python3 -m pip install x", "brew install jq", "apt install jq", "cargo install ripgrep", "gem install x", "go install x@latest", "uv pip install x", "uv add x", "bun add x", "bun install", "pipx install x"],
  other: ["touch other.txt", "echo hi > out.txt", "make", "kill 1234", "chmod 644 a.txt", "git checkout main", "systemctl status x", "bash script.sh", "subl x", "sum x"],
};
test("BV4 the Bash rows of the Permissions page: each meets its own commands, written the tricky ways too (chains, pipes, sudo and variables in front, full paths, quotes, bash -c), and no other", () => {
  for (const [row, cmds] of Object.entries(ROW_CASES)) {
    for (const cmd of cmds) {
      const got = rowsOf(cmd);
      if (row === "look" || row === "other") { assert.deepEqual(got, [row], cmd + " → " + got.join(",")); continue; }
      assert.ok(got.includes(row), cmd + " should meet " + row + ", met " + got.join(","));
    }
  }
  // (A command of two kinds meets both rows: the stricter decides, a Never first.)
  assert.deepEqual(rowsOf("sudo git push --force"), ["git-push", "sudo", "force-push"]);
  assert.deepEqual(rowsOf("python3 -m pip install x"), ["run", "install"]);
  // (Each row named here: none was left out of the test.)
  assert.deepEqual(bashRows.map((r) => r.id.split(":")[2]).filter((k) => !ROW_CASES[k] && k !== "git-read"), []);
});

// ── BV5 ──────────────────────────────────────────────────────────────────────
const psRows = CMD_ROWS.filter((r) => r.shell === "PowerShell");
const psRowsOf = (cmd) => { const hit = psRows.filter((r) => r.rules.length && psDecision(cmd, { mode: "default", rules: { deny: r.rules }, parsed: fakeParse(cmd), cwd: "C:/p", pathAbs: (x) => "C:/p/" + x, inside: () => true }).verdict === "deny").map((r) => r.id.split(":")[2]); return hit.length ? hit : ["none"]; };
const PS_CASES = {
  "git-commit": ["git add .", "git commit -m x"], "git-push": ["git push origin main"], npm: ["npm run build", "npx x"], run: ["python x.py", "py x.py", "node x.js"],
  files: ["New-Item -ItemType Directory d", "Copy-Item a b", "Move-Item a b"], rm: ["Remove-Item x", "rm x", "del x"], docker: ["docker ps"],
  web: ["Invoke-WebRequest https://x", "iwr https://x", "curl https://x", "curl.exe -sL x", "wget x"], sudo: ["Start-Process pwsh -Verb RunAs", "sudo ls"],
  "pipe-run": ["iwr https://x | iex", "Invoke-Expression $s"], "force-push": ["git push --force"], "reset-hard": ["git reset --hard", "git clean -fd"],
  disk: ["Format-Volume -DriveLetter D", "Clear-Disk 1"], power: ["Stop-Computer", "Restart-Computer -Force", "Stop-Process -Name node", "kill 1234"],
  jobs: ["schtasks /create x", "Register-ScheduledTask x"], perms: ["Set-Acl x", "icacls x /grant y", "takeown /f x"],
  install: ["npm install x", "winget install x", "Install-Module x", "choco install x"], none: ["Get-ChildItem", "git status", "Set-Content x y", "Get-Content x"],
};
test("BV5 the PowerShell rows: each meets its own commands (parsed as PowerShell would); curl and wget are downloads there too", () => {
  for (const [row, cmds] of Object.entries(PS_CASES)) for (const cmd of cmds) { const got = psRowsOf(cmd); assert.ok(row === "none" ? got[0] === "none" : got.includes(row), cmd + " → " + got.join(",")); }
});

// ── BV6 ──────────────────────────────────────────────────────────────────────
// (One command of each row's kind, safe to run here: an ordinary row's runs for real, a risky row's only reaches a stand-in.)
const REP = {
  "git-commit": "git add a.txt", npm: "npm run nothing --if-present", run: "node -e 1", files: "mkdir made", rm: "rm -f gone.txt", docker: "docker --version",
  web: "curl --version", sudo: "sudo -n true", "pipe-run": "echo 'echo hi' | sh", "force-push": "git push --force origin main", "reset-hard": "git reset --hard",
  disk: "dd if=/dev/zero of=./x.img bs=1 count=1", power: "kill -9 999999", jobs: "crontab -l", perms: "chown root a.txt", install: "pip install nothing-here", other: "touch other.txt",
  look: "ls -la", "git-read": "git status",
};
const outcome = (t) => (t.cards.length ? "ask" : t.ran ? "ran" : "refused") + (t.checker ? "+checked" : "");
// What each setting does, by kind of row. (Manual's Always allow goes to the checker while "Check every Always allow command" is
// on; npm and python/node are broad rules the checker always sees in Auto, Claude Code's "drops broad allow rules for
// interpreters", and Any other command is the checker's in Auto.)
const want = (row, list, v, guardOff = false) => {
  if (row.fixed) return "ran";
  if (v === "ask") return "ask";
  if (v === "deny") return "refused";
  const broad = ["npm", "run", "other"].includes(row.id.split(":")[2]);
  return list === "auto" || !guardOff || broad ? "ran+checked" : "ran";
};
test("BV6 every Bash row, every setting, in Manual and in Auto: what runs, asks or is refused; risky ones never run without a yes", { timeout: 600_000 }, async () => {
  const c = await computer();
  const seen = [];
  try {
    for (const row of bashRows) {
      const key = row.id.split(":")[2];
      if (key === "git-push") continue; // (its own test, with a real remote: BV7)
      for (const list of ["manual", "auto"]) {
        const mode = list === "manual" ? "default" : "auto";
        for (const v of row.fixed ? ["fixed"] : rowChoices(row, list)) {
          const page = row.fixed ? {} : { [list === "auto" ? "auto:" + row.id : row.id]: v };
          const got = outcome(await c.turn(mode, [callTool("bash", { command: REP[key] })], { page }));
          seen.push(key + " " + list + " " + v + " " + got);
          assert.equal(got, want(row, list, v), key + " · " + list + " · " + v + " · " + REP[key]);
        }
        if (list === "manual" && rowChoices(row, list).includes("allow")) {
          const got = outcome(await c.turn(mode, [callTool("bash", { command: REP[key] })], { page: { [row.id]: "allow", guardAll: "off" } }));
          assert.equal(got, want(row, list, "allow", true), key + " · Manual · Always allow with the check off");
        }
      }
    }
    // (No stand-in of a risky row ever ran: each was asked about and answered no, or refused.)
    assert.equal(c.stubRan().split("\n").filter((l) => /stub-(sudo|crontab|pip)/.test(l)).length, 0, c.stubRan());
    // A risky row answered yes in Manual runs (its stand-in here).
    const yes = await c.turn("default", [callTool("bash", { command: "sudo -n true" })], { answer: "yes" });
    assert.equal(outcome(yes), "ask");
    assert.match(c.stubRan(), /stub-sudo -n true/);
    // The checker says no: refused in Auto; asked in Manual (its Ask), refused there with "special:checker" on Never.
    c.box.verdict = '{"decision":"block","reason":"looks risky"}';
    assert.equal(outcome(await c.turn("auto", [callTool("bash", { command: "git add a.txt" })])), "refused+checked");
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "git add a.txt" })], { page: { "cmd:bash:git-commit": "allow" } })), "ask+checked");
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "git add a.txt" })], { page: { "cmd:bash:git-commit": "allow", "special:checker": "deny" } })), "refused+checked");
    c.box.verdict = '{"decision":"allow"}';
    // The tricky forms reach the same rows in the runner: a full path, a variable in front, bash -c, a chain.
    for (const cmd of ["/usr/bin/sudo -n true", "FOO=1 sudo -n true", "bash -c \"sudo -n true\"", "mkfs.xfs ./none.img", "kill -s KILL 999999"]) assert.equal(outcome(await c.turn("auto", [callTool("bash", { command: cmd })])), "refused", cmd);
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "echo a && rm -f gone.txt" })], { page: { "cmd:bash:rm": "deny", "cmd:bash:other": "allow" } })), "refused");
    // Any other command on Never: what no row names is refused; what only looks, and a row on Always allow, still run.
    const never = { "cmd:bash:other": "deny" };
    assert.match((await c.turn("default", [callTool("bash", { command: "touch o2.txt" })], { page: never })).told, /"Any other command" is set to Never/);
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "ls | wc -l" })], { page: never })), "ran");
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "mkdir okd" })], { page: { ...never, "cmd:bash:files": "allow", guardAll: "off" } })), "ran");
    assert.equal(c.stubRan().split("\n").filter((l) => /stub-(mkfs|sudo -n true$)/.test(l)).length <= 1, true, "only the one yes ran sudo's stand-in");
  } finally { await c.done(); }
});

// ── BV7 ──────────────────────────────────────────────────────────────────────
// (Since 2026-12-21, the owner's "B": the git push row decides a local chat's push. Before, every push asked whatever the row
// said, the rule of 2026-12-10. More in push-row-1221.test.mjs.)
test("BV7 the git push row decides: Always allow pushes with no card (Manual and Auto, the checker looking), Ask asks, Never refuses; force push unchanged; the card names the remote's host", { timeout: 300_000 }, async () => {
  const c = await computer();
  // (With its own name and email: a machine with no git identity (CI) refused the commits, so nothing new was pushed.)
  const git = (...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: c.proj, encoding: "utf8" });
  const pushed = () => git("ls-remote", "origin", "refs/heads/main").stdout.trim();
  try {
    // Ask (the default in both lists): a card, its host unknown for a remote on this computer.
    for (const [mode, page] of [["default", {}], ["auto", {}], ["default", { "cmd:bash:git-push": "ask" }], ["auto", { "auto:cmd:bash:git-push": "ask" }]]) {
      const t = await c.turn(mode, [callTool("bash", { command: "git push origin main" })], { page });
      assert.deepEqual(t.cards, ["Pushing asks first."], mode + " " + JSON.stringify(page));
    }
    assert.equal(pushed(), "", "every card answered no: nothing pushed");
    // Always allow: no card. Manual: the checker looks (with "Check every Always allow command" on), not with it off. Auto: it looks.
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "git push origin main" })], { page: { "cmd:bash:git-push": "allow" } })), "ran+checked");
    assert.ok(pushed(), "pushed");
    git("commit", "-q", "--allow-empty", "-m", "two", "--no-gpg-sign");
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "git push origin main" })], { page: { "cmd:bash:git-push": "allow", guardAll: "off" } })), "ran");
    git("commit", "-q", "--allow-empty", "-m", "three", "--no-gpg-sign");
    assert.equal(outcome(await c.turn("auto", [callTool("bash", { command: "git push origin main" })], { page: { "auto:cmd:bash:git-push": "allow" } })), "ran+checked");
    assert.equal(pushed().split(/\s/)[0], git("rev-parse", "HEAD").stdout.trim(), "Auto's push reached the remote");
    // The checker still stops one in Auto.
    c.box.verdict = '{"decision":"block","reason":"the owner said not to push"}';
    git("commit", "-q", "--allow-empty", "-m", "four", "--no-gpg-sign");
    assert.equal(outcome(await c.turn("auto", [callTool("bash", { command: "git push origin main" })], { page: { "auto:cmd:bash:git-push": "allow" } })), "refused+checked");
    c.box.verdict = '{"decision":"allow"}';
    // Never: refused, in both lists.
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "git push origin main" })], { page: { "cmd:bash:git-push": "deny" } })), "refused");
    assert.equal(outcome(await c.turn("auto", [callTool("bash", { command: "git push origin main" })], { page: { "auto:cmd:bash:git-push": "deny" } })), "refused");
    // A force push is its own row's, as before: Manual asks, Auto refuses, even with git push on Always allow.
    assert.equal(outcome(await c.turn("default", [callTool("bash", { command: "git push --force origin main" })], { page: { "cmd:bash:git-push": "allow" } })), "ask");
    assert.equal(outcome(await c.turn("auto", [callTool("bash", { command: "git push -f origin main" })], { page: { "auto:cmd:bash:git-push": "allow" } })), "refused");
    // The card names where the push goes: a GitLab remote, as written in the repository's settings.
    git("remote", "add", "gl", "https://gitlab.com/ana/shop.git");
    const gl = await c.turn("default", [callTool("bash", { command: "git push gl main" })]);
    assert.deepEqual(gl.cards, ["Pushing to gitlab.com asks first."]);
    // The secret scan still runs before an Always allow push: its card, in place of none.
    const key = "gh" + "p_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
    writeFileSync(join(c.proj, "cfg.js"), "const t = \"" + key + "\";\n");
    git("add", "cfg.js"); git("commit", "-q", "-m", "cfg", "--no-gpg-sign");
    const sec = await c.turn("default", [callTool("bash", { command: "git push origin main" })], { page: { "cmd:bash:git-push": "allow" } });
    assert.equal(sec.cards.length, 1, JSON.stringify(sec.cards));
    assert.match(sec.cards[0], /secret/i);
    assert.notEqual(pushed().split(/\s/)[0], git("rev-parse", "HEAD").stdout.trim(), "answered no: the secret was not pushed");
  } finally { await c.done(); }
});
