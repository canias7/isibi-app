// REAL WINDOWS (2026-12-05). Run only by .github/workflows/test-windows.yml, on a Windows machine, never by `npm test`
// (its name does not end in .test.mjs). Real commands through the real local runner, with a scripted model, in three set-ups
// (WIN_SETUP):
//   gitbash    Git for Windows present, as the machine comes: the bash tool (Git Bash) and the PowerShell tool
//   nogitbash  Git Bash hidden (off PATH, its folders answered "not there", the override pointing nowhere): PowerShell 7
//              alone, started directly, and it runs everything that needs a shell
//   ps51       Git Bash and pwsh hidden: Windows PowerShell 5.1 alone
// Each: echo, a pipeline, a file written and read back, a file named in another alphabet, a failing command's exit code, the
// folder carrying over, a background command stopped, Coder's own file tools, and the project's and the person's settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as W from "../container/coder-winshell.mjs";

const SETUP = String(process.env.WIN_SETUP || "gitbash");
const IS_WIN = process.platform === "win32";
const only = IS_WIN ? {} : { skip: "this file is for a real Windows machine" };
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === "EPERM"); } };
const same = (a, b) => String(a).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() === String(b).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

// What the set-up hides: asked "is this file there?", the runner is told no for Git's folders (and for pwsh in ps51).
const GIT_RE = /[\\/]git[\\/]/i, PWSH_RE = /[\\/]pwsh(\.exe)?$|[\\/]PowerShell[\\/]7/i;
const hidden = (p) => (SETUP !== "gitbash" && GIT_RE.test(String(p))) || (SETUP === "ps51" && PWSH_RE.test(String(p)));
const fileExists = (p) => !hidden(p) && RUN.fileThere(p);
const pathNow = String(process.env.PATH || process.env.Path || "").split(";").filter((d) => d && !hidden(d + "\\")).join(";");
const ENV = (() => { const e = { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" }; for (const k of Object.keys(e)) if (k.toUpperCase() === "PATH") delete e[k]; e.PATH = pathNow; if (SETUP !== "gitbash") e.CODER_GIT_BASH_PATH = "C:\\nowhere\\bash.exe"; else delete e.CODER_GIT_BASH_PATH; return e; })();
const SHELLS = IS_WIN ? RUN.localShells("win32", ENV, fileExists, { sh: RUN.localShell("win32", ENV, fileExists) }) : { bash: "", ps: null, noBash: true, gitBashWarning: "" };
const PRIMARY = "powershell";

function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "winreal-")));
  const home = join(top, "home"), proj = join(top, "my proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(join(proj, "sub"), { recursive: true }); mkdirSync(join(proj, ".coder"), { recursive: true });
  writeFileSync(join(proj, "a.txt"), "one\n");
  // The person's settings and the project's: one variable from each reaches a command.
  writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify({ env: { FROM_USER: "u-yes" } }));
  writeFileSync(join(proj, ".coder", "settings.json"), JSON.stringify({ env: { FROM_PROJECT: "p-yes" } }));
  return { top, home, proj, done: () => { try { rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a file still held */ } } };
}
async function runner(c, steps) {
  const sent = [];
  let i = 0;
  const send = async (req) => { sent.push(req); return steps[Math.min(i++, steps.length - 1)]; };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: ENV, platform: process.platform, fileExists });
  return { r, sent };
}
async function turn(r, body) {
  const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [], trust: true }, mode: "bypassPermissions", allowBypass: true, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 6000 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + body.project + "&since=0")).body; await sleep(50); }
  return st;
}
const names = (req) => (req.tools || []).map((t) => t.function.name);
const toolOf = (req, name) => (req.tools || []).find((t) => t.function.name === name);
// THE RESULT OF THE n-TH TOOL CALL (first real Windows run, 2026-12-05: R2 read "the last message of the next request", and
// after nine calls Coder's app had put a reminder note after the tenth result, so the note was read instead and a command
// that worked was reported as failed). Found by the call's own id, in the fullest conversation any request carried.
const callIds = (sent) => { const ids = []; for (const req of sent) for (const m of req.messages || []) for (const c of (m && m.role === "assistant" && Array.isArray(m.tool_calls) ? m.tool_calls : [])) if (c && c.id && !ids.includes(c.id)) ids.push(c.id); return ids; };
const out = (sent, n) => {
  const id = callIds(sent)[n - 1];
  if (!id) return "(no tool call number " + n + " was made; " + callIds(sent).length + " were)";
  for (let k = sent.length - 1; k >= 0; k--) { const m = (sent[k].messages || []).find((x) => x && x.role === "tool" && x.tool_call_id === id); if (m) return String(m.content); }
  return "(no result came back for tool call " + n + ", id " + id + ")";
};
const notes = (st) => ((st && st.events) || []).filter((e) => e.type === "note").map((e) => e.text);
// EVERYTHING NEEDED TO READ A FAILURE IN ONE PASS: the set-up and what it found, each call as it was made with its whole
// result, the notes shown in the chat, how the turn ended, and the last messages of the conversation.
const callsMade = (sent) => { const by = new Map(); for (const req of sent) for (const m of req.messages || []) for (const c of (m && m.role === "assistant" && Array.isArray(m.tool_calls) ? m.tool_calls : [])) if (c && c.id && !by.has(c.id)) by.set(c.id, (c.function && c.function.name) + " " + String(c.function && c.function.arguments).slice(0, 400)); return [...by.values()]; };
const all = (sent, st) => {
  const made = callsMade(sent);
  const last = sent.length ? (sent[sent.length - 1].messages || []).slice(-4).map((m) => m.role + ": " + String(typeof m.content === "string" ? m.content : JSON.stringify(m.content || m.tool_calls || "")).slice(0, 500)) : [];
  return "\n=== set-up " + SETUP + " | shells " + JSON.stringify(SHELLS) + " | PATH " + pathNow.slice(0, 1500) +
    "\n=== " + made.length + " tool calls, " + sent.length + " model requests ===\n" + made.map((c, k) => "[" + (k + 1) + "] " + c + "\n    -> " + out(sent, k + 1).slice(0, 2500).replace(/\n/g, "\n       ")).join("\n") +
    "\n=== notes in the chat ===\n" + notes(st).join("\n") +
    "\n=== the turn's end ===\n" + JSON.stringify(st && st.result ? { status: st.result.status, error: st.result.error, text: String(st.result.text || "").slice(0, 300) } : null) +
    "\n=== errors among the events ===\n" + ((st && st.events) || []).filter((e) => e.type === "error" || (e.type === "result" && e.code && e.code !== 0)).map((e) => JSON.stringify(e).slice(0, 600)).join("\n") +
    "\n=== the last messages ===\n" + last.join("\n") + "\n";
};

