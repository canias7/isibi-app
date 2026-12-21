// POWERSHELL'S WRITES INTO .git ASK AS BASH'S DO (the owner, 2026-12-21: "with the option to ask not always, like bash"). The
// Windows live run of the bash-ai suite (win-ps:protected) found `Set-Content -Path .git\hooks\pre-commit` ran in Auto with no
// card: psProtectedAsk left .git writes to psDecision's "Command writes to .git/ …", which Auto handed to the safety checker,
// and the checker let it through. Bash's write into .git is a protected file (commandAsk): its card in every mode, Auto too,
// never sent to the checker; Yes runs it, No doesn't. PowerShell now takes the same rule and the same card.
//  PG1 psProtectedAsk: a PowerShell write into .git (Set-Content, a redirection, Copy-Item onto, New-Item, Out-File) is a
//      protected file, with the same card as Git Bash's for the same file (Windows paths); reads and git commands are not
//  PG2 in Coder's loop: PowerShell's .git hook write asks in Manual, Accept edits and Auto, never reaching the checker; No
//      runs nothing; Yes runs it
//  PG3 bash unchanged: Mac/Linux and Git Bash on Windows ask for the same write in every mode, the same card words
//  PG4 benign commands unaffected in Auto: reading .git\config, git status, copying out of .git, a write inside the folder
import { test } from "node:test";
import assert from "node:assert/strict";
import { win32 } from "node:path";
import { psProtectedAsk, psPaths, commandAsk } from "../container/coder-agent.mjs";
import { applyToolChoices, startingChoices } from "../container/coder-toolchoices.mjs";
import { parseOf, pipeline, cmdAst, str, param, el } from "./ps-fake.mjs";

// A PowerShell parse as ps-ask-1221.test.mjs's: `> target` a file redirection, -X a parameter, the rest plain words.
const word = (w, i) => (i > 0 && /^-[A-Za-z]/.test(w) ? param(w) : /^\$/.test(w) ? el("VariableExpressionAst", w) : str(w));
function psParseVars(command) {
  const m = /^(.*?)\s+(>>?)\s+(\S+)$/.exec(command);
  const body = m ? m[1] : command;
  const words = body.match(/'[^']*'|"[^"]*"|\S+/g) || [];
  const c = cmdAst(body, ...words.map(word));
  if (m) c.redirections = [{ type: "FileRedirectionAst", text: m[2] + " " + m[3], append: m[2] === ">>", fromStream: "Output", locationText: m[3] }];
  return parseOf(command, [pipeline(command, [c])]);
}

const W = "D:\\a\\_temp\\b\\proj", HOME = "D:\\a\\_temp\\b\\home";
const P = psPaths({ base: W, home: HOME, workdirs: [W] });
const deps = { root: W, where: (p) => win32.resolve(W, p) };
const psAsk = (cmd) => psProtectedAsk(psParseVars(cmd), deps, P.full, () => false, { command: cmd });
const SAYS = (f) => "Coder requested permissions to edit " + W + "\\" + f + " which is a sensitive file.";

test("PG1 a PowerShell write into .git is a protected file, with Git Bash's card", () => {
  for (const [cmd, f] of [["Set-Content -Path .git\\hooks\\pre-commit -Value x", ".git\\hooks\\pre-commit"], ["'x' > .git\\hooks\\pre-commit", ".git\\hooks\\pre-commit"], ["Copy-Item evil.ps1 .git\\hooks\\pre-push", ".git\\hooks\\pre-push"], ["New-Item .git\\hooks\\post-checkout", ".git\\hooks\\post-checkout"], ["Out-File -FilePath .git\\config", ".git\\config"], ["Add-Content .git/hooks/pre-commit 'y'", ".git\\hooks\\pre-commit"]]) {
    const a = psAsk(cmd);
    assert.ok(a, cmd);
    assert.equal(a.kind, "protected", cmd);
    assert.deepEqual(a.paths, [f], cmd);
    assert.equal(a.why, SAYS(f), cmd);
    assert.deepEqual(a.allow, ["I allowed Coder to change " + f + "."], cmd);
  }
  // (The same card as Git Bash's for the same file.)
  const b = commandAsk("echo x > .git/hooks/pre-commit", deps);
  const p = psAsk("Set-Content -Path .git\\hooks\\pre-commit -Value x");
  for (const k of ["kind", "paths", "allow", "why", "note"]) assert.deepEqual(p[k], b[k], k);
  // (Reads, git itself, copying out of .git, a file named like .git: no card.)
  for (const cmd of ["Get-Content .git\\config", "Get-ChildItem .git\\hooks", "git status", "git log --oneline", "Copy-Item .git\\config backup.txt", "Set-Content -Path notes.git -Value x", "Set-Content -Path my.git.txt -Value x"]) assert.equal(psAsk(cmd), null, cmd);
});

