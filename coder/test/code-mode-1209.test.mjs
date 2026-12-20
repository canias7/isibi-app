// CODE MODE AND THE REPL TOOL (owner-approved, 2026-12-09; the reference app's code-mode.md and its tools reference's REPL
// row). Off by default; when on, Grok gets `repl`, and each tool call its code makes goes through the same checks as a direct
// call: rules, the Tools page's Ask / Always allow / Never, and cards. A scripted model: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codeModeOn, startRepl, replAnswer, withReturn, compiles, scriptProblem, shellCommand, innerCall, REPL_TOOL, CODE_MODE_SYSTEM } from "../container/coder-codemode.mjs";
import { prefsIn } from "../container/server.mjs";
import { ACCOUNT_PREFS } from "../container/coder-local.mjs";
import { SHOWN_TOOL_ROWS } from "../container/coder-toolchoices.mjs";

const ROOT = "/home/ana/shop";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

/** One local turn in Manual mode; `answer(card)` answers each card. */
async function job(main, { codeMode = true, rules = null, answer = () => ({ choice: "yes" }), mode = "default" } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const events = [], ran = [], cards = [], seen = [];
  let n = 0;
  const r = await runCoder({
    send: async (req) => { seen.push(req); return main[Math.min(n++, main.length - 1)]; },
    exec: async (x) => { if (!/coder-tools\.mjs|CODER-AGENT-FILE|@@CODER-|--format='commit %H'/.test(x.command)) ran.push(x.command); return { code: /^false\b/.test(x.command) ? 1 : 0, output: /coder-tools\.mjs/.test(x.command) ? "1\tfile text\n" : "out of " + x.command + "\n" }; },
    emit: (e) => events.push(e),
    ask: async (pid) => { const c = events.find((e) => e.type === "permission" && e.pid === pid); cards.push(c); return answer(c); },
    here: () => ROOT, root: ROOT, home: "/home/ana", chatId: "cm-" + Math.random().toString(36).slice(2), toolSearch: "false", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
  }, { text: "do it", mode, codeMode, local: { folder: ROOT, home: "/home/ana", platform: "linux", os: "Linux", shell: "/bin/bash" }, rules: rules || { allow: [], ask: [], deny: [] }, checkWhere: { key: "cm-" + Math.random().toString(36).slice(2) } });
  const told = (id) => { for (const req of seen) for (const m of req.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return String((r.messages || []).find((m) => m.role === "tool" && m.tool_call_id === id)?.content || ""); };
  const toolNames = (k = 0) => (seen[k] ? (seen[k].tools || []).map((t) => t.function && t.function.name) : []);
  return { r, events, ran, cards: cards.filter(Boolean), seen, told, toolNames };
}

test("CM1 off by default: no repl tool, no Code Mode instructions; the switch and the variable turn it on, a 0 wins", async () => {
  assert.equal(codeModeOn({}, {}), false);
  assert.equal(codeModeOn({}, prefsIn({})), false, "the Settings page's default");
  assert.equal(codeModeOn({ CODER_EXPERIMENTAL_CODE_MODE: "1" }, {}), true);
  assert.equal(codeModeOn({ CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "1" }, {}), true, "the reference's name works too");
  assert.equal(codeModeOn({}, { codeMode: true }), true, "the Settings switch");
  assert.equal(codeModeOn({ CODER_EXPERIMENTAL_CODE_MODE: "0" }, { codeMode: true }), false, "a 0 keeps it off");
  assert.equal(codeModeOn({ CODER_EXPERIMENTAL_CODE_MODE: "1", CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "0" }, {}), false);
  assert.equal(prefsIn({ codeMode: true }).codeMode, true);
  assert.ok(ACCOUNT_PREFS.includes("codeMode"), "the account's switch reaches the computer");
  const a = await job([say("Hi.")], { codeMode: false });
  assert.ok(!a.toolNames().includes("repl"));
  assert.ok(!String(a.seen[0].messages[0].content).includes("CODE MODE IS ON"));
  const b = await job([say("Hi.")]);
  assert.ok(b.toolNames().includes("repl"));
  assert.ok(String(b.seen[0].messages[0].content).includes(CODE_MODE_SYSTEM));
});

test("CM2 the code's calls run through Coder's loop: a Manual card for its command, its steps shown, the code a Code row, the result back", async () => {
  const code = 'const out = await $`npm test -- ${"retry policy"}`.text();\nconst f = await read("src/a.js");\n({ out, f: f.length > 0 })';
  const a = await job([say("", [call("repl", { code, description: "run the tests" }, "r1")]), say("Done.")]);
  assert.deepEqual(a.ran, ["npm test -- 'retry policy'"], "the command ran once, quoted");
  assert.equal(a.cards.length, 1, "Manual asked for the command, as for a direct call");
  assert.equal(a.cards[0].tool, "bash");
  assert.match(a.cards[0].id, /^repl_/);
  const steps = a.events.filter((e) => e.type === "bash" && /^repl_/.test(String(e.id)));
  assert.ok(steps.some((e) => e.command === "npm test -- 'retry policy'"), "the command's step shows");
  assert.ok(steps.some((e) => e.tool === "read"), "the read's step shows");
  const row = a.events.find((e) => e.type === "note" && e.replId === "r1" && typeof e.replCode === "string");
  assert.equal(row.replCode, code);
  assert.equal(row.replWhat, "run the tests");
  const told = a.told("r1");
  assert.match(told, /"out": "out of npm test -- 'retry policy'/);
  assert.match(told, /"f": true/);
  assert.match(told, /toolsUsed: Bash, Read/);
  for (const req of a.seen) for (const m of req.messages) assert.ok(!(m.role === "tool" && /^repl_/.test(String(m.tool_call_id))), "the code's calls never reach Grok as its own");
});

test("CM3 the Tools page's Never for Bash refuses the code's command: it never runs and the code is told", async () => {
  const rules = { allow: [], ask: [], deny: ["Bash"], toolChoices: { ruled: ["Bash"] } };
  const code = 'try { await $`rm -rf build`; } catch (e) { console.log("refused: " + e.message); }\n"after"';
  const a = await job([say("", [call("repl", { code }, "r1")]), say("Done.")], { rules });
  assert.deepEqual(a.ran, []);
  assert.equal(a.cards.length, 0);
  const told = a.told("r1");
  assert.match(told, /refused: .*denied/i);
  assert.match(told, /result:\nafter/);
});

test("CM4 an ask rule on the command shows its card in Manual; a No stops the code and nothing after it runs", async () => {
  const rules = { allow: [], ask: ["Bash(git push *)"], deny: [] };
  const code = 'await $`git push origin main`;\nawait $`echo after`;\n"done"';
  const a = await job([say("", [call("repl", { code }, "r1")]), say("Stopped.")], { rules, answer: () => ({ choice: "no" }) });
  assert.equal(a.cards.length, 1);
  assert.match(a.cards[0].id, /^repl_/);
  assert.deepEqual(a.ran, [], "neither command ran");
  assert.ok(!/"done"|result:\ndone/.test(a.told("r1")), "the code did not finish");
});

test("CM5 a No with a comment refuses that call only; the code goes on", async () => {
  const code = 'let a; try { await $`rm -rf dist`; } catch (e) { a = "refused"; }\nconst b = await $`echo ok`.text();\n({ a, b })';
  let k = 0;
  const a = await job([say("", [call("repl", { code }, "r1")]), say("Done.")], { answer: () => (k++ === 0 ? { choice: "no", comment: "not that one" } : { choice: "yes" }) });
  assert.deepEqual(a.ran, ["echo ok"]);
  assert.match(a.told("r1"), /"a": "refused"/);
  assert.match(a.told("r1"), /"b": "out of echo ok/);
});

test("CM6 a deny rule on Read applies to the code's read; grep and glob work from code", async () => {
  const rules = { allow: [], ask: [], deny: ["Read(./secrets/**)"] };
  const code = 'let r; try { await read("secrets/key.txt"); r = "read"; } catch (e) { r = "denied"; }\nconst g = await grep("TODO");\n({ r, g: Array.isArray(g) })';
  const a = await job([say("", [call("repl", { code }, "r1")]), say("Done.")], { rules });
  assert.match(a.told("r1"), /"r": "denied"/);
  assert.match(a.told("r1"), /"g": true/);
  assert.ok(!/No such tool/.test(a.told("r1")));
});

test("CM7 Never for REPL: a repl call is refused and runs nothing; the REPL row is on the Tools page at Always allow", async () => {
  const row = SHOWN_TOOL_ROWS.find((r) => r.rules.includes("REPL"));
  assert.ok(row, "a REPL row");
  assert.equal(row.def, "allow");
  const rules = { allow: [], ask: [], deny: ["REPL"], toolChoices: { ruled: ["REPL"] } };
  const a = await job([say("Hi.")], { rules });
  const b = await job([say("", [call("repl", { code: "await $`ls`" }, "r1")]), say("Ok.")], { rules });
  assert.match(b.told("r1"), /denied/);
  assert.deepEqual(b.ran, []);
});

test("CM8 errors: import is refused before it runs, eval can't make code, a thrown error and the time limit come back as errors", async () => {
  assert.match(scriptProblem('const fs = await import("fs")'), /import/);
  assert.match(scriptProblem(""), /give the code/);
  const e1 = startRepl('eval("1+1")');
  assert.match(replAnswer((await e1.next()).done), /Code generation from strings disallowed/);
  const e2 = startRepl('throw new Error("boom")');
  assert.match(replAnswer((await e2.next()).done), /^error: Error: boom/);
  const e3 = startRepl("while (true) {}", { limitMs: 300 });
  assert.match(replAnswer((await e3.next()).done), /stopped after 0 seconds|stopped after 1 seconds|time limit/);
  const e4 = startRepl("require('fs')");
  assert.match(replAnswer((await e4.next()).done), /require is not defined/);
  const a = await job([say("", [call("repl", { code: 'import("fs")' }, "r1")]), say("Ok.")]);
  assert.match(a.told("r1"), /^error: the code contains import/);
});

test("CM9 helpers: the last expression is the result; quoting; ids; Promise.all sends calls together", async () => {
  assert.match(withReturn("const a = 1;\na + 1", compiles), /^const a = 1;\n+return \(\na \+ 1\n\);$/);
  assert.equal(withReturn("const a = 1;", compiles), "const a = 1;");
  assert.match(withReturn("const x = 2\n({\n  a: x,\n  b: 3\n})", compiles), /return \(\n\(\{/);
  assert.equal(shellCommand(["ls ", " ", ""], ["a b", ["c", "d'e"]]), "ls 'a b' c 'd'\\''e'");
  assert.deepEqual(innerCall({ id: "c3", name: "webFetch", args: { url: "x" } }, "call_9", 0), { id: "repl_call_9_c3", name: "web_fetch", args: { url: "x" }, repl: "call_9", replKey: "c3" });
  const r = startRepl('const [a, b] = await Promise.all([read("a"), read("b")]);\na + b');
  const g = await r.next();
  assert.equal(g.calls.length, 2, "both calls in one batch");
  for (const c of g.calls) r.answer(c.id, c.args.path.toUpperCase(), undefined, false);
  assert.match(replAnswer((await r.next()).done), /result:\nAB/);
  assert.equal(REPL_TOOL.function.name, "repl");
});

test("CM10 the page: a Settings switch, and a collapsed Code row for the code", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /id="cdSetCodeMode"/);
  assert.match(js, /save\('codeMode'/);
  assert.match(js, /function replCodeHTML/);
  assert.match(js, /cd-repl-code/);
  const dock = readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8");
  assert.match(dock, /coder-codemode\.mjs/);
});

test("CM11 Ask for REPL on the Tools page: a card with the code shows before it starts; a No runs nothing", async () => {
  const rules = { allow: [], ask: [], deny: [], toolChoices: { ask: ["REPL"] } };
  const code = "await $`npm run build`";
  const a = await job([say("", [call("repl", { code }, "r1")]), say("Ok.")], { rules, answer: () => ({ choice: "no" }) });
  assert.equal(a.cards.length, 1);
  assert.equal(a.cards[0].tool, "repl");
  assert.equal(a.cards[0].script, code, "the card shows the code");
  assert.deepEqual(a.ran, []);
  const b = await job([say("", [call("repl", { code }, "r1")]), say("Ok.")], { rules });
  assert.equal(b.cards.length, 2, "the code's card, then its command's card in Manual");
  assert.deepEqual(b.ran, ["npm run build"]);
});

test("CM12 helpers' own turns and cloud chats get no repl tool", () => {
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(src, /const replOn = codeMode === true && isLocal && !github && !offered && !subagent/);
  const srv = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(srv, /codeMode: !gloopy && !!LOCAL && codeModeOn\(ownerRaw, PREFS\)/);
});