test("R0 what the set-up found on this machine", only, () => {
  console.log("set-up:", SETUP, "| shells:", JSON.stringify(SHELLS), "| node", process.version, process.execPath);
  if (SETUP === "gitbash") { assert.ok(SHELLS.bash && /bash\.exe$/i.test(SHELLS.bash), "Git Bash is found on this machine"); assert.equal(SHELLS.noBash, false); }
  else { assert.equal(SHELLS.bash, "", "Git Bash is hidden"); assert.equal(SHELLS.noBash, true); assert.match(SHELLS.gitBashWarning, /does not exist/, "the override pointing nowhere is passed over, and said"); }
  assert.ok(SHELLS.ps, "a PowerShell is found");
  assert.equal(SHELLS.ps.edition, SETUP === "ps51" ? "desktop" : "core", JSON.stringify(SHELLS.ps));
  if (SETUP === "ps51") assert.match(SHELLS.ps.path, /System32[\\/]WindowsPowerShell[\\/]v1\.0[\\/]powershell\.exe$/i);
  // The same look with nothing hidden, for the log.
  console.log("with nothing hidden:", JSON.stringify(W.findGitBash({ env: process.env, exists: RUN.fileThere })), JSON.stringify(W.findPowerShell({ platform: "win32", env: process.env, exists: RUN.fileThere })));
});