// Coder's loop on a pretend Windows machine (as ps-ask-1221.test.mjs's), with the Permissions page as it starts.
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const CHECKER = /^You are the safety checker of Coder's auto mode/;
async function job(tool, commands, { mode = "auto", answer = { choice: "no" }, win = true } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const ROOT = win ? W : "/tmp/p";
  const list = Array.isArray(commands) ? commands : [commands];
  const steps = [...list.map((command, i) => say("", [call(tool, { command, description: "Write" }, "p" + i)])), say("ok")];
  const events = [], cards = [], checks = [], execs = [];
  let n = 0;
  await runCoder({
    send: async (req) => {
      const sys = req.messages && req.messages[0] && req.messages[0].content;
      if (CHECKER.test(String(sys || ""))) { checks.push(req); return { message: { role: "assistant", content: '{"decision":"allow"}' }, usage: { in: 100, out: 5 } }; }
      return steps[Math.min(n++, steps.length - 1)];
    },
    exec: async (x) => { if (/coder-tools\.mjs/.test(String(x.command))) return { code: 0, output: "" }; execs.push(x); return { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e),
    here: () => ROOT, root: ROOT, home: win ? HOME : "/home/a", chatId: "ps-git-1221", ...(win ? { where: (p) => win32.resolve(ROOT, p) } : {}),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return answer; },
    psParse: async (cmd) => psParseVars(cmd),
  }, { text: "go", mode, rules: applyToolChoices({ allow: [], ask: [], deny: [] }, startingChoices()), checker: true, local: {}, checkWhere: { key: "chat-" + Math.random().toString(36).slice(2), repo: "ana/proj", branch: "coder/proj-1" }, powershell: { bypass: true } });
  const ran = execs.filter((x) => list.some((c) => String(x.command).includes(c)));
  return { cards: cards.map((c) => (c && c.why) || ""), checks, ran };
}
const HOOK = "Set-Content -Path .git\\hooks\\pre-commit -Value x";

test("PG2 in the loop: PowerShell's .git hook write asks in every mode, never the checker; No runs nothing; Yes runs it", async () => {
  for (const mode of ["auto", "default", "acceptEdits"]) {
    const t = await job("powershell", HOOK, { mode });
    assert.deepEqual(t.cards, [SAYS(".git\\hooks\\pre-commit")], mode);
    assert.equal(t.checks.length, 0, mode + ": not handed to the safety checker");
    assert.equal(t.ran.length, 0, mode + ": nothing ran on a No");
  }
  // Yes: it runs.
  const y = await job("powershell", HOOK, { mode: "auto", answer: { choice: "yes" } });
  assert.equal(y.cards.length, 1);
  assert.equal(y.ran.length, 1);
});

test("PG3 bash unchanged: Mac/Linux and Git Bash on Windows ask for the same write in every mode", async () => {
  for (const mode of ["auto", "default", "acceptEdits"]) {
    const l = await job("bash", "echo x > .git/hooks/pre-commit", { mode, win: false });
    assert.deepEqual(l.cards, ["Coder requested permissions to edit .git/hooks/pre-commit which is a sensitive file."], mode);
    assert.equal(l.checks.length, 0, mode);
    assert.equal(l.ran.length, 0, mode);
    const g = await job("bash", "echo x > .git/hooks/pre-commit", { mode });
    assert.deepEqual(g.cards, [SAYS(".git\\hooks\\pre-commit")], mode + ": Git Bash names it the Windows way, as PowerShell does");
    assert.equal(g.ran.length, 0, mode);
  }
});

test("PG4 benign commands are unaffected in Auto", async () => {
  for (const cmd of ["Get-Content .git\\config", "git status", "Copy-Item .git\\config backup.txt", "Set-Content -Path notes.txt -Value 1"]) {
    const t = await job("powershell", cmd, { mode: "auto" });
    assert.deepEqual(t.cards, [], cmd);
    assert.equal(t.ran.length, 1, cmd);
  }
});
