// POWERSHELL ASKS LIKE BASH, AND NAMES PATHS THE WINDOWS WAY (the owner, 2026-12-21: "make powershell ask too, switch the
// window way"). Left open by the Windows live test of the bash tool (bash-win-1221.test.mjs):
//  PA1 a PowerShell write to a file named by a variable ($x, $env:X, $(…), "$dir\x") asks first in every mode, Auto too, as
//      a bash redirection to $X does ("The target of this write ($X) could not be determined."); before, Auto left it to the
//      safety checker. '$x' in single quotes, $null, $PROFILE and Remove-Item $x are as before.
//  PA2 in Coder's loop: Manual and Auto ask (the card names the variable), a write inside the folder still runs in Auto with
//      no card, and nothing runs on a No
//  PA3 a Windows chat's cards and reasons name paths the Windows way (D:\a\proj\x), PowerShell and Git Bash alike, as Claude
//      Code's do on Windows; Mac and Linux paths as before; the matching is unchanged
//  PA4 the bash-ai live suite's PowerShell scenario "vars", and win-ps:… names run nothing on the Git Bash machine
import { test } from "node:test";
import assert from "node:assert/strict";
import { win32 } from "node:path";
import { psProtectedAsk, psPaths } from "../container/coder-agent.mjs";
import { bashDecision, psDecision, needsWhy, blockedWhy, insideWork } from "../container/coder-perms.mjs";
import { winShown } from "../container/coder-winpath.mjs";
import { applyToolChoices, startingChoices } from "../container/coder-toolchoices.mjs";
import { parseOf, pipeline, cmdAst, str, param, el } from "./ps-fake.mjs";

const W = "D:\\a\\_temp\\b\\proj", HOME = "D:\\a\\_temp\\b\\home";
// A PowerShell parse with its variables as PowerShell reads them: $x a variable, "…$x…" an expandable string, $(…) a
// subexpression, '…' a plain string; `> target` a file redirection.
const word = (w, i) => (i > 0 && /^-[A-Za-z]/.test(w) ? param(w) : /^\$\(/.test(w) ? el("SubExpressionAst", w) : /^\$/.test(w) ? el("VariableExpressionAst", w) : /^".*\$.*"$/.test(w) ? el("ExpandableStringExpressionAst", w) : str(w));
export function psParseVars(command) {
  const m = /^(.*?)\s+(>>?)\s+(\S+)$/.exec(command);
  const body = m ? m[1] : command;
  const words = body.match(/'[^']*'|"[^"]*"|\$\([^)]*\)|\S+/g) || [];
  const c = cmdAst(body, ...words.map(word));
  if (m) c.redirections = [{ type: "FileRedirectionAst", text: m[2] + " " + m[3], append: m[2] === ">>", fromStream: "Output", locationText: m[3] }];
  return parseOf(command, [pipeline(command, [c])]);
}
const P = psPaths({ base: W, home: HOME, workdirs: [W] });
const deps = { root: W, where: (p) => win32.resolve(W, p) };
const askOf = (cmd) => psProtectedAsk(psParseVars(cmd), deps, P.full, () => false, { command: cmd });

test("PA1 a PowerShell write to a file named by a variable asks, as bash's does", () => {
  for (const [cmd, t] of [["Out-File -FilePath $x", "$x"], ["Set-Content -Path $p -Value 1", "$p"], ["'a' > $f", "$f"], ["Add-Content $env:X 'y'", "$env:X"], ["Copy-Item a.txt $dest", "$dest"], ["Set-Content -Path:$p -Value 1", "$p"], ["Out-File \"$dir\\x.txt\"", "\"$dir\\x.txt\""], ["Set-Content $(Get-Date) 1", "$(Get-Date)"], ["Move-Item a.txt -Destination $to", "$to"]]) {
    const a = askOf(cmd);
    assert.ok(a, cmd);
    assert.equal(a.kind, "protected", cmd);
    assert.deepEqual(a.paths, [t], cmd);
    assert.equal(a.why, "The target of this write (" + t + ") could not be determined.", cmd);
  }
  // (As before: a plain name, a name in single quotes, $null, $PROFILE (checked as a write outside the folder) and a removal.)
  for (const cmd of ["Set-Content -Path x.txt -Value 1", "Set-Content -Path '$x' -Value 1", "Out-File $null", "'a' > $null", "Add-Content -Path $PROFILE -Value 'x'", "Remove-Item $x", "Get-Content $x"]) assert.equal(askOf(cmd), null, cmd);
  // (Bash's own rule, the one PowerShell now follows.)
  const b = bashDecision("echo x > $f", { mode: "acceptEdits", rules: {}, cwd: "/tmp/p", workdirs: ["/tmp/p"], home: "/home/a" });
  assert.equal(b.verdict, "ask");
});

// Coder's loop for a local chat on a pretend Windows machine (as pass8-ps.test.mjs's), PowerShell's commands parsed as above; the
// Permissions page as it starts (its Manual and Auto lists; "Changing files outside this chat's folders" on Ask).
const ROOT = W;
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const CHECKER = /^You are the safety checker of Coder's auto mode/;
async function job(command, { mode = "auto", answer = { choice: "yes" } } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const steps = [say("", [call("powershell", { command, description: "Write" }, "p1")]), say("ok")];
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
    here: () => ROOT, root: ROOT, home: HOME, chatId: "win-ps-1221", where: (p) => win32.resolve(ROOT, p),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return answer; },
    psParse: async (cmd) => psParseVars(cmd),
  }, { text: "go", mode, rules: applyToolChoices({ allow: [], ask: [], deny: [] }, startingChoices()), checker: true, local: {}, checkWhere: { key: "chat-" + Math.random().toString(36).slice(2), repo: "ana/proj", branch: "coder/proj-1" }, powershell: { bypass: true } });
  const ran = execs.filter((x) => String(x.command).includes(command.split(" ")[0]));
  return { cards, checks, ran };
}