test("R1 the tools offered, and what Coder is told of the shell", only, async () => {
  const c = computer();
  const { r, sent } = await runner(c, [say("ok")]);
  try {
    const st = await turn(r, { project: "local-r1", text: "hi" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 400));
    const n = names(sent[0]);
    console.log("tools:", n.join(","));
    assert.ok(n.includes("powershell"), n.join(","));
    if (SETUP === "gitbash") assert.ok(n.includes("bash") && n.indexOf("powershell") < n.indexOf("bash"), "both, PowerShell first: " + n.join(","));
    else assert.ok(!n.includes("bash") && !n.includes("monitor"), "no bash tool without Git Bash: " + n.join(","));
    const d = toolOf(sent[0], "powershell").function.description;
    if (SETUP === "ps51") assert.match(d, /PowerShell edition: Windows PowerShell 5\.1 \(powershell\.exe\)/); else assert.match(d, /PowerShell edition: PowerShell 7\+ \(pwsh\)/);
    assert.match(String(sent[0].messages[0].content), SETUP === "gitbash" ? /SHELL: on this Windows computer PowerShell is the primary shell/ : /SHELL: this Windows computer has no bash/);
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("R2 PowerShell commands, for real: echo, a pipeline, a file written and read back, another alphabet, an exit code, the folder carrying over, the settings' variables", only, async () => {
  const c = computer();
  const chain = SETUP === "ps51" ? "Write-Output first; if ($?) { Write-Output second }" : "Write-Output first && Write-Output second";
  const { r, sent } = await runner(c, [
    callTool(PRIMARY, { command: "Write-Output hello-from-ps" }, "s1"),
    callTool(PRIMARY, { command: "'a','b','c' | ForEach-Object { $_.ToUpper() } | Select-Object -Last 2" }, "s2"),
    callTool(PRIMARY, { command: "Set-Content -Path 'made.txt' -Value 'written by a command' -Encoding utf8; Get-Content 'made.txt'" }, "s3"),
    callTool(PRIMARY, { command: "Set-Content -Path 'naïve-файл.txt' -Value 'héllo ✓' -Encoding utf8; Get-Content 'naïve-файл.txt' -Encoding utf8; Get-ChildItem -Name -Filter 'na*'" }, "s4"),
    callTool(PRIMARY, { command: "Write-Output before; exit 7" }, "s5"),
    callTool(PRIMARY, { command: "Set-Location sub" }, "s6"),
    callTool(PRIMARY, { command: "(Get-Location).Path" }, "s7"),
    callTool(PRIMARY, { command: "Write-Output \"$env:FROM_PROJECT $env:FROM_USER\"; $PSVersionTable.PSEdition; " + chain }, "s8"),
    callTool(PRIMARY, { command: "'redirected héllo ✓' > redirected.txt; cmd /c exit 0" }, "s9"),
    callTool(PRIMARY, { command: "[Console]::In.ReadToEnd().Length" }, "s10"),
    say("Done."),
  ]);
  let st = null;
  try {
    st = await turn(r, { project: "local-r2", text: "go" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 400) + all(sent, st));
    assert.match(out(sent, 1), /^hello-from-ps/, all(sent, st));
    assert.equal(out(sent, 2).trim().replace(/\r/g, ""), "B\nC", all(sent, st));
    assert.match(out(sent, 3), /written by a command/, all(sent, st));
    assert.ok(readFileSync(join(c.proj, "made.txt"), "utf8").includes("written by a command"));
    assert.match(out(sent, 4), /héllo ✓/, "what PowerShell prints comes back as UTF-8" + all(sent, st));
    assert.match(out(sent, 4), /naïve-файл\.txt/, "a file named in another alphabet is listed whole" + all(sent, st));
    assert.ok(readdirSync(c.proj).includes("naïve-файл.txt"), readdirSync(c.proj).join(","));
    assert.match(out(sent, 5), /Exit code 7/, all(sent, st)); assert.match(out(sent, 5), /before/);
    assert.match(out(sent, 6), /Working directory: /, "the folder carries over" + all(sent, st));
    assert.ok(same(out(sent, 7).trim().split(/\r?\n/)[0], join(c.proj, "sub")), "the next command starts where the last one ended: " + out(sent, 7) + all(sent, st));
    assert.match(out(sent, 8), /p-yes u-yes/, "the project's and the person's settings are read" + all(sent, st));
    assert.match(out(sent, 8), SETUP === "ps51" ? /Desktop/ : /Core/, all(sent, st));
    assert.match(out(sent, 8), /first\r?\nsecond/, all(sent, st));
    const redirected = readFileSync(join(c.proj, "sub", "redirected.txt"));
    assert.ok(redirected.toString("utf8").includes("redirected héllo ✓"), "> writes UTF-8 (5.1 too): " + redirected.subarray(0, 12).toString("hex"));
    assert.equal(out(sent, 9).trim(), "(PowerShell completed with no output)", "a redirect and a quiet program print nothing" + all(sent, st));
    assert.equal(out(sent, 10).trim().split(/\r?\n/)[0], "0", "stdin is the null device" + all(sent, st));
    assert.equal(callIds(sent).length, 10, "every one of the ten commands was run" + all(sent, st));
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("R3 Coder's own file tools on a Windows path with a space: read, write, edit", only, async () => {
  const c = computer();
  const { r, sent } = await runner(c, [
    callTool("read", { file_path: join(c.proj, "a.txt") }, "f1"),
    callTool("write", { file_path: join(c.proj, "new dir", "b.txt"), content: "alpha\nbeta\n" }, "f2"),
    callTool("read", { file_path: join(c.proj, "new dir", "b.txt") }, "f3"),
    callTool("edit", { file_path: join(c.proj, "new dir", "b.txt"), old_string: "beta", new_string: "gamma" }, "f4"),
    callTool("read", { file_path: "a.txt" }, "f5"),
    say("Done."),
  ]);
  let st = null;
  try {
    st = await turn(r, { project: "local-r3", text: "go" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 400) + all(sent, st));
    assert.match(out(sent, 1), /one/, all(sent, st));
    assert.ok(existsSync(join(c.proj, "new dir", "b.txt")), all(sent, st));
    assert.match(out(sent, 3), /alpha/, all(sent, st));
    assert.equal(readFileSync(join(c.proj, "new dir", "b.txt"), "utf8").replace(/\r/g, ""), "alpha\ngamma\n", all(sent, st));
    assert.match(out(sent, 5), /one/, "a short path counts from the project" + all(sent, st));
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("R4 a background command is started, listed, and stopped with everything it started", only, async () => {
  const c = computer();
  const { r, sent } = await runner(c, [callTool(PRIMARY, { command: "ping -n 300 127.0.0.1", run_in_background: true }, "b1"), say("Started.")]);
  let st = null;
  try {
    st = await turn(r, { project: "local-r4", text: "start it" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 400) + all(sent, st));
    assert.match(out(sent, 1), /Command running in background with ID: job1/, all(sent, st));
    const job = [...S.JOBS.values()].find((j) => j.project === "local-r4" && !j.end);
    assert.ok(job && alive(job.pid), "it is running" + all(sent, st));
    await sleep(1500);
    assert.equal((await r.call("POST", "/bgstop", { project: "local-r4", id: job.id })).body.ok, true);
    for (let k = 0; k < 400 && alive(job.pid); k++) await sleep(50);
    assert.equal(alive(job.pid), false, "the command is gone");
    await sleep(1000);
    const left = (await import("node:child_process")).spawnSync("tasklist", ["/FI", "IMAGENAME eq PING.EXE", "/FO", "CSV", "/NH"], { encoding: "utf8" }).stdout || "";
    assert.ok(!/ping\.exe/i.test(left), "and so is the ping it started: " + left);
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("R5 with Git Bash: the bash tool runs in Git Bash (echo, a pipe, another alphabet, an exit code, the folder carrying over, background and stop)", { skip: !IS_WIN ? "Windows only" : SETUP !== "gitbash" ? "the Git Bash set-up only" : false }, async () => {
  const c = computer();
  const { r, sent } = await runner(c, [
    callTool("bash", { command: "echo hello-from-bash && printf 'a\\nb\\nc\\n' | tail -n 2" }, "g1"),
    callTool("bash", { command: "echo 'héllo ✓' > 'naïve-файл.txt' && cat 'naïve-файл.txt' && ls | grep na" }, "g2"),
    callTool("bash", { command: "echo before; exit 7" }, "g3"),
    callTool("bash", { command: "cd sub" }, "g4"),
    callTool("bash", { command: "pwd -W 2>/dev/null || pwd; echo \"$FROM_PROJECT $FROM_USER\"" }, "g5"),
    callTool("bash", { command: "sleep 300", run_in_background: true }, "g6"),
    say("Done."),
  ]);
  let st = null;
  try {
    st = await turn(r, { project: "local-r5", text: "go" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 400) + all(sent, st));
    assert.match(out(sent, 1), /hello-from-bash\r?\nb\r?\nc/, all(sent, st));
    assert.match(out(sent, 2), /héllo ✓[\s\S]*naïve-файл\.txt/, all(sent, st));
    assert.match(out(sent, 3), /Exit code 7/, all(sent, st));
    assert.match(out(sent, 4), /Working directory: /, "the folder carries over from Git Bash's own spelling" + all(sent, st));
    assert.ok(same(out(sent, 5).trim().split(/\r?\n/)[0], join(c.proj, "sub")), out(sent, 5) + all(sent, st));
    assert.match(out(sent, 5), /p-yes u-yes/, all(sent, st));
    assert.match(out(sent, 6), /Command running in background with ID: job1/, all(sent, st));
    const job = [...S.JOBS.values()].find((j) => j.project === "local-r5" && !j.end);
    assert.ok(job && alive(job.pid), "it is running");
    assert.equal((await r.call("POST", "/bgstop", { project: "local-r5", id: job.id })).body.ok, true);
    for (let k = 0; k < 400 && alive(job.pid); k++) await sleep(50);
    assert.equal(alive(job.pid), false, "stopped");
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("R6 without Git Bash: a bash call says why it did not run, your own ! command runs in PowerShell, and a hook runs in PowerShell (one that fails blocks)", { skip: !IS_WIN ? "Windows only" : SETUP === "gitbash" ? "the set-ups without Git Bash only" : false }, async () => {
  const c = computer();
  const log = join(c.top, "hook.log");
  writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "PowerShell", hooks: [{ type: "command", command: "$in = [Console]::In.ReadToEnd() | ConvertFrom-Json; Add-Content -Path '" + log + "' -Value ($in.tool_name + ':' + $in.tool_input.command); if ($in.tool_input.command -match 'forbidden') { Write-Error 'not this one'; exit 1 }" }] }] } }));
  const { r, sent } = await runner(c, [
    callTool("bash", { command: "ls" }, "n1"),
    callTool(PRIMARY, { command: "Write-Output allowed-one" }, "n2"),
    callTool(PRIMARY, { command: "Write-Output forbidden-one" }, "n3"),
    callTool(PRIMARY, { command: "cmd /c rd /s /q C:\\Users" }, "n4"),
    say("Done."),
  ]);
  let st = null;
  try {
    st = await turn(r, { project: "local-r6", text: "go" });
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 400) + all(sent, st));
    assert.match(out(sent, 1), /^Git Bash was not found on this computer, so there is no bash here/, all(sent, st));
    assert.match(out(sent, 2), /allowed-one/, all(sent, st));
    assert.match(readFileSync(log, "utf8"), /PowerShell:Write-Output allowed-one/, "the hook ran in PowerShell with the event on its stdin");
    assert.match(out(sent, 3), /blocking because Git Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict\./, all(sent, st));
    assert.match(out(sent, 4), /cmd removal on system path 'C:\\Users' is blocked/, all(sent, st));
    const st2 = await turn(r, { project: "local-r6b", text: "", shell: "Write-Output mine-$(1+1)" });
    assert.ok(JSON.stringify(st2.events).includes("mine-2"), "your own ! command ran in PowerShell: " + JSON.stringify(st2.events).slice(-900));
  } finally { r.endCommands(); await r.close(); c.done(); }
});

test("R7 a command is ended with its tree at its time limit (taskkill)", only, async () => {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "winkill-")));
  try {
    const t0 = Date.now();
    const r = await S.execIn(top, "", 2, { uid: null, gid: null, kill: true, extraEnv: { SystemRoot: process.env.SystemRoot || "C:\\Windows" }, direct: { file: process.execPath, args: ["-e", "require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},120000)'],{stdio:'inherit'});setTimeout(()=>{},120000)"], env: { PATH: process.env.PATH || process.env.Path || "", SystemRoot: process.env.SystemRoot || "C:\\Windows" } } });
    assert.equal(r.timedOut, true, JSON.stringify(r).slice(0, 300));
    assert.ok(Date.now() - t0 < 30000, "answered soon after its limit, not after two minutes");
  } finally { try { rmSync(top, { recursive: true, force: true }); } catch { /* held */ } }
});

test("R8 the app closes over a command Coder waits for: it ends within seconds, with what it started, in Git Bash and in PowerShell", only, async () => {
  // (Seen from outside: each command writes a line to a file twice a second for as long as it lives.)
  const node = process.execPath.replace(/\\/g, "/"), ways = [...(SHELLS.bash ? [["bash", (f) => "sleep 0.1; (while :; do echo x >> '" + f + "'; sleep 0.5; done)"], ["bash", (f) => "'" + node + "' -e \"setInterval(()=>require('fs').appendFileSync('" + f + "','x'),500)\"; echo over"]] : []), ...(SHELLS.ps ? [["powershell", (f) => "& '" + node + "' -e \"setInterval(()=>require('fs').appendFileSync('" + f + "','x'),500)\"; echo over"]] : [])];
  for (const [tool, make] of ways) {
    const c = computer(), beat = join(c.top, "beat.txt").replace(/\\/g, "/"), size = () => { try { return readFileSync(beat).length; } catch { return 0; } };
    const child = fork(join(fileURLToPath(new URL(".", import.meta.url)), "fixtures", "bash-local-runner.mjs"), [], { cwd: c.proj, detached: true, windowsHide: true, stdio: ["ignore", "ignore", "ignore", "ipc"], env: { ...ENV, CODER_LOCAL_RUNNER: "" } });
    const ended = new Promise((ok) => child.once("exit", ok));
    try {
      const ready = new Promise((ok) => child.on("message", (m) => { if (m && m.type === "ready") ok(); }));
      child.send({ type: "init", folder: c.proj, home: c.home, steps: [callTool(tool, { command: make(beat), timeout: 600000 }, "k1"), say("Done.")] }); await ready;
      child.send({ type: "turn", body: { project: "local-r8", text: "go", allowBypass: true, rules: { allow: [], trust: true } } });
      for (let i = 0; i < 240 && size() < 4; i++) await sleep(250);
      assert.ok(size() >= 4, tool + ": it runs"); child.disconnect(); await ended; await sleep(6000);
      const was = size(); await sleep(3000); assert.equal(size(), was, tool + ": it went on after the app had closed: " + make("beat.txt"));
    } finally { try { child.kill(); } catch { /* gone */ } c.done(); }
  }
});