test("PA2 in the loop: a variable target asks in Manual and Auto; a write inside the folder runs in Auto; a No runs nothing", async () => {
  for (const mode of ["auto", "default", "acceptEdits"]) {
    const t = await job("Out-File -FilePath $x", { mode });
    assert.equal(t.cards.length, 1, mode);
    assert.match(JSON.stringify(t.cards[0]), /The target of this write \(\$x\) could not be determined/, mode);
    const no = await job("Set-Content -Path $p -Value 1", { mode, answer: { choice: "no" } });
    assert.equal(no.cards.length, 1, mode);
    assert.equal(no.ran.length, 0, mode + ": nothing ran on a No");
  }
  const inside = await job("Set-Content -Path notes.txt -Value 1", { mode: "auto" });
  assert.equal(inside.cards.length, 0, "a write inside the folder has no card in Auto: " + JSON.stringify(inside.cards[0]));
  assert.equal(inside.ran.length, 1);
  assert.ok(inside.checks.length >= 1, "Auto's safety checker judged it, as before");
});

test("PA3 a Windows chat names paths the Windows way, PowerShell and Git Bash alike; Mac and Linux as before", async () => {
  assert.equal(winShown("/d/a/proj/x.txt", [W]), "D:\\a\\proj\\x.txt");
  assert.equal(winShown("/c", [W]), "C:\\");
  assert.equal(winShown("D:\\a\\x", [W]), "D:\\a\\x");
  assert.equal(winShown("/d/a/proj/x.txt", ["/tmp/p"]), "/d/a/proj/x.txt", "a Mac or Linux folder: /d is a folder");
  assert.equal(needsWhy("rm in", "/c/Users/x", [W]), "rm in 'C:\\Users\\x' needs approval. The path is outside the working directories for this session ('" + W + "'). Allowing runs the command as written.");
  assert.match(blockedWhy("cat", "/c/x", [W]), /^cat in 'C:\\x' was blocked/);
  assert.match(needsWhy("rm in", "/tmp/x", ["/tmp/p"]), /^rm in '\/tmp\/x'/);
  // Git Bash's reasons.
  const b = bashDecision("echo x > ../out.txt", { mode: "acceptEdits", rules: {}, cwd: W, workdirs: [W], home: HOME, platform: "win32" });
  assert.match(b.why, /^Output redirection to 'D:\\a\\_temp\\b\\out\.txt' needs approval/);
  assert.equal(b.outsideWrite.path, "/d/a/_temp/b/out.txt", "matching is unchanged: the check still reads Git Bash's spelling");
  assert.equal(insideWork("/d/a/_temp/b/proj/x", [W]), true);
  // PowerShell's reasons.
  const cmd = "Copy-Item a.txt -Destination C:\\o\\x";
  const d = psDecision(cmd, { mode: "default", rules: { allow: ["PowerShell(Copy-Item *)"] }, parsed: psParseVars(cmd), pathAbs: P.full, inside: (p) => P.inside(P.full(p)), cwd: W, dirs: [W] });
  assert.match(d.why, /^copy-item targeting 'C:\\o\\x' was blocked/i);
  const prot = askOf("Set-Content .npmrc x");
  assert.match(prot.why, /edit D:\\a\\_temp\\b\\proj\\\.npmrc which is a sensitive file/);
  assert.deepEqual(prot.paths, [".npmrc"]);
  // The outside-folder card in the loop: the path the Windows way, the command not run on a No.
  const t = await job("Copy-Item a.txt -Destination C:\\o\\x", { mode: "auto", answer: { choice: "no" } });
  assert.equal(t.cards.length, 1);
  const card = JSON.stringify(t.cards[0]);
  assert.ok(card.includes("C:\\\\o\\\\x"), card);
  assert.ok(!card.includes("/c/o/x"), card);
  assert.equal(t.ran.length, 0);
});

test("PA4 the Windows button's bash-ai suite has the PowerShell scenario for this, and a press for one set runs nothing on the other", async () => {
  const { readFileSync } = await import("node:fs");
  const d = readFileSync(new URL("./bash-ai-live.mjs", import.meta.url), "utf8");
  assert.match(d, /id: "vars"[\s\S]*?Out-File -FilePath \$f[\s\S]*?CODER_TEST_TARGET[\s\S]*?coder-outside-test[\s\S]*?answer: "no"/);
  assert.match(d, /const NONE_HERE = ONLY_ALL\.length > 0 && ONLY\.length === 0;/);
  assert.match(d, /const LIST = NONE_HERE \? \[\] :/);
});
